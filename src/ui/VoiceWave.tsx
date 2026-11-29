import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react'

/**
 * La onda del dictado (igual que en A Chess Way): barras que siguen el volumen real de la voz. La última medida
 * sale del centro y las anteriores se van hacia los lados. Sin voz (nivel 0) se quedan en una línea de puntos
 * quieta: si el micro no te oye, nada se mueve.
 */
export interface VoiceWaveHandle {
  push(level: number): void
  settle(): void
}

const BARS = 25
const COMPACT = 7

export const VoiceWave = forwardRef<VoiceWaveHandle, { compact?: boolean; className?: string }>(function VoiceWave(
  { compact = false, className },
  ref,
) {
  const hist = useRef(new Float32Array(Math.floor(BARS / 2) + 1))
  const shown = useRef(new Float32Array(BARS))
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  const raf = useRef(0)
  const last = useRef(0)

  const target = (i: number) => {
    const c = Math.floor(BARS / 2)
    const d = Math.abs(i - c)
    const edge = d / c
    const shape = 0.78 + 0.22 * Math.abs(Math.sin(i * 1.73))
    return hist.current[d] * (1 - 0.5 * edge * edge) * shape
  }

  const frame = (t: number) => {
    const dt = last.current ? Math.min(0.1, (t - last.current) / 1000) : 0.016
    last.current = t
    const k = 1 - Math.exp(-dt * 16)
    let moving = false
    for (let i = 0; i < BARS; i++) {
      const goal = target(i)
      let v = shown.current[i] + (goal - shown.current[i]) * k
      if (Math.abs(v - goal) < 0.003) v = goal
      else moving = true
      shown.current[i] = v
      const el = bars.current[i]
      if (el) {
        el.style.setProperty('--v', v.toFixed(3))
        el.style.opacity = String(0.45 + 0.55 * Math.min(1, v * 3))
      }
    }
    raf.current = moving ? requestAnimationFrame(frame) : 0
    if (!moving) last.current = 0
  }
  const kick = () => {
    if (!raf.current) raf.current = requestAnimationFrame(frame)
  }

  useImperativeHandle(ref, () => ({
    push(level: number) {
      const h = hist.current
      for (let i = h.length - 1; i > 0; i--) h[i] = h[i - 1]
      h[0] = Math.max(0, Math.min(1, level))
      kick()
    },
    settle() {
      hist.current.fill(0)
      kick()
    },
  }))
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const first = compact ? Math.floor(BARS / 2) - Math.floor(COMPACT / 2) : 0
  const count = compact ? COMPACT : BARS
  return (
    <span className={`vwave${compact ? ' compact' : ''}${className ? ` ${className}` : ''}`} aria-hidden="true">
      {Array.from({ length: count }, (_, n) => (
        <span
          key={first + n}
          ref={(el) => {
            bars.current[first + n] = el
          }}
        />
      ))}
    </span>
  )
})
