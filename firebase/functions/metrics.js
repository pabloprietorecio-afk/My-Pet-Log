import { createHash } from 'node:crypto'

const categories = ['registered', 'verified', 'professionals', 'anonymous', 'disabled']

// Solo se incluyen datos de cuenta a petición expresa y tras comprobar el rol vigente.
export async function accountCounts(request, auth, db) {
  const caller = request.auth
  if (!caller?.uid || caller.token.email_verified !== true || caller.token.mimukoAdmin !== true) return null
  const user = await auth.getUser(caller.uid)
  if (user.disabled || !user.emailVerified || user.customClaims?.mimukoAdmin !== true) return null
  const { category, cursor } = request.data ?? {}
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
    const verified = page.users.map((u, i) => ({ u, i })).filter(({ i }) => groups[i].includes('verified'))
    if (!category || ['registered', 'verified', 'professionals'].includes(category)) {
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
          if (p.exists && (p.ref.parent.id === 'professionalProfiles' || p.data().active === true))
            groups[batch[j].i].push('professionals')
        })
      }
    }
    groups.forEach((group, i) => {
      group.forEach((key) => counts[key]++)
      if (!category || !group.includes(category)) return
      const u = page.users[i]
      rows.push({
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
