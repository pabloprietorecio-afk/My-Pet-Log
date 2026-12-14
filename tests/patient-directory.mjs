import { chromePath } from './chrome.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({executablePath:chromePath,args:['--no-sandbox']})
process.env.VITE_MIMUKO_CLINIC_ENABLED='true'
const {createServer}=await import('vite')
const server=await createServer({server:{host:'127.0.0.1',port:5186,strictPort:true}})
await server.listen()
const base='http://127.0.0.1:5186/'
const page = await browser.newPage({locale:'es-ES', viewport:{width:360,height:740},hasTouch:true})
page.setDefaultTimeout(6000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const button = name => page.getByRole('button',{name})
try {
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort())
  await page.goto(base)
  await page.waitForFunction(()=>window.__petlog)
  await page.evaluate(async()=>{
    const {vetAccess}=await import('/src/clinic/access.ts')
    const {Archive}=await import('/src/web/archive.ts')
    const m=await import('/src/data/professional.ts')
    const vet={uid:'vet-test',name:'Ana',clinic:'Centro'}
    const access=vetAccess()
    Object.assign(access,{
      currentReader:()=>vet.uid,watchReader:cb=>{cb(vet.uid);return ()=>{}},
      professionalSession:async()=>vet,verifyPassword:async()=>vet,
    })
    window.check='no'
    Archive.hasHeader=async()=>{if(window.check==='error') throw Error('unavailable');return window.check==='yes'}
    Archive.resume=async()=>window.opened?{ownerId:vet.uid,list:async()=>({patients:new Map(),invites:[],directories:[]})}:null
    Archive.unlock=async()=>{window.opened=true}
    for (const name of ['Arya','Luna','Sol','Milo','Nube','Otra cuenta']){
      const id=await m.createProfessionalPatient({name,species:'dog',sex:'unknown',conditions:[],allergies:[]},[],name==='Otra cuenta'?'other':undefined)
      if (['Milo','Nube'].includes(name)){
        const c=await window.__petlog.repo.db.professionalCases.get(id)
        await m.archiveSharedCase(c.snapshot,[],{reader:vet.uid,grantId:name,expiresAt:Date.now()+3600000})
      }
    }
    location.hash='/profesional'
  })
  await page.getByText('Sin archivo web configurado').waitFor()
  assert.equal(await page.getByRole('dialog').count(),0)
  await page.evaluate(()=>{window.check='error';window.dispatchEvent(new Event('online'))})
  await page.getByText('No se pudo comprobar el archivo web.').waitFor()
  assert.equal(await page.getByRole('dialog').count(),0)
  await page.context().setOffline(true)
  await page.getByText(/Sin conexión ·/).first().waitFor()
  await page.evaluate(()=>{window.check='yes'})
  await page.context().setOffline(false)
  await button('No, ahora no').waitFor()
  await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished)))
  await page.screenshot({path:'/tmp/mimo-ask.png'})
  await button('Sí, sincronizar').click()
  await page.getByLabel('Contraseña de Mimuko').waitFor()
  await page.getByRole('dialog').getByRole('button',{name:'Cerrar'}).click()
  await page.evaluate(()=>{sessionStorage.removeItem('clinic-sync-later:vet-test');location.hash='/perfiles'})
  await page.getByText('Soy profesional veterinario').waitFor()
  await page.evaluate(()=>{location.hash='/profesional'})
  await button('No, ahora no').click()
  const rows=page.locator('.professional-patient')
  assert.equal(await rows.count(),5)
  assert.deepEqual(await page.locator('.directory-tabs b').allTextContents(),['5','3','2'])
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await button('Sincronizar con la web').click()
  await page.getByLabel('Contraseña de Mimuko').fill('fake')
  await button('Desbloquear y sincronizar').click()
  await page.getByText(/Sincronizado ·/).first().waitFor()
  await page.screenshot({path:'/tmp/mimo-list.png'})
  await button('Opciones de Milo').click()
  await button('Abrir copia local').waitFor()
  await page.setViewportSize({width:360,height:640})
  await button('Ver más pacientes').click()
  assert.ok(await page.locator('.directory-view').evaluate(e=>e.scrollTop>0))
  await rows.last().click()
  await button('Volver').click()
  await button('Fichas compartidas').click()
  assert.equal(await rows.count(),2)
  await button('Mis pacientes').click()
  assert.equal(await rows.count(),3)
  await page.getByPlaceholder('Nombre, medicamento o palabra').fill('Nube')
  await page.getByText('Resultados · 1 de 5').waitFor()
  assert.equal(await rows.count(),1)
  await button('Todos').click()
  await page.setViewportSize({width:320,height:590})
  await page.screenshot({path:'/tmp/mimo-small.png'})
  assert.equal(await page.locator('.directory-view').evaluate(e=>e.scrollWidth<=e.clientWidth),true)
  assert.deepEqual(errors,[])
  console.log('OK: 5 fichas, filtros, búsqueda, aviso y desbloqueo')
} catch(e) {
  console.log(errors,(await page.locator('body').innerText()).slice(0,600))
  throw e
} finally { await browser.close(); await server.close() }
