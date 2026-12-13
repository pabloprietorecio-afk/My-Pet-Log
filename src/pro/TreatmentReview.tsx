import { adherence, doseText, scheduleText, isTreatmentActive, duplicateDoseKeys } from '../domain/schedule'
import { addDays, startOfLocalDay, formatDateTime } from '../domain/time'
import type { ClinicalSnapshot } from '../domain/clinicalSnapshot'
export function TreatmentReview({ snapshot: s }: { snapshot: ClinicalSnapshot }) {
  const now = new Date(),
    date = new Date(s.exportedAt)
  const end = date < now ? date : now
  const treatments = s.treatments.filter((t) => !t.deletedAt && t.petId === s.pet.id)
  if (!treatments.length) return null
  const logs = s.doseLogs.filter((l) => !l.deletedAt && l.petId === s.pet.id)
  const rows = adherence(treatments, logs, startOfLocalDay(addDays(end, -6)), end, end)
  return (
    <details className="pro-box">
      <summary>
        Seguimiento de tratamientos · {treatments.filter((t) => isTreatmentActive(t, end)).length} activos
      </summary>
      <small>
        Últimos 7 días hasta la actualización del {formatDateTime(end.toISOString())}. La falta de registro no
        implica una omisión.
      </small>
      {!!duplicateDoseKeys(logs).size && (
        <p role="alert">Hay posibles duplicados. Revisa las tomas antes de interpretar el resumen.</p>
      )}
      {rows.map((r) => (
        <div key={r.treatment.id} className="pro-row">
          <span>
            <b>{r.treatment.name}</b> · {doseText(r.treatment)} · {scheduleText(r.treatment)}
            <small>
              {isTreatmentActive(r.treatment, end) ? 'Activo' : 'Fuera del periodo activo'} ·{' '}
              {r.given + r.late} administradas de {r.planned} previstas ya evaluables · {r.skipped} omitidas ·{' '}
              {r.unrecorded} sin registro · {r.extra} adicionales
            </small>
          </span>
        </div>
      ))}
    </details>
  )
}
