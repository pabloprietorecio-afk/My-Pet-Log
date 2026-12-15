import { describe, expect, it } from 'vitest'
import { clearArchiveKey, readArchiveKey, writeArchiveKey } from '../src/web/archiveKey'

function store() {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

describe('clave del archivo profesional', () => {
  it('sobrevive al cierre de la app: sessionStorage nuevo no vuelve a pedir sincronizar', () => {
    const local = store()
    writeArchiveKey('uid-1', 'clave', local, store())
    // Reapertura: la sesión anterior se perdió, el dispositivo conserva la clave.
    expect(readArchiveKey('uid-1', local, store())).toBe('clave')
  })

  it('migra la clave guardada por la versión anterior en sessionStorage', () => {
    const local = store()
    const session = store()
    session.setItem('mimuko:web:uid-1', 'clave-antigua')
    expect(readArchiveKey('uid-1', local, session)).toBe('clave-antigua')
    expect(readArchiveKey('uid-1', local, store())).toBe('clave-antigua')
    expect(session.map.size).toBe(0)
  })

  it('cerrar sesión borra la clave de ambos almacenes', () => {
    const local = store()
    const session = store()
    writeArchiveKey('uid-1', 'clave', local, session)
    session.setItem('mimuko:web:uid-1', 'clave')
    clearArchiveKey('uid-1', local, session)
    expect(readArchiveKey('uid-1', local, session)).toBeNull()
  })

  it('sin desbloqueo previo no hay clave que reanudar', () => {
    expect(readArchiveKey('uid-1', store(), store())).toBeNull()
  })
})
