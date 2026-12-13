import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountCounts } from './metrics.js'
const request = {
  auth: { uid: 'admin', token: { email_verified: true, mimukoAdmin: true } },
}
test('deniega cuentas sin rol y comprueba la revocación en servidor', async () => {
  for (const caller of [
    {},
    {
      auth: { uid: 'vet', token: { email_verified: true, veterinarian: true } },
    },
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
    getUser: async () => ({
      emailVerified: true,
      customClaims: { mimukoAdmin: true },
    }),
    listUsers: async (_, token) =>
      token
        ? { users: [{ disabled: true }, { providerData: [] }] }
        : {
            pageToken: 'next',
            users: [{ uid: 'abc', email: 'a', emailVerified: true }, { email: 'b' }],
          },
  }
  const db = {
    collection: (id) => ({
      doc: () => ({ exists: true, data: () => ({}), ref: { parent: { id } } }),
    }),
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
test('detalle paginado con identidad opcional y sin datos clínicos', async () => {
  const auth = {
    getUser: async () => ({
      emailVerified: true,
      customClaims: { mimukoAdmin: true },
    }),
    listUsers: async (_, token) =>
      token
        ? {
            users: [
              {
                uid: 'third',
                email: 'three@test.invalid',
                emailVerified: true,
                customClaims: { veterinarian: true },
              },
              {
                uid: 'fourth',
                email: 'four@test.invalid',
                emailVerified: true,
              },
              { uid: 'anon', providerData: [] },
            ],
          }
        : {
            pageToken: 'next',
            users: [
              {
                uid: 'first',
                email: 'private@test.invalid',
                metadata: { creationTime: 'date' },
              },
              { uid: 'second', disabled: true },
            ],
          },
  }
  const db = {
    collection: (id) => ({
      doc: () => ({
        exists: true,
        ref: { parent: { id } },
        data: () => ({
          active: false,
          name: 'Ana García',
          clinic: 'Clínica Norte',
          alias: 'ana',
          privateField: 'hidden',
        }),
      }),
    }),
    getAll: async (...refs) => refs,
  }
  const read = (category, cursor) => accountCounts({ ...request, data: { category, cursor } }, auth, db)
  const first = await read('registered')
  assert.equal(first.next, 'next')
  assert.equal(first.rows.length, 1)
  assert.deepEqual(first.rows[0], {
    ref: first.rows[0].ref,
    verified: false,
    professional: false,
    created: 'date',
    lastLogin: null,
  })
  assert.match(first.rows[0].ref, /^[0-9A-F]{12}$/)
  assert.equal((await read('registered', first.next)).rows.length, 2)
  assert.equal((await read('verified')).rows.length, 2)
  for (const category of ['professionals', 'anonymous', 'disabled'])
    assert.equal((await read(category)).rows.length, 1)
  assert.equal((await read('professionals')).rows[0].ref, (await read('verified')).rows[1].ref)
  assert.equal(await read('all'), null)
  assert.equal(await read('registered', 42), null)
  const identified = (category) =>
    accountCounts({ ...request, data: { category, identity: true, cursor: null } }, auth, db)
  assert.deepEqual(await read('registered', null), first)
  const [professional] = (await identified('professionals')).rows
  assert.deepEqual(professional, {
    ...(await read('professionals')).rows[0],
    name: 'Ana García',
    clinic: 'Clínica Norte',
    alias: 'ana',
    email: 'four@test.invalid',
  })
  assert.equal((await identified('registered')).rows[0].clinic, null)
  assert.equal((await identified('registered')).rows[0].email, 'private@test.invalid')
  assert.equal((await identified('anonymous')).rows[0].email, undefined)
  assert.equal((await identified('disabled')).rows[0].professional, false)
  auth.getUser = async () => ({ emailVerified: true, customClaims: {} })
  assert.equal(await read('registered'), null)
  assert.equal(await identified('verified'), null)
})
