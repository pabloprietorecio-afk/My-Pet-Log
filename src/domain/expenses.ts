/**
 * Gastos de la mascota: categorías, importes, estadísticas, lectura de facturas y exportación a CSV.
 *
 * La lectura de facturas recibe el TEXTO que el reconocimiento del teléfono ha sacado de la foto o del PDF
 * (ver platform/ocr.ts) y propone importe, fecha y comercio. Nunca se guarda sin que el usuario lo vea.
 */
import type { Expense, ExpenseCategoryKey, LocalDate } from './types'
import { parseLocalDate, toLocalDate } from './time'
import { lang, locale, tl } from '../i18n'

export const EXPENSE_CATEGORIES: { key: ExpenseCategoryKey; label: string; color: string }[] = [
  { key: 'vet', label: tl('Veterinario'), color: '#3f7fe0' },
  { key: 'medication', label: tl('Medicación'), color: '#7b5bd6' },
  { key: 'food', label: tl('Comida'), color: '#e39a2d' },
  { key: 'insurance', label: tl('Seguro'), color: '#2fa58a' },
  { key: 'grooming', label: tl('Peluquería'), color: '#e0679a' },
  { key: 'accessories', label: tl('Accesorios'), color: '#8a6d4c' },
  { key: 'other', label: tl('Otros'), color: '#7c8796' },
]
const CUSTOM_COLORS = ['#c2573a', '#4c9a2a', '#2a8fb8', '#b8862a', '#9a3fb8', '#3a58c2']

const BUILTIN = new Map(EXPENSE_CATEGORIES.map((c) => [c.key as string, c]))
export const isBuiltinCategory = (c: string): c is ExpenseCategoryKey => BUILTIN.has(c)

export function categoryLabel(c: string): string {
  return BUILTIN.get(c)?.label ?? c
}

/** Color estable: el de la categoría de serie o uno derivado del nombre de la propia. */
export function categoryColor(c: string): string {
  const b = BUILTIN.get(c)
  if (b) return b.color
  let h = 0
  for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return CUSTOM_COLORS[h % CUSTOM_COLORS.length]
}

/** Categorías propias usadas en los gastos (para ofrecerlas de nuevo). */
export function customCategories(expenses: Pick<Expense, 'category'>[]): string[] {
  const seen = new Set<string>()
  for (const e of expenses) if (!isBuiltinCategory(e.category) && e.category) seen.add(e.category)
  return [...seen].sort((a, b) => a.localeCompare(b, lang()))
}

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'MXN', 'BRL'] as const

