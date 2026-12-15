import type { Attachment } from '../domain/types'
import { canRecognize, recognizeText } from './invoice'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Bundle the decoder with the application. No CDN or network OCR.
async function readChip(image: HTMLImageElement, rotated=false) {
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader')
  prepareZXingModule({ overrides: { locateFile: () => wasmUrl } })
  const canvas = document.createElement('canvas')
  const scale = Math.min(2, 3072 / Math.max(image.width, image.height))
  canvas.width = (rotated?image.height:image.width) * scale
  canvas.height = (rotated?image.width:image.height) * scale
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const w = canvas.width,
    h = canvas.height
  function draw(){
    ctx.save()
    if(rotated){ctx.translate(0,h);ctx.rotate(-Math.PI/2)}
    ctx.drawImage(image,0,0,rotated?h:w,rotated?w:h)
    ctx.restore()
  }
  ctx.imageSmoothingQuality = 'high'
  draw()
  const src = ctx.getImageData(0, 0, w, h)
  const scan = async () =>
    (await readBarcodes(src, { formats: ['Code128'], tryHarder: true, tryDownscale: false, minLineCount: 1 }))
      .filter((x) => x.isValid && /^\d{15}$/.test(x.text))
      .map((x) => x.text)
  const ids = await scan()
  if (ids.length) return ids
  // Boost contrast along narrow bars blurred by a phone camera.
  ctx.filter = 'blur(3px)'
  draw()
  const blur = ctx.getImageData(0, 0, w, h).data
  for (let i = 0; i < src.data.length; i += 4) {
    const gray = 2 * src.data[i + 1] - blur[i + 1]
    src.data[i] = src.data[i + 1] = src.data[i + 2] = gray
  }
  return scan()
}
export async function turnPage(file: Attachment) {
  const image = new Image()
  image.src = file.data
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.height
  canvas.height = image.width
  const ctx = canvas.getContext('2d')!
  ctx.translate(0, image.width)
  ctx.rotate(-Math.PI / 2)
  ctx.drawImage(image, 0, 0)
  return { ...file, data: canvas.toDataURL('image/jpeg', 0.9) }
}
// Blue ink interferes less in the blue channel. The worker receives only
// one intensity plane and never needs the original file or any network API.
async function readSerial(image: HTMLImageElement, footer = false): Promise<string | undefined> {
  const top = footer ? Math.floor(image.height * 0.72) : 0
  const sourceHeight = image.height - top
  const scale = Math.min(1, (footer ? 2600 : 1600) / Math.max(image.width, sourceHeight))
  const canvas = document.createElement('canvas')
  const width = canvas.width = Math.round(image.width * scale)
  const height = canvas.height = Math.max(1, Math.round(sourceHeight * scale))
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, top, image.width, sourceHeight, 0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height).data
  const gray = new Uint8Array(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = pixels[4 * i + 2]
  const worker = new Worker(new URL('./perforations.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<string | undefined>((resolve) => {
    const finish = (value?: string) => {
      clearTimeout(timer)
      worker.terminate()
      resolve(value)
    }
    const timer = setTimeout(() => finish(), 8000)
    worker.onmessage = e => finish(e.data)
    worker.onerror = () => finish()
    worker.postMessage({ gray, width, height }, [gray.buffer])
  })
}
export async function analyzePage(file: Attachment, original?: File) {
  const image = new Image()
  image.src = original ? URL.createObjectURL(original) : file.data
  try {
    await image.decode()
    const reading = readSerial(image).catch(() => undefined)
    let codes = await readChip(image).catch(() => [])
    if(!codes.length)codes=await readChip(image,true).catch(()=>[])
    let text = ''
    if (original && canRecognize()) {
      // The archived attachment is compressed for sync. Keep fine handwriting
      // and small print in a separate, bounded image just for on-device OCR.
      const scale = Math.min(1, 3000 / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      try {
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
        text = await recognizeText({ ...file, mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.94) })
      } catch {
        // Fall back to the smaller attachment on low-memory devices.
      } finally {
        canvas.width = canvas.height = 0
      }
    }
    if (!text.trim()) text = await recognizeText(file)
    const serial = await reading ?? await readSerial(image, true).catch(() => undefined)
    return { text, codes, serial }
  } finally {
    if (original) URL.revokeObjectURL(image.src)
  }
}
