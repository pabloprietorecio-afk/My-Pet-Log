import type { Species } from './types'

/**
 * Validación orientativa de dosis (DEF-03).
 *
 * Objetivo: cazar errores de transcripción (coma decimal, unidad, concentración)
 * al registrar un tratamiento, NO prescribir. Todo aviso es no bloqueante: si el
 * veterinario ha indicado esa pauta, el usuario puede guardar tras confirmarla.
 *
 * Rangos: valores habituales por toma (vía oral) recogidos en formularios
 * veterinarios de uso común (p. ej. Plumb's Veterinary Drug Handbook y fichas
 * técnicas de los productos), redondeados y ensanchados a propósito para no
 * dar falsas alarmas con pautas legítimas. No son una recomendación clínica:
 * la dosis correcta depende de la indicación, la frecuencia, la formulación y
 * el animal. Solo se incluyen fármacos y especies (perro/gato) con rangos
 * ampliamente conocidos; para el resto se aplican límites genéricos extremos.
 */

export interface OrientativeRange {
  /** Nombre canónico del principio activo (para depurar/mostrar). */
  drug: string
  /** mg/kg por toma. */
  min: number
  max: number
  /** Cautela específica que conviene mostrar junto al rango. */
  caution?: 'enrofloxacin-cat' | 'enrofloxacin-young'
}

interface DrugEntry {
  drug: string
  /** Fragmentos normalizados (sin acentos, minúsculas) que identifican el fármaco. */
  aliases: string[]
  dog: { min: number; max: number }
  cat: { min: number; max: number }
  caution?: (species: Species) => OrientativeRange['caution']
}

/**
 * Orden importante: amoxicilina-clavulánico antes que amoxicilina sola.
 * Rangos por toma; la frecuencia habitual (cada 8–24 h según fármaco) no se
 * evalúa aquí, por eso los intervalos son anchos.
 */
const DRUGS: DrugEntry[] = [
  {
    drug: 'amoxicilina-clavulánico',
    aliases: ['amoxicilina-clavulan', 'amoxicilina clavulan', 'amoxicillin-clavulan', 'clavulanico', 'synulox', 'clavaseptin', 'clavamox', 'kesium'],
    // Habitual 12,5–25 mg/kg cada 12 h en perro y gato.
    dog: { min: 10, max: 25 },
    cat: { min: 10, max: 25 },
  },
  {
    drug: 'amoxicilina',
    aliases: ['amoxicilina', 'amoxicillin'],
    // Habitual 10–20 mg/kg cada 8–12 h; se ensancha el techo (pautas altas).
    dog: { min: 10, max: 30 },
    cat: { min: 10, max: 30 },
  },
  {
    drug: 'cefalexina',
    aliases: ['cefalexina', 'cephalexin', 'cefalexin'],
    // Perro habitual 15–30 mg/kg cada 12 h (hasta ~50 en algunas indicaciones);
    // gato 15–30 mg/kg cada 12 h.
    dog: { min: 15, max: 50 },
    cat: { min: 15, max: 30 },
  },
  {
    drug: 'doxiciclina',
    aliases: ['doxiciclina', 'doxycycline'],
    // Habitual 5 mg/kg cada 12 h o 10 mg/kg cada 24 h en perro y gato.
    dog: { min: 3, max: 10 },
    cat: { min: 3, max: 10 },
  },
  {
    drug: 'metronidazol',
    aliases: ['metronidazol', 'metronidazole'],
    // Habitual 10–15 mg/kg cada 12 h; techo más bajo en gato por neurotoxicidad.
    dog: { min: 10, max: 25 },
    cat: { min: 10, max: 20 },
  },
  {
    drug: 'enrofloxacino',
    aliases: ['enrofloxacino', 'enrofloxacin', 'baytril'],
    // Perro 5–20 mg/kg cada 24 h. Gato: no superar 5 mg/kg AL DÍA (riesgo de
    // toxicidad retiniana), de ahí el techo de 5 por toma y la cautela.
    // En animales en crecimiento, cautela por el cartílago articular.
    dog: { min: 5, max: 20 },
    cat: { min: 2.5, max: 5 },
    caution: (species) => (species === 'cat' ? 'enrofloxacin-cat' : 'enrofloxacin-young'),
  },
]

