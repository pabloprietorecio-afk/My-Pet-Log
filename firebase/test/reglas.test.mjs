// Reglas de Firestore de Mimuko contra el emulador (las lanza `npm test` en este directorio).
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { writeBatch, query, where, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore'

const HID = 'hogar-de-prueba-000001'
const INV = 'invitacion-secreta-0001'
let env

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-petlog',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  })
})
after(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore()
const hh = (d, hid = HID) => doc(d, 'households', hid)
const rec = (by, extra = {}) => ({ u: serverTimestamp(), iv: 'aaaaaaaaaaaaaaaa', ct: 'cifrado', by, ...extra })

async function crearGrupo(owner = 'ana') {
  const d = db(owner)
  await assertSucceeds(setDoc(hh(d), { owner, createdAt: serverTimestamp() }))
  await assertSucceeds(setDoc(doc(hh(d), 'members', owner), { invite: INV, joinedAt: serverTimestamp() }))
  await assertSucceeds(setDoc(doc(hh(d), 'invites', INV), { by: owner, createdAt: serverTimestamp() }))
}

test('sin iniciar sesión no se puede hacer nada', async () => {
  await assertFails(setDoc(hh(db(null)), { owner: 'x', createdAt: serverTimestamp() }))
})

test('el creador monta el grupo y sube registros con hora del servidor', async () => {
  await crearGrupo()
  const d = db('ana')
  await assertSucceeds(setDoc(doc(hh(d), 'records', 'r1'), rec('ana')))
  await assertSucceeds(getDocs(collection(hh(d), 'records')))
})

test('no se puede crear un grupo a nombre de otro ni con campos extra', async () => {
  await assertFails(setDoc(hh(db('ana')), { owner: 'otro', createdAt: serverTimestamp() }))
  await assertFails(setDoc(hh(db('ana')), { owner: 'ana', createdAt: serverTimestamp(), extra: 1 }))
})

test('un extraño no puede leer ni escribir registros ni ver miembros', async () => {
  await crearGrupo()
  const d = db('intruso')
  await assertFails(getDocs(collection(hh(d), 'records')))
  await assertFails(setDoc(doc(hh(d), 'records', 'r1'), rec('intruso')))
  await assertFails(getDocs(collection(hh(d), 'members')))
  await assertFails(getDoc(hh(d)))
})

test('entrar exige una invitación vigente; las invitaciones no se pueden leer', async () => {
  await crearGrupo()
  const d = db('bea')
  await assertFails(getDoc(doc(hh(d), 'invites', INV)))
  await assertFails(getDocs(collection(hh(d), 'invites')))
  await assertFails(setDoc(doc(hh(d), 'members', 'bea'), { invite: 'inventada-xxxxxxxxxxxx', joinedAt: serverTimestamp() }))
  await assertSucceeds(setDoc(doc(hh(d), 'members', 'bea'), { invite: INV, joinedAt: serverTimestamp() }))
  await assertSucceeds(setDoc(doc(hh(d), 'records', 'r2'), rec('bea')))
})

test('nadie puede meter a otra persona en el grupo', async () => {
  await crearGrupo()
  await assertFails(setDoc(doc(hh(db('ana')), 'members', 'colado'), { invite: INV, joinedAt: serverTimestamp() }))
})

test('al renovar la invitación la antigua deja de servir', async () => {
  await crearGrupo()
  const a = db('ana')
  await assertSucceeds(deleteDoc(doc(hh(a), 'invites', INV)))
  await assertSucceeds(setDoc(doc(hh(a), 'invites', 'nueva-invitacion-000001'), { by: 'ana', createdAt: serverTimestamp() }))
  await assertFails(setDoc(doc(hh(db('bea')), 'members', 'bea'), { invite: INV, joinedAt: serverTimestamp() }))
})

test('los registros deben llevar hora del servidor, autor real y solo los campos previstos', async () => {
  await crearGrupo()
  const d = db('ana')
  await assertFails(setDoc(doc(hh(d), 'records', 'r1'), rec('ana', { u: new Date(0) })))
  await assertFails(setDoc(doc(hh(d), 'records', 'r1'), rec('otra')))
  await assertFails(setDoc(doc(hh(d), 'records', 'r1'), rec('ana', { nombre: 'Luna' })))
  await assertFails(deleteDoc(doc(hh(d), 'records', 'r1')))
})

test('quien sale del grupo pierde el acceso', async () => {
  await crearGrupo()
  const b = db('bea')
  await assertSucceeds(setDoc(doc(hh(b), 'members', 'bea'), { invite: INV, joinedAt: serverTimestamp() }))
  await assertSucceeds(deleteDoc(doc(hh(b), 'members', 'bea')))
  await assertFails(getDocs(collection(hh(b), 'records')))
  // y no puede echar a otro
  await assertFails(deleteDoc(doc(hh(b), 'members', 'ana')))
  assert.ok(true)
})

test('canal clínico: solo veterinario acreditado y autorizado; no puede editar el historial del dueño',async()=>{
  const a=env.authenticatedContext('ana',{email_verified:true}).firestore(),uid='vet-acreditado',gid='grant-privado-1234',version='v'.repeat(22)
  const v=env.authenticatedContext(uid,{veterinarian:true,email_verified:true}).firestore()
  const impostor=env.authenticatedContext('impostor',{veterinarian:true,email_verified:true}).firestore()
  const noClaim=env.authenticatedContext(uid,{email_verified:true}).firestore()
  const g=(d)=>doc(d,'clinicalGrants',gid)
  const chunk=(d,ver=version)=>doc(g(d),'snapshots',ver,'chunks','0')
  const note=(d)=>doc(g(d),'consultations','n1')
  await env.withSecurityRulesDisabled(async c=>{
    await setDoc(doc(c.firestore(),'verifiedVeterinarians',uid),{active:true,name:'Dra. Test',clinic:'Clínica Test'})
  })
  await assertFails(setDoc(doc(impostor,'verifiedVeterinarians','impostor'),{active:true,name:'Falso',clinic:'Falsa'}))
  const grant={owner:'ana',reader:uid,active:true,expiresAt:new Date(Date.now()+86400000),version:'',count:0,updatedAt:serverTimestamp()}
  await assertFails(setDoc(g(db('ana')),grant))
  await assertFails(setDoc(g(a),{...grant,reader:'impostor'}))
  await assertSucceeds(setDoc(g(a),grant))
  await assertSucceeds(getDocs(query(collection(a,'clinicalGrants'),where('owner','==','ana'))))
  await assertFails(getDocs(collection(a,'clinicalGrants')))
  await assertFails(getDocs(query(collection(v,'clinicalGrants'),where('owner','==','ana'))))
  await assertSucceeds(setDoc(chunk(a),{index:0,iv:'a'.repeat(16),ct:'cifrado'}))
  await assertFails(getDoc(chunk(v)))
  await assertSucceeds(setDoc(g(a),{version,count:1,updatedAt:serverTimestamp()},{merge:true}))
  await assertSucceeds(getDoc(g(v)));await assertSucceeds(getDocs(collection(g(v),'snapshots',version,'chunks')))
  await assertFails(getDoc(g(impostor)));await assertFails(getDoc(g(noClaim)))
  await assertFails(getDoc(chunk(v,'x'.repeat(22))))
  await assertFails(setDoc(chunk(v),{index:0,iv:'a'.repeat(16),ct:'editado'}))
  await assertFails(setDoc(g(v),{active:false,updatedAt:serverTimestamp()},{merge:true}))
  const payload={author:uid,name:'Dra. Test',clinic:'Clínica Test',at:serverTimestamp(),iv:'a'.repeat(16),ct:'cifrado'}
  await assertFails(setDoc(note(v),{...payload,name:'Otra persona'}))
  await assertSucceeds(setDoc(note(v),payload))
  await assertSucceeds(setDoc(note(v),{ct:'rectificado'},{merge:true}))
  await assertFails(setDoc(note(a),{ct:'cambio'},{merge:true}))
  await assertFails(setDoc(note(v),{author:'otra-cuenta'},{merge:true}))
  await assertSucceeds(getDoc(note(a)));await assertFails(setDoc(note(v),payload));await assertFails(deleteDoc(note(v)))
  await assertSucceeds(setDoc(g(a),{active:false,updatedAt:serverTimestamp()},{merge:true}))
  await assertFails(getDoc(g(v)));await assertFails(getDoc(chunk(v)));await assertFails(getDoc(note(v)));await assertFails(setDoc(note(v),{ct:'tarde'},{merge:true}))
  await assertFails(setDoc(g(a),{active:true,updatedAt:serverTimestamp()},{merge:true}))
})

test('el alias identifica una cuenta y el dueño concede y revoca el permiso',async()=>{
 const account=uid=>env.authenticatedContext(uid,{email_verified:true}).firestore()
 const vet=account('vet'),owner=account('owner'),other=account('other')
 const profile={uid:'vet',alias:'clinica-test',name:'Eva',clinic:'Mimuko Test'}
 const b=writeBatch(vet)
 b.set(doc(vet,'professionalAliases',profile.alias),profile)
 b.set(doc(vet,'professionalProfiles',profile.uid),profile)
 await assertSucceeds(b.commit())
 await assertFails(setDoc(doc(other,'professionalAliases',profile.alias),{...profile,uid:'other'}))
 const grant=d=>doc(d,'clinicalGrants','alias-grant')
 await assertSucceeds(setDoc(grant(owner),{owner:'owner',reader:'vet',alias:profile.alias,active:true,expiresAt:new Date(Date.now()+86400000),version:'',count:0,updatedAt:serverTimestamp()}))
 await assertSucceeds(getDoc(grant(vet)))
 await assertFails(getDoc(grant(other)))
 await assertSucceeds(setDoc(grant(owner),{active:false,updatedAt:serverTimestamp()},{merge:true}))
 await assertFails(getDoc(grant(vet)))
})

test('el dueño del dispositivo conserva control exclusivo sobre la invitación',async()=>{
 const device=(id)=>env.authenticatedContext(id,{firebase:{sign_in_provider:'anonymous'}}).firestore()
 const owner=device('movil1'),otro=device('movil2')
 const vet=env.authenticatedContext('eva',{email_verified:true}).firestore()
 const p={uid:'eva',alias:'eva-prueba',name:'Eva',clinic:'Clínica'}
 const batch=writeBatch(vet)
 batch.set(doc(vet,'professionalProfiles','eva'),p)
 batch.set(doc(vet,'professionalAliases',p.alias),p)
 await batch.commit()
 const g=db=>doc(db,'clinicalGrants','prueba-dispositivo')
 await assertSucceeds(getDoc(doc(owner,'professionalAliases',p.alias)))
 await assertSucceeds(setDoc(g(owner),{owner:'movil1',reader:'eva',alias:p.alias,active:true,expiresAt:new Date(Date.now()+86400000),version:'',count:0,updatedAt:serverTimestamp()}))
 await assertFails(getDoc(g(otro)))
 await assertSucceeds(getDoc(g(vet)))
 await assertSucceeds(setDoc(g(owner),{active:false,updatedAt:serverTimestamp()},{merge:true}))
 await assertFails(getDoc(g(vet)))
})
