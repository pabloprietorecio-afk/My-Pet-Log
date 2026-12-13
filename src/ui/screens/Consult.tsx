import * as Actions from '../icons'
import {ImportReport} from '../ImportReport'
import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useHealthItems, useNow, usePet } from '../../data/hooks'
import { makePeriod, type PeriodPreset } from '../../domain/report'
import { clinicalItem, healthLabel } from '../../domain/health'
import type { Pet } from '../../domain/types'
import { addDays,toLocalDate,formatDateTime } from '../../domain/time'
import { useReportModel,selectReportContent } from '../reportData'
import { Avatar, Seg } from '../components'
import { IconBack, IconShare, IconCode, IconChat, IconMail } from '../icons'
import { htmlBlob, pdfBlob, reportFileName } from '../../report/export'
import { reportArt } from '../art/reportArt'
import { shareFile, shareText, openExternal, whatsappUrl, mailtoUrl, copyText } from '../../platform/files'
import { reportToText } from '../../report/text'
import { Sheet } from '../components'
import { tl } from '../../i18n'
import { ClinicalTimeline } from '../ClinicalTimeline'
import { EmergencyCard } from '../EmergencyCard'
import { ClinicalExport } from '../ClinicalExport'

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
  const [from, setFrom] = useState(toLocalDate(addDays(new Date(), -13)))
  const [to, setTo] = useState(toLocalDate(new Date()))
  const period=useMemo(()=>makePeriod(preset,now,{from,to}),[preset,now,from,to])
  const [photos,setPhotos]=useState(true)
  const [contact,setContact]=useState(true)
  const rawModel=useReportModel(pet,period,now)
  const model=useMemo(()=>rawModel?selectReportContent(rawModel,{photos,contact}):undefined,[rawModel,photos,contact])
  const records=useHealthItems(pet.id)
  const [busy,setBusy]=useState(false)
  const [options,setOptions]=useState(false)
  const [clinicalExport,setClinicalExport]=useState(false)
  const [emergency,setEmergency]=useState(false)
  const [fallback,setFallback]=useState(false)
  const [error,setError]=useState('')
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
    <header className="topbar"><Link to={`/pet/${pet.id}/mas`} className="icon-btn" aria-label={tl('Volver')}><IconBack/></Link><h1>{tl('Compartir con el veterinario')}</h1></header>
    <main className="screen clinical-screen">
      <div className="health-scroll">
        <section className="health-card clinical-hero"><div className="health-row"><Avatar pet={pet}/><div className="health-grow"><h2>{pet.name}</h2><p>{[model?.pet.species,model?.pet.age,model?.pet.weight?.text].filter(Boolean).join(' · ')}</p></div></div><p className="hint">{tl('Vista de solo lectura de los datos aportados por el propietario; no es una identidad profesional verificada.')}</p></section>
        <Seg<PeriodPreset> label={tl('Periodo del informe')} value={preset} onChange={setPreset} options={[{value:'24h',label:'24 h'},{value:'7d',label:tl('7 días')},{value:'30d',label:tl('30 días')},{value:'custom',label:tl('Fechas')}]}/>
      {preset === 'custom' && (
        <div className="two" style={{ flex: 'none' }}>
          <div className="field">
            <label htmlFor="r-from" className="lbl">
              {tl('Desde')}
            </label>
            <input id="r-from" className="input" type="date" value={from} max={to} onChange={(e) => e.target.value && e.target.value<=to && setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="r-to" className="lbl">
              {tl('Hasta')}
            </label>
            <input id="r-to" className="input" type="date" value={to} min={from} onChange={(e) => e.target.value && e.target.value>=from && setTo(e.target.value)} />
          </div>
        </div>
      )}


        <section className="health-card"><h2>{tl('Alergias')}</h2><p>{pet.allergies.join(' · ')||tl('Sin datos')}</p><h2>{tl('Patologías')}</h2><p>{pet.conditions.join(' · ')||tl('Sin datos')}</p></section>
        <section className="health-card"><h2>{tl('Tratamientos en curso')}</h2>{model?.currentTreatments.length?model.currentTreatments.map((t,i)=><div key={i} className="clinical-line"><b>{t.name} · {t.dose}</b><small>{t.schedule}</small>{t.notes&&<p>{t.notes}</p>}</div>):<p className="muted">{tl('Sin datos')}</p>}</section>
        <section className="health-card"><h2>{tl('Resumen del periodo')}</h2>{model?.summary.map((s,i)=><div className="clinical-line health-row" key={i}><span className="health-grow">{s.label}</span><b>{s.value}</b></div>)}</section>
        <section className="health-card"><h2>{tl('Archivo sanitario')}</h2>{(records??[]).filter(r=>r.completedAt&&clinicalItem(r)).slice().reverse().map(r=><div key={r.id} className="clinical-line"><b>{r.title}</b><small>{healthLabel(r.kind)} · {formatDateTime(r.completedAt!)}</small>{r.note&&<p>{r.note}</p>}{r.attachment&&<small>{tl('Documento aportado por el propietario')}</small>}</div>)}</section>
        <button className="btn block" onClick={()=>setEmergency(true)}><Actions.IconStethoscope/> {tl('Ficha de urgencias')}</button><ClinicalTimeline pet={pet}/>
        <button className="btn block" onClick={()=>setClinicalExport(true)}><Actions.IconDownload/> {tl('Copia clínica cifrada')}</button>
        <p className="hint">{model?.disclaimer}</p>
      </div>
      {error&&<p className="error">{error}</p>}
      <Link className="btn block" to={`/accesos/${pet.id}`}><Actions.IconStethoscope/> {tl('Dar Acceso a Veterinario')}</Link>
      <ImportReport target={pet.id} name={pet.name}/>
      <button className="btn primary block" disabled={!model||busy} onClick={()=>{setOptions(true);setFallback(false);setError('')}}><IconShare/>{tl('Compartir informe')}</button>
    </main>
    {emergency&&<EmergencyCard pet={pet} onClose={()=>setEmergency(false)}/>}
    {clinicalExport&&<ClinicalExport pet={pet} onClose={()=>setClinicalExport(false)}/>}
    {options&&model&&<Sheet title={tl('Compartir informe')} onClose={()=>{if(!busy)setOptions(false)}}>
      <p className="hint">{tl('El destinatario puede abrir el informe sin instalar Mimuko ni crear una cuenta.')}</p><label className="health-check"><input type="checkbox" checked={photos} onChange={e=>setPhotos(e.target.checked)}/>{tl('Incluir fotografías')}</label><label className="health-check"><input type="checkbox" checked={contact} onChange={e=>setContact(e.target.checked)}/>{tl('Incluir contacto veterinario')}</label>
      <button className="btn primary block" disabled={busy} onClick={()=>void exportFile('pdf')}><IconShare/><Actions.IconShare/> {tl('Compartir informe en PDF')}</button>
      <button className="btn block" disabled={busy} onClick={()=>void exportFile('html')}><IconCode/><Actions.IconShare/> {tl('Compartir archivo HTML')}</button>
      <div className="two"><button className="btn" disabled={busy} onClick={()=>void sendSummary('whatsapp')}><IconChat/>{tl('WhatsApp')}</button><button className="btn" disabled={busy} onClick={()=>void sendSummary('email')}><IconMail/>{tl('Correo')}</button></div>
      <button className="btn block" disabled={busy} onClick={()=>void sendSummary('system')}><Actions.IconShare/> {tl('Compartir resumen de texto')}</button>
      <p className="hint">{tl('WhatsApp y Correo envían un resumen en texto; el PDF va con «Compartir».')}</p>
      {fallback&&<><textarea className="input" rows={6} readOnly aria-label={tl('Resumen del informe')} value={reportToText(model)}/><button className="btn block" onClick={()=>void copyText(reportToText(model)).then(ok=>{if(ok)setFallback(false)})}><Actions.IconCopy/> {tl('Copiar texto')}</button></>}
      {error&&<p role="alert" className="error">{error}</p>}
    </Sheet>}
  </div>
}
