import { breedKey } from './breeds'
import type { Pet, Species } from './types'

export type Subject = Pick<Pet, 'species' | 'breed' | 'speciesName' | 'avatarStyle' | 'photo'>
// Identificadores estables, independientes del idioma y del orden del selector.
export const styles = {
  dog: [
    'golden',
    'doodle',
    'podenco',
    'shepherd',
    'husky',
    'beagle',
    'collie',
    'dachshund',
    'pug',
    'frenchie',
    'spots',
    'snow',
    'corgi',
    'yorkie',
    'bernese',
    'shiba',
    'black',
    'chocolate',
    'grey',
    'boxer',
    'schnauzer',
    'westie',
    'spaniel',
    'chihuahua',
    'whippet',
    'samoyed',
  ],
  cat: [
    'tabby',
    'siamese',
    'persian',
    'blue',
    'tuxedo',
    'ginger',
    'white',
    'bengal',
    'maine',
    'sphynx',
    'ebony',
    'calico',
    'ragdoll',
    'fold',
  ],
  rabbit: ['lop', 'cream', 'silver', 'brown', 'white'],
  rodent: ['cream', 'silver', 'brown', 'guinea', 'white'],
  bird: ['canary', 'sky', 'green', 'grey', 'cockatiel', 'macaw'],
  reptile: ['turtle', 'lizard', 'corn', 'python', 'green'],
  other: ['horse', 'fish', 'ferret', 'turtle', 'lizard', 'guinea', 'canary', 'cream'],
} as const
export type Style = (typeof styles)[Species][number]
export function validStyle(species: Species, value?: string): value is Style {
  return !!value && (styles[species] as readonly string[] | undefined)?.includes(value) === true
}
// Las variantes de una misma familia comparten silueta. No se infiere el color real del animal.
const dogs: [RegExp, Style][] = [
  [/goldendoodle|labradoodle|doodle|poo$|caniche|schnoodle|bichonfrise|perrodeagua|lagotto/, 'doodle'],
  [/^labradornegro$/, 'black'],
  [/^labradorchocolate$/, 'chocolate'],
  [/^golden|retriever|cobradordorado|labrador/, 'golden'],
  [/podenco|basenji|faraon|cirneco|xoloitz|perrosinpelo|maneto/, 'podenco'],
  [/blancosuizo|samoyedo|montanadelospirineos|spitzjapones|volpino/, 'samoyed'],
  [/husky|malamute|pomsky|lobocheco|lobodesaarloos|tamaskan|klee|laika/, 'husky'],
  [
    /pastoraleman|pastorbelga|malinois|pastorholandes|pastorvasco|kelpie|boyeroaustraliano|^pastor$/,
    'shepherd',
  ],
  [/dalmata/, 'spots'],
  [/corgi/, 'corgi'],
  [/beagle|basset|foxhound|harrier|jackrussell|bodeguero|ratonero|foxterrier/, 'beagle'],
  [/bordercollie|pastoraustraliano|collie|shetland|bobtail|pastorminiatura/, 'collie'],
  [/teckel|dachshund|salchicha/, 'dachshund'],
  [/carlino|puggle|sharpei|pequines|griffonbruxellois|brabancon/, 'pug'],
  [/bulldogfrances|bostonterrier|bullterrier|americanbully|pitbull|staffordshire|^bulldog$/, 'frenchie'],
  [/rottweiler|doberman|pinscher|boyero|sanbernardo|coonhound|gordonsetter/, 'bernese'],
  [/akita|shiba|chowchow|spitz|pomerania|shikoku|jindo|hokkaido|eurasico|^kai$/, 'shiba'],
  [/york|biewer|sedoso|morkie|lhasa|shihtzu|tibetano|terrierescoces/, 'yorkie'],
  [/chihuahua|ratonerodepraga|papillon|crestadochino|toyruso/, 'chihuahua'],
  [/schnauzer|airedale|dandie|grifon|griffon|barbudo/, 'schnauzer'],
  [/westhighland|bichon|coton|cavachon|komondor|kuvasz/, 'westie'],
  [/spaniel|cocker|cavalier|breton|setter|kingcharles/, 'spaniel'],
  [/galgo|lebrel|greyhound|whippet|azawakh|saluki|sloughi|borzoi|lurcher/, 'whippet'],
  [/terranova|terrierrusonegro|schipperke|cobradordepeloliso|^labradornegro$/, 'black'],
  [/weimar|grandanes|canecorso|mastinnapolitano/, 'grey'],
  [/dogoargentino|bulldogamericano|pirineosdecararasa/, 'snow'],
  [/boxer|mastin|bullmastiff|mastiff|presa|dogo|alano|fila|kangal|bulldog|tosa|boerboel/, 'boxer'],
  [
    /braco|vizsla|perdiguero|sabueso|hound|pointer|ridgeback|segugio|porcelaine|bloodhound|^labradorchocolate$/,
    'chocolate',
  ],
  [/terrier|puli|pumi|carea|pastor/, 'schnauzer'],
]
const cats: [RegExp, Style][] = [
  [/siames|thai|balines|tonkines|colorpoint/, 'siamese'],
  [/persa|himalayo|exotico/, 'persian'],
  [/ragdoll|birmano|neva/, 'ragdoll'],
  [/azulruso|british|cartujo|korat|nebelung|burmilla/, 'blue'],
  [/mainecoon|bosque|siberiano|bobtaildelas/, 'maine'],
  [/bengali|savannah|ocicat|mau|toyger|sokoke|pixiebob/, 'bengal'],
  [/esfinge|sphynx|peterbald|lykoi|devonrex|cornishrex/, 'sphynx'],
  [/bombay|habana|oriental|burmes/, 'ebony'],
  [/angora|khao|vanturco/, 'white'],
  [/scottishfold/, 'fold'],
  [/abisinio|somali|singapura/, 'ginger'],
  [/bobtailjapones|americancurl/, 'calico'],
  [/manx|americanwirehair/, 'tuxedo'],
  [/europeo|domestico|shorthair|munchkin|rex|straight|curl|bobtail/, 'tabby'],
]
export function portraitFor(pet: Subject): Style | undefined {
  const { species, avatarStyle } = pet
  if (validStyle(species, avatarStyle)) return avatarStyle
  const k = breedKey(species, pet.breed)
  if (species === 'other') {
    const name = breedKey(species, pet.speciesName)
    if (/^(caballo|yegua|poni|pony|equino)/.test(name)) return 'horse'
    if (/^(pez|goldfish|betta|carpa)/.test(name)) return 'fish'
    if (name === 'huron') return 'ferret'
    if (name.startsWith('tortuga')) return 'turtle'
    if (name.startsWith('cobaya')) return 'guinea'
    return
  }
  if (!k || /mestiz|cruce|mezcla|mix|sinraza|cruzado/.test(k)) return
  if (species === 'dog' || species === 'cat')
    return (species === 'dog' ? dogs : cats).find(([re]) => re.test(k))?.[1]
  if (species === 'rabbit') {
    if (/belier|lop/.test(k)) return 'lop'
    if (/chinchilla|azul|plateado|rex/.test(k)) return 'silver'
    if (/blanco|hotot|angora|californiano/.test(k)) return 'white'
    if (/gigante|liebre|habana|leon/.test(k)) return 'brown'
    if (/enano|holandes|saten/.test(k)) return 'cream'
  }
  if (species === 'rodent') {
    if (/cobaya|cuy/.test(k)) return 'guinea'
    if (/ruso|rata|raton|chinchilla|degu|campbell/.test(k)) return 'silver'
    if (/jerbo|ardilla|roborovski/.test(k)) return 'brown'
    if (/hamster/.test(k)) return 'cream'
  }
  if (species === 'bird') {
    if (/canario|jilguero/.test(k)) return 'canary'
    if (/ninfa|cacatua/.test(k)) return 'cockatiel'
    if (/periquito/.test(k)) return 'sky'
    if (/gris|paloma|tortola/.test(k)) return 'grey'
    if (/guacamayo|agapornis|diamante/.test(k)) return 'macaw'
    if (/loro|cotorra|amazona/.test(k)) return 'green'
  }
  if (species === 'reptile') {
    if (/tortuga/.test(k)) return 'turtle'
    if (/gecko|iguana|camaleon|dragon|varano|escinco|anolis/.test(k)) return 'lizard'
    if (/maiz|leche|arcoiris/.test(k)) return 'corn'
    if (/piton|boa|serpiente|culebra/.test(k)) return 'python'
  }
}
