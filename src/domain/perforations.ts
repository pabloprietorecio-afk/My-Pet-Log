// Perforated serials are dot matrices. Work on local contrast rather than ink
// colour, and retain coordinates until the reading direction is known.
type Point = { x: number; y: number }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function peaks(gray: Uint8Array, width: number, height: number, r: number) {
  const d = Math.round(r * 0.707)
  const offsets = [r, r * width, d * (width + 1), d * (width - 1)]
  const response = new Uint8Array(gray.length)
  for (let y = r; y < height - r; y++) {
    for (let i = y * width + r; i < (y + 1) * width - r; i++) {
      const v = gray[i]
      let sum = 0,
        low = 0
      for (const delta of offsets) {
        const a = gray[i - delta],
          b = gray[i + delta]
        sum += a + b
        low += Math.min(a, b)
      }
      const contrast = Math.min(sum / 8, low / 4 + 17) - v
      if (contrast > 24) response[i] = contrast
    }
  }
  const points: Point[] = []
  for (let y = r; y < height - r; y++) {
    next: for (let x = r; x < width - r; x++) {
      const i = y * width + x,
        v = response[i]
      if (!v) continue
      for (let j = i - r * width; j <= i + r * width; j += width)
        for (let k = j - r; k <= j + r; k++) if (response[k] > v || (k < i && response[k] === v)) continue next
      points.push({ x, y })
    }
  }
  return points
}

function clusters(points: Point[], pitch: number) {
  const limit = pitch * 1.8
  const cells = new Map<number, Point[]>()
  const key = (p: Point) => Math.floor(p.y / limit) * 4096 + Math.floor(p.x / limit)
  for (const p of points) {
    const k = key(p)
    if (!cells.has(k)) cells.set(k, [])
    cells.get(k)!.push(p)
  }
  const seen = new Set<Point>()
  const groups = []
  for (const p of points) {
    if (seen.has(p)) continue
    const dots = [p]
    seen.add(p)
    for (const q of dots) {
      for (const dy of [-4096, 0, 4096])
        for (const dx of [-1, 0, 1]) {
          for (const a of cells.get(key(q) + dx + dy) ?? []) {
            if (!seen.has(a) && distance(q, a) < limit) {
              dots.push(a)
              seen.add(a)
            }
          }
        }
    }
    if (dots.length < 6 || dots.length > 32) continue
    const xs = dots.map((q) => q.x),
      ys = dots.map((q) => q.y)
    groups.push({ dots, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 })
  }
  return groups
}

type Group = Point & { dots: Point[] }
const glyphs = [
  '0110/1001/1001/1001/0110',
  '010/110/010/010/111',
  '0110/1001/0010/0100/1111',
  '1110/0001/0110/0001/1110',
  '0010/0110/1010/1111/0010',
  '1111/1000/1110/0001/1110',
  '0110/1000/1110/1001/0110',
  '1111/0001/0010/0010/0010',
  '0110/1001/0110/1001/0110',
  '0110/1001/0111/0001/0110',
].map((shape) =>
  shape
    .split('/')
    .flatMap((row, y) =>
      [...row].flatMap((bit, x) => (bit === '1' ? [{ x: x - (row.length - 1) / 2, y: y - 2 }] : [])),
    ),
)

function identify(dots: Point[]) {
  // Symmetric distance penalises missing perforations as well as stray marks.
  const miss = (a: Point[], b: Point[]) => {
    let total = 0
    for (const p of a) {
      let best = 1
      for (const q of b) best = Math.min(best, (p.x - q.x) ** 2 + (p.y - q.y) ** 2)
      total += best
    }
    return total / a.length
  }
  const scores = glyphs
    .map((shape, digit) => {
      let loss = 1
      for (const dx of [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]) {
        const moved = shape.map((p) => ({ x: p.x + dx, y: p.y }))
        loss = Math.min(loss, 0.8 * miss(moved, dots) + 0.2 * miss(dots, moved))
      }
      return { digit, loss }
    })
    .sort((a, b) => a.loss - b.loss)
  const [best, runner] = scores
  return { digit: best.loss < 0.24 && runner.loss - best.loss > 0.037 ? String(best.digit) : '?', loss: best.loss }
}

function decode(row: Group[], axis: Point) {
  const local = row.map((g) =>
    g.dots.map((p) => ({
      x: (p.x - g.x) * axis.x + (p.y - g.y) * axis.y,
      y: (p.y - g.y) * axis.x - (p.x - g.x) * axis.y,
    })),
  )
  const heights = local
    .map((dots) => Math.max(...dots.map((p) => p.y)) - Math.min(...dots.map((p) => p.y)))
    .sort((a, b) => a - b)
  const h = heights[Math.floor(heights.length / 2)]
  if (heights.some((v) => v < h * 0.73 || v > h * 1.35)) return []
  const results = []
  for (const horizontal of [1, -1])
    for (const vertical of [1, -1]) {
      const digits = local.map((dots) =>
        identify(dots.map((p) => ({ x: (horizontal * p.x * 4) / h, y: (vertical * p.y * 4) / h }))),
      )
      if (horizontal < 0) digits.reverse()
      const value = digits.map((d) => d.digit).join('')
      const missing = value.split('?').length - 1
      if (missing > 1 || digits.length - missing < 6) continue
      const loss = digits.reduce((s, d) => s + d.loss, 0) / digits.length
      if (loss < 0.15) results.push({ value, loss })
    }
  return results
}

// Find a straight row of evenly spaced groups. The baseline may be rotated
// and the holes may be seen from either side of the paper.
function rows(groups: Group[], pitch: number) {
  const found: Group[][] = []
  if (groups.length > 300) return found
  for (const a of groups)
    for (const b of groups) {
      const len = distance(a, b)
      if (len < 23 * pitch || len > 90 * pitch || a.y > b.y || (a.y === b.y && a.x >= b.x)) continue
      const axis = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }
      const along = (g: Point) => (g.x - a.x) * axis.x + (g.y - a.y) * axis.y
      const row = groups
        .filter((g) => Math.abs((g.y - a.y) * axis.x - (g.x - a.x) * axis.y) < pitch * 0.85)
        .sort((p, q) => along(p) - along(q))
      if (row.length < 6 || row.length > 12 || row[0] !== a || row[row.length - 1] !== b) continue
      const step = len / (row.length - 1)
      if (row.some((g, i) => Math.abs(along(g) - step * i) > step * 0.4)) continue
      found.push(row)
    }
  return found
}

export function readPerforations(gray: Uint8Array, width: number, height: number): string | undefined {
  const results = []
  for (const r of [6, 5, 4, 8, 11, 15]) {
    const points = peaks(gray, width, height, r)
    const groups = clusters(points, r * 2.2)
    for (const row of rows(groups, r * 2.2)) {
      const a = row[0],
        b = row[row.length - 1],
        len = distance(a, b)
      results.push(...decode(row, { x: (b.x - a.x) / len, y: (b.y - a.y) / len }))
    }
  }
  // Never pick a reading direction arbitrarily (e.g. 6/9 upside down).
  const best = results.sort((a, b) => b.value.length - a.value.length || a.loss - b.loss)[0]
  if (!best) return
  const alternatives = results.filter((v) => v.value.length === best.value.length && v.loss <= best.loss + 0.02)
  const digits = [...best.value]
    .map((c, i) => {
      const seen = new Set(alternatives.map((v) => v.value[i]).filter((x) => x !== '?'))
      return seen.size > 1 ? '?' : c
    })
    .join('')
  return digits.split('?').length <= 2 ? digits : undefined
}
