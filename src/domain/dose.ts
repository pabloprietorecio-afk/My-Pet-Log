import type { Species } from './types'

/**
 * Validación orientativa de dosis (DEF-03).
 *
 * Objetivo: cazar errores de transcripción (coma decimal, unidad, concentración)
 * al registrar un tratamiento, NO prescribir. Todo aviso es no bloqueante: si el
 * veterinario ha indicado esa pauta, el usuario puede guardar tras confirmarla.
 *
 * Rangos: contrastados el 14/12/2026 con fichas técnicas de CIMAVet/AEMPS
 * (ver `source` en cada entrada) y ensanchados a propósito para no dar
 * falsas alarmas con pautas legítimas. La amoxicilina sola no se pudo
 * contrastar con una ficha oral perro/gato en CIMAVet: su rango queda
 * marcado como orientativo sin fuente oficial (`source` ausente). No son
 * una recomendación clínica: la dosis correcta depende de la indicación, la
 * frecuencia, la formulación y el animal. Solo se incluyen fármacos y
 * especies (perro/gato) con rangos ampliamente conocidos; para el resto se
 * aplican límites genéricos extremos.
 */

export interface OrientativeRange {
  /** Nombre canónico del principio activo (para depurar/mostrar). */
  drug: string
  /** mg/kg por toma. */
  min: number
  max: number
  /** mg/kg al día orientativos (con la frecuencia habitual de la ficha). */
  dailyMin: number
  dailyMax: number
  /** Ficha oficial CIMAVet/AEMPS contrastada; ausente = sin fuente oficial. */
  source?: string
  /** Cautela específica que conviene mostrar junto al rango. */
  caution?: 'enrofloxacin-cat' | 'enrofloxacin-young'
}

