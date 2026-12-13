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
import { PortraitImage } from '../ui/art/Portrait'
import { PortraitChoice, PortraitPicker } from '../ui/PortraitPicker'
import { BreedField } from '../ui/BreedField'
import { SPECIES_ORDER, speciesLabel } from '../domain/eventTypes'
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
import { Archive } from './archive'
import { AccessForm } from './AccessForm'
import type { Species } from '../domain/types'
import { Brand } from './shared'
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
type Dialog = 'portrait' | 'new' | 'link' | 'settings' | Editor
function App() {
  const [session, setSession] = useState<{ user: VetIdentity; archive: Archive } | null>()
  useEffect(() => {
    void (async () => {
      try {
        const user = await access.professionalSession()
        const archive = user && (await Archive.resume(user))
        if (user && archive) {
          setSession({ user, archive })
          return
        }
      } catch {
        /* La cuenta se volverá a validar al entrar. */
      }
      await access.logout().catch(() => {})
      setSession(null)
    })()
  }, [])
  if (session === undefined) return <p>Abriendo Mimuko…</p>
  if (!session) return <AccessForm access={access} enter={(user, archive) => setSession({ user, archive })} />
  return (
    <Desk
      {...session}
      logout={() => {
        Archive.clear(session.user.uid)
        setSession(null)
        void access.logout()
      }}
    />
  )
}
function PatientSpecies() {
  const [species, setSpecies] = useState<Species>('dog')
  const [avatarStyle, setAvatarStyle] = useState<string>()
  const [animal, setAnimal] = useState('')
  const [breed, setBreed] = useState('')
  return (
    <>
      <label>
        Especie
        <select
          name="species"
          value={species}
          onChange={(e) => {
            setSpecies(e.target.value as Species)
            setBreed('')
            setAvatarStyle(undefined)
          }}
        >
          {SPECIES_ORDER.map((s) => (
            <option key={s} value={s}>
              {speciesLabel(s)}
            </option>
          ))}
        </select>
      </label>
      {species === 'other' && (
        <label>
          Tipo de animal
          <input
            name="speciesName"
            value={animal}
            required
            pattern=".*\S.*"
            maxLength={80}
            placeholder="Ej. Caballo"
            onChange={(e) => setAnimal(e.target.value)}
          />
        </label>
      )}
      <label>
        Raza
        <BreedField species={species} animal={animal} value={breed} onChange={setBreed} />
      </label>
      <PortraitChoice pet={{ species, breed, speciesName: animal, avatarStyle }} choose={setAvatarStyle} />
    </>
  )
}
function Avatar({ patient }: { patient: Patient }) {
  const pet = patient.snapshot.pet
  return (
    <span className="avatar">
      <PortraitImage pet={pet} />
    </span>
  )
}
function Desk({ user, archive, logout }: { user: VetIdentity; archive: Archive; logout: () => void }) {
  const key = 'desk:' + user.uid
  const [brand, setBrand] = useState(localStorage.getItem(key) || user.clinic)
  const [patients, setPatients] = useState<Patient[]>([]),
    [query, setQuery] = useState(''),
    [date, setDate] = useState(today)
  const [view, setView] = useState<'agenda' | 'patients'>('agenda'),
    [selected, setSelected] = useState('')
  const [weekly, setWeekly] = useState(false)
  const [iconTarget, setIconTarget] = useState<Patient>()
  const [iconChoice, setIconChoice] = useState<string>()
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
  const [patientId, setPatientId] = useState('')
  const [invitation, setInvitation] = useState('')
  useEffect(() => {
    const check = () => {
      const code = invitationCode(location.hash.slice(1))
      if (code) {
        history.replaceState(null, '', location.pathname)
        setInvitation(code)
        setDialog('link')
      }
    }
    check()
    window.addEventListener('hashchange', check)
    return () => window.removeEventListener('hashchange', check)
  }, [])
  function close() {
    setInvitation('')
    setIconTarget(undefined)
    setDialog(undefined)
    setError('')
  }
  function exit() {
    if (location.hash) history.replaceState(null, '', location.pathname)
    generation.current++
    cache.current.clear()
    refs.current.clear()

    logout()
  }
  async function refresh() {
    const n = ++generation.current
    inFlight.current = true
    setSyncing(true)
    try {
      if (!navigator.onLine) throw Error()
      const { patients: next, invites, directories } = await archive.list()
      if (n !== generation.current) return
      const links = new Map(invites.map((ref) => [ref.id, ref]))
      let missingDirectory = false
      for (const dir of directories) {
        try {
          for (const ref of await access.directoryEntries(dir)) links.set(ref.id, ref)
        } catch {
          missingDirectory = true
        }
      }
      if (n !== generation.current) return
      refs.current = links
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
      const missing = refs.current.size - [...next.values()].filter((p) => !p.privateCase).length
      setStatus(
        missing
          ? missing + ' fichas sin acceso. Comprueba los permisos y la conexión.'
          : missingDirectory
            ? 'No se pudo actualizar un directorio vinculado.'
            : next.size
              ? 'Actualizado a las ' + new Date().toLocaleTimeString('es')
              : 'Sin pacientes todavía',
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
      pet.speciesName,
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
  const currentPatient = patients.find((p) => p.ref.id === (patientId || editor?.id))
  function edit(value: Editor) {
    setPatientId(value.id)
    setDialog(value)
  }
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
      if (dialog === 'portrait' && iconTarget) {
        await archive.updatePortrait(iconTarget, iconChoice)
        close()
        await refresh()
      } else if (dialog === 'new') {
        const id = await archive.addPatient({
          name: value('name'),
          species: value('species') as Species,
          speciesName: value('species') === 'other' ? value('speciesName') : undefined,
          breed: value('breed'),
          avatarStyle: value('avatarStyle') || undefined,
          ownerName: value('ownerName'),
          ownerPhone: value('ownerPhone'),
        })
        setQuery('')
        setSelected(id)
        setView('patients')
        close()
        await refresh()
      } else if (dialog === 'settings') {
        const name = value('clinic') || user.clinic
        localStorage.setItem(key, name)
        setBrand(name)
      } else if (dialog === 'link') {
        const code = value('code')
        if (code.startsWith('MP1.')) {
          const directoryRef = parseDirectory(code)
          await access.directoryEntries(directoryRef)
          await archive.addLink('directory', directoryRef)
        } else {
          const ref = parseGrantCode(invitationCode(code) ?? code)
          await access.read(ref)
          await archive.addLink('invite', ref)
          setSelected(ref.id)
          setView('patients')
          setQuery('')
          const { directories } = await archive.list()
          for (const directory of directories)
            await access
              .addDirectoryEntry(directory, ref)
              .catch(() => setWarning('Ficha abierta. El directorio vinculado no se actualizó.'))
        }
        await refresh()
      } else if (editor) {
        const target = cache.current.get(value('patient'))
        if (!target || (initial && target.ref.id !== editor.id)) throw Error()
        const ref = target.ref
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
        if (!editor.booking && !cancel && initial?.followup && !followup && !confirm('¿Cancelar esta cita?'))
          return
        const { id, iv } = target.privateCase
          ? await archive.save(target, fields, initial)
          : await access.saveConsultation(ref, fields, initial?.id, initial?.revision)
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
              'Cita guardada. No se pudo confirmar el cambio del aviso de WhatsApp. Comprueba el aviso con la clínica antes de volver a enviarlo.',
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
    <main className="panel workspace">
      <header>
        <Brand label={brand} />
        <div className="line">
          <span>
            {user.name}
            {user.alias && <small>@{user.alias}</small>}
          </span>
          <button aria-label="Personalizar clínica" onClick={() => setDialog('settings')}>
            <IconGear />
          </button>
          <button onClick={exit}>Cerrar sesión</button>
        </div>
      </header>
      <section>
        <nav aria-label="Clínica">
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
          <button onClick={() => setDialog('new')}>
            <IconPlus />
            Nuevo paciente
          </button>
          <button disabled={syncing} onClick={() => void refresh()}>
            <IconRefresh />
            {syncing ? 'Actualizando…' : 'Actualizar'}
          </button>
        </nav>
        <div className="desk">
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
              onClick={() => edit({ id: patient?.ref.id ?? patients[0].ref.id, booking: true })}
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
              <h2>Añade tu primer paciente</h2>
              <p>
                Crea una ficha privada o abre el enlace que te envíe el dueño para compartir el historial y
                sincronizar las citas.
              </p>
              <p>
                Tu identificador para las familias es <b>{user.alias ?? user.uid}</b>
              </p>
              <p>Guarda la clave de recuperación en Ajustes antes de restablecer tu contraseña.</p>
              <div className="line">
                <button className="primary" onClick={() => setDialog('new')}>
                  Crear ficha
                </button>
                <button onClick={() => setDialog('link')}>Introducir código</button>
              </div>
            </article>
          ) : view === 'agenda' ? (
            <>
              <div className="line toolbar">
                <h2>
                  {weekly
                    ? new Intl.DateTimeFormat('es-ES', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }).formatRange(week, addDays(week, 6))
                    : pretty(date)}
                </h2>
                <div className="mode">
                  <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>
                    Día
                  </button>
                  <button aria-pressed={weekly} onClick={() => setWeekly(true)}>
                    Semana
                  </button>
                </div>
                <button onClick={() => setDate(today())}>Hoy</button>
                <button onClick={() => window.print()}>Imprimir</button>
                <div className="line date-controls">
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
              </div>
              {weekly ? (
                <div className="planner">
                  {Array.from({ length: 7 }, (_, i) => {
                    const d = addDays(week, i),
                      k = toLocalDate(d)
                    const items = all.filter((slot) => slot.date === k)
                    return (
                      <section key={k}>
                        <button
                          className="weekday"
                          aria-pressed={k === today()}
                          onClick={() => {
                            setDate(k)
                            setWeekly(false)
                          }}
                        >
                          {d.toLocaleDateString('es', { weekday: 'short', day: 'numeric' })}
                        </button>
                        {!items.length && <small>Sin citas</small>}
                        {items.map(({ patient: p, note, time, kind }) => (
                          <button
                            className={'slot ' + kind}
                            key={p.ref.id + note.id + kind}
                            onClick={() => {
                              setDate(k)
                              edit({ id: p.ref.id, note, booking: !!note.booking })
                            }}
                          >
                            <Avatar patient={p} />
                            <strong>
                              {time || 'Sin hora'} · {p.snapshot.pet.name}
                            </strong>
                            <span>{note.reason}</span>
                            <small>
                              {kind === 'visit' ? 'Consulta' : note.booking ? 'Cita' : 'Revisión'}
                            </small>
                          </button>
                        ))}
                      </section>
                    )
                  })}
                </div>
              ) : (
                <>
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
                            {p.snapshot.pet.ownerName ||
                              speciesLabel(p.snapshot.pet.species, p.snapshot.pet.speciesName)}
                            {p.privateCase ? ' · Privada' : ''}
                          </small>
                        </div>
                        <button onClick={() => edit({ id: p.ref.id, note, booking: !!note.booking })}>
                          Editar
                          <IconNext />
                        </button>
                      </div>
                    ))}
                  </article>
                </>
              )}
            </>
          ) : patient ? (
            <div className="columns">
              <article>
                {filtered.map((p) => (
                  <button key={p.ref.id} aria-pressed={p === patient} onClick={() => open(p)}>
                    <Avatar patient={p} />
                    {p.snapshot.pet.name}
                    <small>
                      {p.snapshot.pet.ownerName} · {p.privateCase ? 'Privada' : 'Compartida'}
                    </small>
                  </button>
                ))}
              </article>
              <RecordView
                patient={patient}
                changeIcon={() => {
                  setIconTarget(patient)
                  setIconChoice(patient.snapshot.pet.avatarStyle)
                  setDialog('portrait')
                }}
                edit={(note) => edit({ id: patient.ref.id, note, booking: !!note?.booking })}
              />
            </div>
          ) : (
            <p>Sin resultados.</p>
          )}
        </div>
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
                {dialog === 'portrait'
                  ? 'Icono del paciente'
                  : dialog === 'new'
                    ? 'Nuevo paciente'
                    : dialog === 'link'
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
            {dialog === 'portrait' && iconTarget ? (
              <PortraitPicker
                pet={{ ...iconTarget.snapshot.pet, avatarStyle: iconChoice }}
                choose={setIconChoice}
              />
            ) : dialog === 'new' ? (
              <>
                <p>
                  Ficha privada de la clínica. Sus citas solo aparecerán en tu agenda. Para compartir citas,
                  abre una invitación del dueño.
                </p>
                <label>
                  Nombre del paciente
                  <input name="name" required maxLength={100} />
                </label>
                <PatientSpecies />
                <label>
                  Nombre del dueño
                  <input name="ownerName" maxLength={120} />
                </label>
                <label>
                  Teléfono
                  <input type="tel" name="ownerPhone" maxLength={32} />
                </label>
              </>
            ) : dialog === 'link' ? (
              <>
                <p>Pega el enlace de invitación del dueño o introduce un código de ficha o directorio.</p>
                <label>
                  Código o invitación
                  <textarea defaultValue={invitation} name="code" autoComplete="off" required />
                </label>
              </>
            ) : dialog === 'settings' ? (
              <>
                <Brand label={brand} />
                <p>
                  Identificador para los dueños · <b>{user.alias ?? user.uid}</b>
                </p>
                <details>
                  <summary>Clave de recuperación del archivo</summary>
                  <p>
                    Guárdala en un lugar seguro. La necesitarás si restableces la contraseña. No la compartas.
                  </p>
                  <code>{archive.recovery}</code>
                </details>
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
                  <select
                    name="patient"
                    defaultValue={editor?.id}
                    onChange={(e) => setPatientId(e.target.value)}
                  >
                    {(initial ? [active] : patients).map((p) => (
                      <option key={p.ref.id} value={p.ref.id}>
                        {p.snapshot.pet.name} · {p.privateCase ? 'Privada' : 'Compartida'} ·{' '}
                        {p.snapshot.pet.ownerName ||
                          p.snapshot.pet.breed ||
                          speciesLabel(p.snapshot.pet.species, p.snapshot.pet.speciesName)}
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
                <p>
                  {currentPatient?.privateCase
                    ? 'Ficha privada. Solo se actualizará tu agenda.'
                    : 'El dueño verá los cambios al sincronizar su agenda.'}
                </p>
                {initial?.followup && (
                  <button
                    className="danger"
                    disabled={busy}
                    type="button"
                    onClick={(e) => {
                      if (confirm('¿Cancelar esta cita?')) void submit(e.currentTarget.form!, true)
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
function RecordView({
  patient,
  edit,
  changeIcon,
}: {
  changeIcon: () => void
  patient: Patient
  edit: (n?: ClinicalConsultation) => void
}) {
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
        {patient.privateCase && !p.photo ? (
          <button type="button" aria-label="Cambiar icono" onClick={changeIcon} className="edit-portrait">
            <Avatar patient={patient} />
          </button>
        ) : (
          <Avatar patient={patient} />
        )}
        <h2>{p.name}</h2>
        <small>{patient.privateCase ? 'Ficha privada' : 'Ficha compartida'}</small>
        <button className="primary" onClick={() => edit()}>
          Nueva consulta
        </button>
      </div>
      <p>
        {[speciesLabel(p.species, p.speciesName), p.breed, p.birthDate, p.ownerName, p.ownerPhone]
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
      {!patient.privateCase && <h3>Historial compartido</h3>}
      {history.map((h) => (
        <p key={h.id}>
          <small>{formatDateTime(h.at)}</small>
          <b>{h.title}</b> {h.detail}
        </p>
      ))}
      {!patient.privateCase && !history.length && <p>Sin registros compartidos.</p>}
    </article>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
