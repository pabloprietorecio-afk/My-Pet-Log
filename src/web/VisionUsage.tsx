import { useState } from 'react'
import { httpsCallable, type Functions } from 'firebase/functions'

type Stats = {
  success?: number
  failed?: number
  input?: number
  output?: number
  spent?: number
  reserved?: number
  estimated?: number
}
type Report = {
  period: string
  limit: number
  total: Stats
  accounts: (Stats & { uid: string; email: string })[]
  cursor: string | null
}
const usd = (micro = 0) =>
  (micro / 1e6).toLocaleString('es-ES', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 })
export function VisionUsage({ backend }: { backend: Functions }) {
  const [report, setReport] = useState<Report>()
  const [budget, setBudget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function load(params: { cents?: number; cursor?: string } = {}) {
    setBusy(true)
    setError(false)
    try {
      const call = httpsCallable<typeof params, Report>(backend, 'mimukoPassportUsage')
      const { data } = await call(params)
      setReport(data)
      setBudget(String(data.limit / 1e6))
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const t = report?.total
  return (
    <section className="vision-admin">
      <h2>Pasaportes · IA visual</h2>
      <button disabled={busy} onClick={() => void load()}>
        {busy ? 'Consultando…' : report ? 'Actualizar y volver al inicio' : 'Consultar consumo'}
      </button>
      {error && <p role="alert">No se pudo consultar o actualizar el consumo.</p>}
      {report && t && (
        <>
          <h3>
            {report.period} UTC · {usd(t.spent)} de {usd(report.limit)}
          </h3>
          <p>
            {t.success || 0} análisis · {t.failed || 0} fallos · {t.input || 0} tokens de entrada · {t.output || 0} de
            salida
          </p>
          <p>
            Reservado en curso {usd(t.reserved)} · Estimación conservadora incluida por respuestas sin confirmar{' '}
            {usd(t.estimated)}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void load({ cents: Math.round(Number(budget) * 100) })
            }}
          >
            <label>
              Límite mensual de IA en USD{' '}
              <input
                required
                type="number"
                min="0"
                max="1000"
                step="0.01"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </label>
            <button disabled={busy || Number(budget) === report.limit / 1e6}>Guardar límite</button>
          </form>
          <p>
            El valor 0 pausa la IA. Este límite solo controla el uso de Mimuko y no modifica la facturación de Anthropic
            (Claude).
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  {['Cuenta', 'Análisis', 'Fallos', 'Entrada', 'Salida', 'Coste', 'Reserva'].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.accounts.map((r) => (
                  <tr key={r.uid}>
                    <td>{r.email || 'Cuenta sin correo'}</td>
                    <td>{r.success || 0}</td>
                    <td>{r.failed || 0}</td>
                    <td>{r.input || 0}</td>
                    <td>{r.output || 0}</td>
                    <td>{usd(r.spent)}</td>
                    <td>{usd(r.reserved)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.cursor && (
            <button disabled={busy} onClick={() => void load({ cursor: report.cursor! })}>
              Siguiente página
            </button>
          )}
        </>
      )}
    </section>
  )
}
