import type { HealthItem, Pet } from './types'
import { newId } from './ids'
import { toLocalDate } from './time'

export const labels = {
  name: 'Nombre',
  species: 'Especie',
  breed: 'Raza',
  sex: 'Sexo',
  birthDate: 'Nacimiento',
  microchip: 'Microchip',
  chipDate: 'Fecha del chip',
  chipSite: 'Lugar de implantación',
  color: 'Color',
  passportNumber: 'N.º de pasaporte',
  issueDate: 'Expedición',
  country: 'País de expedición',
  ownerName: 'Titular',
  ownerPhone: 'Teléfono del titular',
  issuer: 'Veterinario emisor',
  registration: 'Colegiado',
  product: 'Producto o vacuna',
  lot: 'Lote',
  manufacturer: 'Fabricante',
  date: 'Administración',
  nextDate: 'Próxima dosis',
  validUntil: 'Válida hasta',
}
export type Key = keyof typeof labels
export type Values = Partial<Record<Key, string>>
export type Passport = Omit<
  Values,
  | 'name'
  | 'species'
  | 'breed'
  | 'sex'
  | 'birthDate'
  | 'ownerName'
  | 'ownerPhone'
  | 'product'
  | 'lot'
  | 'manufacturer'
  | 'date'
  | 'nextDate'
  | 'validUntil'
