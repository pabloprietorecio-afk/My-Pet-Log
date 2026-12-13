import { useState } from 'react'
import {useEvents,useEventTypes,usePet} from '../data/hooks'
import { repo } from '../data/instance'
import { SPECIES, DOSE_UNITS } from '../domain/eventTypes'
import type { ScheduleMode, Treatment } from '../domain/types'
import { formatNumber, isValidTime, toLocalDate } from '../domain/time'
import { evaluateDose } from '../domain/dose'
import { Field, Seg, Sheet, confirmDialog, useToast } from './components'
import { IconTrash } from './icons'
import { DictateField } from './DictateField'
import { lowerName, tl } from '../i18n'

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
  const [concentration,setConcentration] = useState('')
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
    const concText=concentration.trim()
    const conc=Number(concText.replace(',','.'))
    if((unit==='mg' || unit==='ml') && concText && (!/^(?:\d+[.,]?\d*|[.,]\d+)$/.test(concText) || !Number.isFinite(conc) || conc<=0))
      return setError(tl('Revisa la concentración: escribe un número mayor que cero o déjala vacía.'))
    const concentrationMgMl=(unit==='mg' || unit==='ml') && concText ? conc : undefined
    const outside=!!(kg && hasRange && (d/kg<min-Number.EPSILON*min || d/kg>max+Number.EPSILON*max))
    const previous = treatment && treatment.name.trim().toLowerCase() === name.trim().toLowerCase() ? treatment : undefined
    const evaluation = pet ? evaluateDose({
      name: name.trim(), dose: d, unit, species: pet.species, weightKg: kg,
      previous: previous ? {dose: previous.dose, unit: previous.unit} : undefined,
      concentrationMgMl,
      dosesPerDay: mode === 'scheduled' && times.length ? times.length / every : undefined,
      prescribedRange: hasRange ? {min, max, unit} : undefined,
    }) : undefined
    const speciesName = pet ? lowerName(SPECIES[pet.species].label) : ''
    const doseWarnings = (evaluation?.warnings ?? []).map(w => {
      if (w.kind === 'above-orientative-range' && w.range)
        return tl('⚠ Atención: {0} mg/kg por toma queda por encima del rango orientativo habitual de «{1}» en {2} ({3}–{4} mg/kg por toma). Comprueba la coma decimal y la receta. Si el veterinario lo ha indicado así, puedes guardar.', formatNumber(w.mgPerKg ?? 0), name.trim(), speciesName, formatNumber(w.range.min), formatNumber(w.range.max))
      if (w.kind === 'above-daily-range' && w.range)
        return tl('⚠ Atención: con esta frecuencia son {0} mg/kg al día, por encima del máximo diario orientativo de «{1}» en {2} ({3} mg/kg al día). Comprueba la receta. Si el veterinario lo ha indicado así, puedes guardar.', formatNumber(w.dailyMgPerKg ?? 0), name.trim(), speciesName, formatNumber(w.range.dailyMax))
      if (w.kind === 'below-daily-range' && w.range)
        return tl('⚠ Atención: con esta frecuencia son {0} mg/kg al día, por debajo del mínimo diario orientativo de «{1}» en {2} ({3} mg/kg al día). Comprueba la receta. Si el veterinario lo ha indicado así, puedes guardar.', formatNumber(w.dailyMgPerKg ?? 0), name.trim(), speciesName, formatNumber(w.range.dailyMin))
      if (w.kind === 'below-orientative-range' && w.range)
        return tl('⚠ Atención: {0} mg/kg por toma queda por debajo del rango orientativo habitual de «{1}» en {2} ({3}–{4} mg/kg por toma). Comprueba la coma decimal y la receta. Si el veterinario lo ha indicado así, puedes guardar.', formatNumber(w.mgPerKg ?? 0), name.trim(), speciesName, formatNumber(w.range.min), formatNumber(w.range.max))
      if (w.kind === 'tenfold-vs-previous' && previous)
        return tl('⚠ Atención: la dosis difiere al menos unas diez veces de la pauta anterior ({0} {1}). Comprueba la coma decimal y la unidad.', formatNumber(previous.dose), previous.unit)
      return tl('⚠ Atención: {0} {1} por toma es una cantidad extrema (aviso genérico: Mimuko no tiene rango clínico de este medicamento para esta especie). Comprueba la coma decimal y la receta. Si el veterinario lo ha indicado así, puedes guardar.', formatNumber(w.value ?? d), w.unit ?? unit)
    })
    const caution = evaluation?.range?.caution === 'enrofloxacin-cat'
      ? tl('En gatos, el enrofloxacino no debe superar 5 mg/kg al día por riesgo para la retina.')
      : evaluation?.range?.caution === 'enrofloxacin-young'
        ? tl('El enrofloxacino se usa con cautela en animales en crecimiento; sigue la pauta veterinaria.')
        : undefined
    const equivalent = concentrationMgMl && evaluation
      ? unit === 'ml' && evaluation.doseMg !== undefined
        ? tl('Equivale a {0} {1} por toma.', formatNumber(evaluation.doseMg), 'mg') + (evaluation.mgPerKg !== undefined ? ' ' + tl('{0} mg/kg por toma.', formatNumber(evaluation.mgPerKg)) : '')
        : unit === 'mg' && evaluation.doseMl !== undefined
          ? tl('Equivale a {0} {1} por toma.', formatNumber(evaluation.doseMl), 'ml')
          : undefined
      : undefined
    const warnings = [
      ...doseWarnings,
      outside && 'Atención. La cantidad queda fuera del intervalo indicado. Consulta al veterinario antes de administrarla.',
      hasRange && 'Intervalo de la receta: '+min+' a '+max+' '+unit+'/kg por toma.',
      !hasRange && evaluation?.range && evaluation.mgPerKg !== undefined && tl('Rango orientativo habitual de «{0}» en {1}: {2}–{3} mg/kg por toma. Es solo orientativo; manda la pauta veterinaria.', name.trim(), speciesName, formatNumber(evaluation.range.min), formatNumber(evaluation.range.max)),
      caution,
      unitChanged && 'Cambio de unidad. No se convierte la cantidad automáticamente. Revisa la concentración.',
      previous && 'Pauta anterior: '+previous.dose+' '+previous.unit,
      name.trim()+' · '+d+' '+unit+' por toma para '+(pet?.name??'tu mascota')+' ('+(pet?SPECIES[pet.species].pick:'')+')',
      equivalent,
      kg && weight ? kg+' kg ('+weight.at.slice(0,10)+') · '+Number((d/kg).toPrecision(5))+' '+unit+'/kg' : 'Sin peso disponible para calcular la dosis por kg.',
      tl('Comprueba la cantidad, la coma decimal y la unidad con la receta. Los rangos de Mimuko son solo orientativos. ¿Coinciden con la pauta veterinaria?')
    ]
    if ((!previous || previous.dose !== d || unitChanged || hasRange || range || doseWarnings.length > 0) && !await confirmDialog(warnings.filter(Boolean).join('\n'),{confirmLabel:'Confirmar dosis',danger:false})) return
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

  const liveDose = Number(dose.trim().replace(',', '.'))
  const liveConc = Number(concentration.trim().replace(',', '.'))
  const liveEquivalent = (unit === 'mg' || unit === 'ml') && liveDose > 0 && liveConc > 0 && Number.isFinite(liveDose) && Number.isFinite(liveConc)
    ? unit === 'ml'
      ? { value: liveDose * liveConc, unit: 'mg', mgPerKg: kg ? (liveDose * liveConc) / kg : undefined }
      : { value: liveDose / liveConc, unit: 'ml', mgPerKg: undefined }
    : undefined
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
        <DictateField id="tr-name" value={name} onChange={text => {setName(text);clearRange();setCheck('');setConcentration('')}} placeholder={tl('p. ej. Prednisona')} autoFocus={!treatment} />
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
      {(unit === 'mg' || unit === 'ml') && (
        <div className="field">
          <label htmlFor="tr-concentration" className="lbl">
            {tl('Concentración (mg/ml, opcional)')}
          </label>
          <input id="tr-concentration" className="input" autoComplete="off" inputMode="decimal" value={concentration} onChange={(e) => setConcentration(e.target.value)} placeholder="50" />
          <p className="hint">{tl('Solo si viene en el envase. Sirve para convertir entre mg y ml y comprobar la dosis por kg.')}</p>
          {liveEquivalent && (
            <p className="hint" role="status">
              {tl('Equivale a {0} {1} por toma.', formatNumber(liveEquivalent.value), liveEquivalent.unit)}
              {liveEquivalent.mgPerKg !== undefined && <> {tl('{0} mg/kg por toma.', formatNumber(liveEquivalent.mgPerKg))}</>}
            </p>
          )}
        </div>
      )}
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
