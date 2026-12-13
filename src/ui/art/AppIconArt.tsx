import type { PetKind } from './pets'

const teal = '#005254'
const m = 'M1 80 L12 21 Q14 11 22 17 L48 42 Q50 44 52 42 L78 17 Q86 11 88 21 L99 80 Q100 85 95 85 H83 Q79 85 78 81 L72 55 Q71 50 68 53 L54 65 Q53 66 50 66 Q47 66 46 65 L32 53 Q29 50 28 55 L22 81 Q21 85 17 85 H5 Q0 85 1 80Z'
const nose = 'M45 75 H55 Q58 75 56 78 L52 84 Q50 86 48 84 L44 78 Q42 75 45 75Z'

// Cada silueta funciona también como máscara monocroma de Android.
const marks: Record<PetKind, string> = {
  other: m + nose,
  cat: m + nose,
  dog: 'M15 81 L20 61 Q23 58 24 48 Q26 20 33 21 L48 37 Q50 39 52 37 L67 21 Q74 20 76 48 Q77 58 80 61 L85 81 Q86 85 82 85 H69 Q66 85 65 81 L60 55 Q60 52 57 55 L53 59 Q50 62 47 59 L43 55 Q40 52 40 55 L35 81 Q34 85 31 85 H18 Q14 85 15 81Z M31 19 Q24 17 17 25 L2 46 C-5 59 17 66 20 49 Q23 22 31 19Z M69 19 Q76 17 83 25 L98 46 C105 59 83 66 80 49 Q77 22 69 19Z M41 73 a9 5 0 1 0 18 0 a9 5 0 1 0 -18 0',
  rabbit: 'M9 85 L22 43 C-5 -6 33 -13 38 39 L50 50 L62 39 C67 -13 105 -6 78 43 L91 85 Q92 90 87 90 H76 Q72 90 71 86 L65 61 L53 72 Q50 75 47 72 L35 61 L29 86 Q28 90 24 90 H13 Q8 90 9 85Z M30 37 Q20 22 23 14 Q28 15 30 37Z M70 37 Q80 22 77 14 Q72 15 70 37Z M45 81 H55 L50 89Z',
  rodent: 'M5 84 L15 42 C-8 12 35 -5 39 29 L50 40 L61 29 C65 -5 108 12 85 42 L95 84 Q96 88 91 88 H79 Q75 88 74 84 L68 55 L54 68 Q50 71 46 68 L32 55 L26 84 Q25 88 21 88 H9 Q4 88 5 84Z M15 33 C8 16 31 12 33 27 Q20 19 15 33Z M85 33 C92 16 69 12 67 27 Q80 19 85 33Z M46 76 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M44 82 h5 v6 h-5Z M51 82 h5 v6 h-5Z',
  bird: 'M2 85 L14 29 Q16 19 24 26 L50 49 L66 34 Q70 5 92 8 Q81 12 76 23 Q88 9 99 16 Q87 17 81 27 Q93 20 99 29 Q91 27 86 34 L98 85 Q99 89 94 89 H82 Q78 89 77 85 L71 58 L54 70 Q50 73 46 70 L29 58 L23 85 Q22 89 18 89 H6 Q1 89 2 85Z M41 79 Q50 72 59 79 Q50 84 41 79Z M43 83 Q50 86 57 83 L50 94Z',
  reptile: 'M1 79 L12 30 Q18 6 36 25 L50 40 L64 25 Q82 6 88 30 L99 79 Q100 84 95 84 H82 Q78 84 77 80 L71 53 Q70 50 67 53 Q57 66 52 66 L52 73 L56 85 L50 79 L44 85 L48 73 V66 Q43 66 33 53 Q30 50 29 53 L23 80 Q22 84 18 84 H5 Q0 84 1 79Z M42 54 Q42 50 46 54 Q50 62 44 58Z M58 54 Q58 50 54 54 Q50 62 56 58Z',
}

export function IconLayer({ layer, kind = 'cat' }: { layer: 'bg' | 'fg' | 'full' | 'round'; kind?: PetKind }) {
  // El primer plano adaptativo queda dentro del círculo seguro de 66 dp.
  const scale = layer === 'fg' ? 0.53 : 0.76
  return (
    <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 108 108" width="100%" height="100%" style={{ display: 'block' }}>
      {layer !== 'fg' && <rect width="108" height="108" rx={layer === 'round' ? 54 : layer === 'bg' ? 0 : 24} fill={teal} />}
      {layer !== 'bg' && <path transform={`translate(54 54) scale(${scale}) translate(-50 -50)`} fill="white" fillRule="evenodd" d={marks[kind]} />}
    </svg>
  )
}
