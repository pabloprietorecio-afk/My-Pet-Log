import { getApp } from 'firebase/app'
import {
  collection,
  doc,
  getDoc,
  getDocs,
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

type Entry =
  | { type: 'patient'; pet: Pet; linkedId?: string }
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
export class Archive {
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
    sessionStorage.removeItem(keyId(uid))
  }
  static async resume(user: VetIdentity) {
    const key = sessionStorage.getItem(keyId(user.uid))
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
    sessionStorage.setItem(keyId(uid), raw)
    return new Archive(user, root, await importKeys(raw), raw)
  }
  private async rid(entry: Entry) {
    const id = entry.type === 'patient' ? entry.pet.id : entry.type === 'note' ? entry.note.id : entry.ref.id
    return recordId(this.keys, entry.type, id)
  }
  private async put(entry: Entry, revision?: string) {
    const id = await this.rid(entry)
    const target = doc(this.root, 'records', id)
    const box = await seal(this.keys, { uid: this.user.uid, entry })
    if (entry.type === 'note' || entry.type === 'patient') {
      await runTransaction(this.root.firestore, async (tx) => {
        const prev = await tx.get(target)
        if (prev.data()?.iv !== revision) throw Error('conflict')
        tx.set(target, write(this.user.uid, box))
      })
    } else await setDoc(target, write(this.user.uid, box))
    return box.iv
  }
  async pair(patient: Patient, other?: Patient) {
    if (!patient.privateCase || other?.privateCase) throw Error('private')
    await this.put({ type: 'patient', pet: patient.snapshot.pet, linkedId: other?.ref.id }, patient.version)
  }
  async updatePortrait(patient: Patient, avatarStyle?: string) {
    if (!patient.privateCase) throw Error('private')
    const pet = { ...patient.snapshot.pet, avatarStyle, updatedAt: new Date().toISOString() }
    await this.put({ type: 'patient', pet, linkedId: patient.linkedId }, patient.version)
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
  async list() {
    const rows = await getDocs(collection(this.root, 'records'))
    const patients = new Map<string, Patient>(),
      invites: GrantRef[] = [],
      directories: GrantRef[] = []
    const notes: { petId: string; note: ClinicalConsultation }[] = []
    for (const row of rows.docs) {
      if (['archive-v1', 'proof-v1'].includes(row.id)) continue
      const data = row.data() as Box
      const { uid, entry } = await open<{ uid: string; entry: Entry }>(this.keys, data)
      if (uid !== this.user.uid || row.id !== (await this.rid(entry))) throw Error('invalid')
      if (entry.type === 'patient') {
        const { pet } = entry
        patients.set(pet.id, {
          privateCase: true,
          linkedId: entry.linkedId,
          ref: { id: pet.id, key: '' },
          version: data.iv,
          expiresAt: Infinity,
          notes: [],
          snapshot: {
            format: 'mimuko-clinical-v1',
            exportedAt: pet.updatedAt,
            pet,
            events: [],
            types: [],
            treatments: [],
            doseLogs: [],
            healthItems: [],
          },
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