/** Moneda por defecto según la región del teléfono. */
export function defaultCurrency(deviceLocale = typeof navigator !== 'undefined' ? navigator.language : 'es-ES'): string {
  const region = deviceLocale.split('-')[1]?.toUpperCase()
  const byRegion: Record<string, string> = { US: 'USD', GB: 'GBP', CH: 'CHF', MX: 'MXN', BR: 'BRL' }
  return (region && byRegion[region]) || 'EUR'
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(locale(), { style: 'currency', currency }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

/** "12,50" "12.50" "1.234,56" "1,234.56" → número. Devuelve undefined si no es un importe. */
export function parseAmount(s: string): number | undefined {
  const t = s.trim().replace(/[^\d.,-]/g, '')
  if (!t || !/\d/.test(t)) return undefined
  const lastComma = t.lastIndexOf(',')
  const lastDot = t.lastIndexOf('.')
  let norm: string
  if (lastComma >= 0 && lastDot >= 0) {
    // El último separador es el decimal; el otro, de miles.
    norm = lastComma > lastDot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  } else if (lastComma >= 0) {
    // "1,234" o "12,345,678" son miles; "12,5" o "12,50", decimales.
    norm = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.')
  } else {
    norm = /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t
  }
  const n = Number(norm)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined
}

// ── Estadísticas ──────────────────────────────────────────────────────────

export interface Totals {
  /** Moneda con más gasto en el conjunto (la de las gráficas). */
  currency: string
  total: number
  count: number
  /** Totales en otras monedas, si las hay (no se mezclan). */
  others: { currency: string; total: number }[]
  byCategory: { category: string; total: number; count: number }[]
  /** Por mes "yyyy-mm", en orden cronológico. */
  byMonth: { month: string; total: number }[]
}

export function totals(expenses: Expense[], fallbackCurrency = defaultCurrency()): Totals {
  const perCur = new Map<string, number>()
  for (const e of expenses) perCur.set(e.currency, (perCur.get(e.currency) ?? 0) + e.amount)
  const currency = [...perCur.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallbackCurrency
  const main = expenses.filter((e) => e.currency === currency)
  const cat = new Map<string, { total: number; count: number }>()
  const mon = new Map<string, number>()
  for (const e of main) {
    const c = cat.get(e.category) ?? { total: 0, count: 0 }
    c.total += e.amount
    c.count++
    cat.set(e.category, c)
    const m = e.date.slice(0, 7)
    mon.set(m, (mon.get(m) ?? 0) + e.amount)
  }
  const r2 = (n: number) => Math.round(n * 100) / 100
  return {
    currency,
    total: r2(main.reduce((a, e) => a + e.amount, 0)),
    count: main.length,
    others: [...perCur.entries()].filter(([c]) => c !== currency).map(([c, t]) => ({ currency: c, total: r2(t) })),
    byCategory: [...cat.entries()].map(([category, v]) => ({ category, total: r2(v.total), count: v.count })).sort((a, b) => b.total - a.total),
    byMonth: [...mon.entries()].map(([month, total]) => ({ month, total: r2(total) })).sort((a, b) => a.month.localeCompare(b.month)),
  }
}

/** Meses consecutivos (yyyy-mm) entre dos fechas, ambos incluidos. */
export function monthRange(from: LocalDate, to: LocalDate): string[] {
  const out: string[] = []
  let y = Number(from.slice(0, 4))
  let m = Number(from.slice(5, 7))
  const ey = Number(to.slice(0, 4))
  const em = Number(to.slice(5, 7))
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    if (++m > 12) {
      m = 1
      y++
    }
  }
  return out
}

export function monthLabel(month: string, long = false): string {
  const d = parseLocalDate(`${month}-01`)
  const s = d.toLocaleDateString(locale(), long ? { month: 'long', year: 'numeric' } : { month: 'short' })
  return s.charAt(0).toUpperCase() + s.slice(1).replace('.', '')
}

export function inRange(e: Pick<Expense, 'date'>, from?: LocalDate, to?: LocalDate): boolean {
  return (!from || e.date >= from) && (!to || e.date <= to)
}

// ── Lectura de facturas (texto reconocido → propuesta) ───────────────────

export interface InvoiceGuess {
  amount?: number
  date?: LocalDate
  vendor?: string
  currency?: string
  category?: ExpenseCategoryKey
}

const TOTAL_WORDS = /\b(total(?:\s+a\s+pagar|\s+factura|\s+eur|\s+€)?|importe\s+total|a\s+pagar|amount\s+due|grand\s+total|total\s+due|montant|gesamt(?:betrag)?|summe|totale|importo|valor\s+total)\b/i
const SUBTOTAL_WORDS = /\b(subtotal|base\s+imponible|neto|iva|vat|tva|mwst|ust|i\.v\.a|imposto|cambio|entregado|efectivo|tarjeta|change|cash)\b/i
const AMOUNT_RE = /(?:€|EUR|\$|£|USD|GBP|CHF)?\s*(-?\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})|-?\d+(?:[.,]\d{2}))\s*(?:€|EUR|\$|£|USD|GBP|CHF)?/g

function currencyIn(s: string): string | undefined {
  if (/€|\bEUR\b/i.test(s)) return 'EUR'
  if (/£|\bGBP\b/i.test(s)) return 'GBP'
  if (/\bCHF\b/i.test(s)) return 'CHF'
  if (/\bMXN\b/i.test(s)) return 'MXN'
  if (/R\$|\bBRL\b/i.test(s)) return 'BRL'
  if (/\$|\bUSD\b/i.test(s)) return 'USD'
  return undefined
}

function amountsIn(line: string): number[] {
  const out: number[] = []
  for (const m of line.matchAll(AMOUNT_RE)) {
    const n = parseAmount(m[1].replace(/\s/g, ''))
    if (n !== undefined && n > 0 && n < 100000) out.push(n)
  }
  return out
}

