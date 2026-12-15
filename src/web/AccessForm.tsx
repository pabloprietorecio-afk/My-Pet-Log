import { ACCOUNT_DELETION_URL, PRIVACY_URL } from '../domain/accountDeletion'
import { useRef, useState } from 'react'
import type { ClinicalAccess, VetIdentity } from '../clinic/access'
import { professionalAlias } from '../clinic/alias'
import { Archive } from './archive'
import { Brand } from './shared'
import { Preview } from './Preview'
import { Landing } from './Landing'
import { isNative } from '../platform/files'
import { invitationCode } from '../clinic/invite'

const titles = {
  login: 'Acceso profesional',
  signup: 'Crear cuenta profesional',
  profile: 'Completar perfil',
  reset: 'Recuperar contraseña',
  recover: 'Recuperar archivo',
}
type Step = keyof typeof titles
export function AccessForm({
  access,
  enter,
}: {
  access: ClinicalAccess
  enter: (user: VetIdentity, archive: Archive) => void
}) {
  // Con código de invitación o de equipo en el fragmento, o dentro de la app,
  // se muestra directamente el acceso de siempre: la portada es para la web.
  // En la portada, el formulario nace en registro: quien llega de «Únete
  // gratis» ve crear la cuenta como acción principal, no iniciar sesión.
  const directAccess =
    isNative() ||
    /^#equipo=[0-9]{6}$/.test(location.hash) ||
    !!invitationCode(location.hash.slice(1))
  const [step, setStep] = useState<Step>(directAccess ? 'login' : 'signup'),
    [email, setEmail] = useState(''),
    [busy, setBusy] = useState(false)
  const [error, setError] = useState(''),
    [message, setMessage] = useState('')
  function go(next: Step, notice = '') {
    setStep(next)
    setMessage(notice)
    setError('')
  }
  const formRef = useRef<HTMLDivElement>(null)
  function openForm(next: Step) {
    go(next)
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    )
  }
  async function submit(form: HTMLFormElement, resend = false) {
    if (busy) return
    const values = new FormData(form),
      value = (k: string) => String(values.get(k) ?? '').trim()
    const password = String(values.get('password') ?? '')
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (step === 'signup') {
        if (password !== values.get('confirm')) {
          setError('Las contraseñas no coinciden.')
          return
        }
        await access.registerProfessional(email, password)
        go(
          'profile',
          'Busca el correo de Mimuko, también en spam. Sigue el enlace y vuelve aquí para terminar el alta. Para reenviarlo basta con introducir tu contraseña.',
        )
        return
      }
      if (step === 'reset') {
        await access.resetPassword(email)
        go('login', 'Si hay una cuenta con ese correo, recibirás un enlace para cambiar la contraseña.')
        return
      }
      if (resend) {
        if (!email || !password) {
          setError('Introduce tu correo y contraseña.')
          return
        }
        await access.resendProfessionalVerification(email, password)
        setMessage(
          'Si tu correo sigue pendiente de verificación, busca el nuevo enlace de Mimuko en tu bandeja de entrada o en spam.',
        )
        return
      }
      if (step === 'profile') {
        if (!value('name') || !value('clinic')) {
          setError('Completa tu nombre y el de la clínica.')
          return
        }
        await access.claimAlias(
          email,
          password,
          professionalAlias(value('alias')),
          value('name'),
          value('clinic'),
        )
      }
      const user = await access.login(email, password)
      const archive = await Archive.unlock(user, password, value('recovery'))
      enter(user, archive)
    } catch (e) {
      await access.logout().catch(() => {})
      const code = (e as { code?: string }).code,
        msg = (e as Error).message
      if (code === 'clinic/not-professional') {
        go(
          'profile',
          'Este correo aún no tiene perfil profesional. Si trabajas en una clínica, completa tus datos para acceder desde aquí.',
        )
        return
      }
      if (msg === 'recovery') {
        go('recover', 'Introduce la clave de recuperación que guardaste en los ajustes de tu clínica.')
        return
      }
      const errors: Record<string, string> = {
        'auth/email-already-in-use': 'Ya existe esa cuenta. Inicia sesión o termina de completar el perfil.',
        'auth/weak-password': 'Elige una contraseña más segura.',
        'auth/invalid-credential': 'Revisa el correo y la contraseña.',
        'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.',
        'auth/network-request-failed': 'Comprueba la conexión e inténtalo de nuevo.',
      }
      setError(
        errors[code ?? ''] ??
          (step === 'profile' && /^(Abre el enlace|Ese alias|Elige una palabra)/.test(msg)
            ? msg
            : 'No se pudo completar el acceso. Comprueba tu correo y su verificación.'),
      )
    } finally {
      setBusy(false)
    }
  }
  const form = (
        <form
          key={step}
          onSubmit={(e) => {
            e.preventDefault()
            void submit(e.currentTarget)
          }}
        >
          <h2>{titles[step]}</h2>
          <small>Firebase gestiona tu cuenta, el equipo y las fichas compartidas. <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Privacidad y servicios opcionales</a> · <a href={ACCOUNT_DELETION_URL} target="_blank" rel="noopener noreferrer">Solicitar la eliminación de mi cuenta</a></small>
          {step === 'login' && <p>Usa tu cuenta de Mimuko o registra tu clínica aquí.</p>}
          {step === 'signup' && (
            <p>1 de 2 · Regístrate con tu correo profesional. Te enviaremos un enlace de verificación.</p>
          )}
          {step === 'profile' && (
            <p>
              2 de 2 · Las familias podrán buscarte por nombre, clínica o alias. Estos datos serán visibles en
              el directorio.
            </p>
          )}
          {step === 'reset' && (
            <p>
              Necesitarás tu clave de recuperación para abrir el archivo cifrado tras cambiar la contraseña.
              Si tienes otra sesión abierta, guárdala desde los ajustes antes de continuar.
            </p>
          )}
          {message && <p role="status">{message}</p>}
          <label>
            Correo electrónico
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {step !== 'reset' && (
            <label>
              Contraseña
              <input
                name="password"
                type="password"
                minLength={step === 'signup' ? 8 : undefined}
                placeholder={step === 'signup' ? 'Mínimo 8 caracteres' : undefined}
                autoComplete={step === 'signup' ? 'new-password' : 'current-password'}
                required
              />
            </label>
          )}
          {step === 'signup' && (
            <label>
              Repetir contraseña
              <input name="confirm" type="password" autoComplete="new-password" required />
            </label>
          )}
          {step === 'recover' && (
            <label>
              Clave de recuperación
              <input name="recovery" type="password" required autoComplete="off" />
            </label>
          )}
          {step === 'profile' && (
            <>
              <label>
                Nombre y apellidos
                <input name="name" required maxLength={120} />
              </label>
              <label>
                Nombre de la clínica
                <input name="clinic" required maxLength={120} />
              </label>
              <label>
                Alias profesional
                <input name="alias" placeholder="Ej. ana-veterinaria" required minLength={3} maxLength={64} />
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy
              ? 'Un momento…'
              : step === 'login'
                ? 'Iniciar sesión'
                : step === 'signup'
                  ? 'Enviar verificación'
                  : step === 'profile'
                    ? 'Guardar y entrar'
                    : step === 'reset'
                      ? 'Enviar enlace'
                      : 'Recuperar archivo'}
          </button>
          {step === 'login' ? (
            <>
              <button type="button" disabled={busy} onClick={() => go('signup')}>
                Crear cuenta profesional
              </button>
              <div className="access-links">
                <button type="button" disabled={busy} onClick={() => go('profile')}>
                  ¿Ya verificaste tu correo? Completa tu perfil
                </button>
                <button type="button" disabled={busy} onClick={() => go('reset')}>
                  Olvidé mi contraseña
                </button>
              </div>
            </>
          ) : (
            <>
              {step === 'profile' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={(e) => void submit(e.currentTarget.form!, true)}
                >
                  Reenviar verificación
                </button>
              )}
              <button type="button" disabled={busy} onClick={() => go('login')}>
                {step === 'signup' ? 'Ya tengo cuenta: iniciar sesión' : 'Volver al acceso'}
              </button>
            </>
          )}
        </form>
  )
  if (!directAccess)
    return (
      <Landing join={() => openForm('signup')} login={() => openForm('login')}>
        <div className="lp-access" ref={formRef}>
          {form}
        </div>
      </Landing>
    )
  return (
    <main className="portal">
      <header>
        <Brand label="Profesional" />
        <button
          disabled={busy}
          onClick={() => {
            go('login')
            document.querySelector('form')?.scrollIntoView({ block: 'center' })
          }}
        >
          Acceso a la clínica
        </button>
      </header>
      <div className="landing">
        <div className="intro">
          <h1>
            Tu consulta veterinaria,
            <br /> en un solo lugar.
          </h1>
          <p>
            Gestiona tu clínica desde la web o instala la app de Mimuko en tu móvil. Las fichas compartidas y
            sus citas se sincronizan automáticamente entre la web y la app.
          </p>
          <Preview />
        </div>
        {form}
      </div>
    </main>
  )
}
