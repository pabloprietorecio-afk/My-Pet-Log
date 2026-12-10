import { describe, expect, it } from 'vitest'
import { freshRepo } from './helpers'
import { duplicateDoseKeys, indexLogs, recordedDose, slotKey, slotsInRange, reconciliationLabels, isTreatmentActive } from '../src/domain/schedule'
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

describe('revisiones y conciliación',()=>{
  it('mantiene tomas de la mañana y conserva la pauta vigente al cambiar a mediodía',async()=>{
    const r=freshRepo(),p=await r.createPet({name:'Luna',species:'dog',sex:'female',vet:{},conditions:[],allergies:[]})
    const t=await r.createTreatment({petId:p.id,name:'Prueba',dose:5,unit:'mg',mode:'scheduled',times:['08:00','20:00'],everyDays:1,startDate:'2026-01-01',graceMinutes:60})
    const at=new Date(2026,10,16,12),morning=new Date(2026,10,16,8),evening=new Date(2026,10,16,20)
    const first=await r.logDose({petId:p.id,treatmentId:t.id,at:morning.toISOString(),scheduledAt:morning.toISOString(),status:'given'})
    const next=await r.updateTreatment(t.id,{dose:10},at)
    const rows=await r.listTreatments(p.id),old=rows.find(x=>x.id===t.id)!
    expect(next.revised).toBe(true)
    expect(old.dose).toBe(5);expect(old.effectiveUntil).toBe(at.toISOString())
    expect(isTreatmentActive(old,at)).toBe(false)
    expect(isTreatmentActive(next.treatment,at)).toBe(true)
    const from=new Date(2026,10,16),to=new Date(2026,10,16,23,59)
    expect(slotsInRange(old,from,to).map(s=>s.scheduledAt)).toEqual([morning.toISOString()])
    expect(slotsInRange(next.treatment,from,to).map(s=>s.scheduledAt)).toEqual([evening.toISOString()])
    expect(recordedDose(first,old).dose).toBe('5 mg')
    await r.deleteTreatment(next.treatment.id)
    expect((await r.listTreatments(p.id)).find(x=>x.id===next.treatment.id)?.effectiveUntil).toBeTruthy()
  })
  it('conserva ambos registros y reabre discrepancia al llegar un tercero',async()=>{
    const r=freshRepo(),p=await r.createPet({name:'Luna',species:'dog',sex:'female',vet:{},conditions:[],allergies:[]})
    const t=await r.createTreatment({petId:p.id,name:'Prueba',dose:5,unit:'mg',mode:'scheduled',times:['08:00'],everyDays:1,startDate:'2026-01-01',graceMinutes:60})
    const at='2026-11-16T08:00:00.000Z'
    const a=await r.logDose({petId:p.id,treatmentId:t.id,at,scheduledAt:at,status:'given'})
    const b={...a,id:'other',status:'skipped' as const}
    await r.db.doseLogs.add(b)
    expect(duplicateDoseKeys(await r.listDoseLogs(p.id)).size).toBe(1)
    await r.reconcileDoseConflict(p.id,t.id,at,a.id,[a.id,b.id])
    let logs=await r.listDoseLogs(p.id)
    expect(logs).toHaveLength(2)
    expect(duplicateDoseKeys(logs).size).toBe(0)
    expect(reconciliationLabels(logs).get(b.id)).toBe('duplicate')
    expect(indexLogs(logs).get(slotKey(t.id,at))?.id).toBe(a.id)
    await r.db.doseLogs.add({...b,id:'third'})
    logs=await r.listDoseLogs(p.id)
    expect(duplicateDoseKeys(logs).size).toBe(1)
  })
})
