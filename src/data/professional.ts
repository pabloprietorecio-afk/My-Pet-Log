import {importEntries,type Entry} from '../domain/passport'
import {repo} from './instance'
import type {ClinicalSnapshot} from '../domain/clinicalSnapshot'
import {seedEventTypes} from '../domain/eventTypes'
import type {Entity,Pet} from '../domain/types'
import {newId} from '../domain/ids'
export interface ProfessionalNote {reminderGrant?:string;booking?:boolean;followupTime?:string;reminderPhone?:string;id:string;at:string;author:string;clinic:string;reason:string;findings:string;assessment:string;plan:string;followup?:string}
export interface ProfessionalCase extends Entity {cloud?:import('../clinic/privateSync').ClinicState;snapshot:ClinicalSnapshot;notes:ProfessionalNote[];contact?:{name:string;phone:string};shared?:{reader:string;grantId:string;expiresAt:number;version?:string}}
/** Archivo local separado del diario. No se sincroniza como mascota ni se usa en widgets/voz. */
export async function professionalCases(uid?:string):Promise<ProfessionalCase[]>{
 return (await repo.db.professionalCases.toArray()).filter(c=>!c.deletedAt&&(!c.cloud||c.cloud.uid===uid)&&(!c.shared||c.shared.reader===uid)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
}
export async function importClinicalCase(snapshot:ClinicalSnapshot,uid?:string):Promise<string>{
 return repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const rows=await repo.db.professionalCases.toArray(),old=rows.find(c=>!c.deletedAt&&!c.shared&&c.cloud?.uid===uid&&c.snapshot.pet.id===snapshot.pet.id)
  const now=new Date().toISOString()
  if(old&&!old.deletedAt){if(old.snapshot.exportedAt<=snapshot.exportedAt)await repo.db.professionalCases.put({...old,snapshot,updatedAt:now});return old.id}
  const id=newId();await repo.db.professionalCases.add({id,snapshot,cloud:uid?{uid}:undefined,notes:[],createdAt:now,updatedAt:now});return id
 }).then(id=>{repo.touch();return id})
}
type PatientFields = Pick<Pet,'name'|'species'|'speciesName'|'avatarStyle'|'sex'|'breed'|'birthDate'|'conditions'|'allergies'|'passport'|'ownerName'|'ownerPhone'>
export async function updateProfessionalPatient(id:string,fields:PatientFields,entries:Entry[]=[]){
 await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const c=await repo.db.professionalCases.get(id)
  if(!c||c.deletedAt||!fields.name.trim())throw Error('Missing patient')
  const updatedAt=new Date().toISOString()
  await repo.db.professionalCases.put({...c,updatedAt,snapshot:{...c.snapshot,healthItems:[...c.snapshot.healthItems,...importEntries(c.snapshot.pet.id,c.snapshot.healthItems,entries)],pet:{...c.snapshot.pet,...fields,updatedAt}}})
 })
 repo.touch()
 return id
}
export async function createProfessionalPatient(input:PatientFields,entries:Entry[]=[],uid?:string){
 const now=new Date().toISOString()
 const pet:Pet={...input,name:input.name.trim(),id:newId(),createdAt:now,updatedAt:now,vet:{}}
 if(!pet.name)throw Error('Missing patient')
 const snapshot:ClinicalSnapshot={format:'mimuko-clinical-v1',exportedAt:now,pet,types:seedEventTypes(pet.id,now,pet.species),events:[],treatments:[],doseLogs:[],healthItems:importEntries(pet.id,[],entries)}
 return importClinicalCase(snapshot,uid)
}
export async function appendProfessionalNote(caseId:string,data:Omit<ProfessionalNote,'id'|'at'>,at=new Date().toISOString()):Promise<ProfessionalNote>{
 const note={...data,id:newId(),at}
 await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const c=await repo.db.professionalCases.get(caseId)
  if(!c||c.deletedAt)throw Error('Patient not found')
  await repo.db.professionalCases.put({...c,notes:[...c.notes,note],updatedAt:new Date().toISOString()})
 })
 repo.touch();return note
}
export async function updateProfessionalNote(caseId:string,note:ProfessionalNote){
 await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const c=await repo.db.professionalCases.get(caseId)
  if(!c||c.deletedAt||!c.notes.some(n=>n.id===note.id))throw Error('Consultation not found')
  await repo.db.professionalCases.put({...c,notes:c.notes.map(n=>n.id===note.id?note:n),updatedAt:new Date().toISOString()})
 })
 repo.touch()
}
export async function removeProfessionalCase(id:string){
 const now=new Date().toISOString()
 await repo.db.professionalCases.update(id,{deletedAt:now,updatedAt:now})
 repo.touch()
}

export async function archiveSharedCase(snapshot:ClinicalSnapshot, notes:ProfessionalNote[], shared:NonNullable<ProfessionalCase['shared']>){
 const stored=await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const rows=await repo.db.professionalCases.toArray()
  const old=rows.find(c=>!c.deletedAt&&c.snapshot.pet.id===snapshot.pet.id&&c.shared?.reader===shared.reader)
   ??rows.find(c=>!c.deletedAt&&!c.shared&&!c.cloud&&c.snapshot.pet.id===snapshot.pet.id)
  const merged=new Map(old?.notes.map(note=>[note.id,note]))
  for(const note of notes)merged.set(note.id,{...note,reminderGrant:shared.grantId})
  const updates={snapshot,notes:Array.from(merged.values()),shared}
  if(old&&JSON.stringify([old.snapshot,old.notes,old.shared])===JSON.stringify([snapshot,updates.notes,shared]))return {id:old.id,changed:false}
  const now=new Date().toISOString()
  const id=old?.id??newId()
  await repo.db.professionalCases.put({...old,id,createdAt:old?.createdAt??now,updatedAt:now,...updates})
  return {id,changed:true}
 })
 if(stored.changed)repo.touch()
 return stored.id
}

export async function refreshArchivedSnapshot(id:string, grantId:string, previousVersion:string|undefined, snapshot:ClinicalSnapshot, version:string){
 const changed=await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
  const row=await repo.db.professionalCases.get(id)
  if(!row||row.deletedAt||row.shared?.grantId!==grantId||row.shared.version!==previousVersion)return false
  await repo.db.professionalCases.update(id,{snapshot,shared:{...row.shared,version},updatedAt:new Date().toISOString()})
  return true
 })
 if(changed)repo.touch()
}
