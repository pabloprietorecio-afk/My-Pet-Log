import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useEventTypes, useEvents, usePet, usePets } from '../data/hooks'
import { ageShort, formatNumber } from '../domain/time'
import { speciesLabel } from '../domain/eventTypes'
import { Avatar, Sheet, useToast } from './components'
import { IconBack, IconBulb, IconChart, IconDoc, IconDown, IconGear, IconList, IconNext, IconPill, IconMic, IconPlus, IconToday, IconWallet } from './icons'
import { VoiceSheet } from './VoiceSheet'
import { rememberPet } from './nav'
import { Backdrop, type Scene } from './art/Backdrop'
import { SettingIcon } from './art/TypeIcon'
import { tl } from '../i18n'

const TABS = [
  { to: 'hoy', label: tl('Hoy'), Icon: IconToday },
  { to: 'historial', label: tl('Historial'), Icon: IconList },
  { to: 'medicacion', label: tl('Medicación'), Icon: IconPill },
  { to: 'graficas', label: tl('Gráficas'), Icon: IconChart },
  { to: 'informe', label: tl('Informe'), Icon: IconDoc },
]

const SCENE: Record<string, Scene> = {
  hoy: 'today',
  historial: 'history',
  medicacion: 'meds',
  graficas: 'charts',
  informe: 'report',
  ficha: 'form',
  botones: 'form',
  consejos: 'history',
  gastos: 'history',
  agenda: 'history',
}

/** Subpantallas de detalle: cabecera con «volver» y sin navegación inferior. */
const SUB: Record<string, string> = {
  ficha: tl('Ficha'),
  botones: tl('Personalizar botones'),
  consejos: tl('Consejos'),
  gastos: tl('Gastos'),
  agenda: tl('Agenda'),
}

