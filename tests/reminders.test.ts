import {describe,it,expect} from 'vitest'
import {reminderTimes,DEFAULT_REMINDERS} from '../src/domain/reminders'
import type {Treatment,DoseLog,HealthItem} from '../src/domain/types'
import {d} from './helpers'
const stamp='2026-12-10T00:00:00.000Z'
const t:Treatment={id:'t',petId:'p',name:'test',dose:1,unit:'mg',mode:'scheduled',times:['08:00','20:00'],everyDays:1,startDate:'2026-12-10',endDate:'2026-12-10',graceMinutes:30,createdAt:stamp,updatedAt:stamp}
const h:HealthItem={id:'h',petId:'p',kind:'visit',title:'test',date:'2026-12-10',time:'10:00',source:'owner',createdAt:stamp,updatedAt:stamp}
describe('avisos',()=>{
 it('excluye tomas registradas y tareas terminadas; no activa avisos sin permiso del usuario',()=>{
  const now=d('2026-12-10 07:00'),slot=d('2026-12-10 08:00').toISOString()
  const l:DoseLog={id:'l',petId:'p',treatmentId:t.id,at:slot,scheduledAt:slot,status:'given',createdAt:stamp,updatedAt:stamp}
  expect(reminderTimes([t],[l],[h],DEFAULT_REMINDERS,now)).toEqual([])
  expect(reminderTimes([t],[l],[h],{...DEFAULT_REMINDERS,enabled:true,leadMinutes:15},now)).toEqual([d('2026-12-10 09:45').getTime(),d('2026-12-10 19:45').getTime()])
  expect(reminderTimes([t],[l],[{...h,completedAt:stamp}],{...DEFAULT_REMINDERS,enabled:true,medication:false},now)).toEqual([])
 })
})
