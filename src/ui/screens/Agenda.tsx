import {syncPetAppointments} from '../../clinic/grants'
import { DictateField } from '../DictateField'
import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useHealthItems, useTreatments, useDoseLogs, useSettings } from '../../data/hooks'
import { DEFAULT_REMINDERS } from '../../domain/reminders'
import { notificationPermission, refreshReminders, remindersAvailable } from '../../platform/reminders'
import { repo } from '../../data/instance'
import { HEALTH_KINDS, isClinicAppointment, healthEmoji, healthLabel, preventionDetail } from '../../domain/health'
import type { Attachment, HealthItem, HealthKind, Pet } from '../../domain/types'
import { formatDateShort, formatDateTime, toLocalDate, parseLocalDate, formatTime } from '../../domain/time'
import { slotsInRange, indexLogs, slotKey, doseState, doseStateLabel, doseText } from '../../domain/schedule'
import { attachmentBlob, fileToAttachment, recognizeText } from '../../platform/invoice'
import { shareFile } from '../../platform/files'
import { openPicker } from '../../platform/photo'
import { Seg, Sheet, confirmDialog } from '../components'
import { IconPlus } from '../icons'
import { tl } from '../../i18n'

function agendaLabel(item: HealthItem) {
  if (isClinicAppointment(item.id)) return tl('Cita de la clínica · Solo lectura')
  if (item.kind === 'visit' && !item.id.startsWith('vet-visit-')) return tl('Cita anotada por ti')
  return healthLabel(item.kind)
}

