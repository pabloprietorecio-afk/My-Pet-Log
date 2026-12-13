import type { Data } from './model'
export async function lookup(cn: string): Promise<Partial<Data>> {
  if (!/^\d{6}$/.test(cn)) throw Error('Código no válido')
  const abort = new AbortController(),
    timer = setTimeout(() => abort.abort(), 9000)
  try {
    for (const path of ['rest/vet/medicamento', 'rest/medicamento']) {
      try {
        const r = await fetch('https://cimavet.aemps.es/cimavet/' + path + '?cn=' + cn, {
          signal: abort.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
        })
        if (!r.ok) continue
        const result = await r.json()
        const card = result.resultados?.[0] ?? result
        const pack = card.presentaciones?.find((p: { cn: string }) => String(p.cn) === cn)
        if (!pack || !card.nombre) continue
        const record: Partial<Data> = { drug: card.nombre }
        if (pack.nombre) record.pack = pack.nombre
        if (pack.forma?.nombre || card.formaFarmaceutica?.nombre)
          record.form = pack.forma?.nombre || card.formaFarmaceutica.nombre
        if (card.principiosActivos?.length)
          record.ingredient = card.principiosActivos.map((p: { nombre: string }) => p.nombre).join(', ')
        return record
      } catch (e) {
        if (abort.signal.aborted) throw e
      }
    }
    throw Error('Sin coincidencia')
  } finally {
    clearTimeout(timer)
  }
}
