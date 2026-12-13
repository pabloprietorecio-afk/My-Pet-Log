import { useState } from 'react'
import { IconToday, IconPaw, IconLink } from '../ui/icons'
import { PetIllustration } from '../ui/art/pets'

const pages = [
  {
    title: 'Agenda',
    icon: IconToday,
    caption: 'Organiza las visitas de la semana y consulta la jornada de un vistazo.',
  },
  {
    title: 'Pacientes',
    icon: IconPaw,
    caption: 'Busca por nombre, teléfono, tratamiento o motivo de consulta.',
  },
  {
    title: 'Historial',
    icon: IconLink,
    caption: 'Registra la exploración, el diagnóstico y el seguimiento en la ficha del paciente.',
  },
]
const example = [
  ['09:00', 'Luna', 'Ana Ruiz', 'Revisión anual', 'Exploración general'],
  ['10:15', 'Simba', 'Luis Díaz', 'Vacunación', 'Control de peso'],
  ['11:30', 'Bruno', 'Eva Gil', 'Seguimiento', 'Revisión de la herida'],
]
export function Preview() {
  const [tab, select] = useState(0)
  return (
    <section className="preview" aria-label="Ejemplo de uso">
      <div className="line">
        <strong>Clínica del Parque</strong>
        <small>Datos de ejemplo</small>
      </div>
      <div className="samples">
        {pages.map(({ title, icon: Icon }, i) => (
          <button type="button" key={title} aria-pressed={i === tab} onClick={() => select(i)}>
            <Icon />
            {title}
          </button>
        ))}
      </div>
      {example.map(([hour, name, owner, reason, note], i) => (
        <div className="sample" key={name}>
          {tab === 0 && <time>{hour}</time>}
          <span className="avatar">
            <PetIllustration species={i === 1 ? 'cat' : 'dog'} />
          </span>
          <b>{name}</b>
          <span>{[reason, owner, note][tab]}</span>
        </div>
      ))}
      <p aria-live="polite">{pages[tab].caption}</p>
    </section>
  )
}
