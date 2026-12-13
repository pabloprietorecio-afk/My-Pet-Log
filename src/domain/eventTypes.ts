import { newId } from './ids'
import type { EventKey, EventType, InputKind, LogEvent, Species } from './types'
import { formatNumber } from './time'
import { tl } from '../i18n'

export interface LevelOption {
  value: number
  label: string
  /** Texto para frases ("poca cantidad"). Si falta, se usa label en minúsculas. */
  phrase?: string
}

const SEVERITY: LevelOption[] = [
  { value: 1, label: tl('Leve') },
  { value: 2, label: tl('Moderado') },
  { value: 3, label: tl('Intenso') },
]

const LEVELS: Partial<Record<EventKey, LevelOption[]>> = {
  vomit: SEVERITY,
  symptom: SEVERITY,
  custom: SEVERITY,
  stool: [
    { value: 1, label: tl('Normal') },
    { value: 2, label: tl('Blanda') },
    { value: 3, label: tl('Diarrea') },
  ],
  food: [
    { value: 0, label: tl('Nada'), phrase: tl('no comió') },
    { value: 1, label: tl('Poca'), phrase: tl('poca cantidad') },
    { value: 2, label: tl('Normal'), phrase: tl('cantidad normal') },
    { value: 3, label: tl('Mucha'), phrase: tl('mucha cantidad') },
  ],
  water: [
    { value: 1, label: tl('Poca'), phrase: tl('poca cantidad') },
    { value: 2, label: tl('Normal'), phrase: tl('cantidad normal') },
    { value: 3, label: tl('Mucha'), phrase: tl('mucha cantidad') },
  ],
  mood: [
    { value: 1, label: tl('Decaído') },
    { value: 2, label: tl('Normal') },
    { value: 3, label: tl('Activo') },
  ],
  activity: [
    { value: 1, label: tl('Poca'), phrase: tl('poca actividad') },
    { value: 2, label: tl('Normal'), phrase: tl('actividad normal') },
    { value: 3, label: tl('Mucha'), phrase: tl('mucha actividad') },
  ],
  shed: [
    { value: 1, label: tl('Empieza'), phrase: tl('empieza la muda') },
    { value: 2, label: tl('En curso'), phrase: tl('muda en curso') },
    { value: 3, label: tl('Completa'), phrase: tl('muda completa') },
  ],
}

export function levelOptions(type: Pick<EventType, 'key' | 'input'>): LevelOption[] {
  if (type.input !== 'level') return []
  return LEVELS[type.key] ?? SEVERITY
}

export function levelPhrase(type: Pick<EventType, 'key' | 'input'>, level: number | undefined): string | undefined {
  if (level === undefined) return undefined
  const o = levelOptions(type).find((x) => x.value === level)
  return o ? (o.phrase ?? o.label.toLowerCase()) : undefined
}

export function levelLabel(type: Pick<EventType, 'key' | 'input'>, level: number | undefined): string | undefined {
  if (level === undefined) return undefined
  return levelOptions(type).find((x) => x.value === level)?.label
}

interface BuiltinDef {
  key: Exclude<EventKey, 'custom'>
  label: string
  emoji: string
  input: InputKind
  unit?: string
}

/** Nombres de serie tal como se guardaban en español (versiones anteriores y otros dispositivos). */
const ES_BUILTIN_LABELS = new Set([
  'Medicación', 'Vómito', 'Deposición', 'Comida', 'Agua', 'Peso', 'Estado', 'Síntoma', 'Veterinario', 'Otro', 'Muda',
  'Temperatura', 'Actividad', 'Regurgitación', 'Defecación', 'Excrementos',
])

/** Etiqueta para mostrar: los botones de serie con su nombre original en español se ven en el idioma elegido. */
export function displayLabel<T extends Pick<EventType, 'key' | 'label' | 'preset'>>(t: T): T {
  return ((t.key !== 'custom' && ES_BUILTIN_LABELS.has(t.label)) || (t.preset && CARE_PRESETS.some(p=>p.id===t.preset && p.label===t.label))) ? { ...t, label: tl(t.label) } : t
}

