import { describe, expect, it } from 'vitest'
import { freshRepo } from './helpers'
import { duplicateDoseKeys, indexLogs, recordedDose, slotKey } from '../src/domain/schedule'
import type { DoseLog } from '../src/domain/types'

describe('seguridad de tomas', () => {
  it('conserva dosis, nombre, hora y estado originales incluso con toques concurrentes', async () => {
    const repo = freshRepo()
    const pet = await repo.createPet({name:'Luna',species:'dog',sex:'female',vet:{},conditions:[],allergies:[]})
    const t = await repo.createTreatment({petId:pet.id,name:'Prueba',dose:5,unit:'mg',mode:'scheduled',times:['08:00'],everyDays:1,startDate:'2026-01-01',graceMinutes:60})
    const scheduledAt = '2026-11-16T08:00:00.000Z'
    const input = {petId:pet.id,treatmentId:t.id,scheduledAt,at:scheduledAt,status:'given' as const}
    const results = await Promise.all([repo.logDoseResult(input),repo.logDoseResult(input)])
    expect(results.filter(x=>x.created)).toHaveLength(1)
    await repo.updateTreatment(t.id,{name:'Otro nombre',dose:10})
    const repeated=await repo.logDoseResult({...input,status:'skipped'})
    expect(repeated.created).toBe(false)
    expect(repeated.log.status).toBe('given')
    expect(recordedDose(repeated.log)).toEqual({name:'Prueba',dose:'5 mg'})
    expect(await repo.listDoseLogs(pet.id)).toHaveLength(1)
  })
  it('detecta conflictos remotos sin ocultar una administración por una omisión', () => {
    const stamp='2026-11-16T08:00:00.000Z'
    const a:DoseLog={id:'a',petId:'p',treatmentId:'t',scheduledAt:stamp,at:stamp,status:'given',createdAt:stamp,updatedAt:stamp}
    const b:DoseLog={...a,id:'b',status:'skipped',updatedAt:'2026-11-16T09:00:00.000Z'}
    expect(duplicateDoseKeys([a,b]).has(slotKey('t',stamp))).toBe(true)
    expect(indexLogs([a,b]).get(slotKey('t',stamp))?.status).toBe('given')
    expect(recordedDose(a).dose).toBe('Dosis histórica no registrada')
  })
})
