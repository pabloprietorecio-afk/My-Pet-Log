// Devuelve exclusivamente recuentos. El rol se comprueba también en la cuenta
// para que una retirada de permisos surta efecto incluso con un token anterior.
export async function accountCounts(request, auth, db) {
  const caller = request.auth
  if (!caller?.uid || caller.token.email_verified !== true || caller.token.mimukoAdmin !== true) return null
  const user = await auth.getUser(caller.uid)
  if (user.disabled || !user.emailVerified || user.customClaims?.mimukoAdmin !== true) return null
  const counts = { registered: 0, verified: 0, professionals: 0, anonymous: 0, disabled: 0 }
  let token
  do {
    const page = await auth.listUsers(1000, token)
    const registered = []
    for (const u of page.users) {
      if (u.disabled) {
        counts.disabled++
        continue
      }
      if (!u.email && !u.phoneNumber && !u.providerData.length) {
        counts.anonymous++
        continue
      }
      counts.registered++
      if (u.emailVerified) {
        registered.push(u)
        counts.verified++
      }
    }
    for (let i = 0; i < registered.length; i += 100) {
      const profiles = await db.getAll(
        ...registered
          .slice(i, i + 100)
          .map((u) =>
            db
              .collection(
                u.customClaims?.veterinarian === true ? 'verifiedVeterinarians' : 'professionalProfiles',
              )
              .doc(u.uid),
          ),
      )
      counts.professionals += profiles.filter(
        (p) => p.exists && (p.ref.parent.id === 'professionalProfiles' || p.data().active === true),
      ).length
    }
    token = page.pageToken
  } while (token)
  return counts
}
