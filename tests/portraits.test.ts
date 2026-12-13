import { it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { portraitFor, styles, type Subject } from '../src/domain/portraits'
import { PortraitImage } from '../src/ui/art/Portrait'

it('matches only known breeds and respects manual overrides within species', () => {
  for (const [breed, id] of Object.entries({
    'Golden Doodle': 'doodle',
    'Golden retriever': 'golden',
    'pastor aleman': 'shepherd',
    'German shepherd': 'shepherd',
    Podenco: 'podenco',
    'Labrador negro': 'black',
  }))
    expect(portraitFor({ species: 'dog', breed })).toBe(id)
  expect(portraitFor({ species: 'cat', breed: 'Siamés', avatarStyle: 'golden' })).toBe('siamese')
  expect(portraitFor({ species: 'cat', breed: 'Persa' })).toBe('persian')
  expect(portraitFor({ species: 'cat', breed: 'Persa', avatarStyle: 'tabby' })).toBe('tabby')
  for (const breed of ['Mestizo de podenco', 'Terrier inventado', ''])
    expect(portraitFor({ species: 'dog', breed })).toBeUndefined()
})
it('prioritizes photos and falls back to local vector portraits', () => {
  const draw = (pet: Subject) => renderToStaticMarkup(createElement(PortraitImage, { pet }))
  const pet = { species: 'dog', breed: 'Golden Doodle' } as const
  expect(draw({ ...pet, photo: 'data:image/png;base64,abc' })).toContain('<img')
  expect(draw(pet)).toEqual(draw({ ...pet, avatarStyle: 'doodle' }))
  for (const species of Object.keys(styles) as Subject['species'][]) {
    const icons = styles[species].map((avatarStyle) => draw({ species, avatarStyle }))
    expect(new Set(icons).size).toBe(icons.length)
    for (const svg of icons) expect(svg).toContain('<svg')
  }
})
