import { getApp } from 'firebase/app'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ownerAccess, vetAccess } from './access'
import type { Values } from '../domain/passport'

export interface VisionResult {
  pet: Values
  records: (Values & { kind: 'vaccine' | 'deworming' })[]
}
export async function scanWithConsent(images: string[], professional: boolean) {
  if (professional) await vetAccess().uid()
  else await ownerAccess().deviceOwner()
  const service = getFunctions(getApp('mimuko-clinic-' + (professional ? 'vet' : 'owner')), 'europe-west1')
  const call = httpsCallable<{ images: string[]; professional: boolean; consent: true }, VisionResult>(
    service,
    'mimukoPassportVision',
    { timeout: 110000 },
  )
  return (await call({ images, professional, consent: true })).data
}