function HealthEditor({pet,item,onClose}:{pet:Pet;item?:HealthItem;onClose:()=>void}) {
  const [kind,setKind]=useState<HealthKind>(item?.kind ?? 'vaccine')
  const [title,setTitle]=useState(item?.title ?? '')
  const [date,setDate]=useState(item?.date ?? toLocalDate(new Date()))
  const [time,setTime]=useState(item?.time ?? '09:00')
  const [nextDate,setNextDate]=useState(item?.nextDate ?? '')
  const [prevention,setPrevention]=useState<NonNullable<HealthItem['prevention']>>(item?.prevention??{})
  const [note,setNote]=useState(item?.note ?? '')
  const [completed,setCompleted]=useState(!!item?.completedAt)
  const [att,setAtt]=useState<Attachment|undefined>(item?.attachment)
  const [ocr,setOcr]=useState(item?.extractedText ?? '')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [readBusy,setReadBusy]=useState(false)
  async function pick(camera:boolean) {
    try {
      const file=await openPicker(camera,camera?'image/*':'image/*,application/pdf')
      if (!file) return
      setAtt(await fileToAttachment(file))
      setOcr('')
    } catch {setError(tl('No se pudo leer ese archivo.'))}
  }
  async function read() {
    if(!att)return
    setReadBusy(true)
    try {const value=await recognizeText(att);setOcr(value.slice(0,10000));if(!value)setError(tl('No se pudo extraer texto del documento.'))}
    finally{setReadBusy(false)}
  }
  async function save(){
    const at=new Date(date+'T'+(time||'12:00')+':00')
    if(!title.trim() || !date || !Number.isFinite(at.getTime()) || (nextDate && nextDate<=date) || (completed&&!item?.completedAt&&at>new Date())) {setError(tl('Revisa el nombre y las fechas.'));return}
    setBusy(true);setError('')
    try {
      const data={petId:pet.id,kind,title:title.trim(),date,time:time||undefined,nextDate:nextDate||undefined,prevention:kind==='vaccine'||kind==='deworming'?prevention:undefined,note:note.trim()||undefined,
        completedAt:completed ? (item?.completedAt ?? at.toISOString()) : undefined,attachment:att,extractedText:ocr||undefined,source:att?'document' as const:'owner' as const}
      if(item)await repo.updateHealthItem(item.id,data)
      else await repo.addHealthItem(data)
      onClose()
    } catch {setError(tl('No se pudo guardar.'));setBusy(false)}
  }
  return <Sheet title={item?tl('Editar registro'):tl('Nuevo cuidado o documento')} onClose={onClose} foot={<button disabled={busy||readBusy} className="btn primary block" onClick={()=>void save()}>{tl('Guardar')}</button>}>
    <label className="field"><span className="lbl">{tl('Categoría')}</span><select className="input" value={kind} onChange={e=>setKind(e.target.value as HealthKind)}>{HEALTH_KINDS.map(k=><option key={k} value={k}>{healthLabel(k)}</option>)}</select></label>
    <label className="field"><span className="lbl">{tl('Nombre')}</span><DictateField maxLength={120} value={title} onChange={text =>setTitle(text)}/></label>
    {<label className="health-check"><input type="checkbox" checked={completed} onChange={e=>setCompleted(e.target.checked)}/>{tl('Ya realizado')}</label>}
    <div className="two"><label className="field"><span className="lbl">{tl('Fecha')}</span><input type="date" className="input" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="field"><span className="lbl">{tl('Hora')}</span><input type="time" className="input" value={time} onChange={e=>setTime(e.target.value)}/></label></div>
    {<label className="field"><span className="lbl">{tl('Próxima fecha indicada por el veterinario (opcional)')}</span><input className="input" type="date" min={date} value={nextDate} onChange={e=>setNextDate(e.target.value)}/><small>{tl('No se calculan pautas ni calendarios médicos automáticamente.')}</small></label>}
    {(kind==='vaccine'||kind==='deworming')&&<div className="health-card">
      <h3>{tl('Datos del producto')}</h3>
      {([['product',tl('Producto')],['manufacturer',tl('Fabricante')],['lot',tl('Lote')],['administeredBy',tl('Administrado por')]] as const).map(([k,label])=><label key={k} className="field"><span className="lbl">{label}</span><DictateField maxLength={150} value={prevention[k]??''} onChange={text =>setPrevention(p=>({...p,[k]:text}))}/></label>)}
      {kind==='deworming'&&<label className="field"><span className="lbl">{tl('Tipo de desparasitación')}</span><select className="input" value={prevention.route??'other'} onChange={e=>setPrevention(p=>({...p,route:e.target.value as 'internal'|'external'|'other'}))}><option value="other">{tl('Otro')}</option><option value="internal">{tl('Interna')}</option><option value="external">{tl('Externa')}</option></select></label>}
    </div>}
    <label className="field"><span className="lbl">{tl('Notas')}</span><DictateField multiline rows={3} maxLength={5000} value={note} onChange={text =>setNote(text)}/></label>
    <div className="two"><button className="btn" onClick={()=>void pick(true)}>{tl('Hacer foto')}</button><button className="btn" onClick={()=>void pick(false)}>{tl('Adjuntar PDF o foto')}</button></div>
    {att&&<><p className="hint">{att.name}</p><div className="two"><button className="btn" onClick={()=>void shareFile(attachmentBlob(att),att.name,att.name).catch(()=>setError(tl('No se pudo leer ese archivo.')))}>{tl('Compartir')}</button><button className="btn" onClick={()=>{setAtt(undefined);setOcr('')}}>{tl('Quitar adjunto')}</button></div>
      <button className="btn" disabled={readBusy} onClick={()=>void read()}>{tl('Extraer texto (OCR)')}</button></>}
    {att&&<label className="field"><span className="lbl">{tl('Texto OCR sin verificar')}</span><DictateField multiline rows={5} value={ocr} maxLength={10000} onChange={text =>setOcr(text)}/><small>{tl('Comprueba los datos con el documento original antes de utilizarlos.')}</small></label>}
    {error&&<p role="alert" className="error">{error}</p>}
    {item&&<button className="btn danger" onClick={async()=>{if(await confirmDialog(tl('¿Eliminar este registro?'))){await repo.deleteHealthItem(item.id);onClose()}}}>{tl('Eliminar registro')}</button>}
  </Sheet>
}

