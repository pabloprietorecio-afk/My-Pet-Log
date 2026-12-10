import {describe,it,expect} from 'vitest'
import {encodeSnapshot,decodeSnapshot,parseGrantCode,grantCode} from '../src/clinic/access'
import {newRawKey,randomToken} from '../src/sync/crypto'
import {clinicalSnapshot} from '../src/domain/clinicalSnapshot'
import {freshRepo} from './helpers'
describe('paquetes clínicos para acceso revocable',()=>{
 it('autentica cada fragmento, versión, destino y orden; no admite fragmentos omitidos',async()=>{
  const r=freshRepo(),p=await r.createPet({name:'Luna',species:'dog',sex:'female',vet:{},conditions:[],allergies:[]})
  const snap=clinicalSnapshot(await r.exportAll(),p.id)
  const ref={id:randomToken(16),key:newRawKey()},version=randomToken(16)
  const chunks=await encodeSnapshot(ref,snap,version)
  expect(parseGrantCode(grantCode(ref))).toEqual(ref)
  expect((await decodeSnapshot(ref,version,chunks.length,chunks)).pet.id).toBe(p.id)
  await expect(decodeSnapshot(ref,'otra',chunks.length,chunks)).rejects.toThrow()
  await expect(decodeSnapshot({...ref,id:randomToken(16)},version,chunks.length,chunks)).rejects.toThrow()
  await expect(decodeSnapshot(ref,version,chunks.length,[])).rejects.toThrow()
 })
})
