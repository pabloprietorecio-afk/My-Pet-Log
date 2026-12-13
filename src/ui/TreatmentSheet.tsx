import { useState } from 'react'
import {useEvents,useEventTypes,usePet} from '../data/hooks'
import { repo } from '../data/instance'
import { SPECIES, DOSE_UNITS } from '../domain/eventTypes'
import type { ScheduleMode, Treatment } from '../domain/types'
import { isValidTime, toLocalDate } from '../domain/time'
import { Field, Seg, Sheet, confirmDialog, useToast } from './components'
import { IconTrash } from './icons'
import { DictateField } from './DictateField'
import { tl } from '../i18n'

const EVERY: { value: number; label: string }[] = [
  { value: 1, label: tl('Cada día') },
  { value: 2, label: tl('Día sí, día no') },
  { value: 3, label: tl('Cada 3 días') },
  { value: 7, label: tl('Cada semana') },
]

export function TreatmentSheet({ petId, treatment, onClose }: { petId: string; treatment?: Treatment; onClose: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(treatment?.name ?? '')
  const [dose, setDose] = useState(treatment ? String(treatment.dose).replace('.', ',') : '')
  const [unit, setUnit] = useState(treatment?.unit ?? 'mg')
  const [mode, setMode] = useState<ScheduleMode>(treatment?.mode ?? 'scheduled')
  const [every, setEvery] = useState(treatment?.everyDays ?? 1)
  const [times, setTimes] = useState<string[]>(treatment?.times ?? ['08:00', '20:00'])
  const [newTime, setNewTime] = useState('12:00')
  const [start, setStart] = useState(treatment?.startDate ?? toLocalDate(new Date()))
  const [end, setEnd] = useState(treatment?.endDate ?? '')
  const [grace, setGrace] = useState(treatment?.graceMinutes ?? 60)
  const [notes, setNotes] = useState(treatment?.notes ?? '')
  const [error, setError] = useState('')

  const pet = usePet(petId)
  const weightType = useEventTypes(petId)?.find(t => t.key === 'weight')
  const weight = useEvents(petId)?.slice().reverse().find(e => e.typeId === weightType?.id && e.value && e.value > 0 && Date.parse(e.at) <= Date.now())
  const kg = weight?.unit === 'g' ? Number(weight.value)/1000 : weight?.unit === 'kg' ? weight.value : undefined
  const range = treatment?.prescribedRange
  const [minimum,setMinimum]=useState(range ? String(range.min) : '')
  const [maximum,setMaximum]=useState(range ? String(range.max) : '')
  const clearRange=()=>{setMinimum('');setMaximum('')}
  const [unitChanged,setUnitChanged] = useState(false)
  const [check,setCheck]=useState('')
  const recheck=!treatment || unitChanged || name.trim()!==treatment.name.trim() || Number(dose.replace(',','.'))!==treatment.dose
  const save = async () => {
    const d = Number(dose.trim().replace(',', '.'))
    if (!name.trim()) return setError(tl('Escribe el nombre del medicamento.'))
    if (!/^(?:\d+[.,]?\d*|[.,]\d+)$/.test(dose.trim()) || !Number.isFinite(d) || d <= 0) return setError(tl('Escribe una dosis válida.'))
    if(recheck){
      const repeat=Number(check.trim().replace(',','.'))
      if(!/^(?:\d+[.,]?\d*|[.,]\d+)$/.test(check.trim()) || repeat<=0 || !Number.isFinite(repeat))
        return setError('Vuelve a leer la receta e introduce la cantidad por toma en la comprobación.')
      if(repeat!==d)return setError((repeat/d>=9.99 || d/repeat>=9.99)
        ? 'Las cantidades difieren al menos unas diez veces. Comprueba la coma decimal y la unidad en la receta.'
        : 'Las cantidades no coinciden. Comprueba la receta y corrige la cantidad por toma.')
    }
    if (mode === 'scheduled' && times.length === 0) return setError(tl('Añade al menos una hora.'))
    if (end && end < start) return setError(tl('La fecha de fin es anterior al inicio.'))
    const hasRange=!!(minimum.trim() || maximum.trim())
    const min=Number(minimum.replace(',','.')),max=Number(maximum.replace(',','.'))
    if(hasRange && (![minimum,maximum].every(v=>/^(?:\d+[.,]?\d*|[.,]\d+)$/.test(v.trim())) ||
       !Number.isFinite(max) || min<=0 || max<min || !pet))
      return setError('Revisa el mínimo y el máximo de la pauta veterinaria.')
    if(hasRange && range && (range.species!==pet?.species || range.speciesName!==pet.speciesName) &&
       !await confirmDialog('La especie ha cambiado. ¿Has revisado el intervalo con el veterinario?',{confirmLabel:'Sí, revisado',danger:false}))return
    const prescribedRange=hasRange && pet ? {min,max,species:pet.species,speciesName:pet.speciesName,unit} : undefined
    const outside=!!(kg && hasRange && (d/kg<min-Number.EPSILON*min || d/kg>max+Number.EPSILON*max))
    const previous = treatment && treatment.name.trim().toLowerCase() === name.trim().toLowerCase() ? treatment : undefined
    const ratio = previous && previous.unit === unit ? d / previous.dose : 1
    const warnings = [
      outside && 'Atención. La cantidad queda fuera del intervalo indicado. Consulta al veterinario antes de administrarla.',
      hasRange && 'Intervalo de la receta: '+min+' a '+max+' '+unit+'/kg por toma.',
      unitChanged && 'Cambio de unidad. No se convierte la cantidad automáticamente. Revisa la concentración.',
      (ratio >= 9.99 || ratio <= 0.1001) && 'La dosis difiere al menos unas diez veces de la anterior. Comprueba la coma decimal.',
      previous && 'Pauta anterior: '+previous.dose+' '+previous.unit,
      name.trim()+' · '+d+' '+unit+' por toma para '+(pet?.name??'tu mascota')+' ('+(pet?SPECIES[pet.species].pick:'')+')',
      kg && weight ? kg+' kg ('+weight.at.slice(0,10)+') · '+Number((d/kg).toPrecision(5))+' '+unit+'/kg' : 'Sin peso disponible para calcular la dosis por kg.',
      'Comprueba la cantidad, la coma decimal y la unidad con la receta. Mimuko no verifica el rango clínico. ¿Coinciden con la pauta veterinaria?'
    ]
    if ((!previous || previous.dose !== d || unitChanged || hasRange || range) && !await confirmDialog(warnings.filter(Boolean).join('\n'),{confirmLabel:'Confirmar dosis',danger:false})) return
    const data = {
      name: name.trim(),
      dose: d,
      prescribedRange,
      unit,
      mode,
      times: mode === 'scheduled' ? times : [],
      everyDays: mode === 'scheduled' ? every : 1,
      startDate: start,
      endDate: end || undefined,
      graceMinutes: grace,
      notes: notes.trim() || undefined,
    }
    try {
      if (treatment) {
        const r = await repo.updateTreatment(treatment.id, data)
        if (r.revised) toast.show(<span className="msg">{tl('La nueva pauta empieza ahora; el historial anterior se conserva.')}</span>, 6000)
      } else await repo.createTreatment({ petId, ...data })
      onClose()
    } catch {
      setError(tl('No se pudo guardar.'))
    }
  }

  const canFinish = treatment && (!treatment.endDate || treatment.endDate >= toLocalDate(new Date()))

  return (
    <Sheet
      title={treatment ? tl('Editar tratamiento') : tl('Nuevo tratamiento')}
      onClose={onClose}
      foot={
        <>
          {treatment && (
            <button
              className="btn danger"
              aria-label={tl('Eliminar tratamiento')}
              onClick={async () => {
                if (await confirmDialog(tl('¿Eliminar este tratamiento? Las tomas ya registradas seguirán en el historial.'))) {
                  await repo.deleteTreatment(treatment.id)
                  onClose()
                }
              }}
            >
              <IconTrash />
            </button>
          )}
          <button className="btn primary" onClick={save}>
            {tl('Guardar tratamiento')}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="tr-name" className="lbl">
          {tl('Medicamento')}
        </label>
        <DictateField id="tr-name" value={name} onChange={text => {setName(text);clearRange();setCheck('')}} placeholder={tl('p. ej. Prednisona')} autoFocus={!treatment} />
      </div>
      <div className="two">
        <div className="field">
          <label htmlFor="tr-dose" className="lbl">
            {tl('Dosis')}
          </label>
          <DictateField id="tr-dose" inputMode="decimal" value={dose} onChange={text => setDose(text)} placeholder="5" />
        </div>
        <div className="field">
          <label htmlFor="tr-unit" className="lbl">
            {tl('Unidad')}
          </label>
          <select id="tr-unit" className="input" value={unit} onChange={(e) => {clearRange();setCheck('');setUnitChanged(true);setUnit(e.target.value);setDose('');setError('Unidad modificada. Introduce de nuevo la dosis según la receta.')}}>
            {[...new Set([...DOSE_UNITS, unit])].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </div>
      </div>
      {recheck&&<label className="field">
        <span className="lbl">Vuelve a leer la receta y repite la cantidad por toma ({unit})</span>
        <input id="tr-check" className="input" autoComplete="off" inputMode="decimal" value={check} onChange={e=>setCheck(e.target.value)}/>
      </label>}
      <details open={!!range}>
        <summary>Intervalo de la receta por kg (opcional)</summary>
        <p>Solo si el veterinario lo ha indicado para esta mascota, medicamento y concentración. Para una cantidad fija por kg, repite el valor en ambos campos.</p>
        <div className="two">
          <label>Mínimo ({unit}/kg)<input className="input" inputMode="decimal" value={minimum} onChange={e=>setMinimum(e.target.value)}/></label>
          <label>Máximo ({unit}/kg)<input className="input" inputMode="decimal" value={maximum} onChange={e=>setMaximum(e.target.value)}/></label>
        </div>
      </details>
      <Seg
        label={tl('Tipo de pauta')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'scheduled', label: tl('Con horario') },
          { value: 'asNeeded', label: tl('Si hace falta') },
        ]}
      />
      {mode === 'scheduled' && (
        <>
          <Field label={tl('Horas de las tomas')}>
            <div className="chips">
              {[...times].sort().map((t) => (
                <button key={t} type="button" className="chip" aria-label={tl('Quitar las {0}', t)} onClick={() => setTimes(times.filter((x) => x !== t))}>
                  {t} ✕
                </button>
              ))}
              <span className="row" style={{ gap: 'var(--s1)' }}>
                <input className="input" type="time" value={newTime} aria-label={tl('Nueva hora')} onChange={(e) => setNewTime(e.target.value)} style={{ width: '8.75rem', minHeight: 'var(--tap)' }} />
                <button type="button" className="btn sm tonal" disabled={!isValidTime(newTime) || times.includes(newTime)} onClick={() => setTimes([...times, newTime])}>
                  {tl('Añadir')}
                </button>
              </span>
            </div>
          </Field>
          <div className="two">
            <div className="field">
              <label htmlFor="tr-every" className="lbl">
                {tl('Frecuencia')}
              </label>
              <select id="tr-every" className="input" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
                {EVERY.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="tr-grace" className="lbl">
                {tl('Cuenta «a tiempo»')}
              </label>
              <select id="tr-grace" className="input" value={grace} onChange={(e) => setGrace(Number(e.target.value))}>
                {[30, 60, 90, 120].map((g) => (
                  <option key={g} value={g}>
                    ± {g} {tl('min')}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </>
      )}
      <div className="two">
        <div className="field">
          <label htmlFor="tr-start" className="lbl">
            {tl('Empieza')}
          </label>
          <input id="tr-start" className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="tr-end" className="lbl">
            {tl('Termina (opcional)')}
          </label>
          <input id="tr-end" className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="tr-notes" className="lbl">
          {tl('Notas (opcional)')}
        </label>
        <DictateField id="tr-notes" value={notes} onChange={setNotes} placeholder={tl('p. ej. con comida')} />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {canFinish && (
        <button
          className="btn block"
          onClick={async () => {
            await repo.deleteTreatment(treatment!.id)
            onClose()
          }}
        >
          {tl('Finalizar tratamiento ahora')}
        </button>
      )}
    </Sheet>
  )
}
