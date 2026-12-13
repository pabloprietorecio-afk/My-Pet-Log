import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import sharp from 'sharp'
import { runVision, visionReport, pagesOf, cost, hold, sanitize } from './vision.js'
import { randomUUID } from 'node:crypto'
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080')
const db = getFirestore(initializeApp({ projectId: 'demo-petlog' }))
const file = await sharp({ create: { width: 160, height: 90, channels: 3, background: '#eeeeee' } })
  .jpeg()
  .toBuffer()
const images = ['data:image/jpeg;base64,' + file.toString('base64')]
const data = { images, consent: true }
const owner = () => ({ auth: { uid: randomUUID(), token: {} }, data })
const admin = { auth: { uid: 'admin', token: { email_verified: true, mimukoAdmin: true } } }
const auth = {
  getUser: async () => ({ emailVerified: true, customClaims: { mimukoAdmin: true } }),
  getUsers: async () => ({ users: [] }),
}
const report = (data = {}) => visionReport({ ...admin, data }, auth, db)
const pet = { name: 'Sol', species: 'dog', microchip: '000111222333444' }
const usage = { input_tokens: 11000, output_tokens: 1000 }
const fake = async (url, { body }) => {
  const request = JSON.parse(body)
  assert.equal(url, 'https://api.anthropic.com/v1/messages')
  assert.equal(request.messages[0].content[0].source.media_type, 'image/jpeg')
  assert.equal(request.output_config.format.type, 'json_schema')
  return {
    ok: true,
    json: async () => ({
      usage,
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ multipleAnimals: false, pet, records: [] }) }],
    }),
  }
}
test('consentimiento, imágenes, identidad, permisos y coste', async () => {
  await assert.rejects(pagesOf({ images }), { code: 'invalid-argument' })
  await assert.rejects(pagesOf({ ...data, images: Array(6).fill(images[0]) }), { code: 'invalid-argument' })
  await assert.rejects(pagesOf({ ...data, images: ['https://example.invalid'] }), { code: 'invalid-argument' })
  await assert.rejects(runVision({ data }, db, 'test', fake), { code: 'unauthenticated' })
  await assert.rejects(runVision({ ...owner(), data: { ...data, professional: true } }, db, 'test', fake), {
    code: 'permission-denied',
  })
  await assert.rejects(visionReport(owner(), auth, db), { code: 'permission-denied' })
  await assert.rejects(visionReport(admin, { getUser: async () => ({ disabled: true }) }, db), {
    code: 'permission-denied',
  })
  assert.equal(cost(usage), 1600)
  assert.equal(sanitize({ multipleAnimals: true, pet, records: [] }), null)
  assert.deepEqual(
    sanitize({
      multipleAnimals: false,
      pet: { ...pet, dni: 'no', microchip: 'abc', birthDate: '2025-02-31' },
      records: [],
    }).pet,
    { name: 'Sol', species: 'dog' },
  )
})
test('Firestore reserva el presupuesto en paralelo y limita a tres análisis de dueño', async () => {
  const initial = await report()
  const start = initial.total.spent || 0
  try {
    await report({ cents: Math.ceil((start + hold) / 10000) })
    const results = await Promise.allSettled([owner(), owner()].map((r) => runVision(r, db, 'test', fake)))
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
    assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'resource-exhausted')
    await report({ cents: 2000 })
    const user = owner()
    for (let n = 0; n < 3; n++) assert.deepEqual((await runVision(user, db, 'test', fake)).pet, pet)
    await assert.rejects(runVision(user, db, 'test', fake), { code: 'resource-exhausted' })
    const pro = owner()
    pro.data = { ...data, professional: true }
    pro.auth.token.email_verified = true
    await db.doc('professionalProfiles/' + pro.auth.uid).set({ active: true })
    for (let n = 0; n < 4; n++) await runVision(pro, db, 'test', fake)
    const retry = owner()
    await assert.rejects(
      runVision(retry, db, 'test', async () => ({ ok: false, status: 429 })),
      { code: 'unavailable' },
    )
    await assert.rejects(
      runVision(retry, db, 'test', async () => {
        throw Error()
      }),
      { code: 'unavailable' },
    )
    const { total, accounts } = await report()
    assert.equal(total.spent, start + 8 * 1600 + hold)
    assert.equal(total.reserved, 0)
    assert.equal(total.input, (initial.total.input || 0) + 88000)
    assert.ok(!JSON.stringify(accounts).includes('base64'))
    assert.ok(!JSON.stringify(accounts).includes(pet.microchip))
    await report({ cents: 0 })
    await assert.rejects(runVision(owner(), db, 'test', fake), { code: 'resource-exhausted' })
  } finally {
    await report({ cents: initial.limit / 10000 })
  }
})
