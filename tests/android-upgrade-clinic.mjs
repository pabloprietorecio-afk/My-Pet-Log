import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { _android } from 'playwright-core'

const pkg = 'app.petlog.diario'
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' })
const [device] = await _android.devices()
assert.ok(device, 'Se necesita un Android conectado')
device.setDefaultTimeout(45000)
async function launch(apk) {
  adb('install', '-r', apk)
  adb('shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity')
  // El emulador puede anunciar durante unos segundos la WebView del proceso anterior.
  const pid = adb('shell', 'pidof', '-s', pkg).trim()
  assert.match(pid, /^\d+$/)
  const view = await device.webView({ socketName: 'webview_devtools_remote_' + pid })
  const page = await view.page()
  page.setDefaultTimeout(45000)
  await page.waitForFunction(() => window.__petlog?.repo)
  await page.evaluate(() => localStorage.setItem('petlog-lang', 'es'))
  await page.reload()
  await page.waitForFunction(() => window.__petlog?.repo)
  return page
}
try {
  const previous = await launch(process.env.PREVIOUS_APK)
  const data = await previous.evaluate(async () => {
    const repo = window.__petlog.repo
    const pet = await repo.createPet({ name: 'Paciente Android QA', species: 'dog', sex: 'female', vet: {}, conditions: [], allergies: ['Dato sintético'] }, 12)
    const type = (await repo.listEventTypes(pet.id)).find(t => t.key === 'vomit')
    const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3i8AAAAASUVORK5CYII='
    const event = await repo.addEvent({ petId: pet.id, typeId: type.id, note: 'Registro anterior', photo })
    return { pet, event, events: await repo.listEvents(pet.id) }
  })
  adb('shell', 'am', 'force-stop', pkg)
  const page = await launch(process.env.CANDIDATE_APK)
  const after = await page.evaluate(async id => ({
    pet: await window.__petlog.repo.getPet(id),
    events: await window.__petlog.repo.listEvents(id)
  }), data.pet.id)
  for (const [k,v] of Object.entries(data.pet)) assert.deepEqual(after.pet[k],v)
  for (const old of data.events) {
    const current = after.events.find(e => e.id === old.id)
    assert.ok(current)
    for (const [k,v] of Object.entries(old)) assert.deepEqual(current[k],v)
  }
  console.log('Android: actualización instalada encima; ficha, peso, registro y fotografía conservados.')
  if (!process.env.MIMUKO_ANDROID_QA) throw Error('Falta el secreto de las cuentas ficticias para probar el acceso clínico.')
  const qa = JSON.parse(process.env.MIMUKO_ANDROID_QA)
  const route = path => page.evaluate(p => { location.hash = p }, path)
  const button = name => page.getByRole('button',{name,exact:true})
  const login = async account => {
    await page.getByLabel('Correo',{exact:true}).fill(account.email)
    await page.getByLabel('Contraseña',{exact:true}).fill(account.password)
    await button('Iniciar sesión').click()
  }
  const vetRoute = '/profesional/directo'
  const ownerRoute = '/accesos/' + data.pet.id
  await route(vetRoute)
  await login(qa.vet)
  const alias = qa.vet.alias ?? await page.locator('.clinical-hero .health-note').innerText()
  await route(ownerRoute)
  await button('Continuar con este móvil').click()
  await page.getByLabel('Nombre, clínica o alias').fill(alias)
  await button('Buscar profesional').click()
  await page.getByRole('radio',{name:new RegExp('@'+alias+'$','i')}).check()
  await page.getByLabel('Autorizo expresamente este acceso').check()
  await button('Conceder acceso').click()
  const invitation = await page.getByLabel('Enlace de invitación').inputValue()
  const open = async () => {
    await page.getByLabel('Código clínico').fill(invitation)
    await button('Abrir historia clínica').click()
  }
  async function revoke() {
    await route(ownerRoute)
    await button('Revocar acceso').click()
    await page.getByRole('alertdialog').getByRole('button',{name:'Revocar acceso',exact:true}).click()
    await button('Revocar acceso').waitFor({state:'hidden'})
  }
  let revoked = false
  try {
    adb('shell','am','start','-W','-a','android.intent.action.VIEW','-d','petlog://consulta/'+new URL(invitation).hash.slice(1),pkg)
    await page.getByRole('heading',{name:data.pet.name}).waitFor()
    await button('Nueva consulta').click()
    await page.getByLabel('Motivo de consulta').fill('Revisión Android QA')
    await button('Guardar').click()
    await page.locator('section.health-card').filter({ has: page.getByRole('heading', { name: 'Consultas', exact: true }) }).getByRole('button', { name: /Revisión Android QA/ }).waitFor()
    await route(ownerRoute)
    await button('Consultas').click()
    await page.getByText('Revisión Android QA',{exact:true}).waitFor()
    await route(vetRoute)
    await revoke()
    revoked = true
    await route(vetRoute)
    await open()
    await page.getByRole('alert').filter({hasText:'revocado'}).waitFor()
    assert.equal(await button('Nueva consulta').count(),0)
    console.log('Android y Firebase real: consulta registrada y recibida; acceso denegado tras revocar.')
  } finally {
    if (!revoked) await revoke()
  }
} finally {
  await device.close()
}
