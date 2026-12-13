import {VisionUsage} from './VisionUsage'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { initializeApp } from 'firebase/app'
import { onAuthStateChanged, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { FIREBASE_CONFIG } from '../sync/config'
import { Login, Brand } from './shared'
import './admin.css'

const app = initializeApp(FIREBASE_CONFIG!, 'mimuko-admin')
const auth = initializeAuth(app, { persistence: inMemoryPersistence })
const labels = {
  registered: 'Cuentas registradas',
  verified: 'Con correo verificado',
  professionals: 'Cuentas profesionales',
  anonymous: 'Accesos anónimos',
  disabled: 'Cuentas deshabilitadas',
}
type Key = keyof typeof labels
type Counts = Record<Key, number>
type Row = {
  name?: string | null
  email?: string | null
  clinic?: string | null
  alias?: string | null
  ref: string
  verified: boolean
  professional: boolean
  created: string | null
  lastLogin: string | null
}
type Page = { rows: Row[]; next: string | null }
const backend = getFunctions(app, 'europe-west1')
const read = httpsCallable<void, Counts>(backend, 'mimukoAccountCounts', {
  timeout: 125000,
})
const details = httpsCallable<{ category: Key; cursor?: string; identity: boolean }, Page>(
  backend,
  'mimukoAccountCounts',
  {
    timeout: 125000,
  },
)
const paths = {
  registered:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 6 M18 15q4 1 4 6',
  verified: 'M3 5l9-3 9 3v6q0 7-9 11-9-4-9-11z M8 11l3 3 5-6',
  professionals: 'M5 6h14q2 0 2 2v11q0 2-2 2H5q-2 0-2-2V8q0-2 2-2 M8 6V3h8v3 M9 13h6 M12 10v6',
  anonymous: 'M4 20v-1q0-5 8-5t8 5v1 M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  disabled: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M5 5l14 14',
  refresh: 'M20 5v6h-6 M4 19v-6h6 M20 11a8 8 0 0 0-15-3 M4 13a8 8 0 0 0 15 3',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  close: 'M6 6l12 12 M18 6L6 18',
}
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
const num = (n: number) => n.toLocaleString('es-ES')
const pct = (n: number, total: number) => (total ? Math.round((n * 100) / total) + ' %' : '—')
const date = (value: string | null) =>
  value ? new Date(value).toLocaleDateString('es-ES', { dateStyle: 'medium' }) : 'Sin datos'
function breakdown(c: Counts, k: Key): [string, number][] {
  switch (k) {
    case 'registered':
      return [
        ['Correo verificado', c.verified],
        ['Sin correo verificado', c.registered - c.verified],
      ]
    case 'verified':
      return [
        ['Con perfil profesional', c.professionals],
        ['Sin perfil profesional', c.verified - c.professionals],
      ]
    case 'professionals':
      return [
        ['Profesionales', c.professionals],
        ['Otras cuentas registradas', c.registered - c.professionals],
      ]
    case 'anonymous':
      return [
        ['Anónimas', c.anonymous],
        ['Registradas', c.registered],
      ]
    case 'disabled':
      return [
        ['Deshabilitadas', c.disabled],
        ['Activas', c.registered + c.anonymous],
      ]
  }
}
const descriptions = {
  registered: 'Cuentas activas con correo, teléfono u otro método de acceso. Incluyen las profesionales.',
  verified: 'Cuentas registradas que han confirmado su dirección de correo.',
  professionals: 'Cuentas verificadas con perfil profesional o acreditación veterinaria activa.',
  anonymous:
    'Cuentas sin identificar. Una misma persona puede usar varios dispositivos. El uso solo local queda fuera del recuento.',
  disabled:
    'Cuentas que tienen bloqueado el inicio de sesión. Se excluyen de los recuentos de cuentas activas.',
}
function Detail({ k, c, close }: { k: Key; c: Counts; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<Row[]>([]),
    [next, setNext] = useState<string | null>(null),
    [status, setStatus] = useState<'loading' | 'ready' | 'old' | 'error'>('loading')
  const normalize = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const matches = rows.filter((a) =>
    normalize([a.name, a.email, a.alias, a.clinic].join(' ')).includes(normalize(query.trim())),
  )
  const parts = breakdown(c, k),
    total = parts[0][1] + parts[1][1]
  async function load(cursor?: string) {
    setStatus('loading')
    try {
      const token=await auth.currentUser?.getIdTokenResult()
      if(!token || Date.now()-Date.parse(token.authTime)>=900000){
        await signOut(auth)
        return
      }
      const { data } = await details({
        category: k,
        identity: k !== 'anonymous',
        ...(cursor ? { cursor } : {}),
      })
      if (!Array.isArray(data.rows)) {
        setStatus('old')
        return
      }
      setRows((old) => (cursor ? [...old, ...data.rows] : data.rows))
      setNext(data.next)
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    if (c[k]) void load()
    return () => dialog.close()
  }, [k, c])
  return (
    <dialog
      className="account-detail"
      ref={ref}
      aria-labelledby="category"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="account-heading">
          <h2 id="category">{labels[k]}</h2>
          <button aria-label="Cerrar detalle" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <div className="account-scroll">
          <strong className="big-count">{num(c[k])}</strong>
          <p>{descriptions[k]}</p>
          <div className="account-bar">
            <div
              style={{
                width: total ? (parts[0][1] * 100) / total + '%' : '0%',
              }}
            />
          </div>
          {parts.map(([label, count]) => (
            <div className="account-part" key={label}>
              <span>{label}</span>
              <b>
                {num(count)} · {pct(count, total)}
              </b>
            </div>
          ))}
          <h3>Cuentas de esta categoría</h3>
          {!c[k] ? (
            <p>No hay cuentas en esta categoría.</p>
          ) : (
            <>
              {rows.length > 0 &&
                k !== 'anonymous' &&
                (rows[0].email === undefined ? (
                  <p>La actualización de Firebase está pendiente. Algunos datos de cuenta aún no están disponibles.</p>
                ) : (
                  <label className="account-search">
                    Buscar en las cuentas cargadas
                    <input
                      type="search"
                      placeholder="Nombre, correo, alias o clínica"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                ))}
              {query && !matches.length && <p>Sin coincidencias en las cuentas cargadas.</p>}
              {matches.map((a) => (
                <div key={a.ref} className="account-row">
                  <b className="account-name">
                    {a.name || a.email || (a.alias ? '@' + a.alias : 'Cuenta sin nombre')}
                  </b>
                  {a.name && a.email && <div className="account-email">{a.email}</div>}
                  {a.alias && <small>@{a.alias}</small>}
                  {a.clinic ? (
                    <div className="account-clinic">
                      <Icon name="professionals" />
                      <span>{a.clinic}</span>
                    </div>
                  ) : (
                    a.email !== undefined && (
                      <small>{a.professional ? 'Clínica sin indicar' : 'Sin clínica asociada'}</small>
                    )
                  )}
                  <small>
                    {k === 'disabled'
                      ? 'Deshabilitada'
                      : k === 'anonymous'
                        ? 'Anónima'
                        : (a.professional ? 'Profesional · ' : '') +
                          (a.verified ? 'Correo verificado' : 'Sin correo verificado')}
                  </small>
                  <dl>
                    <div>
                      <dt>Alta</dt>
                      <dd>{date(a.created)}</dd>
                    </div>
                    <div>
                      <dt>Último acceso</dt>
                      <dd>{date(a.lastLogin)}</dd>
                    </div>
                  </dl>
                </div>
              ))}
              <div role="status">
                {status === 'loading'
                  ? 'Cargando cuentas…'
                  : status === 'old'
                    ? 'El servidor aún solo ofrece el resumen. El listado estará disponible tras actualizar Firebase.'
                    : status === 'error'
                      ? 'No se ha podido cargar el listado.'
                      : rows.length
                        ? num(rows.length) + ' de ' + num(c[k])
                        : 'Sin resultados. Actualiza el resumen.'}
              </div>
              {(status === 'error' || (status === 'ready' && next)) && (
                <button onClick={() => load(next ?? undefined)}>
                  {status === 'error' ? 'Reintentar' : 'Ver más cuentas'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}

function Admin() {
  const [counts, setCounts] = useState<Counts>(),
    [busy, setBusy] = useState(false),
    [selected, select] = useState<Key>(),
    [stamp, setStamp] = useState(''),
    [failed, setFailed] = useState(false)
  const session = useRef(0)
  function logout(){
    session.current++
    select(undefined)
    setCounts(undefined)
    void signOut(auth)
  }
  useEffect(()=>onAuthStateChanged(auth,user=>{
    if(!user){session.current++;select(undefined);setCounts(undefined)}
  }),[])
  const signedIn = !!counts
  useEffect(()=>{
    if(!signedIn)return
    const limit=15*60*1000
    let last=Date.now(),timer=window.setTimeout(logout,limit)
    const activity=()=>{
      if(Date.now()-last>=limit)return logout()
      last=Date.now()
      clearTimeout(timer)
      timer=window.setTimeout(logout,limit)
    }
    const check=()=>{if(Date.now()-last>=limit)logout()}
    const events=['pointerdown','keydown','wheel','touchstart']
    events.forEach(e=>window.addEventListener(e,activity,true))
    document.addEventListener('visibilitychange',check)
    return ()=>{
      clearTimeout(timer)
      events.forEach(e=>window.removeEventListener(e,activity,true))
      document.removeEventListener('visibilitychange',check)
    }
  },[signedIn])
  async function refresh() {
    const generation=session.current
    setBusy(true)
    try {
      const result=await read()
      if(generation!==session.current)return
      setCounts(result.data)
      setStamp(new Date().toLocaleTimeString('es-ES'))
      setFailed(false)
    } catch (error) {
      setCounts(undefined)
      await signOut(auth)
      throw error
    } finally {
      setBusy(false)
    }
  }
  if (!counts)
    return (
      <>
        {failed && <p role="alert">No se pudo actualizar. Vuelve a iniciar sesión.</p>}
        <Login
          login={async (email, password) => {
            select(undefined)
            await signInWithEmailAndPassword(auth, email, password)
            await refresh()
          }}
        />
      </>
    )
  const c = counts
  const subtitles = {
    registered: num(c.registered - c.verified) + ' sin correo verificado',
    verified: pct(c.verified, c.registered) + ' de las registradas',
    professionals: pct(c.professionals, c.registered) + ' de las registradas',
    anonymous: 'Sin identificar',
    disabled: 'Acceso bloqueado',
  }
  return (
    <main className="accounts">
      <header>
        <Brand label="Administración" />
        <button
          disabled={busy}
          onClick={() => {
            logout()
          }}
        >
          Cerrar sesión
        </button>
      </header>
      <section>
        <div className="account-heading">
          <div>
            <h1>Usuarios de Mimuko</h1>
            <small role="status">{busy ? 'Actualizando…' : 'Actualizado a las ' + stamp}</small>
          </div>
          <button
            aria-label="Actualizar"
            disabled={busy}
            onClick={() => void refresh().catch(() => setFailed(true))}
          >
            <Icon name="refresh" />
            <span>Actualizar</span>
          </button>
        </div>
        <div className="account-grid">
          {(Object.keys(labels) as Key[]).map((k) => (
            <button
              key={k}
              className={'metric ' + k}
              disabled={busy}
              aria-haspopup="dialog"
              onClick={() => select(k)}
            >
              <span className="metric-icon">
                <Icon name={k} />
              </span>
              <span className="metric-label">{labels[k]}</span>
              <strong className="big-count">{num(c[k])}</strong>
              <span className="metric-caption">{subtitles[k]}</span>
              <span className="metric-go">
                Ver detalle <Icon name="arrow" />
              </span>
            </button>
          ))}
        </div>
        <p>
          Las cuentas profesionales están incluidas en las registradas. El uso exclusivamente local no se
          contabiliza.
        </p>
      </section>
      <VisionUsage backend={backend}/>
      {selected && <Detail k={selected} c={c} close={() => select(undefined)} />}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Admin />)
