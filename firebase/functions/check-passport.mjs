// Test the production request with a synthetic page, before storing a new key.
import sharp from 'sharp'
import { invoke, pagesOf, cost } from './vision.js'
import { readFileSync } from 'node:fs'

const page = await sharp(Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300"><rect width="100%" height="100%" fill="white"/><g font-family="sans-serif" font-size="32"><text x="30" y="65">II. DESCRIPCIÓN DEL ANIMAL</text><text x="30" y="145">Nombre / Name: Luna</text><text x="30" y="220">Especie / Species: Gato</text></g></svg>'
)).jpeg().toBuffer()
const pages = await pagesOf({consent:true,images:['data:image/jpeg;base64,'+page.toString('base64')]})
const apiKey = readFileSync(0,'utf8').trim()
try {
  const {result,usage} = await invoke(pages,apiKey)
  if (result?.pet?.name?.toLowerCase() !== 'luna' || result?.pet?.species !== 'cat' || cost(usage) === null) throw Error()
  console.log('Prueba de Claude correcta. Coste estimado en USD',cost(usage)/1e6)
} catch {
  console.error('Falló la prueba de Claude. Comprueba el acceso a Haiku 5.5, el saldo y la clave. No se ha guardado la clave.')
  process.exitCode = 1
}
