import { useEffect, useRef, useState } from 'react'
import { repo } from '../data/instance'
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  categoryLabel,
  customCategories,
  defaultCurrency,
  formatMoney,
  guessInvoice,
  parseAmount,
  todayLocal,
} from '../domain/expenses'
import type { Attachment, Expense } from '../domain/types'
import { formatNumber } from '../domain/time'
import { AttachmentError, attachmentBlob, fileToAttachment, isPdf, pdfPreview, recognizeText } from '../platform/invoice'
import { shareFile } from '../platform/files'
import { openPicker } from '../platform/photo'
import { Field, Sheet, confirmDialog } from './components'
import { CategoryIcon } from './CategoryIcon'
import { IconPlus, IconTrash } from './icons'
import { DictateField } from './DictateField'
import { tl } from '../i18n'

type Reading = 'idle' | 'reading' | 'filled' | 'nothing'

/** Hoja para añadir o editar un gasto. `incoming` es una factura recibida desde otra app (Compartir). */
export function ExpenseSheet({
  petId,
  expense,
  all,
  incoming,
  onClose,
}: {
  petId: string
  expense?: Expense
  all: Expense[]
  incoming?: Attachment
  onClose: () => void
}) {
  const last = all[0]
  const [amount, setAmount] = useState(expense ? formatNumber(expense.amount, 2).replace(/\./g, '') : '')
  const [currency, setCurrency] = useState(expense?.currency ?? last?.currency ?? defaultCurrency())
  const [date, setDate] = useState(expense?.date ?? todayLocal())
  const [category, setCategory] = useState(expense?.category ?? '')
  const [newCat, setNewCat] = useState<string | null>(null)
  const [vendor, setVendor] = useState(expense?.vendor ?? '')
  const [note, setNote] = useState(expense?.note ?? '')
  const [att, setAtt] = useState<Attachment | undefined>(expense?.attachment)
  const [preview, setPreview] = useState<string | null>(null)
  const [reading, setReading] = useState<Reading>('idle')
  const [viewing, setViewing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const touched = useRef({ amount: !!expense, date: !!expense, vendor: !!expense, category: !!expense })
  const customs = customCategories(all)

  // Vista previa del adjunto: la imagen tal cual; del PDF, su primera página (en la app instalada).
  useEffect(() => {
    let alive = true
    setPreview(null)
    if (att && isPdf(att)) void pdfPreview(att).then((img) => alive && setPreview(img))
    else if (att) setPreview(att.data)
    return () => {
      alive = false
    }
  }, [att])

  const attach = async (a: Attachment) => {
    setAtt(a)
    setError('')
    setReading('reading')
    const text = await recognizeText(a)
    const g = guessInvoice(text)
    let filled = false
    if (g.amount !== undefined && !touched.current.amount) {
      setAmount(formatNumber(g.amount, 2).replace(/\./g, ''))
      filled = true
    }
    if (g.currency && !touched.current.amount) setCurrency(g.currency)
    if (g.date && !touched.current.date) {
      setDate(g.date)
      filled = true
    }
    if (g.vendor && !touched.current.vendor) {
      setVendor(g.vendor)
      filled = true
    }
    if (g.category && !touched.current.category) setCategory(g.category)
    setReading(filled ? 'filled' : text ? 'nothing' : 'idle')
  }

  // Factura que llega desde WhatsApp, el correo, etc.
  useEffect(() => {
    if (incoming) void attach(incoming)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])

  const pick = async (camera: boolean, accept = 'image/*') => {
    const f = await openPicker(camera, accept)
    if (!f) return
    try {
      await attach(await fileToAttachment(f))
    } catch (e) {
      setError(e instanceof AttachmentError ? e.message : tl('No se pudo leer ese archivo.'))
    }
  }

  const save = async () => {
    const n = parseAmount(amount)
    if (n === undefined || n <= 0) return setError(tl('Escribe el importe.'))
    const cat = (newCat ?? category).trim()
    if (!cat) return setError(tl('Elige una categoría.'))
    if (!date) return setError(tl('Elige la fecha.'))
    setBusy(true)
    try {
      const data = { date, amount: n, currency, category: cat, vendor: vendor.trim() || undefined, note: note.trim() || undefined, attachment: att }
      if (expense) await repo.updateExpense(expense.id, data)
      else await repo.addExpense({ petId, ...data })
      onClose()
    } catch {
      setError(tl('No se pudo guardar. Inténtalo de nuevo.'))
      setBusy(false)
    }
  }

  const remove = async () => {
    if (expense && (await confirmDialog(tl('¿Eliminar este gasto?'), { danger: true, confirmLabel: tl('Eliminar') }))) {
      await repo.deleteExpense(expense.id)
      onClose()
    }
  }

  const removeAtt = async () => {
    if (await confirmDialog(tl('¿Quitar la factura de este gasto?'), { confirmLabel: tl('Quitar') })) {
      setAtt(undefined)
      setReading('idle')
    }
  }

  const n = parseAmount(amount)
  return (
    <Sheet
      title={expense ? tl('Editar gasto') : tl('Nuevo gasto')}
      icon={<CategoryIcon category={newCat ?? category} size={30} />}
      onClose={onClose}
      foot={
        <>
          {expense && (
            <button className="btn danger" onClick={remove} aria-label={tl('Eliminar gasto')}>
              <IconTrash />
            </button>
          )}
          <button className="btn primary" onClick={save} disabled={busy}>
            {n ? tl('Guardar · {0}', formatMoney(n, currency)) : tl('Guardar')}
          </button>
        </>
      }
    >
      <Field label={tl('Factura o ticket (opcional)')}>
        {att ? (
          <div className="inv-att">
            <button type="button" className="inv-thumb" onClick={() => setViewing(true)} aria-label={tl('Ver la factura')}>
              {preview ? (
                <img src={preview} alt="" />
              ) : (
                <span className="inv-pdf" aria-hidden="true">
                  PDF
                </span>
              )}
            </button>
            <span className="txt">
              <b>{att.name}</b>
              <small>
                {reading === 'reading'
                  ? tl('Leyendo la factura…')
                  : reading === 'filled'
                    ? tl('He rellenado lo que he podido leer. Revísalo.')
                    : reading === 'nothing'
                      ? tl('No he encontrado el importe. Escríbelo abajo.')
                      : isPdf(att)
                        ? 'PDF'
                        : tl('Foto')}
              </small>
            </span>
            <button className="btn sm" onClick={removeAtt}>
              {tl('Quitar')}
            </button>
          </div>
        ) : (
          <div className="inv-pick">
            <button type="button" className="btn tonal" onClick={() => pick(true)}>
              📷 {tl('Foto')}
            </button>
            <button type="button" className="btn tonal" onClick={() => pick(false)}>
              🖼️ {tl('Galería')}
            </button>
            <button type="button" className="btn tonal" onClick={() => pick(false, 'application/pdf,image/*')}>
              📄 {tl('Archivo')}
            </button>
          </div>
        )}
      </Field>

      <div className="inv-row">
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="ex-amount" className="lbl">
            {tl('Importe')}
          </label>
          <input
            id="ex-amount"
            className="input big-num"
            inputMode="decimal"
            value={amount}
            placeholder="0,00"
            onChange={(e) => {
              touched.current.amount = true
              setAmount(e.target.value)
            }}
          />
        </div>
        <div className="field" style={{ width: '6.2rem' }}>
          <label htmlFor="ex-cur" className="lbl">
            {tl('Moneda')}
          </label>
          <select id="ex-cur" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {[...new Set([currency, ...CURRENCIES])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: 1.2 }}>
          <label htmlFor="ex-date" className="lbl">
            {tl('Fecha')}
          </label>
          <input
            id="ex-date"
            className="input"
            type="date"
            value={date}
            max={todayLocal()}
            onChange={(e) => {
              touched.current.date = true
              setDate(e.target.value)
            }}
          />
        </div>
      </div>

      <Field label={tl('Categoría')}>
        <div className="chips inv-cats" role="radiogroup" aria-label={tl('Categoría')}>
          {[...EXPENSE_CATEGORIES.map((c) => c.key as string), ...customs].map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={newCat === null && category === c}
              className="chip"
              onClick={() => {
                touched.current.category = true
                setNewCat(null)
                setCategory(c)
              }}
            >
              {categoryLabel(c)}
            </button>
          ))}
          <button type="button" className="chip" aria-pressed={newCat !== null} onClick={() => setNewCat(newCat === null ? '' : null)}>
            <IconPlus /> {tl('Nueva')}
          </button>
        </div>
        {newCat !== null && (
          <input className="input" autoFocus value={newCat} maxLength={30} placeholder={tl('Nombre de la categoría, p. ej. Adiestramiento')} onChange={(e) => setNewCat(e.target.value)} style={{ marginTop: 8 }} />
        )}
      </Field>

      <div className="field">
        <label htmlFor="ex-vendor" className="lbl">
          {tl('Proveedor (opcional)')}
        </label>
        <input
          id="ex-vendor"
          className="input"
          value={vendor}
          maxLength={60}
          placeholder={tl('p. ej. Clínica veterinaria')}
          onChange={(e) => {
            touched.current.vendor = true
            setVendor(e.target.value)
          }}
        />
      </div>
      <div className="field">
        <label htmlFor="ex-note" className="lbl">
          {tl('Nota (opcional)')}
        </label>
        <DictateField id="ex-note" value={note} maxLength={200} placeholder={tl('p. ej. Vacuna anual')} onChange={setNote} />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {viewing && att && (
        <Sheet
          title={att.name}
          full
          onClose={() => setViewing(false)}
          foot={
            <button className="btn tonal" onClick={() => void shareFile(attachmentBlob(att), att.name, att.name)}>
              {tl('Compartir o abrir')}
            </button>
          }
        >
          {preview ? <img className="inv-full" src={preview} alt={tl('Factura adjunta')} /> : <p className="hint">{tl('La vista previa del PDF solo está en la app instalada.')}</p>}
        </Sheet>
      )}
    </Sheet>
  )
}
