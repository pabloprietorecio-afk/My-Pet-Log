// Dictado en los campos de nota con la onda (como en A Chess Way): node tests/e2e-dictate.mjs
// Requiere `npm run dev -- --port 5199`. Simula el reconocimiento de voz y usa el micro falso de Chrome (un pitido).
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const OUT = process.env.SHOTS ?? new URL('./.out/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fails = 0
const ok = (c, m) => (console.log(c ? '  ✓' : '  ✗', m), c ? pass++ : fails++)

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
})
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', permissions: ['microphone'] })
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push(e.message))
// Reconocimiento falso: dice la frase en trozos y termina cuando se le pide parar (o a los 4 s).
await page.addInitScript(() => {
  try {
    class FakeSR {
      constructor() { this.lang = ''; window.__srLang = null }
      start() {
        window.__srLang = this.lang
        const words = ['se ha', 'se ha comido', 'se ha comido un calcetín']
        words.forEach((w, i) => setTimeout(() => this.onresult?.({ results: [[{ transcript: w }]] }), 1400 + i * 500))
        this._t = setTimeout(() => this.stop(), 5000)
      }
      stop() { clearTimeout(this._t); setTimeout(() => this.onend?.(), 50) }
      abort() { this.stop() }
    }
    window.SpeechRecognition = FakeSR
    window.webkitSpeechRecognition = FakeSR
  } catch {}
})
await page.goto('http://localhost:5199/')
await page.waitForFunction(() => window.__petlog, null, { timeout: 15000 })
const petId = await page.evaluate(async () => {
  const r = window.__petlog.repo
  const p = await r.createPet({ name: 'Oso', species: 'dog', sex: 'male', vet: {}, conditions: [], allergies: [] })
  return p.id
})
await page.goto(`http://localhost:5199/#/pet/${petId}/hoy`)
await page.getByRole('button', { name: /^Otro/ }).first().click()
const mic = page.getByRole('button', { name: 'Dictar por voz' })
await mic.waitFor()
ok(await mic.isVisible(), 'el campo «Qué ha pasado» tiene micro')
await mic.click()
await page.waitForTimeout(900)
await page.screenshot({ path: `${OUT}/dictado-1-onda.png` })
ok(await page.locator('.dictate.on .vwave > span').count() === 25, 'mientras escucha, la onda de 25 barras dentro del campo')
const heights = await page.locator('.dictate-wave > span').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
ok(Math.max(...heights) > Math.min(...heights) + 4, `las barras se mueven con el sonido (${Math.min(...heights).toFixed(0)}–${Math.max(...heights).toFixed(0)} px)`)
ok(await page.getByRole('button', { name: 'Parar el dictado' }).isVisible(), 'el micro pasa a «Parar»')
await page.waitForTimeout(1900)
await page.screenshot({ path: `${OUT}/dictado-2-texto.png` })
ok((await page.locator('#ev-note').inputValue()) === 'Se ha comido un calcetín', 'escribe lo que se dice, con mayúscula')
ok(await page.locator('.dictate-wave.compact').isVisible(), 'con texto, la onda se encoge junto al botón')
ok((await page.evaluate(() => window.__srLang)) === 'es-ES', 'dicta en el idioma de la app')
await page.getByRole('button', { name: 'Parar el dictado' }).click()
await page.waitForTimeout(400)
ok(await page.getByRole('button', { name: 'Dictar por voz' }).isVisible(), 'al parar vuelve el micro')
ok((await page.locator('.vwave').count()) === 0, 'y la onda desaparece')
// Segundo dictado: se añade detrás
await page.locator('#ev-note').fill('Ha vomitado.')
await page.getByRole('button', { name: 'Dictar por voz' }).click()
await page.waitForTimeout(2600)
await page.getByRole('button', { name: 'Parar el dictado' }).click()
await page.waitForTimeout(300)
ok((await page.locator('#ev-note').inputValue()) === 'Ha vomitado. Se ha comido un calcetín', 'un segundo dictado se añade detrás')
const box = await page.locator('.sheet').first().evaluate((e) => e.scrollHeight <= e.clientHeight + 1)
ok(box, 'la hoja sigue sin scroll')
await page.screenshot({ path: `${OUT}/dictado-3-final.png` })
// Otros campos de nota
await page.keyboard.press('Escape')
await page.goto(`http://localhost:5199/#/pet/${petId}/gastos`)
await page.getByRole('button', { name: 'Añadir gasto' }).click()
ok(await page.locator('.dictate #ex-note').count() === 1 && await page.getByRole('button', { name: 'Dictar por voz' }).isVisible(), 'también en la nota de un gasto')
ok(errs.length === 0, 'sin errores en la página ' + errs.join(' | '))
console.log(`${pass} ok, ${fails} fallos`)
await browser.close()
process.exit(fails ? 1 : 0)