export function Agenda(){
  const {pet}=useOutletContext<{pet:Pet}>()
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==='visible')void syncPetAppointments(pet.id).catch(()=>{})}
    refresh()
    const timer=setInterval(refresh,30000)
    window.addEventListener('online',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[pet.id])
  const items=useHealthItems(pet.id)
  const settings=useSettings()
  const reminders=settings?.reminders??DEFAULT_REMINDERS
  const [dismissed,setDismissed]=useState(()=>{try{return localStorage.getItem('mimuko-avisos-cita-descartado')==='1'}catch{return false}})
  const [notifyError,setNotifyError]=useState(false)
  const upcomingVisit=(items??[]).some(i=>i.kind==='visit'&&!i.completedAt&&!i.deletedAt&&i.date>=toLocalDate(new Date()))
  const showNotice=remindersAvailable()&&upcomingVisit&&(!reminders.enabled||!reminders.agenda)&&!dismissed
  const activateNotices=async()=>{
    setNotifyError(false)
    const ok=await notificationPermission(true)
    if(!ok){setNotifyError(true);return}
    try{await repo.saveSettings({reminders:{...reminders,enabled:true,agenda:true}});await refreshReminders()}catch{setNotifyError(true)}
  }
  const dismissNotice=()=>{setDismissed(true);try{localStorage.setItem('mimuko-avisos-cita-descartado','1')}catch{}}
  const [tab,setTab]=useState<'planned'|'completed'|'calendar'>('planned')
  const [kind,setKind]=useState<HealthKind|'all'>('all')
  const [editor,setEditor]=useState<{item?:HealthItem}|null>(null)
  const [error,setError]=useState('')
  const today=toLocalDate(new Date())
  const rows=(items??[]).filter(i=>(tab==='completed')===!!i.completedAt && (kind==='all'||i.kind===kind))
  if(tab==='completed')rows.reverse()
  return <>
    {showNotice&&<div className="health-card"><h3>{tl('Activa los avisos de cita')}</h3><p className="muted">{tl('Te avisaremos una semana antes y un día antes de tu cita en el veterinario, a las 10:00.')}</p>{notifyError&&<p role="alert" className="error">{tl('No se pudieron activar los avisos. Revisa los permisos de notificación en Android.')}</p>}<div className="two"><button className="btn primary" onClick={()=>void activateNotices()}>{tl('Activar avisos')}</button><button className="btn" onClick={dismissNotice}>{tl('Ahora no')}</button></div></div>}
    <Seg<'planned'|'completed'|'calendar'> label={tl('Agenda')} value={tab} onChange={setTab} options={[{value:'planned',label:tl('Pendientes')},{value:'completed',label:tl('Realizados y documentos')},{value:'calendar',label:tl('Calendario')}]}/>
    {tab==='calendar'?<AgendaCalendar pet={pet} items={items??[]} onEdit={item=>setEditor({item})}/>:<><label className="field"><span className="lbl">{tl('Categoría')}</span><select className="input" value={kind} onChange={e=>setKind(e.target.value as HealthKind|'all')}><option value="all">{tl('Todas las categorías')}</option>{HEALTH_KINDS.map(k=><option key={k} value={k}>{healthLabel(k)}</option>)}</select></label>
    <div className="health-scroll">
      {items && !rows.length && <div className="health-card"><h2>{tl('Nada todavía')}</h2><p className="muted">{tl('Anota vacunas, citas, cuidados y documentos de tu mascota.')}</p></div>}
      {rows.map(i=><article className="health-card" key={i.id}>
        <div className="health-row"><span aria-hidden="true" className="health-glyph">{healthEmoji(i.kind)}</span><div className="health-grow"><small>{agendaLabel(i)}</small><h3>{i.title}</h3><span className="muted">{formatDateShort(i.date)} {i.time??''}</span>{i.completedAt&&<small>{tl('Ya realizado')} · {formatDateTime(i.completedAt)}</small>}</div>
        {!i.completedAt && i.date<today && <span className="badge bad">{tl('Pendiente')}</span>}</div>
        {preventionDetail(i)&&<p className="health-note">{preventionDetail(i)}</p>}{i.note&&<p className="health-note">{i.note}</p>}{i.attachment&&<small>📎 {i.attachment.name}</small>}
        {!isClinicAppointment(i.id) && <div className="two"><button className="btn" onClick={()=>setEditor({item:i})}>{tl('Editar')}</button>{!i.completedAt&&<button className="btn primary" onClick={async()=>{try{await repo.completeHealthItem(i.id)}catch{setError(tl('No se pudo guardar.'))}}}>{tl('Marcar realizado')}</button>}</div>}
      </article>)}
    </div></>}
    {error&&<p role="alert" className="error">{error}</p>}
    <button className="btn primary block" onClick={()=>setEditor({})}><IconPlus/>{tl('Nuevo cuidado o documento')}</button>
    {editor&&<HealthEditor key={editor.item?.id??'new'} pet={pet} item={editor.item} onClose={()=>setEditor(null)}/>}
  </>
}

