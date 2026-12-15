import { duplicateKey, transition, type RecordRx, type Status } from '../presvet/model'
import { getApp } from 'firebase/app'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  type Timestamp,
  getFirestore,
  runTransaction,
  serverTimestamp,
  setDoc,
  type DocumentReference,
} from 'firebase/firestore/lite'
import {
  b64url,
  importKeys,
  newRawKey,
  open,
  randomToken,
  recordId,
  seal,
  type SyncKeys,
} from '../sync/crypto'
import type { ClinicalConsultation, ConsultationInput, GrantRef, VetIdentity } from '../clinic/access'
import type { Pet } from '../domain/types'
import type { Patient } from './agenda'

import type { ClinicalSnapshot } from '../domain/clinicalSnapshot'

// Kept inside the encrypted patient so older clients preserve it when changing a portrait.
type Details = Omit<ClinicalSnapshot, 'pet'> & Pick<Pet, 'photo' | 'passport'>
type Parts = { count: number; token: string }
type ArchivedPet = Pet & { clinicalDetails?: Details | Parts }
type Entry =
  | { type: 'patient'; pet: ArchivedPet; linkedId?: string }
  | { type: 'note'; petId: string; note: ClinicalConsultation }
  | { type: 'invite' | 'directory'; ref: GrantRef }
