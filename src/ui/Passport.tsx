import type { VisionResult } from '../clinic/passportVision'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from './components'
import { IconNext } from './icons'
import { openPhotos } from '../platform/photo'
import { analyzePage, turnPage } from '../platform/passport'
import { fileToAttachment } from '../platform/invoice'
import { labels, parsePassport, isDate, today, type Key, type Values, type Scan, type Entry } from '../domain/passport'
import type { Attachment, Pet, HealthItem } from '../domain/types'
import { SPECIES_ORDER, speciesLabel } from '../domain/eventTypes'
import { tl } from '../i18n'
import { usePremium } from '../monetize/hooks'
import { buyPremium } from '../monetize/premium'
import './passport.css'

export function PassportButton({ onClick, detail }: { onClick: () => void; detail?: string }) {
  return (
    <button type="button" className="passport" onClick={onClick}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <rect x="5" y="3" width="22" height="26" rx="4" />
        <path d="M9 3v26M14 24h9" />
        <g fill="currentColor" stroke="none">
          <circle cx="14" cy="13" r="1.45" />
          <circle cx="17" cy="10" r="1.5" />
          <circle cx="21" cy="10" r="1.5" />
          <circle cx="24" cy="13" r="1.45" />
          <path d="M15 17Q19 10 23 17C25 22 20 19 19 19S13 22 15 17" />
        </g>
      </svg>
      <span>
        {tl('Escanear pasaporte')}
        {detail && <small>{detail}</small>}
      </span>
      <IconNext />
    </button>
  )
}
type Props = {
  onDismiss?: () => void
  current: Partial<Pet>
  initial?: boolean
  history?: HealthItem[]
  draft: Scan
  onApply: (value: Scan) => void
  professional?: boolean
  onPicking?: (active: boolean) => void
  suspended?: boolean
}
export function PassportForm(props: Props) {
  const [open, setOpen] = useState(!!props.initial)
  const { current, draft } = props
  const id = current.passport?.microchip || current.passport?.passportNumber
  return (
    <>
      <PassportButton
        onClick={() => setOpen(true)}
        detail={draft.entries.length ? tl('Pendiente de guardar') : id || tl('Completar ficha con una foto')}
      />
      {open &&
        createPortal(
          <div style={props.suspended ? {display:'none'} : undefined}><Reader
            {...props}
            close={() => {
              setOpen(false)
              props.onDismiss?.()
            }}
          /></div>,
          document.body,
        )}
    </>
  )
}
type Page = { serial?: string; selected?: boolean; codes: string[]; file: Attachment; text: string; keep: boolean }
const clinical: Key[] = ['product', 'manufacturer', 'lot', 'date', 'validUntil', 'nextDate']
const identity = (Object.keys(labels) as Key[]).filter((k) => !clinical.includes(k))
function Reader({ current, history = [], draft, onApply, close, professional, onPicking }: Props & { close: () => void }) {
  const [pages, setPages] = useState<Page[]>([])
  const [ai, setAi] = useState<VisionResult>()
  const [consent, setConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const premium = usePremium()
  const [offerPremium, setOfferPremium] = useState(0)
  const [aiError, setAiError] = useState('')
  const [queued, setQueued] = useState<Entry[]>([])
  const chosen = pages.filter((p) => p.selected)
  useEffect(() => {
    if (offerPremium && premium.premium) {
      setOfferPremium(0)
      setAiError('')
    }
  }, [offerPremium, premium.premium])
  function resetVision() {
    setConsent(false)
    setAi(undefined)
    setConfirm(false)
    setAiError('')
    setOfferPremium(0)
  }
  async function analyze() {
    if (!consent || busy || !chosen.length || chosen.length > 5) return
    setBusy(true)
    setSending(true)
    resetVision()
    try {
      const { scanWithConsent } = await import('../clinic/passportVision')
      const result = await scanWithConsent(
        chosen.map((p) => p.file.data),
        !!professional,
      )
      setAi(result)
    } catch (err) {
      const code = (err as { code?: string })?.code
      const personalLimit = code === 'functions/resource-exhausted' && (err as Error).message === 'quota'
      const limit = (err as { details?: { premiumMonthlyScans?: number } })?.details?.premiumMonthlyScans
      if (personalLimit && !professional && !premium.premium && limit && limit > 3) setOfferPremium(limit)
      setAiError(
        (personalLimit || (err as Error)?.message === 'premium-quota')
          ? tl('Límite de IA alcanzado. Puedes continuar en el dispositivo.')
          : tl('IA no disponible. Puedes continuar en el dispositivo.'),
      )
    } finally {
      setSending(false)
      setBusy(false)
    }
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [changes, setChanges] = useState<Values>({})
  const [kind, setKind] = useState<'' | 'vaccine' | 'deworming'>('')
  const [confirm, setConfirm] = useState(false)
  const [zoom, setZoom] = useState('')
  const [more, setMore] = useState(false)
  const original: Values = {
    ...current.passport,
    name: current.name,
    species: current.species,
    breed: current.breed,
    sex: current.sex,
    birthDate: current.birthDate,
    ownerName: current.ownerName,
    ownerPhone: current.ownerPhone,
  }
  const archived = [...history, ...draft.entries].filter(
    (h) => h.kind === 'document' && h.title.startsWith('Pasaporte ·') && h.attachment,
  )
  const detected = useMemo(() => {
    const results = pages.map((p) => parsePassport([p.text, ...p.codes.map((code) => 'Microchip: ' + code)].join('\n')))
    if (ai) results.push(Object.fromEntries(Object.entries(ai.pet).map(([k, v]) => [k, [v]])))
    return results
  }, [pages, ai])
  const options = (k: Key) => [...new Set(detected.flatMap((d) => d[k] ?? []))]
  function value(k: Key) {
    const found = options(k)
    return (
      changes[k] ??
      (original[k] && original[k] !== 'unknown' ? original[k] : found.length === 1 ? found[0] : original[k] || '')
    )
  }
  function change(k: Key, v: string) {
    setChanges({ ...changes, [k]: v })
    setConfirm(false)
    setError('')
  }
  const [progress, setProgress] = useState('')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function read(camera: boolean) {
    onPicking?.(true)
    const files = await openPhotos(camera).finally(() => onPicking?.(false))
    if (!files.length || !mounted.current) return
    resetVision()
    setBusy(true)
    setError('')
    const seen = new Set(pages.map(p => p.file.data))
    const duplicates: number[] = []
    const failed: number[] = []
    try {
      // Decode only one full-resolution photo at a time on mobile.
      for (const [i, file] of files.entries()) {
        if (!mounted.current) return
        if (files.length > 1) setProgress(`${i + 1}/${files.length}`)
        try {
          const image = await fileToAttachment(file)
          if (!mounted.current) return
          if (seen.has(image.data)) {
            duplicates.push(i + 1)
            continue
          }
          const result = await analyzePage(image, file)
          if (!mounted.current) return
          seen.add(image.data)
          setPages(all => [...all, { file: image, ...result, keep: false }])
        } catch {
          failed.push(i + 1)
        }
      }
      if (mounted.current) setError([
        duplicates.length ? tl('Ya has añadido esta página.') + ' (#' + duplicates.join(', #') + ')' : '',
        failed.length ? tl('No se pudo leer la imagen. Prueba otra foto.') + ' (#' + failed.join(', #') + ')' : '',
      ].filter(Boolean).join(' '))
    } finally {
      if (mounted.current) {
        setProgress('')
        setBusy(false)
      }
    }
  }
  async function rotate(page: Page) {
    resetVision()
    setBusy(true)
    setConfirm(false)
    setError('')
    try {
      const file = await turnPage(page.file)
      const result = await analyzePage(file)
      setPages((all) =>
        all.map((p) =>
          p === page ? { ...page, file, ...result, serial: page.serial && !page.serial.includes('?') ? page.serial : result.serial ?? page.serial, codes: [...new Set([...page.codes, ...result.codes])] } : p,
        ),
      )
    } catch {
      setError(tl('No se pudo leer la imagen. Prueba otra foto.'))
    } finally {
      setBusy(false)
    }
  }
  const primary = identity.filter(
    (k) =>
      ['name', 'species', 'microchip', 'passportNumber'].includes(k) ||
      options(k).length ||
      (original[k] && original[k] !== 'unknown'),
  )
  const secondary = identity.filter((k) => !primary.includes(k))
  const show = (k: Key, v: string) =>
    k === 'species'
      ? speciesLabel(v as Pet['species'])
      : k === 'sex'
        ? tl(v === 'female' ? 'Hembra' : v === 'male' ? 'Macho' : 'Sin especificar')
        : v
  function field(k: Key) {
    const list = options(k),
      v = value(k)
    const choices = k === 'species' ? SPECIES_ORDER : k === 'sex' ? ['unknown', 'female', 'male'] : null
    return (
      <div key={k} className="field">
        <label className="lbl" htmlFor={'scan-' + k}>
          {tl(labels[k])}
        </label>
        {choices ? (
          <select className="input" id={'scan-' + k} value={v} onChange={(e) => change(k, e.target.value)}>
            {!v && <option value="">—</option>}
            {choices.map((x) => (
              <option key={x} value={x}>
                {show(k, x)}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="input"
            id={'scan-' + k}
            type={isDate(k) ? 'date' : 'text'}
            max={isDate(k) && k !== 'nextDate' && k !== 'validUntil' ? today() : undefined}
            maxLength={120}
            value={v}
            onChange={(e) => change(k, e.target.value)}
          />
        )}
        {k === 'passportNumber' && [...new Set(pages.map(page => page.serial))].map(serial =>
          serial && v.replace(/[^0-9]/g, '') !== serial && (
            <div className="scan-warning" key={serial}>
              <b>{tl('Cifras perforadas')} · {serial}</b>
              <p>{tl('Comprueba las cifras y añade el prefijo de la portada. El signo ? indica una cifra dudosa.')}</p>
              {!serial.includes('?') && <button type="button" className="btn" onClick={() => {
                const prefix = v.match(/^[a-zA-Z]{2,3}[ -]*/)?.[0] ?? ''
                change(k, prefix + serial)
                const input = document.getElementById('scan-passportNumber') as HTMLInputElement | null
                input?.focus()
                requestAnimationFrame(() => input?.setSelectionRange(prefix.length, prefix.length))
              }}>{tl('Usar estas cifras')}</button>}
            </div>
          )
        )}
        {k === 'passportNumber' && pages.length > 0 && !v && !pages.some(p => p.serial) && (
          <small>{tl('Si no se lee el número, fotografía la franja perforada completa sobre un fondo oscuro.')}</small>
        )}
        {list.some((x) => x !== v) && (
          <div className="scan-warning">
            {tl('Revisar alternativas')}
            {list
              .filter((x) => x !== v)
              .map((x) => (
                <button type="button" className="btn" key={x} onClick={() => change(k, x)}>
                  {show(k, x)}
                </button>
              ))}
          </div>
        )}
        {original[k] && original[k] !== v && (
          <small>
            {tl('Actual')} · {show(k, original[k]!)}
          </small>
        )}
      </div>
    )
  }
  function apply(queueOnly = false) {
    const pet: Partial<Pet> = { passport: { ...current.passport } }
    for (const k of identity) {
      const v = value(k).trim()
      if (v === original[k] || (!v && !original[k])) continue
      if (isDate(k) && v > today()) return setError(tl('Revisa las fechas de identificación.'))
      if (k === 'passportNumber' && v.includes('?')) return setError(tl('Comprueba las cifras y añade el prefijo de la portada. El signo ? indica una cifra dudosa.'))
      if (k === 'microchip' && v && !/^\d{15}$/.test(v))
        return setError(tl('Revisa el microchip. Se esperan 15 cifras.'))
      if (['name', 'species', 'breed', 'sex', 'birthDate', 'ownerName', 'ownerPhone'].includes(k))
        Object.assign(pet, { [k]: v })
      else Object.assign(pet.passport!, { [k]: v })
    }
    const entries: Entry[] = [...draft.entries, ...queued]
    if (kind) {
      const date = value('date'),
        nextDate = value('nextDate') || undefined,
        title = value('product').trim()
      if (
        !title ||
        !date ||
        date > today() ||
        (value('validUntil') && value('validUntil') < date) ||
        (nextDate && nextDate <= date)
      )
        return setError(tl('Comprueba el producto, la fecha de administración y la próxima dosis.'))
      if (
        [...history, ...entries].some(
          (h) =>
            h.kind === kind && h.completedAt && h.date === date && h.title.trim().toLowerCase() === title.toLowerCase(),
        )
      )
        return setError(tl('Este registro ya existe. Elige «Solo ficha» para omitirlo.'))
      entries.push({
        kind,
        date,
        title,
        nextDate,
        note: value('validUntil') ? tl('Válida hasta') + ' · ' + value('validUntil') : undefined,
        source: 'document',
        completedAt: new Date(date + 'T12:00:00').toISOString(),
        prevention: { product: title, lot: value('lot'), manufacturer: value('manufacturer') },
      })
    }
    if (queueOnly && kind) {
      setQueued([...queued, entries[entries.length - 1]])
      setKind('')
      setConfirm(false)
      setError('')
      setChanges(Object.fromEntries(Object.entries(changes).filter(([k]) => !clinical.includes(k as Key))))
      return
    }
    for (const p of pages)
      if (p.keep)
        entries.push({
          kind: 'document',
          title: 'Pasaporte · ' + p.file.name,
          date: today(),
          completedAt: new Date().toISOString(),
          attachment: p.file,
          source: 'document',
        })
    onApply({ pet, entries })
    close()
  }
  return (
    <Sheet title={tl('Pasaporte')} onClose={() => !sending && (zoom ? setZoom('') : close())} full>
      <div className="scan-content">
        <p>{tl('Fotografía una página cada vez, sin reflejos. Empieza por los datos del animal y el microchip.')} {tl('En Galería puedes elegir varias fotos del mismo pasaporte a la vez.')}</p>
        <div className="two">
          <button className="btn primary" disabled={busy} onClick={() => void read(true)}>
            {tl('Hacer foto')}
          </button>
          <button className="btn" disabled={busy} onClick={() => void read(false)}>
            {tl('Galería')}
          </button>
        </div>
        {busy && !sending && <p role="status">{tl('Leyendo en el dispositivo…')} {progress}</p>}
        {pages.some(p=>!p.codes.length) && <p>{tl('Si falta el microchip, gira la página 90° y vuelve a escanear el código de barras.')}</p>}
        {pages.length>0 && <p>En la página V comprueba y completa a mano el producto, fabricante, lote y fechas de vacunación y validez. También puedes usar la IA opcional. No confundas la caducidad del producto con la validez de la vacuna.</p>}
        {pages.length > 0 && <b>{tl('IA visual opcional · Elige hasta 5 páginas del mismo pasaporte')}</b>}
        {archived.length > 0 && (
          <details>
            <summary>
              {tl('Páginas guardadas')} ({archived.length})
            </summary>
            {archived.map((h, i) => (
              <button key={i} className="btn block" onClick={() => setZoom(h.attachment!.data)}>
                {h.title}
              </button>
            ))}
          </details>
        )}
        {pages.map((p, i) => (
          <section className="health-card" key={i}>
            <label>
              <input
                disabled={busy || (!p.selected && chosen.length >= 5)}
                type="checkbox"
                checked={!!p.selected}
                onChange={() => {
                  resetVision()
                  setPages(pages.map((page) => (page === p ? { ...page, selected: !page.selected } : page)))
                }}
              />{' '}
              {tl('Incluir en IA visual')} · {i + 1}
            </label>
            <button className="scan-image" onClick={() => setZoom(p.file.data)}>
              <img src={p.file.data} alt={tl('Ampliar página') + ' ' + (i + 1)} />
            </button>
            <button type="button" className="btn block" disabled={busy} onClick={() => void rotate(p)}>
              ↶ {tl('Girar y volver a leer')}
            </button>
            {p.serial && <p><b>{tl('Cifras perforadas')}</b> · {p.serial}</p>}
            {p.codes.map((code) => (
              <p key={code}>
                <b>{tl('Código de barras')}</b> · {code}
              </p>
            ))}
            {!p.text && !p.serial && p.codes.length === 0 ? (
              <p role="alert">
                {tl('No se ha podido leer el texto. Prueba otra foto en Android o completa los datos a mano.')}
              </p>
            ) : (
              p.text && (
                <details>
                  <summary>{tl('Texto detectado')}</summary>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{p.text}</p>
                </details>
              )
            )}
            <label>
              <input
                type="checkbox"
                checked={p.keep}
                onChange={() => setPages(pages.map((x) => (x === p ? { ...x, keep: !p.keep } : x)))}
              />{' '}
              {tl('Guardar copia de la foto en el historial')}
            </label>
            {p.keep && <p>{tl('La copia puede incluir datos personales y compartirse con el historial.')}</p>}
            <button
              disabled={busy}
              className="btn block"
              onClick={() => {
                resetVision()
                setPages(pages.filter((x) => x !== p))
                setConfirm(false)
              }}
            >
              {tl('Quitar página')}
            </button>
          </section>
        ))}
        {chosen.length > 0 && (
          <div className="health-card">
            <p>
              {tl(
                'Las fotos seleccionadas pueden incluir datos personales. Evita las páginas con DNI, dirección o firma si no son necesarias.',
              )}
            </p>
            <label>
              <input type="checkbox" disabled={busy} checked={consent} onChange={(e) => setConsent(e.target.checked)} />{' '}
              {tl('Tengo permiso y autorizo el envío de estas fotos a Anthropic (Claude) para completar la ficha.')}
            </label>
            {!professional && !premium.premium && <p>{tl('Hasta 3 análisis al mes. Cada envío cuenta como uno.')}</p>}
            <button className="btn primary block" disabled={busy || !consent} onClick={() => void analyze()}>
              {sending ? tl('Analizando…') : tl('Analizar con IA')} · {chosen.length}
            </button>
            {aiError && <p role="alert">{aiError}</p>}
            {offerPremium > 0 && !premium.premium && (
              <div>
                <h3>{tl('¿Quieres hacerte Premium?')}</h3>
                <p>{tl('Con Premium tienes hasta {0} análisis al mes.', offerPremium)}</p>
                <p>{tl('Un solo pago')} · {tl('Sin anuncios')}</p>
                <button type="button" className="btn primary block" disabled={premium.busy || !premium.canBuy} onClick={() => void buyPremium()}>
                  {premium.busy ? tl('Conectando con Google Play…') : premium.price ? tl('Conseguir Premium · {0}', premium.price) : tl('Conseguir Premium')}
                </button>
                {!premium.canBuy && <p className="hint">{tl('La compra solo está disponible en la app instalada desde Google Play.')}</p>}
                {premium.error && <p role="alert">{tl('No se pudo completar la compra: {0}', premium.error)}</p>}
              </div>
            )}
            {ai && (
              <p role="status">
                {tl('IA visual')} · {tl('Campos detectados')} {Object.keys(ai.pet).length} · {tl('Historial sanitario')}{' '}
                {ai.records.length}
              </p>
            )}
          </div>
        )}
        {zoom &&
          createPortal(
            <div className="scan-zoom">
              <button className="btn" onClick={() => setZoom('')}>
                {tl('Cerrar')}
              </button>
              <img src={zoom} alt={tl('Pasaporte')} />
            </div>,
            document.body,
          )}
        {pages.length > 0 && (
          <p role="status">
            {tl('Campos detectados')} · {Object.keys(Object.assign({}, ...detected)).length}.{' '}
            {tl('Comprueba cada dato con el original.')}
          </p>
        )}
        {primary.map(field)}
        {secondary.length > 0 && (
          <>
            <button className="btn block" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? '−' : '+'} {tl('Datos')} ({secondary.length})
            </button>
            {more && secondary.map(field)}
          </>
        )}
        <h3>{tl('Historial sanitario')}</h3>
        {queued.map((r, i) => (
          <div key={i}>
            <b>
              {r.title} · {r.date}
            </b>
            <button
              className="btn"
              onClick={() => {
                setQueued(queued.filter((x) => x !== r))
                setConfirm(false)
              }}
            >
              {tl('Eliminar')}
            </button>
          </div>
        ))}
        {ai?.records.map((r, i) => (
          <button
            key={i}
            className="btn block"
            disabled={busy}
            onClick={() => {
              setKind(r.kind)
              setConfirm(false)
              setError('')
              setChanges({ ...changes, ...Object.fromEntries(clinical.map((k) => [k, r[k] ?? ''])) })
            }}
          >
            {tl('Revisar')} · {r.product || tl('Producto o vacuna')} · {r.date || '—'}
          </button>
        ))}
        <p>{tl('Añade un registro cada vez. Utiliza solo fechas expresas de próxima dosis.')}</p>
        <select
          aria-label={tl('Historial sanitario')}
          className="input"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as typeof kind)
            setConfirm(false)
          }}
        >
          <option value="">{tl('Solo ficha')}</option>
          <option value="vaccine">{tl('Vacuna')}</option>
          <option value="deworming">{tl('Desparasitación')}</option>
        </select>
        {kind && clinical.map(field)}
        {kind && (
          <button className="btn block" disabled={busy} onClick={() => apply(true)}>
            {tl('Añadir y revisar otro registro')}
          </button>
        )}
        {kind && !professional && value('nextDate') && <p>{tl('Se añadirá la próxima dosis a la agenda.')}</p>}
        <label>
          <input type="checkbox" disabled={busy} checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />{' '}
          {tl('He comprobado los datos y que corresponden a esta mascota.')}
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="btn primary block" disabled={!confirm || busy} onClick={() => apply()}>
          {tl('Aplicar a la ficha')}
        </button>
        <small>{tl('Para finalizar, guarda la ficha. La copia digital es informativa.')}</small>
      </div>
    </Sheet>
  )
}
