export type TaskKind = 'Espera' | 'Ingreso' | 'Tratamiento' | 'Tarea'
export type Task = {
  id: string
  patient: string
  kind: TaskKind
  title: string
  assignee: string
  room: string
  date: string
  done?: string
}
export type Movement = { id: string; title: string; date: string; units: number; lot: string; expiry: string }
export type Line = { title: string; quantity: number; cents: number }
export type Ticket = {
  id: string
  patient: string
  kind: 'Presupuesto' | 'Cobro' | 'Gasto'
  date: string
  lines: Line[]
}
export type Board = { tasks: Task[]; stock: Movement[]; tickets: Ticket[] }
export const emptyBoard: Board = { tasks: [], stock: [], tickets: [] }
export function money(value: string) {
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!m) throw Error('Importe no válido')
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'))
}
export const euros = (cents: number) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(cents / 100)
export function total(lines: Line[]) {
  return lines.reduce((s, l) => {
    if (
      !l.title.trim() ||
      !Number.isSafeInteger(l.quantity) ||
      l.quantity < 1 ||
      l.quantity > 9999 ||
      !Number.isSafeInteger(l.cents) ||
      l.cents < 0 ||
      l.cents > 999999999
    )
      throw Error('Revisa el concepto, la cantidad y el precio')
    return s + l.quantity * l.cents
  }, 0)
}
export function inventory(moves: Movement[]) {
  const counts = new Map<string, Movement>()
  for (const m of moves) {
    const k = JSON.stringify([m.title.trim().toLowerCase(), m.lot.trim().toLowerCase()])
    const prev = counts.get(k)
    if (!m.title.trim() || !Number.isSafeInteger(m.units) || !m.units || Math.abs(m.units) > 999999)
      throw Error('Revisa el producto y la cantidad')
    if (prev && prev.expiry !== m.expiry) throw Error('La caducidad no coincide con la del lote')
    const units = (prev?.units || 0) + m.units
    if (units < 0) throw Error('No hay suficientes unidades en ese lote')
    counts.set(k, { ...m, units })
  }
  return Array.from(counts.values())
}
export function balance(tickets: Ticket[], date: string) {
  return tickets
    .filter((t) => t.date === date)
    .reduce(
      (sum, t) => sum + (t.kind === 'Presupuesto' ? 0 : t.kind === 'Cobro' ? 1 : -1) * total(t.lines),
      0,
    )
}
