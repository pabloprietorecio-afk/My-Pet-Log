import {repo} from './instance'
import type {ClinicalConsultation,OwnerGrant} from '../clinic/access'

export async function receiveAppointments(grant:OwnerGrant,notes:ClinicalConsultation[]){
 const db=repo.db
 let changed=false
 await db.transaction('rw',db.pets,db.meta,db.healthItems,async()=>{
   const pet=await db.pets.get(grant.petId)
   if(!pet||pet.deletedAt)return
   for(const n of notes){
     const id='vet-appointment-'+grant.id+'-'+n.id
     const key='source:'+id
     const previous=await db.meta.get(key)
     const date=n.followup??''
     if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))continue
     const time=date?n.followupTime||undefined:undefined
     if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))continue
     const signature=JSON.stringify([date,time,n.reason,n.name,n.clinic])
     if(previous?.value===signature||(!date&&!previous))continue
     const row=await db.healthItems.get(id)
     const now=new Date().toISOString()
     if(date){
       await db.healthItems.put({...row,id,petId:grant.petId,kind:'visit',title:n.reason,date,time,
         note:[n.name,n.clinic].filter(Boolean).join(' · '),source:'document',
         createdAt:row?.createdAt??now,updatedAt:now,deletedAt:null})
     }else if(row&&!row.completedAt){
       await db.healthItems.update(id,{deletedAt:now,updatedAt:now})
     }
     await db.meta.put({key,value:signature})
     changed=true
   }
 })
 if(changed)repo.touch()
}
