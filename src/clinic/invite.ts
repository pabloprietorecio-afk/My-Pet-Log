import { clinicWeb } from './web'
import { tl } from '../i18n'
const page=clinicWeb+'invitacion/'
// Enlaces ya compartidos antes de mover la página a la organización mimukoapp y a mimuko.es.
const legacyPage='https://pabloprietorecio-afk.github.io/My-Pet-Log/invitacion/'
const legacyWeb='https://mimukoapp.github.io/'
const protocol='petlog://consulta/'
const valid=/^MC1\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/
export function invitationCode(input:string){
 const text=input.trim()
 const prefix = [clinicWeb+'#', page+'#', legacyWeb+'#', legacyWeb+'invitacion/#', legacyPage+'#', protocol].find(value => text.startsWith(value))
 const code = prefix ? text.slice(prefix.length) : text
 return valid.test(code)?code:null
}
export function invitationLink(code:string){
 if(!valid.test(code))throw Error('Código clínico no válido.')
 return clinicWeb+'#'+code
}

export function invitationText(petName: string, code: string) {
  return [
    tl('Mimuko Profesional') + ' · ' + tl('Ficha compartida de {0}', petName),
    tl('Abre la ficha en el ordenador sin instalar nada. Inicia sesión con la cuenta profesional autorizada.'),
    invitationLink(code),
    tl('En Android, pega el enlace de la ficha en «Código clínico».'),
    'Google Play · https://play.google.com/store/apps/details?id=app.petlog.diario',
  ].join('\n\n')
}
