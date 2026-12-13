import { useEffect, useState } from 'react'
import { openExternal, shareFile } from '../platform/files'
import type { Archive } from '../web/archive'
import type { Patient } from '../web/agenda'
import {
  age,
  choices,
  fields,
  fresh,
  issues,
  labels,
  next,
  normal,
  states,
  type Field,
  type RecordRx,
  type Status,
} from './model'
import { lookup } from './cimavet'
import './presvet.css'

const actions = {
  draft: 'Volver a borrador',
  ready: 'Preparar para envío',
  submitted: 'Anotar envío manual',
  accepted: 'Anotar aceptación',
  rejected: 'Anotar rechazo',
  void: 'Descartar',
}
const numeric = ['license', 'species', 'province', 'cn', 'other']
const decimal = ['units', 'percent', 'days']
const sections = [
  'Profesional prescriptor',
  'Prescripción de animales de compañía',
  'Medicamento y presentación',
  'Cantidades prescritas',
]
const ranges = [0, 6, 12, 18, fields.length]
export function Presvet({
  archive,
  patients,
  start,
}: {
  archive: Archive
  patients: Patient[]
  start: string
}) {
  const [rows, setRows] = useState<RecordRx[]>([]),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const [selected, select] = useState(start),
    [entry, setEntry] = useState<RecordRx>(),
    [checked, check] = useState(false),
    [profile, setProfile] = useState(false)
  const [filter, setFilter] = useState(''),
    [picked, pick] = useState<string[]>([]),
    [ref, setRef] = useState('')
  const [invalid, mark] = useState<ReturnType<typeof issues>>({})
  const [loaded, setLoaded] = useState(false)
  async function load() {
    setBusy(true)
    setError('')
    pick([])
    try {
      setRows(await archive.prescriptions())
      setLoaded(true)
    } catch {
      setLoaded(false)
      setError('No se pudo verificar el archivo. Comprueba la conexión.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [archive])
  const name = (id: string) =>
    patients.find((p) => p.ref.id === id)?.snapshot.pet.name || 'Ficha no disponible'
  const visible = rows.filter((r) => (!filter || r.state === filter) && (!selected || r.patient === selected))
  const batch = rows.filter((r) => picked.includes(r.id))
  function edit(r?: RecordRx) {
    setEntry(r)
    setRef('')
    check(false)
    mark({})
    setError('')
    setNotice('')
    pick([])
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    if (entry?.state !== 'draft') return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [entry?.state])
  function startNew() {
    const pet = patients.find((p) => p.ref.id === selected)
    if (!pet) return
    const last = rows
      .filter((r) => r.state !== 'draft' && r.state !== 'void')
      .sort((a, b) => (b.events.at(-1)?.at || '').localeCompare(a.events.at(-1)?.at || ''))[0]
    edit({
      id: crypto.randomUUID(),
      patient: selected,
      state: 'draft',
      events: [],
      data: fresh(pet.snapshot.pet.species, profile ? last?.data : undefined),
    })
  }
  async function save(s: Status) {
    if (!entry || busy) return
    if (s === 'ready') {
      const errors = issues(normal(entry.data))
      mark(errors)
      if (Object.keys(errors).length) {
        setError('Revisa los campos indicados.')
        return
      }
      if (!checked) {
        setError('Confirma los datos antes de preparar el envío.')
        return
      }
    }
    if (s === 'void' && !confirm('¿Descartar este registro? Se conservará en el historial.')) return
    if (
      s === 'submitted' &&
      !confirm('Confirma que ya has enviado esta comunicación por el canal oficial. Mimuko no la enviará.')
    )
      return
    if (
      s === 'accepted' &&
      !confirm(
        '¿Has comprobado en el portal el resultado positivo de esta prescripción concreta? Un número de trabajo no acredita la aceptación.',
      )
    )
      return
    setBusy(true)
    setError('')
    try {
      const saved = await archive.savePrescription(entry, s, ref)
      setRows((list) => [saved, ...list.filter((r) => r.id !== saved.id)])
      edit()
      setFilter('')
      setNotice('Registro guardado · ' + states[s])
    } catch (e) {
      const code = (e as Error).message
      setError(
        code === 'duplicate'
          ? 'Ya existe una comunicación con estos datos. Revisa el historial.'
          : code === 'conflict'
            ? 'Otro dispositivo modificó el registro. Cierra y actualiza antes de continuar.'
            : 'No se pudo guardar. Comprueba los campos, la referencia y la conexión.',
      )
    } finally {
      setBusy(false)
    }
  }
  async function exportFile(file: File) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 5000000)
        throw Error('Selecciona un archivo .xlsx de hasta 5 MB.')
      const latest = await archive.prescriptions()
      if (batch.some((r) => !latest.some((x) => x.id === r.id && x.revision === r.revision)))
        throw Error('conflict')
      const { fillTemplate } = await import('./template')
      const blob = fillTemplate(new Uint8Array(await file.arrayBuffer()), batch)
      if (
        !confirm(
          'Se incluirán datos identificativos del prescriptor. Verifica el archivo antes de subirlo al canal oficial. ¿Exportar ' +
            batch.length +
            ' registros?',
        )
      )
        return
      const result = await shareFile(
        blob,
        'Mimuko-PRESVET-' +
          (batch[0].data.kind === 'N' ? 'ordinarias' : 'excepcionales') +
          '-' +
          Date.now() +
          '.xlsx',
        'PRESVET · Altas de animales de compañía',
      )
      if (result !== 'cancelled')
        setNotice('Excel generado. Revisa el contenido y súbelo en el portal. El estado permanece pendiente.')
    } catch (e) {
      const msg = (e as Error).message
      setError(
        msg === 'conflict'
          ? 'El lote cambió. Actualiza el listado.'
          : 'No se pudo exportar. Usa la plantilla XLSX vacía de alta para animales de compañía. ' +
              msg.slice(0, 160),
      )
    } finally {
      setBusy(false)
    }
  }
  const draft = entry?.state === 'draft'
  function field(k: Field) {
    if (!entry) return null
    const value = entry.data[k],
      attrs = {
        value,
        name: k,
        disabled: busy || !draft,
        'aria-invalid': !!invalid[k],
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
          setEntry({ ...entry, data: { ...entry.data, [k]: e.target.value } })
          check(false)
          mark({ ...invalid, [k]: undefined })
          setNotice('')
        },
      }
    return (
      <label key={k}>
        {labels[k]}
        {k in choices ? (
          <select {...attrs}>
            <option value="">Selecciona…</option>
            {Object.entries(choices[k as keyof typeof choices]).map(([code, text]) => (
              <option key={code} value={code}>
                {text}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...attrs}
            autoComplete="off"
            type={k === 'date' ? 'date' : 'text'}
            inputMode={numeric.includes(k) ? 'numeric' : decimal.includes(k) ? 'decimal' : 'text'}
            maxLength={240}
          />
        )}
        {invalid[k] && <small className="rx-error">{invalid[k]}</small>}
      </label>
    )
  }
  async function find() {
    if (!entry) return
    setBusy(true)
    setError('')
    try {
      const found = await lookup(entry.data.cn)
      if (
        confirm(
          '¿Incorporar los datos de ' +
            found.drug +
            ' de CIMAVet? Revisa la presentación y los principios activos.',
        )
      ) {
        setEntry({
          ...entry,
          data: { ...entry.data, drug: '', pack: '', form: '', ingredient: '', ...found },
        })
        check(false)
        mark({})
      }
    } catch {
      setError(
        'No se pudo verificar el código en CIMAVet. Consulta el catálogo y completa los campos manualmente.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="rx">
      <h1>PRESVET</h1>
      <p>Comunicación de antibióticos para animales de compañía · Otras formas farmacéuticas</p>
      <div className="pro-actions">
        <button onClick={() => void openExternal('https://servicio.mapa.gob.es/presvet/')}>
          Abrir PRESVET
        </button>
        <button onClick={() => void openExternal('https://cimavet.aemps.es/cimavet/publico/home.html')}>
          Catálogo CIMAVet
        </button>
      </div>
      <small>
        Este módulo prepara altas. No emite recetas ni envía datos al Ministerio. Comprueba el canal de tu
        comunidad autónoma.
      </small>
      {notice && <p role="status">{notice}</p>}
      {entry ? (
        <article>
          <div className="pro-actions">
            <button
              disabled={busy}
              onClick={() => {
                if (!draft || confirm('¿Cerrar sin guardar los cambios?')) edit()
              }}
            >
              Volver al listado
            </button>
            <b>
              {name(entry.patient)} · {states[entry.state]}
            </b>
          </div>
          {sections.map((title, i) => (
            <section key={title}>
              <h3>{title}</h3>
              {i === 0 && (
                <small>
                  Indica la provincia de residencia del veterinario. Las dos primeras cifras del colegiado
                  corresponden a su provincia de colegiación.
                </small>
              )}
              {i === 1 && (
                <small>
                  Verifica la especie en la plantilla oficial. El número de receta es opcional en botiquín.
                </small>
              )}
              {i === 2 && (
                <small>
                  Utiliza un único código. Consulta CIMAVet por código nacional o indica el código alternativo
                  ya asignado en PRESVET.
                </small>
              )}
              {i === 3 && (
                <small>
                  Introduce el porcentaje sin el símbolo % y los días de administración, no la duración del
                  efecto.
                </small>
              )}
              <div className="rx-grid">{fields.slice(ranges[i], ranges[i + 1]).map(field)}</div>
              {i === 2 && draft && (
                <button disabled={busy || !/^\d{6}$/.test(entry.data.cn)} onClick={() => void find()}>
                  Consultar código en CIMAVet
                </button>
              )}
            </section>
          ))}
          {draft && (
            <label className="rx-check">
              <input type="checkbox" checked={checked} onChange={(e) => check(e.target.checked)} /> He
              cotejado los datos con la prescripción y la plantilla vigente.
            </label>
          )}
          {['ready', 'submitted'].includes(entry.state) && (
            <label>
              Referencia oficial del envío, código de aceptación o motivo de rechazo
              <input maxLength={160} value={ref} onChange={(e) => setRef(e.target.value)} />
            </label>
          )}
          <div className="pro-actions">
            {next[entry.state].map((s) => (
              <button
                key={s}
                disabled={busy || (['submitted', 'accepted', 'rejected'].includes(s) && !ref.trim())}
                onClick={() => void save(s)}
              >
                {s === 'draft' && draft ? 'Guardar borrador' : actions[s]}
              </button>
            ))}
          </div>
          {!!entry.events.length && (
            <details>
              <summary>Historial de cambios manuales</summary>
              {entry.events.map((ev, i) => (
                <p key={i}>
                  {new Date(ev.at).toLocaleString('es')} · {states[ev.state]} · {ev.reference}
                </p>
              ))}
            </details>
          )}
        </article>
      ) : (
        <>
          <div className="pro-box">
            <div className="rx-grid">
              <label>
                Paciente
                <select
                  aria-label="Paciente"
                  value={selected}
                  onChange={(e) => {
                    select(e.target.value)
                    pick([])
                  }}
                >
                  <option value="">Todos los pacientes</option>
                  {patients.map((p) => (
                    <option key={p.ref.id} value={p.ref.id}>
                      {p.snapshot.pet.name} · {p.snapshot.pet.ownerName} ·{' '}
                      {p.privateCase ? 'Privada' : 'Compartida'}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Estado
                <select
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value)
                    pick([])
                  }}
                >
                  <option value="">Todos los estados</option>
                  {Object.entries(states).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {rows.some((r) => r.state !== 'draft' && r.state !== 'void') && (
              <label>
                <input type="checkbox" checked={profile} onChange={(e) => setProfile(e.target.checked)} />{' '}
                Reutilizar los datos del último prescriptor
              </label>
            )}
            <div className="pro-actions">
              <button disabled={!loaded || busy || !selected} onClick={startNew}>
                Nueva comunicación
              </button>
              <button disabled={busy} onClick={() => void load()}>
                Actualizar listado
              </button>
            </div>
            {!selected && <small>Elige un paciente para preparar una comunicación.</small>}
          </div>
          {loaded && (
            <article>
              <h2>
                {rows.filter((r) => r.state === 'ready' && (!selected || r.patient === selected)).length}{' '}
                pendientes de envío
              </h2>
              <small>
                Selecciona altas de un mismo prescriptor y tipo. Descarga en PRESVET la plantilla de alta de
                animales de compañía y ábrela aquí para rellenarla. Elige ordinaria o excepcional al subir el
                archivo.
              </small>
              {batch.length > 0 && (
                <label className="pro-box">
                  Rellenar plantilla oficial · {batch.length} ·{' '}
                  {choices.kind[batch[0].data.kind as 'N' | 'S']}
                  <input
                    type="file"
                    accept=".xlsx"
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void exportFile(f)
                    }}
                  />
                </label>
              )}
              {!visible.length && <p>Sin registros para esta selección.</p>}
              {visible.map((r) => (
                <div key={r.id} className="rx-item">
                  {r.state === 'ready' && (
                    <input
                      type="checkbox"
                      aria-label={'Exportar ' + r.data.number}
                      disabled={
                        busy || batch.some((x) => x.data.kind !== r.data.kind || x.data.nif !== r.data.nif)
                      }
                      checked={picked.includes(r.id)}
                      onChange={(e) =>
                        pick(e.target.checked ? [...picked, r.id] : picked.filter((id) => id !== r.id))
                      }
                    />
                  )}
                  <button disabled={busy} onClick={() => edit(r)}>
                    <span>
                      <b>
                        {name(r.patient)} · {r.data.drug || 'Sin medicamento'}
                      </b>
                      <small>
                        {r.data.date} · {r.data.number || 'Sin número'} ·{' '}
                        {r.data.kind === 'S' ? 'Excepcional' : r.data.kind === 'N' ? 'Ordinaria' : 'Sin tipo'}
                      </small>
                    </span>
                    <span>
                      {states[r.state]}
                      {r.state === 'ready' && (
                        <small className={age(r.data) >= 12 ? 'rx-error' : ''}>Hace {age(r.data)} días</small>
                      )}
                    </span>
                  </button>
                </div>
              ))}
            </article>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="rx-error">
          {error}
        </p>
      )}
      {busy && <p role="status">Procesando…</p>}
    </div>
  )
}
