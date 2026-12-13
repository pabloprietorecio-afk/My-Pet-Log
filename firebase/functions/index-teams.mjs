// Run once using Admin credentials before switching clients. Never grants access.
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
const db = getFirestore(initializeApp())
for (const team of await db.collection('clinicTeams').listDocuments()) {
  for (const member of (await team.collection('members').get()).docs) {
    await db.doc('clinicTeamUsers/' + member.id + '/teams/' + team.id).set({ legacy: true }, { merge: true })
  }
}
