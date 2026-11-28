import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { useExpenses } from '../../data/hooks'
import {
  EXPENSE_CATEGORIES,
  categoryColor,
  categoryLabel,
  customCategories,
  expensesCsv,
  formatMoney,
  inRange,
  monthLabel,
  monthRange,
  todayLocal,
  totals,
} from '../../domain/expenses'
import type { Attachment, Expense, LocalDate, Pet } from '../../domain/types'
import { formatDateShort, toLocalDate } from '../../domain/time'
import { shareFile } from '../../platform/files'
import { takeIncomingInvoice } from '../../platform/shareIn'
import { Empty, Seg, Sheet, useToast } from '../components'
import { CategoryIcon } from '../CategoryIcon'
import { ExpenseSheet } from '../ExpenseSheet'
import { IconPlus, IconShare } from '../icons'
import { Paged, useBox, type PagedItem } from '../layout'
import { PetIllustration } from '../art/pets'
import { tl } from '../../i18n'
import { safeFileName } from '../../report/export'

type View = 'list' | 'stats'
type Range = 'month' | 'year' | 'all'

function rangeOf(r: Range, now = new Date()): { from?: LocalDate; to: LocalDate; label: string } {
  const to = toLocalDate(now)
  if (r === 'month') return { from: `${to.slice(0, 7)}-01`, to, label: monthLabel(to.slice(0, 7), true) }
  if (r === 'year') return { from: `${to.slice(0, 4)}-01-01`, to, label: tl('Año {0}', to.slice(0, 4)) }
  return { to, label: tl('Todos los gastos') }
}

export function Expenses() {
  const { pet } = useOutletContext<{ pet: Pet }>()
  const all = useExpenses(pet.id)
  const loc = useLocation()
  const nav = useNavigate()
  const [view, setView] = useState<View>('list')
  const [range, setRange] = useState<Range>('year')
  const [sheet, setSheet] = useState<{ e?: Expense; incoming?: Attachment } | null>(null)
  const [exporting, setExporting] = useState(false)

  // Factura recibida desde otra app (WhatsApp, correo…): se abre directamente la hoja de nuevo gasto.
  useEffect(() => {
    if (!new URLSearchParams(loc.search).has('factura')) return
    nav(loc.pathname, { replace: true })
    const inc = takeIncomingInvoice()
    if (inc) setSheet({ incoming: inc })
  }, [loc.search]) // eslint-disable-line react-hooks/exhaustive-deps

  const r = rangeOf(range)
  const list = useMemo(() => (all ?? []).filter((e) => inRange(e, r.from, r.to)), [all, r.from, r.to])
  const t = useMemo(() => totals(list), [list])

  const items: PagedItem[] = []
  let month = ''
  for (const e of list) {
    const m = e.date.slice(0, 7)
    if (m !== month) {
      month = m
      const mt = totals(list.filter((x) => x.date.startsWith(m)), t.currency)
      items.push({ key: `h${m}`, head: `${monthLabel(m, true)} · ${formatMoney(mt.total, mt.currency)}` })
    }
    items.push({
      key: e.id,
      onClick: () => setSheet({ e }),
      label: `${categoryLabel(e.category)}, ${e.vendor ?? ''} ${formatMoney(e.amount, e.currency)}, ${formatDateShort(e.date)}. ${tl('Editar')}`,
      node: (
        <>
          <span className="e" aria-hidden="true">
            <CategoryIcon category={e.category} />
          </span>
          <span className="txt">
            <span className="lab">{e.vendor || categoryLabel(e.category)}</span>
            <span className="det">
              {formatDateShort(e.date)}
              {e.vendor ? ` · ${categoryLabel(e.category)}` : ''}
              {e.note ? ` · ${e.note}` : ''}
            </span>
          </span>
          <span className="inv-amt">
            {formatMoney(e.amount, e.currency)}
            {e.attachment && (
              <span className="clip" title={tl('Con factura')} aria-label={tl('Con factura')}>
                📎
              </span>
            )}
          </span>
        </>
      ),
    })
  }

  if (all !== undefined && all.length === 0) {
    return (
      <>
        <Empty emoji={<PetIllustration species={pet.species === 'cat' ? 'cat' : 'dog'} />} title={tl('Sin gastos todavía')}>
          <p>{tl('Guarda las facturas del veterinario, la comida o cualquier gasto de {0}. Puedes hacer una foto, elegir un PDF o compartirla desde WhatsApp o el correo.', pet.name)}</p>
          <button className="btn primary" onClick={() => setSheet({})}>
            <IconPlus />
            {tl('Añadir gasto')}
          </button>
        </Empty>
        {sheet && <ExpenseSheet petId={pet.id} expense={sheet.e} incoming={sheet.incoming} all={all} onClose={() => setSheet(null)} />}
      </>
    )
  }

  return (
    <>
      <Seg<View>
        label={tl('Vista de gastos')}
        value={view}
        onChange={setView}
        options={[
          { value: 'list', label: tl('Gastos') },
          { value: 'stats', label: tl('Estadísticas') },
        ]}
      />
      <Seg<Range>
        label={tl('Periodo')}
        value={range}
        onChange={setRange}
        options={[
          { value: 'month', label: tl('Este mes') },
          { value: 'year', label: tl('Este año') },
          { value: 'all', label: tl('Todo') },
        ]}
      />
      <div className="inv-total">
        <span>
          <small>{r.label}</small>
          <b>{formatMoney(t.total, t.currency)}</b>
        </span>
        <span className="muted">
          {tl('{0} gastos', t.count)}
          {t.others.map((o) => ` · ${formatMoney(o.total, o.currency)}`).join('')}
        </span>
      </div>
      {view === 'list' ? (
        <Paged
          key={range}
          items={items}
          rowRem={3.9}
          rowClass="nt"
          resetKey={range}
          label={tl('Gastos')}
          empty={
            <Empty emoji="🧾" title={tl('Nada en este periodo')}>
              <p>{tl('Prueba con un periodo más largo.')}</p>
            </Empty>
          }
        />
      ) : (
        <Stats list={list} range={range} from={r.from} />
      )}
      <div className="inv-actions">
        <button className="btn primary" onClick={() => setSheet({})}>
          <IconPlus />
          {tl('Añadir gasto')}
        </button>
        <button className="btn tonal" onClick={() => setExporting(true)} disabled={!all?.length}>
          <IconShare />
          {tl('Enviar al seguro')}
        </button>
      </div>
      {sheet && <ExpenseSheet petId={pet.id} expense={sheet.e} incoming={sheet.incoming} all={all ?? []} onClose={() => setSheet(null)} />}
      {exporting && <ExportSheet pet={pet} all={all ?? []} onClose={() => setExporting(false)} />}
    </>
  )
}

