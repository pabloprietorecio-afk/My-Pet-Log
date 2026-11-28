import { TypeIcon } from './art/TypeIcon'
import type { EventKey } from '../domain/types'

/** Icono de una categoría de gasto: las ilustraciones de la app cuando existen y, si no, un emoji en tarjeta tintada. */
const ICON: Record<string, { k: EventKey; emoji?: string }> = {
  vet: { k: 'vet' },
  medication: { k: 'medication' },
  food: { k: 'food' },
  insurance: { k: 'custom', emoji: '🛡️' },
  grooming: { k: 'custom', emoji: '✂️' },
  accessories: { k: 'custom', emoji: '🦴' },
  other: { k: 'custom', emoji: '🧾' },
}

export function CategoryIcon({ category, size = 40 }: { category: string; size?: number | string }) {
  const i = ICON[category] ?? { k: 'custom' as const, emoji: category ? '🏷️' : '🧾' }
  return <TypeIcon k={i.k} emoji={i.emoji} size={size} />
}
