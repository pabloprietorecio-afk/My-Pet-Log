import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { issues, type Field, type RecordRx } from './model'

// Only insert values into a blank companion-animal workbook supplied by the prescriber.
const aliases: Partial<Record<Field, string[]>> = {
  province: [
    'provincia',
    'provincia veterinario',
    'codigo ine',
    'provincia prescriptor',
    'codigo provincia',
    'provincia ine',
    'ine provincia',
    'codigo ine provincia',
    'provincia veterinario ine',
  ],
  nif: ['nif', 'nif prescriptor', 'nif veterinario', 'dni'],
  name: ['nombre', 'nombre prescriptor', 'nombre veterinario'],
  first: ['primer apellido', 'apellido 1', 'apellido 1 prescriptor', 'primer apellido prescriptor'],
  second: ['segundo apellido', 'apellido 2', 'apellido 2 prescriptor', 'segundo apellido prescriptor'],
  license: ['numero colegiado', 'numero colegiacion', 'colegiado'],
  date: ['fecha prescripcion', 'fecha'],
  cn: ['codigo nacional', 'codigo nacional medicamento'],
  species: ['especie rega', 'especie', 'codigo especie rega', 'identificador especie'],
  units: ['numero envases', 'envases'],
  number: ['numero receta', 'receta'],
  purpose: ['clase tratamiento', 'id clase tratamiento'],
  supply: ['tipo dispensacion', 'id tipo dispensacion'],
  percent: [
    'porcentaje envase total',
    'porcentaje total envases',
    'porcentaje envases total',
    'porcentaje envase',
    'porcentaje total envase',
  ],
  days: ['duracion tratamiento', 'duracion tratamiento dias', 'duracion dias'],
  other: ['codigo medicamento', 'codigo medicamento presvet', 'codigo presvet medicamento'],
}
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/n[. ]*[º°]/g, 'numero ')
    .replace(/%/g, 'porcentaje')
    .replace(/\b(de|del|en|la|los)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export function column(header: string) {
  return (Object.keys(aliases) as Field[]).find((k) => aliases[k]?.includes(norm(header)))
}
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
function xml(bytes: Uint8Array) {
  const raw = strFromU8(bytes)
  if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw Error('XML no admitido')
  const doc = new DOMParser().parseFromString(raw, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Plantilla dañada')
  return doc
}
const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS(ns, tag))
export function fillTemplate(input: Uint8Array, rows: RecordRx[]) {
  if (
    !rows.length ||
    rows.length > 500 ||
    rows.some(
      (r) =>
        r.state !== 'ready' ||
        r.data.kind !== rows[0].data.kind ||
        r.data.nif !== rows[0].data.nif ||
        Object.keys(issues(r.data)).length,
    )
  )
    throw Error('Selecciona de 1 a 500 altas pendientes de un mismo prescriptor y tipo.')
  if (input.length > 5000000) throw Error('Plantilla demasiado grande')
  let size = 0,
    count = 0
  const files = unzipSync(input, {
    filter(f) {
      if (
        ++count > 300 ||
        (size += f.originalSize) > 24000000 ||
        /\.\.\/|vbaProject|externalLinks|embeddings|activeX|^\//i.test(f.name)
      )
        throw Error('Usa una plantilla oficial sin macros ni vínculos externos.')
      return true
    },
  })
  const file = 'xl/worksheets/sheet1.xml'
  if (!files[file] || !files['xl/workbook.xml'])
    throw Error('Selecciona el XLSX original de alta de animales de compañía.')
  const workbook = xml(files['xl/workbook.xml'])
  const shared = files['xl/sharedStrings.xml']
    ? all(xml(files['xl/sharedStrings.xml']), 'si').map((i) => i.textContent ?? '')
    : []
  const doc = xml(files[file]),
    sheet = all(doc, 'sheetData')[0],
    first = all(doc, 'row')[0]
  if (
    !sheet ||
    first?.getAttribute('r') !== '1' ||
    all(doc, 'f').length ||
    all(doc, 'row')
      .slice(1)
      .some((r) => all(r, 'v').some((v) => v.textContent) || all(r, 'is').some((v) => v.textContent))
  )
    throw Error('Se necesita una plantilla de alta vacía, con cabecera en la primera fila.')
  const columns = new Map<string, Field>()
  for (const cell of all(first, 'c')) {
    const name = cell.getAttribute('t') === 's' ? shared[Number(cell.textContent)] : cell.textContent
    if (!name?.trim()) continue
    const key = column(name),
      letter = cell.getAttribute('r')?.match(/^([A-Z]+)1$/)?.[1]
    if (!key || !letter || Array.from(columns.values()).includes(key))
      throw Error('Cabecera no compatible: ' + name.slice(0, 70))
    columns.set(letter, key)
  }
  for (const key of Object.keys(aliases))
    if (
      (key !== 'other' || rows.some((r) => r.data.other)) &&
      !Array.from(columns.values()).includes(key as Field)
    )
      throw Error(
        'Falta una columna de la plantilla de animales de compañía. Comprueba que sea de alta y no de modificación.',
      )
  const templateRows = all(sheet, 'row').slice(1)
  const styles = new Map(
    all(templateRows[0] ?? first, 'c').map((c) => [
      c.getAttribute('r')?.replace(/\d+$/, ''),
      templateRows.length ? c.getAttribute('s') : null,
    ]),
  )
  const stylesDoc = files['xl/styles.xml'] ? xml(files['xl/styles.xml']) : null
  function isDateStyle(index?: string | null) {
    if (!index || !stylesDoc) return false
    const formats = all(stylesDoc, 'cellXfs')[0]
    const code = formats && all(formats, 'xf')[Number(index)]?.getAttribute('numFmtId')
    if (!code) return false
    if ([14, 15, 16, 17, 22].includes(Number(code))) return true
    const pattern =
      all(stylesDoc, 'numFmt')
        .find((f) => f.getAttribute('numFmtId') === code)
        ?.getAttribute('formatCode') || ''
    return /d/i.test(pattern) && /m/i.test(pattern) && /y/i.test(pattern)
  }
  const dates1904 = ['1', 'true'].includes(all(workbook, 'workbookPr')[0]?.getAttribute('date1904') || '')
  for (const r of templateRows) r.remove()
  rows.forEach(({ data }, index) => {
    const n = String(index + 2),
      r = doc.createElementNS(ns, 'row')
    r.setAttribute('r', n)
    sheet.append(r)
    for (const [letter, k] of columns) {
      let value = data[k]
      if (!value) continue
      const c = doc.createElementNS(ns, 'c')
      r.append(c)
      c.setAttribute('r', letter + n)
      const style = styles.get(letter)
      if (style) c.setAttribute('s', style)
      const dateStyle = k === 'date' && isDateStyle(style)
      if (k === 'date')
        value = dateStyle
          ? String(Date.parse(value + 'T00:00:00Z') / 86400000 + (dates1904 ? 24107 : 25569))
          : value.split('-').reverse().join('/')
      if (dateStyle || ['province', 'units', 'percent', 'days', 'purpose', 'supply', 'species'].includes(k)) {
        const v = doc.createElementNS(ns, 'v')
        v.textContent = String(Number(value))
        c.append(v)
      } else {
        c.setAttribute('t', 'inlineStr')
        const is = doc.createElementNS(ns, 'is'),
          t = doc.createElementNS(ns, 't')
        t.textContent = value
        is.append(t)
        c.append(is)
      }
    }
  })
  all(doc, 'dimension')[0]?.setAttribute('ref', 'A1:' + Array.from(columns.keys()).at(-1) + (rows.length + 1))
  files[file] = strToU8(new XMLSerializer().serializeToString(doc))
  return new Blob([new Uint8Array(zipSync(files))], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}
