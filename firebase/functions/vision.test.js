import {test} from 'node:test'
import assert from 'node:assert/strict'
import {invoke} from './vision.js'
const bad=(status,message)=>new Response(JSON.stringify({error:{message}}),{status})
const success=()=>new Response(JSON.stringify({stop_reason:'end_turn',usage:{input_tokens:800,output_tokens:150},
 content:[{type:'thinking'},{type:'text',text:JSON.stringify({multipleAnimals:false,pet:{name:'Luna',species:'Gato'},records:[]})}]}))
test('no filtra errores remotos ni repite peticiones de facturación incierta',async()=>{
 for(const status of [400,401,403,404,429,500,529]){
  let count=0
  const out=await invoke([],'demo',async()=>{count++;return bad(status,'secret-test')})
  assert.equal(count,1)
  assert.ok(out.diagnostic.includes(String(status)))
  assert.ok(!JSON.stringify(out).includes('secret-test'))
 }
})
test('solo ante rechazo de esquema adapta el formato y verifica el resultado',async()=>{
 const calls=[]
 const out=await invoke([],'demo',async(_,options)=>{
  calls.push(JSON.parse(options.body))
  return calls.length===1?bad(400,'output_config.format schema not supported'):success()
 })
 assert.equal(calls.length,2)
 assert.equal(calls[0].model,calls[1].model)
 assert.ok(!calls[1].output_config)
 assert.deepEqual(out.result.pet,{name:'Luna',species:'cat'})
})
test('no reintenta si hay un corte de red',async()=>{
 let count=0
 await assert.rejects(invoke([],'demo',async()=>{count++;throw Error('offline')}))
 assert.equal(count,1)
})

test('solo la cuota individual ofrece la ampliación Premium configurada', async () => {
  const { checkQuota, hold } = await import('./vision.js')
  const exhausted = { scans: 3 }
  assert.throws(() => checkQuota(hold, {}, exhausted, false, 10), (error) =>
    error.message === 'quota' && error.details.premiumMonthlyScans === 10)
  assert.throws(() => checkQuota(0, {}, exhausted, false, 10), { message: 'budget' })
  assert.throws(() => checkQuota(hold, {}, { ...exhausted, pending: 1, last: Date.now() }, false, 10), { message: 'busy' })
  assert.doesNotThrow(() => checkQuota(hold, {}, exhausted, true))
})
