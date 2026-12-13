// Run against the Vite dev server. Stub Android OCR only, using a synthetic page.
import { chromium } from 'playwright-core'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
})
try {
  const p = await b.newPage({ viewport: { width: 360, height: 720 }, locale: 'es-ES' })
  p.on('pageerror', console.error)
  p.setDefaultTimeout(10000)
  await p.route('**/src/platform/invoice.ts*', async (r) => {
    const response = await r.fetch()
    await r.fulfill({
      response,
      body: (await response.text()).replace(
        /async function recognizeText\([^)]*\) \{/,
        (m) => m + 'return "Nombre: Luna\\nEspecie: Gato\\nMicrochip: 123456789012345";',
      ),
    })
  })
  const base = process.env.PETLOG_URL || 'http://localhost:5199/'
  await p.goto(base)
  await p.getByText('Soy dueño de una mascota').click()
  await p.locator('.passport').first().click()
  const [f] = await Promise.all([p.waitForEvent('filechooser'), p.getByText('Galería', { exact: true }).click()])
  await f.setFiles({ name: 'demo.png', mimeType: 'image/png', buffer: await p.screenshot() })
  await p.waitForFunction(() => document.querySelector('#scan-name')?.value === 'Luna')
  await p.getByText('He comprobado', { exact: false }).click()
  await p.getByText('Aplicar a la ficha').click()
  await p.getByText('Crear mascota', { exact: true }).click()
  await p.locator('.passport').first().click()
  await p.locator('#scan-name').waitFor()
  if (
    (await p.locator('#scan-name').inputValue()) !== 'Luna' ||
    (await p.locator('#scan-microchip').inputValue()) !== '123456789012345'
  )
    throw Error('Persistence failed')
  await p.goto(base + '#/perfiles')
  await p.getByText('Soy profesional veterinario').click()
  await p.locator('.passport').first().click()
  await p.locator('#scan-name').fill('Nala')
  await p.locator('#scan-microchip').fill('001234567890123')
  await p.getByText('He comprobado').click()
  await p.getByText('Aplicar a la ficha').click()
  await p.getByRole('button', { name: 'Guardar', exact: true }).last().click()
  await p.getByText('Nala', { exact: true }).first().waitFor()
  console.log('Passport flow OK')
} finally {
  await b.close()
}
