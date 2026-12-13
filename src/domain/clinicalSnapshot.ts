import {validStyle} from './portraits'
import type {BackupData} from '../data/repository'
import type {Pet,EventType,LogEvent,Treatment,DoseLog,HealthItem} from './types'
import {clinicalItem} from './health'
import {parseBackup,BACKUP_FORMAT} from '../data/backup'
import {SCHEMA_VERSION} from './types'
import {tl} from '../i18n'
export interface ClinicalSnapshot {
 format:'mimuko-clinical-v1';exportedAt:string;pet:Pet;types:EventType[];events:LogEvent[];treatments:Treatment[];doseLogs:DoseLog[];healthItems:HealthItem[]
}
export function clinicalSnapshot(data:BackupData,petId:string,documents=false,now=new Date(),includeContact=false):ClinicalSnapshot {
 const p=data.pets.find(p=>p.id===petId&&!p.deletedAt)
 if(!p)throw Error(tl('Mascota no encontrada'))
 // Nunca se envían gastos, seguros, notas generales del perfil ni claves de sincronización.
 const pet:Pet={id:p.id,createdAt:p.createdAt,updatedAt:p.updatedAt,name:p.name,species:p.species,...(p.species==="other"?{speciesName:p.speciesName}:{}),sex:p.sex,birthDate:p.birthDate,breed:p.breed,...(validStyle(p.species,p.avatarStyle)?{avatarStyle:p.avatarStyle}:{}),conditions:[...p.conditions],allergies:[...p.allergies],vet:{},...(documents?{photo:p.photo,passport:p.passport}:{})}
 if(includeContact){
  if(typeof p.ownerName==='string')pet.ownerName=p.ownerName.trim().slice(0,120)
  if(typeof p.ownerPhone==='string')pet.ownerPhone=p.ownerPhone.trim().slice(0,32)
 }
 const types=data.eventTypes.filter(t=>t.petId===petId&&!t.deletedAt)
 const ids=new Set(types.map(t=>t.id))
 const events=data.events.filter(e=>e.petId===petId&&!e.deletedAt&&ids.has(e.typeId)&&e.at<=now.toISOString()).map(e=>({...e,photo:documents?e.photo:undefined}))
 const treatments=data.treatments.filter(t=>t.petId===petId&&!t.deletedAt)
 const doseLogs=data.doseLogs.filter(l=>l.petId===petId&&!l.deletedAt&&l.at<=now.toISOString()).map(l=>({...l,recordedBy:undefined}))
 const healthItems=(data.healthItems??[]).filter(h=>h.petId===petId&&clinicalItem(h)&&!!h.completedAt).map(h=>({...h,recordedBy:undefined,attachment:documents?h.attachment:undefined,extractedText:undefined}))
 return {format:'mimuko-clinical-v1',exportedAt:now.toISOString(),pet,types,events,treatments,doseLogs,healthItems}
}
export function parseClinicalSnapshot(text:string,includeContact=false):ClinicalSnapshot {
 try{
  const s=JSON.parse(text) as ClinicalSnapshot
  if(s.format!=='mimuko-clinical-v1'||!Number.isFinite(Date.parse(s.exportedAt))||!s.pet||!['dog','cat','rodent','reptile','rabbit','bird','other'].includes(s.pet.species)||(s.pet.species==='other'&&(typeof s.pet.speciesName!=='string'||!s.pet.speciesName.trim()||s.pet.speciesName.length>80))||!Array.isArray(s.pet.conditions)||!Array.isArray(s.pet.allergies))throw Error()
  const b=parseBackup(JSON.stringify({format:BACKUP_FORMAT,schemaVersion:SCHEMA_VERSION,exportedAt:s.exportedAt,deviceId:'clinical',data:{pets:[s.pet],eventTypes:s.types,events:s.events,treatments:s.treatments,doseLogs:s.doseLogs,healthItems:s.healthItems}}))
  return clinicalSnapshot(b.data,s.pet.id,true,new Date(s.exportedAt),includeContact)
 }catch{throw Error(tl('El archivo clínico no es válido.'))}
}
