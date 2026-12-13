import { useState } from 'react'
import { DictateField } from '../ui/DictateField'
import { Assistant } from '../pro/Assistant'
import { blank, keys, sections, type Fields } from '../pro/consult'
export function NoteFields({ initial, booking }: { initial?: Fields; booking: boolean }) {
  const [data, set] = useState<Fields>(() =>
    initial
      ? {
          reason: initial.reason,
          findings: initial.findings,
          assessment: initial.assessment,
          plan: initial.plan,
        }
      : blank,
  )
  return (
    <>
      {!booking && <Assistant data={data} apply={set} />}
      {keys.map((k, i) =>
        !i || !booking || initial ? (
          <label key={k}>
            {sections[i]}
            <DictateField
              name={k}
              required={!i}
              multiline={!!i}
              rows={3}
              maxLength={5000}
              value={data[k]}
              onChange={(v) => set((old) => ({ ...old, [k]: v }))}
            />
          </label>
        ) : null,
      )}
    </>
  )
}

import { useEffect } from 'react'
import { whatsapp } from '../clinic/whatsapp'
export function Reminder({ phone, previous }: { phone?: string; previous?: string }) {
  const [active, setActive] = useState(false)
  useEffect(() => {
    let mounted = true
    void whatsapp('status')
      .then((s) => {
        if (mounted) setActive(s.template === 'APPROVED' && !!s.number)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [])
  if (!previous && (!active || !phone)) return null
  return (
    <label>
      <span>
        <input type="checkbox" name="remind" value={previous || phone} defaultChecked={!!previous} /> Solicitar avisos de WhatsApp al {previous || phone} cinco días antes y el día anterior a la cita. El dueño debe autorizar este teléfono en los permisos de la app.
      </span>
    </label>
  )
}
