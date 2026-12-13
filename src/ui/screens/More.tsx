import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { usePets } from '../../data/hooks'
import { speciesLabel } from '../../domain/eventTypes'
import type { Pet } from '../../domain/types'
import { Avatar, Sheet } from '../components'
import { IconChart, IconNext, IconPaw, IconPlus, IconStethoscope, IconToday } from '../icons'
import { SettingIcon } from '../art/TypeIcon'
import { TypeArt } from '../art/TypeArt'
import { tl } from '../../i18n'

/**
 * «Más»: todo lo que no es de uso diario, agrupado por intención
 * (Salud / Veterinario / Mascota) con los iconos de siempre.
 * Las pantallas de destino no cambian; solo cambia dónde vive cada entrada.
 */
export function More() {
  const { pet } = useOutletContext<{ pet: Pet }>()
  const pets = usePets()
  const nav = useNavigate()
  const [switcher, setSwitcher] = useState(false)

  const row = (to: string, ico: ReactNode, title: string, sub: string) => (
    <Link key={to} className="list-item" to={to}>
      <span className="ico" aria-hidden="true">{ico}</span>
      <span className="txt">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <IconNext />
    </Link>
  )

  return (
    <div className="health-scroll more">
      <h2 className="sec-title">{tl('Salud')}</h2>
      <div className="list">
        {row('../agenda', <IconToday />, tl('Agenda'), tl('Vacunas, citas y documentos'))}
        {row(`/salud/${pet.id}`, <TypeArt k="mood" />, tl('Historia clínica'), tl('Patologías, alergias y urgencias'))}
        {row('../graficas', <IconChart />, tl('Gráficas'), tl('Peso y evolución en el tiempo'))}
        {row('../consejos', <SettingIcon name="tips" />, tl('Consejos para {0}', pet.name), tl('Comida, higiene, actividad, hogar y salud'))}
      </div>

      <h2 className="sec-title">{tl('Veterinario')}</h2>
      <div className="list">
        {row(`/consulta/${pet.id}`, <IconStethoscope />, tl('Compartir con el veterinario'), tl('Consulta, informe PDF y acceso'))}
        {row('../gastos', <SettingIcon name="wallet" />, tl('Gastos y facturas'), tl('Veterinario, comida, seguro… con sus facturas'))}
      </div>

      <h2 className="sec-title">{tl('Mascota')}</h2>
      <div className="list">
        {row('../ficha', <SettingIcon name="card" />, `${tl('Ficha de')} ${pet.name}`, tl('Datos, salud y veterinario'))}
        {row('../botones', <SettingIcon name="sliders" />, tl('Personalizar botones'), tl('Ordenar, ocultar o crear los tuyos'))}
        <button className="list-item" onClick={() => setSwitcher(true)}>
          <span className="ico" aria-hidden="true"><IconPaw /></span>
          <span className="txt">
            <b>{tl('Cambiar o añadir mascota')}</b>
            <small>{pet.name} · {tl('Actual')}</small>
          </span>
          <IconNext />
        </button>
      </div>

      {switcher && (
        <Sheet title={tl('Mascotas')} onClose={() => setSwitcher(false)}>
          <div className="list">
            {(pets ?? []).map((p) => (
              <button
                key={p.id}
                className="list-item"
                onClick={() => { setSwitcher(false); nav(`/pet/${p.id}/hoy`) }}
                aria-current={p.id === pet.id}
              >
                <Avatar pet={p} />
                <span className="txt">
                  <b>{p.name}</b>
                  <small>{speciesLabel(p.species, p.speciesName)}</small>
                </span>
                {p.id === pet.id ? <span className="badge due">{tl('Actual')}</span> : <IconNext />}
              </button>
            ))}
          </div>
          <button className="btn tonal block" onClick={() => { setSwitcher(false); nav('/nueva') }}>
            <IconPlus />
            {tl('Añadir mascota')}
          </button>
        </Sheet>
      )}
    </div>
  )
}
