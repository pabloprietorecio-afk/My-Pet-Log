import test from 'node:test'
import assert from 'node:assert/strict'
import {getFirestore} from 'firebase-admin/firestore'
import {clinicWhatsApp,sendClinicWhatsApp} from './index.js'

test('programa, sustituye, cancela y entrega una vez desde el número vinculado',async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST)
 assert.equal(process.env.GCLOUD_PROJECT,'demo-petlog')
 const db=getFirestore(),uid='test-wa-clinic',auth={uid,token:{email_verified:true}}
 await db.doc('professionalProfiles/'+uid).set({clinic:'Clínica de prueba'})
 await db.doc('clinicWhatsAppChannels/'+uid).set({number:'+34000000000',token:'fake-token',phoneId:'fake-id',generation:'instance',template:'APPROVED'})
 const grant=db.doc('clinicalGrants/test-active')
 await grant.set({owner:"owner",active:true,reader:uid,expiresAt:new Date('2099-12-31')})
 const note=grant.collection('consultations').doc('test-visit')
 await note.set({author:uid,iv:'first'})
 const input={action:'schedule',id:note.id,grant:grant.id,iv:'first',enabled:true,consent:true,phone:'+34600000000',date:'2099-03-30',zone:'Europe/Madrid'}
 const schedule=(revision,updates={})=>clinicWhatsApp.run({auth,data:{...input,revision,...updates}})
 const read=async()=>(await db.collection('clinicWhatsAppReminders').where('uid','==',uid).get()).docs
 await assert.rejects(schedule(1,{grant:'local'}))
 const authorize=(uid,active)=>clinicWhatsApp.run({auth:{uid},data:{action:'ownerConsent',grant:grant.id,phone:'600000000',active}})
 await assert.rejects(schedule(1))
 await assert.rejects(authorize(uid,true))
 await authorize('owner',true)
 await assert.rejects(schedule(1,{phone:'+34611111111'}))
 await schedule(Number.MAX_SAFE_INTEGER)
 assert.equal((await read()).length,2)
 const historyIds=async()=> (await clinicWhatsApp.run({auth,data:{action:'history'}})).items.map(item=>item.id)
 const firstIds=await historyIds()
 assert.equal(new Set(firstIds).size,2)
 assert.deepEqual(await historyIds(),firstIds)
 await note.update({iv:'second'})
 await schedule(2,{date:'2099-04-04',iv:'second'})
 assert.ok((await historyIds()).every(id=>id&&!firstIds.includes(id)))
 await assert.rejects(schedule(1))
 assert.ok((await read()).every(d=>d.get('date')==='2099-04-04'))
 await schedule(3,{enabled:false,iv:'second'})
 assert.equal((await read()).length,0)
 await assert.rejects(schedule(4,{iv:'second'}))
 await note.update({iv:'third'})
 await schedule(4,{iv:'third'})
 await db.doc('clinicWhatsAppChannels/'+uid).update({generation:'reconnected'})
 const [job]=await read(),calls=[]
 await job.ref.update({due:Date.now()-1,scheduled:Date.now()-1})
 const fetchOriginal=globalThis.fetch
 globalThis.fetch=async(url,options)=>{
  if(String(url).includes('graph.facebook.com')){calls.push(JSON.parse(options.body));return new Response('{}',{status:200})}
  return fetchOriginal(url,options)
 }
 try{await sendClinicWhatsApp.run({});await sendClinicWhatsApp.run({})}
 finally{globalThis.fetch=fetchOriginal}
 assert.equal(calls.length,1)
 assert.equal((await job.ref.get()).get('state'),'sent')
 assert.equal(calls[0].to,'34600000000')
 assert.equal(calls[0].template.components[0].parameters[0].text,'30/03/2099')
 const other=(await read()).find(d=>d.id!==job.id)
 await other.ref.update({due:Date.now()-1,scheduled:Date.now()-1})
 globalThis.fetch=async(url,options)=>String(url).includes('graph.facebook.com')?new Response('{}',{status:400}):fetchOriginal(url,options)
 try{await sendClinicWhatsApp.run({})}finally{globalThis.fetch=fetchOriginal}
 const history=await clinicWhatsApp.run({auth,data:{action:'history'}})
 assert.deepEqual(history.items.map(i=>i.state).sort(),['failed','sent'])
 await schedule(5,{enabled:false,grant:'local'})
 assert.equal((await read()).length,0)
 await note.update({iv:'fourth'})
 await schedule(6,{iv:'fourth'})
 await authorize('owner',false)
 const revoked=await clinicWhatsApp.run({auth,data:{action:'history'}})
 assert.ok(revoked.items.every(i=>i.state==='unauthorized'))
 await authorize('owner',true)
 for(const doc of await read())await doc.ref.update({due:Date.now()-1,scheduled:Date.now()-1})
 globalThis.fetch=async()=>{calls.push('unexpected');throw Error()}
 try{await sendClinicWhatsApp.run({})}finally{globalThis.fetch=fetchOriginal}
 assert.equal(calls.length,1)
 assert.ok((await read()).every(d=>d.get('state')==='failed'))
 await job.ref.update({state:'claimed',claim:'lost',claimedAt:Date.now()-700000})
 await sendClinicWhatsApp.run({})
 assert.equal((await job.ref.get()).get('state'),'unknown')
 await schedule(7,{enabled:false,iv:'fourth'})
})

test('un permiso revocado bloquea los avisos de la historia compartida',async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST)
 assert.equal(process.env.GCLOUD_PROJECT,'demo-petlog')
 const db=getFirestore(),uid='revoked-test-vet',auth={uid,token:{email_verified:true}}
 const grant=db.doc('clinicalGrants/test-wa-grant')
 await db.doc('professionalProfiles/'+uid).set({clinic:'Clínica de prueba'})
 await db.doc('clinicWhatsAppChannels/'+uid).set({phoneId:'fake-id',generation:'instance',template:'APPROVED'})
 await grant.set({owner:"owner",active:true,reader:uid,expiresAt:new Date('2099-01-01')})
 await grant.collection('consultations').doc('note').set({author:uid,iv:'version'})
 await clinicWhatsApp.run({auth:{uid:'owner'},data:{action:'ownerConsent',grant:grant.id,active:true,phone:'600000000'}})
 await clinicWhatsApp.run({auth,data:{action:'schedule',id:'note',grant:grant.id,iv:'version',enabled:true,consent:true,phone:'+34600000000',date:'2098-03-30',zone:'Europe/Madrid',revision:1}})
 await grant.update({active:false})
 const queue=db.collection('clinicWhatsAppReminders').where('uid','==',uid)
 const rows=await queue.get()
 assert.equal(rows.size,2)
 for(const doc of rows.docs)await doc.ref.update({due:Date.now()-1,scheduled:Date.now()-1})
 await sendClinicWhatsApp.run({})
 assert.ok((await queue.get()).docs.every(d=>d.get('state')==='failed'))
})
