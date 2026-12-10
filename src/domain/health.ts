import type { HealthItem, HealthKind } from './types'
import { tl } from '../i18n'
export const HEALTH_KINDS: HealthKind[] = ['vaccine','deworming','visit','lab','document','surgery','routine','insurance','microchip','condition']
export function healthLabel(k: HealthKind): string {
  const labels: Record<HealthKind,string> = {
    vaccine:tl('Vacuna'), deworming:tl('Desparasitación'), visit:tl('Consulta veterinaria'),
    lab:tl('Analítica'), document:tl('Documento sanitario'), surgery:tl('Cirugía'),
    routine:tl('Cuidado y rutina'), insurance:tl('Seguro'), microchip:tl('Microchip'),
    condition:tl('Seguimiento clínico'),
  }
  return labels[k] ?? tl('Otro')
}
export const clinicalItem = (item: HealthItem) => !item.deletedAt && item.kind !== 'insurance' && item.kind !== 'routine'
export function healthEmoji(k:HealthKind):string {
  return ({vaccine:'💉',deworming:'🛡',visit:'🩺',lab:'🧪',document:'📄',surgery:'✚',routine:'🐾',insurance:'📑',microchip:'▣',condition:'♡'})[k] ?? '•'
}
