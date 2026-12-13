import { getAuth } from 'firebase-admin/auth'
import { randomInt, createHash } from 'node:crypto'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { onCall, HttpsError } from 'firebase-functions/v2/https'

const hash = (s) => createHash('sha256').update(s).digest('hex')
const deny = () => {
  throw new HttpsError('permission-denied', 'Acceso no disponible.')
}
const invalid = () => {
  throw new HttpsError('invalid-argument', 'Revisa los datos de la invitación.')
}
const valid = (s) => typeof s === 'string' && /^[\w-]{1,128}$/.test(s)
const emailKey = (email) => hash(email.trim().toLowerCase())
async function profile(db, id) {
  const p = (await db.doc('professionalProfiles/' + id).get()).data()
  if (p) return p
  const v = (await db.doc('verifiedVeterinarians/' + id).get()).data()
  return v?.active ? v : null
}
export const clinicTeam = onCall({ region: 'europe-west1' }, async (req) => {
  const uid = req.auth?.uid,
    token = req.auth?.token
  if (!valid(uid) || !token.email_verified || !token.email) deny()
  const db = getFirestore(),
    me = await profile(db, uid)
  if (!me) deny()
  const { action, team = uid, email, role, code, name, id } = req.data || {}
  if (!valid(team)) invalid()
  const root = db.doc('clinicTeams/' + team),
    invites = db.collection('clinicTeamInvites')
  const inbox = emailKey(token.email)
  const links = db.collection('clinicTeamUsers/' + uid + '/teams')
  const members = root.collection('members')
  if (action === 'list') {
    const own = { id: uid, name: (await rootFor(uid).get()).get('name') || me.clinic, owner: me.name }
    const teams = [own]
    for (const link of (await links.get()).docs) {
      const ref = rootFor(link.id)
      if (link.get('revoked') || !(await ref.collection('members').doc(uid).get()).exists) continue
      const p = await profile(db, link.id)
      if (p) teams.push({ id: link.id, name: (await ref.get()).get('name') || p.clinic, owner: p.name })
    }
    const pending = (await invites.where('recipient', '==', inbox).get()).docs
      .filter((d) => d.get('expires').toMillis() > Date.now())
      .map((d) => ({ id: d.id, name: d.get('name'), owner: d.get('owner'), role: d.get('role') }))
    return { teams, pending }
  }
  function rootFor(key) {
    return db.doc('clinicTeams/' + key)
  }
  if (action === 'reserve' || action === 'release') {
    const { date, room, time, staff } = req.data
    if (!valid(staff) || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        typeof room !== 'string' || !/^[1-9]\d?$/.test(room) ||
        typeof time !== 'string' || !/^([01]\d|2[0-3]):(00|30)$/.test(time)) invalid()
    const day = root.collection('days').doc(date)
    const slots = day.collection('slots')
    const ref = slots.doc(room + '-' + time)
    // Serialize competing reservations even when neither room existed yet.
    const guard = day.collection('staffTimes').doc(hash(staff + ':' + time))
    return db.runTransaction(async tx => {
      if (team !== uid && (await tx.get(members.doc(uid))).get('role') !== 'schedule') deny()
      const [current, lock] = await tx.getAll(ref,guard)
      if (action === 'release') {
        if (current.get('staff') !== staff) deny()
        tx.delete(ref)
        if (lock.get('room') === room) tx.delete(guard)
      } else {
        if (staff !== team && !(await tx.get(members.doc(staff))).exists) deny()
        const sameTime = await tx.get(slots.where('time','==',time))
        if (current.exists || lock.exists || sameTime.docs.some(d => d.get('staff') === staff))
          throw new HttpsError('already-exists','Sala o profesional ocupado.')
        tx.create(guard,{room})
        tx.create(ref,{room,staff,time})
      }
      return {}
    })
  }
  if (action === 'people') {
    if (team !== uid && !(await members.doc(uid).get()).exists) deny()
    const ids = [team, ...(await members.get()).docs.map((d) => d.id)]
    return {
      names: await Promise.all(
        ids.map(async (key) => {
          const p = await profile(db, key)
          return { id: key, name: p ? p.name + (p.alias ? ' · @' + p.alias : '') : '' }
        }),
      ),
    }
  }
  if (action === 'accept' || action === 'decline') {
    if (!valid(id)) invalid()
    return db.runTransaction(async (tx) => {
      const ref = invites.doc(id),
        data = (await tx.get(ref)).data()
      if (!data || data.recipient !== inbox || data.expires.toMillis() <= Date.now() || data.team === uid)
        deny()
      if (action === 'decline') {
        tx.delete(ref)
        return {}
      }
      const link = links.doc(data.team)
      const revoked = (await tx.get(link)).get('revoked')
      if (revoked && revoked.toMillis() >= data.created.toMillis()) deny()
      const member = rootFor(data.team).collection('members').doc(uid)
      if ((await tx.get(member)).exists || !(await profile(db, data.team))) deny()
      tx.create(member, { role: data.role })
      tx.set(links.doc(data.team), { joined: Timestamp.now() })
      tx.delete(ref)
      return { joined: data.team }
    })
  }
  if (action === 'lookup') {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) invalid()
    const matches = (await invites.where('recipient', '==', inbox).get()).docs.filter(
      (d) => d.get('code') === code && d.get('expires').toMillis() > Date.now(),
    )
    if (matches.length !== 1) invalid()
    return { id: matches[0].id }
  }
  if (team !== uid) deny()
  if (action === 'remove') {
    if (!valid(id) || id === uid) invalid()
    const batch = db.batch()
    batch.delete(members.doc(id))
    batch.set(db.doc('clinicTeamUsers/' + id + '/teams/' + uid), { revoked: Timestamp.now() })
    await batch.commit()
    return {}
  }
  if (action === 'rename') {
    if (typeof name !== 'string' || !name.trim() || name.length > 90) invalid()
    await root.set({ name: name.trim() }, { merge: true })
    return {}
  }
  if (action === 'invite') {
    if (
      typeof email !== 'string' ||
      email.length > 254 ||
      !/^\S+@[^@\s]+\.\S+$/.test(email) ||
      !['read', 'schedule'].includes(role)
    )
      invalid()
    const recipient = emailKey(email)
    if (recipient === inbox) invalid()
    const ref = invites.doc(hash(team + ':' + recipient))
    const code = String(randomInt(100000, 1000000))
    const expires = Timestamp.fromMillis(Date.now() + 86400000)
    let account
    try {
      account = await getAuth().getUserByEmail(email.trim())
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error
    }
    await db.runTransaction(async tx => {
      if (account && (await tx.get(members.doc(account.uid))).exists)
        throw new HttpsError('already-exists','Este profesional ya pertenece al equipo.')
      const info = await tx.get(root)
      tx.set(ref, {
        team, recipient, role, code, expires,
        created: Timestamp.now(),
        owner: me.name,
        name: info.get('name') || me.clinic,
      })
    })
    return { code }
  }
  invalid()
})