const enc = new TextEncoder()
const keyId = (uid: string) => 'mimuko:web:' + uid
type Header = { uid: string; key: string }
type Box = { iv: string; ct: string }
async function wrappingKeys(password: string, uid: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('mimuko:clinic:v1:' + uid), iterations: 600000 },
    key,
    256,
  )
  return importKeys(b64url(new Uint8Array(bits)))
}
async function space(user: VetIdentity, prefix = '') {
  const id = b64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(prefix + keyId(user.uid)))),
  )
  return doc(getFirestore(getApp('mimuko-clinic-vet')), 'households', id)
}
function write(uid: string, box: Box) {
  return { ...box, by: uid, u: serverTimestamp() }
}
async function ensureOwner(root: DocumentReference, uid: string) {
  // Only the creator is made a member. No household invitations are issued.
  let existing
  try {
    existing = await getDoc(root)
  } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') throw e
    try {
      await setDoc(root, { owner: uid, createdAt: serverTimestamp() })
    } catch (err) {
      if ((err as { code?: string }).code !== 'permission-denied') throw err
    }
    try {
      await setDoc(doc(root, 'members', uid), { invite: '', joinedAt: serverTimestamp() })
    } catch (err) {
      if ((err as { code?: string }).code !== 'permission-denied') throw err
    }
    existing = await getDoc(root)
  }
  if (existing.data()?.owner !== uid) throw Error('access')
}
import { type Board, emptyBoard } from './operations'
import { clearArchiveKey, readArchiveKey, writeArchiveKey } from './archiveKey'
export class Archive {
  private async rxSpace() {
    const root = await space(this.user, 'presvet:')
    await ensureOwner(root, this.user.uid)
    return collection(root, 'records')
  }
  async prescriptions(): Promise<RecordRx[]> {
    const rows = await getDocs(await this.rxSpace())
    const items: RecordRx[] = []
    for (const snap of rows.docs) {
      if (!snap.id.startsWith('rx-')) continue
      const box = snap.data() as Box
      const { scope, row } = await open<{ scope: string; row: RecordRx }>(this.keys, box)
      if (scope !== 'presvet:' + this.user.uid || snap.id !== 'rx-' + row.id) throw Error('invalid')
      items.push({ ...row, revision: box.iv })
    }
    return items.sort((a, b) => b.data.date.localeCompare(a.data.date))
  }
  async savePrescription(input: RecordRx, state: Status, reference: string) {
    const records = await this.rxSpace(),
      scope = 'presvet:' + this.user.uid
    const target = doc(records, 'rx-' + input.id)
    return runTransaction(records.firestore, async (tx) => {
      const snap = await tx.get(target)
      if (snap.data()?.iv !== input.revision) throw Error('conflict')
      const old = snap.exists()
        ? await open<{ scope: string; row: RecordRx }>(this.keys, snap.data() as Box)
        : null
      if (old && (old.scope !== scope || old.row.id !== input.id || old.row.patient !== input.patient))
        throw Error('invalid')
      const previous: RecordRx = old?.row ?? {
        id: input.id,
        patient: input.patient,
        data: input.data,
        state: 'draft',
        events: [],
      }
      const row = transition(
        previous.state === 'draft' ? { ...previous, data: input.data } : previous,
        state,
        reference,
      )
      const lock = (r: RecordRx) =>
        r.state !== 'draft' && r.state !== 'void' && r.state !== 'rejected' && r.data.supply !== '3'
      if (lock(previous) !== lock(row)) {
        const key = await recordId(this.keys, 'presvet-lock', duplicateKey(row.data))
        const ref = doc(records, 'key-' + key),
          prior = await tx.get(ref)
        const owner = prior.exists()
          ? await open<{ key: string; id: string }>(this.keys, prior.data() as Box)
          : undefined
        if (owner && (owner.key !== key || (owner.id && owner.id !== row.id))) throw Error('duplicate')
        tx.set(ref, write(this.user.uid, await seal(this.keys, { key, id: lock(row) ? row.id : '' })))
      }
      const box = await seal(this.keys, { scope, row })
      tx.set(target, write(this.user.uid, box))
      return { ...row, revision: box.iv }
    })
  }
  private async boardRef() {
    const uid = this.user.uid
    const root = await space(this.user, 'operations:')
    await ensureOwner(root, uid)
    return doc(root, 'records', 'operations-v1')
  }
  async board() {
    const snap = await getDoc(await this.boardRef())
    if (!snap.exists()) return { data: emptyBoard, revision: undefined }
    const box = snap.data() as Box
    const payload = await open<{ scope: string; data: Board }>(this.keys, box)
    if (payload.scope !== 'operations:' + this.user.uid) throw Error('invalid')
    return { data: payload.data, revision: box.iv }
  }
  async saveBoard(data: Board, revision?: string) {
    const target = await this.boardRef()
    const uid = this.user.uid
    const box = await seal(this.keys, { scope: 'operations:' + uid, data })
    if (box.ct.length >= 1000000) throw Error('capacity')
    await runTransaction(target.firestore, async (tx) => {
      const snap = await tx.get(target)
      if (snap.data()?.iv !== revision) throw Error('conflict')
      tx.set(target, write(uid, box))
    })
    return box.iv
  }
  private constructor(
    private user: VetIdentity,
    private root: DocumentReference,
    private keys: SyncKeys,
    readonly recovery: string,
  ) {}
  static clear(uid: string) {
    clearArchiveKey(uid)
  }
  // Check only the current professional's encrypted header. Never provision an
  // archive (ensureOwner/unlock) while deciding whether to show the invitation.
  static async hasHeader(user: VetIdentity) {
    const root = await space(user)
    return (await getDoc(doc(root, 'records', 'archive-v1'))).exists()
  }
  static async resume(user: VetIdentity) {
    const key = readArchiveKey(user.uid)
    if (!key) return null
    return new Archive(user, await space(user), await importKeys(key), key)
  }
  static async unlock(user: VetIdentity, password: string, recovery?: string) {
    const { uid } = user,
      root = await space(user),
      db = root.firestore
    await ensureOwner(root, uid)
    const header = doc(root, 'records', 'archive-v1'),
      wrap = await wrappingKeys(password, uid)
    const raw = await runTransaction(db, async (tx) => {
      const current = await tx.get(header)
      if (current.exists()) {
        try {
          const saved = await open<Header>(wrap, current.data() as Box)
          if (saved.uid === uid) return saved.key
        } catch {
          /* La contraseña cambió. Nunca sustituir una clave sin comprobarla. */
        }
        if (!recovery) throw Error('recovery')
        try {
          const proof = await tx.get(doc(root, 'records', 'proof-v1'))
          const check = await open<{ uid: string }>(await importKeys(recovery), proof.data() as Box)
          if (check.uid !== uid) throw Error()
        } catch {
          throw Error('recovery')
        }
      }
      const key = current.exists() ? recovery! : newRawKey()
      tx.set(header, write(uid, await seal(wrap, { uid, key })))
      tx.set(doc(root, 'records', 'proof-v1'), write(uid, await seal(await importKeys(key), { uid })))
      return key
    })
    writeArchiveKey(uid, raw)
    return new Archive(user, root, await importKeys(raw), raw)
  }
  private async rid(entry: Entry) {
    const id = entry.type === 'patient' ? entry.pet.id : entry.type === 'note' ? entry.note.id : entry.ref.id
    return recordId(this.keys, entry.type, id)
  }
  private async put(entry: Entry, revision?: string, parts: { ref: DocumentReference; box: Box }[] = []) {
    const id = await this.rid(entry)
    const target = doc(this.root, 'records', id)
    const box = await seal(this.keys, { uid: this.user.uid, entry })
    if (box.ct.length >= 1000000) throw Error('capacity')
    if (entry.type === 'note' || entry.type === 'patient') {
      await runTransaction(this.root.firestore, async (tx) => {
        const prev = await tx.get(target)
        if (prev.data()?.iv !== revision) throw Error('conflict')
        for (const part of parts) tx.set(part.ref, write(this.user.uid, part.box))
        tx.set(target, write(this.user.uid, box))
      })
    } else await setDoc(target, write(this.user.uid, box))
    return box.iv
  }
  get ownerId() {
    return this.user.uid
  }

