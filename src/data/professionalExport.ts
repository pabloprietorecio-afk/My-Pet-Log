import {repo} from './instance'
import {encryptPortable,decryptPortable} from './encryptedBackup'
import {parseClinicalSnapshot} from '../domain/clinicalSnapshot'
import {importClinicalCase,type ProfessionalCase,type ProfessionalNote} from './professional'
const format='mimuko-professional-cases-v1'
export function isCaseBundle(file:string){return JSON.parse(file)?.format===format}
export function exportCases(rows:ProfessionalCase[],password:string){
 const records=rows.map(({snapshot,notes,contact})=>({snapshot,contact,notes:notes.map(({reminderGrant,reminderPhone,...note})=>note)}))
 return encryptPortable(JSON.stringify(records),password,format)
}
export async function importCases(file:string,password:string){
 const rows=JSON.parse(await decryptPortable(file,password,format))
 if(!Array.isArray(rows)||!rows.length)throw Error('Archivo sin fichas.')
 const records=rows.map(row=>{
  const snapshot=parseClinicalSnapshot(JSON.stringify(row.snapshot),true)
  if(!Array.isArray(row.notes)||!row.notes.every((n:ProfessionalNote)=>n&&['id','author','clinic','reason','findings','assessment','plan','at'].every(k=>typeof n[k as keyof ProfessionalNote]==='string')&&Number.isFinite(Date.parse(n.at))))throw Error('Consulta no válida.')
  const contact=row.contact
  if(contact&&(typeof contact.name!=='string'||typeof contact.phone!=='string'))throw Error('Contacto no válido.')
  return {snapshot,notes:row.notes as ProfessionalNote[],contact}
 })
 return repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  let first=''
  for(const record of records){
   const id=await importClinicalCase(record.snapshot)
   const current=await repo.db.professionalCases.get(id)
   if(!current)throw Error('Paciente no disponible.')
   const notes=new Map(record.notes.map(({reminderGrant,reminderPhone,...n})=>[n.id,n]))
   for(const n of current.notes)notes.set(n.id,n)
   await repo.db.professionalCases.update(id,{notes:[...notes.values()],contact:current.contact??record.contact})
   first||=id
  }
  return first
 }).then(id=>{repo.touch();return id})
}
