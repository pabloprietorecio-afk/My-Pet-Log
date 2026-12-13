import { useEffect, useState } from 'react'
import { getApp } from 'firebase/app'
import {
  collection,
  doc,
  getFirestore,
  getDocs,
  setDoc,
  deleteDoc,
  runTransaction,
} from 'firebase/firestore/lite'
import { toLocalDate } from '../domain/time'
type Slot = { room: string; time: string; staff: string }
type Member = { uid: string; role: string }
const valid = (s: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(s)
export function Team({ uid }: { uid: string }) {
  const [team, setTeam] = useState(uid),
    [date, setDate] = useState(toLocalDate(new Date())),
    [input, setInput] = useState(uid)
  return (
    <article>
      <h2>Agenda del equipo</h2>
      <p>
        Tu identificador · <code>{uid}</code>
      </p>
      <small>
        El responsable añade a cada profesional por su identificador de cuenta. Para entrar en otro equipo
        introduce el identificador de su responsable.
      </small>
      <div className="pro-box">
        <label>
          Responsable del equipo
          <input value={input} onChange={(e) => setInput(e.target.value.trim())} />
        </label>
        <div className="pro-actions">
          <button disabled={!valid(input)} onClick={() => setTeam(input)}>
            Abrir equipo
          </button>
          <button
            onClick={() => {
              setInput(uid)
              setTeam(uid)
            }}
          >
            Mi equipo
          </button>
        </div>
        <label>
          Día
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {date && <Day key={team + ':' + date} uid={uid} date={date} team={team} />}
    </article>
  )
}
function Day({ team, date, uid }: { team: string; date: string; uid: string }) {
  const root = doc(getFirestore(getApp('mimuko-clinic-vet')), 'clinicTeams', team)
  const members = collection(root, 'members'),
    slots = collection(root, 'days', date, 'slots')
  const [people, setPeople] = useState<Member[]>([]),
    [rows, setRows] = useState<Slot[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true)
  const canEdit = team === uid || people.some((p) => p.uid === uid && p.role === 'schedule')
  async function refresh(action?: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      if (action) await action()
      const [m, s] = await Promise.all([getDocs(members), getDocs(slots)])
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
          : 'No se pudo acceder. Comprueba los permisos, el identificador y la conexión.',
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
      <b>Equipo de {team}</b>
      <small>
        Reservas de sala de 30 minutos, independientes de las citas. Aquí solo se comparten horarios, salas e
        identificadores de cuenta.
      </small>
      <button disabled={busy} onClick={() => void refresh()}>
        Actualizar agenda del equipo
      </button>
      {error && <p role="alert">{error}</p>}
      {people.map((p) => (
        <div className="pro-row" key={p.uid}>
          <span>
            {p.uid} ·{' '}
            {p.role === 'admin' ? 'Responsable' : p.role === 'read' ? 'Lectura' : 'Gestión de agenda'}
          </span>
          {uid === team && p.uid !== team && (
            <button
              disabled={busy}
              onClick={() => {
                if (confirm('¿Retirar el acceso a ' + p.uid + '?'))
                  void refresh(() => deleteDoc(doc(members, p.uid)))
              }}
            >
              Retirar acceso
            </button>
          )}
        </div>
      ))}
      {!!people.length && uid === team && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget),
              id = String(f.get('staff')).trim()
            if (valid(id) && id !== team && confirm('¿Conceder el permiso seleccionado a ' + id + '?'))
              void refresh(() => setDoc(doc(members, id), { role: f.get('role') }))
          }}
        >
          <label>
            Identificador del profesional
            <input required name="staff" pattern={'[a-zA-Z0-9_\\-]{1,128}'} />
          </label>
          <select aria-label="Permiso" name="role">
            <option value="read">Solo lectura</option>
            <option value="schedule">Gestionar agenda</option>
          </select>
          <button disabled={busy}>Guardar permiso</button>
        </form>
      )}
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
                <option key={p.uid}>{p.uid}</option>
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
            {r.time} · Sala {r.room} · {r.staff}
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
