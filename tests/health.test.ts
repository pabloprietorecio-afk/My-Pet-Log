import { describe,expect,it } from 'vitest'
import { freshRepo } from './helpers'
import { createBackup,serializeBackup,restoreBackup } from '../src/data/backup'
describe('agenda y archivo sanitario',()=>{
 it('completa una tarea y genera una sola próxima fecha explícita, incluso en concurrencia',async()=>{
   const r=freshRepo()
   const p=await r.createPet({name:'Luna',species:'dog',sex:'female',vet:{},conditions:[],allergies:[]})
   const h=await r.addHealthItem({petId:p.id,kind:'vaccine',title:'Vacuna indicada por el veterinario',date:'2026-12-10',time:'10:00',nextDate:'2027-12-10',source:'owner'})
   await Promise.all([r.completeHealthItem(h.id),r.completeHealthItem(h.id)])
   const rows=await r.listHealthItems(p.id)
   expect(rows).toHaveLength(2)
   expect(rows[0].completedAt).toBeTruthy()
   expect(rows[1]).toMatchObject({date:'2027-12-10',title:h.title})
   expect(rows[1].completedAt).toBeUndefined()
   const b=freshRepo()
   await restoreBackup(b,serializeBackup(await createBackup(r)))
   expect(await b.listHealthItems(p.id)).toHaveLength(2)
   await b.deletePet(p.id)
   expect(await b.listHealthItems(p.id)).toHaveLength(0)
 })
 it('rechaza fechas inexistentes',async()=>{
   const r=freshRepo();const p=await r.createPet({name:'Luna',species:'cat',sex:'female',vet:{},conditions:[],allergies:[]})
   await expect(r.addHealthItem({petId:p.id,kind:'visit',title:'Cita',date:'2026-02-31',source:'owner'})).rejects.toThrow()
 })
})
