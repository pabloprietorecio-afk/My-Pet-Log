/** Filas de la cronología (registros y tomas), compartidas por Hoy e Historial. */
import { DictateField } from "./DictateField"
import { useMemo, useState } from 'react'
import { repo } from '../data/instance'
import { useDoseLogs, useEventTypes, useEvents, useTreatments } from '../data/hooks'
import { describeEvent } from '../domain/eventTypes'
import { recordedDose, duplicateDoseKeys, slotKey } from '../domain/schedule'
import type { DoseLog, EventType, LogEvent, Treatment } from '../domain/types'
import { fromInputDateTime, toInputDateTime, formatTime } from '../domain/time'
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
  return <DoseEditor key={entry.log.id} log={entry.log} conflict={entry.conflict} treatment={trById.get(entry.log.treatmentId??'')} onClose={onClose}/>
}

function DoseEditor({log, conflict, treatment, onClose}:{log:DoseLog; conflict?:boolean; treatment?:Treatment; onClose:()=>void}){
  const [name,setName]=useState(recordedDose(log,treatment).name)
  const [dose,setDose]=useState(String(log.reportedDose?.dose??log.adHoc?.dose??''))
  const [unit,setUnit]=useState(log.reportedDose?.unit??log.adHoc?.unit??log.prescription?.unit??'')
  const [note,setNote]=useState(log.note??'')
  const [when,setWhen]=useState(toInputDateTime(log.at))
  const [status,setStatus]=useState(log.status)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function save(){
    const amount=dose.trim()?Number(dose.replace(',','.')):undefined
    if(!when||(!log.treatmentId&&!name.trim())||(amount!==undefined&&(!Number.isFinite(amount)||amount<=0))){
      setError(tl('Revisa los datos.'));return
    }
    setBusy(true)
    try{
      await repo.updateDoseLog(log.id,{
        at:when===toInputDateTime(log.at)?log.at:fromInputDateTime(when), status,note:note.trim()||undefined,
        adHoc:log.treatmentId?log.adHoc:{name:name.trim(),dose:amount,unit:unit.trim()},
        reportedDose:log.treatmentId&&status==='given'&&amount!==undefined?{dose:amount,unit:unit.trim()}:undefined,
      })
      onClose()
    }catch{setError(tl('No se pudo guardar.'));setBusy(false)}
  }
  return (
    <Sheet
      title={tl('Toma')}
      icon={<TypeIcon k="medication" size={30} />}
      onClose={onClose}
      foot={<>
        <button
          className="btn danger block"
          onClick={async () => {
            if (await confirmDialog(tl('¿Eliminar este registro de toma?'))) {
              await repo.deleteDoseLog(log.id)
              onClose()
            }
          }}
        >
          <IconTrash />
          {tl('Eliminar registro')}
        </button>
        <button className="btn primary" disabled={busy} onClick={save}>{tl('Guardar cambios')}</button></>
      }
    >
      {log.treatmentId?<b>{name}</b>:<label className="field">{tl('Medicamento')}<DictateField value={name} onChange={setName}/></label>}
      <label className="field">{tl('Fecha y hora')}<input className="input" type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/></label>
      <label className="field">{tl('Estado')}<select className="input" value={status} onChange={e=>setStatus(e.target.value as DoseLog['status'])}><option value="given">{tl('Administrada')}</option><option value="skipped">{tl('Omitida')}</option></select></label>
      <label className="field">{tl('Dosis (opcional)')}<DictateField inputMode="decimal" value={dose} onChange={setDose}/></label>
      <label className="field">{tl('Unidad')}<DictateField value={unit} onChange={setUnit}/></label>
      <label className="field">{tl('Notas')}<DictateField multiline value={note} onChange={setNote}/></label>
      {conflict&&<p role="alert">{tl('Posible duplicado: revisar historial')}</p>}
      {error&&<p role="alert">{error}</p>}
    </Sheet>
  )
}
