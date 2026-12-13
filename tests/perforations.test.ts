import { it, expect } from 'vitest'
import { readPerforations } from '../src/domain/perforations'

// Synthetic holes only. No documents, photographs or real serials.
const patterns: Record<string, string[]> = {
  '0': ['0110', '1001', '1001', '1001', '0110'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['0110', '1001', '0010', '0100', '1111'],
  '3': ['1110', '0001', '0110', '0001', '1110'],
  '4': ['0010', '0110', '1010', '1111', '0010'],
  '5': ['1111', '1000', '1110', '0001', '1110'],
  '6': ['0110', '1000', '1110', '1001', '0110'],
  '7': ['1111', '0001', '0010', '0010', '0010'],
  '8': ['0110', '1001', '0110', '1001', '0110'],
  '9': ['0110', '1001', '0111', '0001', '0110'],
}
function sample(serial: string, mirrored = false, vertical = false) {
  const width = serial.length * 72 + 40,
    height = 160
  const pixels = new Uint8Array(width * height).fill(210)
  for (const [i, digit] of [...serial].entries()) {
    patterns[digit].forEach((row, j) =>
      [...row].forEach((v, k) => {
        if (v === '0') return
        const x = 55 + i * 72 + (k - (row.length - 1) / 2) * 12
        const y = 40 + j * 12 + i * 3
        for (let dx = -3; dx <= 3; dx++)
          for (let dy = -3; dy <= 3; dy++) {
            if (dx * dx + dy * dy > 9) continue
            const u = mirrored ? width - 1 - x - dx : x + dx
            pixels[vertical ? u * height + y + dy : (y + dy) * width + u] = 75
          }
      }),
    )
  }
  return readPerforations(pixels, vertical ? height : width, vertical ? width : height)
}
it('detecta cifras en una franja inclinada, girada o vista por el reverso', () => {
  for (const mirror of [true, false])
    for (const vertical of [true, false]) expect(sample('0123456789', mirror, vertical)).toBe('0123456789')
})
it('no inventa una dirección, un número corto ni cifras en una página vacía', () => {
  expect(sample('669999')).toBeUndefined()
  expect(sample('1234')).toBeUndefined()
  expect(readPerforations(new Uint8Array(640 * 120), 640, 120)).toBeUndefined()
})
