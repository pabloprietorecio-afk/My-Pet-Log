import { grantCode, parseGrantCode, vetAccess, type GrantRef } from './access'
import { professionalCases } from '../data/professional'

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
