import { useLayoutEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { tl } from '../i18n'
import { enterScreen, watchScreens } from '../monetize/ads'
import { IconGear, IconNext, IconStethoscope } from './icons'
import { IconLayer } from './art/AppIconArt'
import { PetIllustration } from './art/pets'
import './profiles.css'

const key = 'mimuko-profile'
let current = ''
export function profile() {
  try {
    return current || localStorage.getItem(key)
  } catch {
    return current
  }
}
function remember(value: string) {
  current = value
  try {
    localStorage.setItem(key, value)
  } catch {
    /* session only */
  }
}

export function ScreenPolicy() {
  const { pathname } = useLocation()
  useLayoutEffect(watchScreens, [])
  useLayoutEffect(() => {
    if (pathname.startsWith('/profesional')) remember('clinic')
    else if (/^\/(pet\/|nueva|compartir|consulta\/|salud\/|accesos\/|ajustes|premium)/.test(pathname)) remember('owner')
    enterScreen(pathname)
  }, [pathname])
  return null
}

export function Profiles() {
  return (
    <main className="app profiles">
      <div className="profile-content">
        <span className="profile-mark">
          <IconLayer layer="full" />
        </span>
        <h1>Mimuko</h1>
        <p>{tl('Elige tu perfil')}</p>
        <Link replace className="profile-choice" onClick={() => remember('owner')} to="/dueno">
          <span className="profile-icon" aria-hidden="true">
            <PetIllustration species="dog" />
          </span>
          <span>
            <strong>{tl('Soy dueño de una mascota')}</strong>
            <small>{tl('Diario, citas y salud de tus mascotas')}</small>
          </span>
          <IconNext />
        </Link>
        <Link replace className="profile-choice clinic-choice" to="/profesional">
          <span className="profile-icon">
            <IconStethoscope />
          </span>
          <span>
            <strong>{tl('Soy profesional veterinario')}</strong>
            <small>{tl('Pacientes, agenda y gestión clínica')}</small>
          </span>
          <IconNext />
        </Link>
        <div className="profile-note">
          <IconGear />
          {tl('Puedes cambiar de perfil en Ajustes.')}
        </div>
      </div>
    </main>
  )
}
