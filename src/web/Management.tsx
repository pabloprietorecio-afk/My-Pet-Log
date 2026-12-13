import { useEffect, useState } from 'react'
import { toLocalDate } from '../domain/time'
import { shareFile } from '../platform/files'
import { pdfSafe } from '../report/pdfText'
import type { Patient } from './agenda'
import type { Archive } from './archive'
import {
  type Board,
  type TaskKind,
  type Ticket,
  type Line,
  inventory,
  money,
  total,
  balance,
  euros,
} from './operations'

async function quote(ticket: Ticket, clinic: string, patient: string) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF()
  doc.setTextColor(14, 77, 73)
  doc.setFontSize(18)
  doc.text('Presupuesto', 16, 20)
  doc.setFontSize(11)
  let y = 32
  for (const block of [
    clinic,
    patient,
    ticket.date,
    '',
    ...ticket.lines.map(
      (l) => l.title + ' · ' + l.quantity + ' × ' + euros(l.cents) + ' = ' + euros(total([l])),
    ),
    '',
    'Total · ' + euros(total(ticket.lines)),
    'Importes finales. Documento sin validez de factura.',
  ]) {
    for (const line of doc.splitTextToSize(pdfSafe(block.replaceAll('€', 'EUR')), 176)) {
      if (y > 274) {
        doc.addPage()
        y = 20
      }
      doc.text(line, 16, y)
      y += 6
    }
  }
  await shareFile(doc.output('blob'), 'Presupuesto-' + ticket.id + '.pdf', 'Presupuesto')
}
function within(t: Board['tasks'][number], scope: string, today: string) {
  if (scope === 'Todas') return true
  if (t.done) return scope === 'Cerradas'
  return scope === 'Hoy'
    ? t.date === today
    : scope === 'Atrasadas'
      ? t.date < today
      : scope === 'Próximas' && t.date > today
}
export function Management({
  archive,
  patients,
  clinic,
}: {
  archive: Archive
  patients: Patient[]
  clinic: string
}) {
  const [state, setState] = useState<Awaited<ReturnType<Archive['board']>>>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [tab, setTab] = useState('Actividad'),
    [filter, setFilter] = useState(''),
    [date, setDate] = useState(toLocalDate(new Date())),
    [lines, setLines] = useState<Line[]>([])
  const [scope, setScope] = useState('Todas')
  const [kind, setKind] = useState<Ticket['kind']>('Presupuesto')
  const today = toLocalDate(new Date())
  async function load() {
    setBusy(true)
    setError('')
    try {
      setState(await archive.board())
    } catch {
      setError('No se pudo abrir la gestión de la clínica.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [archive])
  const name = (id: string) =>
    id ? patients.find((p) => p.ref.id === id)?.snapshot.pet.name || 'Ficha no disponible' : 'General'
  const board = state?.data
  const patientField = (
    <label>
      Paciente
      <select name="patient">
        <option value="">General</option>
        {patients.map((p) => (
          <option key={p.ref.id} value={p.ref.id}>
            {p.snapshot.pet.name} · {p.snapshot.pet.ownerName} · {p.privateCase ? 'Privada' : 'Compartida'}
          </option>
        ))}
      </select>
    </label>
  )
  async function save(next: Board, form?: HTMLFormElement) {
    if (busy || !state) return
    setBusy(true)
    setError('')
    try {
      const revision = await archive.saveBoard(next, state.revision)
      setState({ revision, data: next })
      form?.reset()
      setLines([])
    } catch (e) {
      setError(
        (e as Error).message === 'conflict'
          ? 'Hay cambios en otro dispositivo. Actualiza antes de volver a guardar.'
          : (e as Error).message === 'capacity'
            ? 'Se ha agotado el espacio de gestión. No se guardó el cambio.'
            : 'No se pudo guardar. Comprueba la conexión.',
      )
    } finally {
      setBusy(false)
    }
  }
  function submit(form: HTMLFormElement) {
    if (!board || busy) return
    const f = new FormData(form),
      v = (k: string) => String(f.get(k) || '').trim(),
      title = v('title'),
      patient = v('patient'),
      id = crypto.randomUUID()
    setError('')
    try {
      if (tab === 'Actividad') {
        const kind = v('kind') as TaskKind
        if (!title || (!patient && kind !== 'Tarea')) throw Error('Indica el paciente y el motivo.')
        void save(
          {
            ...board,
            tasks: [
              ...board.tasks,
              { id, patient, title, kind, assignee: v('assignee'), room: v('room'), date: v('date') },
            ],
          },
          form,
        )
      } else if (tab === 'Inventario') {
        const stock = [
          ...board.stock,
          {
            id,
            title,
            lot: v('lot'),
            expiry: v('expiry'),
            date: today,
            units: Number(v('units')) * (v('direction') === 'Salida' ? -1 : 1),
          },
        ]
        inventory(stock)
        void save({ ...board, stock }, form)
      } else {
        const entries = title
          ? [...lines, { title, quantity: Number(v('quantity')), cents: money(v('amount')) }]
          : lines
        if (!entries.length || (!title && v('amount'))) throw Error('Indica un concepto.')
        total(entries)
        void save(
          { ...board, tickets: [...board.tickets, { id, patient, kind, lines: entries, date }] },
          form,
        )
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <article className="management">
      <div className="pro-actions">
        {['Actividad', 'Inventario', 'Caja y presupuestos'].map((t) => (
          <button
            type="button"
            key={t}
            disabled={busy}
            aria-pressed={t === tab}
            onClick={() => {
              setTab(t)
              setError('')
              setLines([])
            }}
          >
            {t}
          </button>
        ))}
        <button disabled={busy} onClick={() => void load()}>
          Actualizar gestión
        </button>
      </div>
      <small>Archivo cifrado de tu cuenta. Asignar un nombre no concede acceso a otra persona.</small>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Sincronizando…</p>}
      {board && (
        <>
          <form
            key={tab}
            onSubmit={(e) => {
              e.preventDefault()
              submit(e.currentTarget)
            }}
          >
            <fieldset disabled={busy}>
              {tab === 'Actividad' ? (
                <>
                  <label>
                    Tipo de actividad
                    <select name="kind">
                      {['Espera', 'Ingreso', 'Tratamiento', 'Tarea'].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  {patientField}
                  <label>
                    Responsable
                    <input name="assignee" maxLength={100} />
                  </label>
                  <label>
                    Sala o ubicación
                    <input name="room" maxLength={60} />
                  </label>
                  <label>
                    Fecha prevista
                    <input name="date" type="date" required defaultValue={today} />
                  </label>
                  <label>
                    Motivo o tarea
                    <input name="title" required maxLength={300} />
                  </label>
                </>
              ) : tab === 'Inventario' ? (
                <>
                  <label>
                    Movimiento
                    <select name="direction">
                      <option>Entrada</option>
                      <option>Salida</option>
                    </select>
                  </label>
                  <label>
                    Producto
                    <input name="title" required maxLength={150} />
                  </label>
                  <label>
                    Lote
                    <input name="lot" maxLength={80} />
                  </label>
                  <label>
                    Caducidad
                    <input name="expiry" type="date" />
                  </label>
                  <label>
                    Unidades
                    <input name="units" required type="number" min="1" max="999999" />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Operación
                    <select value={kind} onChange={(e) => setKind(e.target.value as Ticket['kind'])}>
                      <option>Presupuesto</option>
                      <option>Cobro</option>
                      <option>Gasto</option>
                    </select>
                  </label>
                  {patientField}
                  <label>
                    Día de caja
                    <input type="date" value={date} required onChange={(e) => setDate(e.target.value)} />
                  </label>
                  <label>
                    Concepto
                    <input name="title" maxLength={140} />
                  </label>
                  <label>
                    Cantidad
                    <input name="quantity" type="number" defaultValue="1" min="1" max="9999" />
                  </label>
                  <label>
                    Precio final unitario (€)
                    <input name="amount" inputMode="decimal" />
                  </label>
                  <button
                    type="button"
                    onClick={(e) => {
                      const form = e.currentTarget.form!
                      const get = (k: string) => form.elements.namedItem(k) as HTMLInputElement
                      try {
                        const items = [
                          ...lines,
                          {
                            title: get('title').value.trim(),
                            quantity: Number(get('quantity').value),
                            cents: money(get('amount').value),
                          },
                        ]
                        total(items)
                        setLines(items)
                        setError('')
                        get('title').value = ''
                        get('amount').value = ''
                        get('quantity').value = '1'
                      } catch (e) {
                        setError((e as Error).message)
                      }
                    }}
                  >
                    Añadir línea
                  </button>
                  {lines.map((l, i) => (
                    <button type="button" key={i} onClick={() => setLines(lines.filter((_, j) => i !== j))}>
                      {l.title} · {euros(total([l]))} × Quitar
                    </button>
                  ))}
                  <small>Registro interno. No emite facturas fiscales ni procesa pagos.</small>
                </>
              )}
              <button type="submit" className="primary">
                Registrar
              </button>
            </fieldset>
          </form>
          <div className="pro-box">
            {tab === 'Actividad' ? (
              <>
                <h3>Actividad pendiente · {board.tasks.filter((t) => !t.done).length}</h3>
                <div className="pro-actions">
                  {['Todas', 'Hoy', 'Atrasadas', 'Próximas', 'Cerradas'].map((s) => (
                    <button type="button" key={s} onClick={() => setScope(s)} aria-pressed={scope === s}>
                      {s} · {board.tasks.filter((t) => within(t, s, today)).length}
                    </button>
                  ))}
                </div>
                <label>
                  Filtrar por responsable o sala
                  <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} />
                </label>
                {board.tasks
                  .filter(
                    (t) =>
                      within(t, scope, today) &&
                      (t.assignee + ' ' + t.room).toLowerCase().includes(filter.toLowerCase()),
                  )
                  .sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.date.localeCompare(b.date))
                  .map((t) => (
                    <div key={t.id} className="pro-row">
                      <span>
                        <b>
                          {t.kind} · {name(t.patient)}
                        </b>{' '}
                        · {t.title}
                        <small>
                          {t.date} · {t.assignee} · {t.room} {t.done ? ' · Cerrada ' + t.done : ''}
                        </small>
                      </span>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void save({
                            ...board,
                            tasks: board.tasks.map((x) =>
                              x.id === t.id ? { ...x, done: t.done ? undefined : today } : x,
                            ),
                          })
                        }
                      >
                        {t.done ? 'Reabrir' : t.kind === 'Ingreso' ? 'Registrar alta' : 'Completar'}
                      </button>
                    </div>
                  ))}
              </>
            ) : tab === 'Inventario' ? (
              <>
                <h3>Existencias por lote</h3>
                {inventory(board.stock).map((m) => (
                  <div className="pro-row" key={m.id}>
                    <span>
                      {m.title} · {m.lot} · {m.expiry} {m.expiry && m.expiry < today ? ' · Caducado' : ''}
                    </span>
                    <b>{m.units} uds.</b>
                  </div>
                ))}
                <details>
                  <summary>Movimientos</summary>
                  {[...board.stock].reverse().map((m) => (
                    <p key={m.id}>
                      {m.date} · {m.title} · {m.lot} · {m.units}
                    </p>
                  ))}
                </details>
              </>
            ) : (
              <>
                <h3>Saldo del día · {euros(balance(board.tickets, date))}</h3>
                <div className="pro-actions">
                  {(['Cobro', 'Gasto', 'Presupuesto'] as const).map((k) => {
                    const items = board.tickets.filter((t) => t.date === date && t.kind === k)
                    return (
                      <span key={k}>
                        {k}s · {items.length} · {euros(items.reduce((v, t) => v + total(t.lines), 0))}
                      </span>
                    )
                  })}
                </div>
                {board.tickets
                  .filter((t) => t.date === date)
                  .map((t) => (
                    <div className="pro-row" key={t.id}>
                      <span>
                        {t.kind} · {name(t.patient)} · {t.lines.map((l) => l.title).join(', ')}
                      </span>
                      <b>{euros(total(t.lines))}</b>
                      {t.kind === 'Presupuesto' && (
                        <button
                          onClick={() =>
                            void quote(t, clinic, name(t.patient)).catch(() =>
                              setError('No se pudo exportar el presupuesto.'),
                            )
                          }
                        >
                          Exportar presupuesto
                        </button>
                      )}
                    </div>
                  ))}
              </>
            )}
          </div>
        </>
      )}
    </article>
  )
}
