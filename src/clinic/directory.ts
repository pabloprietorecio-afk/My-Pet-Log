import { grantCode, parseGrantCode, vetAccess, type GrantRef } from './access'
import { professionalCases, type ProfessionalCase } from '../data/professional'

const storageKey = (uid: string) => 'clinic-directory:' + uid
export const directoryCode = (ref: GrantRef) => grantCode(ref).replace(/^MC1/, 'MP1')
export function parseDirectory(code: string) {
  if (!code.startsWith('MP1.')) throw Error('Código de vinculación no válido')
  return parseGrantCode(code.replace(/^MP1/, 'MC1'))
}
export function pairedDirectory(uid: string) {
  const value = localStorage.getItem(storageKey(uid))
  return value ? parseDirectory(value) : null
}
export async function publishLinks(uid: string) {
  const access = vetAccess()
  if ((await access.uid()) !== uid) throw Error('Cuenta distinta')
  const directory = pairedDirectory(uid) ?? (await access.createDirectory())
  localStorage.setItem(storageKey(uid), directoryCode(directory))
  const known = new Set((await access.directoryEntries(directory)).map((r) => r.id))
  for (const { shared } of await professionalCases(uid)) {
    if (!shared || shared.reader !== uid || shared.expiresAt <= Date.now() || known.has(shared.grantId))
      continue
    const key = localStorage.getItem('clinic-link:' + uid + ':' + shared.grantId)
    if (key) await access.addDirectoryEntry(directory, { id: shared.grantId, key })
  }
  return directoryCode(directory)
}

/** Agrupa solo por el identificador original, nunca por nombre, raza o contacto.
 * El listado oculta las copias; no las elimina ni mezcla sus datos. */
export function visibleProfessionalCases(rows: ProfessionalCase[], uid: string, now = Date.now()) {
  const best = new Map<string, { row: ProfessionalCase; priority: number }>()
  for (const row of rows) {
    if (row.deletedAt || (row.cloud && row.cloud.uid !== uid) || (row.shared && row.shared.reader !== uid)) continue
    const priority = row.shared ? (row.shared.expiresAt > now ? 3 : 0) : row.cloud ? 2 : 1
    const key = row.snapshot.pet.id
    const current = best.get(key)
    if (!current || priority > current.priority ||
        (priority === current.priority && row.updatedAt > current.row.updatedAt))
      best.set(key, { row, priority })
  }
  return [...best.values()].map(({ row }) => row)
}
