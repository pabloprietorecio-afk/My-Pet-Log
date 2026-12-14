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
    const grants=new Map()
    Object.assign(access,{
      currentReader:()=>vet.uid,watchReader:cb=>{cb(vet.uid);return ()=>{}},
      professionalSession:async()=>vet,verifyPassword:async()=>vet,uid:async()=>vet.uid,
      read:async({id})=>{if(window.revoked||!grants.has(id))throw Error('revoked');return grants.get(id)},
      status:async()=>{if(window.revoked)throw Error('revoked')},
    })
    window.check='no'
    Archive.hasHeader=async()=>{if(window.check==='error') throw Error('unavailable');return window.check==='yes'}
    Archive.resume=async()=>window.opened?{ownerId:vet.uid,addLink:async()=>{},list:async()=>({patients:new Map(),invites:[],directories:[]})}:null
    Archive.unlock=async()=>{window.opened=true}
    for (const name of ['Arya','Luna','Sol','Milo','Nube','Otra cuenta']){
      const id=await m.createProfessionalPatient({name,species:'dog',sex:'unknown',conditions:[],allergies:[]},[],name==='Otra cuenta'?'other':undefined)
      if (['Milo','Nube'].includes(name)){
        const c=await window.__petlog.repo.db.professionalCases.get(id)
        const grantId=name.padEnd(22,'x')
        const expiresAt=Date.now()+3600000
        grants.set(grantId,{snapshot:c.snapshot,notes:[],expiresAt,version:'v1'})
        await m.archiveSharedCase(c.snapshot,[],{reader:vet.uid,grantId,expiresAt})
        localStorage.setItem('clinic-link:'+vet.uid+':'+grantId,'k'.repeat(43))
        if(name==='Milo') await window.__petlog.repo.db.professionalCases.add({...c,id:'local-duplicate',shared:undefined})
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
  assert.equal(await button('Escanear pasaporte').count(),1)
  assert.equal(await button('Abrir copia local').count(),0)
  assert.equal(await button('Opciones de Milo').count(),0)
  const milo=page.getByRole('button',{name:/Milo.*Ficha compartida/})
  assert.equal(await milo.count(),1)
  await milo.click()
  await page.getByRole('heading',{name:'Milo',exact:true}).waitFor()
  await button('Escanear pasaporte').click()
  await page.getByRole('dialog',{name:'Pasaporte'}).waitFor()
  assert.equal(await button('Hacer foto').count(),1)
  assert.equal(await button('Galería').count(),1)
  // Manual reviewed data exercises the same save step as the OCR; native camera is a separate test.
  await page.locator('#scan-passportNumber').fill('ES123456789')
  await page.getByText('He comprobado los datos y que corresponden a esta mascota.').click()
  await button('Aplicar a la ficha').click()
  await button('Guardar pasaporte').click()
  await page.getByText('Pasaporte guardado en este dispositivo.').waitFor()
  await button('Actualizar').click()
  await page.getByRole('button',{name:/Escanear pasaporte.*ES123456789/}).waitFor()
  assert.equal(await page.evaluate(async()=>{
    const rows=await window.__petlog.repo.db.professionalCases.toArray()
    const shared=rows.find(x=>x.shared&&x.snapshot.pet.name==='Milo')
    return shared.localPassport.profile.passport.passportNumber==='ES123456789'&&!shared.snapshot.pet.passport?.passportNumber
  }),true)
  await page.evaluate(()=>{window.revoked=true})
  await button('Actualizar').click()
  await page.getByRole('heading',{name:'Abrir historia clínica',exact:true}).waitFor()
  assert.equal(await button('Escanear pasaporte').count(),0)
  await page.evaluate(()=>{window.revoked=false})
  await page.getByRole('link',{name:'Volver'}).click()
  await page.getByText('Sincronizado ·', {exact:false}).first().waitFor()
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
  console.log('OK: 5 fichas únicas, filtros, desbloqueo y pasaporte local en ficha compartida')
} catch(e) {
  console.log(errors,(await page.locator('body').innerText()).slice(0,600))
  throw e
} finally { await browser.close(); await server.close() }
