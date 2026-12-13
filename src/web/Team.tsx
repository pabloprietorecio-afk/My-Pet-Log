import { useEffect, useState } from 'react'
import { getApp } from 'firebase/app'
import { collection, doc, getFirestore, getDocs, setDoc, runTransaction } from 'firebase/firestore/lite'
import { toLocalDate } from '../domain/time'
type Slot = { room: string; time: string; staff: string }
type Member = { uid: string; role: string }
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { shareText, copyText } from '../platform/files'
import { clinicWeb } from '../clinic/web'
import './team.css'
type Clinic = { id: string; name: string; owner: string }
type Invite = Clinic & { role: string }
type Directory = { teams: Clinic[]; pending: Invite[] }
const permission = (role: string) =>
  role === 'admin' ? 'Responsable' : role === 'read' ? 'Solo lectura' : 'Gestión de agenda'
async function call<T>(action: string, data: Record<string, string> = {}) {
  const service = getFunctions(getApp('mimuko-clinic-vet'), 'europe-west1')
  if (import.meta.env.DEV && import.meta.env.VITE_CLINIC_EMULATOR === 'true')
    connectFunctionsEmulator(service, '127.0.0.1', 5001)
  return (await httpsCallable<Record<string, string>, T>(service, 'clinicTeam')({ action, ...data })).data
}
export function Team({
  uid,
  name,
  clinic,
  initialCode = '',
}: {
  uid: string
  name: string
  clinic: string
  initialCode?: string
}) {
  const [team, setTeam] = useState(uid),
    [date, setDate] = useState(toLocalDate(new Date()))
  const [directory, setDirectory] = useState<Directory>({
    teams: [{ id: uid, name: clinic, owner: name }],
    pending: [],
  })
  const [code, setCode] = useState(initialCode),
    [selected, select] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const current = directory.teams.find((t) => t.id === team) ?? directory.teams[0]
  const remember = (id: string) => {
    setTeam(id)
    localStorage.setItem('clinic-team:' + uid, id)
  }
  async function update(action = 'list', data: Record<string, string> = {}) {
    setBusy(true)
    setError('')
    try {
      const result = action === 'list' ? {} : await call<{ joined?: string; id?: string }>(action, data)
      const list = await call<Directory>('list')
      setDirectory(list)
      const preferred = result.joined || localStorage.getItem('clinic-team:' + uid)
      remember(list.teams.some((t) => t.id === preferred) ? preferred! : uid)
      select(result.id || '')
      if (action === 'accept' || action === 'decline') setCode('')
    } catch {
      setError(
        action === 'lookup'
          ? 'Comprueba el código, su vigencia y el correo de tu cuenta.'
          : 'No se pudieron actualizar los equipos. Comprueba tu conexión y tus permisos.',
      )
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void update(initialCode ? 'lookup' : 'list', initialCode ? { code: initialCode } : {})
  }, [initialCode])
  return (
    <article className="team-desk">
      <h2>Agenda del equipo</h2>
      <div className="pro-box">
        {directory.teams.length > 1 ? (
          <label>
            Clínica
            <select value={team} disabled={busy} onChange={(e) => remember(e.target.value)}>
              {directory.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.owner}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <strong>{current.name}</strong>
        )}
        <small>Responsable · {current.owner}</small>
        {team === uid && (
          <details>
            <summary>Nombre del equipo</summary>
            <form
              key={current.name}
              onSubmit={(e) => {
                e.preventDefault()
                void update('rename', { name: String(new FormData(e.currentTarget).get('name')) })
              }}
            >
              <label>
                Nombre de la clínica
                <input name="name" required maxLength={90} defaultValue={current.name} />
              </label>
              <button disabled={busy}>Guardar nombre</button>
            </form>
          </details>
        )}
        <details open={!!initialCode}>
          <summary>Unirme con un código</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void update('lookup', { code })
            }}
          >
            <label>
              Código de seis cifras
              <input
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button disabled={busy}>Buscar invitación</button>
          </form>
        </details>
        <button disabled={busy} onClick={() => void update()}>
          Actualizar invitaciones ({directory.pending.length})
        </button>
        {error && <p role="alert">{error}</p>}
        {directory.pending
          .filter((i) => !selected || selected === i.id)
          .map((i) => (
            <div key={i.id} className="pro-box">
              <strong>{i.name}</strong>
              <span>
                {i.owner} te invita · {permission(i.role)}
              </span>
              <button disabled={busy} onClick={() => void update('accept', { id: i.id })}>
                Aceptar invitación
              </button>
              <button disabled={busy} onClick={() => void update('decline', { id: i.id })}>
                Rechazar
              </button>
            </div>
          ))}
        {team === uid && <Invitation clinic={current.name} />}
        <label>
          Día
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {date && <Day key={team + ':' + date} uid={uid} date={date} team={team} owner={current.owner} />}
    </article>
  )
}
function Invitation({ clinic }: { clinic: string }) {
  const [result, setResult] = useState<{ email: string; code: string; qr: string; link: string }>()
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('')
  async function invite(f: FormData) {
    const email = String(f.get('email')).trim()
    setBusy(true)
    setNotice('')
    setResult(undefined)
    try {
      const { code } = await call<{ code: string }>('invite', { email, role: String(f.get('role')) })
      const link = clinicWeb + '#equipo=' + code
      const qr = await (await import('qrcode')).toDataURL(link, { width: 220 })
      setResult({ email, code, qr, link })
    } catch {
      setNotice('No se pudo crear la invitación. Comprueba el correo y la conexión.')
    } finally {
      setBusy(false)
    }
  }
  const message = result
    ? 'Únete a ' +
      clinic +
      ' en Mimuko Profesional con el correo invitado. Código ' +
      result.code +
      ' (24 horas). ' +
      result.link
    : ''
  return (
    <details>
      <summary>Invitar profesional</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void invite(new FormData(e.currentTarget))
        }}
        onChange={() => {
          setResult(undefined)
          setNotice('')
        }}
      >
        <label>
          Correo profesional
          <input required type="email" name="email" maxLength={254} />
        </label>
        <label>
          Permiso
          <select name="role">
            <option value="read">Solo lectura</option>
            <option value="schedule">Gestionar agenda</option>
          </select>
        </label>
        <button disabled={busy}>Crear invitación</button>
      </form>
      {result && (
        <div className="pro-box">
          <b>{result.code} · 24 horas</b>
          <small>
            La invitación ya aparece en Mimuko para {result.email}. Puedes enviarla también por correo o
            WhatsApp.
          </small>
          <img src={result.qr} alt="QR para abrir la invitación" />
          <a
            href={
              'mailto:' +
              encodeURIComponent(result.email) +
              '?subject=Invitación%20a%20Mimuko&body=' +
              encodeURIComponent(message)
            }
          >
            Enviar por correo
          </a>
          <a href={'https://wa.me/?text=' + encodeURIComponent(message)} target="_blank" rel="noreferrer">
            Enviar por WhatsApp
          </a>
          <button
            onClick={async () =>
              setNotice((await shareText('Mimuko', message)) === 'copied' ? 'Invitación copiada' : '')
            }
          >
            Compartir
          </button>
          <button
            onClick={async () =>
              setNotice((await copyText(result.link)) ? 'Enlace copiado' : 'No se pudo copiar')
            }
          >
            Copiar enlace
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </details>
  )
}
function Day({ team, date, uid, owner }: { owner: string; team: string; date: string; uid: string }) {
  const root = doc(getFirestore(getApp('mimuko-clinic-vet')), 'clinicTeams', team)
  const members = collection(root, 'members'),
    slots = collection(root, 'days', date, 'slots')
  const [people, setPeople] = useState<Member[]>([]),
    [rows, setRows] = useState<Slot[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true)
  const [names, setNames] = useState<Record<string, string>>({})
  const label = (id: string) =>
    names[id] ||
    (id === team
      ? owner
      : people.some((p) => p.uid === id)
        ? 'Profesional ' + people.findIndex((p) => p.uid === id)
        : 'Antiguo miembro')
  const canEdit = team === uid || people.some((p) => p.uid === uid && p.role === 'schedule')
  async function refresh(action?: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      if (action) await action()
      const [m, s] = await Promise.all([getDocs(members), getDocs(slots)])
      if (m.size) {
        const info = await call<{ names: { id: string; name: string }[] }>('people', { team })
        setNames(Object.fromEntries(info.names.map((n) => [n.id, n.name])))
      }
      setPeople([
        { uid: team, role: 'admin' },
        ...m.docs.map((d) => ({ uid: d.id, role: String(d.data().role) })),
      ])
      setRows(s.docs.map((d) => d.data() as Slot).sort((a, b) => a.time.localeCompare(b.time)))
    } catch (e) {
      setRows([])
      setPeople([])
      setError(
        (e as Error).message === 'occupied'
          ? 'Esa sala ya está reservada. Actualiza la agenda.'
          : 'No se pudo acceder. Comprueba los permisos y la conexión.',
      )
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  useEffect(() => {
    if (busy || error || uid === team) return
    const timer = window.setTimeout(() => void refresh(), 30000)
    const verify = () => {
      if (!document.hidden) void refresh()
    }
    document.addEventListener('visibilitychange', verify)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', verify)
    }
  }, [busy, error, uid, team])
  return (
    <div className="pro-box">
      <b>Miembros y salas</b>
      <small>
        Reservas de 30 minutos. El equipo comparte nombres y horarios de sala. Las fichas clínicas siguen
        siendo privadas.
      </small>
      <button disabled={busy} onClick={() => void refresh()}>
        Actualizar agenda del equipo
      </button>
      {error && <p role="alert">{error}</p>}
      {people.map((p) => (
        <div className="pro-row" key={p.uid}>
          <span>
            {label(p.uid)} ·{' '}
            {p.role === 'admin' ? 'Responsable' : p.role === 'read' ? 'Lectura' : 'Gestión de agenda'}
          </span>
          {uid === team && p.uid !== team && (
            <div>
              <select
                aria-label={'Permiso de ' + label(p.uid)}
                value={p.role}
                disabled={busy}
                onChange={(e) => {
                  const role = e.target.value
                  if (confirm('¿Cambiar el permiso de ' + label(p.uid) + ' a ' + permission(role) + '?'))
                    void refresh(() => setDoc(doc(members, p.uid), { role }))
                }}
              >
                <option value="read">Solo lectura</option>
                <option value="schedule">Gestionar agenda</option>
              </select>
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm('¿Retirar el acceso a ' + label(p.uid) + '?'))
                    void refresh(() => call<void>('remove', { id: p.uid }))
                }}
              >
                Retirar acceso
              </button>
            </div>
          )}
        </div>
      ))}
      {!!people.length && canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget),
              staff = String(f.get('staff')),
              room = String(f.get('room')),
              time = String(f.get('time'))
            if (rows.some((r) => r.staff === staff && r.time === time)) {
              setError('El profesional ya tiene una reserva a esa hora.')
              return
            }
            void refresh(() =>
              runTransaction(root.firestore, async (tx) => {
                const ref = doc(slots, room + '-' + time)
                if ((await tx.get(ref)).exists()) throw Error('occupied')
                tx.set(ref, { staff, room, time })
              }),
            )
          }}
        >
          <label>
            Profesional
            <select name="staff">
              {people.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {label(p.uid)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sala
            <input required type="number" min="1" max="99" name="room" />
          </label>
          <label>
            Inicio
            <input name="time" type="time" step="1800" required />
          </label>
          <button disabled={busy}>Reservar sala</button>
        </form>
      )}
      {rows.map((r) => (
        <div className="pro-row" key={r.room + r.time}>
          <span>
            {r.time} · Sala {r.room} · {label(r.staff)}
          </span>
          {canEdit && (
            <button
              disabled={busy}
              onClick={() => {
                if (confirm('¿Liberar esta sala?'))
                  void refresh(() =>
                    runTransaction(root.firestore, async (tx) => {
                      const ref = doc(slots, r.room + '-' + r.time)
                      if ((await tx.get(ref)).data()?.staff !== r.staff) throw Error()
                      tx.delete(ref)
                    }),
                  )
              }}
            >
              Liberar
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
