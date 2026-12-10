import type { DoseLog, ISODateTime, Treatment } from './types'
import {
  addDays,
  dayDiff,
  endOfLocalDay,
  formatNumber,
  parseLocalDate,
  startOfLocalDay,
  toLocalDate,
  withTime,
} from './time'
import { tl } from '../i18n'

/** Una toma programada ("hueco"). */
export interface Slot {
  treatmentId: string
  /** ISO exacto del hueco; es la clave con la que se enlazan los DoseLog. */
  scheduledAt: ISODateTime
  at: Date
}

export type DoseState = 'given' | 'late' | 'skipped' | 'upcoming' | 'due' | 'overdue'

export const slotKey = (treatmentId: string, scheduledAt: ISODateTime) => `${treatmentId}|${scheduledAt}`

/** Huecos de un tratamiento programado dentro de [from, to] (ambos incluidos). */
export function slotsInRange(t: Treatment, from: Date, to: Date): Slot[] {
  if (t.mode !== 'scheduled' || t.deletedAt) return []
  const start = parseLocalDate(t.startDate)
  const end = t.endDate ? endOfLocalDay(parseLocalDate(t.endDate)) : null
  const every = Math.max(1, t.everyDays || 1)
  const out: Slot[] = []
  for (let d = startOfLocalDay(from); d <= to; d = addDays(d, 1)) {
    if (d < start) continue
    if (dayDiff(start, d) % every !== 0) continue
    for (const hhmm of t.times) {
      const at = withTime(d, hhmm)
      if (at < from || at > to) continue
      if (end && at > end) continue
      const iso = at.toISOString()
      if (t.excludedSlots?.includes(iso)) continue
      if (t.effectiveFrom && iso < t.effectiveFrom) continue
      if (t.effectiveUntil && iso >= t.effectiveUntil && !t.retainedSlots?.includes(iso)) continue
      out.push({ treatmentId: t.id, scheduledAt: iso, at })
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime())
}

/** Encuentra el hueco temporal más cercano, aunque ya esté registrado.
 * No saltar a otra toma por un toque repetido. Una toma real fuera de la ventana se registra como adicional.
 */
export function nearestScheduledSlot(t: Treatment, at: Date): Slot | null {
  const best = slotsInRange(t, addDays(startOfLocalDay(at), -1), endOfLocalDay(addDays(at, 1)))
    .sort((a,b) => Math.abs(a.at.getTime()-at.getTime()) - Math.abs(b.at.getTime()-at.getTime()))[0]
  return best && Math.abs(best.at.getTime()-at.getTime()) <= Math.max(t.graceMinutes*2,180)*60_000 ? best : null
}

/** Estado de un hueco según su registro (si existe) y la hora actual. */
export function doseState(
  slot: Pick<Slot, 'scheduledAt'>,
  log: DoseLog | undefined,
  graceMinutes: number,
  now: Date,
): DoseState {
  const scheduled = Date.parse(slot.scheduledAt)
  if (log) {
    if (log.status === 'skipped') return 'skipped'
    const delayMin = (Date.parse(log.at) - scheduled) / 60_000
    return delayMin > (log.prescription?.graceMinutes ?? graceMinutes) ? 'late' : 'given'
  }
  const diffMin = (now.getTime() - scheduled) / 60_000
  if (diffMin < -graceMinutes) return 'upcoming'
  if (diffMin <= graceMinutes) return 'due'
  return 'overdue'
}

/** Etiqueta visible. `overdue` es "Sin dar" el mismo día y "Sin registrar" si ya pasó el día. */
export function doseStateLabel(state: DoseState, scheduledAt: ISODateTime, now: Date): string {
  switch (state) {
    case 'given':
      return tl('Administrada')
    case 'late':
      return tl('Administrada con retraso')
    case 'skipped':
      return tl('Omitida')
    case 'upcoming':
      return tl('Pendiente')
    case 'due':
      return tl('Toca ahora')
    case 'overdue':
      return toLocalDate(new Date(scheduledAt)) === toLocalDate(now) ? tl('Sin dar') : tl('Sin registrar')
  }
}

/** Mapa hueco → registro. No se oculta una administración por una omisión concurrente. */
export function doseGroups(logs: DoseLog[]): Map<string, DoseLog[]> {
  const groups = new Map<string, DoseLog[]>()
  for (const l of logs) {
    if (l.deletedAt || !l.treatmentId || !l.scheduledAt) continue
    const k=slotKey(l.treatmentId,l.scheduledAt)
    const group=groups.get(k)??[]
    group.push(l); groups.set(k,group)
  }
  return groups
}

/** Solo vale si TODOS los registros conocidos aceptan la misma decisión.
 * Un registro nuevo o una conciliación concurrente incompatible reabre el aviso.
 */
export function reconciledId(group: DoseLog[]): string | undefined {
  if(group.length<2)return undefined
  const r=group[0].reconciliation
  if(!r)return undefined
  const ids=group.map(l=>l.id).sort()
  if(JSON.stringify(ids)!==JSON.stringify([...r.members].sort())||!ids.includes(r.selectedId))return undefined
  if(!group.every(l=>l.reconciliation?.id===r.id&&l.reconciliation.selectedId===r.selectedId&&JSON.stringify([...l.reconciliation.members].sort())===JSON.stringify(ids)))return undefined
  return r.selectedId
}

export function indexLogs(logs: DoseLog[]): Map<string, DoseLog> {
  const map=new Map<string,DoseLog>()
  for(const [k,group] of doseGroups(logs)){
    const selected=reconciledId(group)
    const ordered=[...group].sort((a,b)=>Number(b.status==='given')-Number(a.status==='given')||b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id))
    map.set(k,group.find(l=>l.id===selected)??ordered[0])
  }
  return map
}

