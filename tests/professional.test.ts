import {describe,it,expect,vi} from 'vitest'
import {freshRepo} from './helpers'
vi.mock('../src/data/instance',async()=>({repo:(await import('./helpers')).freshRepo()}))
import {repo} from '../src/data/instance'
import {archiveSharedCase,createProfessionalPatient,appendProfessionalNote,professionalCases,removeProfessionalCase} from '../src/data/professional'
import {createBackup,serializeBackup,restoreBackup} from '../src/data/backup'
import {notePdf,noteText,noteHtml} from '../src/report/clinicalNote'
describe('pacientes profesionales independientes',()=>{
 it('permite crear paciente sin dueño en Mimuko, exporta informe y conserva consultas en copia',async()=>{
  const id=await createProfessionalPatient({name:'Luna',species:'dog',sex:'female',allergies:[],conditions:[]})
  expect(await repo.listPets()).toEqual([])
  const n=await appendProfessionalNote(id,{author:'Dra. Test',clinic:'Clínica',reason:'Consulta de prueba',findings:'Exploración',assessment:'Observaciones',plan:'Seguimiento'})
  expect(noteText('Luna',n)).toContain('Identidad del autor no verificada')
  expect((await noteHtml('Luna',n).text())).not.toMatch(/src="https?:|href="https?:/)
  expect((await notePdf('Luna',n).text()).slice(0,5)).toBe('%PDF-')
  const b=freshRepo()
  await restoreBackup(b,serializeBackup(await createBackup(repo)))
  expect((await b.db.professionalCases.get(id))?.notes).toHaveLength(1)
  await removeProfessionalCase(id);expect(await professionalCases()).toHaveLength(0)
  await b.wipeAll();expect(await b.db.professionalCases.count()).toBe(0)
 })
})

it('conserva las consultas locales y actualiza la compartida sin duplicarla',async()=>{
 const id=await createProfessionalPatient({name:'Oso',species:'dog',sex:'male',allergies:[],conditions:[]})
 const local=await appendProfessionalNote(id,{author:'Eva',clinic:'Centro',reason:'Local',findings:'',assessment:'',plan:''})
 const snapshot=(await repo.db.professionalCases.get(id))!.snapshot
 const grant={reader:'vet',grantId:'grant',expiresAt:Date.now()+10000}
 const shared={...local,id:'shared-note',reason:'Vacuna'}
 await archiveSharedCase(snapshot,[shared],grant)
 await archiveSharedCase(snapshot,[{...shared,reason:'Revisión'}],grant)
 expect((await repo.db.professionalCases.get(id))?.notes.map(n=>n.reason)).toEqual(['Local','Revisión'])
})
