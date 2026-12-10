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
 const input={action:'schedule',id:'test-visit',enabled:true,consent:true,phone:'+34600000000',date:'2099-03-30',zone:'Europe/Madrid'}
 const schedule=(revision,updates={})=>clinicWhatsApp.run({auth,data:{...input,revision,...updates}})
 const read=async()=>(await db.collection('clinicWhatsAppReminders').where('uid','==',uid).get()).docs
 await schedule(1)
 assert.equal((await read()).length,2)
 await schedule(2,{date:'2099-04-04'})
 await schedule(1)
 assert.ok((await read()).every(d=>d.get('date')==='2099-04-04'))
 await schedule(3,{enabled:false})
 assert.equal((await read()).length,0)
 await schedule(4)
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
 assert.equal(calls[0].to,'34600000000')
 assert.equal(calls[0].template.components[0].parameters[0].text,'30/03/2099')
 await schedule(5,{enabled:false})
})

test('un permiso revocado bloquea los avisos de la historia compartida',async()=>{
 assert.ok(process.env.FIRESTORE_EMULATOR_HOST)
 assert.equal(process.env.GCLOUD_PROJECT,'demo-petlog')
 const db=getFirestore(),uid='revoked-test-vet',auth={uid,token:{email_verified:true}}
 const grant=db.doc('clinicalGrants/test-wa-grant')
 await db.doc('professionalProfiles/'+uid).set({clinic:'Clínica de prueba'})
 await db.doc('clinicWhatsAppChannels/'+uid).set({phoneId:'fake-id',generation:'instance',template:'APPROVED'})
 await grant.set({active:true,reader:uid,expiresAt:new Date('2099-01-01')})
 await grant.collection('consultations').doc('note').set({author:uid,iv:'version'})
 await clinicWhatsApp.run({auth,data:{action:'schedule',id:'note',grant:grant.id,iv:'version',enabled:true,consent:true,phone:'+34600000000',date:'2098-03-30',zone:'Europe/Madrid',revision:1}})
 await grant.update({active:false})
 const queue=db.collection('clinicWhatsAppReminders').where('uid','==',uid)
 const rows=await queue.get()
 assert.equal(rows.size,2)
 for(const doc of rows.docs)await doc.ref.update({due:Date.now()-1,scheduled:Date.now()-1})
 await sendClinicWhatsApp.run({})
 assert.equal((await queue.get()).size,0)
})