>
export type Entry = Omit<HealthItem, 'id' | 'createdAt' | 'updatedAt' | 'petId'>
export type Scan = { pet: Partial<Pet>; entries: Entry[] }
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
const patterns: Record<Key, RegExp> = {
  name: /^(?:nombre(?: del animal| de la mascota)?|name)$/,
  species: /^(especie|species)$/,
  breed: /^(raza|breed)$/,
  sex: /^(sexo|sex)$/,
  birthDate: /^(fecha de nacimiento|nacimiento|date of birth|dob)$/,
  microchip:
    /^(?:codigo (?:alfanumerico )?del? |numero del? |n[.º° ]* de )?(?:microchip|transpondedor|transponder|chip)(?: no\.?)?$/,
  chipSite:
    /^(ubicacion del transpondedor|lugar de implantacion|location of transponder|localizacion del transpondedor)$/,
  chipDate: /^(fecha de colocacion o lectura del transpondedor|fecha de implantacion|date of implantation)$/,
  color: /^(color|colour|capa|pelaje)$/,
  passportNumber: /^(?:(?:numero de |n[.º° ]*(?:de )?)?pasaporte|passport)(?: no\.?| n[.º° ]*| number)?$/,
  issueDate: /^(fecha de expedicion|date of issue)$/,
  country: /^(pais de expedicion|issuing country)$/,
  ownerName: /^(propietario|titular|owner|nombre del propietario|nombre del titular)$/,
  ownerPhone: /^(telefono del (?:propietario|titular)|owner phone)$/,
  issuer: /^(nombre veterinario autorizado|veterinario autorizado|veterinario emisor|authorised veterinarian)$/,
  registration: /^(colegiado|numero de colegiado|n[.º° ]* de colegiado)$/,
  product: /^(producto|vacuna|vaccine|product|nombre de la vacuna)$/,
  lot: /^(lot|lote|batch|batch number|numero de lote)$/,
  manufacturer: /^(fabricante|manufacturer)$/,
  date: /^(fecha (?:de )?(?:vacunacion|administracion|desparasitacion)|date of vaccination|administrado el)$/,
  validUntil: /^(valida hasta(?: el)?|valid until)$/,
  nextDate: /^(proxima dosis|proxima vacunacion|next dose|next vaccination)$/,
}
export function passportDate(s: string) {
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)
  const v = m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : s
  return /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v)
    ? v
    : ''
}
const keys = Object.keys(labels) as Key[]
export const isDate = (k: Key) => k === 'date' || k === 'validUntil' || k.endsWith('Date')
export function parsePassport(text: string) {
  const options: Partial<Record<Key, string[]>> = {}
  const table =
    /antirr[aá]bica|rabies|contra la rabia|fabricante y nombre/i.test(text) ||
    (/v[aá]lida desde/i.test(text) && /v[aá]lida hasta/i.test(text)) ||
    (/valid from/i.test(text) && /valid until/i.test(text))
  const lines = text.replace(/fecha\s+de\s+colocaci[oó]n\s+o\s+lectura\s*\*?\s+del\s+transpondedor/gi,'Fecha de colocación o lectura del transpondedor')
    .split(/\r?\n/)
    .map((x) =>
      x
        .trim()
        .replace(/^\d{1,2}[.,)](?:\s+|(?=\p{L}))/u, '')
        .replace(/\*/g, '')
        .replace(
          /\s*\/\s*(?:name of authori[sz]ed veterinarian|location of the transponder|date of application or reading of the transponder|date of birth|name|breed|sex|specie[s]?|colour|color|coat|date of issue|expedition date|passport (?:number|no\.?)|telephone|country|surname)\b/i,
          '',
        )
        .replace(/\s*\(Color y tipo[^)]*\)/i, '')
        .replace(/\.{2,}/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
  const header = fold(text)
  let section = /details of ownership|datos del propietario|apellidos *\//.test(header)
      ? 'owner'
      : /passport expedition|expedicion del pasaporte|veterinario autorizado/.test(header)
        ? 'issuer'
        : '',
    pending: Key | undefined
  function add(k: Key, s: string) {
    let v = s.replace(/^[:：]\s*/, '').trim()
    if (isDate(k)) v = v.replace(/\s*([./-])\s*/g, '$1')
    if (k === 'ownerPhone' && !/^\+?[0-9 ()-]{7,24}$/.test(v)) return
    if (['name', 'breed', 'color', 'issuer', 'ownerName'].includes(k) && (!/\p{L}/u.test(v) || /[{}|/<>@]/.test(v)))
      return
    if (k === 'passportNumber' && !/^[a-z]{2}[ -]*[a-z]?(?:[ -]*\d){6,12}$/i.test(v)) return
    if ((k==='product'||k==='manufacturer') && (table || /^(y |nombre |lote|fecha|batch|product|manufacturer)/i.test(v))) return
    if (k==='lot' && (!/^[a-z0-9.-]{2,30}$/i.test(v) || !/\d/.test(v))) return
    if (k === 'microchip') v = v.replace(/[ -]/g, '')
    if (isDate(k)) {
      // Only a date explicitly labelled as vaccination/validity can use a short year.
      if (k === 'date' || k === 'validUntil')
        v = v.replace(/^(\d{1,2}[./-]\d{1,2}[./-])(\d{2})$/, (_, prefix, yy) => prefix + '20' + yy)
      v = passportDate(v)
    }
    if (k === 'species')
      v =
        (
          {
            dog: 'dog',
            perro: 'dog',
            canina: 'dog',
            canino: 'dog',
            gato: 'cat',
            cat: 'cat',
            felina: 'cat',
            felino: 'cat',
            conejo: 'rabbit',
            rabbit: 'rabbit',
            ave: 'bird',
            reptil: 'reptile',
            hamster: 'rodent',
          } as Record<string, string>
        )[fold(v)] || ''
    if (k === 'sex') v = /^(hembra|female|f)$/.test(fold(v)) ? 'female' : /^(macho|male|m)$/.test(fold(v)) ? 'male' : ''
    if (!v || v.length > 120 || (k === 'microchip' && !/^\d{15}$/.test(v))) return
    const list = (options[k] ??= [])
    if (!list.includes(v)) list.push(v)
  }
  if (table) {
    // Page V is a column layout: OCR order does not pair a heading with the
    // next line, so only same-line labels, a recognisable sticker and the
    // numbered/loose date cells below are trusted. Anything ambiguous is
    // left empty for the user to complete by hand.
    const push = (k: Key, v: string) => {
      const list = (options[k] ??= [])
      if (!list.includes(v)) list.push(v)
    }
    // Explicit sticker labels, on the same line or with the value below.
    lines.forEach((line, i) => {
      const label = line.match(/^(producto|vacuna|vaccine|product|fabricante|manufacturer)\s*[:：]\s*(.*)$/i)
      if (!label) return
      const value = (label[2] || lines[i + 1] || '').trim()
      if (
        value.length < 4 ||
        value.length > 70 ||
        !/^[\p{L}\d][\p{L}\d .®+/()-]*[\p{L}\d®)]$/u.test(value) ||
        /^\d+(?:[.,]\d+)?\s*ml$/i.test(value) ||
        /^\d{1,2}[./-]\d/.test(value) ||
        /^(?:y |nombre|lote|fecha|batch|product|manufacturer|valida)|\b(?:lot|exp|fabricante|vacuna|batch|vaccine)\b/i.test(
          fold(value),
        )
      )
        return
      push(/fabricante|manufacturer/i.test(label[1]) ? 'manufacturer' : 'product', value)
    })
    // Sticker signals. The printed expiry (MM/YYYY) only proves a sticker is
    // present: it is the product's shelf life, not the vaccination validity,
    // so it is never mapped to validUntil.
    const expiryAt = lines.map(
      (line) =>
        /(^|[^\d/.-])(?:0[1-9]|1[0-2])[./-]20\d{2}(?![./-]?\d)/.test(line) ||
        /\b(?:exp|cad|caducidad|expiry|vencimiento)\b\.?\s*[: ]?\s*(?:0[1-9]|1[0-2])[./-](?:20\d{2}|\d{2})\b/i.test(line),
    )
    const doseAt = lines.map((line) => /\b\d+(?:[.,]\d+)?\s*ml\b/i.test(line))
    const lotAt = lines.map(() => false)
    lines.forEach((line, i) => {
      const labelled = line.match(
        /\b(?:lot|lote|batch(?:\s+(?:no\.?|number|n[ºo.]))?|n[ºo.]?\s*(?:de\s+)?lote|numero de lote|número de lote)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9.-]{1,29})\b/i,
      )
      if (labelled && /\d/.test(labelled[1]) && !/^(number|numero|fecha|valida|producto|fabricante)$/i.test(labelled[1])) {
        add('lot', labelled[1].replace(/[.-]+$/, ''))
        lotAt[i] = true
        return
      }
      // A lot label alone with the code on the next line.
      const next = lines[i + 1] || ''
      if (
        /^(?:lot|lote|batch|numero de lote|número de lote|n[ºo.]?\s*(?:de\s+)?lote)\s*[:#]?$/i.test(line) &&
        /^[A-Za-z0-9][A-Za-z0-9.-]{1,29}$/.test(next) &&
        /\d/.test(next)
      ) {
        add('lot', next)
        lotAt[i + 1] = true
      }
    })
    if (!options.lot?.length) {
      // An unlabelled batch code is only trusted next to the sticker expiry,
      // and only when a single alphanumeric code (letters and digits) fits.
      const codes = new Map<string, number>()
      lines.forEach((_line, i) => {
        if (!expiryAt[i]) return
        for (const j of [i - 1, i, i + 1]) {
          const near = (lines[j] || '')
            .replace(/\b(?:exp|cad|caducidad|expiry|vencimiento)\b\.?\s*[: ]?\s*(?:0[1-9]|1[0-2])[./-](?:20\d{2}|\d{2})/gi, ' ')
            .replace(/(^|\s)(?:0[1-9]|1[0-2])[./-]20\d{2}\b/g, ' ')
            .replace(/\b\d+(?:[.,]\d+)?\s*ml\b/gi, ' ')
            .trim()
          if (j !== i && !/^[A-Za-z0-9][A-Za-z0-9.-]{4,19}$/.test(near)) continue
          for (const token of near.split(/\s+/)) {
            const code = token.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.-]+$/g, '')
            if (/^(?=.*[A-Za-z])(?=(?:.*\d){2})[A-Za-z0-9][A-Za-z0-9.-]{4,19}$/.test(code)) codes.set(code, j)
          }
        }
      })
      if (codes.size === 1) {
        const [[code, at]] = [...codes]
        add('lot', code)
        lotAt[at] = true
      }
    }
    // Known manufacturers, longest phrase first so "MSD Animal Health" wins
    // over "MSD" on the same line. Several different brands = ambiguous.
    const brands: [string, string][] = [
      ['msd animal health', 'MSD Animal Health'],
      ['merck animal health', 'Merck Animal Health'],
      ['boehringer ingelheim', 'Boehringer Ingelheim'],
      ['laboratorios ovejero', 'Laboratorios Ovejero'],
      ['zoetis', 'Zoetis'],
      ['virbac', 'Virbac'],
      ['elanco', 'Elanco'],
      ['hipra', 'Hipra'],
      ['bioveta', 'Bioveta'],
      ['dechra', 'Dechra'],
      ['intervet', 'Intervet'],
      ['vetoquinol', 'Vétoquinol'],
      ['norbrook', 'Norbrook'],
      ['chanelle', 'Chanelle'],
      ['vetpharma', 'Vetpharma'],
      ['novartis', 'Novartis'],
      ['pfizer', 'Pfizer'],
      ['bayer', 'Bayer'],
      ['calier', 'Calier'],
      ['fatro', 'Fatro'],
      ['syva', 'Syva'],
      ['ceva', 'Ceva'],
      ['msd', 'MSD'],
      ['merck', 'Merck'],
    ]
    const brandAt = lines.map(() => false)
    const foundBrands = new Set<string>()
    lines.forEach((line, i) => {
      const brand = brands.find(([phrase]) => new RegExp(`\\b${phrase.replace(/ /g, '\\s+')}\\b`).test(fold(line)))
      if (brand) {
        foundBrands.add(brand[1])
        brandAt[i] = true
      }
    })
    if (!options.manufacturer?.length && foundBrands.size === 1) push('manufacturer', [...foundBrands][0])
    const signalAt = lines.map((_, i) => expiryAt[i] || doseAt[i] || lotAt[i] || brandAt[i])
    const nearSignal = (i: number) => signalAt.some((signal, j) => signal && Math.abs(i - j) <= 4)
    // Product: a recognisable commercial line, never a column heading, the
    // stamp or a descriptive subtitle. A known rabies product or a brand in
    // capitals next to "Rabies/Rabia" stands alone; any other capitalised
    // brand needs sticker signals beside it. A tie is left empty.
    const heading =
      /\b(vacunacion|vaccination|fabricante|manufacturer|producto|product|lote|batch|fecha|date|valida|valid|veterinario|veterinaria|clinica|hospital|colegiado|sello|firma|signature|stamp|pasaporte|passport|descripcion|titular|propietario|telefono|direccion|suspension|inyectable|inactivada|inactivated|antirrabica|antirrabico|vacuna|vaccine|dosis|dose|nombre|name|uso veterinario|veterinary use)\b/
    const stripBrand = (value: string) => {
      const words = value.split(/\s+/)
      for (const [phrase] of brands) {
        const parts = phrase.split(' ')
        if (words.length <= parts.length) continue
        if (parts.every((part, i) => fold(words[i]) === part)) return words.slice(parts.length).join(' ')
        if (parts.every((part, i) => fold(words[words.length - parts.length + i]) === part))
          return words.slice(0, -parts.length).join(' ')
      }
      return brands.some(([phrase]) => fold(value) === phrase) ? '' : value
    }
    let productAt = -1
    if (!options.product?.length) {
      const candidates: { value: string; at: number; score: number }[] = []
      lines.forEach((line, i) => {
        if (line.includes(':') || heading.test(fold(line))) return
        const value = stripBrand(
          line
            .replace(/\b(?:lot|lote|batch)\s*[:#]?\s*[A-Za-z0-9.-]+.*$/i, '')
            .replace(
              /(^|\s)(?:exp|cad|caducidad|expiry|vencimiento)?\b\.?\s*[: ]?\s*(?:0[1-9]|1[0-2])[./-](?:20\d{2}|\d{2})\b.*$/i,
              '',
            )
            .replace(/\b\d+(?:[.,]\d+)?\s*ml\b.*$/i, '')
            .replace(/®/g, '')
            .replace(/[\s.,;:]+$/, '')
            .trim(),
        )
        const words = value.split(/[\s/]+/).filter(Boolean)
        if (
          value.length < 3 ||
          value.length > 60 ||
          words.length > 5 ||
          !/^[\p{L}\d][\p{L}\d .+/()-]*$/u.test(value) ||
          /\d{4,}/.test(value) ||
          /\d{1,2}[./-]\d/.test(value) ||
          words.every((word) => /^(rabies|rabia|r|mono|plus)$/i.test(word))
        )
          return
        const folded = fold(value)
        const known =
          /\b(versiguard|rabisin|nobivac|eurican|defensor|imrab|rabivac|rabigen|biocan|canigen|feligen|purevax|vanguard|rabvac|rabimun|rabdomun)\b/.test(
            folded,
          )
        const capitalised = words.some((word) => /^\p{Lu}{3,}$/u.test(word.replace(/[^\p{L}]/gu, '')))
        const rabiesBrand =
          /\b(rabies|rabia)\b/.test(folded) &&
          words.some((word) => /^\p{Lu}{3,}$/u.test(word) && !/^(rabies|rabia)$/i.test(word))
        const score = known || rabiesBrand ? 3 : capitalised && nearSignal(i) ? 2 : 0
        if (score) candidates.push({ value, at: i, score })
      })
      const best = Math.max(0, ...candidates.map((candidate) => candidate.score))
      const winners = candidates.filter((candidate) => candidate.score === best)
      if (best && new Set(winners.map((winner) => fold(winner.value))).size === 1) {
        push('product', winners[0].value)
        productAt = winners[0].at
      }
    } else {
      productAt = lines.findIndex((line) => options.product?.some((value) => line.includes(value)))
    }
    // Unknown manufacturer: only a short title/lower-case line directly
    // beside the product (skipping dose/expiry/lot lines) on a sticker with
    // lot, expiry or dose signals. Never guessed from the product name.
    if (!options.manufacturer?.length && !foundBrands.size && productAt >= 0 && nearSignal(productAt)) {
      const neighbours: string[] = []
      for (const direction of [-1, 1]) {
        for (let step = 1; step <= 2; step++) {
          const at = productAt + direction * step
          const line = lines[at]
          if (!line) break
          const filler = doseAt[at] || expiryAt[at] || lotAt[at] || /^[A-Za-z0-9][A-Za-z0-9.-]{4,19}$/.test(line)
          if (filler) continue
          neighbours.push(line)
          break
        }
      }
      const plausible = neighbours.filter((line) => {
        const words = line.split(/\s+/)
        return (
          line.length >= 3 &&
          line.length <= 35 &&
          words.length <= 3 &&
          /^[\p{L}][\p{L} .&-]*[\p{L}.]$/u.test(line) &&
          /[a-zà-ÿ]/.test(line) &&
          !heading.test(fold(line)) &&
          !/\b(rabies|rabia)\b/.test(fold(line))
        )
      })
      if (new Set(plausible.map(fold)).size === 1) push('manufacturer', plausible[0])
    }
    // Dates. Page V cells: 1 vaccination, 2 valid from, 3 valid until.
    // Numbered cells keep their meaning (2 alone is never validUntil);
    // loose dates are only paired when the gap is a plausible validity
    // (6 months to 5 years), which also rejects a lone valid-from date
    // a few weeks after vaccination. Anything else stays empty.
    const expand = (s: string) =>
      passportDate(s.replace(/^(\d{1,2}[./-]\d{1,2}[./-])(\d{2})$/, (_, prefix, yy) => prefix + '20' + yy))
    const gap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
    const plausibleValidity = (from: string, to: string) => gap(from, to) >= 180 && gap(from, to) <= 1827
    // The cell number needs a separator after it, otherwise the day of a
    // loose date ("12/05/25") would be split into cell 1 and "2/05/25".
    const cells = [
      ...text.matchAll(
        /(?:^|[\s|])(?:\(([123])\)|([123])(?:[.):]|\s))\s*[:.-]?\s*(\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2}))(?=$|[\s|,;])/gm,
      ),
    ]
    if (cells.length) {
      const byCell = new Map<number, string[]>()
      let invalid = false
      for (const cell of cells) {
        const date = expand(cell[3])
        if (!date) invalid = true
        else {
          const list = byCell.get(Number(cell[1] || cell[2])) ?? []
          if (!list.includes(date)) list.push(date)
          byCell.set(Number(cell[1] || cell[2]), list)
        }
      }
      const single = (n: number) => (byCell.get(n)?.length === 1 ? byCell.get(n)![0] : '')
      const [given, start, end] = [single(1), single(2), single(3)]
      const ambiguous = invalid || [...byCell.values()].some((list) => list.length > 1)
      if (!ambiguous) {
        if (given && start && end) {
          if (given <= start && start <= end && gap(given, end) > 0 && gap(given, end) <= 1827) {
            add('date', given)
            add('validUntil', end)
          }
        } else if (given && end) {
          if (gap(given, end) > 0 && gap(given, end) <= 1827) {
            add('date', given)
            add('validUntil', end)
          }
        } else if (given && start) {
          if (gap(given, start) >= 0 && gap(given, start) <= 92) add('date', given)
        } else if (start && end) {
          if (gap(start, end) > 0 && gap(start, end) <= 1827) add('validUntil', end)
        } else if (given) add('date', given)
        else if (end) add('validUntil', end)
      }
    } else {
      // Labelled dates keep their meaning and leave the loose pool: a
      // "válida desde" date is never the vaccination date, and the product
      // expiry (full date or MM/YYYY, labelled or after "fecha de
      // caducidad") is never the vaccination validity.
      const loose: string[] = []
      let invalid = false
      const labelled = { given: '', start: '', end: '' }
      const dateOnly = /^\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2})$/
      const labelOnly = /^(?:fecha (?:de )?(?:vacunacion|administracion)|date of vaccination|administrado el|valida (?:desde|hasta)(?: el)?|valid (?:from|until)|(?:fecha de )?caducidad(?: del producto)?|cad|exp|expiry|expiration date|vencimiento)[.: -]*$/
      const labelledToken = /\b(fecha (?:de )?(?:vacunacion|administracion)|date of vaccination|administrado el|valida (?:desde|hasta)(?: el)?|valid (?:from|until)|(?:fecha de )?caducidad(?: del producto)?|cad|exp|expiry|expiration date|vencimiento)\b[.: -]*(\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2}))\b/g
      const normalized = lines.map(fold)
      for (let i = 0; i < normalized.length; i++) {
        let line = normalized[i]
        if (/\b(nacimiento|birth|expedicion|issue|transpondedor|microchip|chip)\b/.test(line)) continue
        // A series of column titles followed by several dates is a table,
        // not a value belonging to the last title.
        if (labelOnly.test(line) && dateOnly.test(normalized[i + 1] ?? '') &&
            !(labelOnly.test(normalized[i - 1] ?? '') && dateOnly.test(normalized[i + 2] ?? ''))) {
          line += ' ' + normalized[++i]
        }
        const cleaned = line.replace(labelledToken, (_, label: string, raw: string) => {
          if (/caducidad|^cad$|^exp|vencimiento/.test(label)) return ' '
          const key = /desde|from/.test(label) ? 'start' : /hasta|until/.test(label) ? 'end' : 'given'
          const date = expand(raw)
          if (!date || (labelled[key] && labelled[key] !== date)) invalid = true
          else labelled[key] = date
          return ' '
        })
        for (const token of cleaned.matchAll(/\b(\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2}))\b/g)) {
          const date = expand(token[1])
          if (!date) invalid = true
          else if (!loose.includes(date)) loose.push(date)
        }
      }
      const {given,start,end} = labelled
      if (!invalid && (given || start || end)) {
        if ((!given || !end || given < end) && (!given || !start || given <= start) && (!start || !end || start <= end)) {
          if (given) add('date', given)
          if (end) add('validUntil', end)
        }
      } else if (!invalid && loose.length === 2 && plausibleValidity(loose[0], loose[1])) {
        add('date', loose[0])
        add('validUntil', loose[1])
      } else if (
        !invalid &&
        loose.length === 3 &&
        loose[0] <= loose[1] &&
        loose[1] <= loose[2] &&
        gap(loose[0], loose[1]) <= 92 &&
        plausibleValidity(loose[0], loose[2])
      ) {
        add('date', loose[0])
        add('validUntil', loose[2])
      }
    }
  }
  for (const line of lines) {
    const norm = fold(line)
    const sectionTitle = norm.split(/\s*\/\s*(?=(?:[ivx]+[. ]+)?(?:details of ownership|description of (?:the )?animal|passport expedition))/)[0]
    if (
      /^(?:[ivx]+[. ]+)?(?:datos del propietario(?:\/a)?|details of ownership|datos del titular|datos relativos al propietario|datos relativos al titular|owner details|descripcion del animal|description of (?:the )?animal|expedicion del pasaporte|passport expedition|datos del animal|veterinario autorizado)$/.test(
        sectionTitle,
      )
    ) {
      section = /propietario|titular|owner/.test(norm) ? 'owner' : /animal/.test(norm) ? 'animal' : 'issuer'
      pending = undefined
      continue
    }
    if (
      /^(apellidos|direccion|localidad|d\.?n\.?i|firma|codigo postal|cod\. postal|sello|fotografia|cualquier caracteristica|email|veterinario autorizado|fecha de caducidad|valida desde)\b/.test(
        norm,
      )
    ) {
      pending = undefined
      continue
    }
    if (section === 'owner' && /^telefono\b/.test(norm)) {
      const phone = line.replace(/^telefono[: ]*/i, '').replace(/^teléfono[: ]*/i, '')
      if (!phone) pending = 'ownerPhone'
      else {
        pending = undefined
        add('ownerPhone', phone)
      }
      continue
    }
    if (section === 'issuer' && /^pais\b/.test(norm)) {
      const country = line.replace(/^pa[ií]s[: ]*/i, '')
      if (!country) pending = 'country'
      else {
        pending = undefined
        add('country', country)
      }
      continue
    }
    if (/^(telefono|pais)\b/.test(norm)) {
      pending = undefined
      continue
    }
    let found = false
    for (const match of [...line.matchAll(/\s*[:：]\s*|\s+|$/g)].reverse()) {
      const prefix = fold(line.slice(0, match.index))
      let k = keys.find((key) => patterns[key].test(prefix))
      // Page V dates have already been checked together. Do not recover
      // rejected values one field at a time in the general parser.
      if (!k || (table && (k === 'date' || k === 'validUntil'))) continue
      const value = line.slice(match.index + match[0].length).trim()
      if (/^(del? |de la |[nN][º°.]|of |y apellidos|no\.)/i.test(value)) continue
      if (k === 'name' && /^(nombre|name)$/.test(prefix))
        k = section === 'owner' ? 'ownerName' : section === 'issuer' ? 'issuer' : 'name'
      // On page V a bare heading is a column title, not a label for the
      // next OCR line, so it must not capture the sticker or a date cell.
      pending = value || table ? undefined : k
      if (value) add(k, value)
      found = true
      break
    }
    if (!found && pending) {
      add(pending, line)
      pending = undefined
    }
    if (/^(?:\d[ -]?){15}$/.test(line)) add('microchip', line)
    if (/^ES[ -]*[A-Z]?(?:[ -]*\d){6,12}$/i.test(line)) add('passportNumber', line)
  }
  if (options.date?.length === 1 && options.validUntil?.length === 1 && options.validUntil[0] <= options.date[0]) {
    delete options.date
    delete options.validUntil
  }
  return options
}

export function importEntries(petId: string, existing: HealthItem[], entries: Entry[], now = new Date().toISOString()) {
  const rows: HealthItem[] = []
  for (const e of entries) {
    if (
      [...existing, ...rows].some(
        (h) =>
          !h.deletedAt &&
          h.petId === petId &&
          h.kind === e.kind &&
          (e.attachment
            ? h.attachment?.data === e.attachment.data
            : h.completedAt && h.date === e.date && fold(h.title) === fold(e.title)),
      )
    )
      continue
    rows.push({ ...e, id: newId(), petId, createdAt: now, updatedAt: now })
  }
  return rows
}
export const today = () => toLocalDate(new Date())
