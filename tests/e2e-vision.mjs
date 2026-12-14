import {chromePath} from './chrome.mjs'
// Dev-server integration test. Only synthetic pages; never contact a live AI provider.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox'],
})
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 720 }, locale: 'es-ES' })
  page.setDefaultTimeout(7500)
  const base = process.env.PETLOG_URL || 'http://localhost:5199/'
  await page.route('**/*', (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()))
  await page.route('**/src/clinic/passportVision.ts*', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `export async function scanWithConsent(images,professional){
 window.testCalls=(window.testCalls||0)+1
 if(professional||images.length!==1)throw Error()
 return {pet:{name:'Sol',species:'cat',microchip:'000111222333444'},records:[{kind:'vaccine',product:'V-test',date:'2025-03-10',validUntil:'2026-03-10'},{kind:'deworming',product:'D-test',date:'2025-04-04'}]}}`,
    }),
  )
  await page.goto(base)
  const click = (s) => page.getByText(s, { exact: false }).first().click()
  await click('Soy dueño de una mascota')
  await page.locator('.passport').first().click()
  const [file] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Galería', exact: true }).click()])
  await file.setFiles({ name: 'demo.png', mimeType: 'image/png', buffer: await page.screenshot() })
  await click('Incluir en IA visual')
  const button = page.getByRole('button', { name: /Analizar con IA/ })
  assert.equal(await button.isDisabled(), true)
  assert.equal(await page.evaluate(() => window.testCalls || 0), 0)
  await click('Tengo permiso')
  await button.click()
  await page.waitForFunction(() => document.querySelector('#scan-name')?.value === 'Sol')
  assert.equal(await page.evaluate(() => window.testCalls), 1)
  await click('V-test')
  assert.equal(await page.locator('#scan-nextDate').inputValue(), '')
  assert.equal(await page.locator('#scan-validUntil').inputValue(), '2026-03-10')
  await click('Añadir y revisar otro')
  await click('D-test')
  assert.equal(await page.locator('#scan-validUntil').inputValue(), '')
  await click('He comprobado')
  await click('Aplicar a la ficha')
  await click('Crear mascota')
  await page.locator('.passport').first().waitFor()
  await page.waitForFunction(() => location.hash.includes('/hoy'))
  console.log('Consent and review OK')
} finally {
  await browser.close()
}
