import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Sheet } from './components'
import { UnlockArchive } from '../clinic/useClinicArchive'
import type { VetIdentity } from '../clinic/access'

export function SyncInvitation({ user, offer, done }: {
  user: VetIdentity
  offer: boolean
  done: () => void
}) {
  const dismissal = 'clinic-sync-later:' + user.uid
  const [step, setStep] = useState<'ask' | 'password' | 'later'>(() =>
    offer && !sessionStorage.getItem(dismissal) ? 'ask' : 'later')
  useEffect(() => {
    if (offer && !sessionStorage.getItem(dismissal)) {
      setStep(current => current === 'later' ? 'ask' : current)
    }
  }, [offer, dismissal])
  function close() {
    sessionStorage.setItem(dismissal, '1')
    setStep('later')
  }
  return <>
    <button className="btn block" onClick={() => setStep('password')}>Sincronizar con la web</button>
    {step !== 'later' && <Sheet title={step === 'ask' ? '¿Quieres sincronizar con la web?' : 'Sincronizar con la web'} onClose={close}>
      <strong>{[user.clinic, user.name].filter(Boolean).join(' · ')}</strong>
      {step === 'ask' ? <>
        <p>Hemos encontrado tu archivo de Mimuko. Sincroniza los pacientes, las consultas y las citas de la clínica entre la web y este móvil.</p>
        <p className="hint">Puedes hacerlo más tarde desde Pacientes. Las fichas que solo están en este dispositivo se añaden por separado.</p>
        <button className="btn primary block" onClick={() => setStep('password')}>Sí, sincronizar</button>
        <button className="btn block" onClick={close}>No, ahora no</button>
      </> : <>
        <p>Usa la contraseña de tu cuenta de Mimuko para abrir el archivo cifrado de la clínica en este móvil.</p>
        <UnlockArchive user={user} done={() => { sessionStorage.removeItem(dismissal); setStep('later'); done() }}/>
      </>}
    </Sheet>}
  </>
}

// A persistent position indicator also works when Android hides native scrollbars.
export function DirectoryScroll({ children, reset, count }: {
  children: ReactNode
  reset: string
  count: number
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const box = viewport.current!, list = content.current!, bar = thumb.current!
    box.scrollTop = 0
    function update() {
      const height = box.clientHeight
      const range = box.scrollHeight - height
      bar.hidden = range <= 1
      const size = Math.min(height, Math.max(28, height * height / (box.scrollHeight || 1)))
      bar.style.height = size + 'px'
      bar.style.transform = 'translateY(' + (height - size) * box.scrollTop / Math.max(1,range) + 'px)'
      const end = list.querySelector('[data-patients-end]')
      setMore(!!end && end.getBoundingClientRect().top > box.parentElement!.getBoundingClientRect().bottom + 2)
    }
    const observer = new ResizeObserver(update)
    observer.observe(box)
    observer.observe(list)
    box.addEventListener('scroll', update)
    update()
    return () => { observer.disconnect(); box.removeEventListener('scroll', update) }
  }, [reset])
  return <div className="directory-frame">
    <div className="directory-view" ref={viewport} role="region" aria-label="Lista de pacientes" tabIndex={0}>
      <div className="directory-content" ref={content}>{children}</div>
    </div>
    <div className="directory-thumb" ref={thumb} aria-hidden="true" hidden/>
    {more && count > 0 && <button className="directory-more" onClick={() => {
      const box = viewport.current!
      box.scrollBy({top: Math.max(60, box.clientHeight - 80)})
    }}>Ver más pacientes ↓</button>}
  </div>
}
