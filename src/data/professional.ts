import {repo} from './instance'
import type {ClinicalSnapshot} from '../domain/clinicalSnapshot'
import {newId} from '../domain/ids'
export interface ProfessionalNote {id:string;at:string;author:string;clinic:string;reason:string;findings:string;assessment:string;plan:string;followup?:string}
export interface ProfessionalCase {id:string;snapshot:ClinicalSnapshot;notes:ProfessionalNote[]}
/** Archivo local separado del diario. No se sincroniza como mascota ni se usa en widgets/voz. */
const KEY='professional:cases'
export async function professionalCases():Promise<ProfessionalCase[]>{
 return (await repo.db.meta.get(KEY))?.value as ProfessionalCase[]|undefined??[]
}
export async function importClinicalCase(snapshot:ClinicalSnapshot):Promise<string>{
 return repo.db.transaction('rw',repo.db.meta,async()=>{
  const rows=await professionalCases(),old=rows.find(c=>c.snapshot.pet.id===snapshot.pet.id)
  if(old){if(old.snapshot.exportedAt<=snapshot.exportedAt)old.snapshot=snapshot}
  else rows.push({id:newId(),snapshot,notes:[]})
  await repo.db.meta.put({key:KEY,value:rows});return old?.id??rows[rows.length-1].id
 }).then(id=>{repo.touch();return id})
}
export async function appendProfessionalNote(caseId:string,data:Omit<ProfessionalNote,'id'|'at'>):Promise<ProfessionalNote>{
 const note={...data,id:newId(),at:new Date().toISOString()}
 await repo.db.transaction('rw',repo.db.meta,async()=>{
  const rows=await professionalCases(),c=rows.find(x=>x.id===caseId)
  if(!c)throw Error('Patient not found')
  c.notes.push(note);await repo.db.meta.put({key:KEY,value:rows})
 })
 repo.touch();return note
}
export async function removeProfessionalCase(id:string){
 await repo.db.transaction('rw',repo.db.meta,async()=>{await repo.db.meta.put({key:KEY,value:(await professionalCases()).filter(c=>c.id!==id)})})
 repo.touch()
}
