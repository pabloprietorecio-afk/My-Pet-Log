/**
 * Facturas recibidas desde otras apps (WhatsApp, Gmail, Archivos…) con «Compartir → Mimuko».
 *
 * Android entrega el archivo a MainActivity (intent ACTION_SEND); el complemento nativo «ShareIn» lo guarda
 * hasta que la parte web lo recoge con `take()` (al arrancar o con el evento `received` si la app ya estaba abierta).
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { Attachment } from '../domain/types'
import { fileToAttachment } from './invoice'

interface Shared {
  name: string
  mime: string
  /** Base64 sin prefijo. */
  data: string
}
interface ShareInPlugin {
  take(): Promise<{ file?: Shared; error?: string }>
  addListener(ev: 'received', cb: () => void): Promise<PluginListenerHandle>
}
const Native = registerPlugin<ShareInPlugin>('ShareIn')

let pending: Attachment | null = null

/** La hoja de nuevo gasto recoge la factura recibida (una sola vez). */
export function takeIncomingInvoice(): Attachment | null {
  const p = pending
  pending = null
  return p
}

/** Solo para pruebas en el navegador. */
export function _setIncoming(a: Attachment | null) {
  pending = a
}

async function collect(): Promise<Attachment | 'error' | null> {
  const r = await Native.take()
  if (r.error) return 'error'
  if (!r.file) return null
  const bin = atob(r.file.data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return fileToAttachment(new Blob([bytes], { type: r.file.mime }), r.file.name)
}

/**
 * Escucha facturas compartidas. `open` recibe la factura ya convertida y decide adónde ir;
 * `fail` recibe el motivo si no se pudo leer (p. ej. un PDF demasiado grande).
 */
export function listenShareIn(open: () => void, fail: (msg?: string) => void): () => void {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('ShareIn')) return () => {}
  const run = async () => {
    try {
      const a = await collect()
      if (a === 'error') return fail()
      if (!a) return
      pending = a
      open()
    } catch (e) {
      fail(e instanceof Error ? e.message : undefined)
    }
  }
  void run()
  const h = Native.addListener('received', () => void run())
  return () => void h.then((x) => x.remove())
}
