import {describe,it,expect} from 'vitest'
import {
 acknowledgeAlerts,
 isWhatsAppAlert,
 parseAckedAlerts,
 unacknowledgedAlerts,
 whatsappAlertKey,
 type ReminderStatus,
} from '../src/clinic/whatsapp'

const row=(state:string,extra:Partial<ReminderStatus>={}):ReminderStatus=>({
 date:'2026-12-20',time:'10:00',days:1,state,scheduled:1766000000000,...extra,
})

describe('avisos de WhatsApp sin confirmar (DEF-04)',()=>{
 it('solo cuentan fallidos, desconocidos, no autorizados, pausados y sin confirmar',()=>{
  for(const state of ['failed','unknown','unauthorized','paused','claimed'])expect(isWhatsAppAlert(row(state))).toBe(true)
  for(const state of ['pending','sent'])expect(isWhatsAppAlert(row(state))).toBe(false)
  const rows=[row('pending'),row('sent',{days:5}),row('failed'),row('unknown',{days:5})]
  expect(unacknowledgedAlerts(rows,{})).toHaveLength(2)
 })

 it('el reconocimiento oculta lo revisado pero no los avisos nuevos',()=>{
  const rows=[row('failed'),row('unknown',{days:5,scheduled:1765700000000})]
  const acked=acknowledgeAlerts(rows,{},1000)
  expect(unacknowledgedAlerts(rows,acked)).toEqual([])
  const withNew=[...rows,row('unauthorized',{date:'2026-12-22',scheduled:1766200000000})]
  expect(unacknowledgedAlerts(withNew,acked).map(r=>r.state)).toEqual(['unauthorized'])
 })

 it('un aviso que cambia de estado vuelve a contar (claimed -> unknown)',()=>{
  const acked=acknowledgeAlerts([row('claimed')],{},1000)
  expect(unacknowledgedAlerts([row('claimed')],acked)).toEqual([])
  expect(unacknowledgedAlerts([row('unknown')],acked)).toHaveLength(1)
  expect(whatsappAlertKey(row('claimed'))).not.toBe(whatsappAlertKey(row('unknown')))
 })

 it('avisos idénticos sin id se cuentan por duplicado y un duplicado nuevo reaparece',()=>{
  const two=[row('failed'),row('failed')]
  expect(unacknowledgedAlerts(two,{})).toHaveLength(2)
  const acked=acknowledgeAlerts(two,{},1000)
  expect(unacknowledgedAlerts(two,acked)).toEqual([])
  expect(unacknowledgedAlerts([...two,row('failed')],acked)).toHaveLength(1)
  // Si uno se resuelve, el reconocimiento no se pierde ni cuenta de más.
  expect(unacknowledgedAlerts([row('failed')],acked)).toEqual([])
 })

 it('reconocer conserva reconocimientos anteriores de avisos ya ausentes',()=>{
  const first=acknowledgeAlerts([row('failed')],{},1000)
  const second=acknowledgeAlerts([row('unknown',{days:5})],first,2000)
  expect(unacknowledgedAlerts([row('failed'),row('unknown',{days:5})],second)).toEqual([])
 })

 it('con id de Firebase, reconocer un aviso no oculta otro idéntico nuevo',()=>{
  const first=row('failed',{id:'job-a-1'})
  const acked=acknowledgeAlerts([first],{},1000)
  expect(unacknowledgedAlerts([first],acked)).toEqual([])
  const second=row('failed',{id:'job-b-1'})
  expect(unacknowledgedAlerts([first,second],acked)).toEqual([second])
  // El mismo aviso cambiando de estado vuelve a contar.
  expect(unacknowledgedAlerts([row('unknown',{id:'job-a-1'})],acked)).toHaveLength(1)
  expect(whatsappAlertKey(first)).not.toBe(whatsappAlertKey(second))
 })

 it('parseAckedAlerts tolera datos corruptos y poda reconocimientos antiguos',()=>{
  expect(parseAckedAlerts(null)).toEqual({})
  expect(parseAckedAlerts('no-json')).toEqual({})
  expect(parseAckedAlerts('[1,2]')).toEqual({})
  expect(parseAckedAlerts('{"a":{"n":"x","at":1},"b":{"n":2,"at":1}}',1000)).toEqual({b:{n:2,at:1}})
  const now=200*24*60*60*1000
  expect(parseAckedAlerts(JSON.stringify({viejo:{n:1,at:0},nuevo:{n:1,at:now}}),now)).toEqual({nuevo:{n:1,at:now}})
 })
})

it('un fallo revisado no oculta el de una cita reprogramada',()=>{
 const first=row('failed',{id:'original'})
 const ack=acknowledgeAlerts([first],{})
 const sameTime=row('failed',{id:'new'})
 const changedTime={...first,time:'11:00'}
 expect(unacknowledgedAlerts([first,sameTime,changedTime],ack)).toEqual([sameTime,changedTime])
})
