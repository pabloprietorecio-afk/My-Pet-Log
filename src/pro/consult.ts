export const templates = {
  'Primera visita': [
    'Historia y antecedentes',
    'Exploración',
    'Pruebas',
    'Indicaciones para casa',
    'Revisión',
  ],
  'Control de tratamiento': [
    'Tratamiento actual',
    'Cumplimiento',
    'Evolución',
    'Incidencias',
    'Próximo control',
  ],
  Vacunación: ['Vacuna', 'Lote y caducidad', 'Vía y lugar', 'Observaciones', 'Próxima dosis'],
  'Seguimiento posoperatorio': ['Procedimiento', 'Evolución', 'Exploración', 'Cuidados', 'Revisión'],
  Analítica: ['Muestra y fecha', 'Laboratorio', 'Resultados y unidades', 'Interpretación', 'Seguimiento'],
}
export const sections = ['Motivo', 'Exploración', 'Valoración', 'Plan'] as const
export const keys = ['reason', 'findings', 'assessment', 'plan'] as const
export type Fields = Record<(typeof keys)[number], string>
export const blank: Fields = { reason: '', findings: '', assessment: '', plan: '' }
export function organize(text: string) {
  const result = { ...blank }
  let key: keyof Fields = 'findings'
  for (const part of text.split(/(?=\b(?:motivo|exploración|valoración|plan)\s*:)/iu)) {
    const i = sections.findIndex((s) => part.toLowerCase().startsWith(s.toLowerCase() + ':'))
    if (i >= 0) key = keys[i]
    const line = (i >= 0 ? part.slice(part.indexOf(':') + 1) : part).trim()
    if (line) result[key] = [result[key], line].filter(Boolean).join('\n')
  }
  return result
}
export function combine(current: Fields, extra: Fields, reasonMax = 5000) {
  const out = { ...blank }
  for (const k of keys) {
    out[k] = [current[k], extra[k]].filter(Boolean).join(k === 'reason' ? ' · ' : '\n')
    if (out[k].length > (k === 'reason' ? reasonMax : 5000))
      throw Error('Texto demasiado largo. Reduce el borrador.')
  }
  return out
}
export function pending<T extends { followup?: string; followupTime?: string }>(items: T[], date: string) {
  return items
    .filter((n) => n.followup && n.followup <= date)
    .sort((a, b) =>
      (a.followup! + (a.followupTime || '23:59')).localeCompare(b.followup! + (b.followupTime || '23:59')),
    )
}
