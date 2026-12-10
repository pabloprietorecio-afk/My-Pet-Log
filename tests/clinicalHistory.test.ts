import {describe,it,expect} from 'vitest'
import {clinicalHistory,groupHistory,historyWindow,symptomComparison} from '../src/domain/clinicalHistory'
import {d} from './helpers'
import type {EventType,LogEvent,HealthItem} from '../src/domain/types'
const at=d('2026-12-10 10:00').toISOString(),now=d('2026-12-11 12:00')
const entity={createdAt:at,updatedAt:at}
const type:EventType={...entity,id:'v',petId:'p',key:'vomit',label:'Vómito',emoji:'',input:'level',order:0,hidden:false}
const event:LogEvent={...entity,id:'e',petId:'p',typeId:'v',at,level:3}
const h:HealthItem={...entity,id:'h',petId:'p',kind:'vaccine',title:'Vacuna',date:'2026-12-10',source:'owner',completedAt:at}
describe('historia clínica visual',()=>{
 it('excluye seguros, otras mascotas, eventos borrados y cuidados futuros',()=>{
  const rows=clinicalHistory('p',[type],[event,{...event,id:'deleted',deletedAt:at},{...event,id:'foreign',petId:'q'}],[],[],[h,{...h,id:'ins',kind:'insurance'},{...h,id:'pending',completedAt:undefined}],now)
  expect(rows.map(r=>r.id).sort()).toEqual(['event:e','health:h'])
  expect(groupHistory(rows,'life')[0].milestones).toHaveLength(2)
  expect(groupHistory(rows,'day')[0].key).toBe('2026-12-10')
  const c=symptomComparison(rows,'2026-12-10',now)
  expect(c.before.days).toBe(0);expect(c.after.counts.get('Vómito')).toBe(1)
 })
 it('limita el extremo temporal al presente',()=>{
  const r=historyWindow('week',d('2026-12-13'),d('2026-01-01'),now)
  expect(r.to).toEqual(now)
 })
})
