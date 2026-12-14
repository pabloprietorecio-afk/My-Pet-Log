import { ACCOUNT_DELETION_URL } from '../domain/accountDeletion'
import { Presvet } from '../presvet/Presvet'
import { IconDoc } from '../ui/icons'
import { Team } from './Team'
import { TreatmentReview } from '../pro/TreatmentReview'
import { Management } from './Management'
import { grouped, pairedPatients } from './pairs'
import { NoteFields, Reminder } from './Fields'
import { Documents } from '../pro/Documents'
import { isNative } from '../platform/files'
import { pending } from '../pro/consult'
import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ClinicalAccess,
  parseGrantCode,
  type VetIdentity,
  type GrantRef,
  type ClinicalConsultation,
  type ConsultationInput,
} from '../clinic/access'
import { ReminderHistory } from '../ui/ReminderHistory'
import { whatsapp, useWhatsAppAlerts, WHATSAPP_STATE_LABELS } from '../clinic/whatsapp'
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
  { session: !isNative(), emulator: demo ? { auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080' } : undefined },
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
      if (!isNative()) await access.logout().catch(() => {})
      setSession(null)
    })()
  }, [])
  if (session === undefined) return <p>Abriendo Mimuko…</p>
  if (!session)
    return (
      <>
        {isNative() && <a href="./index.html#/profesional">Volver a Mimuko</a>}
        <AccessForm access={access} enter={(user, archive) => setSession({ user, archive })} />
      </>
    )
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
function ClinicDialog({
  label,
  children,
  dismiss,
}: {
  label: string
  children: ReactNode
  dismiss?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="clinic-dialog"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        dismiss?.()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss?.()
      }}
    >
      {children}
    </dialog>
  )
}

// DEF-04: contador persistente de avisos de WhatsApp sin confirmar, visible
// sin entrar en Gestión y hasta marcarlo como revisado; los avisos nuevos o
// que cambien de estado vuelven a contar. No hay reintento directo (ver
// clinic/whatsapp.ts): reprogramar es editar la cita en la Agenda.
function WhatsAppAlerts({ uid, onReview }: { uid: string; onReview: () => void }) {
  const { alerts, count, acknowledge } = useWhatsAppAlerts(uid)
  if (!count) return null
  return (
    <section className="pro-box" role="alert">
      <b>{count === 1 ? '1 aviso de WhatsApp sin confirmar' : count + ' avisos de WhatsApp sin confirmar'}</b>
      <details>
        <summary>Ver avisos</summary>
        {alerts.map((r, i) => (
          <p key={i}>
            {r.date} {r.time} · {r.days} días antes · {WHATSAPP_STATE_LABELS[r.state] ?? r.state}
          </p>
        ))}
      </details>
      <p>
        <small>
          Para reprogramar un aviso, edita la cita en la Agenda: se volverá a programar con la autorización vigente
          del dueño. Si el resultado es desconocido, comprueba antes en WhatsApp que no se envió.
        </small>
      </p>
      <div className="line tools">
        <button onClick={onReview}>Revisar citas</button>
        <button onClick={acknowledge}>Marcar como revisados</button>
      </div>
    </section>
  )
}

