import {describe,it,expect} from 'vitest'
import {freshRepo} from './helpers'
import {clinicalSnapshot,parseClinicalSnapshot} from '../src/domain/clinicalSnapshot'
import {encryptPortable,decryptPortable,CLINICAL_FORMAT} from '../src/data/encryptedBackup'
describe('intercambio clínico independiente',()=>{
 it('excluye gastos, seguro, notas privadas y otras mascotas, y cifra la copia',async()=>{
  const r=freshRepo()
  const p=await r.createPet({name:'Luna',species:'dog',sex:'female',vet:{phone:'privado'},conditions:[],allergies:[],notes:'secreto',ownerName:'Titular',ownerPhone:'+34000000000'})
  const q=await r.createPet({name:'Otro animal',species:'cat',sex:'male',vet:{},conditions:[],allergies:[]})
  await r.addHealthItem({petId:p.id,kind:'insurance',title:'Póliza privada',date:'2026-01-01',source:'owner',completedAt:'2026-01-01T10:00:00Z'})
  await r.addHealthItem({petId:p.id,kind:'vaccine',title:'Vacuna',date:'2026-01-01',source:'owner',completedAt:'2026-01-01T10:00:00Z'})
  const s=clinicalSnapshot(await r.exportAll(),p.id)
  const shared=clinicalSnapshot(await r.exportAll(),p.id,false,new Date(),true)
  expect(parseClinicalSnapshot(JSON.stringify(shared),true).pet.ownerPhone).toBe('+34000000000')
  expect(s.pet.ownerPhone).toBeUndefined()
  expect(s.pet.ownerName).toBeUndefined()
  const plain=JSON.stringify(s)
  expect(plain).not.toContain('secreto');expect(plain).not.toContain('privado');expect(plain).not.toContain(q.id);expect(plain).not.toContain('Póliza privada')
  expect(s.healthItems.map(h=>h.title)).toEqual(['Vacuna'])
  const password='una frase de prueba suficientemente larga',encrypted=await encryptPortable(plain,password,CLINICAL_FORMAT)
  expect(encrypted).not.toContain('Luna')
  expect(parseClinicalSnapshot(await decryptPortable(encrypted,password,CLINICAL_FORMAT)).pet.name).toBe('Luna')
  await expect(decryptPortable(encrypted,password)).rejects.toThrow()
 })
})