function dateIn(text: string, today = new Date()): LocalDate | undefined {
  const ok = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000) return undefined
    const dt = new Date(y, m - 1, d)
    if (dt.getMonth() !== m - 1 || dt > today) return undefined
    return toLocalDate(dt)
  }
  // dd/mm/aaaa, dd-mm-aa, dd.mm.aaaa (formato europeo, el habitual en facturas de la app)
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)) {
    const r = ok(Number(m[3]), Number(m[2]), Number(m[1])) ?? ok(Number(m[3]), Number(m[1]), Number(m[2]))
    if (r) return r
  }
  // aaaa-mm-dd
  for (const m of text.matchAll(/\b(20\d{2})[/.-](\d{1,2})[/.-](\d{1,2})\b/g)) {
    const r = ok(Number(m[1]), Number(m[2]), Number(m[3]))
    if (r) return r
  }
  return undefined
}

const CATEGORY_HINTS: [ExpenseCategoryKey, RegExp][] = [
  ['vet', /veterinari|vet\b|clínica|clinica|clinic|tierarzt|tierklinik|vétérinaire|hospital|consulta|vacuna|vaccin|impfung/i],
  ['insurance', /seguro|insurance|assurance|versicherung|assicurazion|póliza|poliza|policy/i],
  ['grooming', /peluquer|groom|toilettage|hundesalon|tolettatura|baño|lavado/i],
  ['medication', /farmacia|pharmac|apotheke|medicamento|comprimidos|mg\b/i],
  ['food', /pienso|comida|alimento|food|futter|nourriture|crocchette|ração|kibble|zooplus|tiendanimal|kiwoko/i],
  ['accessories', /correa|collar|juguete|cama|transportín|leash|toy|spielzeug|jouet/i],
]

/** Propone importe, fecha, comercio, moneda y categoría a partir del texto reconocido de una factura. */
export function guessInvoice(text: string, today = new Date()): InvoiceGuess {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const g: InvoiceGuess = {}

  // Importe: primero las líneas con «total» (y no «subtotal»/«IVA»); si no hay, el mayor importe del documento.
  let best: number | undefined
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (!TOTAL_WORDS.test(l) || SUBTOTAL_WORDS.test(l)) continue
    const here = amountsIn(l)
    const next = here.length ? here : amountsIn(lines[i + 1] ?? '')
    if (next.length) best = Math.max(best ?? 0, ...next)
  }
  if (best === undefined) {
    const all = lines.filter((l) => !SUBTOTAL_WORDS.test(l)).flatMap(amountsIn)
    if (all.length) best = Math.max(...all)
  }
  g.amount = best
  g.currency = currencyIn(text)
  g.date = dateIn(text, today)

  // Comercio: la primera línea con letras que no sea un dato (fecha, NIF, teléfono, «factura»…).
  g.vendor = lines
    .slice(0, 8)
    .find(
      (l) =>
        /[a-záéíóúñü]{3,}/i.test(l) &&
        !/factura|invoice|facture|rechnung|fattura|ticket|recibo|receipt|fecha|date|nif|cif|tel|www\.|@|\d{5,}/i.test(l) &&
        l.length <= 40,
    )
    ?.replace(/\s{2,}/g, ' ')

  for (const [cat, re] of CATEGORY_HINTS) {
    if (re.test(text)) {
      g.category = cat
      break
    }
  }
  return g
}

// ── Exportación ───────────────────────────────────────────────────────────

const csvCell = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** CSV con «;» (lo abre bien Excel en español) y el importe con punto decimal. */
export function expensesCsv(expenses: Expense[], petName: string): string {
  const head = [tl('Fecha'), tl('Mascota'), tl('Categoría'), tl('Proveedor'), tl('Importe'), tl('Moneda'), tl('Nota'), tl('Factura')]
  const rows = [...expenses]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, petName, categoryLabel(e.category), e.vendor ?? '', e.amount.toFixed(2), e.currency, e.note ?? '', e.attachment ? tl('Sí') : tl('No')])
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n'
}

export const todayLocal = () => toLocalDate(new Date())
