import {describe,it,expect,vi} from 'vitest'
import {ClinicalAccess,grantCode,parseGrantCode} from '../src/clinic/access'
import {clinicalSnapshot} from '../src/domain/clinicalSnapshot'
import {freshRepo} from './helpers'
vi.mock('../src/data/instance',async()=>({repo:(await import('./helpers')).freshRepo()}))
import {repo as phone} from '../src/data/instance'
import {receiveAppointments} from '../src/data/clinicalAppointments'
const auth=process.env.FIREBASE_AUTH_EMULATOR_HOST,firestore=process.env.FIRESTORE_EMULATOR_HOST
const local=/^(127\.0\.0\.1|localhost):\d+$/
const run=auth&&firestore&&local.test(auth)&&local.test(firestore)&&process.env.MIMUKO_CLINIC_FIXTURES==='1'?describe:describe.skip
const config={apiKey:'demo-key',projectId:'demo-petlog',appId:'demo'}
const create=(role:'owner'|'vet',name:string)=>new ClinicalAccess(role,config,{name,emulator:{auth:auth!,firestore:firestore!}})
const password='demo-test-password-only'
run('Acceso clínico real contra emuladores',()=>{
 it('limita el equipo a salas y horarios, respeta lectura y revocación',async()=>{
   const admin=create('vet','admin-team'),user=create('vet','user-team')
   const {getApp}=await import('firebase/app')
   const {getFirestore,doc,setDoc,getDoc,deleteDoc}=await import('firebase/firestore/lite')
   try{
    const a=await admin.login('vet@example.invalid',password),b=await user.login('other@example.invalid',password)
    const root='clinicTeams/'+a.uid
    const db=getFirestore(getApp('user-team')),boss=getFirestore(getApp('admin-team'))
    const member=doc(boss,root+'/members/'+b.uid)
    const slot=doc(db,root+'/days/2031-02-01/slots/1-10:30')
    const data={room:'1',time:'10:30',staff:b.uid}
    await expect(getDoc(slot)).rejects.toThrow()
    await setDoc(member,{role:'read'})
    expect((await getDoc(slot)).exists()).toBe(false)
    await expect(setDoc(slot,data)).rejects.toThrow()
    await expect(setDoc(doc(db,member.path),{role:'schedule'})).rejects.toThrow()
    await setDoc(member,{role:'schedule'})
    await expect(setDoc(slot,{...data,notes:'confidencial'})).rejects.toThrow()
    // Only the transactional callable can write, including for the team owner.
    await expect(setDoc(doc(boss,slot.path),data)).rejects.toThrow()
    await expect(setDoc(slot,data)).rejects.toThrow()
    await deleteDoc(member)
    await expect(getDoc(slot)).rejects.toThrow()
    await expect(deleteDoc(slot)).rejects.toThrow()
    await expect(deleteDoc(doc(boss,slot.path))).rejects.toThrow()
   }finally{await admin.logout();await user.logout()}
 },60000)
 it('vincula el PC, sincroniza la agenda y rechaza conflictos y accesos revocados',async()=>{
  const owner=create('owner','family'),mobile=create('vet','mobile'),pc=create('vet','desktop'),other=create('vet','outside')
  try{
   await owner.ownerLogin('owner@example.invalid',password)
   const {uid}=await mobile.login('vet@example.invalid',password)
   await pc.login('vet@example.invalid',password)
   await other.login('other@example.invalid',password)
   const pet=await phone.createPet({name:'Oso',species:'dog',sex:'male',vet:{},conditions:[],allergies:[]})
   const grant=await owner.create(pet.id,uid,false,7)
   await owner.publish(grant,clinicalSnapshot(await phone.exportAll(),pet.id))
   const directory=await mobile.createDirectory()
   await mobile.addDirectoryEntry(directory,parseGrantCode(grantCode(grant)))
   await expect(other.directoryEntries(directory)).rejects.toThrow()
   await expect(pc.directoryEntries({...directory,key:grant.key})).rejects.toThrow()
   const [ref]=await pc.directoryEntries(directory)
   const booking={booking:true,reason:'Vacuna',assessment:'',findings:'',plan:'',followup:'2031-02-01',followupTime:'13:00'}
   const {id,iv}=await pc.saveConsultation(ref,booking)
   const sync=async()=>receiveAppointments(grant,await owner.consultations(grant))
   await sync();await sync()
   expect(await phone.db.healthItems.toArray()).toMatchObject([{time:'13:00',title:'Vacuna'}])
   const [note]=(await mobile.read(ref)).notes
   const update=await mobile.saveConsultation(ref,{...booking,followupTime:'14:30'},id,note.revision)
   await expect(pc.saveConsultation(ref,booking,id,iv)).rejects.toThrow()
   await sync()
   expect(await phone.db.healthItems.toArray()).toMatchObject([{time:'14:30'}])
   await pc.saveConsultation(ref,{...booking,followup:'',followupTime:''},id,update.iv)
   await sync()
   expect((await phone.db.healthItems.toArray())[0].deletedAt).toBeTruthy()
   await owner.revoke(ref)
   await expect(pc.read(ref)).rejects.toThrow()
  }finally{await Promise.all([owner,mobile,pc,other].map(a=>a.logout()))}
 },60000)
 it('autentica, comparte, actualiza, conserva consulta acreditada, recupera permisos y revoca',async()=>{
  const owner=create('owner','owner-flow'),vet=create('vet','vet-flow'),other=create('vet','other-flow'),recovered=create('owner','owner-recovered'),unverified=create('owner','owner-unverified')
  try{
   await expect(unverified.ownerLogin('unverified@example.invalid',password)).rejects.toThrow()
   const session=await owner.ownerLogin('owner@example.invalid',password)
   const identity=await vet.login('vet@example.invalid',password)
   await other.login('other@example.invalid',password)
   const repo=freshRepo(),pet=await repo.createPet({name:'Paciente sintético',species:'dog',sex:'female',vet:{phone:'private'},conditions:[],allergies:[],notes:'private note'})
   const type=(await repo.listEventTypes(pet.id)).find(t=>t.key==='vomit')!
   await expect(owner.create(pet.id,'unknown-vet',false,7)).rejects.toThrow()
   const grant=await owner.create(pet.id,identity.uid,false,7)
   expect(grant.owner).toBe(session.uid)
   await owner.publish(grant,clinicalSnapshot(await repo.exportAll(),pet.id))
   const ref=parseGrantCode(grantCode(grant))
   await expect(other.read(ref)).rejects.toThrow()
   let data=await vet.read(ref)
   expect(data.snapshot.pet.name).toBe(pet.name)
   expect(JSON.stringify(data.snapshot)).not.toContain('private')
   await repo.addEvent({petId:pet.id,typeId:type.id,note:'Observación sintética'})
   await owner.publish(grant,clinicalSnapshot(await repo.exportAll(),pet.id))
   data=await vet.read(ref)
   expect(data.snapshot.events.some(e=>e.note==='Observación sintética')).toBe(true)
   await vet.addConsultation(ref,{reason:'Consulta de prueba',findings:'Exploración',assessment:'Observación',plan:'Seguimiento'})
   const notes=await owner.consultations(ref)
   expect(notes).toHaveLength(1);expect(notes[0].author).toBe(identity.uid)
   const corrected={reason:'Motivo corregido',findings:'',assessment:'',plan:'Seguimiento',visitAt:'2026-01-01T10:00:00.000Z'}
   await vet.addConsultation(ref,corrected,notes[0].id)
   expect(await owner.consultations(ref)).toEqual([expect.objectContaining({id:notes[0].id,author:identity.uid,reason:corrected.reason,at:corrected.visitAt})])
   await recovered.ownerLogin('owner@example.invalid',password)
   expect((await recovered.listOwnerGrants()).find(g=>g.id===grant.id)?.professional).toMatchObject({uid:identity.uid,name:identity.name,clinic:identity.clinic})
   await recovered.revoke({id:grant.id})
   await expect(vet.addConsultation(ref,corrected,notes[0].id)).rejects.toThrow()
   await expect(vet.read(ref)).rejects.toThrow()
   await expect(vet.addConsultation(ref,{reason:'No autorizado',findings:'',assessment:'',plan:''})).rejects.toThrow()
   expect(await owner.consultations(ref)).toHaveLength(1)
  }finally{await Promise.all([owner,vet,other,recovered,unverified].map(a=>a.logout().catch(()=>{})))}
 },60000)
 it('identifica al profesional en permisos repetidos sin consultas y después de revocar',async()=>{
  const owner=create('owner','device-permissions'),vet=create('vet','alias-permissions')
  try{
   await owner.deviceOwner()
   const profile=await vet.claimAlias('other@example.invalid',password,'pablo-vet','Pablo Vet','Clínica Norte')
   const a=await owner.create('oso',profile.uid,false,7,profile.alias)
   const b=await owner.create('luna',profile.uid,false,30,profile.alias)
   await owner.revoke(a)
   const permissions=await owner.listOwnerGrants()
   expect(permissions).toHaveLength(2)
   expect(permissions.find(g=>g.id===a.id)).toMatchObject({professional:profile,active:false})
   expect(permissions.find(g=>g.id===b.id)).toMatchObject({professional:profile,active:true})
  }finally{await owner.logout();await vet.logout()}
 },60000)
})

