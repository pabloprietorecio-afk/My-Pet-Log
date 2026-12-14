import {describe,expect,it,vi} from 'vitest'
import type {ClinicalSnapshot} from '../src/domain/clinicalSnapshot'
import {archiveSharedCase,passportProfileFor,saveSharedPassport,sharedPassportFor,type ProfessionalCase} from '../src/data/professional'
import {visibleProfessionalCases} from '../src/clinic/directory'
import {repo} from '../src/data/instance'

vi.mock('../src/data/instance',async()=>({repo:(await import('./helpers')).freshRepo()}))
const now='2026-12-01T10:00:00Z'
const snapshot=(id:string):ClinicalSnapshot=>({
 format:'mimuko-clinical-v1',exportedAt:now,
 pet:{id,name:'Paciente ficticio',species:'dog',sex:'unknown',conditions:[],allergies:[],vet:{},createdAt:now,updatedAt:now},
 types:[],events:[],treatments:[],doseLogs:[],healthItems:[],
})
const c=(id:string, petId:string, extra:Partial<ProfessionalCase>={}):ProfessionalCase=>({
 id,snapshot:snapshot(petId),notes:[],createdAt:now,updatedAt:now,...extra,
})
const active={reader:'qa-vet',grantId:'grant-a',expiresAt:Date.now()+60_000}

describe('ficha única y pasaporte profesional',()=>{
 it('muestra la ficha compartida una sola vez sin confundir homónimos ni cuentas',()=>{
  const local=c('local','pet-a'),shared=c('shared','pet-a',{shared:active})
  const cloud=c('cloud','pet-a',{cloud:{uid:active.reader}})
  const sameName=c('same-name','pet-b')
  const other=c('other','pet-c',{shared:{...active,reader:'different'}})
  const rows=[local,shared,cloud,sameName,other]
  expect(visibleProfessionalCases(rows,active.reader)).toEqual([shared,sameName])
  expect(rows).toHaveLength(5)
  expect(visibleProfessionalCases(rows,active.reader,active.expiresAt+1)).toEqual([cloud,sameName])
 })
 it('conserva el pasaporte local al refrescar y no cambia la ficha de origen',async()=>{
  const original=snapshot('pet-test')
  const id=await archiveSharedCase(original,[],active)
  const vaccine={kind:'vaccine' as const,date:'2026-12-01',title:'Vacuna ficticia',source:'document' as const,completedAt:now}
  const scan={pet:{passport:{passportNumber:'ES123456789'}},entries:[vaccine]}
  await saveSharedPassport(id,active.reader,active.grantId,scan)
  await saveSharedPassport(id,active.reader,active.grantId,scan)
  const newer={...original,pet:{...original.pet,breed:'Mestizo'}}
  expect(await archiveSharedCase(newer,[],{...active,version:'v2'})).toBe(id)
  const row=await repo.db.professionalCases.get(id)
  const local=sharedPassportFor(row,active.reader,active.grantId)
  expect(row?.snapshot).toEqual(newer)
  expect(passportProfileFor(newer.pet,local)).toMatchObject({breed:'Mestizo',passport:{passportNumber:'ES123456789'}})
  expect(local?.entries).toHaveLength(1)
  expect(sharedPassportFor(row,'different',active.grantId)).toBeUndefined()
  expect(sharedPassportFor(row,active.reader,active.grantId,active.expiresAt+1)).toBeUndefined()
  await expect(saveSharedPassport(id,'different',active.grantId,scan)).rejects.toThrow('Share unavailable')
  await expect(saveSharedPassport(id,active.reader,'other-grant',scan)).rejects.toThrow('Share unavailable')
 })
})
