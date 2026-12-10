import { DictateField } from './DictateField'
import { useState } from 'react'
import { repo } from '../data/instance'
import { useNow, useTreatments } from '../data/hooks'
import { DOSE_UNITS } from '../domain/eventTypes'
import { doseText, isTreatmentActive, scheduleText, nearestScheduledSlot } from '../domain/schedule'
import { Sheet } from './components'
import { IconPlus } from './icons'
import { TypeIcon } from './art/TypeIcon'
import { useDoseActions } from './doses'
import { tl } from '../i18n'

/** Botón "Medicación": un toque por tratamiento, o una toma suelta. */
export function MedSheet({ petId, onClose, onNewTreatment }: { petId: string; onClose: () => void; onNewTreatment: () => void }) {
  const treatments = useTreatments(petId)
  const now = useNow()
  const act = useDoseActions(petId)
  const [adHoc, setAdHoc] = useState(false)
  const [name, setName] = useState('')
  const [dose, setDose] = useState('')
  const [unit, setUnit] = useState<string>('mg')
  const active = (treatments ?? []).filter((t) => isTreatmentActive(t, now))

  return (
    <Sheet title={tl('Medicación')} icon={<TypeIcon k="medication" size={30} />} onClose={onClose}>
      {active.length === 0 && !adHoc && <p className="muted">{tl('Todavía no hay tratamientos. Créalo una vez y después registrarás cada toma con un toque.')}</p>}
      {active.length > 0 && <div className="list">
        {active.map((t) => (
          <div className="list-item" key={t.id}>
            <span className="txt">
              <b>
                {t.name} <span className="muted" style={{ fontWeight: 600 }}>{doseText(t)}</span>
              </b>
              <small>{scheduleText(t)}</small>
            </span>
            <button
              className="btn primary sm"
              onClick={async () => {
                if (await act.give(t, nearestScheduledSlot(t, new Date()))) onClose()
              }}
            >
              {tl('Dada ahora')}
            </button>
          </div>
        ))}
      </div>}
      {adHoc ? (
        <div className="stack">
          <div className="field">
            <label htmlFor="ad-name" className="lbl">
              {tl('Medicamento')}
            </label>
            <DictateField id="ad-name" value={name} onChange={text => setName(text)} autoFocus />
          </div>
          <div className="two">
            <div className="field">
              <label htmlFor="ad-dose" className="lbl">
                {tl('Dosis (opcional)')}
              </label>
              <DictateField id="ad-dose" inputMode="decimal" value={dose} onChange={text => setDose(text)} />
            </div>
            <div className="field">
              <label htmlFor="ad-unit" className="lbl">
                {tl('Unidad')}
              </label>
              <select id="ad-unit" className="input" value={unit} onChange={(e) => setUnit(e.target.value)}>
                {DOSE_UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>
          <button
            className="btn primary block"
            disabled={!name.trim()}
            onClick={async () => {
              const d = Number(dose.replace(',', '.'))
              await repo.logDose({ petId, status: 'given', adHoc: { name: name.trim(), dose: dose.trim() && Number.isFinite(d) ? d : undefined, unit } })
              onClose()
            }}
          >
            {tl('Registrar toma')}
          </button>
        </div>
      ) : (
        <div className="two">
          <button className="btn" onClick={() => setAdHoc(true)}>
            {tl('Toma suelta')}
          </button>
          <button className="btn" onClick={onNewTreatment}>
            <IconPlus />
            {tl('Tratamiento')}
          </button>
        </div>
      )}
    </Sheet>
  )
}
