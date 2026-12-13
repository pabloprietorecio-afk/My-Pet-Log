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