function AgendaCalendar({pet,items,onEdit}:{pet:Pet;items:HealthItem[];onEdit:(item:HealthItem)=>void}){
 const today=toLocalDate(new Date())
 const [selected,setSelected]=useState(today)
 const [month,setMonth]=useState(today.slice(0,7))
 const treatments=useTreatments(pet.id)??[]
 const logs=useDoseLogs(pet.id)??[]
 const first=parseLocalDate(month+'-01'), days=new Date(first.getFullYear(),first.getMonth()+1,0).getDate()
 const offset=(first.getDay()+6)%7
 const last=new Date(first.getFullYear(),first.getMonth(),days,23,59,59,999)
 const slots=useMemo(()=>treatments.flatMap(t=>slotsInRange(t,first,last).map(s=>({t,s}))),[treatments,month])
 const map=indexLogs(logs)
 const byDay=new Map<string,number>()
 for(const h of items)byDay.set(h.date,(byDay.get(h.date)??0)+1)
 for(const {s} of slots){const d=toLocalDate(s.at);byDay.set(d,(byDay.get(d)??0)+1)}
 const go=(n:number)=>{const d=new Date(first.getFullYear(),first.getMonth()+n,1);const v=toLocalDate(d);setMonth(v.slice(0,7));setSelected(v)}
 const labels=Array.from({length:7},(_,i)=>new Intl.DateTimeFormat(undefined,{weekday:'short'}).format(new Date(2026,0,5+i)))
 const rows=items.filter(h=>h.date===selected)
 const doses=slots.filter(({s})=>toLocalDate(s.at)===selected).sort((a,b)=>a.s.at.getTime()-b.s.at.getTime())
 return <div className="health-scroll">
 <div className="health-card"><div className="cal-nav"><button className="btn sm" aria-label={tl('Anterior')} onClick={()=>go(-1)}>‹</button><h3>{new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'}).format(first)}</h3><button className="btn sm" aria-label={tl('Siguiente')} onClick={()=>go(1)}>›</button></div>
 <div className="cal-grid">{labels.map((v,i)=><small key={'w'+i}>{v}</small>)}{Array.from({length:offset},(_,i)=><span key={'e'+i}/>)}{Array.from({length:days},(_,i)=>{const day=month+'-'+String(i+1).padStart(2,'0'),n=byDay.get(day)??0;return <button key={day} aria-label={formatDateShort(day)+' · '+n} aria-pressed={selected===day} className={day===today?'cal-today':''} onClick={()=>setSelected(day)}>{i+1}{n>0&&<small>{n}</small>}</button>})}</div>
 </div><div className="health-card"><h3>{formatDateShort(selected)}</h3>{!rows.length&&!doses.length&&<p className="muted">{tl('Nada todavía')}</p>}
 {rows.map(h=>{
   const label=<><span>{healthEmoji(h.kind)} {h.title}</span><small>{agendaLabel(h)} · {h.completedAt?tl('Ya realizado'):h.time??tl('Pendiente')}</small></>
   return isClinicAppointment(h.id)
     ? <div key={h.id} className="patient-row">{label}{h.note&&<small>{h.note}</small>}</div>
     : <button key={h.id} className="patient-row" onClick={()=>onEdit(h)}>{label}</button>
 })}
 {doses.map(({t,s})=><div key={slotKey(t.id,s.scheduledAt)} className="patient-row"><span>{formatTime(s.at)} · {t.name} · {doseText(t)}</span><small>{doseStateLabel(doseState(s,map.get(slotKey(t.id,s.scheduledAt)),t.graceMinutes,new Date()),s.scheduledAt,new Date())}</small></div>)}
 <button className="btn" onClick={()=>{setMonth(today.slice(0,7));setSelected(today)}}>{tl('Hoy')}</button></div></div>
}