/** Estadísticas: barras por mes y reparto por categoría, sin scroll (se adaptan al hueco). */
function Stats({ list, range, from }: { list: Expense[]; range: Range; from?: LocalDate }) {
  const [ref, box] = useBox<HTMLDivElement>()
  const t = totals(list)
  if (!list.length) {
    return (
      <Empty emoji="📊" title={tl('Nada en este periodo')}>
        <p>{tl('Prueba con un periodo más largo.')}</p>
      </Empty>
    )
  }
  const to = todayLocal()
  const start = range === 'all' ? (list[list.length - 1]?.date ?? to) : from ?? to
  const months = range === 'month' ? [] : monthRange(start, to).slice(-12)
  const byM = new Map(t.byMonth.map((m) => [m.month, m.total]))
  const maxM = Math.max(1, ...months.map((m) => byM.get(m) ?? 0))
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const chartH = months.length ? Math.min(150, Math.max(90, box.h * 0.42)) : 0
  const rows = Math.max(2, Math.floor((box.h - chartH - (months.length ? 1.2 * rem : 0)) / (2.35 * rem)))
  const cats = t.byCategory.length > rows ? [...t.byCategory.slice(0, rows - 1), { category: tl('Resto'), total: t.byCategory.slice(rows - 1).reduce((a, c) => a + c.total, 0), count: 0 }] : t.byCategory
  const maxC = Math.max(1, ...cats.map((c) => c.total))
  return (
    <div className="inv-stats" ref={ref}>
      {months.length > 0 && (
        <div className="inv-months" style={{ height: chartH }} role="img" aria-label={months.map((m) => `${monthLabel(m)} ${formatMoney(byM.get(m) ?? 0, t.currency)}`).join(', ')}>
          {months.map((m) => {
            const v = byM.get(m) ?? 0
            return (
              <span key={m} className="col">
                <span className="bar" style={{ height: `${(v / maxM) * 100}%` }} title={formatMoney(v, t.currency)} />
                <span className="lbl">{monthLabel(m)}</span>
              </span>
            )
          })}
        </div>
      )}
      <ul className="inv-cats-bars" aria-label={tl('Por categoría')}>
        {cats.map((c) => (
          <li key={c.category}>
            <span className="name">
              <i style={{ background: categoryColor(c.category) }} />
              <span>{categoryLabel(c.category)}</span>
            </span>
            <span className="track">
              <span style={{ width: `${(c.total / maxC) * 100}%`, background: categoryColor(c.category) }} />
            </span>
            <b>{formatMoney(c.total, t.currency)}</b>
            <small>{t.total ? Math.round((c.total / t.total) * 100) : 0} %</small>
          </li>
        ))}
      </ul>
    </div>
  )
}

type ExportRange = 'year' | 'last' | 'all' | 'custom'