interface DrugEntry {
  drug: string
  /** Fragmentos normalizados (sin acentos, minúsculas) que identifican el fármaco. */
  aliases: string[]
  dog: { min: number; max: number; dailyMin: number; dailyMax: number }
  cat: { min: number; max: number; dailyMin: number; dailyMax: number }
  source?: string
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
    // CIMAVet Clavubactin 2221 ESP: 12,5 mg/kg combinados cada 12 h,
    // dosis doble (25 mg/kg cada 12 h) en casos refractarios.
    dog: { min: 10, max: 25, dailyMin: 20, dailyMax: 50 },
    cat: { min: 10, max: 25, dailyMin: 20, dailyMax: 50 },
    source: 'CIMAVet/AEMPS Clavubactin 2221 ESP',
  },
  {
    drug: 'amoxicilina',
    aliases: ['amoxicilina', 'amoxicillin'],
    // Sin ficha oral perro/gato localizada en CIMAVet: orientativo sin
    // fuente oficial (habitual 10–20 mg/kg cada 8–12 h, techo ensanchado).
    dog: { min: 10, max: 30, dailyMin: 20, dailyMax: 60 },
    cat: { min: 10, max: 30, dailyMin: 20, dailyMax: 60 },
  },
  {
    drug: 'cefalexina',
    aliases: ['cefalexina', 'cephalexin', 'cefalexin'],
    // CIMAVet Tsefalen 3955 ESP: 15 mg/kg cada 12 h, duplicable a
    // 30 mg/kg cada 12 h en afecciones graves (perro y gato).
    dog: { min: 15, max: 30, dailyMin: 30, dailyMax: 60 },
    cat: { min: 15, max: 30, dailyMin: 30, dailyMax: 60 },
    source: 'CIMAVet/AEMPS Tsefalen 3955 ESP',
  },
  {
    drug: 'doxiciclina',
    aliases: ['doxiciclina', 'doxycycline'],
    // CIMAVet Doxycare 3847 ESP: 10 mg/kg AL DÍA (5 cada 12 h o 10 cada 24 h).
    dog: { min: 3, max: 10, dailyMin: 5, dailyMax: 10 },
    cat: { min: 3, max: 10, dailyMin: 5, dailyMax: 10 },
    source: 'CIMAVet/AEMPS Doxycare 3847 ESP',
  },
  {
    drug: 'metronidazol',
    aliases: ['metronidazol', 'metronidazole'],
    // CIMAVet Metrovis 3804 ESP: 50 mg/kg AL DÍA, divisible en
    // 25 mg/kg dos veces al día (perro y gato).
    dog: { min: 10, max: 25, dailyMin: 25, dailyMax: 50 },
    cat: { min: 10, max: 25, dailyMin: 25, dailyMax: 50 },
    source: 'CIMAVet/AEMPS Metrovis 3804 ESP',
  },
  {
    drug: 'enrofloxacino',
    aliases: ['enrofloxacino', 'enrofloxacin', 'baytril'],
    // CIMAVet Floxabactin 2211 ESP / Enrocat 3873 ESP: 5 mg/kg AL DÍA en
    // una toma, perro y gato. En gato no superar esa dosis diaria (riesgo
    // de toxicidad retiniana). En crecimiento, cautela por el cartílago.
    dog: { min: 2.5, max: 5, dailyMin: 2.5, dailyMax: 5 },
    cat: { min: 2.5, max: 5, dailyMin: 2.5, dailyMax: 5 },
    source: 'CIMAVet/AEMPS Floxabactin 2211 ESP y Enrocat 3873 ESP',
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
  | 'above-daily-range'
  | 'below-daily-range'
  | 'generic-extreme'
  | 'tenfold-vs-previous'

export interface DoseWarning {
  kind: DoseWarningKind
  /** 'high' = probablemente error de transcripción; 'medium' = revisar. */
  severity: 'high' | 'medium'
  /** mg/kg por toma calculados, si se conocen peso y mg. */
  mgPerKg?: number
  /** mg/kg al día calculados (por toma × tomas/día), si se conoce la frecuencia. */
  dailyMgPerKg?: number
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
  /** Tomas en un día de administración, sin promediar días de descanso, si se conoce. */
  dosesPerDay?: number
  /**
   * Intervalo por kg indicado por el veterinario para esta mascota (en la
   * unidad de la dosis). Si la dosis cae dentro, no se emiten avisos de rango
   * orientativo ni genéricos: manda el veterinario. Se mantienen los avisos diarios y ×10.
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
  /** mg/kg al día, si se conocen peso, mg y tomas/día. */
  dailyMgPerKg?: number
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
  const { min, max, dailyMin, dailyMax } = entry[species]
  return { drug: entry.drug, min, max, dailyMin, dailyMax, source: entry.source, caution: entry.caution?.(species) }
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
  const { dose, unit, species, weightKg, previous, concentrationMgMl, prescribedRange, dosesPerDay } = input
  const warnings: DoseWarning[] = []
  const validDose = Number.isFinite(dose) && dose > 0
  const kg = weightKg && Number.isFinite(weightKg) && weightKg > 0 ? weightKg : undefined
  const doseMg = validDose ? toMg(dose, unit, concentrationMgMl) : undefined
  const doseMl = validDose ? toMl(dose, unit, concentrationMgMl) : undefined
  const dosePerKg = validDose && kg ? dose / kg : undefined
  const mgPerKg = doseMg !== undefined && kg ? doseMg / kg : undefined
  const perDay = dosesPerDay && Number.isFinite(dosesPerDay) && dosesPerDay > 0 ? dosesPerDay : undefined
  const dailyMgPerKg = mgPerKg !== undefined && perDay ? mgPerKg * perDay : undefined
  const range = orientativeRange(input.name, species)

  // ¿La dosis cae dentro del intervalo indicado por el veterinario?
  const withinPrescribed = !!(
    prescribedRange &&
    dosePerKg !== undefined &&
    normUnit(prescribedRange.unit) === normUnit(unit) &&
    dosePerKg >= prescribedRange.min &&
    dosePerKg <= prescribedRange.max
  )

  if (validDose) {
    if (range && mgPerKg !== undefined) {
      if (!withinPrescribed && mgPerKg > range.max)
        warnings.push({ kind: 'above-orientative-range', severity: 'high', mgPerKg, dailyMgPerKg, range })
      else if (!withinPrescribed && mgPerKg < range.min)
        warnings.push({ kind: 'below-orientative-range', severity: 'medium', mgPerKg, dailyMgPerKg, range })
      // Total diario: una toma dentro de rango puede superar el límite del
      // día si la frecuencia es mayor que la de la ficha (p. ej. enrofloxacino
      // 5 mg/kg dos veces al día en gato = 10 mg/kg/día).
      if (dailyMgPerKg !== undefined && dailyMgPerKg > range.dailyMax)
        warnings.push({ kind: 'above-daily-range', severity: 'high', mgPerKg, dailyMgPerKg, range })
      else if (dailyMgPerKg !== undefined && dailyMgPerKg < range.dailyMin)
        warnings.push({ kind: 'below-daily-range', severity: 'medium', mgPerKg, dailyMgPerKg, range })
    } else if (!withinPrescribed) {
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

  return { doseMg, doseMl, dosePerKg, mgPerKg, dailyMgPerKg, range, warnings }
}
