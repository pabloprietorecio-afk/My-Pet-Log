import { BackupError,parseBackup,serializeBackup,type BackupFile } from './backup'
import { b64url,fromB64url } from '../sync/crypto'
import { tl } from '../i18n'
const FORMAT='mimuko-encrypted-backup'
export const CLINICAL_FORMAT='mimuko-clinical-snapshot'
const ITERATIONS=600000
const encoder=new TextEncoder()
const associated=(format:string)=>encoder.encode(format+':1:PBKDF2-SHA256:AES-256-GCM')
type Envelope={format:string;version:1;salt:string;iv:string;ct:string}
async function keyFor(password:string,salt:Uint8Array){
  const base=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:salt as BufferSource,iterations:ITERATIONS},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export function encryptedBackup(text:string):boolean{
  try{return JSON.parse(text)?.format===FORMAT}catch{return false}
}
export async function encryptPortable(text:string,password:string,format=FORMAT):Promise<string>{
  if(password.length<12)throw new BackupError(tl('Usa una contraseña de al menos 12 caracteres.'))
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
  const key=await keyFor(password,salt)
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:associated(format)},key,encoder.encode(text))
  const out:Envelope={format,version:1,salt:b64url(salt),iv:b64url(iv),ct:b64url(new Uint8Array(ct))}
  return JSON.stringify(out)
}
export async function decryptPortable(text:string,password:string,format=FORMAT):Promise<string>{
  let plain:string
  try{
    const e=JSON.parse(text) as Envelope
    if(e.format!==format||e.version!==1||typeof e.ct!=='string'||e.ct.length>180000000)throw Error()
    const salt=fromB64url(e.salt),iv=fromB64url(e.iv)
    if(salt.length!==16||iv.length!==12)throw Error()
    const key=await keyFor(password,salt)
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:iv as BufferSource,additionalData:associated(format)},key,fromB64url(e.ct) as BufferSource)
    plain=new TextDecoder().decode(raw)
  }catch{throw new BackupError(tl('Contraseña incorrecta o copia cifrada dañada.'))}
  return plain
}
export async function encryptBackup(backup:BackupFile,password:string){return encryptPortable(serializeBackup(backup),password)}
export async function decryptBackup(text:string,password:string){return parseBackup(await decryptPortable(text,password))}
