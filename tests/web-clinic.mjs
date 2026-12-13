import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
if (
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099'
)
  throw Error('Requires local emulators')
process.env.VITE_CLINIC_EMULATOR = 'true'
const server = await createServer({
  configFile: 'vite.clinic.ts',
  server: { host: '127.0.0.1', port: 5197, strictPort: true },
})
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (err) => console.log(err.message))
  const root = 'http://127.0.0.1:5197/'
  const button = (name) => page.getByRole('button', { name, exact: true })
  const out = 'tests/.out/clinic/'
  await mkdir(out, { recursive: true })
  await page.goto(root + 'clinica.html')
  await button('Iniciar sesión').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: out + 'login.png' })
  const code = await page.evaluate(async () => {
    const { ClinicalAccess, grantCode } = await import('/src/clinic/access.ts')
    const config = { apiKey: 'demo-key', projectId: 'demo-petlog', appId: 'demo' }
    const emulator = { auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080' }
    const owner = new ClinicalAccess('owner', config, { name: 'test-owner', emulator })
    const vet = new ClinicalAccess('vet', config, { name: 'test-mobile', emulator })
    const password = 'demo-test-password-only'
    await owner.ownerLogin('owner@example.invalid', password)
    const { uid } = await vet.login('vet@example.invalid', password)
    const directory = await vet.createDirectory()
    const at = new Date().toISOString()
    const { toLocalDate } = await import('/src/domain/time.ts')
    for (const [id, species, name, ownerName, reason, time] of [
      ['dog1', 'dog', 'Oso', 'Laura García', 'Vacunación', '09:30'],
      ['cat1', 'cat', 'Luna', 'Carlos Martín', 'Revisión dental', '11:00'],
      ['dog2', 'dog', 'Bruno', 'Isabel Díaz', 'Control de peso', '12:15'],
    ]) {
      const grant = await owner.create(id, uid, false, 7)
      await owner.publish(grant, {
        format: 'mimuko-clinical-v1',
        exportedAt: at,
        pet: {
          id,
          name,
          species,
          ownerName,
          createdAt: at,
          updatedAt: at,
          vet: {},
          allergies: [],
          conditions: [],
          sex: 'unknown',
        },
        types: [],
        events: [],
        treatments: [],
        doseLogs: [],
        healthItems: [],
      })
      await vet.addDirectoryEntry(directory, { id: grant.id, key: grant.key })
      await vet.saveConsultation(grant, {
        booking: true,
        reason,
        followup: toLocalDate(new Date()),
        followupTime: time,
        assessment: '',
        findings: '',
        plan: '',
      })
    }
    return grantCode(directory).replace('MC1.', 'MP1.')
  })
  await page.locator('[name=email]').fill('vet@example.invalid')
  await page.locator('[name=password]').fill('demo-test-password-only')
  await button('Iniciar sesión').click()
  await button('Introducir código').click()
  await page.locator('textarea').fill(code)
  await page.getByRole('dialog').getByText('Vincular', { exact: true }).click()
  await page.getByText('Vacunación', { exact: true }).waitFor()
  await button('Personalizar clínica').click()
  await page.locator('[name=clinic]').fill('Clínica Veterinaria del Parque')
  await button('Guardar').click()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: out + 'agenda.png', fullPage: true })
  await button('Nueva cita').click()
  await page.locator('[name=reason]').fill('Revisión de Oso')
  await page.locator('[name=time]').fill('16:40')
  await button('Guardar').click()
  await page.getByText('Revisión de Oso', { exact: true }).waitFor()
  await page.locator('.row').filter({ hasText: 'Revisión de Oso' }).getByText('Editar').click()
  await page.locator('[name=time]').fill('17:50')
  await button('Guardar').click()
  await page.getByText('17:50').waitFor()
  page.once('dialog', (d) => d.accept())
  await page.locator('.row').filter({ hasText: 'Revisión de Oso' }).getByText('Editar').click()
  await button('Cancelar cita').click()
  await page.getByText('17:50').waitFor({ state: 'hidden' })
  await page.getByText('Pacientes · 3').click()
  await page.getByText('Historial compartido').waitFor()
  await button('Nueva consulta').click()
  await page.locator('[name=reason]').fill('Exploración general')
  await page.locator('[name=assessment]').fill('Sin incidencias')
  await button('Guardar').click()
  await page.getByText('Exploración general').waitFor()
  await button('Agenda').click()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await button('Cerrar sesión').click()
  await button('Iniciar sesión').waitFor()
  await page.route('https://play.google.com/**', (r) => r.fulfill({ body: 'Play' }))
  await page.locator('[name=email]').fill('owner@example.invalid')
  await page.locator('[name=password]').fill('demo-test-password-only')
  await button('Iniciar sesión').click()
  await page.waitForURL('https://play.google.com/store/apps/details?id=app.petlog.diario')
  await page.goto(root + 'administrador.html')
  await page.getByText('Acceso privado').waitFor()
  console.log('OK: login, paired directory, branding, create/edit/cancel, mobile, logout, admin entry')
} finally {
  await browser.close()
  await server.close()
}
