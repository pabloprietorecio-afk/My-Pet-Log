import {readExpensesCsv} from './expenseImport'
import {encodeReport} from './portable'
import {expensesCsv} from '../domain/expenses'
/**
 * Informe de gastos para la aseguradora: resumen en la primera página y, detrás, cada factura
 * (las fotos como página A4 y los PDF con sus páginas originales).
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { categoryLabel, formatMoney, totals } from '../domain/expenses'
import type { Expense, Pet } from '../domain/types'
import { formatDateShort } from '../domain/time'
import { tl } from '../i18n'

const A4: [number, number] = [595.28, 841.89]
const NAVY = rgb(0.06, 0.11, 0.31)
const MUTED = rgb(0.38, 0.42, 0.5)
const LINE = rgb(0.86, 0.88, 0.92)

/** Las fuentes estándar de PDF solo tienen WinAnsi: se quitan emojis y caracteres raros. */
const safe = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[^\x20-\x7e -ÿ€–—…•]/g, '')

function fit(text: string, font: PDFFont, size: number, max: number): string {
  let t = safe(text)
  if (font.widthOfTextAtSize(t, size) <= max) return t
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > max) t = t.slice(0, -1)
  return `${t}…`
}

const bytes = (dataUrl: string) => {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export interface ExpensesReportInput {
  pet: Pet
  expenses: Expense[]
  periodLabel: string
  includeInvoices: boolean
}

export async function renderExpensesPdf(o: ExpensesReportInput): Promise<Blob> {
  const doc = await PDFDocument.create()
  doc.setTitle(safe(tl('Gastos de {0}', o.pet.name)))
  doc.setProducer('Mimuko')
  if(o.expenses.length)doc.setKeywords([encodeReport(readExpensesCsv(expensesCsv(o.expenses,o.pet.name)))])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const list = [...o.expenses].sort((a, b) => a.date.localeCompare(b.date))
  const t = totals(list)

  let page: PDFPage = doc.addPage(A4)
  const M = 48
  const W = A4[0] - M * 2
  let y = A4[1] - M

  const header = () => {
    page.drawText(safe(tl('Gastos de {0}', o.pet.name)), { x: M, y: y - 22, size: 22, font: bold, color: NAVY })
    y -= 40
    page.drawText(safe(`${o.periodLabel} · ${tl('Generado el {0}', formatDateShort(new Date()))}`), { x: M, y, size: 10.5, font, color: MUTED })
    y -= 26
  }
  header()

  // Resumen por categoría
  page.drawText(safe(tl('Resumen')), { x: M, y, size: 13, font: bold, color: NAVY })
  y -= 18
  for (const c of t.byCategory) {
    page.drawText(fit(`${categoryLabel(c.category)} (${c.count})`, font, 11, W - 120), { x: M, y, size: 11, font })
    const v = safe(formatMoney(c.total, t.currency))
    page.drawText(v, { x: M + W - font.widthOfTextAtSize(v, 11), y, size: 11, font })
    y -= 16
  }
  page.drawLine({ start: { x: M, y: y + 6 }, end: { x: M + W, y: y + 6 }, thickness: 1, color: LINE })
  const tot = safe(formatMoney(t.total, t.currency))
  page.drawText(safe(tl('Total')), { x: M, y: y - 10, size: 12.5, font: bold })
  page.drawText(tot, { x: M + W - bold.widthOfTextAtSize(tot, 12.5), y: y - 10, size: 12.5, font: bold })
  y -= 26
  for (const x of t.others) {
    const v = safe(formatMoney(x.total, x.currency))
    page.drawText(safe(tl('Además, en {0}', x.currency)), { x: M, y, size: 10.5, font, color: MUTED })
    page.drawText(v, { x: M + W - font.widthOfTextAtSize(v, 10.5), y, size: 10.5, font, color: MUTED })
    y -= 15
  }
  y -= 14

  // Detalle
  const cols = [
    { label: tl('Fecha'), w: 70 },
    { label: tl('Categoría'), w: 110 },
    { label: tl('Proveedor / nota'), w: W - 70 - 110 - 90 - 30 },
    { label: tl('Factura'), w: 30 },
    { label: tl('Importe'), w: 90 },
  ]
  const head = () => {
    let x = M
    for (const [i, c] of cols.entries()) {
      const tx = safe(c.label)
      const right = i === cols.length - 1
      page.drawText(tx, { x: right ? x + c.w - bold.widthOfTextAtSize(tx, 9.5) : x, y, size: 9.5, font: bold, color: MUTED })
      x += c.w
    }
    y -= 6
    page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 1, color: LINE })
    y -= 14
  }
  page.drawText(safe(tl('Detalle')), { x: M, y, size: 13, font: bold, color: NAVY })
  y -= 20
  head()
  list.forEach((e, idx) => {
    if (y < M + 20) {
      page = doc.addPage(A4)
      y = A4[1] - M
      head()
    }
    const cells = [
      formatDateShort(e.date),
      categoryLabel(e.category),
      [e.vendor, e.note].filter(Boolean).join(' · '),
      e.attachment ? `#${idx + 1}` : '–',
      formatMoney(e.amount, e.currency),
    ]
    let x = M
    cells.forEach((c, i) => {
      const w = cols[i].w
      const tx = fit(c, font, 10, w - 6)
      const right = i === cells.length - 1
      page.drawText(tx, { x: right ? x + w - font.widthOfTextAtSize(tx, 10) : x, y, size: 10, font })
      x += w
    })
    y -= 16
  })
  y -= 10
  if (y > M + 30) {
    page.drawText(safe(tl('Datos introducidos por el propietario en Mimuko. Las facturas originales van a continuación.')), { x: M, y, size: 8.5, font, color: MUTED })
  }

  // Facturas
  if (o.includeInvoices) {
    for (const [idx, e] of list.entries()) {
      const a = e.attachment
      if (!a) continue
      const caption = safe(`#${idx + 1} · ${formatDateShort(e.date)} · ${categoryLabel(e.category)} · ${formatMoney(e.amount, e.currency)}${e.vendor ? ` · ${e.vendor}` : ''}`)
      try {
        if (a.mime === 'application/pdf') {
          const src = await PDFDocument.load(bytes(a.data), { ignoreEncryption: true })
          const pages = await doc.copyPages(src, src.getPageIndices())
          pages.forEach((p, i) => {
            doc.addPage(p)
            if (i === 0) p.drawText(caption, { x: 18, y: 12, size: 8, font, color: MUTED })
          })
        } else {
          const img = a.mime === 'image/png' ? await doc.embedPng(bytes(a.data)) : await doc.embedJpg(bytes(a.data))
          const p = doc.addPage(A4)
          p.drawText(caption, { x: M, y: A4[1] - M + 10, size: 10, font: bold, color: NAVY })
          const maxW = A4[0] - M * 2
          const maxH = A4[1] - M * 2 - 20
          const s = Math.min(maxW / img.width, maxH / img.height, 1.6)
          const w = img.width * s
          const h = img.height * s
          p.drawImage(img, { x: (A4[0] - w) / 2, y: A4[1] - M - 20 - h, width: w, height: h })
        }
      } catch {
        const p = doc.addPage(A4)
        p.drawText(caption, { x: M, y: A4[1] - M, size: 10, font: bold, color: NAVY })
        p.drawText(safe(tl('No se pudo incluir esta factura ({0}).', a.name)), { x: M, y: A4[1] - M - 20, size: 10, font, color: MUTED })
      }
    }
  }
  const out = await doc.save()
  return new Blob([out as BlobPart], { type: 'application/pdf' })
}
