import type {DoseLog,EventType,HealthItem,LogEvent,Treatment} from './types'
import {describeEvent,presetIsSymptom} from './eventTypes'
import {clinicalItem,healthLabel,healthEmoji,preventionDetail} from './health'
import {doseText,recordedDose,duplicateDoseKeys,slotKey,reconciliationLabels} from './schedule'
import {parseLocalDate,toLocalDate,withTime,addDays,startOfLocalDay,endOfLocalDay} from './time'
import {tl} from '../i18n'
export type HistoryScale='day'|'week'|'month'|'quarter'|'year'|'life'
export type HistoryCategory='care'|'symptoms'|'medicine'|'clinical'
export interface ClinicalEntry {
 id:string;at:string;title:string;detail:string;category:HistoryCategory;icon:string;milestone:boolean;
 source:'owner'|'document'|'professional'|'accredited';absence?:boolean;dateOnly?:boolean;attachment?:HealthItem['attachment'];photo?:string;weight?:{value:number;unit:string}
}
export const SCALE_DAYS:Record<Exclude<HistoryScale,'life'>,number>={day:1,week:7,month:30,quarter:90,year:365}
export function historyWindow(scale:HistoryScale,anchor:Date,earliest:Date,now:Date){
 const to=new Date(Math.min(endOfLocalDay(anchor).getTime(),now.getTime()))
 const from=scale==='life'?startOfLocalDay(earliest):startOfLocalDay(addDays(to,1-SCALE_DAYS[scale]))
 return {from,to}
}
export function clinicalHistory(petId:string,types:EventType[],events:LogEvent[],treatments:Treatment[],logs:DoseLog[],health:HealthItem[],now:Date):ClinicalEntry[]{
 const tt=new Map(types.filter(t=>t.petId===petId).map(t=>[t.id,t]))
 const tx=new Map(treatments.filter(t=>t.petId===petId).map(t=>[t.id,t]))
 const entries:ClinicalEntry[]=[]
 const localLogs=logs.filter(l=>l.petId===petId&&!l.deletedAt)
 const conflicts=duplicateDoseKeys(localLogs)
 const reconciled=reconciliationLabels(localLogs)
 for(const e of events){
   if(e.deletedAt||e.petId!==petId)continue
   const t=tt.get(e.typeId)
   if(!t)continue
   const symptom=presetIsSymptom(t)
   const milestone=t.key==='vet'||(symptom&&e.level===3&&e.presence!=='absent')
   const weight=t.key==='weight'&&typeof e.value==='number'&&Number.isFinite(e.value)&&e.value>0?{value:e.value,unit:e.unit??t.unit??'kg'}:undefined
   entries.push({id:'event:'+e.id,at:e.at,title:t.label,detail:describeEvent(t,e),category:t.key==='vet'?'clinical':symptom?'symptoms':'care',icon:t.emoji,milestone,source:'owner',photo:e.photo,weight,absence:e.presence==='absent'})
 }
 for(const l of localLogs){
   const t=l.treatmentId?tx.get(l.treatmentId):undefined,d=recordedDose(l,t)
   const conflict=!!l.treatmentId&&!!l.scheduledAt&&conflicts.has(slotKey(l.treatmentId,l.scheduledAt))
   entries.push({id:'dose:'+l.id,at:l.at,title:d.name,detail:[d.dose,l.status==='given'?tl('Administrada'):tl('Omitida'),conflict?tl('Posible duplicado: revisar historial'):reconciled.get(l.id)==='duplicate'?tl('Registro duplicado conciliado'):reconciled.get(l.id)==='selected'?tl('Referencia conciliada'):undefined,l.note].filter(Boolean).join(' · '),category:'medicine',icon:'💊',milestone:conflict,source:'owner'})
 }
 for(const t of tx.values()){
   if(t.deletedAt)continue
   const add=(date:string,title:string,id:string,exact?:string)=>entries.push({id,at:exact??withTime(parseLocalDate(date),'12:00').toISOString(),title,detail:[t.name,doseText(t),t.notes].filter(Boolean).join(' · '),category:'medicine',icon:'💊',milestone:true,dateOnly:!exact,source:'owner'})
   if(t.startDate<=toLocalDate(now))add(t.startDate,t.revisionOf?tl('Cambio de pauta'):tl('Inicio de tratamiento'),'start:'+t.id,t.effectiveFrom)
   if(t.effectiveUntil)add(t.startDate,tl('Fin de tratamiento'),'end:'+t.id,t.effectiveUntil)
   else if(t.endDate&&t.endDate<toLocalDate(now))add(t.endDate,tl('Fin de tratamiento'),'end:'+t.id)
 }
 for(const h of health){
   if(h.petId!==petId||!clinicalItem(h)||!h.completedAt)continue
   entries.push({id:'health:'+h.id,at:h.completedAt,title:h.title,detail:[healthLabel(h.kind),preventionDetail(h),h.note,h.extractedText].filter(Boolean).join(' · '),category:'clinical',icon:healthEmoji(h.kind),milestone:true,source:h.source,attachment:h.attachment})
 }
 return entries.filter(e=>Number.isFinite(Date.parse(e.at))&&Date.parse(e.at)<=now.getTime()).sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id))
}
export function groupHistory(entries:ClinicalEntry[],scale:HistoryScale){
 const groups=new Map<string,ClinicalEntry[]>()
 for(const e of entries){
  const day=toLocalDate(new Date(e.at))
  const k=scale==='life'||scale==='year'?day.slice(0,7):day
  const list=groups.get(k)??[];list.push(e);groups.set(k,list)
 }
 return [...groups].map(([key,items])=>({key,items,milestones:items.filter(i=>i.milestone)}))
}
export function symptomComparison(entries:ClinicalEntry[],date:string,now:Date){
 const pivot=parseLocalDate(date),start=startOfLocalDay(addDays(pivot,-7)),end=endOfLocalDay(addDays(pivot,6))
 const stats=(from:Date,to:Date)=>{
  const items=entries.filter(e=>Date.parse(e.at)>=from.getTime()&&Date.parse(e.at)<=to.getTime())
  const symptoms=items.filter(e=>e.category==='symptoms'&&!e.absence)
  const counts=new Map<string,number>()
  for(const s of symptoms)counts.set(s.title,(counts.get(s.title)??0)+1)
  return {days:new Set(items.filter(e=>e.id.startsWith('event:')||e.id.startsWith('dose:')).map(e=>toLocalDate(new Date(e.at)))).size,counts}
 }
 return {before:stats(start,new Date(pivot.getTime()-1)),after:stats(pivot,new Date(Math.min(now.getTime(),end.getTime())))}
}
