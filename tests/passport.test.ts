import { expect, it } from 'vitest'
import { parsePassport, type Entry } from '../src/domain/passport'
import { freshRepo } from './helpers'

it('separa el titular, lee etiquetas bilingües y conserva ceros', () => {
  expect(
    parsePassport(`I. Datos del propietario
Nombre: Eva
II. Descripción del animal
1. Nombre / Name: Luna
Especie / Species: Felina
Sexo: Hembra
Raza / Breed
Europeo común
Fecha de nacimiento / Date of birth
02.04.2022
Microchip: 001 234 567 890 123
Nº de pasaporte: ES 1234567`),
  ).toEqual({
    ownerName: ['Eva'],
    name: ['Luna'],
    species: ['cat'],
    sex: ['female'],
    breed: ['Europeo común'],
    birthDate: ['2022-04-02'],
    microchip: ['001234567890123'],
    passportNumber: ['ES 1234567'],
  })
})
it('no supone una cita por caducidad ni corrige dígitos dudosos', () => {
  expect(
    parsePassport('Microchip: 12345O789012345\nFecha de nacimiento: 31/02/2023\nVálida hasta: 30/12/2027'),
  ).toEqual({ validUntil: ['2027-12-30'] })
})
it('conserva alternativas y distingue administración de próxima dosis', () => {
  expect(
    parsePassport(
      'Nombre: Max\nNombre: Max\nNombre: Leo\nVacuna: Rabia\nLote: A26\nFecha de vacunación: 5/7/2025\nPróxima dosis: 05-07-2026',
    ),
  ).toEqual({ name: ['Max', 'Leo'], product: ['Rabia'], lot: ['A26'], date: ['2025-07-05'], nextDate: ['2026-07-05'] })
})
const input = {
  name: 'Luna',
  species: 'cat' as const,
  sex: 'unknown' as const,
  conditions: [],
  allergies: [],
  vet: {},
  passport: { microchip: '001234567890123' },
}
const vaccine: Entry = {
  kind: 'vaccine',
  title: 'Rabia',
  date: '2025-07-05',
  completedAt: '2025-07-05T12:00:00Z',
  nextDate: '2026-07-05',
  source: 'document',
}
it('guarda ficha y registros juntos sin duplicar la vacuna ni la cita', async () => {
  const repo = freshRepo()
  const pet = await repo.createPet(input, undefined, [vaccine])
  const updated = await repo.updatePet(pet.id, { breed: 'Europeo' }, [vaccine])
  expect(updated.passport).toEqual(input.passport)
  expect(await repo.listHealthItems(pet.id)).toHaveLength(2)
  await expect(
    repo.updatePet(pet.id, { name: 'Cambio' }, [{ ...vaccine, title: 'Otra', date: 'incorrecta' }]),
  ).rejects.toThrow()
  expect((await repo.db.pets.get(pet.id))?.name).toBe('Luna')
})
it('acepta los rótulos del pasaporte europeo y no trata al titular o emisor como mascota', () => {
  expect(
    parsePassport(`I. DATOS DEL PROPIETARIO/A
I. DETAILS OF OWNERSHIP
1. Nombre / Name: Ada
Apellidos / Surname: Ejemplo
2. Nombre / Name:
Apellidos / Surname:
D.N.I./Pasaporte / DNI/Passport: 00000000
IV. EXPEDICIÓN DEL PASAPORTE
Nombre Veterinario Autorizado / Name of Authorised Veterinarian
Ana Pérez
Fecha de Expedición / Expedition Date
02/10/2025`),
  ).toEqual({ ownerName: ['Ada'], issuer: ['Ana Pérez'], issueDate: ['2025-10-02'] })
  expect(
    parsePassport(`II. DESCRIPCIÓN DEL ANIMAL
1. Nombre* / Name* .... Sol
2. Especie / Specie .... CANINA
3. Raza* / Breed* .... MESTIZO
4. Sexo / Sex .... MACHO
5. Fecha de nacimiento* / Date of birth* .... 20/04/2025
6. Capa / Coat .... MARRÓN (Color y tipo / Colour and Type)
2. Fecha de colocación o lectura* del transpondedor / Date of application or reading of the transponder
03/08/2025
3. Ubicación del transpondedor / Location of the transponder
Cuello`),
  ).toEqual({
    name: ['Sol'],
    species: ['dog'],
    breed: ['MESTIZO'],
    sex: ['male'],
    birthDate: ['2025-04-20'],
    color: ['MARRÓN'],
    chipDate: ['2025-08-03'],
    chipSite: ['Cuello'],
  })
})
it('separa fechas rotuladas de vacunación, validez y caducidad del producto', () => {
  expect(parsePassport('Fecha vacunación: 02/04/25\nVálida hasta el: 02/04/26\nExp 06/2026')).toEqual({
    date: ['2025-04-02'],
    validUntil: ['2026-04-02'],
  })
})