/** Todos los botones de serie (la etiqueta y la unidad pueden variar por especie). */
export const BUILTIN_TYPES: BuiltinDef[] = [
  { key: 'medication', label: tl('Medicación'), emoji: '💊', input: 'none' },
  { key: 'vomit', label: tl('Vómito'), emoji: '🤮', input: 'level' },
  { key: 'stool', label: tl('Deposición'), emoji: '💩', input: 'level' },
  { key: 'food', label: tl('Comida'), emoji: '🍽️', input: 'level', unit: 'g' },
  { key: 'water', label: tl('Agua'), emoji: '💧', input: 'level', unit: 'ml' },
  { key: 'weight', label: tl('Peso'), emoji: '⚖️', input: 'number', unit: 'kg' },
  { key: 'mood', label: tl('Estado'), emoji: '❤️', input: 'level' },
  { key: 'symptom', label: tl('Síntoma'), emoji: '❗', input: 'level' },
  { key: 'vet', label: tl('Veterinario'), emoji: '🩺', input: 'text' },
  { key: 'other', label: tl('Otro'), emoji: '📝', input: 'text' },
  { key: 'shed', label: tl('Muda'), emoji: '🦎', input: 'level' },
  { key: 'temperature', label: tl('Temperatura'), emoji: '🌡️', input: 'number', unit: '°C' },
  { key: 'activity', label: tl('Actividad'), emoji: '⚡', input: 'level' },
]

type BuiltinKey = BuiltinDef['key']

interface SpeciesDef {
  /** Nombre corto (cabecera, listas). */
  label: string
  /** Nombre en el selector de la ficha. */
  pick: string
  /** Botones visibles, en orden. El resto de botones de serie se crean ocultos (se activan en «Personalizar»). */
  buttons: BuiltinKey[]
  /** Unidad del peso. */
  weightUnit: 'kg' | 'g'
  /** Cambios de nombre para esta especie. */
  labels?: Partial<Record<BuiltinKey, string>>
}

/**
 * Botones de serie por especie. Son atajos de registro, no indicaciones clínicas:
 * el propietario puede ocultar, mostrar, reordenar o crear los suyos.
 * (Conejos y roedores no vomitan, por eso no llevan «Vómito»; en reptiles y aves se habla de regurgitación.)
 */
export const SPECIES: Record<Species, SpeciesDef> = {
  other: {
    label: tl('Otro'), pick: tl('Otro'), weightUnit: 'kg',
    buttons: ['medication', 'food', 'water', 'weight', 'activity', 'symptom', 'vet', 'other', 'temperature'],
  },
  dog: {
    label: tl('Perro'),
    pick: tl('Perro'),
    weightUnit: 'kg',
    buttons: ['medication', 'vomit', 'stool', 'food', 'water', 'weight', 'mood', 'symptom', 'vet', 'other', 'temperature'],
  },
  cat: {
    label: tl('Gato'),
    pick: tl('Gato'),
    weightUnit: 'kg',
    buttons: ['medication', 'vomit', 'stool', 'food', 'water', 'weight', 'mood', 'symptom', 'vet', 'other', 'temperature'],
  },
  rodent: {
    label: tl('Roedor'),
    pick: tl('Hámster / roedor'),
    weightUnit: 'g',
    buttons: ['medication', 'food', 'water', 'weight', 'stool', 'activity', 'mood', 'symptom', 'vet', 'other', 'temperature'],
  },
  reptile: {
    label: tl('Reptil'),
    pick: tl('Serpiente / reptil'),
    weightUnit: 'g',
    buttons: ['medication', 'food', 'shed', 'stool', 'vomit', 'weight', 'temperature', 'symptom', 'vet', 'other'],
    labels: { vomit: tl('Regurgitación'), stool: tl('Defecación') },
  },
  rabbit: {
    label: tl('Conejo'),
    pick: tl('Conejo'),
    weightUnit: 'kg',
    buttons: ['medication', 'food', 'water', 'stool', 'weight', 'activity', 'mood', 'symptom', 'vet', 'other', 'temperature'],
  },
  bird: {
    label: tl('Pájaro'),
    pick: tl('Pájaro'),
    weightUnit: 'g',
    buttons: ['medication', 'food', 'water', 'stool', 'weight', 'shed', 'activity', 'symptom', 'vet', 'other', 'temperature'],
    labels: { vomit: tl('Regurgitación'), stool: tl('Excrementos') },
  },
}

