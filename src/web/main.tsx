import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  ClinicalAccess,
  parseGrantCode,
  type VetIdentity,
  type GrantRef,
  type ClinicalConsultation,
  type ConsultationInput,
} from '../clinic/access'
import { whatsapp } from '../clinic/whatsapp'
import { invitationCode } from '../clinic/invite'
import { parseDirectory } from '../clinic/directory'
import { clinicalHistory } from '../domain/clinicalHistory'
import { matchesText, searchTerms } from '../domain/clinicalSearch'
import { speciesLabel } from '../domain/eventTypes'
import {
  addDays,
  parseLocalDate,
  startOfWeek,
  toLocalDate,
  formatDateTime,
  fromInputDateTime,
  toInputDateTime,
} from '../domain/time'
import { PetIllustration } from '../ui/art/pets'
import {
  IconLink,
  IconPlus,
  IconToday,
  IconPaw,
  IconRefresh,
  IconClose,
  IconNext,
  IconBack,
  IconGear,
} from '../ui/icons'
import { Brand, Login } from './shared'
import { slots, type Patient } from './agenda'

const demo = import.meta.env.DEV && import.meta.env.VITE_CLINIC_EMULATOR === 'true'
const access = new ClinicalAccess(
  'vet',
  demo ? { apiKey: 'demo-key', projectId: 'demo-petlog', appId: 'demo' } : undefined,
  { session: true, emulator: demo ? { auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080' } : undefined },
)
const today = () => toLocalDate(new Date())
const pretty = (date: string) =>
  parseLocalDate(date).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })
