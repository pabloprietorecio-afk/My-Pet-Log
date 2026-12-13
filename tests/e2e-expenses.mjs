// Gastos y facturas: lista, estadísticas, hoja de nuevo gasto (con factura «compartida» simulada) y exportación.
// Uso: npm run dev -- --port 5199  y después  node tests/e2e-expenses.mjs
import { chromium } from 'playwright-core'
const BASE = process.env.PETLOG_URL ?? 'http://localhost:5199/'
const OUT = process.env.SHOTS ?? '/tmp/exp'
const LANG = process.env.LANG_UI ?? 'es'
import { readFileSync } from 'node:fs'
const DICT = LANG === 'es' ? {} : JSON.parse(readFileSync(new URL(`../src/i18n/${LANG}.ts`, import.meta.url), 'utf8').split('= ').slice(1).join('= ').split('\nexport default d')[0])
const T = (es, ...a) => (DICT[es] ?? es).replace(/\{(\d)\}/g, (_, i) => a[i])
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
let pass = 0
const fails = []
const ok = (c, m) => { if (c) pass++; else fails.push(m); console.log(c ? '  ✓' : '  ✗', m) }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, locale: LANG === 'es' ? 'es-ES' : LANG })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript((l) => { try { localStorage.setItem('petlog-lang', l) } catch {} }, LANG)
await page.goto(BASE)
await page.waitForFunction(() => window.__petlog, null, { timeout: 15000 })
const id = await page.evaluate(async () => {
  const r = window.__petlog.repo
  await r.wipeAll()
  const p = await r.createPet({ name: 'Luna', species: 'dog', sex: 'female', vet: {}, conditions: [], allergies: [] })
  const y = new Date().getFullYear()
  const m = new Date().getMonth() + 1
  const ds = (mm, d) => `${y}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const add = (mm, d, amount, category, vendor, note) => mm <= m && r.addExpense({ petId: p.id, date: ds(mm, d), amount, currency: 'EUR', category, vendor, note })
  await add(1, 12, 49.99, 'food', 'Tiendanimal', 'Pienso 12 kg')
  await add(2, 3, 63.5, 'vet', 'Clínica Los Robles', 'Vacuna anual')
  await add(3, 20, 18.9, 'medication', 'Farmacia Sol')
  await add(4, 9, 32, 'grooming', 'Peluquería Lola')
  await add(5, 2, 49.99, 'food', 'Tiendanimal')
  await add(6, 15, 120, 'insurance', 'Seguro anual')
  await add(7, 7, 25.4, 'accessories', 'Kiwoko', 'Correa nueva')
  await add(8, 1, 49.99, 'food', 'Tiendanimal')
  await add(9, 22, 85, 'vet', 'Clínica Los Robles', 'Analítica')
  await add(10, 4, 40, 'Adiestramiento', 'Escuela canina')
  await add(11, 2, 52.3, 'food', 'Tiendanimal')
  await add(m, 1, 35, 'vet', 'Clínica Los Robles', 'Revisión')
  return p.id
})
const noScroll = async (name) => {
  const v = await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight)
  ok(v <= 1, `${name}: sin scroll (${v}px)`)
}
await page.goto(`${BASE}#/pet/${id}/hoy`)
await page.waitForTimeout(800)
await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Más' }).click()
await page.screenshot({ path: `${OUT}/0-mas.png` })
ok(await page.getByRole('link', { name: /Gastos y facturas/ }).isVisible(), 'gastos en «Más», sección Veterinario')
await page.getByRole('link', { name: /Gastos y facturas/ }).click()
await page.waitForTimeout(800)
await noScroll('lista')
await page.screenshot({ path: `${OUT}/1-lista.png` })
ok((await page.locator('.inv-total b').innerText()).includes('€'), 'total del año en euros')
await page.getByRole('radio', { name: T('Estadísticas') }).click()
await page.waitForTimeout(500)
await noScroll('estadísticas')
await page.screenshot({ path: `${OUT}/2-estadisticas.png` })
await page.getByRole('radio', { name: T('Gastos') }).click()
// Factura «compartida» simulada (en el teléfono llega desde WhatsApp/correo)
await page.evaluate(async () => {
  const m = await import('/src/platform/shareIn.ts')
  const c = document.createElement('canvas'); c.width = 400; c.height = 560
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 560); g.fillStyle = '#123'; g.font = 'bold 22px sans-serif'; g.fillText('CLÍNICA LOS ROBLES', 30, 60); g.font = '18px sans-serif'; g.fillText('TOTAL 63,50 €', 30, 480)
  m._setIncoming({ name: 'factura.jpg', mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.8) })
})
await page.goto(`${BASE}#/pet/${id}/gastos?factura=1`)
await page.waitForTimeout(900)
ok(await page.getByRole('dialog', { name: T('Nuevo gasto') }).isVisible(), 'la factura compartida abre «Nuevo gasto»')
ok(await page.locator('.inv-att img').isVisible(), 'se ve la factura adjunta')
await page.locator('#ex-amount').fill('63,50')
await page.getByRole('radio', { name: T('Veterinario') }).click()
await page.locator('#ex-vendor').fill('Clínica Los Robles')
await page.screenshot({ path: `${OUT}/3-nuevo.png` })
await page.getByRole('button', { name: new RegExp('^' + esc(T('Guardar · {0}', 'X').split('X')[0]) + '.*63[.,]50') }).click()
await page.waitForTimeout(600)
ok((await page.locator('.prow').filter({ hasText: /63[.,]50/ }).count()) >= 1, 'el gasto aparece en la lista')
ok((await page.locator('.clip').count()) >= 1, 'marcado con factura 📎')
await page.getByRole('button', { name: T('Enviar al seguro') }).click()
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/4-exportar.png` })
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), page.getByRole('button', { name: new RegExp('^' + esc(T('Enviar {0} gastos · {1}', '9', '').split('9')[0]) + '\\d+') }).click()])
ok(!!dl, 'genera el PDF')
if (dl) {
  await dl.saveAs(`${OUT}/gastos.pdf`)
  ok(dl.suggestedFilename().endsWith('.pdf'), `nombre ${dl.suggestedFilename()}`)
}
ok(errors.length === 0, 'sin errores de JavaScript ' + errors.join(' | '))
await browser.close()
console.log(`\n${pass} ok, ${fails.length} fallos`)
if (fails.length) process.exit(1)
