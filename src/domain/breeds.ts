import type { Species } from './types'
import { dogs } from './dogBreeds'

// Cada línea contiene una etiqueta y sus alias. Nunca se valida el texto libre contra este índice.
const catalog: Record<Species, string> = {
  dog: dogs,
  cat: `
Abisinio
American bobtail
American curl
American shorthair|Americano de pelo corto
American wirehair
Angora turco
Australian mist
Azul ruso|Russian blue
Balinés
Bengalí|Bengal|Bengala
Birmano|Sagrado de Birmania
Bombay
Bosque de Noruega|Norwegian forest cat|Bosque noruego
British shorthair|Británico de pelo corto
British longhair|Británico de pelo largo
Burmés
Burmilla
Cartujo|Chartreux
Chausie
Colorpoint shorthair
Cornish rex
Cymric
Devon rex
Don sphynx|Donskoy
Egipcio mau|Mau egipcio
Esfinge|Sphynx|Gato sin pelo
Europeo común|Común europeo|Europeo de pelo corto|Gato común
Exótico de pelo corto|Exotic shorthair
Habana brown
Himalayo
Bobtail japonés
Khao manee
Korat
Bobtail de las Kuriles
LaPerm
Lykoi
Maine coon
Manx
Munchkin
Nebelung
Neva masquerade
Ocicat
Oriental de pelo corto
Oriental de pelo largo
Persa
Peterbald
Pixie bob
Ragamuffin
Ragdoll
Savannah
Scottish fold
Scottish straight
Selkirk rex
Siamés
Siberiano
Singapura
Snowshoe
Somalí
Sokoke
Thai|Siamés tradicional
Tonkinés
Toyger
Van turco
Doméstico de pelo corto
Doméstico de pelo largo`,
  rabbit: `
Angora inglés
Angora francés
Angora gigante
Angora satén
Arlequín
Azul de Viena
Belier|Bélier francés|French lop
Belier inglés|English lop
Belier holandés|Holland lop
Belier miniatura|Mini lop
Blanco de Hotot
Cabeza de león|Lionhead
Californiano
Champagne d'argent
Chinchilla estándar
Chinchilla gigante
Enano de los Países Bajos|Enano holandés|Netherland dwarf
Enano de Hotot
Enano Teddy
Enano de color
Fuzzy lop americano
Gigante de Flandes|Gigante flamenco
Gigante español
Gigante continental
Habana
Himalayo
Holandés|Dutch
Jersey wooly
Liebre belga
Mariposa inglés
Mini rex
Nueva Zelanda
Plateado
Polaco
Rex
Satén
Tan`,
  rodent: `
Hámster sirio|Hámster dorado
Hámster ruso|Hámster de invierno
Hámster de Campbell
Hámster de Roborovski
Hámster chino
Cobaya americana|Cuy americano
Cobaya abisinia
Cobaya peruana
Cobaya coronet
Cobaya skinny
Cobaya teddy
Cobaya rex
Cobaya sheltie
Cobaya texel
Cobaya crestada
Chinchilla de cola larga
Chinchilla de cola corta
Rata dumbo
Rata doméstica
Rata rex
Ratón doméstico
Jerbo de Mongolia
Degú
Ardilla coreana`,
  bird: `
Canario|Canario doméstico
Canario timbrado español
Canario gloster
Canario de color
Canario roller
Canario malinois
Periquito australiano
Periquito inglés
Ninfa|Carolina|Cockatiel
Agapornis roseicollis|Inseparable de Namibia
Agapornis personatus
Agapornis fischeri
Cotorra argentina
Cotorra de Kramer
Cotorra del sol
Diamante mandarín
Diamante de Gould
Isabelita del Japón
Jilguero
Loro gris africano|Yaco
Loro eclectus
Amazona de frente azul
Cacatúa blanca
Cacatúa galah
Cacatúa de cresta amarilla
Guacamayo azul y amarillo
Guacamayo rojo
Guacamayo jacinto
Pionus
Pyrrhura molinae
Paloma mensajera
Tórtola diamante
Gallina sedosa del Japón
Gallina castellana negra
Gallina Brahma
Gallina Sussex
Gallina Leghorn
Pato mandarín
Pato Pekín
Codorniz japonesa`,
  reptile: `
Serpiente del maíz|Pantherophis guttatus
Pitón real|Pitón bola|Python regius
Pitón birmana
Pitón reticulada
Pitón verde arborícola
Boa constrictora|Boa constrictor
Boa arcoíris
Serpiente rey de California
Serpiente de leche
Serpiente del rey mexicana
Serpiente de hocico de cerdo|Heterodon nasicus
Culebra de liga
Gecko leopardo|Geco leopardo
Gecko crestado|Geco crestado
Gecko diurno de Madagascar
Gecko tokay
Dragón barbudo|Pogona vitticeps
Dragón de agua chino
Iguana verde
Camaleón de Yemen|Camaleón velado
Camaleón pantera
Anolis verde
Escinco de lengua azul
Varano de la sabana
Tortuga mediterránea|Testudo hermanni
Tortuga rusa
Tortuga mora
Tortuga sulcata
Tortuga de Florida|Tortuga de orejas rojas
Tortuga de orejas amarillas
Tortuga almizclera
Tortuga de caja
Tortuga de patas rojas`,
  other: '',
}

