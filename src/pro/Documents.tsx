import { useRef, useState } from 'react'
import { shareFile } from '../platform/files'
import type { ProfessionalNote } from '../data/professional'
import { pdfSafe } from '../report/pdfText'
import './pro.css'

function Ink({ onChange }: { onChange: (s: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  return (
    <>
      <canvas
        aria-label="Firma manuscrita"
        ref={ref}
        width={760}
        height={208}
        onPointerDown={(e) => {
          const el = e.currentTarget,
            ctx = el.getContext('2d')!,
            r = el.getBoundingClientRect()
          el.setPointerCapture(e.pointerId)
          ctx.beginPath()
          ctx.moveTo(((e.clientX - r.left) * 760) / r.width, ((e.clientY - r.top) * 208) / r.height)
        }}
        onPointerMove={(e) => {
          const el = e.currentTarget
          if (!el.hasPointerCapture(e.pointerId)) return
          const ctx = el.getContext('2d')!,
            r = el.getBoundingClientRect()
          ctx.strokeStyle = '#163a52'
          ctx.lineWidth = 3
          ctx.lineTo(((e.clientX - r.left) * 760) / r.width, ((e.clientY - r.top) * 208) / r.height)
          ctx.stroke()
          onChange(el.toDataURL())
        }}
      />
      <button
        type="button"
        onClick={() => {
          ref.current?.getContext('2d')?.clearRect(0, 0, 760, 208)
          onChange('')
        }}
      >
        Borrar firma
      </button>
    </>
  )
}
export function Documents({
  patient,
  note,
  uid,
}: {
  patient: string
  note?: ProfessionalNote
  uid?: string
}) {
  const [logo, setLogo] = useState(''),
    [signature, setSignature] = useState(''),
    [person, setPerson] = useState(''),
    [body, setBody] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    setError('')
    try {
      let pdf: Blob
      if (note) {
        const { notePdf } = await import('../report/clinicalNote')
        pdf = notePdf(patient, note, uid ? { uid } : undefined, { logo, signature })
      } else {
        if (/[^\x20-\xff\r\n\t]/.test(patient + body + person)) {
          setError('Hay caracteres incompatibles con el PDF. Revísalos antes de firmar de nuevo.')
          return
        }
        const { jsPDF } = await import('jspdf')
        const doc = new jsPDF()
        doc.setFontSize(18)
        doc.text('Consentimiento informado', 17, 22)
        doc.setFontSize(11)
        let y = 34
        for (const block of [
          'Paciente · ' + patient,
          'Firmante · ' + person,
          new Date().toLocaleString('es'),
          body,
        ]) {
          for (const line of doc.splitTextToSize(pdfSafe(block), 174)) {
            if (y > 274) {
              doc.addPage()
              y = 20
            }
            doc.text(line, 17, y)
            y += 6
          }
          y += 3
        }
        if (y > 238) {
          doc.addPage()
          y = 20
        }
        doc.text('Firma manuscrita · ' + pdfSafe(person), 17, y, { maxWidth: 174 })
        doc.addImage(signature, 'PNG', 17, y + 14, 95, 26)
        pdf = doc.output('blob')
      }
      await shareFile(
        pdf,
        'Mimuko-' + (note ? 'informe' : 'consentimiento') + '-' + Date.now() + '.pdf',
        'Documento de ' + patient,
      )
    } catch {
      setError('No se pudo preparar o compartir el PDF.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="pro-box">
      <summary>{note ? 'PDF con logo y firma' : 'Consentimiento informado'}</summary>
      {note ? (
        <>
          <small>
            Exporta la versión guardada de la consulta. Guarda primero los cambios. Firma del profesional
            opcional.
          </small>
          <label>
            Logo de la clínica
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                setLogo('')
                setError('')
                if (!file) return
                try {
                  if (file.size > 4000000 || !['image/png', 'image/jpeg'].includes(file.type)) throw Error()
                  const image = await createImageBitmap(file),
                    canvas = document.createElement('canvas')
                  canvas.width = 400
                  canvas.height = 120
                  const ratio = Math.min(400 / image.width, 120 / image.height)
                  canvas
                    .getContext('2d')!
                    .drawImage(image, 400 - image.width * ratio, 0, image.width * ratio, image.height * ratio)
                  image.close()
                  setLogo(canvas.toDataURL())
                } catch {
                  setError('Selecciona un PNG o JPEG de hasta 4 MB.')
                }
              }}
            />
          </label>
          {logo && <img src={logo} width="160" alt="Logo seleccionado" />}
        </>
      ) : (
        <>
          <p>{patient}</p>
          <label>
            Centro, profesional, procedimiento, riesgos, alternativas y autorización
            <textarea
              maxLength={12000}
              rows={6}
              disabled={!!signature}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <label>
            Nombre del firmante
            <input
              disabled={!!signature}
              maxLength={90}
              value={person}
              onChange={(e) => setPerson(e.target.value)}
            />
          </label>
        </>
      )}
      <small>
        Firma sobre la pantalla. La imagen se incluye en el PDF sin verificar la identidad del firmante.
        Guarda una copia antes de cerrar.
      </small>
      <Ink onChange={setSignature} />
      <button
        type="button"
        disabled={busy || (!note && (!body.trim() || !person.trim() || !signature))}
        onClick={() => void save()}
      >
        Exportar PDF
      </button>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
