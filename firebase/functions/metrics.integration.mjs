import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getAuth } from 'firebase-admin/auth'
import { mimukoAccountCounts } from './index.js'
test('el servidor comprueba el rol actual antes de contar', async () => {
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099')
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080')
  const auth = getAuth(),
    vet = await auth.getUserByEmail('vet@example.invalid')
  const req = { auth: { uid: vet.uid, token: { email_verified: true, veterinarian: true } } }
  await assert.rejects(mimukoAccountCounts.run(req), { code: 'permission-denied' })
  const admin = await auth.createUser({ email: 'admin@example.invalid', emailVerified: true })
  const request = { auth: { uid: admin.uid, token: { email_verified: true, mimukoAdmin: true } } }
  try {
    await auth.setCustomUserClaims(admin.uid, { mimukoAdmin: true })
    const counts = await mimukoAccountCounts.run(request)
    assert.ok(counts.registered >= 5)
    assert.ok(counts.professionals >= 2)
    const details={...request,data:{category:'registered',identity:true}}
    request.auth.token.auth_time=Math.floor(Date.now()/1000)-901
    await assert.rejects(mimukoAccountCounts.run(details),{code:'unauthenticated'})
    request.auth.token.auth_time=Math.floor(Date.now()/1000)
    assert.ok((await mimukoAccountCounts.run(details)).rows.length>0)
    await auth.setCustomUserClaims(admin.uid, {})
    await assert.rejects(mimukoAccountCounts.run(request), { code: 'permission-denied' })
  } finally {
    await auth.deleteUser(admin.uid)
  }
})
