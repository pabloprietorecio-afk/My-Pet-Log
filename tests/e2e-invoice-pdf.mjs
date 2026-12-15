import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { chromium } from 'playwright-core'
import { chromePath } from './chrome.mjs'

const pdf = await PDFDocument.create()
const sheet = pdf.addPage([600, 800])
function cell(text, x, y) {
  sheet.drawText(text, { x, y, size: 10 })
}
cell('CLINICA VETERINARIA DE EJEMPLO', 20, 750)
cell('Fecha Factura: 26/11/2025', 20, 700)
cell('Núm Factura: F123', 20, 680)
// Primero se escriben los conceptos, después sus importes, como en un PDF por columnas.
cell('Concepto', 20, 600)
cell('Vacuna', 20, 580)
cell('Fipronilo', 20, 560)
cell('Importe', 400, 600)
cell('26,62', 400, 580)
cell('12,50', 400, 560)
cell('BI IVA Total', 20, 100)
cell('Total', 420, 100)
cell('39,12 €', 505, 100)
const data = await pdf.saveAsBase64({ dataUri: true })
const browser = await chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  await page.goto(process.env.PETLOG_URL ?? 'http://localhost:5199/')
  await page.waitForFunction(() => window.__petlog)
  const id = await page.evaluate(async data => {
    const pet = await window.__petlog.repo.createPet({ name: 'Oso', species: 'dog', sex: 'male', vet: {}, conditions: [], allergies: [] })
    const { setIncomingInvoice } = await import('/src/platform/shareIn.ts')
    setIncomingInvoice({ name: 'factura.pdf', mime: 'application/pdf', data })
    return pet.id
  }, data)
  await page.evaluate(id => { location.hash = '/pet/' + id + '/gastos?factura=1' }, id)
  await page.waitForFunction(() => document.querySelector('#ex-amount')?.value === '39,12')
  assert.equal(await page.locator('#ex-date').inputValue(), '2025-11-26')
  assert.equal(await page.locator('#ex-vendor').inputValue(), 'CLINICA VETERINARIA DE EJEMPLO')
  assert.equal(await page.locator('#ex-note').inputValue(), '#F123 · Vacuna · Fipronilo')
  await page.getByRole('button', { name: /Guardar · 39,12/ }).click()
  const saved = await page.evaluate(async id => (await window.__petlog.repo.listExpenses(id))[0], id)
  assert.equal(saved.amount, 39.12)
  assert.equal(saved.category, 'vet')
  assert.equal(saved.currency, 'EUR')
  assert.equal(saved.attachment.data, data)
  console.log('PDF compartido leído y guardado con sus campos y adjunto.')
} finally {
  await browser.close()
}
