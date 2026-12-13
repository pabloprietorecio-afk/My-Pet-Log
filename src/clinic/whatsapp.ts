import {getFunctions,httpsCallable} from 'firebase/functions'
import {getApp} from 'firebase/app'
import {useCallback,useEffect,useRef,useState} from 'react'
import {repo} from '../data/instance'
import {vetAccess} from './access'

export type ReminderStatus={id?:string;date:string;time:string;days:number;state:string;scheduled?:number}
type Job={id:string;legacy?:boolean;grant?:string;iv?:string;date?:string;time?:string;phone?:string}
type Pending={uid:string;revision:string|number;zone:string;job:Job}
export async function whatsapp(action:string,data:Record<string,unknown>={}){
 const service=getFunctions(getApp('mimuko-clinic-vet'),'europe-west1')
 const call=httpsCallable<Record<string,unknown>,{url?:string;number?:string;template?:string;items?:ReminderStatus[]}>(service,'clinicWhatsApp')
 return (await call({action,...data})).data
}
const prefix='wa-reminder:'
async function deliver(key:string,p:Pending){
 const {job}=p,enabled=!!(job.date&&job.phone)
 await whatsapp('schedule',{...job,enabled,consent:enabled,zone:p.zone})
 await repo.db.transaction('rw',repo.db.meta,async()=>{
  const latest=(await repo.db.meta.get(key))?.value as Pending|undefined
  if(latest?.revision===p.revision)await repo.db.meta.delete(key)
 })
}
export async function queueReminder(uid:string,job:Job){
 const key=prefix+uid+':'+(job.grant??'local')+':'+job.id
 const pending={uid,job,revision:crypto.randomUUID(),zone:Intl.DateTimeFormat().resolvedOptions().timeZone}
 await repo.db.meta.put({key,value:pending})
 try{await deliver(key,pending);return true}catch{return false}
}
export async function retryReminders(){
 const uid=(await vetAccess().professionalSession())?.uid
 if(!uid)return
 const rows=await repo.db.meta.where('key').startsWith(prefix+uid+':').toArray()
 for(const row of rows){
  const pending=row.value as Pending
  if(!pending.job.grant)pending.job={id:pending.job.id,legacy:true}
  await deliver(row.key,pending).catch(()=>false)
 }
}

