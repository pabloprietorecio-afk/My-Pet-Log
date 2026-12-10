export function professionalAlias(input:string){
 const key=input.trim().normalize('NFKC').toLowerCase().replace(/\s+/gu,'-')
 if(!/^[\p{L}\p{N}][\p{L}\p{N}_-]{2,63}$/u.test(key))throw Error('Elige una palabra o frase de 3 a 64 caracteres.')
 return key
}
