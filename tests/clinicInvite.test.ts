import { expect, it } from 'vitest'
import { invitationCode, invitationLink, invitationText } from '../src/clinic/invite'

const code = 'MC1.' + 'a'.repeat(22) + '.' + 'b'.repeat(43)
it('abre la web profesional sin enviar la clave en la ruta ni en Google Play', () => {
  const link = invitationLink(code)
  expect(link).toBe('https://mimuko.es/#' + code)
  const text = invitationText('Oso', code)
  expect(text).toContain('Oso')
  expect(text).toContain(link)
  expect(text.split(code)).toHaveLength(2)
  expect(text).toContain('https://play.google.com/store/apps/details?id=app.petlog.diario')
  expect(invitationCode(link)).toBe(code)
})
it('admite invitaciones anteriores y rechaza enlaces ajenos o incompletos', () => {
  for (const prefix of ['', 'petlog://consulta/', 'https://mimuko.es/invitacion/#',
    'https://mimukoapp.github.io/#', 'https://mimukoapp.github.io/invitacion/#',
    'https://pabloprietorecio-afk.github.io/My-Pet-Log/invitacion/#'])
    expect(invitationCode(prefix + code)).toBe(code)
  expect(invitationCode('https://example.org/#' + code)).toBeNull()
  expect(() => invitationLink(code.slice(1))).toThrow()
})