export const SPECIES_ORDER: Species[] = ['dog', 'cat', 'rabbit', 'rodent', 'bird', 'reptile', 'other']

export function speciesLabel(s: Species, name?: string): string {
  if (s === 'other' && name?.trim()) return name.trim()
  return SPECIES[s]?.label ?? s
}

/** Crea todos los botones de serie de una mascota: los de su especie visibles y en orden; el resto, ocultos. */
export function seedEventTypes(petId: string, nowIso: string, species: Species = 'dog'): EventType[] {
  const sp = SPECIES[species] ?? SPECIES.dog
  const rest = BUILTIN_TYPES.map((d) => d.key).filter((k) => !sp.buttons.includes(k))
  return [...sp.buttons, ...rest].map((key, i) => {
    const d = BUILTIN_TYPES.find((x) => x.key === key)!
    return {
      id: newId(),
      petId,
      key: d.key,
      label: sp.labels?.[d.key] ?? d.label,
      emoji: d.emoji,
      input: d.input,
      unit: d.key === 'weight' ? sp.weightUnit : d.unit,
      order: i,
      hidden: !sp.buttons.includes(key),
      createdAt: nowIso,
      updatedAt: nowIso,
    }
  })
}

/** Botones de serie que le faltan a una mascota creada con una versión anterior (solo temperatura se añade visible). */
export function missingBuiltinTypes(petId: string, existing: Pick<EventType, 'key' | 'order'>[], nowIso: string, species: Species): EventType[] {
  const have = new Set(existing.map((t) => t.key))
  const maxOrder = existing.reduce((m, t) => Math.max(m, t.order), -1)
  return seedEventTypes(petId, nowIso, species)
    .filter((t) => !have.has(t.key))
    .map((t, i) => ({ ...t, hidden: t.key !== 'temperature', order: maxOrder + 1 + i }))
}

export type TapBehavior = 'medication' | 'sheet' | 'instant'

/** Qué hace el toque en un botón con el modo "un toque". */
export function tapBehavior(type: Pick<EventType, 'key' | 'input'>): TapBehavior {
  if (type.key === 'medication') return 'medication'
  // Un síntoma sin nombre no le sirve al veterinario: se pide cuál (un toque en una sugerencia).
  if (type.key === 'symptom') return 'sheet'
  if (type.input === 'number' || type.input === 'text') return 'sheet'
  return 'instant'
}

/** Texto de detalle de un evento: "moderado · 120 ml · nota". */
export function describeEvent(type: Pick<EventType, 'key' | 'input' | 'unit'>, ev: LogEvent): string {
  const parts: string[] = []
  const phrase = levelPhrase(type, ev.level)
  if (phrase) parts.push(phrase)
  if (ev.value !== undefined && ev.value !== null) {
    parts.push(`${formatNumber(ev.value)} ${ev.unit ?? type.unit ?? ''}`.trim())
  }
  if(ev.presence==='absent')parts.push(tl('Ausencia observada'))
  if(ev.durationMinutes!==undefined)parts.push(tl('Duración: {0} min',formatNumber(ev.durationMinutes)))
  if (ev.note) parts.push(ev.note)
  return parts.join(' · ')
}

/** ¿Es un tipo cuyo recuento interesa como "incidencia" en gráficas de síntomas? */
export function isIncidentKey(key: EventKey): boolean {
  return key === 'vomit' || key === 'stool' || key === 'symptom' || key === 'custom'
}

/** Sugerencias de un toque en la hoja de «Síntoma». No es una lista clínica: solo atajos de texto. */
export const SYMPTOM_SUGGESTIONS = [tl('Tos'), tl('Estornudos'), tl('Picor'), tl('Cojera'), tl('Temblores'), tl('Convulsión'), tl('Jadeo'), tl('Dolor')] as const

