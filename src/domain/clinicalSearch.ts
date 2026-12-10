import { formatDateTime } from './time'
import type { ClinicalEntry } from './clinicalHistory'

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

export function searchTerms(query: string) {
  return normalize(query).split(/\s+/).filter(Boolean)
}

export function matchesText(terms: string[], ...fields: (string | undefined)[]) {
  const text = normalize(fields.filter(Boolean).join(' '))
  return terms.every(term => text.includes(term))
}

export function matchesEntry(terms: string[], entry: ClinicalEntry, patient?: string) {
  return matchesText(terms, patient, entry.title, entry.detail, entry.attachment?.name,
    entry.at.slice(0,10), formatDateTime(entry.at))
}