/**
 * Límites genéricos conservadores para fármacos sin tabla o especies sin
 * tabla: solo disparan aviso ante valores extremos, compatibles con un error
 * de coma decimal. No son rangos clínicos.
 */
export const GENERIC_LIMITS = {
  /** mg/kg por toma por encima del cual la cantidad es extrema. */
  mgPerKg: 100,
  /** mg absolutos por toma (10 g) por encima de los cuales es absurda. */
  absoluteMg: 10_000,
  /** ml/kg por toma (sin concentración conocida). */
  mlPerKg: 5,
  /** ml absolutos por toma (sin concentración conocida). */
  absoluteMl: 100,
  /** Unidades contables por toma (comprimidos, cápsulas, sobres…). */
  absoluteUnits: 20,
} as const

export type DoseWarningKind =
  | 'above-orientative-range'
  | 'below-orientative-range'
  | 'generic-extreme'
  | 'tenfold-vs-previous'

export interface DoseWarning {
  kind: DoseWarningKind
  /** 'high' = probablemente error de transcripción; 'medium' = revisar. */
  severity: 'high' | 'medium'
  /** mg/kg por toma calculados, si se conocen peso y mg. */
  mgPerKg?: number
  /** Rango orientativo aplicado (mg/kg por toma), si lo hay. */
  range?: OrientativeRange
  /** Para 'generic-extreme': valor y unidad que disparan el aviso. */
  value?: number
  unit?: string
  /** Para 'tenfold-vs-previous': cociente dosis actual / anterior. */
  ratio?: number
}

export interface DoseInput {
  name: string
  dose: number
  unit: string
  species: Species
  weightKg?: number
  previous?: { dose: number; unit: string }
  /** Concentración del producto en mg/ml, si el usuario la conoce. */
  concentrationMgMl?: number
  /**
   * Intervalo por kg indicado por el veterinario para esta mascota (en la
   * unidad de la dosis). Si la dosis cae dentro, no se emiten avisos de rango
   * orientativo ni genéricos: manda el veterinario. El aviso ×10 se mantiene.
   */
  prescribedRange?: { min: number; max: number; unit: string }
}

export interface DoseEvaluation {
  /** mg por toma, si se pueden calcular (unidad mg/g, o ml con concentración). */
  doseMg?: number
  /** ml por toma, si se pueden calcular (unidad ml, o mg con concentración). */
  doseMl?: number
  /** Dosis por kg en la unidad introducida. */
  dosePerKg?: number
  /** mg/kg por toma. */
  mgPerKg?: number
  /** Rango orientativo del fármaco/especie, si existe en la tabla. */
  range?: OrientativeRange
  warnings: DoseWarning[]
}

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

const normUnit = (u: string) => normalize(u).replace(/\s+/g, '')

/** Rango orientativo para un nombre de medicamento y especie, si existe. */
export function orientativeRange(name: string, species: Species): OrientativeRange | undefined {
  if (species !== 'dog' && species !== 'cat') return undefined
  const n = normalize(name)
  const entry = DRUGS.find((d) => d.aliases.some((a) => n.includes(a)))
  if (!entry) return undefined
  const { min, max } = entry[species]
  return { drug: entry.drug, min, max, caution: entry.caution?.(species) }
}

/** Convierte una dosis a mg si es posible (mg, g, o ml con concentración). */
function toMg(dose: number, unit: string, concentrationMgMl?: number): number | undefined {
  const u = normUnit(unit)
  if (u === 'mg') return dose
  if (u === 'g') return dose * 1000
  if (u === 'ml' && concentrationMgMl && concentrationMgMl > 0) return dose * concentrationMgMl
  return undefined
}

