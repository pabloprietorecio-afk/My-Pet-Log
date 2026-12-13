import {chromePath} from './chrome.mjs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
const server = await createServer({ server: { port: 5233, host: '127.0.0.1' } })
await server.listen()
const b = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox'],
})
const p = await b.newPage({
  viewport: { width: 360, height: 740 },
  hasTouch: true,
  isMobile: true,
  locale: 'es-ES',
})
p.on('pageerror', (e) => console.log(e.message))
p.setDefaultTimeout(5000)
try {
  await p.goto('http://127.0.0.1:5233/#/nueva')
  const field = p.locator('#p-breed')
  await p.locator('#p-name').fill('Nube')
  await field.tap()
  const first = p.getByRole('listbox').getByRole('option').first()
  await first.waitFor()
  assert.match(await first.innerText(), /^A/)
  await field.fill('Golden Dood')
  await p.getByRole('option', { name: 'Goldendoodle' }).tap()
  assert.equal(await field.inputValue(), 'Goldendoodle')
  const icon = p.getByRole('button', { name: 'Icono', exact: true })
  await icon.tap()
  await p.getByRole('button', { name: 'Icono 3', exact: true }).tap()
  await icon.tap()
  await p.getByRole('button', { name: 'Automático', exact: true }).tap()
  await p.getByRole('radio', { name: 'Gato', exact: true }).tap()
  await field.tap()
  assert.equal(await first.innerText(), 'Abisinio')
  await field.fill('siam')
  await p.getByRole('option', { name: 'Siamés', exact: true }).tap()
  assert.equal(await field.inputValue(), 'Siamés')
  await p.getByRole('radio', { name: 'Otro', exact: true }).tap()
  await p.locator('#p-animal').fill('Caballo')
  await field.fill('Fris')
  await p.getByRole('option', { name: 'Frisón' }).tap()
  assert.equal(await field.inputValue(), 'Frisón')
  await field.fill('Mestizo especial')
  await p.getByRole('button', { name: 'Crear mascota' }).tap()
  await p.waitForURL(/hoy/)
  const pet = (await p.evaluate(() => window.__petlog.repo.listPets()))[0]
  assert.equal(pet.breed, 'Mestizo especial')
  assert.equal(pet.speciesName, 'Caballo')
  await p.goto('http://127.0.0.1:5233/#/pet/' + pet.id + '/ficha')
  await field.waitFor()
  assert.equal(await field.inputValue(), 'Mestizo especial')
  console.log('OK móvil, creación y edición')
  await p.goto('http://127.0.0.1:5233/#/profesional')
  await p.getByText('Nuevo paciente', { exact: true }).first().tap()
  const dialog = p.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Raza' }).fill('mest')
  await p.getByRole('option', { name: 'Mestizo' }).tap()
  await dialog.getByRole('textbox', { name: /^Nombre/ }).fill('Sol')
  await dialog.getByRole('combobox', { name: 'Especie' }).selectOption('other')
  await dialog.getByRole('textbox', { name: /Tipo de animal/ }).fill('Hurón')
  await dialog.getByRole('combobox', { name: 'Raza' }).fill('Mestizo local')
  await dialog.getByRole('button', { name: 'Guardar' }).tap()
  await p.getByText('Hurón · Mestizo local').waitFor()
  console.log('OK profesional')
} finally {
  await b.close()
  await server.close()
}
