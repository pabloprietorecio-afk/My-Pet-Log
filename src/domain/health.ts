import type { HealthItem, HealthKind } from './types'
import { tl } from '../i18n'
export const HEALTH_KINDS: HealthKind[] = ['vaccine','deworming','visit','lab','document','surgery','routine','insurance','microchip','condition']
// Las citas sincronizadas ya usan este identificador en copias y versiones anteriores.
export function isClinicAppointment(id: string): boolean {
  return id.startsWith('vet-appointment-')
}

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

/** Datos declarados, nunca una pauta calculada por la aplicación. */
export function preventionDetail(h:HealthItem):string {
 const p=h.prevention
 if(!p)return ''
 return [p.product,p.manufacturer,p.lot&&tl('Lote: {0}',p.lot),p.route==='internal'?tl('Interna'):p.route==='external'?tl('Externa'):undefined,p.administeredBy&&tl('Administrado por: {0}',p.administeredBy)].filter(Boolean).join(' · ')
}