  private async partRefs(id: string, count: number) {
    if (!Number.isInteger(count) || count < 1 || count > 40) throw Error('capacity')
    const root = await space(this.user, 'history:')
    await ensureOwner(root, this.user.uid)
    const prefix = await recordId(this.keys, 'history', id)
    return Array.from({ length: count }, (_, i) => doc(root, 'records', prefix + '-' + i))
  }

  private async unpack({ clinicalDetails, ...pet }: ArchivedPet): Promise<ClinicalSnapshot> {
    let details: Details | undefined
    if (clinicalDetails && 'token' in clinicalDetails) {
      const { count, token } = clinicalDetails
      const refs = await this.partRefs(pet.id, count)
      const strings = await Promise.all(
        refs.map(async (ref, index) => {
          const snap = await getDoc(ref)
          const part = await open<{ id: string; token: string; index: number; text: string }>(
            this.keys,
            snap.data() as Box,
          )
          if (part.id !== pet.id || part.index !== index || part.token !== token) throw Error('conflict')
          return part.text
        }),
      )
      details = JSON.parse(strings.join(''))
    } else details = clinicalDetails
    if (details) {
      const { photo, passport, ...history } = details
      return { ...history, pet: { ...pet, photo: photo ?? pet.photo, passport: passport ?? pet.passport } }
    }
    return {
      format: 'mimuko-clinical-v1',
      exportedAt: pet.updatedAt,
      pet,
      events: [],
      types: [],
      treatments: [],
      doseLogs: [],
      healthItems: [],
    }
  }

  async writePatient(snapshot: ClinicalSnapshot, revision?: string, linkedId?: string) {
    const { pet, ...history } = snapshot
    const details: Details = { ...history, photo: pet.photo, passport: pet.passport }
    const text = JSON.stringify(details)
    const parts: { ref: DocumentReference; box: Box }[] = []
    let stored: ArchivedPet = { ...pet, clinicalDetails: history }
    // Avoid exceeding Firestore's encrypted document size. Publish all parts and
    // the manifest atomically, guarded by the same revision as the profile.
    if (enc.encode(JSON.stringify(stored)).length > 600000) {
      const token = randomToken()
      const count = Math.ceil(text.length / 150000)
      const refs = await this.partRefs(pet.id, count)
      stored = { ...pet, photo: undefined, passport: undefined, clinicalDetails: { count, token } }
      for (const [index, ref] of refs.entries()) {
        const box = await seal(this.keys, {
          id: pet.id,
          index,
          token,
          text: text.slice(index * 150000, (index + 1) * 150000),
        })
        if (box.ct.length >= 1000000) throw Error('capacity')
        parts.push({ ref, box })
      }
      if (parts.reduce((n, x) => n + x.box.ct.length, 0) > 8500000) throw Error('capacity')
    }
    return this.put({ type: 'patient', pet: stored, linkedId }, revision, parts)
  }

