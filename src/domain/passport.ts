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
  const table = /antirr[aá]bica|rabies|contra la rabia|fabricante y nombre/i.test(text)
  const lines = text.replace(/fecha\s+de\s+colocaci[oó]n\s+o\s+lectura\s*\*?\s+del\s+transpondedor/gi,'Fecha de colocación o lectura del transpondedor')
    .split(/\r?\n/)
    .map((x) =>
      x
        .trim()
        .replace(/^\d{1,2}[.,)]\s+/, '')
        .replace(/\*/g, '')
        .replace(
          /\s*\/\s*(?:name of authori[sz]ed veterinarian|location of the transponder|date of application or reading of the transponder|date of birth|name|breed|sex|specie[s]?|colour|color|coat|date of issue|expedition date|passport number|telephone|country|surname)\b/i,
          '',
        )
        .replace(/\s*\(Color y tipo.*$/i, '')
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
    let v = s.trim()
    if (k === 'ownerPhone' && !/^\+?[0-9 ()-]{7,24}$/.test(v)) return
    if (['name', 'breed', 'color', 'issuer', 'ownerName'].includes(k) && (!/\p{L}/u.test(v) || /[{}|/<>@]/.test(v)))
      return
    if (k === 'passportNumber' && !/^[a-z]{2}[ -]*[a-z]?(?:[ -]*\d){6,12}$/i.test(v)) return
    if ((k==='product'||k==='manufacturer') && (table || /^(y |nombre |lote|fecha|batch|product|manufacturer)/i.test(v))) return
    if (k==='lot' && !/^[a-z0-9.-]{2,30}$/i.test(v)) return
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
  if(table){
    // Accept only explicit sticker labels. Never infer a product from the column heading.
    for(const line of lines){
      const label=line.match(/^(producto|vacuna|vaccine|product|fabricante|manufacturer)\s*[:：]\s*(.{4,70})$/i)
      if(!label||!/^[\p{L}\d][\p{L}\d .®+()-]*[\p{L}\d®)]$/u.test(label[2])||
        /^(?:y |nombre|lote|fecha|batch|product|manufacturer|valida)|\b(?:lot|exp|fabricante|vacuna|batch|vaccine)\b/i.test(fold(label[2])))continue
      const key=/fabricante|manufacturer/i.test(label[1])?'manufacturer':'product'
      const values=(options[key]??=[])
      if(!values.includes(label[2]))values.push(label[2])
    }
    // Page V: vaccination, valid from, valid until. Reject incomplete or ambiguous rows.
    const cells=[...text.matchAll(/(?:^|[\s|])(?:\(([123])\)|([123])[.):]?)\s*[:.-]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})(?=$|[\s|])/gm)]
    if(cells.length===3&&cells.every((c,i)=>Number(c[1]||c[2])===i+1)){
      const [given,start,end]=cells.map(c=>passportDate(c[3]))
      if(given&&start&&end&&given<=start&&start<=end){add('date',given);add('validUntil',end)}
    }
  }
  for (const line of lines) {
    const norm = fold(line)
    if (
      /^(?:[ivx]+[. ]+)?(?:datos del propietario(?:\/a)?|details of ownership|datos del titular|datos relativos al propietario|datos relativos al titular|owner details|descripcion del animal|description of animal|expedicion del pasaporte|passport expedition|datos del animal|veterinario autorizado)$/.test(
        norm,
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
      if (!k) continue
      const value = line.slice(match.index + match[0].length).trim()
      if (/^(del? |de la |[nN][º°.]|of |y apellidos|no\.)/i.test(value)) continue
      if (k === 'name' && /^(nombre|name)$/.test(prefix))
        k = section === 'owner' ? 'ownerName' : section === 'issuer' ? 'issuer' : 'name'
      pending = value ? undefined : k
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
