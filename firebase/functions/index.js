import {initializeApp} from 'firebase-admin/app'
import {getFirestore,FieldValue,Timestamp} from 'firebase-admin/firestore'
import {onCall,onRequest,HttpsError} from 'firebase-functions/v2/https'
import {onSchedule} from 'firebase-functions/v2/scheduler'
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {normalizePhone,reminderDates,reminderHistoryItem} from './reminders.js'
initializeApp()
const db=getFirestore(),region='europe-west1'
const hash=s=>createHash('sha256').update(s).digest('hex')
const graph=()=> 'https://graph.facebook.com/'+(process.env.META_GRAPH_VERSION||'v24.0')
const channel=uid=>db.collection('clinicWhatsAppChannels').doc(uid)
const jobs=db.collection('clinicWhatsAppReminders')
const tickets=db.collection('clinicWhatsAppTickets')
async function professional(req){
 const uid=req.auth?.uid
 if(!uid||req.auth.token.email_verified!==true||!(await db.doc('professionalProfiles/'+uid).get()).exists)throw new HttpsError('permission-denied','Se necesita una cuenta profesional verificada.')
 return uid
}
const templateName=()=>process.env.WHATSAPP_TEMPLATE||'mimuko_recordatorio_cita'
const templateLang=()=>process.env.WHATSAPP_TEMPLATE_LANG||'es'
async function templateStatus(waba,token,create){
 const endpoint=graph()+'/'+waba+'/message_templates',headers={Authorization:'Bearer '+token}
 const query=new URLSearchParams({name:templateName(),fields:'name,status,language'})
 const response=await fetch(endpoint+'?'+query,{headers})
 if(!response.ok)throw Error('No se pudo consultar la plantilla')
 const found=(await response.json()).data.find(t=>t.name===templateName()&&t.language===templateLang())
 if(found)return found.status
 if(!create)return 'MISSING'
 const submitted=await fetch(endpoint,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({
  name:templateName(),category:'UTILITY',language:templateLang(),components:[{type:'BODY',text:'Te recordamos tu cita en nuestra clínica el {{1}}. Si necesitas cambiarla, responde a este mensaje.',example:{body_text:[['20/12/2026 a las 10:30']]}}]
 })})
 if(!submitted.ok)throw Error('No se pudo solicitar la plantilla')
 return (await submitted.json()).status||'PENDING'
}
const authorization=id=>db.collection('clinicWhatsAppConsents').doc(id)
const fingerprint=(id,phone)=>hash(JSON.stringify([id,phone]))
function approved(record,grant,id,phone){
 return record?.active && record.owner===grant.get('owner') && record.reader===grant.get('reader')
  && record.destination===fingerprint(id,phone)
}
async function ownerConsent(req){
 const {grant:id,phone,active}=req.data
 if(!req.auth?.uid||typeof id!=='string'||!/^[-\w]{1,80}$/.test(id))throw new HttpsError('invalid-argument','Permiso no válido.')
 return db.runTransaction(async tx=>{
  const ref=authorization(id)
  const [g,old]=await tx.getAll(db.doc('clinicalGrants/'+id),ref)
  if(g.get('owner')!==req.auth.uid)throw new HttpsError('permission-denied','Solo el dueño puede autorizar avisos.')
  if(active===undefined)return {authorized:!!old.get('active'),suffix:old.get('suffix')??''}
  if(typeof active!=='boolean'||(active&&(!g.get('active')||g.get('expiresAt').toMillis()<=Date.now())))throw new HttpsError('failed-precondition','Permiso no vigente.')
  let normalized=''
  if(active){
   try{normalized=normalizePhone(phone)}catch{throw new HttpsError('invalid-argument','Teléfono no válido.')}
   if(approved(old.data(),g,id,normalized))return {authorized:true,suffix:normalized.slice(-3)}
  }
  const version=randomBytes(16).toString('hex')
  const record={owner:req.auth.uid,reader:g.get('reader'),active,version,method:'owner-app-v1',updatedAt:FieldValue.serverTimestamp(),
   destination:active?fingerprint(id,normalized):null,suffix:normalized.slice(-3)}
  tx.set(ref,record)
  tx.create(ref.collection('events').doc(version),record)
  return {authorized:active,suffix:record.suffix}
 })
}
export const clinicWhatsApp=onCall({region},async req=>{
 if(req.data?.action==='ownerConsent')return ownerConsent(req)
 const uid=await professional(req),input=req.data??{},sender=channel(uid)
 if(input.action==='history'){
  const [list,account]=await Promise.all([jobs.where('uid','==',uid).get(),sender.get()])
  const groups=[...new Set(list.docs.filter(d=>d.get('state')==='pending'&&d.get('consentVersion')).map(d=>d.get('group')))]
  const versions=new Map()
  for(let i=0;i<groups.length;i+=100){
   const records=await db.getAll(...groups.slice(i,i+100).map(authorization))
   for(const record of records)if(record.get('active'))versions.set(record.id,record.get('version'))
  }
  return {items:list.docs.map(d=>{
   const data=d.data(),{state,consentVersion}=data
   const paused=state==='pending'&&account.get('template')!=='APPROVED'
   const shown=state==='pending'&&(!consentVersion||versions.get(d.get('group'))!==consentVersion)?'unauthorized':paused?'paused':state
   return reminderHistoryItem(d.id,data,shown)
  }).sort((a,b)=>b.scheduled-a.scheduled)}
 }
 if(input.action==='status'){
  const configured=!!(process.env.META_APP_ID&&process.env.META_CONFIG_ID&&process.env.WHATSAPP_SIGNUP_URL)
  const snapshot=await sender.get(),c=snapshot.data()
  if(!c)return {number:null,configured}
  if(c.template!=='APPROVED'&&Date.now()-(c.checked||0)>60000){
   const template=await templateStatus(c.waba,c.token,true)
   await sender.update({template,checked:Date.now()},{lastUpdateTime:snapshot.updateTime}).catch(()=>{})
   return {number:c.number,template,configured}
  }
  return {number:c.number,template:c.template,configured}
 }
 if(input.action==='disconnect'){await sender.delete();return {}}
 if(input.action==='connect'){
  if(!process.env.META_APP_ID||!process.env.META_CONFIG_ID||!process.env.WHATSAPP_SIGNUP_URL)throw new HttpsError('failed-precondition','Conexión de Meta pendiente de configuración.')
  const ticket=randomBytes(32).toString('hex')
  await tickets.doc(hash(ticket)).set({uid,expires:Timestamp.fromMillis(Date.now()+600000)})
  return {url:process.env.WHATSAPP_SIGNUP_URL+'#'+ticket}
 }
 if(input.action!=='schedule'||!/^[-\w]{1,80}$/.test(input.id)||typeof input.id!=='string')throw new HttpsError('invalid-argument','Cita no válida.')
 const group=input.grant||'local'
 if(typeof group!=='string'||!/^[-\w]{1,80}$/.test(group))throw new HttpsError('invalid-argument','Ficha no válida.')
 const key=hash(JSON.stringify([uid,group,input.id]))
 const refs=[5,1].map(n=>jobs.doc(key+'-'+n))
 await db.runTransaction(async tx=>{
  const version=db.collection('clinicWhatsAppVersions').doc(key)
  const [stamp,...previous]=await tx.getAll(version,...refs)
  // The consultation IV identifies the edit. Client clocks never determine ordering.
  let revision=input.iv??null
  if(!input.enabled&&group!=='local'){
   const note=await tx.get(db.doc('clinicalGrants/'+group+'/consultations/'+input.id))
   if(input.iv&&note.exists&&note.get('iv')!==input.iv)throw new HttpsError('failed-precondition','La consulta ha cambiado.')
   revision=note.get('iv')??null
  }
  const mark=()=>tx.set(version,{sequence:(stamp.get('sequence')??0)+1,updatedAt:FieldValue.serverTimestamp(),cancelled:!input.enabled,iv:revision})
  if(!input.enabled){
   if(input.legacy===true||group==='local'){
    const matches=await tx.get(jobs.where('note','==',input.id))
    const own=matches.docs.filter(d=>d.get('uid')===uid&&d.get('group')!==group)
    for(const d of own){
     const prior=hash(JSON.stringify([uid,d.get('group'),input.id]))
     tx.set(db.collection('clinicWhatsAppVersions').doc(prior),{sequence:FieldValue.increment(1),cancelled:true,iv:d.get('iv')??null,updatedAt:FieldValue.serverTimestamp()})
     tx.delete(d.ref)
    }
   }
   mark();refs.forEach(ref=>tx.delete(ref));return
  }
  if(group==='local')throw new HttpsError('failed-precondition','Se requiere una ficha compartida.')
  if(stamp.get('cancelled')&&stamp.get('iv')===input.iv)throw new HttpsError('failed-precondition','Aviso cancelado.')
  const consent=(await tx.get(authorization(group))).data()
  const connection=await tx.get(sender)
  if(!connection.exists||connection.get('template')!=='APPROVED')throw new HttpsError('failed-precondition','Conecta WhatsApp Business.')
  let iv=null,permission
  if(group!=='local'){
   const grant=db.doc('clinicalGrants/'+group)
   const [g,n]=await tx.getAll(grant,grant.collection('consultations').doc(input.id))
   if(g.get('reader')!==uid||!g.get('active')||g.get('expiresAt').toMillis()<=Date.now()||n.get('author')!==uid||n.get('iv')!==input.iv)throw new HttpsError('failed-precondition','La consulta ha cambiado.')
   permission=g
   iv=input.iv
  }
  let phone,dates
  try{phone=normalizePhone(input.phone);dates=reminderDates(input.date,input.zone)}catch{throw new HttpsError('invalid-argument','Revisa fecha, zona horaria y teléfono.')}
  if(!approved(consent,permission,group,phone))throw new HttpsError('failed-precondition','El dueño debe autorizar este teléfono en Dar acceso a veterinario.')
  const time=input.time||''
  if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new HttpsError('invalid-argument','Hora no válida.')
  mark()
  for(const [index,days] of [5,1].entries()){
   const ref=refs[index],prev=previous[index].data(),trigger=dates.find(d=>d.days===days)
   if(!trigger){if(prev?.due)tx.delete(ref);continue}
   if(prev?.date===input.date&&prev?.time===time&&prev?.phone===phone&&['claimed','sent','unknown'].includes(prev?.state))continue
   // The storage key is stable for cancellation. A newly scheduled job
   // gets a fresh public id even if the date and time have not changed.
   tx.set(ref,{alertId:randomBytes(16).toString('hex'),uid,group,consentVersion:consent.version,note:input.id,iv,phone,date:input.date,time,days,due:trigger.due,scheduled:trigger.due,state:'pending',sender:connection.get('generation'),phoneId:connection.get('phoneId')})
  }
 })
 return {}
})
// Sin declarar META_APP_SECRET: el secreto aún no existe (Meta sin dar de
// alta) y declararlo impediría desplegar el resto de funciones. Cuando se
// dé de alta Meta, crear el secreto y volver a declararlo aquí.
export const clinicWhatsAppSignup=onRequest({region},async(req,res)=>{
 res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer')
 if(!process.env.META_APP_ID||!process.env.META_CONFIG_ID||!process.env.META_APP_SECRET)
  return res.status(503).type('text').send('Conexión de Meta pendiente de configuración.')
 if(req.method==='GET'){
  const page=readFileSync(new URL('./signup.html',import.meta.url),'utf8')
  return res.type('html').send(page.replace('__CONFIG__',JSON.stringify({appId:process.env.META_APP_ID,config:process.env.META_CONFIG_ID,version:process.env.META_GRAPH_VERSION||'v24.0'}).replace(/</g,'\\u003c')))
 }
 if(req.method!=='POST')return res.sendStatus(405)
 const {ticket,code,waba,phone}=req.body??{}
 if(!/^[a-f0-9]{64}$/.test(ticket)||typeof code!=='string'||!code||code.length>4096||!/^\d{1,32}$/.test(waba)||!/^\d{1,32}$/.test(phone))return res.sendStatus(400)
 try{
  const uid=await db.runTransaction(async tx=>{
   const ref=tickets.doc(hash(ticket)),session=(await tx.get(ref)).data()
   if(!session||session.expires.toMillis()<Date.now())throw Error()
   tx.delete(ref);return session.uid
  })
  const exchange=await fetch(graph()+'/oauth/access_token',{method:'POST',body:new URLSearchParams({client_id:process.env.META_APP_ID,client_secret:process.env.META_APP_SECRET,code})})
  const token=(await exchange.json()).access_token
  if(!exchange.ok||!token)throw Error()
  const headers={Authorization:'Bearer '+token}
  const numbers=await fetch(graph()+'/'+waba+'/phone_numbers?fields=id,display_phone_number&limit=100',{headers})
  const match=(await numbers.json()).data?.find(n=>n.id===phone)
  if(!numbers.ok||!match)throw Error()
  const sub=await fetch(graph()+'/'+waba+'/subscribed_apps',{method:'POST',headers})
  if(!sub.ok)throw Error()
  const template=await templateStatus(waba,token,true)
  await channel(uid).set({template,checked:Date.now(),phoneId:phone,number:match.display_phone_number,waba,token,generation:randomBytes(16).toString('hex')})
  res.json({ok:true})
 }catch{res.status(400).json({error:'No se pudo vincular el número. Inicia de nuevo la conexión desde Mimuko.'})}
})
export const sendClinicWhatsApp=onSchedule({region,schedule:'every 5 minutes',timeZone:'UTC'},async()=>{
 // The outcome of an interrupted request is ambiguous. Never automatically resend it.
 const stuck=await jobs.where('state','==','claimed').get()
 for(const d of stuck.docs){
  if((d.get('claimedAt')??d.updateTime.toMillis())>Date.now()-600000)continue
  await d.ref.update({state:'unknown',claim:FieldValue.delete(),phone:FieldValue.delete()},{lastUpdateTime:d.updateTime})
   .catch(e=>{if(e.code!==9&&e.code!==5)throw e})
 }
 const batch=await jobs.where('due','<=',Date.now()).orderBy('due').limit(200).get()
 for(const doc of batch.docs){
  const task=await db.runTransaction(async tx=>{
   const j=(await tx.get(doc.ref)).data()
   if(!j?.due||j.due>Date.now())return
   const c=(await tx.get(channel(j.uid))).data()
   const fail=()=>tx.update(doc.ref,{due:FieldValue.delete(),state:'failed',phone:FieldValue.delete()})
   if(j.group==='local'||Date.now()-j.scheduled>=12*3600000){fail();return}
   // Keep the original deadline. A reconnected, approved channel for this professional resumes pending jobs.
   if(c?.template!=='APPROVED'){tx.update(doc.ref,{due:Date.now()+300000});return}
   if(j.phoneId ? j.phoneId!==c.phoneId : j.sender!==c.generation){fail();return}
   let valid
   {
    const grant=db.doc('clinicalGrants/'+j.group)
    const [g,n]=await tx.getAll(grant,grant.collection('consultations').doc(j.note))
    const consent=(await tx.get(authorization(j.group))).data()
    valid=approved(consent,g,j.group,j.phone)&&consent.version===j.consentVersion&&n.get('author')===j.uid&&g.get('active')&&g.get('reader')===j.uid&&g.get('expiresAt').toMillis()>Date.now()&&n.get('iv')===j.iv
   }
   if(!valid){fail();return}
   // Claim before contacting Meta. An ambiguous network failure must not duplicate a reminder.
   const claim=randomBytes(16).toString('hex')
   tx.update(doc.ref,{due:FieldValue.delete(),state:'claimed',claimedAt:Date.now(),claim,sender:c.generation})
   return {j,c,claim}
  })
  if(!task)continue
  const {j,c,claim}=task
  let state='unknown'
  try{
   const [year,month,day]=j.date.split('-')
   const response=await fetch(graph()+'/'+c.phoneId+'/messages',{method:'POST',headers:{Authorization:'Bearer '+c.token,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:j.phone.slice(1),type:'template',template:{name:process.env.WHATSAPP_TEMPLATE||'mimuko_recordatorio_cita',language:{code:process.env.WHATSAPP_TEMPLATE_LANG||'es'},components:[{type:'body',parameters:[{type:'text',text:day+'/'+month+'/'+year+(j.time?' a las '+j.time:'')}]}]}}),signal:AbortSignal.timeout(15000)})
   state=response.ok?'sent':response.status===429?'pending':'failed'
  }catch{console.error('Resultado de envío desconocido',doc.id)}
  await db.runTransaction(async tx=>{
   if((await tx.get(doc.ref)).get('claim')!==claim)return
   tx.update(doc.ref,{state,claim:FieldValue.delete(),...(state==='pending'?{due:Date.now()+300000}:{})})
  })
 }
})

import {getAuth} from 'firebase-admin/auth'
import {accountCounts} from './metrics.js'
export const mimukoAccountCounts=onCall({region,timeoutSeconds:120,maxInstances:2},async request=>{
 if(request.data?.identity===true&&!(request.auth?.token.auth_time>=Date.now()/1000-900))
  throw new HttpsError('unauthenticated','Vuelve a iniciar sesión para consultar identidades.')
 const counts=await accountCounts(request,getAuth(),db)
 if(!counts)throw new HttpsError('permission-denied','Acceso restringido.')
 return counts
})

import {runVision,visionReport} from './vision.js'
export const mimukoPassportVision=onCall({region,secrets:['MIMUKO_ANTHROPIC_KEY'],timeoutSeconds:100,memory:'512MiB',concurrency:3,maxInstances:3},req=>runVision(req,db,process.env.MIMUKO_ANTHROPIC_KEY))
export const mimukoPassportUsage=onCall({region,maxInstances:2},req=>visionReport(req,getAuth(),db))
export {clinicTeam} from './teams.js'
