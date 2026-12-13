import { styles, type Subject } from '../domain/portraits'
import { tl } from '../i18n'
import { Portrait } from './art/Portrait'
import './portraits.css'

export function PortraitPicker({ pet, choose }: { pet: Subject; choose: (id?: string) => void }) {
  return (
    <div className="portrait-picker" role="group" aria-label={tl('Icono')}>
      <button type="button" className="automatic" aria-pressed={!pet.avatarStyle} onClick={() => choose()}>
        <Portrait pet={{ ...pet, avatarStyle: undefined }} />
        {tl('Automático')}
      </button>
      {styles[pet.species].map((id, i) => (
        <button
          type="button"
          key={id}
          aria-label={tl('Icono {0}', String(i + 1))}
          aria-pressed={pet.avatarStyle === id}
          onClick={() => choose(id)}
        >
          <Portrait pet={{ ...pet, avatarStyle: id }} />
        </button>
      ))}
    </div>
  )
}
export function PortraitChoice({ pet, choose }: { pet: Subject; choose: (id?: string) => void }) {
  return (
    <details className="portrait-choice">
      <summary>
        <span>
          <Portrait pet={pet} />
          {tl('Icono')}
          {!pet.avatarStyle && ' · ' + tl('Automático')}
        </span>
      </summary>
      <input type="hidden" name="avatarStyle" value={pet.avatarStyle ?? ''} />
      <PortraitPicker pet={pet} choose={choose} />
    </details>
  )
}
