import { useState, useEffect } from 'react'
import { DictateField } from '../ui/DictateField'
import { blank, combine, keys, organize, sections, templates, type Fields } from './consult'
import './pro.css'

// The optional local model can assign section numbers only. Its text never enters the record.
type Model = {
  availability: () => Promise<string>
  create: () => Promise<{ prompt: (s: string) => Promise<string>; destroy: () => void }>
}
const model = (globalThis as typeof globalThis & { LanguageModel?: Model }).LanguageModel
export function Assistant({
  data,
  apply,
  reasonMax,
}: {
  data: Fields
  apply: (next: Fields) => void
  reasonMax?: number
}) {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    if (model && typeof model.availability === 'function')
      void model
        .availability()
        .then((v) => setAvailable(v === 'available'))
        .catch(() => {})
  }, [])
  const [source, setSource] = useState('')
  const [draft, setDraft] = useState(''),
    [preview, setPreview] = useState<Fields>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function classify() {
    setSource(draft)
    setError('')
    setBusy(true)
    try {
      if (!model || (await model.availability()) !== 'available') throw Error()
      const lines = draft
        .split(/\n+|(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
      const session = await model.create()
      try {
        const indexes = JSON.parse(
          await session.prompt(
            'Classify each Spanish veterinary note into 0 motivo, 1 exploración y antecedentes, 2 valoración, 3 plan y seguimiento. Return only a JSON array with one integer per note, in order. Notes: ' +
              JSON.stringify(lines),
          ),
        )
        if (
          !Array.isArray(indexes) ||
          indexes.length !== lines.length ||
          !indexes.every((i) => Number.isInteger(i) && i >= 0 && i < 4)
        )
          throw Error()
        const result = { ...blank }
        lines.forEach((s, i) => {
          const k = keys[indexes[i]]
          result[k] = [result[k], s].filter(Boolean).join('\n')
        })
        setPreview(result)
      } finally {
        session.destroy()
      }
    } catch {
      setError('IA local no disponible. Puedes ordenar el texto por encabezados.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="pro-box">
      <summary>Plantillas y borrador de consulta</summary>
      <div className="pro-actions">
        {Object.entries(templates).map(([name, labels]) => (
          <button
            type="button"
            key={name}
            disabled={busy}
            onClick={() => {
              setPreview(undefined)
              setDraft((old) =>
                [
                  old,
                  'Motivo: ' +
                    name +
                    '\nExploración: ' +
                    labels
                      .slice(0, -2)
                      .map((s) => s + ': ')
                      .join('\n') +
                    '\nPlan: ' +
                    labels
                      .slice(-2)
                      .map((s) => s + ': ')
                      .join('\n'),
                ]
                  .filter(Boolean)
                  .join('\n'),
              )
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <small>
        Escribe o dicta los apartados. Usa «Motivo:», «Exploración:», «Valoración:» y «Plan:». El texto sin
        encabezado pasa a Exploración.
      </small>
      <DictateField
        multiline
        rows={5}
        value={draft}
        maxLength={12000}
        onChange={(s) => {
          setDraft(s)
          setPreview(undefined)
        }}
        aria-label="Borrador de consulta"
      />
      <div className="pro-actions">
        <button
          type="button"
          disabled={busy || !draft.trim()}
          onClick={() => {
            setError('')
            setSource(draft)
            setPreview(organize(draft))
          }}
        >
          Ordenar por encabezados
        </button>
        {available && (
          <button type="button" disabled={busy || !draft.trim()} onClick={() => void classify()}>
            Clasificar con IA local
          </button>
        )}
      </div>
      {preview && source === draft && (
        <>
          <b>Revisa antes de incorporar</b>
          {keys.map(
            (k, i) =>
              preview[k] && (
                <p key={k} style={{ whiteSpace: 'pre-wrap' }}>
                  {sections[i]} · {preview[k]}
                </p>
              ),
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              try {
                apply(combine(data, preview, reasonMax))
                setDraft('')
                setPreview(undefined)
                setError('')
              } catch (e) {
                setError((e as Error).message)
              }
            }}
          >
            Añadir al formulario
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
