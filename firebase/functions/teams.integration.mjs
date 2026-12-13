import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { clinicTeam } from './teams.js'
import { randomUUID } from 'node:crypto'
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw Error('Local emulator required')
test('Equipo, permisos e invitaciones vinculadas a la cuenta', async (t) => {
  const app = initializeApp({ projectId: 'demo-petlog' })
  t.after(() => deleteApp(app))
  const db = getFirestore(),
    owner = randomUUID(),
    vet = randomUUID(),
    other = randomUUID()
  t.mock.method(getAuth(app),'getUserByEmail',async email=>({uid:email.toLowerCase().split('@')[0]}))
  const run = (uid, action, args = {}, verified = true) =>
    clinicTeam.run({
      auth: { uid, token: { email_verified: verified, email: uid + '@example.invalid' } },
      data: { action, ...args },
    })
  for (const uid of [owner, vet, other])
    await db
      .doc('professionalProfiles/' + uid)
      .set({ clinic: 'Madrid', name: uid === owner ? 'Ana' : 'Pedro' })
  await assert.rejects(run(vet, 'list', {}, false))
  await assert.rejects(run(vet, 'rename', { team: owner, name: 'Otra' }))
  await run(owner, 'rename', { name: 'Tres Cantos' })
  const invite = () => run(owner, 'invite', { email: vet.toUpperCase() + '@example.invalid', role: 'read' })
  const { code } = await invite()
  assert.match(code, /^\d{6}$/)
  await assert.rejects(run(other, 'lookup', { code }))
  const { id } = await run(vet, 'lookup', { code })
  await assert.rejects(run(other, 'accept', { id }))
  await assert.rejects(run(vet, 'people', { team: owner }))
  const attempts = await Promise.allSettled([
    run(vet, 'accept', { id, role: 'schedule' }),
    run(vet, 'accept', { id }),
  ])
  assert.equal(attempts.filter((x) => x.status === 'fulfilled').length, 1)
  const member = db.doc('clinicTeams/' + owner + '/members/' + vet)
  assert.equal((await member.get()).get('role'), 'read')
  assert.equal((await run(vet, 'list')).teams[1].name, 'Tres Cantos')
  assert.equal((await run(vet, 'people', { team: owner })).names[0].name, 'Ana')
  await assert.rejects(invite(),{code:'already-exists'})
  const slot = {staff:vet,date:'2099-01-02',time:'10:00',room:'1'}
  await assert.rejects(run(vet,'reserve',{...slot,team:owner}))
  const results=await Promise.allSettled(['1','2'].map(room=>run(owner,'reserve',{...slot,room})))
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  await run(owner,'release',{...slot,room:results[0].status==='fulfilled'?'1':'2'})
  await run(owner,'reserve',slot)
  await member.update({role:'schedule'})
  await run(vet,'release',{...slot,team:owner})
  await run(vet,'reserve',{...slot,team:owner})
  await assert.rejects(run(other, 'remove', { team: owner, id: vet }))
  await run(owner, 'remove', { id: vet })
  assert.equal((await run(vet,'list')).pending.length,0)
  assert.equal((await run(vet, 'list')).teams.length, 1)
  await assert.rejects(run(vet, 'people', { team: owner }))
  await invite()
  const stale = (await run(vet, 'list')).pending[0].id
  await db.doc('clinicTeamInvites/' + stale).update({ expires: Timestamp.fromMillis(0) })
  await assert.rejects(run(vet, 'accept', { id: stale }))
  assert.equal((await run(vet, 'list')).pending.length, 0)
  await invite()
  await run(vet, 'decline', { id: (await run(vet, 'list')).pending[0].id })
  assert.equal((await run(vet, 'list')).pending.length, 0)
})
