import type { Archive } from '../web/archive'
import type { Patient } from '../web/agenda'
import type { ClinicalConsultation, VetIdentity } from './access'
import type { ProfessionalCase, ProfessionalNote } from '../data/professional'
import { repo } from '../data/instance'
import { newId } from '../domain/ids'
import { b64url } from '../sync/crypto'

type Stamp = { revision: string; hash: string }
export type ClinicState = {
  uid: string
  profile?: Stamp
  notes?: Record<string, Stamp>
  linkedId?: string
}
type Store = Pick<Archive, 'ownerId' | 'writePatient' | 'writeNote'>
const json = (v: unknown) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  )
async function hash(value: unknown) {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json(value)))))
}

// Compare the last common revision, never the clocks on the two devices.
// Equal payloads also acknowledge a write whose response was lost offline.
async function reconcile<T>(
  local: T,
  remote: T | undefined,
  revision: string | undefined,
  base: Stamp | undefined,
  write: (v: T, revision?: string) => Promise<string>,
) {
  const digest = await hash(local)
  if (remote && revision) {
    if (digest === (await hash(remote))) return { value: local, stamp: { revision, hash: digest } }
    if (base?.hash === digest) return { value: remote, stamp: { revision, hash: await hash(remote) } }
  }
  if (revision !== base?.revision) throw Error('conflict')
  return { value: local, stamp: { hash: digest, revision: await write(local, revision) } }
}

function localNote(n: ClinicalConsultation): ProfessionalNote {
  const { revision: _, name, visitAt: __, ...rest } = n
  return { ...rest, author: name }
}
async function mergeCase(store: Store, user: VetIdentity, row: ProfessionalCase, remote?: Patient) {
  const state = row.cloud!
  const petId = row.snapshot.pet.id
  const pet = { ...row.snapshot.pet }
  if (row.contact?.name && !pet.ownerName) pet.ownerName = row.contact.name
  if (row.contact?.phone && !pet.ownerPhone) pet.ownerPhone = row.contact.phone
  const linkedId = remote?.linkedId
  const profile = await reconcile(
    { ...row.snapshot, pet },
    remote?.snapshot,
    remote?.version,
    state.profile,
    (snapshot, rev) => store.writePatient(snapshot, rev, linkedId),
  )
  const pending = new Map(row.notes.map((n) => [n.id, n]))
  const online = new Map(remote?.notes.map((n) => [n.id, n]))
  for (const [id, n] of online) if (!pending.has(id)) pending.set(id, localNote(n))
  const notes: ProfessionalNote[] = []
  const stamps = new Map<string, Stamp>()
  for (const [id, n] of pending) {
    const other = online.get(id)
    const result = await reconcile(
      n,
      other && localNote(other),
      other?.revision,
      state.notes?.[id],
      (note, rev) =>
        store.writeNote(petId, { ...note, name: note.author, author: other?.author ?? user.uid }, rev),
    )
    notes.push(result.value)
    stamps.set(id, result.stamp)
  }
  notes.sort((a, b) => a.at.localeCompare(b.at))
  return {
    ...row,
    snapshot: profile.value,
    notes,
    contact: undefined,
    cloud: { uid: user.uid, profile: profile.stamp, notes: Object.fromEntries(stamps), linkedId },
  }
}

export async function syncPatients(
  store: Store,
  user: VetIdentity,
  patients: Map<string, Patient>,
  active: () => boolean,
) {
  if (store.ownerId !== user.uid) throw Error('account')
  const table = repo.db.professionalCases
  const rows = (await table.toArray()).filter((c) => !c.shared && c.cloud?.uid === user.uid)
  const byPet = new Map(rows.map((c) => [c.snapshot.pet.id, c]))
  const problems: string[] = []
  for (const petId of new Set([...patients.keys(), ...byPet.keys()])) {
    if (!active()) break
    const old = byPet.get(petId),
      remote = patients.get(petId)
    if (old?.deletedAt) continue // removing a local copy never erases a remote history
    const now = new Date().toISOString()
    const row = old ?? {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      snapshot: remote!.snapshot,
      notes: [],
      cloud: { uid: user.uid },
    }
    try {
      const merged = await mergeCase(store, user, row, remote)
      if (!active()) break
      if (json(old) === json(merged)) continue
      await repo.db.transaction('rw', table, async () => {
        // A form can be saved while a network request is in flight.
        const current = old
          ? await table.get(old.id)
          : await table.filter((c) => c.cloud?.uid === user.uid && c.snapshot.pet.id === petId).first()
        if (!active() || json(current) !== json(old)) throw Error('changed')
        await table.put({ ...merged, updatedAt: new Date().toISOString() })
      })
      repo.touch()
    } catch (e) {
      const reason = e instanceof Error ? e.message : ''
      problems.push(
        row.snapshot.pet.name +
          (reason === 'conflict'
            ? ' (cambios en ambos dispositivos)'
            : reason === 'capacity'
              ? ' (archivo demasiado grande)'
              : ''),
      )
    }
  }
  return problems
}
