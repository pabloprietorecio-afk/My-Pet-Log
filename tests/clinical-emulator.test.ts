import {describe,it,expect} from 'vitest'
import {ClinicalAccess,grantCode,parseGrantCode} from '../src/clinic/access'
import {clinicalSnapshot} from '../src/domain/clinicalSnapshot'
import {freshRepo} from './helpers'
const auth=process.env.FIREBASE_AUTH_EMULATOR_HOST,firestore=process.env.FIRESTORE_EMULATOR_HOST
const local=/^(127\.0\.0\.1|localhost):\d+$/
const run=auth&&firestore&&local.test(auth)&&local.test(firestore)&&process.env.MIMUKO_CLINIC_FIXTURES==='1'?describe:describe.skip
const config={apiKey:'demo-key',projectId:'demo-petlog',appId:'demo'}
const create=(role:'owner'|'vet',name:string)=>new ClinicalAccess(role,config,{name,emulator:{auth:auth!,firestore:firestore!}})
const password='demo-test-password-only'
run('Acceso clínico real contra emuladores',()=>{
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
   expect((await recovered.listOwnerGrants()).some(g=>g.id===grant.id)).toBe(true)
   await recovered.revoke({id:grant.id})
   await expect(vet.addConsultation(ref,corrected,notes[0].id)).rejects.toThrow()
   await expect(vet.read(ref)).rejects.toThrow()
   await expect(vet.addConsultation(ref,{reason:'No autorizado',findings:'',assessment:'',plan:''})).rejects.toThrow()
   expect(await owner.consultations(ref)).toHaveLength(1)
  }finally{await Promise.all([owner,vet,other,recovered,unverified].map(a=>a.logout().catch(()=>{})))}
 },60000)
})
