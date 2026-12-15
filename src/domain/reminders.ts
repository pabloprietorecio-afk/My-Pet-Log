import type {DoseLog,HealthItem,Treatment,Settings} from './types'
import {addDays,endOfLocalDay,parseLocalDate,withTime,isValidTime} from './time'
import {slotsInRange,indexLogs,slotKey} from './schedule'
export const DEFAULT_REMINDERS: NonNullable<Settings['reminders']>={enabled:false,medication:true,agenda:true,leadMinutes:0}
/** Avisos de revisión, no órdenes de administración. Sin datos clínicos en Android. */
export function reminderTimes(treatments:Treatment[],logs:DoseLog[],items:HealthItem[],settings:NonNullable<Settings['reminders']>,now:Date):number[]{
 if(!settings.enabled)return []
 const end=endOfLocalDay(addDays(now,60)),index=indexLogs(logs),out=new Set<number>()
 const lead=Math.min(1440,Math.max(0,Number(settings.leadMinutes)||0))*60000
 const add=(at:Date)=>{const when=at.getTime()-lead;if(when>now.getTime()+1000&&when<=end.getTime())out.add(when)}
 if(settings.medication)for(const t of treatments){
   for(const s of slotsInRange(t,now,end))if(!index.has(slotKey(t.id,s.scheduledAt)))add(s.at)
 }
 if(settings.agenda)for(const h of items){
   if(h.deletedAt||h.completedAt)continue
   const date=parseLocalDate(h.date)
   add(withTime(date,h.time&&isValidTime(h.time)?h.time:'09:00'))
 }
 return [...out].sort((a,b)=>a-b).slice(0,512)
}

export interface AppointmentReminder{key:string;at:number;leadDays:7|1;petName:string;clinic?:string;date:string;time?:string;reason:string}
/** Avisos de cita veterinaria: una semana antes y un día antes, a las 10:00 locales.
 *  Solo entran los avisos aún futuros; las citas pasadas, completadas o borradas no avisan. */
export function appointmentReminders(items:HealthItem[],pets:{id:string;name:string;deletedAt?:string|null;vet?:{clinic?:string}}[],settings:NonNullable<Settings['reminders']>,now:Date):AppointmentReminder[]{
 if(!settings.enabled||!settings.agenda)return []
 const byId=new Map(pets.filter(p=>!p.deletedAt).map(p=>[p.id,p])),out:AppointmentReminder[]=[],seen=new Set<string>()
 for(const h of items){
  if(h.kind!=='visit'||h.deletedAt||h.completedAt)continue
  const pet=byId.get(h.petId);if(!pet)continue
  const day=parseLocalDate(h.date)
  if(!Number.isFinite(day.getTime()))continue
  const appt=withTime(day,h.time&&isValidTime(h.time)?h.time:'23:59')
  if(appt.getTime()<=now.getTime())continue
  const noteParts=(h.note??'').split(' · ').map(s=>s.trim()).filter(Boolean)
  const clinic=pet.vet?.clinic?.trim()||(h.source==='document'&&noteParts.length>1?noteParts[noteParts.length-1]:undefined)
  for(const leadDays of [7,1] as const){
   const at=withTime(addDays(day,-leadDays),'10:00').getTime()
   const key=h.id+':'+leadDays
   if(at>now.getTime()+1000&&!seen.has(key)){seen.add(key);out.push({key,at,leadDays,petName:pet.name,clinic,date:h.date,time:h.time&&isValidTime(h.time)?h.time:undefined,reason:h.title})}
  }
 }
 return out.sort((a,b)=>a.at-b.at).slice(0,256)
}