it('descarta PARA y reconoce el número perforado por grupos',()=>{
 expect(parsePassport('PASAPORTE PARA ANIMALES').passportNumber).toBeUndefined()
 expect(parsePassport('ES 123 456 789').passportNumber).toEqual(['ES 123 456 789'])
})
it('admite rótulos partidos y evita confundir columnas de la página V',()=>{
 expect(parsePassport('Fecha de colocación o lectura\ndel transpondedor\n01/02/2025')).toEqual({chipDate:['2025-02-01']})
 expect(parsePassport('V. Antirrábica\nFabricante y nombre\nProducto: ABC\nLot: X123')).toEqual({lot:['X123']})
})
it('acepta varios cortes y acentos ausentes en el rótulo del chip',()=>{
 expect(parsePassport('Fecha de\ncolocacion o\nlectura* del\ntranspondedor\n02/04/2025')).toEqual({chipDate:['2025-04-02']})
})
it('recupera una fila numerada y una pegatina explícita sin mezclar el inicio y fin de validez',()=>{
 expect(parsePassport('V. Antirrábica\nFabricante: Laboratorios Ejemplo\nProducto: Ejemplo R\nLot: C123\n(1) 01/01/2025 | (2) 22/01/2025 | (3) 01/01/2026')).toEqual({manufacturer:['Laboratorios Ejemplo'],product:['Ejemplo R'],lot:['C123'],date:['2025-01-01'],validUntil:['2026-01-01']})
 expect(parsePassport('V. Antirrábica\n1 01/01/2025\n2 22/01/2025\n3 01/01/2024')).toEqual({})
})
it('extrae la pegatina antirrábica sin etiqueta y las fechas manuscritas de la página V', () => {
  expect(
    parsePassport(`V. VACUNACIÓN ANTIRRÁBICA
1. Fecha de vacunación
2. Válida desde
3. Válida hasta
4. Fabricante y nombre del producto
5. Número de lote
6. Veterinario autorizado
VERSIGUARD Rabies/Rabia
zoetis
1 ml
Lot: 925832A17
07/2027
12/05/25
12/05/28
Sello vacunación antirrábica 2025`),
  ).toEqual({
    product: ['VERSIGUARD Rabies/Rabia'],
    manufacturer: ['Zoetis'],
    lot: ['925832A17'],
    date: ['2025-05-12'],
    // La validez es la fecha manuscrita, no la caducidad 07/2027 de la pegatina.
    validUntil: ['2028-05-12'],
  })
})
it('no inventa el fabricante ni convierte la caducidad de la pegatina en validez', () => {
  expect(
    parsePassport(`V. Vacunación antirrábica
NOBIVAC Rabies
1 ml
Lote: AB12345
Exp 03/2027
04/06/2025
04/06/2026`),
  ).toEqual({ product: ['NOBIVAC Rabies'], lot: ['AB12345'], date: ['2025-06-04'], validUntil: ['2026-06-04'] })
  expect(parsePassport('V. Antirrábica\nVERSIGUARD Rabies/Rabia\nzoetis\nLot: 925832A17\n07/2027')).toEqual({
    product: ['VERSIGUARD Rabies/Rabia'],
    manufacturer: ['Zoetis'],
    lot: ['925832A17'],
  })
})
it('reconoce lote sin etiqueta junto a la caducidad y fabricante corto junto al producto', () => {
  expect(
    parsePassport(`V. Antirrábica
EURICAN R
Laboratorios Ejemplo
1 ml
925832A17
07/2027
10/01/25
10/01/26`),
  ).toEqual({
    product: ['EURICAN R'],
    manufacturer: ['Laboratorios Ejemplo'],
    lot: ['925832A17'],
    date: ['2025-01-10'],
    validUntil: ['2026-01-10'],
  })
  // Sin caducidad al lado, un código suelto no se da por lote.
  expect(parsePassport('V. Antirrábica\nVERSIGUARD Rabies/Rabia\n925832A17')).toEqual({
    product: ['VERSIGUARD Rabies/Rabia'],
  })
  // La caducidad etiquetada con año corto también acredita la pegatina.
  expect(parsePassport('V. Antirrábica\nEURICAN R\n925832A17\nExp 07/27')).toEqual({
    product: ['EURICAN R'],
    lot: ['925832A17'],
  })
})
it('asigna administración y validez solo con fechas coherentes', () => {
  // Casillas 1 y 3 con año corto, sin la casilla 2.
  expect(parsePassport('V. Antirrábica\n1) 10/01/25\n3) 10/01/28')).toEqual({
    date: ['2025-01-10'],
    validUntil: ['2028-01-10'],
  })
  // Tres fechas sueltas: administración, válida desde y válida hasta.
  expect(parsePassport('V. Antirrábica\n10/01/2025\n31/01/2025\n10/01/2028')).toEqual({
    date: ['2025-01-10'],
    validUntil: ['2028-01-10'],
  })
  // La casilla 2 es el inicio de validez, nunca el fin.
  expect(parsePassport('V. Antirrábica\n1) 10/01/25\n2) 31/01/25')).toEqual({ date: ['2025-01-10'] })
})
it('deja vacías las fechas sueltas incoherentes o insuficientes', () => {
  const page = (dates: string) => parsePassport(`V. Antirrábica\n${dates}`)
  expect(page('12/05/28\n12/05/25')).toEqual({}) // validez anterior a la administración
  expect(page('12/05/25\n02/06/25')).toEqual({}) // parece el inicio de validez, no el fin
  expect(page('12/05/25\n12/05/35')).toEqual({}) // diez años: probable error de OCR
  expect(page('12/05/25')).toEqual({}) // una sola fecha no se asigna a ciegas
  expect(page('31/02/25\n12/05/28')).toEqual({}) // fecha imposible
})
it('en una página V sin pegatina no convierte encabezados ni el sello en producto', () => {
  expect(
    parsePassport(`V. VACUNACIÓN ANTIRRÁBICA
Fecha de vacunación
Válida desde
Válida hasta
Fabricante y nombre del producto
Número de lote
Veterinario autorizado
Sello vacunación antirrábica 2026`),
  ).toEqual({})
  expect(parsePassport('V. Antirrábica\nFecha de vacunación\nVálida hasta\n12/05/25\n12/05/26')).toEqual({
    date: ['2025-05-12'],
    validUntil: ['2026-05-12'],
  })
  // Aunque el OCR pierda «antirrábica», válida desde/hasta identifica la página V.
  expect(parsePassport('Válida desde\nVálida hasta\nEURICAN R\nzoetis\nLot: A12345\n07/2027\n12/05/25\n12/05/26')).toEqual({
    product: ['EURICAN R'],
    manufacturer: ['Zoetis'],
    lot: ['A12345'],
    date: ['2025-05-12'],
    validUntil: ['2026-05-12'],
  })
})

