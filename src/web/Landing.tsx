import type { ReactNode } from 'react'
import { ACCOUNT_DELETION_URL, PLAY_STORE_URL, PRIVACY_URL } from '../domain/accountDeletion'
import { IconDoc, IconPaw, IconToday } from '../ui/icons'
// Fotos de ejemplo en base64: el conector de GitHub solo sube texto UTF-8.
import lunaB64 from './assets/perro-luna.jpg.b64?raw'
import rockyB64 from './assets/perro-rocky.jpg.b64?raw'
import ninaB64 from './assets/perro-nina.jpg.b64?raw'

const luna = 'data:image/jpeg;base64,' + lunaB64.replace(/\s/g, '')
const rocky = 'data:image/jpeg;base64,' + rockyB64.replace(/\s/g, '')
const nina = 'data:image/jpeg;base64,' + ninaB64.replace(/\s/g, '')
import './landing.css'

// Portada pública de mimuko.es para veterinarios que llegan sin sesión.
// Los botones no usan anclas (#…): ese fragmento lleva los códigos de
// invitación clínica y de equipo, y no debe pisarse al navegar.
export function Landing({
  join,
  login,
  children,
}: {
  join: () => void
  login: () => void
  children: ReactNode
}) {
  const go = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <main className="lp">
      <header className="lp-header">
        <div className="lp-wrap lp-nav">
          <span className="lp-brand">
            <img src="./favicon.svg" alt="" />
            Mimuko
          </span>
          <nav aria-label="Principal">
            <button type="button" onClick={() => go('ventajas')}>
              Ventajas
            </button>
            <button type="button" onClick={() => go('ficha')}>
              Así se ve una ficha
            </button>
            <button type="button" onClick={() => go('comunidad')}>
              Comunidad
            </button>
          </nav>
          <button type="button" className="lp-btn lp-btn-ghost lp-btn-small" onClick={login}>
            Entrar
          </button>
          <button type="button" className="lp-btn lp-btn-primary lp-btn-small" onClick={join}>
            Únete gratis
          </button>
        </div>
      </header>

      <div className="lp-hero">
        <div className="lp-wrap lp-hero-grid">
          <div>
            <span className="lp-eyebrow">Para clínicas veterinarias</span>
            <h1>
              Tus pacientes, sus dueños y tu agenda, <span className="lp-hl">conectados.</span>
            </h1>
            <p className="lp-lead">
              Únete gratis a la nueva comunidad Mimuko: comparte la ficha de cada mascota con su
              dueño, mantén las citas al día y crea fichas desde una foto del pasaporte.
            </p>
            <div className="lp-cta-row">
              <button type="button" className="lp-btn lp-btn-primary" onClick={join}>
                Únete gratis a Mimuko →
              </button>
              <button type="button" className="lp-btn lp-btn-ghost" onClick={() => go('ventajas')}>
                Ver cómo funciona
              </button>
            </div>
            <div className="lp-free-note">✓ Gratis para clínicas durante el lanzamiento</div>
            <p className="lp-micro">
              Sin tarjeta. Crea tu cuenta profesional y empieza con tu primer paciente.
            </p>
            <p className="lp-micro lp-owner">
              ¿Eres dueño de una mascota?{' '}
              <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
                Descarga la app Mimuko en Google Play →
              </a>
            </p>
          </div>

          <div
            className="lp-visual"
            aria-label="Ejemplo visual de una ficha compartida, una cita y un pasaporte en Mimuko"
          >
            <div className="lp-blob" />
            <span className="lp-example">Datos de ejemplo</span>
            <article className="lp-card lp-card-main">
              <div className="lp-card-head">
                <img className="lp-avatar" src={luna} alt="Luna, golden retriever de ejemplo" />
                <div>
                  <h3>Luna</h3>
                  <p>Golden retriever · 4 años · Compartida con su dueña</p>
                </div>
                <span className="lp-tag">Sincronizada</span>
              </div>
              <div className="lp-rows">
                <div className="lp-row">
                  <b>Vacuna polivalente</b>
                  <span>Al día · vence en mar 2027</span>
                </div>
                <div className="lp-row">
                  <b>Medicación</b>
                  <span>1 comp. cada 12 h</span>
                </div>
                <div className="lp-row">
                  <b>Próxima revisión</b>
                  <span>12 ene · 10:30</span>
                </div>
              </div>
              <div className="lp-sync">↻ Clínica y dueño ven lo mismo, al momento</div>
            </article>
            <article className="lp-card lp-card-agenda">
              <div className="lp-mini">
                <img className="lp-mini-photo" src={rocky} alt="Rocky, border collie de ejemplo" />
                <div>
                  <h3>Rocky · Cita asignada</h3>
                  <p>Revisión anual, jue 18:00. La agenda de su dueño se actualiza sola.</p>
                </div>
              </div>
            </article>
            <article className="lp-card lp-card-pass">
              <div className="lp-mini">
                <img className="lp-mini-photo" src={nina} alt="Nina, perra mestiza de ejemplo" />
                <div>
                  <h3>Nina · Ficha creada</h3>
                  <p>Desde una foto de su pasaporte, en segundos.</p>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>

      <section className="lp-features" id="ventajas">
        <div className="lp-wrap">
          <div className="lp-section-head">
            <h2>Menos papeles. Más tiempo para tus pacientes.</h2>
            <p>Tres cosas que Mimuko hace por tu clínica desde el primer día.</p>
          </div>
          <div className="lp-grid3">
            <article className="lp-feature">
              <div className="lp-mini-icon"><IconPaw /></div>
              <h3>Ficha compartida y sincronizada con el dueño</h3>
              <p>
                La mascota tiene una sola ficha viva: lo que registras en la clínica lo ve el dueño
                en su móvil, sin capturas ni mensajes sueltos.
              </p>
            </article>
            <article className="lp-feature">
              <div className="lp-mini-icon"><IconToday /></div>
              <h3>Agenda que se actualiza con tus citas</h3>
              <p>
                Asignas una cita o una revisión y aparece automáticamente en la agenda del dueño.
                Menos olvidos y menos llamadas para confirmar.
              </p>
            </article>
            <article className="lp-feature">
              <div className="lp-mini-icon"><IconDoc /></div>
              <h3>Ficha automática desde foto del pasaporte</h3>
              <p>
                Haz una foto al pasaporte europeo de la mascota y Mimuko rellena la ficha por ti.
                Revisas, guardas y a atender.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="lp-detail" id="ficha">
        <div className="lp-wrap">
          <div className="lp-section-head">
            <h2>Así se ve la ficha de tu paciente</h2>
            <p>
              Todo su historial en una pantalla, igual para tu clínica y para su dueño. Datos
              ficticios de ejemplo.
            </p>
          </div>
          <article className="lp-ficha" aria-label="Ficha de ejemplo de Luna">
            <div className="lp-ficha-top">
              <div className="lp-ficha-photo">
                <img src={luna} alt="Luna, golden retriever de ejemplo" />
                <span className="lp-example">Datos de ejemplo</span>
              </div>
              <div>
                <div className="lp-ficha-head">
                  <h3>Luna</h3>
                  <p className="lp-sub">
                    Golden retriever · Hembra esterilizada · Nacida el 14 mar 2022 (4 años) · 28,4
                    kg
                  </p>
                  <div className="lp-chips">
                    <span className="lp-chip">Microchip ···4821</span>
                    <span className="lp-chip">Pasaporte europeo</span>
                    <span className="lp-chip">Compartida con su dueña</span>
                    <span className="lp-chip lp-chip-amber">Alergia: pollo</span>
                  </div>
                </div>
                <div className="lp-ficha-grid lp-ficha-grid-top">
                  <div className="lp-panel">
                    <h4>Vacunas</h4>
                    <div className="lp-rows">
                      <div className="lp-row">
                        <b>Polivalente</b>
                        <span className="lp-status">Al día · mar 2027</span>
                      </div>
                      <div className="lp-row">
                        <b>Rabia</b>
                        <span className="lp-status">Al día · jun 2027</span>
                      </div>
                      <div className="lp-row">
                        <b>Tos de las perreras</b>
                        <span className="lp-status lp-soon">Toca en feb 2027</span>
                      </div>
                    </div>
                  </div>
                  <div className="lp-panel">
                    <h4>Desparasitación</h4>
                    <div className="lp-rows">
                      <div className="lp-row">
                        <b>Interna</b>
                        <span>10 dic 2026 · próxima mar 2027</span>
                      </div>
                      <div className="lp-row">
                        <b>Externa</b>
                        <span>Pipeta mensual · al día</span>
                      </div>
                      <div className="lp-row">
                        <b>Filariosis</b>
                        <span>Test negativo · may 2026</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="lp-ficha-grid">
              <div className="lp-panel">
                <h4>Peso · últimos 12 meses</h4>
                <svg
                  className="lp-chart"
                  viewBox="0 0 520 220"
                  role="img"
                  aria-label="Gráfica de peso de Luna: de 26,8 a 28,4 kilos en doce meses"
                >
                  <defs>
                    <linearGradient id="lp-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#20a37e" stopOpacity=".28" />
                      <stop offset="1" stopColor="#20a37e" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <g stroke="#d7e9e1">
                    <path d="M48 30H500M48 80H500M48 130H500M48 180H500" />
                  </g>
                  <g fill="#52706f" fontSize="13" fontWeight="700">
                    <text x="6" y="35">30</text>
                    <text x="6" y="85">29</text>
                    <text x="6" y="135">28</text>
                    <text x="6" y="185">27 kg</text>
                  </g>
                  <path
                    d="M60 168 L132 150 L204 158 L276 122 L348 128 L420 96 L492 82 L492 190 L60 190 Z"
                    fill="url(#lp-fill)"
                  />
                  <path
                    d="M60 168 L132 150 L204 158 L276 122 L348 128 L420 96 L492 82"
                    fill="none"
                    stroke="#0b8a6d"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <g fill="#fff" stroke="#0b8a6d" strokeWidth="3.5">
                    <circle cx="60" cy="168" r="6" />
                    <circle cx="132" cy="150" r="6" />
                    <circle cx="204" cy="158" r="6" />
                    <circle cx="276" cy="122" r="6" />
                    <circle cx="348" cy="128" r="6" />
                    <circle cx="420" cy="96" r="6" />
                    <circle cx="492" cy="82" r="7" />
                  </g>
                  <g fill="#52706f" fontSize="13" fontWeight="700" textAnchor="middle">
                    <text x="60" y="212">ene</text>
                    <text x="132" y="212">mar</text>
                    <text x="204" y="212">may</text>
                    <text x="276" y="212">jul</text>
                    <text x="348" y="212">sep</text>
                    <text x="420" y="212">nov</text>
                    <text x="492" y="212">dic</text>
                  </g>
                  <text x="492" y="62" fill="#003c3e" fontSize="17" fontWeight="900" textAnchor="end">
                    28,4 kg
                  </text>
                </svg>
                <p className="lp-panel-note">Condición corporal 5/9 · ideal para su edad y raza.</p>
              </div>
              <div className="lp-panel">
                <h4>Medicación actual</h4>
                <div className="lp-rows">
                  <div className="lp-row">
                    <b>Condroprotector</b>
                    <span>1 comp. cada 24 h · con la comida</span>
                  </div>
                  <div className="lp-row">
                    <b>Omega 3</b>
                    <span>1 cápsula cada 24 h</span>
                  </div>
                  <div className="lp-row">
                    <b>Recordatorio</b>
                    <span className="lp-status">Activo en el móvil de su dueña</span>
                  </div>
                </div>
              </div>
              <div className="lp-panel lp-wide">
                <h4>Historial reciente</h4>
                <ul className="lp-timeline">
                  <li>
                    <time>10 dic 2026</time>
                    <span className="lp-dot" />
                    <div>
                      <b>Desparasitación interna y revisión de piel</b>
                      <span>
                        Sin parásitos. Dermatitis leve en pata trasera, mejorando con champú
                        medicado.
                      </span>
                    </div>
                  </li>
                  <li>
                    <time>18 oct 2026</time>
                    <span className="lp-dot" />
                    <div>
                      <b>Limpieza dental</b>
                      <span>Sarro moderado retirado. Encías sanas, sin extracciones.</span>
                    </div>
                  </li>
                  <li>
                    <time>02 jun 2026</time>
                    <span className="lp-dot" />
                    <div>
                      <b>Vacuna de la rabia y test de filariosis</b>
                      <span>Test negativo. Próxima vacuna en junio de 2027.</span>
                    </div>
                  </li>
                  <li>
                    <time>14 mar 2026</time>
                    <span className="lp-dot" />
                    <div>
                      <b>Vacuna polivalente y analítica anual</b>
                      <span>Valores dentro de rango. Peso 27,6 kg.</span>
                    </div>
                  </li>
                </ul>
              </div>
              <div className="lp-next-visit lp-wide">
                <div className="lp-date">
                  <small>ene</small>12
                </div>
                <div>
                  <b>Próxima cita: revisión de piel, lunes 12 ene a las 10:30</b>
                  <span>Ya está en la agenda de su dueña, sin llamadas ni mensajes.</span>
                </div>
                <span className="lp-tag lp-tag-light">Sincronizada</span>
              </div>
            </div>
          </article>
          <p className="lp-ficha-note">
            Ficha ficticia de ejemplo. En Mimuko, cada clínica y cada dueño ven solo las mascotas
            que comparten.
          </p>
        </div>
      </section>

      <section className="lp-community" id="comunidad">
        <div className="lp-wrap lp-community-grid">
          <div>
            <span className="lp-eyebrow">La comunidad Mimuko</span>
            <h2 className="lp-community-title">
              Tu clínica, en el directorio que consultan los dueños
            </h2>
            <p>
              Al unirte, tu clínica forma parte de la comunidad Mimuko y puede aparecer en el
              directorio de clínicas de la app, para que los dueños te encuentren y compartan
              contigo la ficha de su mascota.
            </p>
            <ul className="lp-checks">
              <li>✓ Presencia en el directorio de clínicas Mimuko</li>
              <li>✓ Pacientes que llegan con su historial ya en el móvil</li>
              <li>✓ Gratis para clínicas durante el lanzamiento</li>
            </ul>
          </div>
          <div className="lp-directory" aria-label="Ejemplo del directorio de clínicas">
            <div className="lp-directory-head">
              <h3>Directorio de clínicas</h3>
              <span className="lp-tag">Ejemplo</span>
            </div>
            <div className="lp-clinic">
              <div className="lp-clinic-badge">
                <img src="./favicon.svg" alt="" />
              </div>
              <div>
                <b>Tu clínica aquí</b>
                <span>Aparece cuando te unes a Mimuko</span>
              </div>
              <button type="button" className="lp-join" onClick={join}>
                Únete gratis →
              </button>
            </div>
            <div className="lp-clinic">
              <div className="lp-clinic-badge">
                <img src="./favicon.svg" alt="" />
              </div>
              <div>
                <b>Clínicas de tu zona</b>
                <span>Los dueños las encuentran en la app</span>
              </div>
            </div>
            <div className="lp-clinic">
              <div className="lp-clinic-badge">
                <img src="./favicon.svg" alt="" />
              </div>
              <div>
                <b>Dueños con Mimuko</b>
                <span>Comparten la ficha con su veterinario</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-join-section" id="unete">
        <div className="lp-wrap">
          <div className="lp-final">
            <img src="./favicon.svg" alt="" />
            <h2>Únete gratis a la nueva comunidad Mimuko</h2>
            <p>
              Crea la cuenta de tu clínica, añade tu primer paciente y comparte su ficha con el
              dueño en minutos.
            </p>
            <button type="button" className="lp-btn lp-btn-white" onClick={join}>
              Crear cuenta de clínica gratis
            </button>
            <div className="lp-final-note">
              Gratis para clínicas durante el lanzamiento · Sin tarjeta
            </div>
          </div>
          {children}
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-wrap lp-foot">
          <span className="lp-brand lp-brand-small">
            <img src="./favicon.svg" alt="" />
            Mimuko
          </span>
          <span>Un toque para registrar. Cinco segundos para enseñárselo al veterinario.</span>
          <span className="lp-foot-links">
            <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
              App para dueños
            </a>
            <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
              Privacidad
            </a>
            <a href={ACCOUNT_DELETION_URL} target="_blank" rel="noopener noreferrer">
              Eliminar mi cuenta
            </a>
          </span>
        </div>
      </footer>
    </main>
  )
}
