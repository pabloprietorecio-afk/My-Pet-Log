import { useState } from 'react'
import { repo } from '../data/instance'
import {
  doseState,
  doseStateLabel,
  doseText,
  duplicateDoseKeys,
  recordedDose,
  indexLogs,
  reconciledId,
  slotKey,
  slotsInRange,
  type DoseState,
  type Slot,
} from '../domain/schedule'
import type { DoseLog, Treatment } from '../domain/types'
import { endOfLocalDay, formatDateTime, formatTime, startOfLocalDay } from '../domain/time'
import { Sheet, confirmDialog, useToast } from './components'
import { IconCheck } from './icons'
import { tl } from '../i18n'

export interface SlotItem {
  treatment: Treatment
  slot: Slot
  log?: DoseLog
  conflict?: boolean
  state: DoseState
}

/** Huecos de hoy de los tratamientos programados, con su registro y estado. */
export function todaySlots(treatments: Treatment[], logs: DoseLog[], now: Date): SlotItem[] {
  const index = indexLogs(logs)
  const conflicts = duplicateDoseKeys(logs)
  const from = startOfLocalDay(now)
  const to = endOfLocalDay(now)
  const out: SlotItem[] = []
  for (const t of treatments) {
    for (const slot of slotsInRange(t, from, to)) {
      const log = index.get(slotKey(t.id, slot.scheduledAt))
      out.push({ treatment: t, slot, log, conflict: conflicts.has(slotKey(t.id, slot.scheduledAt)), state: doseState(slot, log, t.graceMinutes, now) })
    }
  }
  return out.sort((a, b) => a.slot.at.getTime() - b.slot.at.getTime())
}

const badgeClass: Record<DoseState, string> = {
  given: 'ok',
  late: 'warn',
  skipped: '',
  upcoming: '',
  due: 'due',
  overdue: 'bad',
}

export function useDoseActions(petId: string) {
  const toast = useToast()
  const undo = (id: string) => async () => {
    await repo.deleteDoseLog(id)
    toast.hide()
  }
  return {
    async give(t: Treatment, slot: Slot | null) {
      const { log, created } = await repo.logDoseResult({
        petId,
        treatmentId: t.id,
        scheduledAt: slot?.scheduledAt,
        status: 'given',
      })
      if (!created) { toast.show(tl('Esta toma ya tiene un registro. Revisa el historial.')); return false }
      toast.show(
        <>
          <div className="toast-head">
            <span className="tick" aria-hidden="true">
              <IconCheck />
            </span>
            <span className="msg">
              💊 {recordedDose(log,t).name} {recordedDose(log,t).dose} {tl('dada')}{t.mode === 'scheduled' && !slot ? ` · ${tl('Toma fuera de horario')}` : ''}
            </span>
            <span className="when">{formatTime(log.at)}</span>
          </div>
          <div className="toast-actions" style={{ justifyContent: 'flex-end' }}>
            <button className="tbtn" onClick={undo(log.id)}>
              {tl('Deshacer')}
            </button>
          </div>
        </>,
        6000,
      )
      return true
    },
    async skip(t: Treatment, slot: Slot) {
      const { created } = await repo.logDoseResult({ petId, treatmentId: t.id, scheduledAt: slot.scheduledAt, at: slot.scheduledAt, status: 'skipped' })
      if (!created) toast.show(tl('Esta toma ya tiene un registro. Revisa el historial.'))
    },
    async remove(log: DoseLog) {
      await repo.deleteDoseLog(log.id)
    },
  }
}

