import {parseClinicalSnapshot,type ClinicalSnapshot} from '../domain/clinicalSnapshot'
import type {ReportModel} from '../domain/report'
import type {ProfessionalNote} from '../data/professional'

export interface PortableReport {version:1; patient:string; notes:ProfessionalNote[];snapshot?:ClinicalSnapshot}
const prefix='MIMUKO_REPORT_V1:'

export function entry(id:string,at:string,reason:string,findings:string):ProfessionalNote {
  return {id,at,reason,findings,author:'',clinic:'',assessment:'',plan:''}
}

export function ownerReport(m:ReportModel):PortableReport {
  const overview=[
    ...m.pet.conditions,...m.pet.allergies,
    ...m.currentTreatments.map(t=>[t.name,t.dose,t.schedule].join(' · ')),
    ...m.summary.map(s=>s.label+': '+s.value),
    ...m.ownerNotes.map(n=>[n.when,n.label,n.text].join(' · '))
  ].join('\n')
  const notes=[entry('period:'+m.period.from+':'+m.period.to,m.period.to,m.period.label,overview)]
  for(const day of m.timeline) for(const [index,item] of day.items.entries()){
    notes.push(entry(item.sourceId??item.at+':'+index,item.at,item.label,item.detail))
  }
  return {version:1,patient:m.pet.name,notes,snapshot:m.snapshot}
}
export function encodeReport(report:PortableReport){
  const bytes=new TextEncoder().encode(JSON.stringify(report,(key,value)=>key==='reminderPhone'?undefined:value))
  let binary=''
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return prefix+btoa(binary)
}
export function decodeReport(value:string):PortableReport|null{
  if(!value.startsWith(prefix))return null
  const report=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.slice(prefix.length)),c=>c.charCodeAt(0))))
  if(report.version!==1||typeof report.patient!=='string'||!Array.isArray(report.notes)||!report.notes.length)throw Error('Informe no válido')
  for(const n of report.notes){
    if(n)delete n.reminderPhone
    if(!n||!['id','at','author','clinic','reason','findings','assessment','plan'].every(k=>typeof n[k]==='string')||
      !n.id||!n.reason||!Number.isFinite(Date.parse(n.at))||(n.followup!==undefined&&typeof n.followup!=='string'))throw Error('Registro no válido')
  }
  if(report.snapshot)report.snapshot=parseClinicalSnapshot(JSON.stringify(report.snapshot))
  return report
}
