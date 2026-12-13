import { describe, it, expect } from 'vitest'
import {
  age,
  duplicateKey,
  fresh,
  issues,
  normal,
  transition,
  validId,
  type RecordRx,
} from '../src/presvet/model'
import { column } from '../src/presvet/template'
const data = {
  ...fresh('cat'),
  name: 'Prueba',
  first: 'Uno',
  second: 'Dos',
  province: '28',
  license: '2800123',
  nif: '12345678Z',
  kind: 'N',
  supply: '1',
  purpose: '1',
  number: 'TEST-1',
  drug: 'Ejemplo',
  cn: '123456',
  ingredient: 'Ficticio',
  form: 'Muestra',
  pack: 'Prueba',
  units: '1.2345',
  days: '1.5',
  percent: '85.5',
  date: '2025-02-01',
}
const row: RecordRx = { id: 'a', patient: 'b', data, events: [], state: 'draft' }
describe('Preparación de altas de animales de compañía', () => {
  it('mapea especies sin asignar códigos no conocidos', () => {
    expect(fresh('dog').species).toBe('80')
    expect(data.species).toBe('81')
    expect(fresh('other').species).toBe('')
    expect(issues(data)).toEqual({})
  })
  it('distingue provincia de residencia y colegio', () => {
    expect(issues({ ...data, license: '0100123' })).toEqual({})
    expect(issues({ ...data, license: '0001234', province: '53' })).toHaveProperty('license')
    expect(validId('12345678A')).toBe(false)
    expect(validId('X1234567L')).toBe(true)
  })
  it('exige número salvo en botiquín', () => {
    expect(issues({ ...data, number: '' })).toHaveProperty('number')
    expect(issues({ ...data, number: '', supply: '3' })).toEqual({})
  })
  it('rechaza fechas imposibles, porcentajes y precisiones inválidas', () => {
    for (const bad of [
      { days: '1.25' },
      { units: '0' },
      { units: '1.23456' },
      { percent: '100.1' },
      { percent: '-10' },
      { date: '2025-02-30' },
      { date: '2999-01-01' },
      { purpose: '4' },
    ])
      expect(Object.keys(issues({ ...data, ...bad })).length).toBeGreaterThan(0)
    expect(age(data, new Date(2025, 1, 13))).toBe(12)
  })
  it('requiere exactamente un código de medicamento', () => {
    expect(issues({ ...data, other: '000123' })).toHaveProperty('cn')
    expect(issues({ ...data, cn: '', other: '1234567890' })).toEqual({})
  })
  it('identifica duplicados pese al formato decimal', () => {
    expect(duplicateKey({ ...data, units: '1' })).toBe(duplicateKey(normal({ ...data, units: '1,0000' })))
  })
  it('exige trabajo y confirmación separada, admite subsanar un rechazo', () => {
    const r = transition(row, 'ready')
    expect(() => transition(r, 'accepted', '123')).toThrow()
    expect(() => transition(r, 'submitted')).toThrow()
    const sent = transition(r, 'submitted', 'Trabajo 33')
    expect(() => transition(sent, 'draft')).toThrow()
    expect(transition(transition(sent, 'rejected', 'error'), 'draft').events).toHaveLength(4)
    expect(() => transition(transition(sent, 'accepted', 'código'), 'ready')).toThrow()
  })
  it('identifica cabeceras y no admite hojas de producción o modificación', () => {
    expect(column('Número de envases')).toBe('units')
    expect(column('Provincia del veterinario')).toBe('province')
    expect(column('Explotación REGA')).toBeUndefined()
    expect(column('Código Presvet')).toBeUndefined()
  })
})

it('consulta CIMAVet solo por código, sin identificadores del paciente, y verifica la presentación', async () => {
  const { lookup } = await import('../src/presvet/cimavet')
  const { vi } = await import('vitest')
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        nombre: 'Muestra',
        principiosActivos: [{ nombre: 'Simulado' }],
        presentaciones: [{ cn: '123456', nombre: 'Caja', forma: { nombre: 'Ejemplo' } }],
      }),
    })
  vi.stubGlobal('fetch', fetcher)
  try {
    await expect(lookup('123456')).resolves.toEqual({
      drug: 'Muestra',
      ingredient: 'Simulado',
      pack: 'Caja',
      form: 'Ejemplo',
    })
    for (const [url, opts] of fetcher.mock.calls) {
      expect(new URL(url).search).toBe('?cn=123456')
      expect(opts.credentials).toBe('omit')
    }
    await expect(lookup('incompleto')).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
