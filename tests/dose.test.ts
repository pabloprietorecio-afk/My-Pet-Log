import { describe, expect, it } from 'vitest'
import { evaluateDose, orientativeRange } from '../src/domain/dose'

const kinds = (name: string, dose: number, unit: string, species: 'dog' | 'cat' | 'rabbit', weightKg?: number, extra = {}) =>
  evaluateDose({ name, dose, unit, species, weightKg, ...extra }).warnings.map((w) => w.kind)

describe('validación orientativa de dosis (DEF-03)', () => {
  it('dentro de rango: amoxicilina-clavulánico 12,5 mg/kg en perro no avisa', () => {
    const r = evaluateDose({ name: 'Amoxicilina-clavulánico', dose: 125, unit: 'mg', species: 'dog', weightKg: 10 })
    expect(r.mgPerKg).toBe(12.5)
    expect(r.range).toMatchObject({ drug: 'amoxicilina-clavulánico', min: 10, max: 25 })
    expect(r.warnings).toEqual([])
  })

  it('amoxicilina sola no se confunde con la combinación con clavulánico', () => {
    expect(orientativeRange('Amoxicilina 250 mg', 'cat')?.drug).toBe('amoxicilina')
    expect(orientativeRange('Synulox', 'dog')?.drug).toBe('amoxicilina-clavulánico')
  })

  it('fuera de rango por arriba: coma decimal (×10) en cefalexina', () => {
    // 10 kg, pauta típica 250 mg; 2500 mg = 250 mg/kg.
    expect(kinds('Cefalexina', 2500, 'mg', 'dog', 10)).toEqual(['above-orientative-range'])
  })

  it('fuera de rango por abajo: doxiciclina muy por debajo', () => {
    expect(kinds('Doxiciclina', 5, 'mg', 'cat', 5)).toEqual(['below-orientative-range'])
  })

  it('enrofloxacino en gato: techo 5 mg/kg y cautela retiniana', () => {
    const r = evaluateDose({ name: 'Enrofloxacino', dose: 50, unit: 'mg', species: 'cat', weightKg: 5 })
    expect(r.range).toMatchObject({ min: 2.5, max: 5, caution: 'enrofloxacin-cat' })
    expect(r.warnings.map((w) => w.kind)).toEqual(['above-orientative-range'])
    // En perro el mismo mg/kg está dentro de rango, con cautela de crecimiento.
    const d = evaluateDose({ name: 'Baytril', dose: 100, unit: 'mg', species: 'dog', weightKg: 10 })
    expect(d.range?.caution).toBe('enrofloxacin-young')
    expect(d.warnings).toEqual([])
  })

  it('salto ≥10× frente a la pauta anterior, en ambos sentidos', () => {
    expect(kinds('Prednisona', 50, 'mg', 'dog', 10, { previous: { dose: 5, unit: 'mg' } })).toContain('tenfold-vs-previous')
    expect(kinds('Prednisona', 0.5, 'mg', 'dog', 10, { previous: { dose: 5, unit: 'mg' } })).toContain('tenfold-vs-previous')
    expect(kinds('Prednisona', 10, 'mg', 'dog', 10, { previous: { dose: 5, unit: 'mg' } })).not.toContain('tenfold-vs-previous')
  })

  it('conversión mg↔ml con concentración', () => {
    const ml = evaluateDose({ name: 'Amoxicilina', dose: 2.5, unit: 'ml', species: 'cat', weightKg: 5, concentrationMgMl: 50 })
    expect(ml.doseMg).toBe(125)
    expect(ml.mgPerKg).toBe(25)
    expect(ml.warnings).toEqual([])
    const mg = evaluateDose({ name: 'Amoxicilina', dose: 125, unit: 'mg', species: 'cat', weightKg: 5, concentrationMgMl: 50 })
    expect(mg.doseMl).toBe(2.5)
    // Sin concentración, ml no se convierte ni se evalúa contra el rango en mg.
    const sin = evaluateDose({ name: 'Amoxicilina', dose: 2.5, unit: 'ml', species: 'cat', weightKg: 5 })
    expect(sin.doseMg).toBeUndefined()
    expect(sin.warnings).toEqual([])
  })

  it('×10 entre unidades distintas usando la concentración', () => {
    // Anterior: 1 ml de 50 mg/ml = 50 mg. Nueva: 500 mg.
    const r = evaluateDose({
      name: 'Amoxicilina', dose: 500, unit: 'mg', species: 'dog', weightKg: 10,
      concentrationMgMl: 50, previous: { dose: 1, unit: 'ml' },
    })
    expect(r.warnings.map((w) => w.kind)).toContain('tenfold-vs-previous')
  })

  it('fármaco desconocido: solo aviso genérico ante valores extremos', () => {
    expect(kinds('Medicamento X', 50, 'mg', 'dog', 10)).toEqual([])
    const r = evaluateDose({ name: 'Medicamento X', dose: 1500, unit: 'mg', species: 'dog', weightKg: 10 })
    expect(r.range).toBeUndefined()
    expect(r.warnings).toEqual([expect.objectContaining({ kind: 'generic-extreme', unit: 'mg/kg', value: 150 })])
    // Dosis absoluta absurda aunque no haya peso.
    expect(kinds('Medicamento X', 20000, 'mg', 'dog')).toEqual(['generic-extreme'])
    // Volumen absurdo sin concentración y unidades contables absurdas.
    expect(kinds('Jarabe X', 200, 'ml', 'cat', 4)).toEqual(['generic-extreme'])
    expect(kinds('Comprimidos X', 30, 'comprimido', 'dog', 10)).toEqual(['generic-extreme'])
    expect(kinds('Comprimidos X', 1, 'comprimido', 'dog', 10)).toEqual([])
  })

  it('especie sin tabla: sin rango clínico, solo límite genérico', () => {
    expect(orientativeRange('Amoxicilina', 'rabbit')).toBeUndefined()
    // 20 mg/kg en conejo: sin tabla, no avisa (no inventamos rango).
    expect(kinds('Amoxicilina', 40, 'mg', 'rabbit', 2)).toEqual([])
    // 150 mg/kg: aviso genérico extremo.
    expect(kinds('Amoxicilina', 300, 'mg', 'rabbit', 2)).toEqual(['generic-extreme'])
  })

  it('sin peso no se evalúa el rango, pero sí el ×10 y el absoluto', () => {
    expect(kinds('Cefalexina', 250, 'mg', 'dog')).toEqual([])
    expect(kinds('Cefalexina', 250, 'mg', 'dog', undefined, { previous: { dose: 25, unit: 'mg' } })).toEqual(['tenfold-vs-previous'])
  })

  it('intervalo del veterinario manda: dentro de él no hay aviso orientativo', () => {
    const r = evaluateDose({
      name: 'Metronidazol', dose: 400, unit: 'mg', species: 'dog', weightKg: 10,
      prescribedRange: { min: 35, max: 45, unit: 'mg' },
    })
    expect(r.mgPerKg).toBe(40)
    expect(r.warnings).toEqual([])
    // Fuera del intervalo del veterinario vuelve el aviso orientativo.
    expect(kinds('Metronidazol', 400, 'mg', 'dog', 10, { prescribedRange: { min: 10, max: 15, unit: 'mg' } }))
      .toEqual(['above-orientative-range'])
  })
})