it('válida desde rotulada no es la fecha de vacunación',()=>{
 expect(parsePassport('V. Antirrábica\nVálida desde: 31/01/2025\nVálida hasta: 31/01/2026')).toEqual({validUntil:['2026-01-31']})
 expect(parsePassport('V. Antirrábica\nValid from: 31/01/2025\nValid until: 31/01/2026')).toEqual({validUntil:['2026-01-31']})
 expect(parsePassport('V. Antirrábica\nFecha de vacunación: 10/01/2025\nVálida desde: 31/01/2025\nVálida hasta: 31/01/2026')).toEqual({date:['2025-01-10'],validUntil:['2026-01-31']})
})
it('la caducidad del producto nunca es el fin de validez, en ningún formato',()=>{
 expect(parsePassport('V. Antirrábica\nVERSIGUARD Rabies\nFecha de caducidad del producto: 31/07/2027\n12/05/2025')).toEqual({product:['VERSIGUARD Rabies']})
 expect(parsePassport('V. Antirrábica\nVERSIGUARD Rabies\nCaducidad: 07/2027\n12/05/2025\n12/05/2026')).toEqual({product:['VERSIGUARD Rabies'],date:['2025-05-12'],validUntil:['2026-05-12']})
 expect(parsePassport('V. Antirrábica\nVERSIGUARD Rabies\nExp 31/07/2027\n12/05/2025\n12/05/2026')).toEqual({product:['VERSIGUARD Rabies'],date:['2025-05-12'],validUntil:['2026-05-12']})
})

it('separa fechas rotuladas en líneas distintas de la página V',()=>{
 const page=(ocr:string)=>parsePassport('V. Antirrábica\n'+ocr)
 expect(page('Válida desde\n22/01/2025\nVálida hasta\n01/01/2026')).toEqual({validUntil:['2026-01-01']})
 expect(page('Fecha de vacunación\n02/04/25\nCaducidad del producto\n03/04/26')).toEqual({date:['2025-04-02']})
 expect(page('Valid from:\n22/01/25\nValid until:\n01/01/26')).toEqual({validUntil:['2026-01-01']})
 expect(page('Fecha de vacunación: 02/04/26\nVálida hasta: 02/04/25')).toEqual({})
 expect(page('Fecha de vacunación\n02/04/26\nVálida desde\n03/04/26\nVálida hasta\n02/04/26')).toEqual({})
 expect(page('Fecha de vacunación\n01/02/25\nVálida desde\n21/02/25\nVálida hasta\n01/02/26')).toEqual({date:['2025-02-01'],validUntil:['2026-02-01']})
})

it('lee datos del animal en una doble página bilingüe con rótulos pegados y fechas espaciadas', () => {
  expect(parsePassport(`I. Datos del propietario / Details of ownership
Nombre: Eva
II. Descripción del animal / Description of the animal
1.Nombre / Name: Nube
2.Especie / Species: Canina
4.Sexo / Sex: Hembra
5.Fecha de nacimiento / Date of birth
02 . 04 . 2022
6.Capa / Coat (Color y tipo / Colour and Type): Canela
Pasaporte / Passport number: ES 0001234
Microchip: 001234567890123`)).toEqual({
    ownerName: ['Eva'], name: ['Nube'], species: ['dog'], sex: ['female'],
    birthDate: ['2022-04-02'], color: ['Canela'], passportNumber: ['ES 0001234'],
    microchip: ['001234567890123'],
  })
})
