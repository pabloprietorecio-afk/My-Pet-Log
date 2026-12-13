import '@fontsource-variable/figtree'
import '@fontsource-variable/bricolage-grotesque'
import './web.css'
import { useState } from 'react'
import { PetIllustration } from '../ui/art/pets'

const store = 'https://play.google.com/store/apps/details?id=app.petlog.diario'
export const appLink = /Android/i.test(navigator.userAgent)
  ? 'intent://inicio#Intent;scheme=petlog;package=app.petlog.diario;S.browser_fallback_url=' +
    encodeURIComponent(store) +
    ';end'
  : store

export function Brand({ label }: { label: string }) {
  return (
    <div className="brand">
      <img src="./favicon.svg" alt="" />
      Mimuko<span>{label}</span>
    </div>
  )
}

export function Login({ login }: { login: (email: string, password: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return (
    <main className="entry">
      <section className="cover">
        <Brand label="Administración" />
        <div>
          <h1>Resumen de cuentas</h1>
          <p>Acceso exclusivo para administradores de Mimuko.</p>
        </div>
        <div className="pets">
          <PetIllustration species="dog" />
          <PetIllustration species="cat" />
        </div>
      </section>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          setBusy(true)
          setError('')
          try {
            await login(String(data.get('email')), String(data.get('password')))
          } catch {
            setError('Acceso denegado o servicio no disponible.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <h2>Acceso privado</h2>
        <p>Usa tu cuenta de administración.</p>
        <label>
          Correo electrónico
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Contraseña
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="primary">
          {busy ? 'Comprobando…' : 'Iniciar sesión'}
        </button>
      </form>
    </main>
  )
}
