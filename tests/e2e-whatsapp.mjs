import {chromePath} from './chrome.mjs'
import assert from 'node:assert/strict'
const base=process.env.PETLOG_URL||'http://localhost:5199/'
import {chromium} from 'playwright-core'
const b=await chromium.launch({executablePath:chromePath,args:['--no-sandbox']})
try{
const p=await b.newPage({locale:'es-ES'})
p.setDefaultTimeout(4500)
await p.route('**/*',async r=>{
 const url=new URL(r.request().url())
 if(url.origin!==new URL(base).origin)return r.abort()
 if(url.pathname==='/src/clinic/access.ts'){
 const res=await r.fetch()
 const s=await res.text()
 return r.fulfill({response:res,body:s.replace(/function vetAccess\(\) \{/, "function vetAccess() {return {uid:async()=> 'vet',professionalSession:async()=>({uid:'vet',name:'Ana',clinic:'Centro'})};").replace(/const CLINIC_ENABLED = [^;]+;/,'const CLINIC_ENABLED = true;')})
 }
 if(url.pathname==='/src/clinic/whatsapp.ts'){
 const res=await r.fetch()
 return r.fulfill({response:res,body:(await res.text()).replace(/async function whatsapp\(action, data = \{\}\) \{/,"async function whatsapp(action, data = {}) { (window.calls??=[]).push({action,...data});return {};")})
 }
 return r.continue()
})
await p.goto(base+'#/profesional')
await p.waitForFunction(()=>window.__petlog)
await p.evaluate(async()=>{
 const m=await import('/src/data/professional.ts')
 const id=await m.createProfessionalPatient({name:'Prueba',species:'dog',sex:'unknown',conditions:[],allergies:[]})
 const c=await window.__petlog.repo.db.professionalCases.get(id)
 await m.archiveSharedCase(c.snapshot,[{id:'nota1',reason:'Control',author:'Ana',clinic:'Centro',at:new Date().toISOString(),plan:'',assessment:'',findings:'',followup:'2030-01-03',reminderPhone:'+34600000000'}],{grantId:'permiso1',reader:'vet',expiresAt:Date.now()+3600000})
})
const click=async name=>p.getByRole('button',{name,exact:true}).click()
await click('Fichas compartidas')
await click('Abrir copia local')
await p.locator('button.list-item').filter({hasText:'Control'}).first().click()
await click('Editar')
await p.getByLabel('Motivo de consulta').fill('Revisión')
await click('Guardar')
await p.waitForFunction(async()=> (await window.__petlog.repo.db.professionalCases.toArray())[0].notes[0].reason==='Revisión')
const cancellations=()=>p.evaluate(()=>window.calls.filter(c=>c.action==='schedule'))
assert.deepEqual((await cancellations()).map(c=>[c.id,c.grant,c.enabled]),[['nota1','permiso1',false]])
await click('Eliminar registro')
await p.getByRole('alertdialog').getByRole('button',{name:'Eliminar'}).click()
await p.waitForFunction(async()=>!!(await window.__petlog.repo.db.professionalCases.toArray())[0].deletedAt)
assert.ok((await cancellations()).every(c=>c.grant==='permiso1'&&!c.enabled))
console.log('Edición y borrado con el permiso original OK')
}finally{await b.close()}
