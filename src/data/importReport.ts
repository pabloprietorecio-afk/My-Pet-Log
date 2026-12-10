import {importSnapshot} from './importSnapshot'
import {repo} from './instance'
import {formatTime,toLocalDate} from '../domain/time'
import type {Incoming} from '../report/readReport'
import type {HealthItem} from '../domain/types'

export async function importReport(incoming:Incoming,target:string,professional:boolean){
 if(incoming.report.snapshot)return importSnapshot(incoming.report.snapshot,target,professional)
 const {notes,patient}=incoming.report
 const now=new Date().toISOString()
 const rows:HealthItem[]=notes.map(n=>({
   id:JSON.stringify(['report',target,patient,n.id]),petId:target,
   kind:n.author?'visit':'document',title:n.reason,completedAt:n.at,
   date:toLocalDate(new Date(n.at)),time:formatTime(n.at),
   note:[n.author,n.clinic,n.findings,n.assessment,n.plan,n.followup].filter(Boolean).join('\n'),
   source:'document',attachment:incoming.original,createdAt:now,updatedAt:now
 }))
 let added=0
 if(professional){
   await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
     const c=await repo.db.professionalCases.get(target)
     if(!c||c.deletedAt)throw Error('Paciente no disponible')
     const ids=new Set(c.notes.map(n=>n.id))
     const imported=notes.flatMap((n,i)=>{
       if(ids.has(rows[i].id)||ids.has(n.id))return []
       ids.add(rows[i].id)
       return [{...n,id:rows[i].id}]
     })
     added=imported.length
     if(added){
       if(incoming.original){
         const documents=rows.map(r=>({...r,petId:c.snapshot.pet.id}))
         await repo.db.professionalCases.put({...c,updatedAt:now,notes:[...c.notes,...imported],snapshot:{...c.snapshot,healthItems:[...c.snapshot.healthItems,...documents]}})
       }else await repo.db.professionalCases.put({...c,updatedAt:now,notes:[...c.notes,...imported]})
     }
   })
 }else{
   await repo.db.transaction('rw',repo.db.pets,repo.db.healthItems,async()=>{
     const pet=await repo.db.pets.get(target)
     if(!pet||pet.deletedAt)throw Error('Mascota no disponible')
     for(const row of rows)if(!await repo.db.healthItems.get(row.id)){
       await repo.db.healthItems.add(row)
       added++
     }
   })
 }
 if(added)repo.touch()
 return added
}
