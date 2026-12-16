import {describe,it,expect,vi} from 'vitest'
vi.mock('../src/data/instance',async()=>({repo:(await import('./helpers')).freshRepo()}))
import {repo} from '../src/data/instance'
import {receiveAppointments} from '../src/data/clinicalAppointments'

describe('citas recibidas del profesional',()=>{
 it('crea, reprograma y cancela la misma cita en la agenda de la mascota',async()=>{
   const pet=await repo.createPet({name:'Oso',species:'dog',sex:'male',vet:{},allergies:[],conditions:[]})
   const grant={id:'g1',key:'k',petId:pet.id,owner:'owner',reader:'eva',documents:false,expiresAt:Date.now()+10000}
   const note={id:'n1',at:new Date().toISOString(),author:'eva',name:'Eva',clinic:'Clínica',reason:'Revisión',plan:'',assessment:'',findings:'',followup:'2027-01-05',followupTime:'12:30'}
   await receiveAppointments(grant,[note])
   await receiveAppointments(grant,[note])
   expect((await repo.db.healthItems.toArray()).filter(i=>!i.completedAt)).toMatchObject([{petId:pet.id,date:'2027-01-05',time:'12:30',title:'Revisión'}])
   const appointment='vet-appointment-g1-n1'
   await expect(repo.updateHealthItem(appointment,{time:'17:45'})).rejects.toThrow()
   await expect(repo.completeHealthItem(appointment)).rejects.toThrow()
   await expect(repo.deleteHealthItem(appointment)).rejects.toThrow()
   // Una versión anterior permitía cambiar la hora aunque la clínica no hubiese enviado novedades.
   await repo.db.healthItems.update(appointment,{time:'17:45'})
   await receiveAppointments(grant,[note])
   expect((await repo.db.healthItems.get(appointment))?.time).toBe('12:30')
   const personal=await repo.addHealthItem({petId:pet.id,kind:'visit',title:'Mi cita',date:'2027-01-05',source:'owner'})
   await repo.updateHealthItem(personal.id,{time:'17:45'})
   await receiveAppointments(grant,[note])
   expect((await repo.db.healthItems.get(personal.id))?.time).toBe('17:45')
   await repo.completeHealthItem(personal.id)
   await repo.deleteHealthItem(personal.id)
   expect((await repo.db.healthItems.get(personal.id))?.deletedAt).toBeTruthy()
   await receiveAppointments(grant,[{...note,followup:'2027-01-08'}])
   expect((await repo.db.healthItems.toArray()).filter(i=>!i.completedAt)).toMatchObject([{date:'2027-01-08'}])
   await receiveAppointments(grant,[{...note,followup:''}])
   expect((await repo.db.healthItems.get('vet-appointment-g1-n1'))?.deletedAt).toBeTruthy()
   await receiveAppointments(grant,[{...note,reason:'Visita actualizada',followup:''}])
   expect(await repo.db.healthItems.get('vet-visit-g1-n1')).toMatchObject({title:'Visita actualizada',completedAt:note.at,petId:pet.id})
   expect(await repo.db.healthItems.count()).toBe(3)
 })
})
