import '@fontsource-variable/figtree'
import '@fontsource-variable/bricolage-grotesque'
import './web.css'
import { useState } from 'react'
import { PetIllustration } from '../ui/art/pets'
import { IconDevice } from '../ui/icons'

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

export function Login({
  admin = false,
  login,
}: {
  admin?: boolean
  login: (email: string, password: string) => Promise<void>
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return (
    <main className="entry">
      <section className="cover">
        <Brand label={admin ? 'Administración' : 'Profesional'} />
        <div>
          <h1>{admin ? 'Resumen de cuentas' : 'Tu clínica, al día.'}</h1>
          <p>
            {admin
              ? 'Acceso exclusivo para administradores de Mimuko.'
              : 'Consulta historiales y organiza las citas que aparecerán en la agenda de cada familia.'}
          </p>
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
          } catch (e) {
            if (!admin && (e as { code?: string }).code === 'clinic/not-professional') {
              location.assign(appLink)
              return
            }
            setError(
              admin
                ? 'Acceso denegado o servicio no disponible.'
                : 'Comprueba el correo, la contraseña y la verificación de tu cuenta.',
            )
          } finally {
            setBusy(false)
          }
        }}
      >
        <h2>{admin ? 'Acceso privado' : 'Acceso profesional'}</h2>
        <p>{admin ? 'Usa tu cuenta de administración.' : 'Entra con la misma cuenta que usas en la app.'}</p>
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
        {!admin && (
          <a href={appLink}>
            <IconDevice /> Soy dueño · Abrir Mimuko
          </a>
        )}
      </form>
    </main>
  )
}
