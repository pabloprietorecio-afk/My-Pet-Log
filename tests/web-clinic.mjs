import {chromePath} from './chrome.mjs'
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
  executablePath: chromePath,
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
  // El profesional empieza en un navegador sin datos ni aplicación instalada.
  const standalone = await browser.newPage()
  standalone.setDefaultTimeout(15000)
  const press = async (name) => standalone.getByRole('button', { name, exact: true }).click()
  const field = async (name, value) => standalone.locator('[name=' + name + ']').fill(value)
  const email = 'web-clinic@example.invalid',
    password = 'synthetic-clinic-only'
  await standalone.goto(root + 'clinica.html')
  await press('Crear cuenta profesional')
  await field('email', email)
  await field('password', password)
  await field('confirm', password)
  await press('Enviar verificación')
  await standalone.getByText('Guardar y entrar').waitFor()
  await field('password', password)
  await field('name', 'Eva Prado')
  await field('clinic', 'Clínica del Prado')
  await field('alias', 'evaprado')
  await press('Guardar y entrar')
  await standalone
    .getByRole('alert')
    .getByText(/Abre el enlace/)
    .or(standalone.getByText(/Abre el enlace de verificación enviado/))
    .waitFor()
  const { createRequire } = await import('node:module')
  const require = createRequire(process.env.MIMUKO_TEST_ADMIN_DIR + '/package.json')
  const { initializeApp, deleteApp } = require('firebase-admin/app')
  const app = initializeApp({ projectId: 'demo-petlog' })
  const auth = require('firebase-admin/auth').getAuth(app)
  const account = await auth.getUserByEmail(email)
  await auth.updateUser(account.uid, { emailVerified: true })
  await press('Guardar y entrar')
  await press('Crear ficha')
  await field('name', 'Chispa')
  const breed = standalone.locator('[name=breed]')
  const species = standalone.locator('[name=species]')
  await breed.click()
  const firstBreed = standalone.getByRole('listbox').getByRole('option').first()
  assert.match(await firstBreed.innerText(), /^A/)
  await breed.fill('Golden Dood')
  await breed.clear()
  assert.match(await firstBreed.innerText(), /^A/)
  await breed.fill('Golden Dood')
  await standalone.getByRole('option', { name: 'Goldendoodle' }).click()
  assert.equal(await breed.inputValue(), 'Goldendoodle')
  await species.selectOption('cat')
  assert.equal(await breed.inputValue(), '')
  await breed.fill('main')
  await breed.press('ArrowDown')
  await breed.press('Enter')
  assert.equal(await breed.inputValue(), 'Maine coon')
  await species.selectOption('other')
  await field('speciesName', 'Alpaca')
  await breed.fill('Mestizo de la sierra')
  await field('ownerName', 'Luis')
  await standalone.locator('.portrait-choice summary').click()
  await press('Icono 1')
  await press('Guardar')
  await standalone.getByRole('heading', { name: 'Chispa' }).waitFor()
  await press('Cambiar icono')
  assert.equal(
    await standalone.getByRole('button', { name: 'Icono 1', exact: true }).getAttribute('aria-pressed'),
    'true',
  )
  await press('Automático')
  await press('Guardar')
  await standalone.locator('.portrait-picker').waitFor({ state: 'hidden' })
  await standalone.getByText('Alpaca · Mestizo de la sierra', { exact: false }).first().waitFor()
  await standalone.getByRole('dialog').getByRole('button', { name: 'Nueva cita' }).click()
  await field('reason', 'Control de Chispa')
  await field('time', '11:30')
  await press('Guardar')
  await standalone.getByRole('dialog', { name: 'Edición' }).waitFor({ state: 'hidden' })
  await standalone.getByRole('button', { name: 'Cerrar ficha' }).click()
  await press('Agenda')
  await standalone.getByText('Control de Chispa', { exact: true }).waitFor()
  await standalone.screenshot({ path: out + 'solo-web.png' })
  await press('Personalizar clínica')
  await standalone.getByText('Clave de recuperación del archivo', { exact: true }).click()
  const recovery = await standalone.locator('code').innerText()
  await press('Cerrar')
  await press('Cerrar sesión')
  await standalone.close()
  const pc = await browser.newPage()
  pc.setDefaultTimeout(15000)
  const login = async (pass) => {
    await pc.goto(root + 'clinica.html')
    await pc.locator('[name=email]').fill(email)
    await pc.locator('[name=password]').fill(pass)
    await pc.getByRole('button', { name: 'Iniciar sesión' }).click()
  }
  await login(password)
  await pc.getByText('Control de Chispa', { exact: true }).waitFor()
  await pc.getByRole('button', { name: 'Cerrar sesión' }).click()
  await pc.getByText('Iniciar sesión').waitFor()
  await auth.updateUser(account.uid, { password: password + '2' })
  await login(password + '2')
  await pc.locator('[name=recovery]').waitFor()
  await pc.locator('[name=password]').fill(password + '2')
  await pc.locator('[name=recovery]').fill(recovery)
  await pc.getByRole('button', { name: 'Recuperar archivo' }).click()
  await pc.getByText('Control de Chispa', { exact: true }).waitFor()
  // Una invitación individual basta. El veterinario nunca ha abierto la app.
  const link = await page.evaluate(async (uid) => {
    const { ClinicalAccess, grantCode } = await import('/src/clinic/access.ts')
    const config = { apiKey: 'demo-key', projectId: 'demo-petlog', appId: 'demo' }
    const owner = new ClinicalAccess('owner', config, {
      name: 'test-direct',
      emulator: { auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080' },
    })
    await owner.deviceOwner()
    const grant = await owner.create('cat-only-web', uid, false, 7, 'evaprado')
    const at = new Date().toISOString()
    await owner.publish(grant, {
      format: 'mimuko-clinical-v1',
      exportedAt: at,
      pet: {
        id: 'cat-only-web',
        name: 'Nube',
        species: 'cat',
        sex: 'female',
        allergies: [],
        conditions: [],
        vet: {},
        createdAt: at,
        updatedAt: at,
      },
      types: [],
      events: [],
      treatments: [],
      doseLogs: [],
      healthItems: [],
    })
    window.checkOwnerAgenda = async () => {
      const notes = await owner.consultations(grant)
      return notes.map((n) => [n.reason, n.followupTime])
    }
    return grantCode(grant)
  }, account.uid)
  await pc.goto(root + 'clinica.html#' + link)
  await pc.getByRole('dialog').getByText('Vincular', { exact: true }).click()
  await pc.getByRole('heading', { name: 'Nube' }).waitFor()
  await pc.getByRole('dialog').getByRole('button', { name: 'Nueva cita' }).click()
  await pc.locator('[name=reason]').fill('Cita compartida')
  await pc.locator('[name=time]').fill('16:30')
  await pc.getByRole('button', { name: 'Guardar' }).click()
  await pc.getByRole('dialog', { name: 'Edición' }).waitFor({ state: 'hidden' })
  await pc.getByRole('button', { name: 'Cerrar ficha' }).click()
  assert.deepEqual(await page.evaluate(() => window.checkOwnerAgenda()), [['Cita compartida', '16:30']])
  await pc.reload()
  await pc.getByText('Cita compartida', { exact: true }).waitFor()
  await pc.getByText('Pacientes · 2').click()
  await pc.locator('.columns > article button').filter({ hasText: 'Chispa' }).click()
  await pc.getByText('Relacionar con una ficha compartida').click()
  pc.once('dialog', (d) => d.accept())
  await pc.locator('details.pro-box button').filter({ hasText: 'Nube' }).click()
  await pc.getByRole('button', { name: 'Cerrar ficha' }).click()
  await pc.getByText('Pacientes · 1', { exact: true }).waitFor()
  await pc.reload()
  await pc.getByText('Pacientes · 1', { exact: true }).click()
  await pc.locator('.columns button').click()
  await pc.getByText(/Ver ficha privada/).click()
  await pc.getByRole('heading', { name: 'Chispa' }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.checkOwnerAgenda()), [['Cita compartida', '16:30']])
  pc.once('dialog', (d) => d.accept())
  await pc.getByRole('button', { name: 'Separar', exact: true }).click()
  await pc.getByRole('button', { name: 'Cerrar ficha' }).click()
  await pc.getByText('Pacientes · 2', { exact: true }).waitFor()
  console.log('OK: invitación del dueño y cita compartida sin vincular móvil')
  await pc.close()
  console.log('OK: registro, correo verificado, ficha, cita, segundo navegador y recuperación sin móvil')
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
  await button('Semana').click()
  await page.locator('.planner').getByText('Vacunación', { exact: true }).waitFor()
  await page.screenshot({ path: out + 'semana.png', fullPage: true })
  await button('Día').click()
  await button('Nueva cita').click()
  await page.locator('[name=reason]').fill('Revisión de Oso')
  await page.locator('[name=time]').fill('16:40')
  await button('Guardar').click()
  await page.getByText('Revisión de Oso', { exact: true }).waitFor()
  await page.locator('.row').filter({ hasText: 'Revisión de Oso' }).getByText('Editar').click()
  await page.locator('[name=time]').fill('17:50')
  await button('Guardar').click()
  await page.getByText('17:50', { exact: true }).waitFor()
  page.once('dialog', (d) => d.accept())
  await page.locator('.row').filter({ hasText: 'Revisión de Oso' }).getByText('Editar').click()
  await button('Cancelar cita').click()
  await page.getByText('17:50', { exact: true }).waitFor({ state: 'hidden' })
  await page.getByText('Pacientes · 3').click()
  const oso = page.locator('.columns button').filter({ hasText: 'Oso' })
  assert.equal(await page.getByRole('dialog').count(), 0)
  await oso.click()
  await page.getByText('Historial compartido').waitFor()
  await page.screenshot({ path: out + 'ficha-pc.png', animations: 'disabled' })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 490 })
  await oso.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const priorScroll = await page.evaluate(() => window.scrollY)
  assert.ok(priorScroll > 0)
  await oso.click()
  const body = page.locator('.record-scroll')
  await body.evaluate((e) => (e.scrollTop = e.scrollHeight))
  assert.ok(await body.evaluate((e) => e.scrollTop > 0))
  await page.getByRole('button', { name: 'Cerrar ficha' }).click()
  assert.equal(await page.evaluate(() => window.scrollY), priorScroll)
  assert.ok(await oso.evaluate((e) => document.activeElement === e))
  await page.setViewportSize({ width: 390, height: 720 })
  await page.getByLabel('Buscar', { exact: true }).fill('Laura')
  await oso.click()
  const card = page.getByRole('dialog', { name: 'Ficha de Oso' })
  await card.waitFor()
  await page.screenshot({ path: out + 'ficha-movil.png', animations: 'disabled' })
  assert.equal(await card.evaluate((d) => d.scrollWidth <= d.clientWidth), true)
  await page.mouse.click(3, 3)
  await card.waitFor({ state: 'hidden' })
  assert.equal(await page.getByLabel('Buscar', { exact: true }).inputValue(), 'Laura')
  await page.getByLabel('Buscar', { exact: true }).clear()
  await page.setViewportSize({ width: 1360, height: 850 })
  await oso.click()
  await button('Nueva consulta').click()
  await page.getByText('Plantillas y borrador de consulta').click()
  await page
    .getByLabel('Borrador de consulta')
    .fill('Motivo: Control. Exploración: Observaciones. Plan: Revisión.')
  await button('Ordenar por encabezados').click()
  await button('Añadir al formulario').click()
  assert.equal(await page.locator('[name=plan]').inputValue(), 'Revisión.')
  await page.locator('[name=reason]').fill('Exploración general')
  await page.locator('[name=assessment]').fill('Sin incidencias')
  await button('Guardar').click()
  await page.getByText('Exploración general').waitFor()
  await button('Comunicaciones PRESVET').click()
  await button('Nueva comunicación').click()
  const rx = page.locator('.rx')
  const rxField = (key) => rx.locator('[name="' + key + '"]')
  const testData = {
    province: '28',
    name: 'Prueba',
    first: 'Uno',
    second: 'Dos',
    nif: '12345678Z',
    license: '2800123',
    number: 'TEST-1',
    cn: '123456',
    species: '80',
    units: '1,2',
    days: '2',
    percent: '50',
    ingredient: 'Ficticio',
    form: 'Muestra',
    pack: 'Prueba',
    drug: 'Medicamento simulado',
  }
  for (const [key, value] of Object.entries(testData)) await rxField(key).fill(value)
  for (const [key, value] of Object.entries({ purpose: '1', supply: '1', kind: 'N' }))
    await rxField(key).selectOption(value)
  await button('Guardar borrador').click()
  await rx.getByText('Borrador', { exact: true }).filter({ visible: true }).click()
  await rx.locator('.rx-check input').check()
  await page.screenshot({ path: out + 'presvet.png', fullPage: true })
  await button('Preparar para envío').click()
  await rx.getByLabel('Exportar TEST-1').check()
  const { zipSync, strToU8, unzipSync, strFromU8 } = await import('fflate')
  const headers = [
    'Provincia',
    'NIF',
    'Nombre',
    'Primer Apellido',
    'Segundo Apellido',
    'Numero Colegiado',
    'Fecha Prescripcion',
    'Codigo Nacional',
    'Especie REGA',
    'Numero de Envases',
    'Numero Receta',
    'Tipo Dispensacion',
    'Clase Tratamiento',
    'Porcentaje Envase Total',
    'Duracion Tratamiento',
    'Codigo Medicamento',
  ]
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const fixture = zipSync({
    'xl/workbook.xml': strToU8('<workbook xmlns="' + ns + '"/>'),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet xmlns="' +
        ns +
        '"><sheetData><row r="1">' +
        headers
          .map(
            (h, i) =>
              '<c t="inlineStr" r="' + String.fromCharCode(i + 65) + '1"><is><t>' + h + '</t></is></c>',
          )
          .join('') +
        '</row></sheetData></worksheet>',
    ),
  })
  const download = page.waitForEvent('download', { timeout: 12000 })
  page.once('dialog', (d) => d.accept())
  await rx.locator('input[type=file]').setInputFiles({
    name: 'plantilla.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(fixture),
  })
  const { readFile } = await import('node:fs/promises')
  const xml = strFromU8(unzipSync(await readFile(await (await download).path()))['xl/worksheets/sheet1.xml'])
  assert(xml.includes('TEST-1') && xml.includes('<v>1.2</v>') && !xml.includes('Medicamento simulado'))
  await rx.locator('.rx-item button').filter({ hasText: 'Pendiente de envío' }).click()
  await rx.getByLabel(/Referencia oficial/).fill('Trabajo simulado')
  page.once('dialog', (d) => d.accept())
  await button('Anotar envío manual').click()
  await rx.getByText('Pendiente de respuesta', { exact: true }).filter({ visible: true }).click()
  await rx.getByLabel(/Referencia oficial/).fill('Resultado simulado')
  page.once('dialog', (d) => d.accept())
  await button('Anotar aceptación').click()
  await rx
    .locator('.rx-item')
    .getByText(/Aceptada según/)
    .waitFor()
  await page.reload()
  await button('PRESVET').click()
  await rx
    .locator('.rx-item')
    .getByText(/Aceptada según/)
    .waitFor()
  console.log('OK: PRESVET borrador, exportación simulada, estados y recarga cifrada')
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await page.setViewportSize({ width: 1360, height: 850 })
  await rx.getByRole('combobox', { name: 'Paciente', exact: true }).selectOption({ index: 1 })
  await button('Nueva comunicación').click()
  for (const [key, value] of Object.entries(testData)) await rxField(key).fill(value)
  for (const [key, value] of Object.entries({ purpose: '1', supply: '1', kind: 'N' }))
    await rxField(key).selectOption(value)
  await rx.locator('.rx-check input').check()
  await button('Preparar para envío').click()
  await rx.getByText(/Ya existe una comunicación/).waitFor()
  page.once('dialog', (d) => d.accept())
  await button('Volver al listado').click()
  await button('Gestión').click()
  await page.getByLabel('Tipo de actividad').selectOption({ label: 'Tarea' })
  await page.getByLabel('Motivo o tarea').fill('Revisar resultados')
  await button('Registrar').click()
  await button('Completar').click()
  await button('Reabrir').waitFor()
  await button('Inventario').click()
  await page.getByLabel('Producto').fill('Guantes')
  await page.getByLabel('Unidades').fill('20')
  await button('Registrar').click()
  await page.getByText('20 uds.').waitFor()
  await button('Caja y presupuestos').click()
  await page.getByLabel('Operación').selectOption({ label: 'Cobro' })
  await page.getByLabel('Concepto').fill('Consulta')
  await page.getByLabel('Precio final unitario').fill('35,50')
  await button('Registrar').click()
  await page.getByText(/Saldo del día · 35,50/).waitFor()
  await page.screenshot({ path: out + 'gestion.png' })
  // El flujo de navegador simula el transporte. La función se prueba contra Firestore por separado.
  await page.route('http://127.0.0.1:5001/**/clinicTeam', async route => {
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'}
    if(route.request().method()==='OPTIONS')return route.fulfill({headers,status:204})
    const {action,team,date,staff,room,time}=route.request().postDataJSON().data
    // The client reloads slots from Firestore after a successful reservation.
    // Reproduce that side effect in the local emulator, not just the HTTP response.
    if(action==='reserve'){
      assert.equal(team,'mimuko-test-vet')
      await require('firebase-admin/firestore').getFirestore(app)
        .doc('clinicTeams/'+team+'/days/'+date+'/slots/'+room+'-'+time).set({staff,room,time})
      return route.fulfill({headers,json:{result:{}}})
    }
    const result=action==='invite'?{code:'432165'}:{teams:[{id:'mimuko-test-vet',name:'Clínica de prueba',owner:'Profesional vet'}],pending:[]}
    return route.fulfill({headers,json:{result}})
  })
  await button('Equipo').click()
  await page.setViewportSize({width:390,height:844})
  await page.getByText('Invitar profesional',{exact:true}).click()
  await page.getByLabel('Correo profesional',{exact:true}).fill('other@example.invalid')
  await button('Crear invitación').click()
  await page.getByAltText('QR para abrir la invitación').waitFor()
  assert.ok((await page.getByText('Enviar por WhatsApp').getAttribute('href')).includes('432165'))
  assert.ok(!(await page.locator('.team-desk').innerText()).includes('mimuko-test-vet'))
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
  await page.setViewportSize({width:1360,height:850})
  await page.getByLabel('Sala', { exact: true }).fill('2')
  await page.getByLabel('Inicio', { exact: true }).fill('13:30')
  await button('Reservar sala').click()
  await button('Liberar').waitFor()
  await deleteApp(app)
  await button('Gestión').click()
  await button('Reabrir').waitFor()
  await button('Agenda').click()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await button('Cerrar sesión').click()
  await button('Iniciar sesión').waitFor()
  await page.route('https://play.google.com/**', (r) => r.fulfill({ body: 'Play' }))
  await page.locator('[name=email]').fill('owner@example.invalid')
  await page.locator('[name=password]').fill('demo-test-password-only')
  await button('Iniciar sesión').click()
  await page.getByText(/aún no tiene perfil profesional/).waitFor()
  assert.equal(page.url(), root + 'clinica.html')
  assert.equal(await page.locator('a[href^="intent:"],a[href*="play.google.com"]').count(), 0)
  await page.goto(root + 'administrador.html')
  await page.getByText('Acceso privado').waitFor()
  console.log('OK: login, paired directory, branding, create/edit/cancel, mobile, logout, admin entry')
} finally {
  await browser.close()
  await server.close()
}