/** Convierte una dosis a ml si es posible (ml, o mg/g con concentración). */
function toMl(dose: number, unit: string, concentrationMgMl?: number): number | undefined {
  const u = normUnit(unit)
  if (u === 'ml') return dose
  const mg = toMg(dose, unit)
  if (mg !== undefined && concentrationMgMl && concentrationMgMl > 0) return mg / concentrationMgMl
  return undefined
}

/**
 * Evalúa una dosis. Función pura: no bloquea nada, solo devuelve datos y
 * avisos estructurados para que la interfaz los muestre antes de guardar.
 */
export function evaluateDose(input: DoseInput): DoseEvaluation {
  const { dose, unit, species, weightKg, previous, concentrationMgMl, prescribedRange } = input
  const warnings: DoseWarning[] = []
  const validDose = Number.isFinite(dose) && dose > 0
  const kg = weightKg && Number.isFinite(weightKg) && weightKg > 0 ? weightKg : undefined
  const doseMg = validDose ? toMg(dose, unit, concentrationMgMl) : undefined
  const doseMl = validDose ? toMl(dose, unit, concentrationMgMl) : undefined
  const dosePerKg = validDose && kg ? dose / kg : undefined
  const mgPerKg = doseMg !== undefined && kg ? doseMg / kg : undefined
  const range = orientativeRange(input.name, species)

  // ¿La dosis cae dentro del intervalo indicado por el veterinario?
  const withinPrescribed = !!(
    prescribedRange &&
    dosePerKg !== undefined &&
    normUnit(prescribedRange.unit) === normUnit(unit) &&
    dosePerKg >= prescribedRange.min &&
    dosePerKg <= prescribedRange.max
  )

  if (validDose && !withinPrescribed) {
    if (range && mgPerKg !== undefined) {
      if (mgPerKg > range.max)
        warnings.push({ kind: 'above-orientative-range', severity: 'high', mgPerKg, range })
      else if (mgPerKg < range.min)
        warnings.push({ kind: 'below-orientative-range', severity: 'medium', mgPerKg, range })
    } else {
      // Sin rango clínico aplicable: solo límites genéricos extremos.
      const u = normUnit(unit)
      if (mgPerKg !== undefined && mgPerKg > GENERIC_LIMITS.mgPerKg)
        warnings.push({ kind: 'generic-extreme', severity: 'high', mgPerKg, value: mgPerKg, unit: 'mg/kg' })
      else if (doseMg !== undefined && doseMg > GENERIC_LIMITS.absoluteMg)
        warnings.push({ kind: 'generic-extreme', severity: 'high', mgPerKg, value: doseMg, unit: 'mg' })
      else if (u === 'ml' && doseMg === undefined && kg && dose / kg > GENERIC_LIMITS.mlPerKg)
        warnings.push({ kind: 'generic-extreme', severity: 'high', value: dose / kg, unit: 'ml/kg' })
      else if (u === 'ml' && doseMg === undefined && dose > GENERIC_LIMITS.absoluteMl)
        warnings.push({ kind: 'generic-extreme', severity: 'high', value: dose, unit: 'ml' })
      else if (u !== 'mg' && u !== 'g' && u !== 'ml' && dose > GENERIC_LIMITS.absoluteUnits)
        warnings.push({ kind: 'generic-extreme', severity: 'high', value: dose, unit })
    }
  }

  // Salto ≥10× frente a la pauta anterior (misma unidad, o ambas en mg).
  if (validDose && previous && previous.dose > 0) {
    let ratio: number | undefined
    if (normUnit(previous.unit) === normUnit(unit)) ratio = dose / previous.dose
    else {
      const prevMg = toMg(previous.dose, previous.unit, concentrationMgMl)
      if (doseMg !== undefined && prevMg !== undefined && prevMg > 0) ratio = doseMg / prevMg
    }
    if (ratio !== undefined && (ratio >= 9.99 || ratio <= 0.1001))
      warnings.push({ kind: 'tenfold-vs-previous', severity: 'high', ratio, mgPerKg })
  }

  return { doseMg, doseMl, dosePerKg, mgPerKg, range, warnings }
}
