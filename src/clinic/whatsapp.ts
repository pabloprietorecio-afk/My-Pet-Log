import {getFunctions,httpsCallable} from 'firebase/functions'
import {getApp} from 'firebase/app'
import {repo} from '../data/instance'
import {vetAccess} from './access'

export type ReminderStatus={date:string;time:string;days:number;state:string}
type Job={id:string;legacy?:boolean;grant?:string;iv?:string;date?:string;time?:string;phone?:string}
type Pending={uid:string;revision:string|number;zone:string;job:Job}
export async function whatsapp(action:string,data:Record<string,unknown>={}){
 const service=getFunctions(getApp('mimuko-clinic-vet'),'europe-west1')
 const call=httpsCallable<Record<string,unknown>,{url?:string;number?:string;template?:string;items?:ReminderStatus[]}>(service,'clinicWhatsApp')
 return (await call({action,...data})).data
}
const prefix='wa-reminder:'
async function deliver(key:string,p:Pending){
 const {job}=p,enabled=!!(job.date&&job.phone)
 await whatsapp('schedule',{...job,enabled,consent:enabled,zone:p.zone})
 await repo.db.transaction('rw',repo.db.meta,async()=>{
  const latest=(await repo.db.meta.get(key))?.value as Pending|undefined
  if(latest?.revision===p.revision)await repo.db.meta.delete(key)
 })
}
export async function queueReminder(uid:string,job:Job){
 const key=prefix+uid+':'+(job.grant??'local')+':'+job.id
 const pending={uid,job,revision:crypto.randomUUID(),zone:Intl.DateTimeFormat().resolvedOptions().timeZone}
 await repo.db.meta.put({key,value:pending})
 try{await deliver(key,pending);return true}catch{return false}
}
export async function retryReminders(){
 const uid=(await vetAccess().professionalSession())?.uid
 if(!uid)return
 const rows=await repo.db.meta.where('key').startsWith(prefix+uid+':').toArray()
 for(const row of rows){
  const pending=row.value as Pending
  if(!pending.job.grant)pending.job={id:pending.job.id,legacy:true}
  await deliver(row.key,pending).catch(()=>false)
 }
}
