import {describe,it,expect} from 'vitest'
import {freshRepo} from './helpers'
import {createBackup,serializeBackup} from '../src/data/backup'
import {encryptBackup,decryptBackup,encryptedBackup} from '../src/data/encryptedBackup'
describe('copias portátiles cifradas',()=>{
 it('ida y vuelta, contraseña equivocada y manipulación',async()=>{
   const r=freshRepo()
   await r.createPet({name:'Luna privada',species:'dog',sex:'female',vet:{},conditions:[],allergies:[]})
   const b=await createBackup(r),password='una frase larga de prueba'
   const first=await encryptBackup(b,password),second=await encryptBackup(b,password)
   expect(first).not.toContain('Luna privada')
   expect(first).not.toBe(second)
   expect(encryptedBackup(first)).toBe(true)
   expect(encryptedBackup(serializeBackup(b))).toBe(false)
   expect(await decryptBackup(first,password)).toEqual(b)
   await expect(decryptBackup(first,'contraseña incorrecta')).rejects.toThrow()
   const e=JSON.parse(first);e.ct=(e.ct[0]==='A'?'B':'A')+e.ct.slice(1)
   await expect(decryptBackup(JSON.stringify(e),password)).rejects.toThrow()
   await expect(encryptBackup(b,'corta')).rejects.toThrow()
 })
})