type Editor = { id: string; note?: ClinicalConsultation; booking: boolean }
type Dialog = 'link' | 'settings' | Editor
function App() {
  const [user, setUser] = useState<VetIdentity | null>(),
    [waiting, setWaiting] = useState(true)
  useEffect(() => {
    void access
      .professionalSession()
      .then(setUser)
      .catch(() => access.logout())
      .finally(() => setWaiting(false))
  }, [])
  if (waiting) return <p>Abriendo Mimuko…</p>
  if (!user) return <Login login={async (email, password) => setUser(await access.login(email, password))} />
  return (
    <Desk
      user={user}
      logout={() => {
        setUser(null)
        void access.logout()
      }}
    />
  )
}
function Avatar({ patient }: { patient: Patient }) {
  const pet = patient.snapshot.pet
  return (
    <span className="avatar">
      {pet.photo?.startsWith('data:image/') ? (
        <img src={pet.photo} alt="" />
      ) : (
        <PetIllustration species={pet.species} />
      )}
    </span>
  )
}
function Desk({ user, logout }: { user: VetIdentity; logout: () => void }) {
  const key = 'desk:' + user.uid
  const [brand, setBrand] = useState(localStorage.getItem(key) || user.clinic)
  const [patients, setPatients] = useState<Patient[]>([]),
    [query, setQuery] = useState(''),
    [date, setDate] = useState(today)
  const [view, setView] = useState<'agenda' | 'patients'>('agenda'),
    [selected, setSelected] = useState('')
  const [dialog, setDialog] = useState<Dialog>(),
    [error, setError] = useState(''),
    [status, setStatus] = useState('')
  const [warning, setWarning] = useState('')
  const [busy, setBusy] = useState(false),
    [syncing, setSyncing] = useState(false)
  const inFlight = useRef(false)
  const cache = useRef(new Map<string, Patient>()),
    refs = useRef(new Map<string, GrantRef>()),
    generation = useRef(0)
  const linkKey = key + ':pair'
  const directory = useRef<GrantRef | undefined>(
    sessionStorage.getItem(linkKey) ? parseDirectory(sessionStorage.getItem(linkKey)!) : undefined,
  )
  function close() {
    setDialog(undefined)
    setError('')
  }
  function exit() {
    sessionStorage.removeItem(linkKey)
    generation.current++
    cache.current.clear()
    refs.current.clear()
    directory.current = undefined
    logout()
  }
  async function refresh() {
    const n = ++generation.current
    inFlight.current = true
    setSyncing(true)
    try {
      if (!navigator.onLine) throw Error()
      if (directory.current) {
        const entries = await access.directoryEntries(directory.current)
        if (n !== generation.current) return
        for (const ref of entries) refs.current.set(ref.id, ref)
      }
      const next = new Map<string, Patient>()
      const queue = [...refs.current.values()]
      const worker = async () => {
        while (queue.length && generation.current === n) {
          const ref = queue.shift()!
          try {
            const data = await access.read(ref, cache.current.get(ref.id))
            next.set(ref.id, { ...data, ref })
          } catch {
            /* No mostrar datos que no se han podido revalidar. */
          }
        }
      }
      await Promise.all(Array.from({ length: 4 }, worker))
      if (n !== generation.current) return
      cache.current = next
      setPatients(
        [...next.values()].sort((a, b) => a.snapshot.pet.name.localeCompare(b.snapshot.pet.name, 'es')),
      )
      const missing = refs.current.size - next.size
      setStatus(
        missing
          ? missing + ' fichas sin acceso. Comprueba los permisos y la conexión.'
          : next.size
            ? 'Actualizado a las ' + new Date().toLocaleTimeString('es')
            : 'Sin fichas vinculadas',
      )
    } catch {
      if (n === generation.current) {
        cache.current.clear()
        setPatients([])
        setStatus('No se pudo verificar el acceso. Vuelve a conectar.')
      }
    } finally {
      if (n === generation.current) {
        inFlight.current = false
        setSyncing(false)
      }
    }
  }
  useEffect(() => {
    let timer: number
    const reset = () => {
      clearTimeout(timer)
      timer = window.setTimeout(exit, 15 * 60 * 1000)
    }
    const reload = () => {
      if (!document.hidden) void refresh()
    }
    const hide = () => {
      if (!navigator.onLine) {
        generation.current++
        setSyncing(false)
        inFlight.current = false
        setStatus('Sin conexión')
        setPatients([])
        cache.current.clear()
        close()
      } else if (!document.hidden) reload()
    }
    reset()
    reload()
    const poll = setInterval(() => {
      if (!inFlight.current) reload()
    }, 30000)
    const expiry = setInterval(() => {
      for (const [id, p] of cache.current)
        if (p.expiresAt <= Date.now()) {
          cache.current.delete(id)
          setPatients([...cache.current.values()])
          close()
        }
    }, 1000)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('online', reload)
    window.addEventListener('offline', hide)
    window.addEventListener('pointerdown', reset)
    window.addEventListener('keydown', reset)
    return () => {
      clearInterval(poll)
      clearInterval(expiry)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('online', reload)
      window.removeEventListener('offline', hide)
      window.removeEventListener('pointerdown', reset)
      window.removeEventListener('keydown', reset)
    }
  }, [])
  const terms = searchTerms(query)
  const filtered = patients.filter(({ snapshot: { pet }, notes }) =>
    matchesText(
      terms,
      pet.name,
      pet.ownerName,
      pet.ownerPhone,
      pet.breed,
      ...pet.conditions,
      ...pet.allergies,
      ...notes.flatMap((n) => [n.reason, n.findings, n.plan, n.assessment]),
    ),
  )
  const patient = filtered.find((p) => p.ref.id === selected) ?? filtered[0]
  const all = slots(filtered),
    day = all.filter((s) => s.date === date)
  const week = startOfWeek(parseLocalDate(date))
  const editor = typeof dialog === 'object' ? dialog : undefined
  const initial = editor?.note
  const active = patients.find((p) => p.ref.id === editor?.id)
  const open = (p: Patient) => {
    setView('patients')
    setSelected(p.ref.id)
  }
  async function submit(form: HTMLFormElement, cancel = false) {
    if (busy) return
    const data = new FormData(form),
      value = (k: string) => String(data.get(k) ?? '').trim()
    setBusy(true)
    setError('')
    try {
      if (dialog === 'settings') {
        const name = value('clinic') || user.clinic
        localStorage.setItem(key, name)
        setBrand(name)
      } else if (dialog === 'link') {
        const code = value('code')
        if (code.startsWith('MP1.')) {
          const directoryRef = parseDirectory(code)
          await access.directoryEntries(directoryRef)
          directory.current = directoryRef
          sessionStorage.setItem(linkKey, code)
        } else {
          const ref = parseGrantCode(invitationCode(code) ?? code)
          await access.read(ref)
          if (directory.current) await access.addDirectoryEntry(directory.current, ref)
          refs.current.set(ref.id, ref)
        }
        await refresh()
      } else if (editor) {
        const ref = refs.current.get(value('patient'))
        if (!ref || !cache.current.has(ref.id)) throw Error()
        const followup = cancel ? '' : value('date')
        if (
          followup &&
          value('time') &&
          slots(patients).some(
            (slot) => slot.date === followup && slot.time === value('time') && slot.note.id !== initial?.id,
          ) &&
          !confirm('Ya tienes otra cita a esa hora. ¿Quieres reservar igualmente?')
        )
          return
        const fields: ConsultationInput = {
          booking: editor.booking,
          reason: cancel ? initial!.reason : value('reason'),
          visitAt: editor.booking ? initial?.at : fromInputDateTime(value('visit')),
          findings: cancel ? initial!.findings : value('findings'),
          assessment: cancel ? initial!.assessment : value('assessment'),
          plan: cancel ? initial!.plan : value('plan'),
          followup,
          followupTime: followup ? value('time') : '',
          reminderPhone: followup ? initial?.reminderPhone : undefined,
        }
        if (
          !editor.booking &&
          !cancel &&
          initial?.followup &&
          !followup &&
          !confirm('¿Cancelar esta cita en ambas agendas?')
        )
          return
        const { id, iv } = await access.saveConsultation(ref, fields, initial?.id, initial?.revision)
        if (initial?.reminderPhone) {
          try {
            await whatsapp('schedule', {
              grant: ref.id,
              id,
              iv,
              enabled: !!followup,
              consent: !!followup,
              phone: initial.reminderPhone,
              date: followup,
              time: fields.followupTime,
              revision: Date.now(),
              zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            })
          } catch {
            setWarning(
              'Cita guardada. No se pudo confirmar el cambio del aviso de WhatsApp. Revísalo en la app.',
            )
          }
        }
        if (followup) setDate(followup)
        setQuery('')
        setSelected(ref.id)
        close()
        await refresh()
      }
      close()
    } catch (e) {
      const msg = (e as Error).message
      setError(
        msg === 'conflict'
          ? 'Esta cita cambió en otro dispositivo. Cierra y vuelve a abrirla.'
          : dialog === 'link'
            ? 'Comprueba el código, la cuenta y la vigencia del permiso.'
            : 'No se pudo guardar. Comprueba el acceso y la conexión.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="panel">
      <header>
        <Brand label={brand} />
        <div className="line">
          <span>{user.name}</span>
          <button aria-label="Personalizar clínica" onClick={() => setDialog('settings')}>
            <IconGear />
          </button>
          <button onClick={exit}>Cerrar sesión</button>
        </div>
      </header>
      <section>
        <nav>
          <button aria-pressed={view === 'agenda'} onClick={() => setView('agenda')}>
            <IconToday />
            Agenda
          </button>
          <button aria-pressed={view === 'patients'} onClick={() => setView('patients')}>
            <IconPaw />
            Pacientes · {patients.length}
          </button>
          <button onClick={() => setDialog('link')}>
            <IconLink />
            Vincular
          </button>
          <button disabled={syncing} onClick={() => void refresh()}>
            <IconRefresh />
            {syncing ? 'Actualizando…' : 'Actualizar'}
          </button>
        </nav>
        <div className="line tools">
          <h1>{view === 'agenda' ? 'Agenda' : 'Pacientes'}</h1>
          <input
            type="search"
            placeholder="Paciente, dueño o consulta"
            aria-label="Buscar"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            className="primary"
            disabled={!patients.length}
            onClick={() => setDialog({ id: patient?.ref.id ?? patients[0].ref.id, booking: true })}
          >
            <IconPlus />
            Nueva cita
          </button>
        </div>
        <small role="status">{status}</small>
        {warning && <p role="alert">{warning}</p>}
        {!patients.length ? (
          <article className="empty">
            <PetIllustration species="dog" size={94} />
            <h2>Vincula tus pacientes</h2>
            <p>
              En la app, abre Acceso profesional y pulsa Vincular PC. También puedes usar la invitación de un
              dueño.
            </p>
            <button className="primary" onClick={() => setDialog('link')}>
              Introducir código
            </button>
          </article>
        ) : view === 'agenda' ? (
          <>
            <div className="line toolbar">
              <h2>{pretty(date)}</h2>
              <button onClick={() => setDate(today())}>Hoy</button>
              <button
                aria-label="Semana anterior"
                onClick={() => setDate(toLocalDate(addDays(parseLocalDate(date), -7)))}
              >
                <IconBack />
              </button>
              <input
                aria-label="Ir a fecha"
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
              />
              <button
                aria-label="Semana siguiente"
                onClick={() => setDate(toLocalDate(addDays(parseLocalDate(date), 7)))}
              >
                <IconNext />
              </button>
            </div>
            <div className="week">
              {Array.from({ length: 7 }, (_, i) => {
                const d = addDays(week, i),
                  k = toLocalDate(d),
                  count = all.filter((s) => s.date === k).length
                return (
                  <button key={k} aria-pressed={k === date} onClick={() => setDate(k)}>
                    {d.toLocaleDateString('es', { weekday: 'short' })}
                    <b>{d.getDate()}</b>
                    <small>{count || '–'}</small>
                  </button>
                )
              })}
            </div>
            <article>
              {!day.length && (
                <p className="empty">
                  {query ? 'Sin coincidencias para este día.' : 'No hay citas para este día.'}
                </p>
              )}
              {day.map(({ patient: p, note, time, kind }) => (
                <div className="row" key={p.ref.id + note.id + kind}>
                  <strong>{time || 'Sin hora'}</strong>
                  <button onClick={() => open(p)}>
                    <Avatar patient={p} />
                    {p.snapshot.pet.name}
                  </button>
                  <div>
                    <b>{note.reason}</b>
                    <small>
                      {kind === 'visit' ? 'Consulta' : note.booking ? 'Cita' : 'Revisión'} ·{' '}
                      {p.snapshot.pet.ownerName || speciesLabel(p.snapshot.pet.species)}
                    </small>
                  </div>
                  <button onClick={() => setDialog({ id: p.ref.id, note, booking: !!note.booking })}>
                    Editar
                    <IconNext />
                  </button>
                </div>
              ))}
            </article>
          </>
        ) : patient ? (
          <div className="columns">
            <article>
              {filtered.map((p) => (
                <button key={p.ref.id} aria-pressed={p === patient} onClick={() => open(p)}>
                  <Avatar patient={p} />
                  {p.snapshot.pet.name}
                  <small>{p.snapshot.pet.ownerName}</small>
                </button>
              ))}
            </article>
            <RecordView
              patient={patient}
              edit={(note) => setDialog({ id: patient.ref.id, note, booking: !!note?.booking })}
            />
          </div>
        ) : (
          <p>Sin resultados.</p>
        )}
      </section>
      {dialog && (
        <div className="shade">
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Edición"
            key={initial?.id}
            onSubmit={(e) => {
              e.preventDefault()
              void submit(e.currentTarget)
            }}
          >
            <div className="line">
              <h2>
                {dialog === 'link'
                  ? 'Vincular fichas'
                  : dialog === 'settings'
                    ? 'Personalizar clínica'
                    : editor?.booking
                      ? 'Cita'
                      : 'Consulta y seguimiento'}
              </h2>
              <button type="button" aria-label="Cerrar" disabled={busy} onClick={close}>
                <IconClose />
              </button>
            </div>
            {dialog === 'link' ? (
              <>
                <p>
                  Usa el código privado de Vincular PC o el enlace de una ficha compartida. Vuelve a vincular
                  al iniciar otra sesión.
                </p>
                <label>
                  Código o invitación
                  <textarea name="code" autoComplete="off" required />
                </label>
              </>
            ) : dialog === 'settings' ? (
              <>
                <Brand label={brand} />
                <label>
                  Nombre de la clínica
                  <input name="clinic" defaultValue={brand} maxLength={70} />
                </label>
                <p>
                  Se mostrará junto al logo en este navegador. La firma de los informes conserva el nombre
                  verificado.
                </p>
              </>
            ) : !active ? (
              <p>Ficha no disponible.</p>
            ) : (
              <>
                <label>
                  Paciente
                  <select name="patient" defaultValue={editor?.id}>
                    {(initial ? [active] : patients).map((p) => (
                      <option key={p.ref.id} value={p.ref.id}>
                        {p.snapshot.pet.name} ·{' '}
                        {p.snapshot.pet.ownerName ||
                          p.snapshot.pet.breed ||
                          speciesLabel(p.snapshot.pet.species)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Motivo
                  <input name="reason" required maxLength={5000} defaultValue={initial?.reason} />
                </label>
                {!editor?.booking && (
                  <label>
                    Fecha de consulta
                    <input
                      name="visit"
                      type="datetime-local"
                      required
                      defaultValue={toInputDateTime(initial?.at ?? new Date().toISOString())}
                    />
                  </label>
                )}
                {(!editor?.booking || initial) &&
                  (['findings', 'assessment', 'plan'] as const).map((field, i) => (
                    <label key={field}>
                      {['Exploración', 'Valoración', 'Plan'][i]}
                      <textarea name={field} maxLength={5000} defaultValue={initial?.[field]} />
                    </label>
                  ))}
                <div className="line">
                  <label>
                    {editor?.booking ? 'Fecha' : 'Próxima cita'}
                    <input
                      type="date"
                      name="date"
                      required={editor?.booking}
                      defaultValue={initial?.followup ?? (editor?.booking ? date : '')}
                    />
                  </label>
                  <label>
                    Hora
                    <input
                      type="time"
                      name="time"
                      required={editor?.booking}
                      defaultValue={initial?.followupTime}
                    />
                  </label>
                </div>
                <p>El dueño verá los cambios al sincronizar su agenda.</p>
                {initial?.followup && (
                  <button
                    className="danger"
                    disabled={busy}
                    type="button"
                    onClick={(e) => {
                      if (confirm('¿Cancelar esta cita en ambas agendas?'))
                        void submit(e.currentTarget.form!, true)
                    }}
                  >
                    Cancelar cita
                  </button>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy || (!!editor && !active)}>
              {busy ? 'Procesando…' : dialog === 'link' ? 'Vincular' : 'Guardar'}
            </button>
          </form>
        </div>
      )}
    </main>
  )
}
function RecordView({ patient, edit }: { patient: Patient; edit: (n?: ClinicalConsultation) => void }) {
  const { snapshot: s, notes } = patient,
    p = s.pet
  const history = clinicalHistory(
    p.id,
    s.types,
    s.events,
    s.treatments,
    s.doseLogs,
    s.healthItems,
    new Date(),
  )
  return (
    <article>
      <div className="line">
        <Avatar patient={patient} />
        <h2>{p.name}</h2>
        <button className="primary" onClick={() => edit()}>
          Nueva consulta
        </button>
      </div>
      <p>
        {[speciesLabel(p.species), p.breed, p.birthDate, p.ownerName, p.ownerPhone]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p>
        <b>Alergias </b>
        {p.allergies.join(', ') || 'Sin datos'}
        <br />
        <b>Patologías </b>
        {p.conditions.join(', ') || 'Sin datos'}
      </p>
      <h3>Consultas y citas</h3>
      {notes.map((n) => (
        <button className="note" key={n.id} onClick={() => edit(n)}>
          {n.reason}
          <small>
            {n.booking ? '' : formatDateTime(n.at)}{' '}
            {n.followup ? ' · ' + n.followup + ' ' + (n.followupTime ?? '') : n.booking ? 'Cancelada' : ''}
          </small>
          <IconNext />
        </button>
      ))}
      <h3>Historial compartido</h3>
      {history.map((h) => (
        <p key={h.id}>
          <small>{formatDateTime(h.at)}</small>
          <b>{h.title}</b> {h.detail}
        </p>
      ))}
      {!history.length && <p>Sin registros compartidos.</p>}
    </article>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
