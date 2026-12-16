import {toLocalDate,toInputDateTime} from '../domain/time'
import {repo} from './instance'
import type {ClinicalConsultation,OwnerGrant} from '../clinic/access'

export async function receiveAppointments(grant:OwnerGrant,notes:ClinicalConsultation[]){
 const db=repo.db
 let changed=false
 await db.transaction('rw',db.pets,db.meta,db.healthItems,async()=>{
   const pet=await db.pets.get(grant.petId)
   if(!pet||pet.deletedAt)return
   for(const n of notes){
     const at=new Date(n.at)
     if(n.booking){
       // Las versiones antiguas también creaban una visita al reservar.
       const legacy=await db.healthItems.get('vet-visit-'+grant.id+'-'+n.id)
       if(legacy&&!legacy.deletedAt){await db.healthItems.update(legacy.id,{deletedAt:new Date().toISOString()});changed=true}
     }else if(Number.isFinite(at.getTime())){
       const visitId='vet-visit-'+grant.id+'-'+n.id
       const sourceKey='source:'+visitId
       const detail=[n.name,n.clinic,n.findings,n.assessment,n.plan].filter(Boolean).join(' · ')
       const signature=JSON.stringify([n.at,n.reason,detail])
       if((await db.meta.get(sourceKey))?.value!==signature){
         const old=await db.healthItems.get(visitId),now=new Date().toISOString()
         await db.healthItems.put({...old,id:visitId,petId:grant.petId,kind:'visit',title:n.reason,
           date:toLocalDate(at),time:toInputDateTime(n.at).slice(11,16),
           completedAt:at.getTime()<=Date.now()?n.at:undefined,note:detail,source:'document',
           createdAt:old?.createdAt??now,updatedAt:now,deletedAt:null})
         await db.meta.put({key:sourceKey,value:signature})
         changed=true
       }
     }
     const id='vet-appointment-'+grant.id+'-'+n.id
     const key='source:'+id
     const previous=await db.meta.get(key)
     const date=n.followup??''
     if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))continue
     const time=date?n.followupTime||undefined:undefined
     if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))continue
     const signature=JSON.stringify([date,time,n.reason,n.name,n.clinic])
     if(!date&&!previous)continue
     const row=await db.healthItems.get(id)
     const note=[n.name,n.clinic].filter(Boolean).join(' · ')
     if(previous?.value===signature){
       if(!date && (!row || row.deletedAt))continue
       if(date && row && !row.deletedAt && row.kind==='visit' &&
          row.date===date && row.time===time && row.title===n.reason && row.note===note)continue
     }
     const now=new Date().toISOString()
     if(date){
       await db.healthItems.put({...row,id,petId:grant.petId,kind:'visit',title:n.reason,date,time,
         note,source:'document',
         createdAt:row?.createdAt??now,updatedAt:now,deletedAt:null})
     }else if(row&&!row.deletedAt){
       await db.healthItems.update(id,{deletedAt:now,updatedAt:now})
     }
     await db.meta.put({key,value:signature})
     changed=true
   }
 })
 if(changed)repo.touch()
}
