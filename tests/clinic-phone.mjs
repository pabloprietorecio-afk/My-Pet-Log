import { chromePath } from './chrome.mjs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
if (
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099'
)
  throw Error('Local emulators only')
process.env.VITE_CLINIC_EMULATOR = 'true'
process.env.VITE_MIMUKO_CLINIC_ENABLED = 'true'
const server = await createServer({ server: { host: '127.0.0.1', port: 5198, strictPort: true } })
await server.listen()
const browser = await chromium.launch({ executablePath: chromePath, args: ['--no-sandbox', '--disable-gpu'] })
const web = await browser.newPage({ locale: 'es-ES' })
const phone = await browser.newPage({ locale: 'es-ES', viewport: { width: 390, height: 810 } })
const root = 'http://127.0.0.1:5198/'
for (const p of [web, phone]) {
  p.setDefaultTimeout(14000)
  p.on('pageerror', (e) => console.log(e.message))
  await p.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
  )
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
const login = async (p, account = 'vet') => {
  await p.locator('input[type=email]').fill(account + '@example.invalid')
  await p.locator('input[type=password]').fill('demo-test-password-only')
  await click(p, 'Iniciar sesión')
}
try {
  await web.goto(root + 'clinica.html')
  await login(web)
  await click(web, 'Crear ficha')
  await web.locator('[name=name]').fill('Luna web')
  await click(web, 'Guardar')
  await web.getByRole('heading', { name: 'Luna web' }).waitFor()
  await phone.goto(root + '#/profesional/directo')
  await login(phone)
  await phone.getByText('Cerrar sesión', { exact: true }).waitFor()
  await phone.getByRole('link', { name: 'Volver' }).click()
  await phone.getByText('Luna web', { exact: true }).first().waitFor()
  await phone.context().setOffline(true)
  await click(phone, 'Nuevo paciente')
  await phone.getByLabel('Nombre', { exact: true }).fill('Bruno móvil')
  await click(phone, 'Guardar')
  await phone.getByRole('heading', { name: 'Bruno móvil' }).waitFor()
  await phone.context().setOffline(false)
  await phone
    .getByText(/Sincronizado ·/)
    .first()
    .waitFor()
  await click(web, 'Cerrar ficha')
  await click(web, 'Actualizar')
  await web.getByText('Pacientes · 2', { exact: true }).click()
  await web.getByText('Bruno móvil', { exact: true }).first().waitFor()
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await phone.getByRole('button', { name: 'Volver', exact: true }).click()
  await click(phone, 'Gestión')
  await click(phone, 'Cuenta profesional')
  await click(phone, 'Cerrar sesión')
  await login(phone, 'other')
  await phone.getByText('Cerrar sesión', { exact: true }).waitFor()
  await phone.getByRole('link', { name: 'Volver' }).click()
  await phone
    .getByText(/Sincronizado ·/)
    .first()
    .waitFor()
  assert.doesNotMatch(await phone.locator('body').innerText(), /Bruno móvil|Luna web/)
  console.log('OK web → móvil, alta offline → web y aislamiento al cambiar de cuenta')
} catch (error) {
  for (const p of [web, phone]) console.log((await p.locator('body').innerText()).slice(0, 800))
  throw error
} finally {
  await browser.close()
  await server.close()
}