// DEF-04: avisos de WhatsApp que necesitan revisión (fallidos, desconocidos,
// sin autorización, pausados o sin confirmar). Sin push, el aviso solo puede
// verse al abrir Mimuko; para que no pase desapercibido, la pantalla
// profesional muestra un contador persistente con los avisos no reconocidos.
// El reconocimiento se guarda en local por aviso y estado: si un aviso cambia
// de estado (p. ej. claimed -> unknown) o aparece uno nuevo, vuelve a contar.
// No hay reintento directo desde la alerta: el historial del servidor no
// expone id de consulta, ficha ni teléfono, y 'schedule' exige esos datos con
// el consentimiento vigente del dueño; además el servidor no reenvía un aviso
// claimed/sent/unknown con los mismos datos. Reprogramar = editar la cita en
// la ficha compartida, que vuelve a programar con el consentimiento vigente.
// Push real (FCM) requeriría: plugin @capacitor/push-notifications y
// google-services.json en Android (y APNs en iOS), registro y guardado de
// tokens por profesional en el servidor, y una función que envíe la
// notificación cuando un aviso pase a failed/unknown/unauthorized. Sin esas
// credenciales no se deja código de registro inerte: no aportaría nada y
// podría pedir permisos sin entregar notificaciones.
export const WHATSAPP_ALERT_STATES=['failed','unknown','unauthorized','paused','claimed'] as const
export const WHATSAPP_STATE_LABELS:Record<string,string>={unauthorized:'Sin autorización registrada. Pide al dueño que autorice el teléfono y edita la cita.',pending:'Programado',sent:'Enviado a Meta',paused:'Pausado. Revisa la conexión y la plantilla.',failed:'Fallido',claimed:'Envío sin confirmar',unknown:'Resultado desconocido. Comprueba WhatsApp antes de repetir.'}
export function isWhatsAppAlert(row:ReminderStatus){
 return (WHATSAPP_ALERT_STATES as readonly string[]).includes(row.state)
}
// Cada aviso lleva el id de su documento en Firebase (hash sin datos
// personales): reconocer uno nunca oculta otro nuevo aunque coincidan en
// fecha/hora/días/estado. Sin id (servidor antiguo o caché previa) se cae a
// la clave por datos y el reconocimiento guarda cuántos se han revisado.
export function whatsappAlertKey(row:ReminderStatus){
 return row.id?['id',row.id,row.state].join('|'):[row.scheduled??'',row.date,row.time,row.days,row.state].join('|')
}
export type AckedAlerts=Record<string,{n:number;at:number}>
const ACK_TTL_MS=180*24*60*60*1000
function pruneAcked(acked:AckedAlerts,now:number):AckedAlerts{
 return Object.fromEntries(Object.entries(acked).filter(([,v])=>now-v.at<ACK_TTL_MS))
}
export function parseAckedAlerts(raw:string|null,now=Date.now()):AckedAlerts{
 try{
  const data:unknown=raw?JSON.parse(raw):null
  if(!data||typeof data!=='object'||Array.isArray(data))return {}
  const acked:AckedAlerts={}
  for(const [key,value] of Object.entries(data)){
   const entry=value as {n?:unknown;at?:unknown}
   if(typeof entry?.n==='number'&&entry.n>0&&typeof entry.at==='number')acked[key]={n:Math.floor(entry.n),at:entry.at}
  }
  return pruneAcked(acked,now)
 }catch{return {}}
}
export function unacknowledgedAlerts(rows:ReminderStatus[],acked:AckedAlerts):ReminderStatus[]{
 const seen=new Map<string,number>(),out:ReminderStatus[]=[]
 for(const row of rows){
  if(!isWhatsAppAlert(row))continue
  const key=whatsappAlertKey(row),index=seen.get(key)??0
  seen.set(key,index+1)
  if(index>=(acked[key]?.n??0))out.push(row)
 }
 return out
}
export function acknowledgeAlerts(rows:ReminderStatus[],acked:AckedAlerts,now=Date.now()):AckedAlerts{
 const totals=new Map<string,number>()
 for(const row of rows)if(isWhatsAppAlert(row)){
  const key=whatsappAlertKey(row)
  totals.set(key,(totals.get(key)??0)+1)
 }
 const next={...acked}
 for(const [key,n] of totals)next[key]={n:Math.max(n,next[key]?.n??0),at:now}
 return pruneAcked(next,now)
}
function readLocal(key:string){try{return localStorage.getItem(key)}catch{return null}}
function writeLocal(key:string,value:string){try{localStorage.setItem(key,value)}catch{/* Sin almacenamiento, el contador sigue en memoria. */}}
const ackStorageKey=(uid:string)=>'wa-alerts-ack:'+uid
const cacheStorageKey=(uid:string)=>'wa-alerts-cache:'+uid
export function loadAckedAlerts(uid:string){return parseAckedAlerts(readLocal(ackStorageKey(uid)))}
export function saveAckedAlerts(uid:string,acked:AckedAlerts){writeLocal(ackStorageKey(uid),JSON.stringify(acked))}
function loadCachedAlerts(uid:string):ReminderStatus[]{
 try{
  const data:unknown=JSON.parse(readLocal(cacheStorageKey(uid))??'null')
  if(!Array.isArray(data))return []
  return data.filter((r):r is ReminderStatus=>!!r&&typeof r==='object'&&typeof r.date==='string'&&typeof r.state==='string'&&isWhatsAppAlert(r as ReminderStatus))
 }catch{return []}
}
// Contador persistente: arranca con la última lista conocida guardada en local
// (visible al abrir, incluso sin conexión) y se refresca cada minuto, al
// volver a primer plano y al recuperar conexión. Si la consulta falla se
// conserva lo último conocido en vez de ocultar el aviso.
export function useWhatsAppAlerts(uid:string){
 const [rows,setRows]=useState<ReminderStatus[]>(()=>uid?loadCachedAlerts(uid):[])
 const [acked,setAcked]=useState<AckedAlerts>(()=>uid?loadAckedAlerts(uid):{})
 const rowsRef=useRef(rows)
 rowsRef.current=rows
 useEffect(()=>{
  setRows(uid?loadCachedAlerts(uid):[])
  setAcked(uid?loadAckedAlerts(uid):{})
  if(!uid)return
  let active=true
  async function load(){
   if(document.hidden)return
   try{
    const result=await whatsapp('history')
    if(!active)return
    const items=result.items??[]
    setRows(items)
    writeLocal(cacheStorageKey(uid),JSON.stringify(items.filter(isWhatsAppAlert)))
   }catch{/* Se mantiene la última lista conocida. */}
  }
  void load()
  const timer=setInterval(load,60000)
  document.addEventListener('visibilitychange',load)
  window.addEventListener('online',load)
  return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);window.removeEventListener('online',load)}
 },[uid])
 const alerts=unacknowledgedAlerts(rows,acked)
 const acknowledge=useCallback(()=>{
  if(!uid)return
  setAcked(previous=>{
   const next=acknowledgeAlerts(rowsRef.current,previous)
   saveAckedAlerts(uid,next)
   return next
  })
 },[uid])
 return {alerts,count:alerts.length,acknowledge}
}