run('Archivo profesional entre web y Android',()=>{
 it('sincroniza fichas privadas, agenda, fotos grandes y ediciones offline sin cruzar cuentas',async()=>{
   const {Archive}=await import('../src/web/archive')
   const {syncPatients}=await import('../src/clinic/privateSync')
   const {professionalCases,createProfessionalPatient,appendProfessionalNote,updateProfessionalPatient}=await import('../src/data/professional')
   const session=new Map<string,string>()
   vi.stubGlobal('localStorage',{getItem:(k:string)=>session.get(k),setItem:(k:string,v:string)=>session.set(k,v),removeItem:(k:string)=>session.delete(k)})
   vi.stubGlobal('sessionStorage',{getItem:(k:string)=>session.get(k),setItem:(k:string,v:string)=>session.set(k,v),removeItem:(k:string)=>session.delete(k)})
   const vet=create('vet','mimuko-clinic-vet')
   try{
    const user=await vet.login('vet@example.invalid',password)
    const web=await Archive.unlock(user,password)
    const id=await web.addPatient({name:'Luna web',species:'dog',ownerName:'Test'})
    const read=async()=> (await web.list()).patients.get(id)!
    const visit={reason:'Consulta',findings:'',plan:'Revisión',assessment:'',followup:'2031-02-04',followupTime:'10:00'}
    await web.save(await read(),visit)
    Archive.clear(user.uid)
    expect(await Archive.resume(user)).toBeNull()
    await expect(Archive.unlock(user,'wrong')).rejects.toThrow('recovery')
    const mobile=await Archive.unlock(user,password)
    const sync=async()=>syncPatients(mobile,user,(await mobile.list(true)).patients,()=>true)
    expect(await sync()).toEqual([])
    const first=(await professionalCases(user.uid)).find(c=>c.snapshot.pet.id===id)!
    expect(first.notes[0]).toMatchObject(visit)
    expect(await professionalCases('other')).not.toContainEqual(first)
    const fields={name:'Luna móvil',species:'cat' as const,sex:'female' as const,allergies:[],conditions:[]}
    const local=await createProfessionalPatient(fields,[],user.uid)
    await appendProfessionalNote(local,{...visit,author:user.name,clinic:user.clinic})
    const row=(await phone.db.professionalCases.get(local))!
    const photo='data:image/jpeg;base64,'+'a'.repeat(780000)
    await phone.db.professionalCases.update(local,{snapshot:{...row.snapshot,pet:{...row.snapshot.pet,photo}}})
    expect(await sync()).toEqual([])
    expect(await sync()).toEqual([])
    const online=(await web.list()).patients
    expect(online.size).toBe(2)
    expect(online.get(row.snapshot.pet.id)?.notes).toHaveLength(1)
    expect(online.get(row.snapshot.pet.id)?.snapshot.pet.photo===photo).toBe(true)
    const patient=await read()
    await web.save(patient,{...visit,reason:'Cita cambiada'},patient.notes[0])
    await updateProfessionalPatient(first.id,{...fields,name:'Cambio en móvil'})
    expect(await sync()).toEqual([])
    expect((await read()).snapshot.pet.name).toBe('Cambio en móvil')
    expect((await phone.db.professionalCases.get(first.id))!.notes[0].reason).toBe('Cita cambiada')
    await web.updatePortrait(await read(),'blue')
    await updateProfessionalPatient(first.id,{...fields,name:'Sin conexión'})
    expect(await sync()).toEqual([expect.stringContaining('ambos dispositivos')])
    expect((await read()).snapshot.pet.name).toBe('Cambio en móvil')
    expect((await phone.db.professionalCases.get(first.id))!.snapshot.pet.name).toBe('Sin conexión')
    expect((await professionalCases(user.uid)).filter(c=>c.cloud)).toHaveLength(2)
   }finally{await vet.logout();vi.unstubAllGlobals()}
 },60000)
})