export function duplicateDoseKeys(logs: DoseLog[]): Set<string> {
  return new Set([...doseGroups(logs)].filter(([,g])=>g.length>1&&!reconciledId(g)).map(([k])=>k))
}
export function reconciliationLabels(logs:DoseLog[]):Map<string,'selected'|'duplicate'> {
  const result=new Map<string,'selected'|'duplicate'>()
  for(const group of doseGroups(logs).values()){
    const id=reconciledId(group)
    if(id)for(const l of group)result.set(l.id,l.id===id?'selected':'duplicate')
  }
  return result
}

/** Nunca presentar la pauta actual como si fuera una dosis histórica comprobada. */
export function recordedDose(log: DoseLog, treatment?: Treatment): { name: string; dose: string } {
  const p = log.prescription ?? log.adHoc
  const actual = log.reportedDose
  const declared = actual ? `${formatNumber(actual.dose, 6)} ${actual.unit}`.trim() : undefined
  return {
    name: p?.name ?? treatment?.name ?? tl('Medicamento'),
    dose: declared ? tl('Dosis declarada: {0}', declared) + (log.prescription ? ` · ${tl('Pauta')}: ${doseText(log.prescription)}` : '') : p?.dose !== undefined ? `${formatNumber(p.dose, 6)} ${p.unit ?? ''}`.trim() :
      log.treatmentId ? tl('Dosis histórica no registrada') : '',
  }
}

export interface AdherenceRow {
  treatment: Treatment
  planned: number
  given: number
  late: number
  skipped: number
  /** Huecos pasados sin ningún registro. */
  unrecorded: number
  /** Huecos aún no vencidos (no cuentan como previstos). */
  pending: number
  /** Administraciones sin hueco (a demanda, sueltas o de una pauta anterior). */
  extra: number
  /** % de tomas previstas administradas (a tiempo o con retraso). null si no había ninguna. */
  pct: number | null
}

export function adherence(
  treatments: Treatment[],
  logs: DoseLog[],
  from: Date,
  to: Date,
  now: Date,
): AdherenceRow[] {
  const liveLogs = logs.filter((l) => !l.deletedAt)
  const index = indexLogs(liveLogs)
  const rows: AdherenceRow[] = []
  for (const t of treatments) {
    if (t.deletedAt) continue
    const slots = slotsInRange(t, from, to)
    let given = 0
    let late = 0
    let skipped = 0
    let unrecorded = 0
    let pending = 0
    const matched = new Set<string>()
    const matchedSlots = new Set(slots.map(s => s.scheduledAt))
    for (const s of slots) {
      const k = slotKey(t.id, s.scheduledAt)
      const log = index.get(k)
      if (log) matched.add(log.id)
      const st = doseState(s, log, t.graceMinutes, now)
      if (st === 'given') given++
      else if (st === 'late') late++
      else if (st === 'skipped') skipped++
      else if (st === 'overdue') unrecorded++
      else pending++
    }
    const fromIso = from.toISOString()
    const toIso = to.toISOString()
    const extra = liveLogs.filter(
      (l) =>
        l.treatmentId === t.id &&
        l.status === 'given' &&
        !matched.has(l.id) &&
        (!l.scheduledAt || (!matchedSlots.has(l.scheduledAt) && index.get(slotKey(t.id,l.scheduledAt))?.id===l.id)) &&
        l.at >= fromIso &&
        l.at <= toIso,
    ).length
    const planned = given + late + skipped + unrecorded
    rows.push({
      treatment: t,
      planned,
      given,
      late,
      skipped,
      unrecorded,
      pending,
      extra,
      pct: planned === 0 ? null : Math.round(((given + late) / planned) * 100),
    })
  }
  return rows
}

/** ¿El tratamiento está activo en la fecha dada? */
export function isTreatmentActive(t: Treatment, now: Date): boolean {
  if (t.deletedAt) return false
  const iso = now.toISOString()
  if (t.effectiveFrom && iso < t.effectiveFrom) return false
  if (t.effectiveUntil && iso >= t.effectiveUntil) return false
  const today = toLocalDate(now)
  if (t.startDate > today) return false
  if (t.endDate && t.endDate < today) return false
  return true
}

export function doseText(t: Pick<Treatment, 'dose' | 'unit'>): string {
  return `${formatNumber(t.dose)} ${t.unit}`.trim()
}

export function scheduleText(t: Pick<Treatment, 'mode' | 'times' | 'everyDays'>): string {
  if (t.mode === 'asNeeded') return tl('Si hace falta')
  const every = t.everyDays <= 1 ? tl('Cada día') : t.everyDays === 2 ? tl('Día sí, día no') : tl('Cada {0} días', t.everyDays)
  const times = [...t.times].sort().join(', ')
  return times ? `${every} · ${times}` : every
}

/** Campos que, si cambian, alteran el calendario de huecos. */
export function scheduleChanged(a: Treatment, b: Partial<Treatment>): boolean {
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
  if (b.name !== undefined && b.name !== a.name) return true
  if (b.dose !== undefined && b.dose !== a.dose) return true
  if (b.unit !== undefined && b.unit !== a.unit) return true
  if (b.graceMinutes !== undefined && b.graceMinutes !== a.graceMinutes) return true
  if ('endDate' in b && b.endDate !== a.endDate) return true
  if (b.mode !== undefined && b.mode !== a.mode) return true
  if (b.everyDays !== undefined && b.everyDays !== a.everyDays) return true
  if (b.startDate !== undefined && b.startDate !== a.startDate) return true
  if (b.times !== undefined && !same([...b.times].sort(), [...a.times].sort())) return true
  return false
}
