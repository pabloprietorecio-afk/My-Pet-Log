import { describe,expect,it,vi } from 'vitest'
import { tapBehavior } from '../src/domain/eventTypes'
import { d } from './helpers'
vi.mock('../src/data/instance',async()=>({repo:(await import('./helpers')).freshRepo()}))
import { repo } from '../src/data/instance'
import { runVoice } from '../src/voice/execute'
describe('Mimuko: registrar sin confirmación previa',()=>{
  it('un comando completo persiste cantidad, hora, mascota y nota',async()=>{
    const p=await repo.createPet({name:'Luna',species:'dog',sex:'female',vet:{},conditions:[],allergies:[]})
    const t=(await repo.listEventTypes(p.id)).find(x=>x.key==='water')!
    expect(tapBehavior(t)).toBe('instant')
    const result=await runVoice('agua 200 ml a las 8 nota después de comer',p.id,d('2026-12-10 15:30'))
    expect(result.kind).toBe('saved')
    const events=await repo.listEvents(p.id)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({petId:p.id,typeId:t.id,value:200,unit:'ml',at:d('2026-12-10 08:00').toISOString(),note:'despues de comer'})
    await runVoice('deshacer',p.id)
    expect(await repo.listEvents(p.id)).toHaveLength(0)
  })
  it('una toma explícita guarda la cantidad declarada sin cambiar la pauta y evita repetir el mismo hueco',async()=>{
    const p=await repo.createPet({name:'Toby',species:'dog',sex:'male',vet:{},conditions:[],allergies:[]})
    const t=await repo.createTreatment({petId:p.id,name:'Prednisona',dose:5,unit:'mg',mode:'scheduled',times:['08:00'],everyDays:1,startDate:'2026-01-01',graceMinutes:60})
    const now=d('2026-12-10 08:30')
    expect((await runVoice('le he dado 4 mg de prednisona nota con comida',p.id,now)).kind).toBe('saved')
    const [log]=await repo.listDoseLogs(p.id)
    expect(log).toMatchObject({treatmentId:t.id,prescription:{dose:5,unit:'mg'},reportedDose:{dose:4,unit:'mg'},note:'con comida'})
    expect((await runVoice('prednisona',p.id,now)).kind).toBe('answer')
    expect(await repo.listDoseLogs(p.id)).toHaveLength(1)
    await runVoice('deshacer',p.id,now)
    expect(await repo.listDoseLogs(p.id)).toHaveLength(1)
    // Una administración efectivamente realizada fuera de hora no desaparece del historial.
    expect((await runVoice('prednisona',p.id,d('2026-12-10 15:30'))).kind).toBe('saved')
    const logs=await repo.listDoseLogs(p.id)
    expect(logs).toHaveLength(2)
    expect(logs.some(l=>!l.scheduledAt)).toBe(true)
  })
})