export function PetShell() {
  const { petId } = useParams()
  const pet = usePet(petId)
  const pets = usePets()
  const nav = useNavigate()
  const toast = useToast()
  const loc = useLocation()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => toast.hide(), [loc.pathname])
  const [switcher, setSwitcher] = useState(false)
  const [voice, setVoice] = useState(false)
  const [voiceHelp, setVoiceHelp] = useState(false)
  // petlog://voz, el widget y el atajo abren la app con ?voz=1 (la ventana flotante, con ?voz=ayuda para ver las frases)
  useEffect(() => {
    const q = new URLSearchParams(loc.search)
    if (q.has('voz')) {
      setVoiceHelp(q.get('voz') === 'ayuda')
      setVoice(true)
      nav(loc.pathname, { replace: true })
    }
  }, [loc.search]) // eslint-disable-line react-hooks/exhaustive-deps
  const types = useEventTypes(petId)
  const weightType = types?.find((t) => t.key === 'weight')
  const events = useEvents(petId)
  useEffect(() => {
    if (petId) rememberPet(petId)
  }, [petId])

  if (pet === undefined) return null
  if (pet === null) return <Navigate to="/" replace />

  const last = weightType
    ? [...(events ?? [])].filter((e) => e.typeId === weightType.id && e.value !== undefined).sort((a, b) => b.at.localeCompare(a.at))[0]
    : undefined
  const meta = [speciesLabel(pet.species), ageShort(pet.birthDate, new Date()), last ? `${formatNumber(last.value!)} ${last.unit ?? weightType?.unit ?? 'kg'}` : undefined]
    .filter(Boolean)
    .join(' · ')
  const seg = loc.pathname.split('/').pop() ?? ''
  const sub = SUB[seg]
  const scene: Scene = SCENE[seg] ?? 'today'
  const go = (to: string) => {
    setSwitcher(false)
    nav(to)
  }

  return (
    <div className="app">
      <Backdrop scene={scene} />
      {sub ? (
        <header className="topbar">
          <Link className="icon-btn" to="hoy" replace aria-label={tl('Volver')}>
            <IconBack />
          </Link>
          <h1>{seg === 'ficha' ? tl('Ficha de {0}', pet.name) : seg === 'consejos' ? tl('Consejos para {0}', pet.name) : seg === 'gastos' ? tl('Gastos de {0}', pet.name) : sub}</h1>
        </header>
      ) : (
        <header className="topbar">
          <button className="who" onClick={() => setSwitcher(true)} aria-label={tl('{0}, {1}. Cambiar de mascota o editar su ficha', pet.name, meta)}>
            <Avatar pet={pet} />
            <span className="txt">
              <h1>
                <span className="name">{pet.name}</span>
                <IconDown />
              </h1>
              <span className="meta">{meta}</span>
            </span>
          </button>
          <button className="icon-btn mic" onClick={() => setVoice(true)} aria-label={tl('Anotar por voz')}>
            <IconMic />
          </button>
          <Link className="icon-btn" to="gastos" aria-label={tl('Gastos de {0}', pet.name)}>
            <IconWallet />
          </Link>
          <Link className="icon-btn opt" to="consejos" aria-label={tl('Consejos para {0}', pet.name)}>
            <IconBulb />
          </Link>
          <Link className="icon-btn" to="/ajustes" aria-label={tl('Ajustes')}>
            <IconGear />
          </Link>
        </header>
      )}
      <main className="screen">
        <Outlet context={{ pet }} />
      </main>
      {voice && <VoiceSheet petId={pet.id} petName={pet.name} startInHelp={voiceHelp} onClose={() => { setVoice(false); setVoiceHelp(false) }} />}
      {!sub && (
        <div className="tabbar">
          <nav aria-label={tl('Secciones')}>
            {TABS.map(({ to, label, Icon }) => (
              <NavLink key={to} to={to} className="tab" replace>
                <span className="ic">
                  <Icon />
                </span>
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      )}
      {switcher && (
        <Sheet title={tl('Mascotas')} onClose={() => setSwitcher(false)}>
          <div className="list">
            {(pets ?? []).map((p) => (
              <button key={p.id} className="list-item" onClick={() => go(`/pet/${p.id}/hoy`)} aria-current={p.id === pet.id}>
                <Avatar pet={p} />
                <span className="txt">
                  <b>{p.name}</b>
                  <small>{speciesLabel(p.species)}</small>
                </span>
                {p.id === pet.id ? <span className="badge due">{tl('Actual')}</span> : <IconNext />}
              </button>
            ))}
          </div>
          <div className="list">
            <button className="list-item" onClick={() => go(`/pet/${pet.id}/ficha`)}>
              <span className="ico" aria-hidden="true">
                <SettingIcon name="card" />
              </span>
              <span className="txt">
                <b>{tl('Ficha de')}{' '}{pet.name}</b>
                <small>{tl('Datos, salud y veterinario')}</small>
              </span>
              <IconNext />
            </button>
            <button className="list-item" onClick={() => go(`/pet/${pet.id}/agenda`)}><span className="ico"><IconToday/></span><span className="txt"><b>{tl('Agenda')}</b><small>{tl('Archivo sanitario')}</small></span><IconNext/></button>
            <button className="list-item" onClick={() => go(`/consulta/${pet.id}`)}><span className="ico"><IconDoc/></span><span className="txt"><b>{tl('Modo consulta veterinaria')}</b></span><IconNext/></button>
            <button className="list-item" onClick={() => go(`/pet/${pet.id}/gastos`)}>
              <span className="ico" aria-hidden="true">
                <SettingIcon name="wallet" />
              </span>
              <span className="txt">
                <b>{tl('Gastos y facturas')}</b>
                <small>{tl('Veterinario, comida, seguro… con sus facturas')}</small>
              </span>
              <IconNext />
            </button>
            <button className="list-item narrow-only" onClick={() => go(`/pet/${pet.id}/consejos`)}>
              <span className="ico" aria-hidden="true">
                <SettingIcon name="tips" />
              </span>
              <span className="txt">
                <b>{tl('Consejos para {0}', pet.name)}</b>
                <small>{tl('Comida, higiene, actividad, hogar y salud')}</small>
              </span>
              <IconNext />
            </button>
            <button className="list-item" onClick={() => go(`/pet/${pet.id}/botones`)}>
              <span className="ico" aria-hidden="true">
                <SettingIcon name="sliders" />
              </span>
              <span className="txt">
                <b>{tl('Personalizar botones')}</b>
                <small>{tl('Ordenar, ocultar o crear los tuyos')}</small>
              </span>
              <IconNext />
            </button>
          </div>
          <button className="btn tonal block" onClick={() => go('/nueva')}>
            <IconPlus />
            {tl('Añadir mascota')}
          </button>
        </Sheet>
      )}
    </div>
  )
}
