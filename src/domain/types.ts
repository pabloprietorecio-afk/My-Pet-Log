/**
 * Modelo de datos de Mimuko.
 *
 * Preparado para sincronización opcional futura (NO implementada):
 *  - ids UUID generados en el cliente
 *  - `updatedAt` en cada registro (último-que-escribe)
 *  - borrado lógico con `deletedAt` (los borrados se pueden propagar)
 */

/** Instante UTC en formato ISO-8601 (`Date.toISOString()`). */
export type ISODateTime = string
/** Fecha local "yyyy-mm-dd" (sin zona horaria). */
export type LocalDate = string

export interface Entity {
  id: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
  deletedAt?: ISODateTime | null
}

export type Species = 'dog' | 'cat' | 'rodent' | 'reptile' | 'rabbit' | 'bird' | 'other'
export type Sex = 'male' | 'female' | 'unknown'

export interface VetInfo {
  name?: string
  clinic?: string
  phone?: string
}

export interface Pet extends Entity {
  passport?: import("./passport").Passport
  ownerName?:string
  ownerPhone?:string
  name: string
  species: Species
  speciesName?: string
  avatarStyle?: string
  breed?: string
  sex: Sex
  birthDate?: LocalDate
  /** Imagen reducida como data-URL. */
  photo?: string
  vet: VetInfo
  /** Patologías (texto libre, las escribe el propietario). */
  conditions: string[]
  allergies: string[]
  notes?: string
}

export type EventKey =
  | 'medication'
  | 'vomit'
  | 'stool'
  | 'food'
  | 'water'
  | 'weight'
  | 'mood'
  | 'symptom'
  | 'vet'
  | 'other'
  | 'shed'
  | 'temperature'
  | 'activity'
  | 'custom'

export type InputKind = 'none' | 'level' | 'number' | 'text'

/** Botón de la rejilla de registro rápido (configurable por mascota). */
export interface EventType extends Entity {
  petId: string
  key: EventKey
  preset?: string
  label: string
  emoji: string
  input: InputKind
  /** Si existe, el detalle permite una cantidad numérica (ml, g, kg…). */
  unit?: string
  order: number
  hidden: boolean
}

export interface LogEvent extends Entity {
  petId: string
  typeId: string
  at: ISODateTime
  level?: number
  presence?: 'present'|'absent'
  durationMinutes?: number
  value?: number
  unit?: string
  note?: string
  /** Imagen reducida como data-URL. */
  photo?: string
}

export type ScheduleMode = 'scheduled' | 'asNeeded'

export interface Treatment extends Entity {
  petId: string
  name: string
  dose: number
  unit: string
  prescribedRange?: { min: number; max: number; species: Species; speciesName?: string; unit: string }
  mode: ScheduleMode
  /** Horas locales "HH:mm". */
  times: string[]
  /** 1 = cada día, 2 = día sí día no… */
  everyDays: number
  startDate: LocalDate
  endDate?: LocalDate
  /** Margen (min) alrededor de la hora para considerar la toma "a tiempo". */
  graceMinutes: number
  notes?: string
  /** Vigencia exacta de cada revisión, sin reescribir tomas anteriores. Fin exclusivo. */
  effectiveFrom?: ISODateTime
  effectiveUntil?: ISODateTime
  revisionOf?: string
  retainedSlots?: ISODateTime[]
  excludedSlots?: ISODateTime[]
}

export type DoseStatus = 'given' | 'skipped'

export interface DoseLog extends Entity {
  petId: string
  treatmentId?: string
  /** Cuándo se administró (o, si se omitió, la hora programada). */
  at: ISODateTime
  /** Toma programada a la que corresponde (instante exacto del hueco). */
  scheduledAt?: ISODateTime
  status: DoseStatus
  /** Pauta registrada en ese instante; las tomas antiguas pueden no tenerla. */
  prescription?: { name: string; dose: number; unit: string; graceMinutes: number }
  /** Identificador local del dispositivo, no identidad profesional verificada. */
  recordedBy?: string
  /** Cantidad que el cuidador declaró haber administrado, si la especificó. No modifica la pauta. */
  reportedDose?: { dose: number; unit: string }
  /** Conciliación de registros duplicados, no eliminación de las observaciones originales. */
  reconciliation?: { id: string; selectedId: string; members: string[]; at: ISODateTime; by: string }
  /** Toma suelta, sin tratamiento asociado. */
  adHoc?: { name: string; dose?: number; unit?: string }
  note?: string
}

/** Categorías de gasto de serie. Una categoría propia se guarda como texto libre. */
export type ExpenseCategoryKey = 'vet' | 'medication' | 'food' | 'insurance' | 'grooming' | 'accessories' | 'other'

/** Factura adjunta: imagen reducida o PDF, como data-URL. */
export interface Attachment {
  name: string
  mime: string
  data: string
}

/** Gasto de la mascota (con su factura, si la hay). */
export interface Expense extends Entity {
  petId: string
  date: LocalDate
  /** Importe con IVA, en la moneda indicada. */
  amount: number
  /** Código ISO 4217 (EUR, USD…). */
  currency: string
  /** Clave de serie (`ExpenseCategoryKey`) o el nombre de una categoría propia. */
  category: string
  vendor?: string
  note?: string
  attachment?: Attachment
}

/** Registros preventivos y clínicos introducidos por propietario/cuidador. */
export type HealthKind = 'vaccine' | 'deworming' | 'visit' | 'lab' | 'document' | 'surgery' | 'routine' | 'insurance' | 'microchip' | 'condition'

export interface HealthItem extends Entity {
  petId: string
  kind: HealthKind
  title: string
  date: LocalDate
  time?: string
  completedAt?: ISODateTime
  /** Fecha indicada expresamente por el usuario, no calculada por la aplicación. */
  nextDate?: LocalDate
  prevention?: {product?:string; manufacturer?:string; lot?:string; route?:'internal'|'external'|'other'; administeredBy?:string}
  note?: string
  attachment?: Attachment
  /** Transcripción automática no validada, nunca diagnóstico ni resultado confirmado. */
  extractedText?: string
  source: 'owner' | 'document'
  recordedBy?: string
}

export interface Settings {
  theme: 'system' | 'light' | 'dark'
  /** instant: el toque registra. sheet: abre la hoja de detalle primero. */
  tapMode: 'instant' | 'sheet'
  /** Leer en voz alta lo que se anota por voz. */
  voiceSpeak?: boolean
  reminders?: {enabled:boolean;medication:boolean;agenda:boolean;leadMinutes:number}
  deviceId: string
  schemaVersion: number
}

export const SCHEMA_VERSION = 3
