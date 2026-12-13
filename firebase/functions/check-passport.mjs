// Test the production request with a synthetic page, before storing a new key.
import sharp from 'sharp'
import { invoke, pagesOf, cost } from './vision.js'
import { readFileSync } from 'node:fs'

const page = await sharp(Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300"><rect width="100%" height="100%" fill="white"/><g font-family="sans-serif" font-size="32"><text x="30" y="65">II. DESCRIPCIÓN DEL ANIMAL</text><text x="30" y="145">Nombre / Name: Luna</text><text x="30" y="220">Especie / Species: Gato</text></g></svg>'
)).jpeg().toBuffer()
const pages = await pagesOf({consent:true,images:['data:image/jpeg;base64,'+page.toString('base64')]})
const apiKey = readFileSync(0,'utf8').trim()
function fail(reason) {
  console.error('Prueba detenida. ' + reason)
  console.error('No se guardó la clave ni se inició el despliegue.')
  process.exitCode = reason.startsWith('HTTP 401 ') ? 41 : 1
}
try {
  const {result,usage,diagnostic} = await invoke(pages,apiKey)
  if (diagnostic) fail(diagnostic)
  else if (cost(usage) === null) fail('Claude no devolvió un contador de tokens válido.')
  else if (result?.pet?.name?.toLowerCase() !== 'luna') fail('Claude respondió pero no identificó el nombre de la ficha ficticia.')
  else if (result.pet.species !== 'cat') fail('Claude respondió pero no identificó la especie de la ficha ficticia.')
  else console.log('Prueba de Claude correcta. Coste estimado en USD',cost(usage)/1e6)
} catch (err) {
  const network = ['ENOTFOUND','ECONNRESET','ECONNREFUSED','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','EAI_AGAIN']
  if (err?.name==='TimeoutError') fail('Claude no respondió en 65 segundos.')
  else if(network.includes(err?.cause?.code)) fail('Error de conexión con Anthropic · '+err.cause.code)
  else fail('No se pudo completar la conexión con Claude.')
}
