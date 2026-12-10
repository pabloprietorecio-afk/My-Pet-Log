import {describe,it,expect,vi} from 'vitest'
vi.mock('../src/data/instance',async()=>({repo:(await import('./helpers')).freshRepo()}))
import {repo} from '../src/data/instance'
import {createProfessionalPatient} from '../src/data/professional'
import {notePdf,noteText,noteHtml} from '../src/report/clinicalNote'
import {readReport,fromText} from '../src/report/readReport'
import {importReport} from '../src/data/importReport'
import {decodeReport} from '../src/report/portable'
import {buildReport,makePeriod} from '../src/domain/report'
import {htmlBlob} from '../src/report/export'

const pet={name:'Lúa',species:'dog' as const,sex:'female' as const,allergies:[],conditions:[],vet:{}}
describe('intercambio de informes',()=>{
 it('importa PDF de consulta en ambos roles y reconoce el mismo informe en texto y HTML',async()=>{
   const owner=await repo.createPet(pet),vet=await createProfessionalPatient(pet)
   const n={id:'consulta-1',at:new Date().toISOString(),reason:'Vacuna',author:'Eva',clinic:'Clínica',assessment:'Bien',plan:'Revisar',findings:'Sin fiebre'}
   const result=await readReport(new File([notePdf(pet.name,n)],'consulta.pdf'))
   expect(result.report.notes).toEqual([n])
   expect(await importReport(result,owner.id,false)).toBe(1)
   expect(await importReport(result,vet,true)).toBe(1)
   expect(await importReport(await fromText(noteText(pet.name,n),'Consulta'),vet,true)).toBe(0)
   const html=await noteHtml(pet.name,n).text()
   expect(decodeReport(html.match(/name="mimuko-report" content="([^"]+)"/)![1])).toEqual(result.report)
 })
 it('reconstruye los eventos del informe del dueño en las dos fichas',async()=>{
   const owner=await repo.createPet(pet,8)
   const events=await repo.db.events.where('petId').equals(owner.id).toArray()
   const types=await repo.db.eventTypes.where('petId').equals(owner.id).toArray()
   const now=new Date(),model=buildReport({pet:owner,types,events,treatments:[],doseLogs:[],now,period:makePeriod('7d',now)})
   const html=await htmlBlob(model).text()
   const report=decodeReport(html.match(/name="mimuko-report" content="([^"]+)"/)![1])!
   expect(report.snapshot?.events[0].value).toBe(8)
   const pdf={report}
   expect(pdf.report).toEqual(report)
   const other=await repo.createPet(pet),vet=await createProfessionalPatient(pet)
   expect(await importReport(pdf,other.id,false)).toBeGreaterThan(0)
   expect(await importReport(pdf,vet,true)).toBeGreaterThan(0)
   expect(await importReport(pdf,other.id,false)).toBe(0)
   expect((await repo.db.professionalCases.get(vet))?.snapshot.events[0].value).toBe(8)
 })
})
