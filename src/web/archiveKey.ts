// La clave del archivo profesional debe sobrevivir al cierre de la app:
// sessionStorage se borra al matar el proceso (Android WebView incluido) y
// eso hacía que Mimuko pidiera sincronizar en cada apertura aunque ya se
// hubiera desbloqueado. Se guarda en localStorage, como las claves de los
// enlaces clínicos, y se borra al cerrar sesión (Archive.clear).
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const keyId = (uid: string) => 'mimuko:web:' + uid

function safe<T>(run: () => T, fallback: T): T {
  try {
    return run()
  } catch {
    return fallback
  }
}

export function readArchiveKey(
  uid: string,
  local: Store = localStorage,
  session: Store = sessionStorage,
): string | null {
  const saved = safe(() => local.getItem(keyId(uid)), null)
  if (saved) return saved
  // Migración: sesiones desbloqueadas con la versión anterior.
  const legacy = safe(() => session.getItem(keyId(uid)), null)
  if (legacy) writeArchiveKey(uid, legacy, local, session)
  return legacy
}

export function writeArchiveKey(
  uid: string,
  key: string,
  local: Store = localStorage,
  session: Store = sessionStorage,
) {
  safe(() => local.setItem(keyId(uid), key), undefined)
  safe(() => session.removeItem(keyId(uid)), undefined)
}

export function clearArchiveKey(
  uid: string,
  local: Store = localStorage,
  session: Store = sessionStorage,
) {
  safe(() => local.removeItem(keyId(uid)), undefined)
  safe(() => session.removeItem(keyId(uid)), undefined)
}
