import { describe, it, expect } from 'vitest'
import { blank, combine, organize, pending } from '../src/pro/consult'
import { balance, inventory, money, total, type Ticket } from '../src/web/operations'
import { grouped, pairedPatients } from '../src/web/pairs'
import type { Patient } from '../src/web/agenda'
import { notePdf, noteText } from '../src/report/clinicalNote'
import { decodeReport } from '../src/report/portable'
describe('Herramientas profesionales', () => {
  it('organiza un borrador sin sustituir el texto del profesional', () => {
    const draft = organize('Motivo: Control. Exploración: Peso. Valoración: Estable. Plan: Revisión.')
    expect(combine({ ...blank, findings: 'Anterior' }, draft)).toEqual({
      reason: 'Control.',
      findings: 'Anterior\nPeso.',
      assessment: 'Estable.',
      plan: 'Revisión.',
    })
    expect(organize('Texto libre').findings).toBe('Texto libre')
    expect(() => combine(blank, draft, 3)).toThrow()
  })
  it('distingue citas canceladas, atrasadas, sin hora y futuras', () => {
    const result = pending(
      [
        { followup: '2027-01-03' },
        { followup: '' },
        { followup: '2027-01-02' },
        { followup: '2027-01-01' },
        { followup: '2027-01-02', followupTime: '13:30' },
      ],
      '2027-01-02',
    )
    expect(result.map((x) => x.followupTime || x.followup)).toEqual(['2027-01-01', '13:30', '2027-01-02'])
  })
  it('solo agrupa fichas vinculadas y recupera la privada tras la revocación', () => {
    const p = (id: string, privateCase = false, linkedId?: string) =>
      ({ ref: { id }, privateCase, linkedId, snapshot: { pet: { name: 'Oso' } } }) as Patient
    const privatePet = p('local', true, 'shared'),
      other = p('other', true),
      shared = p('shared')
    const all = [privatePet, other, shared]
    expect(grouped(all, pairedPatients(all))).toEqual([other, shared])
    expect(grouped([privatePet], pairedPatients([privatePet]))).toEqual([privatePet])
    expect(pairedPatients(all).get('shared')).toBe(privatePet)
  })
  it('mantiene separados los lotes e impide salidas sin existencias', () => {
    const a = { id: 'a', title: 'Gasas', units: 3, lot: 'A', date: '2027-01-01', expiry: '' }
    expect(inventory([a, { ...a, units: -2 }, { ...a, lot: 'B' }]).map((x) => x.units)).toEqual([1, 3])
    expect(() => inventory([a, { ...a, units: -4 }])).toThrow()
    expect(() => inventory([a, { ...a, expiry: '2028-01-02' }])).toThrow()
  })
  it('suma céntimos exactos y excluye presupuestos de caja', () => {
    const t: Ticket = {
      id: 'a',
      patient: '',
      date: '2027-01-01',
      kind: 'Cobro',
      lines: [{ title: 'Control', cents: money('12,30'), quantity: 3 }],
    }
    expect(total(t.lines)).toBe(3690)
    expect(
      balance(
        [
          t,
          { ...t, kind: 'Presupuesto' },
          { ...t, kind: 'Gasto', lines: [{ title: 'Material', cents: money('0.10'), quantity: 1 }] },
        ],
        t.date,
      ),
    ).toBe(3680)
    expect(() => money('0.123')).toThrow()
  })
  it('conserva la hora en el informe y excluye datos internos', async () => {
    const n = {
      ...blank,
      id: '1',
      at: new Date().toISOString(),
      reason: 'Control',
      author: 'María',
      clinic: 'Centro',
      reminderPhone: '600000000',
      followup: '2027-01-02',
      followupTime: '12:45',
      revision: 'interna',
    }
    const text = noteText('Oso', n)
    expect(text).toContain('12:45')
    const exported = decodeReport(text.slice(text.indexOf('MIMUKO_REPORT_V1:')))!.notes[0]
    expect(exported.followupTime).toBe('12:45')
    expect(exported).not.toHaveProperty('reminderPhone')
    expect(exported).not.toHaveProperty('revision')
    expect((await notePdf('Oso', n).text()).startsWith('%PDF')).toBe(true)
  })
})