export function DoseList({ petId, items, now }: { petId: string; items: SlotItem[]; now: Date }) {
  const act = useDoseActions(petId)
  const [review,setReview]=useState<SlotItem|null>(null)
  const [records,setRecords]=useState<DoseLog[]>([])
  return (
    <div className="list">
      {items.map((it) => {
        const done = it.state === 'given' || it.state === 'late' || it.state === 'skipped'
        const label = doseStateLabel(it.state, it.slot.scheduledAt, now)
        return (
          <div className="list-item" key={it.slot.scheduledAt + it.treatment.id}>
          <div className={`dose${done ? ' done' : ''}`}>
            <span className="time">{formatTime(it.slot.at)}</span>
            <div>
              <div className="name">
                {it.log ? recordedDose(it.log, it.treatment).name : it.treatment.name} <span className="muted">{it.log ? recordedDose(it.log, it.treatment).dose : doseText(it.treatment)}</span>
              </div>
              <span className={`badge ${badgeClass[it.state]}`}>
                {it.conflict ? tl('Posible duplicado: revisar historial') : label}
                {it.log && it.state !== 'skipped' ? ` · ${formatTime(it.log.at)}` : ''}
              </span>
            </div>
            <div className="actions">
              {it.conflict ? <button className="btn sm" onClick={async()=>{setRecords(await repo.listDoseLogs(petId));setReview(it)}}>{tl('Revisar duplicado')}</button> : done ? (
                <button disabled={!!it.log?.reconciliation} className="link-btn" onClick={() => act.remove(it.log!)} aria-label={tl('Deshacer {0} de las {1}', it.treatment.name, formatTime(it.slot.at))}>
                  {tl('Deshacer')}
                </button>
              ) : (
                <>
                  {(it.state === 'due' || it.state === 'overdue') && (
                    <button className="btn sm" onClick={() => act.skip(it.treatment, it.slot)} aria-label={tl('Omitir {0} de las {1}', it.treatment.name, formatTime(it.slot.at))}>
                      {tl('Omitir')}
                    </button>
                  )}
                  <button className="btn primary sm" onClick={() => act.give(it.treatment, it.slot)} aria-label={tl('Dar {0} de las {1} ahora', it.treatment.name, formatTime(it.slot.at))}>
                    {tl('Dada')}
                  </button>
                </>
              )}
            </div>
          </div>
          </div>
        )
      })}
      {review&&<DoseConflictReview petId={petId} item={review} logs={records} onClose={()=>setReview(null)}/>}
    </div>
  )
}

/** La conciliación es explícita y no elimina los registros de los cuidadores. */
export function DoseConflictReview({petId,item,logs,onClose}:{petId:string;item:SlotItem;logs:DoseLog[];onClose:()=>void}){
  const [error,setError]=useState(false)
  const [busy,setBusy]=useState(false)
  const rows=logs.filter(l=>!l.deletedAt&&l.treatmentId===item.treatment.id&&l.scheduledAt===item.slot.scheduledAt)
  const selected=reconciledId(rows)
  return <Sheet title={tl('Revisar duplicado')} onClose={onClose}>
    <p>{item.treatment.name} · {formatDateTime(item.slot.scheduledAt)}</p>
    <p className="muted">{tl('Concilia solo si sabes que son registros de una misma toma. Si hubo dos administraciones reales o tienes dudas, conserva el aviso y consulta al veterinario.')}</p>
    {rows.map(l=><div key={l.id} className="list-item"><span className="txt"><b>{l.status==='given'?tl('Administrada'):tl('Omitida')} · {formatDateTime(l.at)}</b><small>{recordedDose(l,item.treatment).dose}{l.recordedBy?' · '+l.recordedBy.slice(0,8):''}</small></span><button className="btn sm" disabled={busy||!!selected} onClick={async()=>{
      if(!await confirmDialog(tl('¿Confirmas que estos registros representan una sola toma? Se conservarán todos en el historial.')))return
      setBusy(true);setError(false)
      try{await repo.reconcileDoseConflict(petId,item.treatment.id,item.slot.scheduledAt,l.id,rows.map(r=>r.id));onClose()}
      catch{setError(true);setBusy(false)}
    }}>{tl('Conservar como referencia')}</button></div>)}
    {error&&<p className="error" role="alert">{tl('El registro cambió. Cierra y vuelve a revisar.')}</p>}
  </Sheet>
}
