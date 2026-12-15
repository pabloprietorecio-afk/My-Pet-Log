import {describe,it,expect} from 'vitest'
import {reminderTimes,appointmentReminders,DEFAULT_REMINDERS} from '../src/domain/reminders'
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

describe('avisos de cita',()=>{
 const pet={id:'p',name:'Luna',vet:{clinic:'Clínica Sol'}}
 const cfg={...DEFAULT_REMINDERS,enabled:true}
 const cita={...h,id:'c1',date:'2026-12-20',time:'11:30',title:'Revisión'}
 it('avisa 7 días y 1 día antes a las 10:00 con mascota y clínica',()=>{
  const out=appointmentReminders([cita],[pet],cfg,d('2026-12-10 09:00'))
  expect(out.map(x=>[x.leadDays,x.at])).toEqual([[7,d('2026-12-13 10:00').getTime()],[1,d('2026-12-19 10:00').getTime()]])
  expect(out[0]).toMatchObject({petName:'Luna',clinic:'Clínica Sol',date:'2026-12-20',time:'11:30'})
 })
 it('cita creada con menos de 7 días: solo el aviso futuro; mañana temprano sin aviso pasado',()=>{
  expect(appointmentReminders([cita],[pet],cfg,d('2026-12-16 09:00')).map(x=>x.leadDays)).toEqual([1])
  expect(appointmentReminders([{...cita,date:'2026-12-11',time:'09:00'}],[pet],cfg,d('2026-12-10 11:00'))).toEqual([])
 })
 it('sin duplicados y excluye pasadas, completadas, borradas y con agenda desactivada',()=>{
  const now=d('2026-12-10 09:00')
  expect(appointmentReminders([cita,cita],[pet],cfg,now)).toHaveLength(2)
  expect(appointmentReminders([{...cita,date:'2026-12-09'}],[pet],cfg,now)).toEqual([])
  expect(appointmentReminders([{...cita,completedAt:stamp}],[pet],cfg,now)).toEqual([])
  expect(appointmentReminders([{...cita,deletedAt:stamp}],[pet],cfg,now)).toEqual([])
  expect(appointmentReminders([cita],[pet],{...cfg,agenda:false},now)).toEqual([])
  expect(appointmentReminders([cita],[pet],DEFAULT_REMINDERS,now)).toEqual([])
 })
 it('clínica desde la nota sincronizada si la ficha no la tiene',()=>{
  const out=appointmentReminders([{...cita,source:'document',note:'Dra. Ana · Clínica Norte'}],[{id:'p',name:'Luna'}],cfg,d('2026-12-10 09:00'))
  expect(out[0].clinic).toBe('Clínica Norte')
 })
})