/** Iconos antiguos que se renderizaban mal (📅 muestra «July 17») → nuevos, solo si el usuario no los cambió. */
export const LEGACY_EMOJI: Partial<Record<EventKey, { from: string[]; to: string }>> = {
  vet: { from: ['📅'], to: '🩺' },
  symptom: { from: ['🩺', '🌡️'], to: '❗' },
  temperature: { from: ['☀️'], to: '🌡️' },
  other: { from: ['➕'], to: '📝' },
}

/** Pregunta que acompaña a las opciones de nivel tras registrar. */
export function levelQuestion(key: EventKey): string {
  switch (key) {
    case 'food':
    case 'water':
      return tl('¿Cuánto?')
    case 'stool':
      return tl('¿Cómo era?')
    case 'mood':
      return tl('¿Cómo está?')
    case 'activity':
      return tl('¿Cuánta?')
    case 'shed':
      return tl('¿En qué fase?')
    default:
      return tl('¿Intensidad?')
  }
}

export const DOSE_UNITS = ['mg', 'ml', tl('comprimido'), tl('cápsula'), tl('gotas'), 'UI', 'g', tl('sobre')] as const

interface CarePreset {id:string;label:string;emoji:string;input:InputKind;unit?:string;species?:Species[];symptom?:boolean;aliases:string[]}
export const CARE_PRESETS:CarePreset[]=[
 {id:'urine',label:'Micción',emoji:'🚽',input:'level',unit:'ml',aliases:['miccion','orina','orino','pis','hizo pis']},
 {id:'walk',label:'Paseo',emoji:'🦮',input:'none',unit:'min',species:['dog','cat'],aliases:['paseo','paseado','pasear']},
 {id:'sleep',label:'Descanso',emoji:'😴',input:'none',unit:'min',aliases:['descanso','sueno','durmio','dormido']},
 {id:'bcs',label:'Condición corporal',emoji:'⚖️',input:'number',unit:'/9',species:['dog','cat'],aliases:['condicion corporal','bcs']},
 {id:'wellbeing',label:'Bienestar',emoji:'❤️',input:'number',unit:'/5',aliases:['bienestar']},
 {id:'cough',label:'Tos',emoji:'❗',input:'level',symptom:true,aliases:['tos','tose','tosio']},
 {id:'itch',label:'Picor',emoji:'❗',input:'level',symptom:true,aliases:['picor','rascado','rasca']},
 {id:'limp',label:'Cojera',emoji:'❗',input:'level',symptom:true,aliases:['cojera','cojea']},
 {id:'pain',label:'Dolor',emoji:'❗',input:'level',symptom:true,aliases:['dolor']},
 {id:'breathing',label:'Dificultad respiratoria',emoji:'❗',input:'level',symptom:true,aliases:['dificultad respiratoria','dificultad para respirar']},
 {id:'seizure',label:'Convulsión',emoji:'❗',input:'level',symptom:true,aliases:['convulsion','convulsiono']},
]
export function presetIsSymptom(type:Pick<EventType,'key'|'preset'>){
 return type.key==='symptom'||type.key==='vomit'||type.key==='stool'||CARE_PRESETS.some(p=>p.id===type.preset&&p.symptom)
}
export function presetValidValue(type:Pick<EventType,'preset'>,value:number|undefined){
 if(value===undefined)return true
 if(!Number.isFinite(value)||value<0)return false
 if(type.preset==='bcs')return Number.isInteger(value)&&value>=1&&value<=9
 if(type.preset==='wellbeing')return Number.isInteger(value)&&value>=1&&value<=5
 return true
}
export function missingCarePresets(petId:string,existing:EventType[],now:string,species:Species):EventType[]{
 const have=new Set(existing.map(t=>t.id)),max=existing.reduce((m,t)=>Math.max(m,t.order),-1)
 return CARE_PRESETS.filter(p=>(!p.species||p.species.includes(species))&&!have.has('care-'+p.id+'-'+petId))
 .map((p,i)=>({id:'care-'+p.id+'-'+petId,petId,key:'custom',preset:p.id,label:p.label,emoji:p.emoji,input:p.input,unit:p.unit,order:max+i+1,hidden:true,createdAt:now,updatedAt:now}))
}
