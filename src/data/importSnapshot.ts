import {repo} from './instance'
import type {ClinicalSnapshot} from '../domain/clinicalSnapshot'
import type {Entity} from '../domain/types'

function append<T extends Entity>(old:T[],received:T[]){
 const ids=new Set(old.map(x=>x.id))
 return [...old,...received.filter(x=>!ids.has(x.id))]
}
async function remap(s:ClinicalSnapshot,target:string){
 const key=async(id:string)=>{
   if(s.pet.id===target)return id
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([target,s.pet.id,id])))
   return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
 }
 const entity=async<T extends Entity>(x:T)=>({...x,id:await key(x.id),petId:target})
 return {
   types:await Promise.all(s.types.map(entity)),
   events:await Promise.all(s.events.map(async e=>({...await entity(e),typeId:await key(e.typeId)}))),
   healthItems:await Promise.all(s.healthItems.map(entity)),
   treatments:await Promise.all(s.treatments.map(entity)),
   doseLogs:await Promise.all(s.doseLogs.map(async l=>({...await entity(l),treatmentId:l.treatmentId?await key(l.treatmentId):undefined,
     reconciliation:l.reconciliation?{...l.reconciliation,selectedId:await key(l.reconciliation.selectedId),members:await Promise.all(l.reconciliation.members.map(key))}:undefined})))
 }
}
export async function importSnapshot(s:ClinicalSnapshot,target:string,professional:boolean){
 const db=repo.db
 const dest=professional?(await db.professionalCases.get(target))?.snapshot.pet.id:target
 if(!dest)throw Error('Paciente no disponible')
 const data=await remap(s,dest)
 let added=0
 if(professional){
   await db.transaction('rw',db.professionalCases,async()=>{
     const c=await db.professionalCases.get(target)
     if(!c||c.deletedAt)throw Error('Paciente no disponible')
     const old=c.snapshot
     const snapshot={...old,types:append(old.types,data.types),events:append(old.events,data.events),
       healthItems:append(old.healthItems,data.healthItems),treatments:append(old.treatments,data.treatments),doseLogs:append(old.doseLogs,data.doseLogs)}
     for(const k of Object.keys(data) as (keyof typeof data)[])added+=snapshot[k].length-old[k].length
     if(added)await db.professionalCases.put({...c,snapshot,updatedAt:new Date().toISOString()})
   })
 }else{
   await db.transaction('rw',[db.pets,db.eventTypes,db.events,db.healthItems,db.treatments,db.doseLogs],async()=>{
     const pet=await db.pets.get(target)
     if(!pet||pet.deletedAt)throw Error('Mascota no disponible')
     for(const k of Object.keys(data) as (keyof typeof data)[]){
       const table=db.table(k==='types'?'eventTypes':k)
       for(const row of data[k]){
         const previous=await table.get(row.id)
         if(previous&&previous.petId!==target)throw Error('El registro pertenece a otra mascota.')
         if(!previous){await table.add(row);added++}
       }
     }
   })
 }
 if(added)repo.touch()
 return added
}
