/**
 * Ejecuta lo interpretado por voz contra el repositorio y prepara los textos de confirmación.
 */
import { repo } from '../data/instance'
import { describeEvent } from '../domain/eventTypes'
import { doseText, isTreatmentActive, slotsInRange } from '../domain/schedule'
import { addDays, endOfLocalDay, formatTime, startOfLocalDay, startOfWeek } from '../domain/time'
import type { EventType, Pet, Treatment } from '../domain/types'
import { parseVoice, type VoiceAction, type VoiceContext, type VoiceQuery, type VoiceResult } from './parse'
import { locale, lowerName, tl } from '../i18n'

export interface Done {
  kind: 'event' | 'dose'
  id: string
  /** Texto corto para la tarjeta y la voz: «Vómito leve», «Prednisona 5 mg dada». */
  text: string
  emoji?: string
  typeKey?: EventType['key']
  at: Date
  /** Para «Editar» (solo eventos). */
  typeId?: string
}

export type Outcome =
  | { kind: 'saved'; petId: string; done: Done[]; ignored: string[]; needsTreatment?: boolean }
  | { kind: 'answer'; petId: string; text: string }
  | { kind: 'undone'; text: string }
  | { kind: 'help' }
  | { kind: 'none'; text: string }

/** Lo último que se guardó por voz (para «deshacer» o el botón Deshacer). */
let lastBatch: Done[] = []

export async function buildContext(currentPetId: string, now = new Date()): Promise<VoiceContext & { petsFull: Pet[] }> {
  const pets = await repo.listPets()
  const types = new Map<string, EventType[]>()
  const trs = new Map<string, Treatment[]>()
  for (const p of pets) {
    types.set(p.id, await repo.listEventTypes(p.id))
    trs.set(p.id, (await repo.listTreatments(p.id)).filter((t) => isTreatmentActive(t, now)))
  }
  return {
    now,
    pets: pets.map((p) => ({ id: p.id, name: p.name })),
    petsFull: pets,
    currentPetId,
    types: (id) => types.get(id) ?? [],
    treatments: (id) => trs.get(id) ?? [],
  }
}

const hhmm = (d: Date) => formatTime(d)
const sameDay = (a: Date, b: Date) => startOfLocalDay(a).getTime() === startOfLocalDay(b).getTime()
function when(at: Date, now: Date, said: boolean): string {
  if (!said) return ''
  if (sameDay(at, now)) return ` · ${hhmm(at)}`
  if (sameDay(at, addDays(now, -1))) return ` · ${tl('ayer')} ${hhmm(at)}`
  return ` · ${at.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })} ${hhmm(at)}`
}

/** Hueco de la toma más cercano a la hora dicha (o a ahora) que aún no está registrado. */
function slotFor(t: Treatment, at: Date) {
  const slots = slotsInRange(t, addDays(startOfLocalDay(at), -1), endOfLocalDay(at))
    .sort((a, b) => Math.abs(a.at.getTime() - at.getTime()) - Math.abs(b.at.getTime() - at.getTime()))
  const best = slots[0]
  const limit = Math.max(t.graceMinutes * 2, 180) * 60_000
  return best && Math.abs(best.at.getTime() - at.getTime()) <= limit ? best : null
}

async function apply(petId: string, a: VoiceAction, ctx: VoiceContext): Promise<Done | 'needsTreatment' | 'duplicate' | 'noSlot'> {
  if (a.kind === 'event') {
    const type = ctx.types(petId).find((t) => t.id === a.typeId)!
    const ev = await repo.addEvent({ petId, typeId: a.typeId, at: a.at.toISOString(), level: a.level, value: a.value, unit: a.unit, note: a.note })
    const det = describeEvent(type, ev)
    return { kind: 'event', id: ev.id, typeId: type.id, typeKey: type.key, emoji: type.emoji, at: a.at, text: `${type.label}${det ? `, ${det}` : ''}${when(a.at, ctx.now, a.timeSaid)}` }
  }
  if (a.kind === 'adhoc') {
    const log = await repo.logDose({ petId, at: a.at.toISOString(), status: 'given', adHoc: { name: a.name, dose: a.dose, unit: a.unit } })
    return { kind: 'dose', id: log.id, typeKey: 'medication', at: a.at, text: `${a.name}${a.dose !== undefined ? ` ${a.dose} ${a.unit ?? ''}`.trimEnd() : ''} dada${when(a.at, ctx.now, a.timeSaid)}` }
  }
  if (!a.treatmentId) return 'needsTreatment'
  const t = ctx.treatments(petId).find((x) => x.id === a.treatmentId)!
  const slot = t.mode === 'scheduled' ? slotFor(t, a.at) : null
  if (t.mode === 'scheduled' && !slot) return 'noSlot'
  // Sin hora dicha, una toma programada se apunta a su hora de registro real (ahora); con hora dicha, a esa hora.
  const { log, created } = await repo.logDoseResult({ petId, treatmentId: t.id, scheduledAt: slot?.scheduledAt, status: a.status, at: (a.status === 'skipped' && slot ? slot.at : a.at).toISOString() })
  if (!created) return 'duplicate'
  const verb = a.status === 'given' ? tl('dada') : tl('sin dar')
  return { kind: 'dose', id: log.id, typeKey: 'medication', at: a.at, text: `${t.name} ${doseText(t)} ${verb}${slot ? tl(' (toma de las {0})', hhmm(slot.at)) : when(a.at, ctx.now, a.timeSaid)}` }
}

