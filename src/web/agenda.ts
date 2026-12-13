import { type ClinicalAccess, type ClinicalConsultation, type GrantRef } from '../clinic/access'
import { toInputDateTime } from '../domain/time'

export type Patient = Awaited<ReturnType<ClinicalAccess['read']>> & {
  ref: GrantRef
  privateCase?: boolean
  linkedId?: string
}
export type Slot = {
  patient: Patient
  note: ClinicalConsultation
  date: string
  time: string
  kind: 'visit' | 'followup'
}
export function slots(patients: Patient[]) {
  const rows: Slot[] = []
  for (const patient of patients) {
    for (const note of patient.notes) {
      if (!note.booking) {
        const [date, time] = toInputDateTime(note.at).split('T')
        rows.push({ patient, note, date, time, kind: 'visit' })
      }
      if (note.followup)
        rows.push({ patient, note, date: note.followup, time: note.followupTime ?? '', kind: 'followup' })
    }
  }
  return rows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
}
