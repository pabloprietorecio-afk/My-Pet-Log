import { expect, it } from 'vitest'
import { breedMatches } from '../src/domain/breeds'
import { dogs } from '../src/domain/dogBreeds'
import { freshRepo } from './helpers'
import { clinicalSnapshot, parseClinicalSnapshot } from '../src/domain/clinicalSnapshot'
import { SPECIES_ORDER, speciesLabel } from '../src/domain/eventTypes'

it('filtra por especie, fragmentos, acentos y alias', () => {
  const names = dogs
    .trim()
    .split('\n')
    .map((r) => r.split('|')[0])
  expect(new Set(names).size).toBe(names.length)
  expect(names.length).toBeGreaterThan(400)
  expect(breedMatches('dog', 'Golden Doodle')).toEqual(['Goldendoodle'])
  expect(breedMatches('dog', 'golden')).toContain('Golden retriever')
  expect(breedMatches('dog', 'aleman')).toContain('Pastor alemán')
  expect(breedMatches('dog', 'salchicha')).toContain('Teckel')
  expect(breedMatches('cat', 'golden')).toEqual([])
  expect(breedMatches('cat', 'mainec')).toContain('Maine coon')
  expect(breedMatches('bird', 'carolina')).toContain('Ninfa')
  expect(breedMatches('rabbit', 'leon')).toContain('Cabeza de león')
  expect(breedMatches('rodent', 'hamster')).toContain('Hámster sirio')
  expect(breedMatches('reptile', 'geco')).toContain('Gecko leopardo')
  expect(breedMatches('other', 'fris', 'Caballo')).toContain('Frisón')
  for (const species of SPECIES_ORDER) {
    expect(breedMatches(species, 'mest')).toContain('Mestizo')
    const initial = breedMatches(species, '')
    expect(initial.length).toBeGreaterThan(0)
    expect(initial).toEqual([...initial].sort((a, b) => a.localeCompare(b, 'es')))
  }
})
it('guarda y comparte un animal y una raza fuera del catálogo', async () => {
  const repo = freshRepo()
  const pet = await repo.createPet({
    name: 'Luz',
    species: 'other',
    speciesName: 'Alpaca',
    breed: 'Cruce libre',
    sex: 'unknown',
    vet: {},
    allergies: [],
    conditions: [],
  })
  const shared = parseClinicalSnapshot(JSON.stringify(clinicalSnapshot(await repo.exportAll(), pet.id))).pet
  expect(speciesLabel(shared.species, shared.speciesName)).toBe('Alpaca')
  expect(shared.breed).toBe('Cruce libre')
})
