/**
 * Prueba contra el proyecto Firebase REAL de Mimuko (no emuladores). Solo se ejecuta con PETLOG_REAL=1
 * (flujo «Firebase (proyecto real)» en GitHub Actions). Deja en el servidor solo datos cifrados de prueba
 * y saca a los dispositivos de prueba del grupo al terminar.
 */
import { describe, expect, it, vi } from 'vitest'
import { FIREBASE_CONFIG } from '../src/sync/config'
import { FirebaseBackend } from '../src/sync/firebaseBackend'
import { SyncEngine, makeCode } from '../src/sync/engine'
import { freshRepo } from './helpers'

vi.mock('../src/data/instance', async () => ({repo:(await import('./helpers')).freshRepo()}))

const run = process.env.PETLOG_REAL === '1' && FIREBASE_CONFIG ? describe : describe.skip
let n = 0

function device() {
  const repo = freshRepo()
  const backend = new FirebaseBackend(FIREBASE_CONFIG!, { name: `real${++n}`, memory: true })
  return { repo, backend, sync: new SyncEngine(repo, backend) }
}

run('Firebase (proyecto real petloj-72431)', () => {
  it('compartir, unirse, sincronizar en ambos sentidos y reglas', async () => {
    const t0 = Date.now()
    const a = device()
    const b = device()
    const pet = await a.repo.createPet({ name: 'Prueba CI', species: 'dog', sex: 'unknown', vet: {}, conditions: [], allergies: [] }, 10)
    const link = await a.sync.share(pet.id)
    console.log('compartida en', Date.now() - t0, 'ms')
    expect(await b.sync.join(makeCode(link))).toBe(pet.id)
    console.log('unida en', Date.now() - t0, 'ms')

    const vomit = (await b.repo.listEventTypes(pet.id)).find((t) => t.key === 'vomit')!
    await b.repo.addEvent({ petId: pet.id, typeId: vomit.id, level: 1, note: 'desde B', photo: 'data:image/jpeg;base64,' + 'A'.repeat(300_000) })
    await b.sync.sync()
    await a.sync.sync()
    expect(b.sync.status.state).toBe('idle')
    expect(a.sync.status.state).toBe('idle')
    expect((await a.repo.listEvents(pet.id)).some((e) => e.note === 'desde B')).toBe(true)
    await a.repo.updatePet(pet.id, { name: 'Prueba CI (A)' })
    await a.sync.sync()
    await b.sync.sync()
    expect((await b.repo.getPet(pet.id))?.name).toBe('Prueba CI (A)')
    expect(await a.sync.memberCount(pet.id)).toBe(2)

    const c = device()
    await expect(c.sync.join(makeCode({ ...link, invite: 'x'.repeat(22) }))).rejects.toThrow(/no es válida/)
    await expect(c.backend.pullSince(link.hid, 0)).rejects.toThrow(/acceso/)

    await b.sync.unshare(pet.id)
    await a.sync.unshare(pet.id)
    console.log('total', Date.now() - t0, 'ms')
  }, 120_000)
})

// Ejecutar con MIMUKO_CLINIC_REAL=1 y dos cuentas dedicadas a pruebas.
describe.runIf(process.env.MIMUKO_CLINIC_REAL === '1')('Consulta veterinaria en Firebase real', () => {
  it('comparte una ficha ficticia, registra la consulta y revoca el acceso', async () => {
    const { ClinicalAccess } = await import('../src/clinic/access')
    const { clinicalSnapshot } = await import('../src/domain/clinicalSnapshot')
    const qa = JSON.parse(process.env.MIMUKO_ANDROID_QA || '{}')
    const credential = (key: string) => {
      const value = process.env['MIMUKO_TEST_' + key] || (key==='VET_EMAIL'?qa.vet?.email:key==='VET_PASSWORD'?qa.vet?.password:undefined)
      if (!value) throw new Error('Falta MIMUKO_TEST_' + key)
      return value
    }
    const ownerEmail = process.env.MIMUKO_TEST_OWNER_EMAIL
    const vetEmail = credential('VET_EMAIL')
    if (ownerEmail && ownerEmail.trim().toLowerCase()===vetEmail.trim().toLowerCase()) throw Error('Se necesitan cuentas diferentes')
    const owner = new ClinicalAccess('owner')
    const vet = new ClinicalAccess('vet')
    const desktop = new ClinicalAccess('vet', undefined, {name:'mimuko-clinic-desktop-ci'})
    try {
      if(ownerEmail) await owner.ownerLogin(ownerEmail, credential('OWNER_PASSWORD'))
      else await owner.deviceOwner()
      const identity = await vet.login(vetEmail, credential('VET_PASSWORD'))
      await desktop.login(vetEmail, credential('VET_PASSWORD'))
      const {repo} = await import('../src/data/instance')
      const {receiveAppointments} = await import('../src/data/clinicalAppointments')
      const pet = await repo.createPet({ name: 'Paciente ficticio de validación', species: 'dog', sex: 'unknown', vet: {}, conditions: [], allergies: [] })
      const grant = await owner.create(pet.id, identity.uid, false, 1, identity.alias)
      try {
        await owner.publish(grant, clinicalSnapshot(await repo.exportAll(), pet.id))
        expect((await vet.read(grant)).snapshot.pet.name).toBe(pet.name)
        await vet.addConsultation(grant, { reason: 'Prueba de acceso', findings: 'Dato ficticio', assessment: 'Prueba', plan: 'Cerrar prueba' })
        expect(await owner.consultations(grant)).toEqual([expect.objectContaining({ author: identity.uid, findings: 'Dato ficticio' })])
        const directory = await vet.createDirectory()
        await vet.addDirectoryEntry(directory, {id:grant.id,key:grant.key})
        const [ref] = await desktop.directoryEntries(directory)
        const booking = {booking:true,reason:'Cita ficticia',findings:'',assessment:'',plan:'',followup:'2031-02-01',followupTime:'13:00'}
        const {id,iv} = await desktop.saveConsultation(ref, booking)
        const sync = async () => receiveAppointments(grant,await owner.consultations(grant))
        const appointments = async () => (await repo.db.healthItems.toArray()).filter(i=>!i.deletedAt&&i.title===booking.reason)
        await sync()
        await sync()
        expect(await appointments()).toMatchObject([{time:'13:00'}])
        const changed = await vet.saveConsultation(ref,{...booking,followupTime:'14:30'},id,iv)
        await sync()
        expect(await appointments()).toMatchObject([{time:'14:30'}])
        await desktop.saveConsultation(ref,{...booking,followup:'',followupTime:''},id,changed.iv)
        await sync()
        expect(await appointments()).toHaveLength(0)
      } finally {
        await owner.revoke(grant)
      }
      await expect(vet.read(grant)).rejects.toThrow()
      await expect(vet.addConsultation(grant, { reason: 'Después de revocar', findings: '', assessment: '', plan: '' })).rejects.toThrow()
    } finally {
      await Promise.all([owner.logout(), vet.logout(), desktop.logout()])
    }
  }, 120_000)
})
