import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizePhone,reminderDates} from './reminders.js'

test('avisos a las diez locales antes y después del cambio de hora de Madrid',()=>{
 const jobs=reminderDates('2027-03-30','Europe/Madrid',new Date('2027-03-01'))
 assert.deepEqual(jobs.map(j=>new Date(j.due).toISOString()),['2027-03-25T09:00:00.000Z','2027-03-29T08:00:00.000Z'])
})
test('con poca antelación solo programa las fechas pendientes',()=>{
 assert.deepEqual(reminderDates('2027-03-30','Europe/Madrid',new Date('2027-03-28')).map(j=>j.days),[1])
 assert.deepEqual(reminderDates('2027-03-30','Europe/Madrid',new Date('2027-03-30')),[])
})
test('rechaza fecha, zona y teléfono inválidos',()=>{
 assert.throws(()=>reminderDates('2027-02-30','Europe/Madrid'))
 assert.throws(()=>reminderDates('2027-02-20','bad-zone'))
 assert.throws(()=>normalizePhone(''))
 assert.equal(normalizePhone('600 123 456'),'+34600123456')
 assert.equal(normalizePhone('0033 612345678'),'+33612345678')
})
test('conserva el día local en la línea de cambio de fecha',()=>{
 const [job]=reminderDates('2027-04-10','Pacific/Kiritimati',new Date('2027-04-01'))
 assert.equal(new Date(job.due).toISOString(),'2027-04-04T20:00:00.000Z')
})
