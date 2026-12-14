import { useEffect, useState } from 'react'
import { CLINIC_ENABLED, vetAccess, type VetIdentity } from './access'
import { Archive } from '../web/archive'
import { repo } from '../data/instance'
import { syncPatients } from './privateSync'

export async function connectArchive(user: VetIdentity, password: string) {
  try {
    await Archive.unlock(user, password)
    return true
  } catch {
    return false
  } // A changed password must never reset the archive.
}

export function useClinicArchive(user?: VetIdentity) {
  const [status, setStatus] = useState('')
  const [lockedFor, setLockedFor] = useState<string>()
  const [verifiedFor, setVerifiedFor] = useState<string>()
  const [attempt, retry] = useState(0)
  const [links, setLinks] = useState(new Map<string, string>())
  useEffect(() => {
    if (!CLINIC_ENABLED || !user) {
      setLinks(new Map())
      setStatus('')
      setLockedFor(undefined)
      setVerifiedFor(undefined)
      return
    }
    const access = vetAccess()
    let archive: Archive | null = null
    let checked = false
    let alive = true,
      busy = false,
      pending = false,
      timer: number | undefined
    const current = () => alive && access.currentReader() === user.uid
    const display = (text: string) => {
      if (current()) setStatus(text)
    }
    async function run() {
      if (!user || !current() || document.hidden) return
      if (busy) {
        pending = true
        return
      }
      if (!navigator.onLine) {
        display('Sin conexión · Los cambios quedan en el móvil.')
        return
      }
      busy = true
      try {
        archive ??= await Archive.resume(user)
        if (!current()) return
        setLockedFor(archive ? undefined : user.uid)
        if (archive) setVerifiedFor(undefined)
        if (!archive) {
          if (!checked) {
            try {
              const exists = await Archive.hasHeader(user)
              if (!current()) return
              setVerifiedFor(exists ? user.uid : undefined)
              checked = exists
            } catch {
              if (!current()) return
              setVerifiedFor(undefined)
              display('No se pudo comprobar el archivo web.')
              return
            }
          }
          display(checked ? 'Archivo web bloqueado' : 'Sin archivo web configurado')
          return
        }
        display('Sincronizando…')
        const { patients, invites, directories } = await archive.list(true)
        if (!current()) return
        const issues = await syncPatients(archive, user, patients, current)
        if (!current()) return
        const refs = new Map(invites.map((r) => [r.id, r.key]))
        for (const dir of directories) {
          try {
            for (const r of await access.directoryEntries(dir)) refs.set(r.id, r.key)
          } catch {
            issues.push('directorio compartido')
          }
        }
        if (!current()) return
        setLinks((old) => (JSON.stringify([...old]) === JSON.stringify([...refs]) ? old : refs))
        // Only publish live grants belonging to this authenticated reader.
        for (const row of await repo.db.professionalCases.toArray()) {
          const g = row.shared
          if (!current()) return
          if (
            !g ||
            row.deletedAt ||
            g.reader !== user.uid ||
            g.expiresAt <= Date.now() ||
            refs.has(g.grantId)
          )
            continue
          const key = localStorage.getItem('clinic-link:' + user.uid + ':' + g.grantId)
          if (!key) continue
          const ref = { id: g.grantId, key }
          try {
            await access.status(ref)
            if (current()) await archive.addLink('invite', ref)
          } catch {
            issues.push('acceso compartido')
          }
        }
        display(
          issues.length
            ? 'Pendiente de sincronizar · ' + issues.join(', ')
            : 'Sincronizado · ' + new Date().toLocaleTimeString(),
        )
      } catch {
        display('No se pudo sincronizar. Se conservan los cambios del móvil.')
      } finally {
        busy = false
        if (pending) {
          pending = false
          schedule()
        }
      }
    }
    function schedule() {
      window.clearTimeout(timer)
      timer = window.setTimeout(run, 900)
    }
    // Database changes include offline edits made from the import and agenda screens.
    const stop = repo.subscribe(() => {
      if (!busy && archive && navigator.onLine) display('Cambios pendientes…')
      schedule()
    })
    void run()
    const poll = window.setInterval(run, 30000)
    window.addEventListener('online', run)
    window.addEventListener('offline', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      alive = false
      stop()
      window.clearTimeout(timer)
      window.clearInterval(poll)
      window.removeEventListener('online', run)
      window.removeEventListener('offline', run)
      document.removeEventListener('visibilitychange', run)
    }
  }, [user, attempt])
  const locked = !!user && user.uid === lockedFor
  return { status, locked, offerSync: locked && user.uid === verifiedFor, links, retry: () => retry((n) => n + 1) }
}

export function UnlockArchive({ user, done }: { user: VetIdentity; done: () => void }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        const form = e.currentTarget,
          fields = new FormData(form)
        if (busy || !fields.get('password')) return
        setBusy(true)
        try {
          const current = await vetAccess().verifyPassword(String(fields.get('password')))
          if (current?.uid !== user.uid) throw Error()
          await Archive.unlock(
            current,
            String(fields.get('password')),
            String(fields.get('recovery') || '').trim() || undefined,
          )
          setError(false)
          done()
        } catch {
          setError(true)
        } finally {
          form.reset()
          setBusy(false)
        }
      }}
    >
      <label>
        Contraseña de Mimuko
        <input className="input" type="password" autoComplete="current-password" name="password" required />
      </label>
      {error && (
        <>
          <p role="alert">
            Comprueba la conexión y la contraseña. Si la cambiaste, añade la clave de recuperación de la web.
          </p>
          <label>
            Clave de recuperación
            <input className="input" type="password" name="recovery" autoComplete="off" />
          </label>
        </>
      )}
      <button className="btn primary" disabled={busy}>
        Desbloquear y sincronizar
      </button>
    </form>
  )
}
