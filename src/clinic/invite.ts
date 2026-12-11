const page='https://mimukoapp.github.io/invitacion/'
// Enlaces ya compartidos antes de mover la página a la organización mimukoapp.
const legacyPage='https://pabloprietorecio-afk.github.io/My-Pet-Log/invitacion/'
const protocol='petlog://consulta/'
const valid=/^MC1\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/
export function invitationCode(input:string){
 const text=input.trim()
 const code=text.startsWith(page+'#')?text.slice(page.length+1):text.startsWith(legacyPage+'#')?text.slice(legacyPage.length+1):text.startsWith(protocol)?text.slice(protocol.length):text
 return valid.test(code)?code:null
}
export function invitationLink(code:string){
 if(!valid.test(code))throw Error('Código clínico no válido.')
 return page+'#'+code
}
