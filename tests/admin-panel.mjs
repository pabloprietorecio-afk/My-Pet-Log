import {chromePath} from './chrome.mjs'
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--no-sandbox'],
})
try {
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 780 } })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const counts = { registered: 5, verified: 4, professionals: 3, anonymous: 2, disabled: 0 }
    const token = [
      '{}',
      JSON.stringify({
        sub: 'demo',
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
      'demo',
    ]
      .map((v) => Buffer.from(v).toString('base64url'))
      .join('.')
    await page.route('**/*', async (r) => {
      const u = new URL(r.request().url())
      if (u.origin === 'http://localhost')
        return r.fulfill({ path: resolve(process.argv[2] || 'dist/clinica', '.' + u.pathname) })
      if (u.hostname === 'identitytoolkit.googleapis.com')
        return r.fulfill({
          json: u.pathname.endsWith('lookup')
            ? { users: [{ localId: 'demo', emailVerified: true }] }
            : { idToken: token, refreshToken: 'test', expiresIn: '3600', localId: 'demo' },
        })
      if (u.hostname.endsWith('cloudfunctions.net')) {
        const d = r.request().postDataJSON().data
        if (d?.category && (d.cursor === null || d.identity !== (d.category !== 'anonymous')))
          return r.fulfill({ status: 403, json: { error: { status: 'PERMISSION_DENIED' } } })
        return r.fulfill({
          json: {
            result:
              !d?.category || width === 320
                ? counts
                : {
                    rows: [
                      {
                        ref: d.cursor ? 'SECOND' : 'FIRST',
                        ...(d.identity && width === 390
                          ? {
                              name: d.cursor ? 'Pedro' : 'Ana García',
                              email: 'ejemplo-de-cuenta-profesional-larga@example.invalid',
                              alias: 'ana',
                              clinic: d.cursor ? 'Clínica Sur' : 'Clínica Norte',
                            }
                          : {}),
                        created: '2026-01-10',
                        lastLogin: null,
                        professional: true,
                        verified: true,
                      },
                    ],
                    next: d.cursor ? null : 'next',
                  },
          },
        })
      }
      return r.abort()
    })
    await page.goto('http://localhost/' + (process.argv[3] || 'administrador.html'))
    await page.fill('[name=email]', 'demo@example.invalid')
    await page.fill('[name=password]', 'demo-test')
    await page.click('button')
    await page.waitForSelector('.metric')
    assert.equal(await page.locator('.metric').count(), 5)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    for (const key of Object.keys(counts)) {
      await page.click('.metric.' + key)
      await page.waitForSelector('dialog[open]')
      if (!counts[key]) await page.getByText('No hay cuentas en esta categoría.').waitFor()
      else if (width === 320) await page.getByText(/servidor aún/).waitFor()
      else {
        const identity = width === 390 && key !== 'anonymous'
        await page.getByText(identity ? 'Ana García' : '#FIRST').waitFor()
        await page.getByText('Ver más cuentas').click()
        await page.getByText(identity ? 'Pedro' : '#SECOND').waitFor()
        if (identity) {
          await page.getByRole('searchbox').fill('clinica norte')
          assert.equal(await page.locator('.account-row').count(), 1)
          await page.getByText('Ana García').waitFor()
          await page.getByText('ejemplo-de-cuenta-profesional-larga@example.invalid').waitFor()
        }
      }
      assert.ok(await page.locator('.account-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth))
      if (key === 'anonymous') await page.keyboard.press('Escape')
      else await page.click('[aria-label="Cerrar detalle"]')
      await page.waitForSelector('dialog', { state: 'detached' })
    }
    await page.click('[aria-label=Actualizar]')
    await page.getByText('Cerrar sesión').click()
    await page.waitForSelector('[name=email]')
    assert.deepEqual(errors, [])
    console.log(width, 'ok')
    await page.close()
  }
} finally {
  await browser.close()
}
