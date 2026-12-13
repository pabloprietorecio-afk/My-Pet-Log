import {chromePath} from './chrome.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 360, height: 740 }, locale: 'es-ES' })
const base = process.env.PETLOG_URL || 'http://localhost:5199/'
page.setDefaultTimeout(5000)
page.on('pageerror', console.error)
try {
  await page.goto(base)
  await page.getByText('Soy dueño de una mascota').waitFor()
  await page.screenshot({ path: '/tmp/profile.png' })
  await page.getByText('Soy dueño de una mascota').click()
  await page.getByText('Añadir mi mascota').waitFor()
  await page.getByText('Cambiar de perfil').click()
  await page.getByText('Soy profesional veterinario').click()
  await page.getByRole('navigation').waitFor()
  await page.goto(base + '#/')
  await page.waitForURL(/profesional$/)
  await page.screenshot({ path: '/tmp/pro.png' })
  for (const name of ['Agenda', 'Consultas', 'Gestión']) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('dialog').waitFor()
    if (name !== 'Gestión') await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: 'Cambiar de perfil' }).click()
  await page.getByText('Soy dueño de una mascota').click()
  await page.getByText('Añadir mi mascota').waitFor()
  await page.reload()
  await page.getByText('Añadir mi mascota').waitFor()
  await page.evaluate(async () => {
    for (const name of ['Uno', 'Dos'])
      await window.__petlog.repo.createPet(
        { name, species: 'dog', sex: 'female', vet: {}, conditions: [], allergies: [] },
        12,
      )
  })
  await page.goto(base + '#/nueva')
  await page.getByLabel('Nombre', { exact: true }).fill('Tres')
  await page.getByRole('button', { name: 'Crear mascota' }).click()
  await page.waitForURL(/\/hoy$/)
  assert.equal(await page.evaluate(async () => (await window.__petlog.repo.listPets()).length), 3)
  console.log('Profiles and third pet OK')
} finally {
  await browser.close()
}