  writeNote(petId: string, note: ClinicalConsultation, revision?: string) {
    return this.put({ type: 'note', petId, note }, revision)
  }
  async pair(patient: Patient, other?: Patient) {
    if (!patient.privateCase || other?.privateCase) throw Error('private')
    await this.writePatient(patient.snapshot, patient.version, other?.ref.id)
  }
  async updatePortrait(patient: Patient, avatarStyle?: string) {
    if (!patient.privateCase) throw Error('private')
    const pet = { ...patient.snapshot.pet, avatarStyle, updatedAt: new Date().toISOString() }
    await this.writePatient({ ...patient.snapshot, pet }, patient.version, patient.linkedId)
  }
  async addPatient(
    fields: Pick<
      Pet,
      'name' | 'species' | 'speciesName' | 'avatarStyle' | 'ownerName' | 'ownerPhone' | 'breed'
    >,
  ) {
    if (!fields.name) throw Error('name')
    const at = new Date().toISOString(),
      id = 'private-' + randomToken()
    await this.put({
      type: 'patient',
      pet: {
        ...fields,
        id,
        sex: 'unknown',
        createdAt: at,
        updatedAt: at,
        vet: {},
        allergies: [],
        conditions: [],
      },
    })
    return id
  }
  addLink(type: 'invite' | 'directory', ref: GrantRef) {
    return this.put({ type, ref })
  }
  async save(patient: Patient, fields: ConsultationInput, previous?: ClinicalConsultation) {
    if (
      !patient.privateCase ||
      !fields.reason.trim() ||
      (previous && !patient.notes.some((n) => n.id === previous.id))
    )
      throw Error('patient')
    const { uid: author, clinic, name } = this.user
    const id = previous?.id ?? randomToken()
    const at = fields.visitAt ?? previous?.at ?? new Date().toISOString()
    const iv = await this.put(
      { type: 'note', petId: patient.ref.id, note: { ...fields, id, author, clinic, name, at } },
      previous?.revision,
    )
    return { id, iv }
  }
  // Archive records are never deleted (Firestore rules). Every write has a server
  // timestamp. Keep the cursor in memory only, and include ties at the boundary.
  private cursor?: Timestamp
  private cache = new Map<string, { entry: Entry; iv: string; snapshot?: ClinicalSnapshot }>()
  async list(incremental = false) {
    const records = collection(this.root, 'records')
    const since = incremental ? this.cursor : undefined
    const rows = await getDocs(since ? query(records, where('u', '>=', since)) : records)
    const cache = since
      ? new Map(this.cache)
      : new Map<string, { entry: Entry; iv: string; snapshot?: ClinicalSnapshot }>()
    let cursor = since
    const patients = new Map<string, Patient>(),
      invites: GrantRef[] = [],
      directories: GrantRef[] = []
    const notes: { petId: string; note: ClinicalConsultation }[] = []
    for (const row of rows.docs) {
      const data = row.data() as Box & { u: Timestamp }
      if (data.u && (!cursor || data.u > cursor)) cursor = data.u
      if (['archive-v1', 'proof-v1'].includes(row.id) || cache.get(row.id)?.iv === data.iv) continue
      const { uid, entry } = await open<{ uid: string; entry: Entry }>(this.keys, data)
      if (uid !== this.user.uid || row.id !== (await this.rid(entry))) throw Error('invalid')
      cache.set(row.id, {
        entry,
        iv: data.iv,
        snapshot: entry.type === 'patient' ? await this.unpack(entry.pet) : undefined,
      })
    }
    if (incremental) {
      this.cursor = cursor
      this.cache = cache
    }
    for (const data of cache.values()) {
      const { entry } = data
      if (entry.type === 'patient') {
        const { pet } = entry
        patients.set(pet.id, {
          privateCase: true,
          linkedId: entry.linkedId,
          ref: { id: pet.id, key: '' },
          version: data.iv,
          expiresAt: Infinity,
          notes: [],
          snapshot: data.snapshot!,
        })
      } else if (entry.type === 'note')
        notes.push({ petId: entry.petId, note: { ...entry.note, revision: data.iv } })
      else if (entry.type === 'directory') directories.push(entry.ref)
      else invites.push(entry.ref)
    }
    for (const { petId, note } of notes) patients.get(petId)?.notes.push(note)
    for (const p of patients.values()) p.notes.sort((a, b) => b.at.localeCompare(a.at))
    return { patients, invites, directories }
  }
}