export async function undoLast(): Promise<string | null> {
  if (!lastBatch.length) return null
  for (const d of lastBatch) {
    if (d.kind === 'event') await repo.deleteEvent(d.id)
    else await repo.deleteDoseLog(d.id)
  }
  const text = lastBatch.map((d) => d.text.split(/[,·]/)[0].trim()).join(', ')
  lastBatch = []
  return text
}

async function answer(petId: string, q: VoiceQuery, ctx: VoiceContext): Promise<string> {
  const now = ctx.now
  const pet = ctx.pets.find((p) => p.id === petId)?.name ?? ''
  if (q.kind === 'count') {
    const type = ctx.types(petId).find((t) => t.id === q.typeId)!
    const from = q.range === 'week' ? startOfWeek(now) : q.range === 'yesterday' ? startOfLocalDay(addDays(now, -1)) : startOfLocalDay(now)
    const to = q.range === 'yesterday' ? endOfLocalDay(addDays(now, -1)) : now
    const n = (await repo.listEvents(petId, from, to)).filter((e) => e.typeId === type.id).length
    const range = q.range === 'week' ? tl('esta semana') : q.range === 'yesterday' ? tl('ayer') : tl('hoy')
    return n === 1 ? tl('{0}: 1 registro de {1} {2}.', pet, lowerName(type.label), range) : tl('{0}: {1} registros de {2} {3}.', pet, n, lowerName(type.label), range)
  }
  if (q.medication) {
    const logs = (await repo.listDoseLogs(petId, addDays(now, -60), now))
      .filter((l) => l.status === 'given' && (!q.treatmentId || l.treatmentId === q.treatmentId))
      .sort((a, b) => b.at.localeCompare(a.at))
    const l = logs[0]
    if (!l) return tl('No hay tomas dadas registradas{0} en los últimos 60 días.', q.treatmentId ? tl(' de ese tratamiento') : '')
    const name = l.prescription?.name ?? l.adHoc?.name ?? ctx.treatments(petId).find((t) => t.id === l.treatmentId)?.name ?? tl('Medicación')
    return tl('Última toma: {0}, {1}.', name, when(new Date(l.at), now, true).replace(' · ', ''))
  }
  const type = ctx.types(petId).find((t) => t.id === q.typeId)!
  const evs = (await repo.listEvents(petId)).filter((e) => e.typeId === type.id).sort((a, b) => b.at.localeCompare(a.at))
  const e = evs[0]
  if (!e) return tl('No hay registros de {0}.', lowerName(type.label))
  const det = describeEvent(type, e)
  return tl('Último registro de {0}: {1}{2}.', lowerName(type.label), when(new Date(e.at), now, true).replace(' · ', ''), det ? `, ${det}` : '')
}

/** Interpreta y ejecuta una frase. */
export async function runVoice(text: string, currentPetId: string): Promise<Outcome> {
  const ctx = await buildContext(currentPetId)
  const r: VoiceResult = parseVoice(text, ctx)
  if (r.kind === 'none') return { kind: 'none', text }
  if (r.kind === 'help') return { kind: 'help' }
  if (r.kind === 'undo') {
    const t = await undoLast()
    return { kind: 'undone', text: t ? tl('Deshecho: {0}', t) : tl('No hay nada que deshacer de esta sesión de voz.') }
  }
  if (r.kind === 'query') return { kind: 'answer', petId: r.petId, text: await answer(r.petId, r.query, ctx) }
  const done: Done[] = []
  let needsTreatment = false
  const warnings: string[] = []
  for (const a of r.actions) {
    const d = await apply(r.petId, a, ctx)
    if (d === 'needsTreatment') needsTreatment = true
    else if (d === 'duplicate') warnings.push(tl('Esta toma ya tiene un registro. Revisa el historial.'))
    else if (d === 'noSlot') warnings.push(tl('Revisa las tomas programadas antes de registrar otra.'))
    else done.push(d)
  }
  lastBatch = done
  if (!done.length && warnings.length) return { kind: 'answer', petId: r.petId, text: warnings.join(' ') }
  return { kind: 'saved', petId: r.petId, done, ignored: [...r.ignored, ...warnings], needsTreatment }
}

/** Frase corta para leer en voz alta. */
export function spoken(o: Outcome, petName?: string): string {
  if (o.kind === 'saved') {
    if (!o.done.length) return o.needsTreatment ? tl('¿Qué medicamento? Dímelo por su nombre.') : tl('No lo he entendido.')
    const say = (t: string) => t.replace(` · ${tl('ayer')} `, tl(', ayer a las ')).replace(/ · (\d)/, `${tl(', a las ')}$1`).replace(/ · /g, ', ')
    return tl('Anotado{0}: {1}.', petName ? tl(' para {0}', petName) : '', o.done.map((d) => say(d.text)).join('; '))
  }
  if (o.kind === 'none') return tl('No lo he entendido.')
  if (o.kind === 'help') return tl('Estas son las frases que entiendo.')
  return o.text
}
