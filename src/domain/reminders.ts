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
