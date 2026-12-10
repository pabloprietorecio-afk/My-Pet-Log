import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useHealthItems, useNow, usePet } from '../../data/hooks'
import { makePeriod, type PeriodPreset } from '../../domain/report'
import { clinicalItem, healthLabel } from '../../domain/health'
import type { Pet } from '../../domain/types'
import { formatDateTime } from '../../domain/time'
import { useReportModel } from '../reportData'
import { Avatar, Seg } from '../components'
import { IconBack, IconShare, IconCode, IconChat, IconMail } from '../icons'
import { htmlBlob, pdfBlob, reportFileName } from '../../report/export'
import { reportArt } from '../art/reportArt'
import { shareFile, shareText, openExternal, whatsappUrl, mailtoUrl, copyText } from '../../platform/files'
import { reportToText } from '../../report/text'
import { Sheet } from '../components'
import { tl } from '../../i18n'

/** Vista temporal de consulta en el teléfono del dueño; no autentica a un profesional. */
export function Consult(){
  const {petId}=useParams()
  const pet=usePet(petId)
  if(pet===undefined)return null
  if(!pet)return <Navigate to="/" replace/>
  return <ClinicalView pet={pet}/>
}
function ClinicalView({pet}:{pet:Pet}){
  const now=useNow()
  const [preset,setPreset]=useState<PeriodPreset>('7d')
  const period=useMemo(()=>makePeriod(preset,now),[preset,now])
  const model=useReportModel(pet,period,now)
  const records=useHealthItems(pet.id)
  const [busy,setBusy]=useState(false)
  const [options,setOptions]=useState(false)
  const [fallback,setFallback]=useState(false)
  const [error,setError]=useState('')
  const [expanded,setExpanded]=useState(false)
  const recent=model?.timeline.slice().reverse()??[]
  const title=tl('Informe de {0} · {1}',pet.name,period.label)
  async function exportFile(format:'pdf'|'html'){
    if(!model || busy)return
    setBusy(true);setError('')
    try{
      const blob=format==='pdf'?await pdfBlob(model,reportArt):htmlBlob(model,reportArt)
      const result=await shareFile(blob,reportFileName(model,format),title)
      if(result!=='cancelled')setOptions(false)
    }
    catch{setError(tl('No se pudo completar: {0}',tl('error desconocido')))}
    finally{setBusy(false)}
  }
  async function sendSummary(via:'whatsapp'|'email'|'system'){
    if(!model)return
    const text=reportToText(model)
    if(via==='system'){
      const r=await shareText(title,text)
      if(r==='copied')setFallback(true)
      else if(r==='shared')setOptions(false)
      return
    }
    const url=via==='whatsapp'?whatsappUrl(text):mailtoUrl(title,text)
    if(await openExternal(url))setOptions(false)
    else setFallback(true)
  }
  return <div className="app clinical-app">
    <header className="topbar"><Link to={`/pet/${pet.id}/hoy`} className="icon-btn" aria-label={tl('Volver')}><IconBack/></Link><h1>{tl('Modo consulta veterinaria')}</h1></header>
    <main className="screen clinical-screen">
      <div className="health-scroll">
        <section className="health-card clinical-hero"><div className="health-row"><Avatar pet={pet}/><div className="health-grow"><h2>{pet.name}</h2><p>{[model?.pet.species,model?.pet.age,model?.pet.weight?.text].filter(Boolean).join(' · ')}</p></div></div><p className="hint">{tl('Vista de solo lectura de los datos aportados por el propietario; no es una identidad profesional verificada.')}</p></section>
        <Seg<PeriodPreset> label={tl('Periodo del informe')} value={preset} onChange={setPreset} options={[{value:'24h',label:'24 h'},{value:'7d',label:tl('7 días')},{value:'30d',label:tl('30 días')}]}/>
        <section className="health-card"><h2>{tl('Alergias')}</h2><p>{pet.allergies.join(' · ')||tl('Sin datos')}</p><h2>{tl('Patologías')}</h2><p>{pet.conditions.join(' · ')||tl('Sin datos')}</p></section>
        <section className="health-card"><h2>{tl('Tratamientos en curso')}</h2>{model?.currentTreatments.length?model.currentTreatments.map((t,i)=><div key={i} className="clinical-line"><b>{t.name} · {t.dose}</b><small>{t.schedule}</small>{t.notes&&<p>{t.notes}</p>}</div>):<p className="muted">{tl('Sin datos')}</p>}</section>
        <section className="health-card"><h2>{tl('Resumen del periodo')}</h2>{model?.summary.map((s,i)=><div className="clinical-line health-row" key={i}><span className="health-grow">{s.label}</span><b>{s.value}</b></div>)}</section>
        <section className="health-card"><h2>{tl('Archivo sanitario')}</h2>{(records??[]).filter(r=>r.completedAt&&clinicalItem(r)).slice().reverse().map(r=><div key={r.id} className="clinical-line"><b>{r.title}</b><small>{healthLabel(r.kind)} · {formatDateTime(r.completedAt!)}</small>{r.note&&<p>{r.note}</p>}{r.attachment&&<small>{tl('Documento aportado por el propietario')}</small>}</div>)}</section>
        <section className="health-card"><h2>{tl('Historial')}</h2>{(expanded?recent:recent.slice(0,3)).map(d=><div key={d.date}><b>{d.title}</b>{d.items.map((i,n)=><div className="clinical-line" key={n}><small>{i.time} · {i.label}</small><p>{i.detail}</p></div>)}</div>)}{recent.length>3&&<button className="btn" onClick={()=>setExpanded(!expanded)}>{expanded?tl('Ver menos'):tl('Ver todo')}</button>}</section>
        <p className="hint">{model?.disclaimer}</p>
      </div>
      {error&&<p className="error">{error}</p>}
      <button className="btn primary block" disabled={!model||busy} onClick={()=>{setOptions(true);setFallback(false);setError('')}}><IconShare/>{tl('Compartir informe')}</button>
    </main>
    {options&&model&&<Sheet title={tl('Compartir informe')} onClose={()=>{if(!busy)setOptions(false)}}>
      <p className="hint">{tl('El destinatario puede abrir el informe sin instalar Mimuko ni crear una cuenta.')}</p>
      <button className="btn primary block" disabled={busy} onClick={()=>void exportFile('pdf')}><IconShare/>{tl('Compartir informe en PDF')}</button>
      <button className="btn block" disabled={busy} onClick={()=>void exportFile('html')}><IconCode/>{tl('Compartir archivo HTML')}</button>
      <div className="two"><button className="btn" disabled={busy} onClick={()=>void sendSummary('whatsapp')}><IconChat/>{tl('WhatsApp')}</button><button className="btn" disabled={busy} onClick={()=>void sendSummary('email')}><IconMail/>{tl('Correo')}</button></div>
      <button className="btn block" disabled={busy} onClick={()=>void sendSummary('system')}>{tl('Compartir resumen de texto')}</button>
      <p className="hint">{tl('WhatsApp y Correo envían un resumen en texto; el PDF va con «Compartir».')}</p>
      {fallback&&<><textarea className="input" rows={6} readOnly aria-label={tl('Resumen del informe')} value={reportToText(model)}/><button className="btn block" onClick={()=>void copyText(reportToText(model)).then(ok=>{if(ok)setFallback(false)})}>{tl('Copiar texto')}</button></>}
      {error&&<p role="alert" className="error">{error}</p>}
    </Sheet>}
  </div>
}
