import type { Patient } from './agenda'
export function pairedPatients(patients: Patient[]) {
  const pairs = new Map<string, Patient>()
  for (const p of patients) {
    if (!p.privateCase || !p.linkedId) continue
    const other = patients.find((s) => !s.privateCase && s.ref.id === p.linkedId)
    if (!other || pairs.has(other.ref.id)) continue
    pairs.set(other.ref.id, p)
    pairs.set(p.ref.id, other)
  }
  return pairs
}
export function grouped(patients: Patient[], pairs: Map<string, Patient>) {
  const ids = new Set(patients.map((p) => p.ref.id))
  return patients.filter((p) => !p.privateCase || !ids.has(pairs.get(p.ref.id)?.ref.id ?? ''))
}
