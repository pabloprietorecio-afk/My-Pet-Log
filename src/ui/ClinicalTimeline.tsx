import {DictateField} from './DictateField'
import {matchesEntry,searchTerms} from '../domain/clinicalSearch'
import {CLINIC_ENABLED,ownerAccess} from '../clinic/access'
import {savedGrants} from '../clinic/grants'
import {useEffect,useMemo,useState} from 'react'
import {useDoseLogs,useEventTypes,useEvents,useHealthItems,useNow,useTreatments} from '../data/hooks'
import {clinicalHistory,groupHistory,historyWindow,SCALE_DAYS,symptomComparison,type ClinicalEntry,type HistoryScale,type HistoryCategory} from '../domain/clinicalHistory'
import {addDays,formatDateShort,formatDateTime,formatNumber,formatTime,parseLocalDate,toLocalDate} from '../domain/time'
import {locale,tl} from '../i18n'
import type {Pet} from '../domain/types'
import {Sheet} from './components'
import {IconBack,IconNext,IconChart,IconList,IconDoc,IconPill,IconToday} from './icons'
import {attachmentBlob} from '../platform/invoice'
import {shareFile} from '../platform/files'
const SCALES:HistoryScale[]=['day','week','month','quarter','year','life']
function scaleLabel(s:HistoryScale){return ({day:'24 h',week:tl('7 días'),month:tl('30 días'),quarter:tl('90 días'),year:tl('1 año'),life:tl('Toda la vida')})[s]}
function categoryLabel(c:HistoryCategory){return ({care:tl('Cuidados'),symptoms:tl('Síntomas'),medicine:tl('Medicación'),clinical:tl('Archivo sanitario')})[c]}
export function ClinicalTimeline({pet}:{pet:Pet}){
 const now=useNow(60_000),types=useEventTypes(pet.id),events=useEvents(pet.id),logs=useDoseLogs(pet.id),treatments=useTreatments(pet.id),health=useHealthItems(pet.id)
 const [consultations,setConsultations]=useState<ClinicalEntry[]>([])
 const [remoteError,setRemoteError]=useState(false)
 useEffect(()=>{
  let alive=true
  setConsultations([]);setRemoteError(false)
  if(!CLINIC_ENABLED)return
  async function load(){
   const access=ownerAccess(), session=await access.ownerSession()
   if(!session)return
   const grants=(await savedGrants(session.uid)).filter(g=>g.petId===pet.id)
   const results=await Promise.allSettled(grants.map(async g=>(await access.consultations(g)).map(n=>({
    id:'verified:'+g.id+':'+n.id,at:n.at,title:n.reason,
    detail:[n.name,n.clinic,n.findings,n.assessment,n.plan,n.followup].filter(Boolean).join(' · '),
    category:'clinical' as const,icon:'🩺',milestone:true,source:'accredited' as const
   }))))
   if(alive){
    setRemoteError(results.some(r=>r.status==='rejected'))
    setConsultations(results.flatMap(r=>r.status==='fulfilled'?r.value:[]))
   }
  }
  void load().catch(()=>{if(alive)setRemoteError(true)})
  return ()=>{alive=false}
 },[pet.id])
 const entries=useMemo(()=>[...consultations,...clinicalHistory(pet.id,types??[],events??[],treatments??[],logs??[],health??[],now)].sort((a,b)=>b.at.localeCompare(a.at)),[consultations,pet.id,types,events,logs,treatments,health,now])
 const ready=!!(types&&events&&logs&&treatments&&health)
 return <>{remoteError&&<p role="status">{tl('No se pudieron cargar las consultas compartidas.')}</p>}<HistoryView key={pet.id} patient={pet.name} entries={entries} now={now} ready={ready}/></>
}
export function HistoryView({entries,now,ready=true,initialQuery='',patient,onConsultation}:{initialQuery?:string;patient?:string;onConsultation?:(id:string)=>void;entries:ClinicalEntry[];now:Date;ready?:boolean}){
 const [scale,setScale]=useState<HistoryScale>('month'),[anchor,setAnchor]=useState(''),[filter,setFilter]=useState<HistoryCategory|'all'>('all'),[only,setOnly]=useState(false),[open,setOpen]=useState<string[]>([]),[detail,setDetail]=useState<ClinicalEntry|null>(null),[limit,setLimit]=useState(24),[pivot,setPivot]=useState('')
 const [query,setQuery]=useState(initialQuery)
 const terms=useMemo(()=>searchTerms(query),[query])
 const results=useMemo(()=>terms.length?entries.filter(e=>matchesEntry(terms,e,patient)):[],[entries,terms,patient])
 function showEntry(e:ClinicalEntry){
  if(onConsultation&&(e.id.startsWith('consult:')||e.id.startsWith('verified:')))onConsultation(e.id.slice(e.id.indexOf(':')+1))
  else setDetail(e)
 }
 const earliest=entries.length?new Date(entries[entries.length-1].at):now
 const current=anchor?parseLocalDate(anchor):now
 const {from,to}=historyWindow(scale,current,earliest,now)
 const inWindow=entries.filter(e=>Date.parse(e.at)>=from.getTime()&&Date.parse(e.at)<=to.getTime())
 const shown=inWindow.filter(e=>(filter==='all'||e.category===filter)&&(!only||e.milestone))
 const groups=groupHistory(shown,scale)
 const milestones=inWindow.filter(e=>e.milestone)
 const move=(direction:number)=>{if(scale==='life')return;setAnchor(toLocalDate(new Date(Math.min(now.getTime(),Math.max(earliest.getTime(),addDays(current,SCALE_DAYS[scale]*direction).getTime())))));setOpen([]);setLimit(24)}
 const change=(s:HistoryScale)=>{setScale(s);setOpen([]);setLimit(24);if(s==='life')setAnchor('')}
 const comparison=pivot?symptomComparison(entries,pivot,now):null
 const starts=entries.filter(e=>e.id.startsWith('start:'))
 const weight=inWindow.filter(e=>e.weight).reverse()
 const unit=weight[weight.length-1]?.weight?.unit
 const points=weight.filter(e=>e.weight?.unit===unit)
 const values=points.map(e=>e.weight!.value)
 const low=values.length?Math.min(...values):0,high=values.length?Math.max(...values):0
 const span=Math.max(1,to.getTime()-from.getTime())
 const x=(t:string)=>18+284*Math.max(0,Math.min(1,(Date.parse(t)-from.getTime())/span))
 const y=(v:number)=>98-76*(high===low?.5:(v-low)/(high-low))
 const names=comparison?[...new Set([...comparison.before.counts.keys(),...comparison.after.counts.keys()])]:[]
 const toggle=(k:string)=>setOpen(v=>v.includes(k)?v.filter(a=>a!==k):[...v,k])
 return <section className="chronology">
  <header className="chronology-heading"><div><small>{tl('Historia clínica')}</small><h2>{tl('Línea de tiempo')}</h2></div><span className="timeline-number">{inWindow.length}<small>{tl('registros')}</small></span></header>
  <label className="field"><span className="lbl">{tl('Buscar en todo el historial')}</span>
   <DictateField value={query} onChange={v=>{setQuery(v);setLimit(24)}} placeholder={tl('Medicamento, motivo o palabra')}/>
  </label>
  {terms.length>0?<div className="timeline-groups">
   {!ready?<p role="status">{tl('Preparando…')}</p>:<p role="status">{results.length} {tl('registros')}</p>}
   {results.slice(0,limit).map(e=><button key={e.id} className="list-item" onClick={()=>showEntry(e)}>
    <span className="txt"><small>{formatDateTime(e.at)}</small><b>{e.title}</b><span>{e.detail}</span></span><IconNext/>
   </button>)}
   {results.length>limit&&<button className="btn block" onClick={()=>setLimit(n=>n+24)}>{tl('Ver más')}</button>}
  </div>:<>
  <div className="timeline-scales" role="group" aria-label={tl('Periodo del informe')}>{SCALES.map(s=><button key={s} onClick={()=>change(s)} aria-pressed={scale===s}>{scaleLabel(s)}</button>)}</div>
  <div className="timeline-date"><button className="icon-btn" disabled={scale==='life'||from<=earliest} onClick={()=>move(-1)} aria-label={tl('Anterior')}><IconBack/></button><div><b>{formatDateShort(from)} — {formatDateShort(to)}</b><input type="date" aria-label={tl('Hasta')} max={toLocalDate(now)} min={toLocalDate(earliest)} value={toLocalDate(current)} disabled={scale==='life'} onChange={e=>{if(e.target.value){setAnchor(e.target.value);setOpen([]);setLimit(24)}}}/></div><button className="icon-btn" disabled={scale==='life'||toLocalDate(current)>=toLocalDate(now)} onClick={()=>move(1)} aria-label={tl('Siguiente')}><IconNext/></button></div>
  <div className="timeline-overview">
   <div className="health-row"><IconChart/><h3>{tl('Evolución y hitos')}</h3></div>
   <svg viewBox="0 0 320 118" role="img" aria-label={tl('Evolución del peso')} className="timeline-plot">
     {[22,60,98].map(v=><line key={v} x1={18} x2={302} y1={v} y2={v} className="timeline-grid"/>)}
     {milestones.slice(0,160).map(e=><line key={e.id} x1={x(e.at)} x2={x(e.at)} y1={17} y2={103} className="timeline-milestone-line"/>)}
     {points.length>1&&<polyline points={points.map(e=>x(e.at)+','+y(e.weight!.value)).join(' ')} className="timeline-weight-line"/>}
     {points.map(e=><circle key={e.id} cx={x(e.at)} cy={y(e.weight!.value)} r={3.5} className="timeline-weight-point"><title>{formatDateTime(e.at)} · {formatNumber(e.weight!.value)} {unit}</title></circle>)}
     {milestones.slice(0,160).map(e=><path key={e.id} d={'M '+x(e.at)+' 106 l -3 5 h 6 z'} className="timeline-marker"><title>{e.title} · {formatDateTime(e.at)}</title></path>)}
   </svg>
   <div className="timeline-legend"><span><i className="legend-weight"/>{tl('Peso')}{points.length?': '+formatNumber(values[values.length-1])+' '+unit:''}</span><span><i className="legend-milestone"/>{tl('Hitos clínicos')}: {milestones.length}</span></div>
   {!points.length&&<p className="hint">{tl('Sin medidas de peso en el periodo.')}</p>}
   {points.length>0&&<p className="hint">{tl('Mínimo')} {formatNumber(low)} · {tl('Máximo')} {formatNumber(high)} {unit}</p>}
   <div className="milestone-rail">{milestones.slice(0,10).map(e=><button key={e.id} onClick={()=>showEntry(e)}><small>{formatDateShort(new Date(e.at))}</small><b>{e.title}</b><span>{e.detail}</span></button>)}</div>
  </div>
  <div className="timeline-filters"><label className="health-check"><input type="checkbox" checked={only} onChange={e=>{setOnly(e.target.checked);setLimit(24)}}/>{tl('Solo hitos')}</label><select className="input" aria-label={tl('Categoría')} value={filter} onChange={e=>{setFilter(e.target.value as HistoryCategory|'all');setLimit(24)}}><option value="all">{tl('Todas las categorías')}</option>{(['clinical','medicine','symptoms','care'] as const).map(c=><option key={c} value={c}>{categoryLabel(c)}</option>)}</select></div>
  {!ready?<p className="hint">{tl('Preparando…')}</p>:!groups.length?<p className="health-card">{tl('No hay registros en este periodo.')}</p>:<div className="timeline-groups">{groups.slice(0,limit).map(g=>{
   const expanded=open.includes(g.key)
   const items=expanded?g.items:g.milestones.slice(0,3)
   return <article className="timeline-group" key={g.key}>
    <button className="timeline-group-head" aria-expanded={expanded} onClick={()=>toggle(g.key)}><span className="timeline-dot"/><span><b>{g.key.length===7?new Intl.DateTimeFormat(locale(),{month:'long',year:'numeric'}).format(parseLocalDate(g.key+'-01')):formatDateShort(g.key)}</b><small>{g.items.length} {tl('registros')} · {g.milestones.length} {tl('Hitos clínicos')}</small></span><IconNext/></button>
    {items.map(e=><button className={'timeline-entry '+(e.milestone?'is-milestone':'')} key={e.id} onClick={()=>showEntry(e)}><span className="timeline-entry-icon">{e.category==='medicine'?<IconPill/>:e.category==='clinical'?<IconDoc/>:e.category==='symptoms'?<IconList/>:<IconToday/>}</span><span><small>{e.dateOnly?formatDateShort(new Date(e.at)):formatTime(e.at)} · {categoryLabel(e.category)}</small><b>{e.title}</b>{e.detail&&<span className="timeline-entry-detail">{e.detail}</span>}</span><IconNext/></button>)}
   </article>
  })}{groups.length>limit&&<button className="btn block" onClick={()=>setLimit(n=>n+24)}>{tl('Ver más')}</button>}</div>}
  {starts.length>0&&<div className="timeline-overview"><h3>{tl('Antes y después del tratamiento')}</h3><select className="input" aria-label={tl('Inicio de tratamiento')} value={pivot} onChange={e=>setPivot(e.target.value)}><option value="">{tl('Seleccionar tratamiento')}</option>{starts.map(e=><option key={e.id} value={toLocalDate(new Date(e.at))}>{formatDateShort(new Date(e.at))} · {e.detail}</option>)}</select>{comparison&&<><p className="hint">{tl('7 días antes / 7 días desde el inicio. Asociación temporal, no efecto demostrado.')}</p><div className="comparison-grid"><b>{tl('Síntomas')}</b><b>{tl('Antes')}</b><b>{tl('Después')}</b>{names.map(n=><div className="comparison-row" key={n}><span>{n}</span><span>{comparison.before.counts.get(n)??0}</span><span>{comparison.after.counts.get(n)??0}</span></div>)}<span>{tl('Días con registro')}</span><b>{comparison.before.days}/7</b><b>{comparison.after.days}/7</b></div><p className="hint">{tl('Sin registros no significa ausencia de síntomas.')}</p></>}</div>}
  </>}
  {detail&&<Sheet title={detail.title} onClose={()=>setDetail(null)}><p className="muted">{detail.dateOnly?formatDateShort(new Date(detail.at)):formatDateTime(detail.at)} · {categoryLabel(detail.category)}</p><p className="hint">{detail.source==='document'?tl('Documento aportado por el propietario'):detail.source==='accredited'?tl('Profesional acreditado'):detail.source==='professional'?tl('Profesional (identidad declarada)'):tl('Registro del propietario')}</p><p className="health-note">{detail.detail}</p>{detail.photo&&<img className="timeline-photo" src={detail.photo} alt={detail.title}/>} {detail.attachment&&<button className="btn block" onClick={()=>{const a=detail.attachment!;void shareFile(attachmentBlob(a),a.name,a.name).catch(()=>{})}}>{tl('Compartir')} · {detail.attachment.name}</button>}</Sheet>}
 </section>
}