const extra = [
  [
    'caballo|yegua|equino|poni|pony',
    'Pura raza española|Andaluz;Árabe;Frisón;Hispanoárabe;Pura sangre inglés;Appaloosa;Cuarto de milla;Lusitano;Haflinger;Shetland;Palomino;Asturcón;Percherón;Mustang;Paso fino;Falabella;Shire;Paint horse',
  ],
  [
    'pez|peces|goldfish|carpa',
    'Betta splendens;Guppy;Goldfish;Oranda;Ryukin;Telescopio;Cometa;Carpa koi;Pez ángel;Pez disco;Molly;Platy;Tetra neón;Pez payaso;Corydora;Pez cebra',
  ],
  ['huron', 'Hurón estándar;Hurón angora;Hurón sable;Hurón albino'],
  ['cerdo|minipig', 'Vietnamita;Kune kune;Göttingen;Ibérico'],
  ['cabra', 'Enana nigeriana;Alpina;Saanen;Murciano-granadina'],
  ['oveja', 'Merina;Churra;Manchega;Suffolk'],
  ['erizo', 'Erizo pigmeo africano;Erizo egipcio'],
  ['ajolote|axolote', 'Leucístico;Silvestre;Albino dorado;Melánico'],
  ['rana|anfibio', 'Rana pacman;Rana arborícola de White;Rana de uñas africana'],
  ['gallina|pato|loro|ave|pajaro', catalog.bird],
  ['tortuga|serpiente|gecko|reptil', catalog.reptile],
  ['cobaya|hamster|roedor|chinchilla', catalog.rodent],
  ['perro|canino', dogs],
  ['gato|felino', catalog.cat],
  ['conejo', catalog.rabbit],
]
const key = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '')
function index(text: string) {
  return text
    .split(/[;\n]/)
    .filter(Boolean)
    .map((row) => ({ name: row.split('|')[0], keys: row.split('|').map(key) }))
}
const common = index('Mestizo|Mestiza|Cruce|Mixto|Mixed breed;Sin raza definida|Sin raza|SRD')
const tables = new Set([...Object.values(catalog), ...extra.map(([, data]) => data)])
const indexed = new Map(Array.from(tables.keys(), (text) => [text, index(text)]))
const byAnimal = extra.map(([names, data]) => ({
  names: names.split('|'),
  rows: indexed.get(data),
}))
export function breedMatches(species: Species, query: string, animal = '') {
  const term = key(query)
  const words = animal.split(/\s+/).map(key)
  const rows =
    species === 'other'
      ? byAnimal.find((group) => group.names.some((n) => words.includes(n)))?.rows
      : indexed.get(catalog[species])
  const choices = [...common, ...(rows ?? [])]
  if (!term) return choices.map((row) => row.name).sort((a, b) => a.localeCompare(b, 'es'))
  const matches = []
  for (const row of choices) {
    const rank = Math.min(
      ...row.keys.map((k) => (k === term ? 0 : k.startsWith(term) ? 1 : k.includes(term) ? 2 : 3)),
    )
    if (rank < 3) matches.push({ name: row.name, rank })
  }
  return matches.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'es')).map((m) => m.name)
}

// No usar coincidencias parciales para asignar el retrato: «mestizo de pastor» debe seguir siendo libre.
const canonical = new Map(
  Object.entries(catalog).map(([species, text]) => [
    species,
    new Map(indexed.get(text)!.flatMap((row) => row.keys.map((alias) => [alias, key(row.name)] as const))),
  ]),
)
export function breedKey(species: Species, input = '') {
  const normalized = key(typeof input === 'string' ? input : '')
  const match = canonical.get(species)?.get(normalized)
  if (match) return match
  if (
    species === 'dog' &&
    !/^(golden|podenco|labrador|labradornegro|labradorchocolate|malinois|husky|galgo|cocker|pastorbelga|caniche|doodle|yorkie|teckel|pomerania|chihuahua|bordercollie|beagle|schnauzer|bulldog|mastin|bichon|akita|shiba|pitbull|corgi)$/.test(
      normalized,
    )
  )
    return ''
  if (
    species === 'cat' &&
    !/^(sphynx|siames|persa|esfinge|mainecoon|bengali|british|angora|europeo|domestico)$/.test(normalized)
  )
    return ''
  return normalized
}
