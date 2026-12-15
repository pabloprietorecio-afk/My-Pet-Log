/**
 * Facturas: convertir el archivo elegido (foto o PDF) en adjunto y leer su texto en el propio teléfono.
 *
 * El tamaño está limitado para que el gasto quepa en un registro de la sincronización entre dueños
 * (ver firebase/firestore.rules: cada registro cifrado < 1 MB).
 */
import { Capacitor, registerPlugin } from '@capacitor/core'
import type { Attachment } from '../domain/types'
import { fileToSmallDataUrl } from './photo'
import { tl } from '../i18n'

/** Máximo de caracteres del data-URL (≈ 520 KB de archivo). */
export const MAX_ATTACHMENT_CHARS = 720_000

export class AttachmentError extends Error {}

const readDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

export const isPdf = (a: Pick<Attachment, 'mime' | 'name'>) => a.mime === 'application/pdf' || /\.pdf$/i.test(a.name)

/** Foto → JPEG reducido (legible para la aseguradora). PDF → tal cual si no es demasiado grande. */
export async function fileToAttachment(file: File | Blob, name = (file as File).name || 'factura'): Promise<Attachment> {
  const mime = file.type || (/\.pdf$/i.test(name) ? 'application/pdf' : 'image/jpeg')
  if (mime === 'application/pdf') {
    const data = await readDataUrl(new Blob([file], { type: 'application/pdf' }))
    if (data.length > MAX_ATTACHMENT_CHARS) throw new AttachmentError(tl('Ese PDF es demasiado grande (máximo 500 KB). Haz una foto de la factura o una captura de pantalla.'))
    return { name, mime, data }
  }
  if (!mime.startsWith('image/')) throw new AttachmentError(tl('Solo se pueden adjuntar fotos o PDF.'))
  const f = file instanceof File ? file : new File([file], name, { type: mime })
  for (const [side, q] of [[1600, 0.8], [1280, 0.72], [1024, 0.65]] as const) {
    const data = await fileToSmallDataUrl(f, side, q)
    if (data.length <= MAX_ATTACHMENT_CHARS) return { name: name.replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg', data }
  }
  throw new AttachmentError(tl('No se pudo reducir la imagen. Prueba con otra foto.'))
}

export function attachmentBlob(a: Attachment): Blob {
  const b64 = a.data.slice(a.data.indexOf(',') + 1)
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: a.mime })
}

// ── Lectura en el teléfono (complemento nativo «Invoice») ─────────────────

interface InvoicePlugin {
  /** Texto reconocido (ML Kit, en el teléfono). Para PDF, de las primeras páginas. */
  recognize(o: { data: string; mime: string; invoiceRows?: boolean }): Promise<{ text: string }>
  /** Primera página de un PDF como imagen, para la vista previa. */
  renderPdf(o: { data: string; width?: number }): Promise<{ image: string; pages: number }>
}
const Native = registerPlugin<InvoicePlugin>('Invoice')
const available = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Invoice')

/** Devuelve el texto de la factura, o '' si en este dispositivo no se puede leer. Nunca sale del teléfono. */
export async function recognizeText(a: Attachment, invoiceRows = false): Promise<string> {
  if (!available()) return ''
  try {
    return (await Native.recognize({ data: a.data, mime: a.mime, invoiceRows })).text ?? ''
  } catch {
    return ''
  }
}

/** Imagen de la primera página de un PDF (solo en la app instalada). */
export async function pdfPreview(a: Attachment, width = 900): Promise<string | null> {
  if (!available()) return null
  try {
    return (await Native.renderPdf({ data: a.data, width })).image
  } catch {
    return null
  }
}

/** Para pruebas en el navegador: permite simular la lectura. */
export const canRecognize = available

/** En facturas digitales, lee las celdas originales. En fotos y escaneos utiliza el OCR local. */
export async function readInvoiceText(a: Attachment): Promise<string> {
  if (isPdf(a)) {
    try {
      const { invoicePdfText } = await import('./invoicePdf')
      const text = await invoicePdfText(await attachmentBlob(a).arrayBuffer())
      if (/\d[.,]\d{2}\b/.test(text)) return text
    } catch { /* PDF protegido o sin texto utilizable. */ }
  }
  return recognizeText(a, true)
}
