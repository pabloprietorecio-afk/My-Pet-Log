import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountCounts } from './metrics.js'
const request = { auth: { uid: 'admin', token: { email_verified: true, mimukoAdmin: true } } }
test('deniega cuentas sin rol y comprueba la revocación en servidor', async () => {
  for (const caller of [
    {},
    { auth: { uid: 'vet', token: { email_verified: true, veterinarian: true } } },
    request,
  ]) {
    assert.equal(
      await accountCounts(caller, { getUser: async () => ({ emailVerified: true, customClaims: {} }) }, {}),
      null,
    )
  }
})
test('cuenta páginas sin devolver identificadores ni duplicar profesionales', async () => {
  const auth = {
    getUser: async () => ({ emailVerified: true, customClaims: { mimukoAdmin: true } }),
    listUsers: async (_, token) =>
      token
        ? { users: [{ disabled: true }, { providerData: [] }] }
        : { pageToken: 'next', users: [{ uid: 'abc', email: 'a', emailVerified: true }, { email: 'b' }] },
  }
  const db = {
    collection: (id) => ({ doc: () => ({ exists: true, ref: { parent: { id } } }) }),
    getAll: async (...refs) => refs,
  }
  assert.deepEqual(await accountCounts(request, auth, db), {
    registered: 2,
    verified: 1,
    professionals: 1,
    anonymous: 1,
    disabled: 1,
  })
})
