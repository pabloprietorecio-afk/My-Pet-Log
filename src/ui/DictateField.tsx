import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { cancelListening, listen, stopListening, voiceAvailable, VoiceError } from '../platform/voice'
import { locale, tl } from '../i18n'
import { IconMic } from './icons'
import { VoiceWave, type VoiceWaveHandle } from './VoiceWave'

let canDictate: Promise<boolean> | null = null
const dictationAvailable = () => (canDictate ??= voiceAvailable().then((a) => a.recognition))

interface Props {
  name?:string
  required?:boolean
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>
  id?: string
  autoComplete?: string
  inputMode?: "tel" | "decimal"
  className?: string
  "aria-label"?: string
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>
  value: string
  onChange: (v: string) => void
  multiline?: boolean
  rows?: number
  style?: CSSProperties
  placeholder?: string
  autoFocus?: boolean
  maxLength?: number
  /** Ocupa el alto que quede (formularios sin scroll). */
  grow?: boolean
}

/**
 * Campo de nota con dictado: el micro de la derecha escribe lo que dices (en el idioma de la app) detrás de lo que ya
 * hubiera. Mientras escucha, la onda sigue tu voz dentro del campo; con texto, se encoge junto al botón.
 */
export function DictateField({ name,required,inputProps, id, value, onChange, multiline, rows, style, placeholder, autoFocus, maxLength, grow, autoComplete, inputMode, className = "input", onKeyDown, "aria-label": ariaLabel }: Props) {
  const [ok, setOk] = useState(false)
  const [on, setOn] = useState(false)
  const [error, setError] = useState('')
  const wave = useRef<VoiceWaveHandle>(null)
  const alive = useRef(true)
  const listening = useRef(false)

  useEffect(() => {
    alive.current = true
    void dictationAvailable().then((a) => alive.current && setOk(a))
    return () => {
      alive.current = false
      if (listening.current) void cancelListening()
    }
  }, [])

  const start = async () => {
    setError('')
    const base = value.trimEnd()
    const join = (t: string) => {
      const s = t.trim()
      if (!s) return base
      const cap = !base || /[.!?]$/.test(base)
      const piece = cap ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s
      const out = base ? `${base} ${piece}` : piece
      return maxLength ? out.slice(0, maxLength) : out
    }
    listening.current = true
    setOn(true)
    try {
      const text = await listen({
        lang: locale(),
        onPartial: (t) => alive.current && onChange(join(t)),
        onLevel: (l) => wave.current?.push(l),
      })
      if (!alive.current) return
      onChange(join(text))
      if (!text.trim()) setError(tl('No te he oído. Toca el micro y habla.'))
    } catch (e) {
      if (!alive.current) return
      const code = e instanceof VoiceError ? e.code : 'other'
      if (code !== 'cancelled')
        setError(
          code === 'permission'
            ? tl('Mimuko necesita permiso para usar el micrófono.')
            : code === 'network'
              ? tl('El dictado necesita conexión en este teléfono.')
              : tl('No se pudo usar el dictado.'),
        )
    } finally {
      listening.current = false
      if (alive.current) {
        wave.current?.settle()
        setOn(false)
      }
    }
  }

  const common = {
    name,required,
    id,
    autoComplete, inputMode, "aria-label": ariaLabel,
    className: `${className}${grow ? ' grow' : ''}${ok ? ' with-mic' : ''}`,
    value,
    placeholder: on && !value ? '' : placeholder,
    autoFocus,
    maxLength,
    style,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  }
  return (
    <>
      <div className={`dictate${on ? ' on' : ''}${multiline ? ' multi' : ''}${grow ? ' grow' : ''}`}>
        {multiline ? <textarea {...common} rows={rows} /> : <input {...common} onKeyDown={onKeyDown} {...inputProps} />}
        {on && <VoiceWave ref={wave} compact={!!value} className="dictate-wave" />}
        {ok && (
          <button
            type="button"
            className="dictate-mic"
            aria-pressed={on}
            aria-label={on ? tl('Parar el dictado') : tl('Dictar por voz')}
            onClick={() => (on ? void stopListening() : void start())}
          >
            {on ? <span className="dictate-stop" aria-hidden="true" /> : <IconMic />}
          </button>
        )}
      </div>
      {error && (
        <p className="dictate-hint err" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
