/** Filas de la cronología (registros y tomas), compartidas por Hoy e Historial. */
import { useMemo } from 'react'
import { repo } from '../data/instance'
import { useDoseLogs, useEventTypes, useEvents, useTreatments } from '../data/hooks'
import { describeEvent } from '../domain/eventTypes'
import { recordedDose, duplicateDoseKeys, slotKey } from '../domain/schedule'
import type { DoseLog, EventType, LogEvent, Treatment } from '../domain/types'
import { formatDateTime, formatTime } from '../domain/time'
import { Sheet, confirmDialog } from './components'
import { TypeIcon } from './art/TypeIcon'
import { EventSheet } from './EventSheet'
import { IconTrash } from './icons'
import { tl } from '../i18n'

export type Entry =
  | { kind: 'event'; at: string; id: string; type: EventType; ev: LogEvent }
  | { kind: 'dose'; at: string; id: string; log: DoseLog; conflict?: boolean }

export function useEntries(petId: string, from?: Date, to?: Date) {
  const types = useEventTypes(petId)
  const events = useEvents(petId, from, to)
  const logs = useDoseLogs(petId, from, to)
  const treatments = useTreatments(petId)
  const trById = useMemo(() => new Map((treatments ?? []).map((t) => [t.id, t])), [treatments])
  const entries = useMemo(() => {
    const tById = new Map((types ?? []).map((t) => [t.id, t]))
    const out: Entry[] = []
    for (const ev of events ?? []) {
      const type = tById.get(ev.typeId)
      if (type) out.push({ kind: 'event', at: ev.at, id: ev.id, type, ev })
    }
    const conflicts = duplicateDoseKeys(logs ?? [])
    for (const log of logs ?? []) out.push({ kind: 'dose', at: log.at, id: log.id, log, conflict: !!log.treatmentId && !!log.scheduledAt && conflicts.has(slotKey(log.treatmentId, log.scheduledAt)) })
    return out.sort((a, b) => b.at.localeCompare(a.at))
  }, [types, events, logs])
  const ready = types !== undefined && events !== undefined && logs !== undefined
  return { entries, trById, types: types ?? [], ready }
}

export function doseName(log: DoseLog, trById: Map<string, Treatment>) {
  const t = log.treatmentId ? trById.get(log.treatmentId) : undefined
  return recordedDose(log, t)
}

/** Contenido de una fila de cronología: hora · icono · tipo y detalle. */
export function EntryRow({ e, trById }: { e: Entry; trById: Map<string, Treatment> }) {
  if (e.kind === 'event') {
    const det = describeEvent(e.type, e.ev)
    return (
      <>
        <span className="t">{formatTime(e.at)}</span>
        <span className="e" aria-hidden="true">
          <TypeIcon k={e.type.key} emoji={e.type.emoji} />
        </span>
        <span className="txt">
          <span className="lab">{e.type.label}</span>
          {det && <span className="det">{det}</span>}
        </span>
        {e.ev.photo ? <span aria-label={tl('con foto')}>📷</span> : <span />}
      </>
    )
  }
  const { name, dose } = doseName(e.log, trById)
  const skipped = e.log.status === 'skipped'
  return (
    <>
      <span className="t">{formatTime(e.at)}</span>
      <span className="e" aria-hidden="true">
        <TypeIcon k="medication" />
      </span>
      <span className="txt">
        <span className="lab">
          {name} {dose && <span className="muted" style={{ fontWeight: 600 }}>{dose}</span>}
        </span>
        <span className="det">{e.conflict ? tl('Posible duplicado: revisar historial') : tl('Medicación')}</span>
      </span>
      <span className={`badge ${skipped ? '' : 'ok'}`}>{skipped ? tl('Omitida') : tl('Dada')}</span>
    </>
  )
}

export function entryLabel(e: Entry, trById: Map<string, Treatment>) {
  if (e.kind === 'event') return `${formatTime(e.at)}, ${e.type.label}. ${describeEvent(e.type, e.ev)}. Editar`
  const { name } = doseName(e.log, trById)
  return tl('{0}, {1}, {2}. Ver toma', formatTime(e.at), name, e.log.status === 'skipped' ? tl('omitida') : tl('dada'))
}

/** Hoja de edición para una entrada (registro o toma). */
export function EntryEditor({ petId, entry, trById, onClose }: { petId: string; entry: Entry; trById: Map<string, Treatment>; onClose: () => void }) {
  if (entry.kind === 'event') return <EventSheet petId={petId} type={entry.type} event={entry.ev} onClose={onClose} />
  const { name, dose } = doseName(entry.log, trById)
  const skipped = entry.log.status === 'skipped'
  return (
    <Sheet
      title={tl('Toma')}
      icon={<TypeIcon k="medication" size={30} />}
      onClose={onClose}
      foot={
        <button
          className="btn danger block"
          onClick={async () => {
            if (await confirmDialog(tl('¿Eliminar este registro de toma?'))) {
              await repo.deleteDoseLog(entry.log.id)
              onClose()
            }
          }}
        >
          <IconTrash />
          {tl('Eliminar registro')}
        </button>
      }
    >
      <div className="list">
        <div className="list-item">
          <span className="txt">
            <b>
              {name} {dose}
            </b>
            <small>
              {skipped ? tl('Omitida') : tl('Administrada')} · {formatDateTime(entry.log.at)}
            </small>
          </span>
          <span className={`badge ${skipped ? '' : 'ok'}`}>{skipped ? tl('Omitida') : tl('Dada')}</span>
        </div>
      </div>
      {entry.conflict && <p role="alert" className="error">{tl('Posible duplicado: revisar historial')}</p>}
      <p className="hint">{tl('Para corregir una toma, elimínala y vuelve a registrarla desde Medicación.')}</p>
    </Sheet>
  )
}
