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
  const html=await noteHtml('Luna',n).text()
  expect(noteText('Luna',n)).toContain('https://mimukoapp.github.io/')
  expect(await notePdf('Luna',n).text()).toContain('https://mimukoapp.github.io/')
  expect(html.match(/(?:src|href)="https?:[^"]*"/g)).toEqual(['href="https://mimukoapp.github.io/"'])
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
 const shared={...local,id:'shared-note',reason:'Vacuna',reminderPhone:'+34600000000'}
 await archiveSharedCase(snapshot,[shared],grant)
 await archiveSharedCase(snapshot,[{...shared,reason:'Revisión'}],grant)
 expect((await repo.db.professionalCases.get(id))?.notes.map(n=>n.reminderGrant)).toEqual([undefined,grant.grantId])
 expect((await repo.db.professionalCases.get(id))?.notes.map(n=>n.reason)).toEqual(['Local','Revisión'])
})

it('recupera varias fichas cifradas con sus consultas sin duplicarlas al importar de nuevo',async()=>{
 const {exportCases,importCases}=await import('../src/data/professionalExport')
 const rows=[]
 for(const name of ['Nube','Trueno']){
  const id=await createProfessionalPatient({name,species:'dog',sex:'unknown',conditions:[],allergies:[]})
  await appendProfessionalNote(id,{author:'Eva',clinic:'Centro',reason:'Control',assessment:'',findings:'',plan:''})
  rows.push((await repo.db.professionalCases.get(id))!)
  await removeProfessionalCase(id)
 }
 const file=await exportCases(rows,'contraseña-de-prueba')
 await expect(importCases(file,'incorrecta')).rejects.toThrow()
 await importCases(file,'contraseña-de-prueba')
 await importCases(file,'contraseña-de-prueba')
 for(const row of rows){
  const found=(await professionalCases()).filter(c=>c.snapshot.pet.id===row.snapshot.pet.id)
  expect(found).toHaveLength(1)
  expect(found[0].notes).toEqual(row.notes)
 }
})

it('actualiza foto y perfil compartidos, conserva consultas y respeta el borrado local',async()=>{
 const {refreshArchivedSnapshot}=await import('../src/data/professional')
 const id=await createProfessionalPatient({name:'Perla',species:'dog',sex:'female',allergies:[],conditions:[]})
 const local=await appendProfessionalNote(id,{author:'Eva',clinic:'Centro',reason:'Consulta',assessment:'',findings:'',plan:''})
 const snapshot=(await repo.db.professionalCases.get(id))!.snapshot
 await archiveSharedCase(snapshot,[],{reader:'vet',grantId:'g',expiresAt:Date.now()+10000})
 const updated={...snapshot,pet:{...snapshot.pet,name:'Perlita',photo:'data:image/png;base64,AAAA'}}
 await refreshArchivedSnapshot(id,'g',undefined,updated,'v2')
 const row=await repo.db.professionalCases.get(id)
 expect(row?.snapshot.pet).toMatchObject({name:'Perlita',photo:updated.pet.photo})
 expect(row?.notes).toEqual([local])
 await refreshArchivedSnapshot(id,'g',undefined,snapshot,'old')
 expect((await repo.db.professionalCases.get(id))?.shared?.version).toBe('v2')
 await removeProfessionalCase(id)
 await refreshArchivedSnapshot(id,'g','v2',snapshot,'v3')
 expect((await professionalCases()).some(r=>r.id===id)).toBe(false)
})
