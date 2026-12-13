import type { Attachment } from '../domain/types'
import { recognizeText } from './invoice'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Bundle the decoder with the application. No CDN or network OCR.
async function readChip(image: HTMLImageElement) {
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader')
  prepareZXingModule({ overrides: { locateFile: () => wasmUrl } })
  const canvas = document.createElement('canvas')
  const scale = Math.min(2, 3072 / Math.max(image.width, image.height))
  canvas.width = image.width * scale
  canvas.height = image.height * scale
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const w = canvas.width,
    h = canvas.height
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, w, h)
  const src = ctx.getImageData(0, 0, w, h)
  const scan = async () =>
    (await readBarcodes(src, { formats: ['Code128'], tryHarder: true, tryDownscale: false, minLineCount: 1 }))
      .filter((x) => x.isValid && /^\d{15}$/.test(x.text))
      .map((x) => x.text)
  const ids = await scan()
  if (ids.length) return ids
  // Boost contrast along narrow bars blurred by a phone camera.
  ctx.filter = 'blur(3px)'
  ctx.drawImage(image, 0, 0, w, h)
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
export async function analyzePage(file: Attachment, original?: File) {
  const image = new Image()
  image.src = original ? URL.createObjectURL(original) : file.data
  try {
    await image.decode()
    const codes = await readChip(image).catch(() => [])
    const text = await recognizeText(file)
    return { text, codes }
  } finally {
    if (original) URL.revokeObjectURL(image.src)
  }
}
