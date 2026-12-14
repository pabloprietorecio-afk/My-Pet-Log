import {chromePath} from './chrome.mjs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
const server = await createServer({ server: { port: 5236, host: '127.0.0.1' } })
await server.listen()
const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
    locale: 'es-ES',
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(5000)
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const dialog = (name) => page.getByRole('dialog', { name, exact: true })
  const dismiss = async () => button('Cerrar').tap()
  const base = 'http://127.0.0.1:5236/'
  await page.goto(base)
  await page.getByText('Soy dueño de una mascota').tap()
  await page.getByText('Añadir mi mascota').waitFor()
  await page.goto(base + '#/ajustes')
  await button('General').waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.locator('.settings-menu button').count(), 3)
  await button('Datos y privacidad').tap()
  const privacy = dialog('Datos y privacidad')
  const deletion = privacy.getByRole('link', {name:'Solicitar la eliminación de mi cuenta', exact:true})
  const url = 'https://pabloprietorecio-afk.github.io/My-Pet-Log/eliminar-cuenta/'
  assert.equal(await deletion.getAttribute('href'), url)
  assert.ok(await privacy.getByText('Solo en este dispositivo. No elimina tu cuenta.').isVisible())
  // Capture navigation, do not open a mail app or contact anyone.
  await page.evaluate(() => {
    window.open = (url) => { window.__testedDeletionDestination = url; return { opener: null } }
  })
  await deletion.tap()
  assert.equal(await page.evaluate(() => window.__testedDeletionDestination), url)
  assert.ok(await privacy.isVisible())
  await dismiss()

  for (const [width, height, size] of [
    [360, 740, 16],
    [320, 520, 21],
    [640, 320, 19],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate((px) => (document.documentElement.style.fontSize = px + 'px'), size)
    for (const name of ['General', 'Mimuko', 'Datos y privacidad']) {
      await button(name).tap()
      const sheet = dialog(name)
      await sheet.waitFor()
      assert.ok(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth))
      assert.ok(
        await sheet
          .locator('.list')
          .evaluateAll((lists) => lists.every((el) => el.scrollHeight <= el.clientHeight + 1)),
      )
      const last = sheet.locator('.list-item').last()
      await last.scrollIntoViewIfNeeded()
      assert.ok(
        await last.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 6))
        }),
      )
      await dismiss()
    }
  }
  await button('General').tap()
  await button(/^Apariencia/).tap()
  await page.getByRole('radio', { name: 'Oscuro' }).tap()
  await page.keyboard.press('Escape')
  await dialog('General').waitFor()
  await dismiss()
  await button('Datos y privacidad').tap()
  await button(/^Copia de seguridad/).tap()
  await dialog('Copia de seguridad').waitFor()
  await page.getByRole('checkbox', { name: 'Cifrar con contraseña' }).uncheck()
  await button('Guardar copia en un archivo').tap()
  const confirmation = page.getByRole('alertdialog')
  await confirmation.getByRole('button', { name: 'Guardar', exact: true }).waitFor()
  await confirmation.getByRole('button', { name: 'Cancelar' }).tap()
  await dismiss()
  await button(/^Borrar todos los datos/).tap()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).tap()
  await dialog('Datos y privacidad').waitFor()
  await dismiss()
  console.log('OK: categorías, desplazamiento, cambio de tema, copia y cancelación del borrado')
} finally {
  await browser.close()
  await server.close()
}
