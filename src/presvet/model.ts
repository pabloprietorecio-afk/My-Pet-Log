import { dayDiff, parseLocalDate, toLocalDate } from '../domain/time'

export const labels = {
  province: 'Provincia del veterinario · INE',
  nif: 'DNI o NIE',
  name: 'Nombre',
  first: 'Primer apellido',
  second: 'Segundo apellido',
  license: 'N.º de colegiado',
  date: 'Fecha de prescripción',
  number: 'N.º de receta',
  kind: 'Prescripción',
  species: 'Especie REGA',
  purpose: 'Clase de tratamiento',
  supply: 'Tipo de dispensación',
  cn: 'Código nacional',
  other: 'Código alternativo PRESVET',
  drug: 'Medicamento',
  ingredient: 'Principios activos',
  form: 'Forma farmacéutica',
  pack: 'Presentación',
  units: 'N.º de envases',
  percent: 'Porcentaje total del envase',
  days: 'Días de administración',
}
export type Field = keyof typeof labels
export type Data = Record<Field, string>
export const fields = Object.keys(labels) as Field[]
export const choices = {
  kind: { N: 'Ordinaria', S: 'Excepcional' },
  purpose: { '1': 'Terapéutico', '2': 'Metafiláctico', '3': 'Profiláctico' },
  supply: { '1': 'Dispensación', '2': 'No dispensación', '3': 'Botiquín' },
}
export const states = {
  draft: 'Borrador',
  ready: 'Pendiente de envío',
  submitted: 'Pendiente de respuesta',
  accepted: 'Aceptada según el profesional',
  rejected: 'Rechazada',
  void: 'Descartada',
}
export type Status = keyof typeof states
export type Event = { at: string; state: Status; reference: string }
export type RecordRx = {
  id: string
  patient: string
  data: Data
  state: Status
  events: Event[]
  revision?: string
}
export const next: Record<Status, Status[]> = {
  draft: ['draft', 'ready', 'void'],
  ready: ['draft', 'submitted', 'void'],
  submitted: ['accepted', 'rejected'],
  accepted: [],
  rejected: ['draft', 'void'],
  void: [],
}
export function fresh(species: string, profile?: Data) {
  const data = Object.fromEntries(fields.map((k) => [k, ''])) as Data
  if (profile) for (const k of fields.slice(0, 6)) data[k] = profile[k]
  data.date = toLocalDate(new Date())
  data.species = species === 'dog' ? '80' : species === 'cat' ? '81' : species === 'rabbit' ? '16' : ''
  return data
}
export function normal(data: Data) {
  const out = { ...data }
  for (const k of fields) out[k] = data[k].trim()
  out.nif = out.nif.toUpperCase()
  for (const k of ['days', 'units', 'percent'] as const) out[k] = out[k].replace(',', '.')
  return out
}
export function validId(id: string) {
  if (!/^(?:\d{8}|[XYZ]\d{7})[A-Z]$/.test(id)) return false
  const number = id.slice(0, -1).replace(/^[XYZ]/, (s) => String('XYZ'.indexOf(s)))
  return 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(number) % 23] === id.at(-1)
}
export function issues(d: Data, now = new Date()) {
  const errors: Partial<Record<Field, string>> = {}
  for (const k of fields) {
    if (!d[k] && k !== 'other' && k !== 'cn' && !(k === 'number' && d.supply === '3'))
      errors[k] = 'Campo obligatorio'
    if (d[k].length > 240 || /[\u0000-\u001f]/.test(d[k])) errors[k] = 'Texto no válido'
  }
  if (!validId(d.nif)) errors.nif = 'Comprueba el documento y su letra'
  if (!/^\d{2}$/.test(d.province) || +d.province < 1 || +d.province > 52)
    errors.province = 'Usa un código INE entre 01 y 52'
  if (
    !/^\d{7}$/.test(d.license) ||
    +d.license.slice(0, 2) < 1 ||
    +d.license.slice(0, 2) > 52 ||
    !+d.license.slice(2)
  )
    errors.license = 'Dos cifras de provincia y cinco de colegiación'
  for (const k of ['first', 'second', 'number', 'name'] as const)
    if (d[k].length > (k === 'first' || k === 'second' ? 55 : 50)) errors[k] = 'Texto demasiado largo'
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(d.date) ||
    d.date < '1900-03-01' ||
    d.date > toLocalDate(now) ||
    toLocalDate(parseLocalDate(d.date)) !== d.date
  )
    errors.date = 'Indica una fecha válida que no sea futura'
  if (!/^[1-9]\d{0,5}$/.test(d.species))
    errors.species = 'Comprueba el identificador de especie de la plantilla'
  for (const k of ['purpose', 'supply', 'kind'] as const)
    if (!Object.hasOwn(choices[k], d[k])) errors[k] = 'Selecciona una opción'
  if (!!d.other === !!d.cn) errors.cn = 'Indica un único código, nacional o alternativo'
  else if (d.cn && !/^\d{6}$/.test(d.cn)) errors.cn = 'Debe tener seis cifras'
  else if (d.other && !/^\d{1,10}$/.test(d.other))
    errors.other = 'Usa el código asignado por PRESVET, hasta diez cifras'
  if (!/^\d{1,8}(\.\d{1,4})?$/.test(d.units) || +d.units <= 0)
    errors.units = 'Mayor que cero, hasta cuatro decimales'
  if (!/^\d{1,3}(\.\d)?$/.test(d.percent) || +d.percent <= 0 || +d.percent > 100)
    errors.percent = 'De 0,1 a 100, sin símbolo %'
  if (!/^\d{1,3}(\.\d)?$/.test(d.days) || +d.days <= 0) errors.days = 'Mayor que cero, hasta un decimal'
  return errors
}
export function duplicateKey(d: Data) {
  return JSON.stringify([
    d.province,
    d.nif,
    d.date,
    d.number.toUpperCase(),
    d.cn,
    d.other,
    d.species,
    Number(d.units),
  ])
}
export function age(d: Data, now = new Date()) {
  return dayDiff(parseLocalDate(d.date), now)
}
export function transition(row: RecordRx, state: Status, reference = '', now = new Date()): RecordRx {
  if (!next[row.state].includes(state)) throw Error('Cambio de estado no permitido')
  if (['submitted', 'accepted', 'rejected'].includes(state) && !reference.trim())
    throw Error('Indica la referencia o el motivo oficial')
  const data = normal(row.data)
  if (state === 'ready' && Object.keys(issues(data, now)).length)
    throw Error('Completa los datos de la comunicación')
  return {
    ...row,
    data,
    state,
    events: [...row.events, { state, at: now.toISOString(), reference: reference.trim() }],
  }
}