function Desk({ user, archive, logout }: { user: VetIdentity; archive: Archive; logout: () => void }) {
  const key = 'desk:' + user.uid
  const [brand, setBrand] = useState(localStorage.getItem(key) || user.clinic)
  const [patients, setPatients] = useState<Patient[]>([]),
    [query, setQuery] = useState(''),
    [date, setDate] = useState(today)
  const [rxPatient, setRxPatient] = useState('')
  const [view, setView] = useState<'agenda' | 'patients' | 'management' | 'team' | 'presvet'>('agenda'),
    [selected, setSelected] = useState('')
  const [weekly, setWeekly] = useState(false)
  const [iconTarget, setIconTarget] = useState<Patient>()
  const [iconChoice, setIconChoice] = useState<string>()
  const [dialog, setDialog] = useState<Dialog>(),
    [error, setError] = useState(''),
    [status, setStatus] = useState('')
  const [ready, setReady] = useState(false)
  const [warning, setWarning] = useState('')
  const [busy, setBusy] = useState(false),
    [syncing, setSyncing] = useState(false)
  const inFlight = useRef(false)
  const cache = useRef(new Map<string, Patient>()),
    refs = useRef(new Map<string, GrantRef>()),
    generation = useRef(0)
  const [patientId, setPatientId] = useState('')
  const [teamCode,setTeamCode]=useState('')
  const [invitation, setInvitation] = useState('')
  useEffect(() => {
    const check = () => {
      const teamInvite = /^#equipo=([0-9]{6})$/.exec(location.hash)
      if (teamInvite) {
        history.replaceState(null, '', location.pathname)
        setTeamCode(teamInvite[1])
        setDialog(undefined)
        setView('team')
        return
      }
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
      setReady(true)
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
        setReady(false)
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
        setReady(false)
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
  const pairs = pairedPatients(patients)
  const visible = grouped(filtered, pairs)
  const patient = patients.find((p) => p.ref.id === selected)
  useEffect(() => {
    if (selected && !patient && !busy && !syncing) setSelected('')
  }, [selected, patient, busy, syncing])
  const counterpart = patient && pairs.get(patient.ref.id)
  async function pair(p: Patient, other?: Patient) {
    if (
      busy ||
      !p.privateCase ||
      !confirm(
        other
          ? '¿Vincular ' +
              p.snapshot.pet.name +
              ' con ' +
              other.snapshot.pet.name +
              ' de ' +
              (other.snapshot.pet.ownerName || 'dueño sin identificar') +
              '? Verifica que sean el mismo animal. Las notas y citas privadas seguirán siendo privadas.'
          : '¿Separar las dos fichas sin borrar nada?',
      )
    )
      return
    setBusy(true)
    try {
      await archive.pair(p, other)
      setSelected(other?.ref.id || p.ref.id)
      await refresh()
    } catch {
      setWarning('No se pudo actualizar el vínculo. Actualiza las fichas y vuelve a intentarlo.')
    } finally {
      setBusy(false)
    }
  }
  const all = slots(filtered),
    day = all.filter((s) => s.date === date)
  const due = pending(
    all.filter((s) => s.kind === 'followup').map((s) => ({ ...s, followup: s.date, followupTime: s.time })),
    today(),
  )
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
        if (!cancel && !value('reason')) {
          setError('Escribe el motivo de la consulta.')
          return
        }
        if (!target || target.ref.id !== currentPatient?.ref.id || (initial && target.ref.id !== editor.id)) {
          setError('El paciente ya no está disponible. Cierra y vuelve a abrir la ficha.')
          return
        }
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
          reminderPhone: followup && !target.privateCase ? value('remind') || undefined : undefined,
        }
        if (!editor.booking && !cancel && initial?.followup && !followup && !confirm('¿Cancelar esta cita?'))
          return
        const { id, iv } = target.privateCase
          ? await archive.save(target, fields, initial)
          : await access.saveConsultation(ref, fields, initial?.id, initial?.revision)
        if (initial?.reminderPhone || fields.reminderPhone) {
          try {
            await whatsapp('schedule', {
              ...(target.privateCase ? {} : { grant: ref.id }),
              id,
              iv,
              enabled: !!fields.reminderPhone,
              consent: !!fields.reminderPhone,
              phone: fields.reminderPhone || '',
              date: followup,
              time: fields.followupTime || '',
              zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            })
          } catch {
            setWarning(
              'Cita guardada. No se pudo confirmar el cambio del aviso de WhatsApp. Comprueba que el dueño ha autorizado ese teléfono en los permisos de la app.',
            )
          }
        }
        if (followup) setDate(followup)
        if (patient) setSelected(ref.id)
        else setQuery('')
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
        {isNative() && (
          <button
            onClick={() => {
              exit()
              location.replace('./index.html#/profesional')
            }}
          >
            Volver a Mimuko
          </button>
        )}
        <div className="line">
          <span>
            {user.name}
            {user.alias && <small>@{user.alias}</small>}
          </span>
          <button aria-label="Personalizar clínica" onClick={() => setDialog('settings')}>
            <IconGear />
          </button>
          <a href={ACCOUNT_DELETION_URL} target="_blank" rel="noopener noreferrer">Solicitar la eliminación de mi cuenta</a>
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
            Pacientes · {grouped(patients, pairs).length}
          </button>
          <button
            aria-pressed={view === 'presvet'}
            onClick={() => {
              setRxPatient('')
              setView('presvet')
            }}
          >
            <IconDoc />
            PRESVET
          </button>
          <button aria-pressed={view === 'team'} onClick={() => {setTeamCode('');setView('team')}}>
            <IconToday />
            Equipo
          </button>
          <button aria-pressed={view === 'management'} onClick={() => setView('management')}>
            <IconGear />
            Gestión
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
          {!demo&&view!=='management'&&<WhatsAppAlerts key={user.uid} uid={user.uid} onReview={()=>setView('agenda')}/>}
          {view === 'presvet' ? (
            ready ? (
              <Presvet archive={archive} patients={patients} start={rxPatient} />
            ) : (
              <p>{status}</p>
            )
          ) : view === 'team' ? (
            <Team key={user.uid+teamCode} uid={user.uid} name={user.name} clinic={brand} initialCode={teamCode} />
          ) : view === 'management' ? (
            <>
              <h1>Gestión</h1>
              {!demo && <ReminderHistory/>}
              {ready ? <Management archive={archive} patients={patients} clinic={brand} /> : <p>{status}</p>}
            </>
          ) : (
            <>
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
                  onClick={() => edit({ id: visible[0]?.ref.id ?? patients[0].ref.id, booking: true })}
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
                    Crea una ficha privada o abre el enlace que te envíe el dueño para compartir el historial
                    y sincronizar las citas.
                  </p>
                  <p>
                    Las familias pueden buscarte por <b>{user.alias ? '@' + user.alias : user.name}</b>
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
                  <div className="pro-actions">
                    <button onClick={() => setView('management')}>Tareas del día</button>
                    <small>
                      {all.filter((s) => s.date === today() && s.kind === 'visit').length} consultas
                      registradas hoy
                    </small>
                  </div>
                  <details className="pro-box">
                    <summary>
                      Seguimiento · {due.filter((s) => s.date === today()).length} hoy ·{' '}
                      {due.filter((s) => s.date < today()).length} anteriores
                    </summary>
                    <small>
                      Citas y revisiones con fecha hasta hoy. Comprueba si ya se atendieron antes de
                      contactar.
                    </small>
                    {due.map((s) => (
                      <div className="pro-row" key={s.patient.ref.id + s.note.id}>
                        <span>
                          {pretty(s.date)} · {s.time} · {s.patient.snapshot.pet.name} · {s.note.reason}
                        </span>
                        <button
                          onClick={() =>
                            edit({ id: s.patient.ref.id, note: s.note, booking: !!s.note.booking })
                          }
                        >
                          Revisar
                        </button>
                      </div>
                    ))}
                  </details>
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
              ) : visible.length ? (
                <div className="columns">
                  <article>
                    {visible.map((p) => (
                      <button key={p.ref.id} aria-haspopup="dialog" onClick={() => open(p)}>
                        <Avatar patient={p} />
                        <span>
                          <b>{p.snapshot.pet.name}</b>
                          <small>
                            {[p.snapshot.pet.ownerName, p.privateCase ? 'Privada' : 'Compartida']
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </span>
                        <IconNext />
                      </button>
                    ))}
                  </article>
                </div>
              ) : (
                <p>Sin resultados.</p>
              )}
            </>
          )}
        </div>
      </section>
      {patient && (
        <ClinicDialog
          label={'Ficha de ' + patient.snapshot.pet.name}
          dismiss={busy ? undefined : () => setSelected('')}
        >
          <RecordView
            key={patient.ref.id}
            patient={patient}
            dismiss={() => setSelected('')}
            busy={busy}
            book={() => edit({ id: patient.ref.id, booking: true })}
            changeIcon={() => {
              setIconTarget(patient)
              setIconChoice(patient.snapshot.pet.avatarStyle)
              setDialog('portrait')
            }}
            edit={(note) => edit({ id: patient.ref.id, note, booking: !!note?.booking })}
          >
            {warning && <p role="alert">{warning}</p>}

            {counterpart ? (
              <details className="pro-box" open>
                <summary>Ficha vinculada · {patient.privateCase ? 'Privada' : 'Compartida'}</summary>
                <small>
                  Solo las citas de la ficha compartida llegan al dueño. La agenda de la clínica muestra
                  ambas.
                </small>
                <div className="pro-actions">
                  <button
                    onClick={() => {
                      open(counterpart)
                    }}
                  >
                    Ver ficha {counterpart.privateCase ? 'privada' : 'compartida'} ·{' '}
                    {counterpart.notes.length} registros
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void pair(patient.privateCase ? patient : counterpart)}
                  >
                    Separar
                  </button>
                </div>
              </details>
            ) : (
              patient.privateCase && (
                <details className="pro-box">
                  <summary>Relacionar con una ficha compartida</summary>
                  {patient.linkedId ? (
                    <>
                      <small>No hay acceso al vínculo anterior.</small>
                      <button onClick={() => void pair(patient)}>Separar</button>
                    </>
                  ) : (
                    <>
                      <small>
                        Selecciona la ficha que autorizó el dueño. Se agruparán sin copiar información
                        privada.
                      </small>
                      {patients
                        .filter((s) => !s.privateCase && !pairs.has(s.ref.id))
                        .map((s) => (
                          <button key={s.ref.id} disabled={busy} onClick={() => void pair(patient, s)}>
                            {s.snapshot.pet.name} ·{' '}
                            {s.snapshot.pet.ownerName || s.snapshot.pet.breed || s.snapshot.pet.species}
                          </button>
                        ))}
                    </>
                  )}
                </details>
              )
            )}
            <button
              className="rx-link"
              onClick={() => {
                setRxPatient(patient.ref.id)
                setSelected('')
                setView('presvet')
              }}
            >
              <IconDoc /> Comunicaciones PRESVET
            </button>
          </RecordView>
        </ClinicDialog>
      )}
      {dialog && (
        <ClinicDialog label="Edición">
          <form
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
                  Nombre o alias para las familias · <b>{user.alias ? '@' + user.alias : user.name}</b>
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
                    value={patientId || editor?.id}
                    onChange={(e) => {
                      if (confirm('¿Asignar el contenido de este formulario al paciente seleccionado?'))
                        setPatientId(e.target.value)
                      else e.target.value = currentPatient?.ref.id || ''
                    }}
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
                <NoteFields initial={initial} booking={!!editor?.booking} />
                {initial && !initial.booking && (
                  <Documents
                    key={initial.id}
                    patient={active.snapshot.pet.name}
                    note={{ ...initial, author: initial.name }}
                    uid={initial.author}
                  />
                )}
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
                {!demo && !currentPatient?.privateCase && (
                  <Reminder
                    key={currentPatient?.ref.id}
                    phone={currentPatient?.snapshot.pet.ownerPhone}
                    previous={initial?.reminderPhone}
                  />
                )}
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
            <button className="primary" disabled={busy || (!!editor && (!active || !currentPatient))}>
              {busy ? 'Procesando…' : dialog === 'link' ? 'Vincular' : 'Guardar'}
            </button>
          </form>
        </ClinicDialog>
      )}
    </main>
  )
}
function RecordView({
  patient,
  edit,
  changeIcon,
  dismiss,
  busy,
  book,
  children,
}: {
  children: ReactNode
  busy: boolean
  dismiss: () => void
  book: () => void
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
    <article className="record">
      <div className="record-top">
        <div className="record-title">
          {patient.privateCase && !p.photo ? (
            <button type="button" aria-label="Cambiar icono" onClick={changeIcon} className="edit-portrait">
              <Avatar patient={patient} />
            </button>
          ) : (
            <Avatar patient={patient} />
          )}
          <div>
            <small>{patient.privateCase ? 'Ficha privada' : 'Ficha compartida'}</small>
            <h2>{p.name}</h2>
          </div>
          <button className="record-close" disabled={busy} aria-label="Cerrar ficha" onClick={dismiss}>
            <IconClose />
          </button>
        </div>
        <div className="record-actions">
          <button className="primary" onClick={() => edit()}>
            <IconPlus /> Nueva consulta
          </button>
          <button onClick={book}>
            <IconToday /> Nueva cita
          </button>
        </div>
      </div>
      <div className="record-scroll" tabIndex={0} role="region" aria-label="Datos del paciente">
        <div className="record-facts">
          <div>
            <small>Paciente</small>
            {[
              speciesLabel(p.species, p.speciesName),
              p.breed,
              p.birthDate && parseLocalDate(p.birthDate).toLocaleDateString('es'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
          <div>
            <small>Responsable</small>
            {[p.ownerName, p.ownerPhone].filter(Boolean).join(' · ') || 'Sin datos'}
          </div>
          <div className={p.allergies.length ? 'record-alert' : ''}>
            <small>Alergias</small>
            {p.allergies.join(', ') || 'Sin datos'}
          </div>
          <div>
            <small>Patologías</small>
            {p.conditions.join(', ') || 'Sin datos'}
          </div>
        </div>
        {children}
        <TreatmentReview snapshot={s} />
        <Documents key={patient.ref.id} patient={p.name} />
        <h3>Consultas y citas</h3>
        {!notes.length && <p>Sin consultas ni citas registradas.</p>}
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
      </div>
    </article>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