function ExportSheet({ pet, all, onClose }: { pet: Pet; all: Expense[]; onClose: () => void }) {
  const toast = useToast()
  const now = new Date()
  const y = now.getFullYear()
  const [range, setRange] = useState<ExportRange>('year')
  const [from, setFrom] = useState(`${y}-01-01`)
  const [to, setTo] = useState(todayLocal())
  const cats = [...EXPENSE_CATEGORIES.map((c) => c.key as string), ...customCategories(all)].filter((c) => all.some((e) => e.category === c))
  const [picked, setPicked] = useState<Set<string>>(() => new Set(cats))
  const [format, setFormat] = useState<'pdf' | 'csv'>('pdf')
  const [busy, setBusy] = useState(false)

  const span: { from?: string; to?: string; label: string } =
    range === 'year'
      ? { from: `${y}-01-01`, to: `${y}-12-31`, label: tl('Año {0}', y) }
      : range === 'last'
        ? { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: tl('Año {0}', y - 1) }
        : range === 'all'
          ? { label: tl('Todos los gastos') }
          : { from, to, label: tl('Del {0} al {1}', formatDateShort(from), formatDateShort(to)) }
  const sel = all.filter((e) => inRange(e, span.from, span.to) && picked.has(e.category))
  const t = totals(sel)
  const withInv = sel.filter((e) => e.attachment).length

  const send = async () => {
    setBusy(true)
    try {
      const base = ['Mimuko', safeFileName(pet.name) || 'pet', safeFileName(tl('gastos')), span.from?.slice(0, 4) ?? toLocalDate(now)].join('-')
      const out =
        format === 'pdf'
          ? { blob: await (await import('../../report/expensesPdf')).renderExpensesPdf({ pet, expenses: sel, periodLabel: span.label, includeInvoices: true }), name: `${base}.pdf` }
          : { blob: new Blob([expensesCsv(sel, pet.name)], { type: 'text/csv;charset=utf-8' }), name: `${base}.csv` }
      const r = await shareFile(out.blob, out.name, tl('Gastos de {0}', pet.name), tl('Gastos de {0} ({1}): {2}', pet.name, span.label, formatMoney(t.total, t.currency)))
      if (r !== 'cancelled') {
        toast.show(r === 'downloaded' ? tl('Archivo guardado.') : tl('Listo.'))
        onClose()
      }
    } catch (e) {
      toast.show(tl('No se pudo completar: {0}', e instanceof Error ? e.message : tl('error desconocido')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={tl('Enviar al seguro')}
      onClose={onClose}
      foot={
        <button className="btn primary" onClick={send} disabled={busy || sel.length === 0}>
          <IconShare />
          {busy ? tl('Preparando…') : tl('Enviar {0} gastos · {1}', sel.length, formatMoney(t.total, t.currency))}
        </button>
      }
    >
      <p className="hint" style={{ marginTop: 0 }}>
        {tl('Se abre el menú de compartir del teléfono: elige la app de tu seguro, el correo o WhatsApp.')}
      </p>
      <div className="field">
        <span className="lbl">{tl('Periodo')}</span>
        <Seg<ExportRange>
          label={tl('Periodo')}
          value={range}
          onChange={setRange}
          options={[
            { value: 'year', label: String(y) },
            { value: 'last', label: String(y - 1) },
            { value: 'all', label: tl('Todo') },
            { value: 'custom', label: tl('Fechas') },
          ]}
        />
        {range === 'custom' && (
          <div className="inv-row" style={{ marginTop: 8 }}>
            <input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label={tl('Desde')} />
            <input className="input" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label={tl('Hasta')} />
          </div>
        )}
      </div>
      <div className="field">
        <span className="lbl">{tl('Categorías')}</span>
        <div className="chips">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              className="chip"
              aria-pressed={picked.has(c)}
              onClick={() => setPicked((s) => {
                const n = new Set(s)
                if (n.has(c)) n.delete(c)
                else n.add(c)
                return n
              })}
            >
              {categoryLabel(c)}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="lbl">{tl('Formato')}</span>
        <Seg<'pdf' | 'csv'>
          label={tl('Formato')}
          value={format}
          onChange={setFormat}
          options={[
            { value: 'pdf', label: tl('PDF con facturas') },
            { value: 'csv', label: tl('Tabla (CSV)') },
          ]}
        />
        <p className="hint">
          {format === 'pdf'
            ? withInv === 1
              ? tl('Resumen por categoría, lista de gastos y, detrás, la factura adjunta.')
              : withInv
                ? tl('Resumen por categoría, lista de gastos y, detrás, las {0} facturas adjuntas.', withInv)
                : tl('Resumen por categoría y lista de gastos. Estos gastos no tienen factura adjunta.')
            : tl('Para Excel u hojas de cálculo. No incluye las facturas.')}
        </p>
      </div>
    </Sheet>
  )
}
