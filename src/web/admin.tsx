import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { initializeApp } from 'firebase/app'
import { initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { FIREBASE_CONFIG } from '../sync/config'
import { Login, Brand } from './shared'
const app = initializeApp(FIREBASE_CONFIG!, 'mimuko-admin')
const auth = initializeAuth(app, { persistence: inMemoryPersistence })
const labels = {
  registered: 'Cuentas registradas',
  verified: 'Con correo verificado',
  professionals: 'Cuentas profesionales',
  anonymous: 'Accesos anónimos',
  disabled: 'Cuentas deshabilitadas',
}
type Counts = Record<keyof typeof labels, number>
const read = httpsCallable<void, Counts>(getFunctions(app, 'europe-west1'), 'mimukoAccountCounts', {
  timeout: 125000,
})
function Admin() {
  const [counts, setCounts] = useState<Counts>(),
    [busy, setBusy] = useState(false)
  async function refresh() {
    setBusy(true)
    try {
      setCounts((await read()).data)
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
      <Login
        admin
        login={async (email, password) => {
          await signInWithEmailAndPassword(auth, email, password)
          await refresh()
        }}
      />
    )
  return (
    <main className="panel">
      <header>
        <Brand label="Administración" />
        <button
          disabled={busy}
          onClick={() => {
            setCounts(undefined)
            void signOut(auth)
          }}
        >
          Cerrar sesión
        </button>
      </header>
      <section>
        <div className="line">
          <h1>Usuarios de Mimuko</h1>
          <button disabled={busy} onClick={() => void refresh().catch(() => {})}>
            Actualizar
          </button>
        </div>
        <div className="stats">
          {(Object.keys(labels) as (keyof Counts)[]).map((k) => (
            <article key={k}>
              {labels[k]}
              <h1>{counts[k].toLocaleString('es')}</h1>
            </article>
          ))}
        </div>
        <p>
          Las cuentas registradas incluyen a los profesionales. Los accesos anónimos pueden corresponder a
          varios dispositivos de la misma persona. El uso exclusivamente local queda fuera del recuento.
        </p>
      </section>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Admin />)
