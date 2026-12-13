import { createHash } from 'node:crypto'

const categories = ['registered', 'verified', 'professionals', 'anonymous', 'disabled']

// Solo se incluyen datos de cuenta a petición expresa y tras comprobar el rol vigente.
export async function accountCounts(request, auth, db) {
  const caller = request.auth
  if (!caller?.uid || caller.token.email_verified !== true || caller.token.mimukoAdmin !== true) return null
  const user = await auth.getUser(caller.uid)
  if (user.disabled || !user.emailVerified || user.customClaims?.mimukoAdmin !== true) return null
  const { category, cursor: rawCursor, identity } = request.data ?? {}
  const cursor = rawCursor ?? undefined
  const identify = identity === true && category && category !== 'anonymous'
  const field = (value) => (typeof value === 'string' ? value.trim().slice(0, 320) || null : null)
  if (category !== undefined && !categories.includes(category)) return null
  if (cursor !== undefined && (!category || typeof cursor !== 'string' || !cursor || cursor.length > 4096))
    return null
  const counts = {
    registered: 0,
    verified: 0,
    professionals: 0,
    anonymous: 0,
    disabled: 0,
  }
  const rows = []
  let token = cursor
  do {
    const page = await auth.listUsers(category ? 100 : 1000, token)
    const groups = page.users.map((u) => {
      if (u.disabled) return ['disabled']
      if (!u.email && !u.phoneNumber && !u.providerData.length) return ['anonymous']
      return u.emailVerified ? ['registered', 'verified'] : ['registered']
    })
    const identities = new Map()
    const verified = page.users
      .map((u, i) => ({ u, i }))
      .filter(({ i }) =>
        category === 'disabled' && identify ? groups[i].includes('disabled') : groups[i].includes('verified'),
      )
    if (category !== 'anonymous' && (category !== 'disabled' || identify)) {
      for (let i = 0; i < verified.length; i += 100) {
        const batch = verified.slice(i, i + 100)
        const profiles = await db.getAll(
          ...batch.map(({ u }) =>
            db
              .collection(
                u.customClaims?.veterinarian === true ? 'verifiedVeterinarians' : 'professionalProfiles',
              )
              .doc(u.uid),
          ),
        )
        profiles.forEach((p, j) => {
          if (!p.exists) return
          const { i } = batch[j]
          const profile = p.data()
          if (
            !page.users[i].disabled &&
            (p.ref.parent.id === 'professionalProfiles' || profile.active === true)
          )
            groups[i].push('professionals')
          if (identify) identities.set(i, profile)
        })
      }
    }
    groups.forEach((group, i) => {
      group.forEach((key) => counts[key]++)
      if (!category || !group.includes(category)) return
      const u = page.users[i]
      const profile = identities.get(i)
      rows.push({
        ...(identify
          ? {
              name: field(profile?.name) ?? field(u.displayName),
              email: field(u.email),
              clinic: field(profile?.clinic),
              alias: field(profile?.alias),
            }
          : {}),
        ref: createHash('sha256')
          .update('mimuko:accounts:' + u.uid)
          .digest('hex')
          .slice(0, 12)
          .toUpperCase(),
        verified: !!u.emailVerified,
        professional: group.includes('professionals'),
        created: u.metadata?.creationTime || null,
        lastLogin: u.metadata?.lastSignInTime || null,
      })
    })
    token = page.pageToken
  } while (token && (!category || rows.length === 0))
  return category ? { rows, next: token || null } : counts
}
