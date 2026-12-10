import {repo} from './instance'
import type {ClinicalSnapshot} from '../domain/clinicalSnapshot'
import {seedEventTypes} from '../domain/eventTypes'
import type {Entity,Pet,Species,Sex} from '../domain/types'
import {newId} from '../domain/ids'
export interface ProfessionalNote {id:string;at:string;author:string;clinic:string;reason:string;findings:string;assessment:string;plan:string;followup?:string}
export interface ProfessionalCase extends Entity {snapshot:ClinicalSnapshot;notes:ProfessionalNote[]}
/** Archivo local separado del diario. No se sincroniza como mascota ni se usa en widgets/voz. */
export async function professionalCases():Promise<ProfessionalCase[]>{
 return (await repo.db.professionalCases.toArray()).filter(c=>!c.deletedAt).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
}
export async function importClinicalCase(snapshot:ClinicalSnapshot):Promise<string>{
 return repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const rows=await repo.db.professionalCases.toArray(),old=rows.find(c=>c.snapshot.pet.id===snapshot.pet.id)
  const now=new Date().toISOString()
  if(old&&!old.deletedAt){if(old.snapshot.exportedAt<=snapshot.exportedAt)await repo.db.professionalCases.put({...old,snapshot,updatedAt:now});return old.id}
  const id=newId();await repo.db.professionalCases.add({id,snapshot,notes:[],createdAt:now,updatedAt:now});return id
 }).then(id=>{repo.touch();return id})
}
export async function createProfessionalPatient(input:{name:string;species:Species;sex:Sex;breed?:string;birthDate?:string;conditions:string[];allergies:string[]}){
 const now=new Date().toISOString()
 const pet:Pet={...input,name:input.name.trim(),id:newId(),createdAt:now,updatedAt:now,vet:{}}
 if(!pet.name)throw Error('Missing patient')
 const snapshot:ClinicalSnapshot={format:'mimuko-clinical-v1',exportedAt:now,pet,types:seedEventTypes(pet.id,now,pet.species),events:[],treatments:[],doseLogs:[],healthItems:[]}
 return importClinicalCase(snapshot)
}
export async function appendProfessionalNote(caseId:string,data:Omit<ProfessionalNote,'id'|'at'>):Promise<ProfessionalNote>{
 const note={...data,id:newId(),at:new Date().toISOString()}
 await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const c=await repo.db.professionalCases.get(caseId)
  if(!c||c.deletedAt)throw Error('Patient not found')
  await repo.db.professionalCases.put({...c,notes:[...c.notes,note],updatedAt:note.at})
 })
 repo.touch();return note
}
export async function removeProfessionalCase(id:string){
 const now=new Date().toISOString()
 await repo.db.professionalCases.update(id,{deletedAt:now,updatedAt:now})
 repo.touch()
}
