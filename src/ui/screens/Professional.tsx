import {DirectoryScroll,SyncInvitation} from '../PatientDirectory'
import {useClinicArchive} from '../../clinic/useClinicArchive'
import type {VetIdentity} from '../../clinic/access'
import {Team} from '../../web/Team'
import {PassportButton,PassportForm} from '../Passport'
import type {Scan} from '../../domain/passport'
import {pairedDirectory} from '../../clinic/directory'
import {PatientButton} from '../PatientButton'
import {exportCases,importCases,isCaseBundle} from '../../data/professionalExport'
import {queueReminder,retryReminders,useWhatsAppAlerts,WHATSAPP_STATE_LABELS} from '../../clinic/whatsapp'
import {OwnerContact} from '../OwnerContact'
import * as Actions from '../icons'
import {CaseBadge} from '../CaseBadge'
import {CLINIC_ENABLED,vetAccess} from '../../clinic/access'
import {ImportReport} from '../ImportReport'
import {matchesEntry,matchesText,searchTerms} from '../../domain/clinicalSearch'
import { PortraitChoice } from '../PortraitPicker'
import { DictatedBreed } from '../DictatedBreed'
import {pending} from '../../pro/consult'
import {Assistant} from '../../pro/Assistant'
import {TreatmentReview} from '../../pro/TreatmentReview'
import {Documents} from '../../pro/Documents'
import { DictateField } from '../DictateField'
import {useEffect,useMemo,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {repo} from '../../data/instance'
import {archiveSharedCase,professionalCases,importClinicalCase,createProfessionalPatient,updateProfessionalPatient,updateProfessionalNote,appendProfessionalNote,removeProfessionalCase,type ProfessionalCase,type ProfessionalNote} from '../../data/professional'
import {CLINICAL_FORMAT,decryptPortable} from '../../data/encryptedBackup'
import {parseClinicalSnapshot} from '../../domain/clinicalSnapshot'
import {clinicalHistory,type ClinicalEntry} from '../../domain/clinicalHistory'
import {SPECIES_ORDER,speciesLabel} from '../../domain/eventTypes'
import type {Species,Sex} from '../../domain/types'
import {pickTextFile,shareFile,shareText,copyText} from '../../platform/files'
import {safeFileName} from '../../report/export'
import {toInputDateTime,fromInputDateTime,formatDateTime,toLocalDate} from '../../domain/time'
import {HistoryView} from '../ClinicalTimeline'
import {IconGear,IconToday,IconPaw,IconBack,IconPlus,IconShare,IconDoc,IconNext} from '../icons'
import {Avatar,Sheet,confirmDialog} from '../components'
import {tl} from '../../i18n'
function caseHistory(c:ProfessionalCase,now:Date){
  const rows=clinicalHistory(c.snapshot.pet.id,c.snapshot.types,c.snapshot.events,c.snapshot.treatments,c.snapshot.doseLogs,c.snapshot.healthItems,now)
  const visits:ClinicalEntry[]=c.notes.map(n=>({id:'consult:'+n.id,at:n.at,title:n.reason,detail:[n.author,n.clinic,n.findings,n.assessment,n.plan,n.followup].filter(Boolean).join(' · '),category:'clinical',icon:'🩺',milestone:true,source:'professional'}))
  return [...rows,...visits].sort((a,b)=>b.at.localeCompare(a.at))
}
type AuthorDetails=Pick<ProfessionalNote,'author'|'clinic'>
export function Professional(){
 const [scanOpen,setScanOpen]=useState(false)
 const navigate=useNavigate()
 const [panel,setPanel]=useState<'Agenda'|'Consultas'|'Gestión'|'Equipo'|null>(null)
 const [filter,setFilter]=useState('')
 useEffect(()=>{
  if(!CLINIC_ENABLED)return
  const retry=()=>void retryReminders().catch(()=>{})
  retry();window.addEventListener('online',retry)
  return ()=>window.removeEventListener('online',retry)
 },[])

 const [user,setUser]=useState<VetIdentity>()
 const [restoring,setRestoring]=useState(CLINIC_ENABLED)
 const reader=user?.uid??''
 const sync=useClinicArchive(user)
 const [section,setSection]=useState<'all'|'local'|'shared'>('all')
 const [author,setAuthor]=useState<AuthorDetails>({author:'',clinic:''})
 useEffect(()=>{
   let active=true
   if(!CLINIC_ENABLED)return
   const access=vetAccess()
   const restore=async()=>{
     const uid=access.currentReader()
     try{
       const identity=await access.professionalSession()
       if(!active||access.currentReader()!==uid)return
       if(identity&&identity.uid===uid){
         setUser(prev=>prev?.uid===uid&&prev?.name===identity.name&&prev?.clinic===identity.clinic?prev:identity)
         setAuthor({author:identity.name,clinic:identity.clinic})
       }
     }catch{
       if(active&&uid&&access.currentReader()===uid&&!navigator.onLine)setUser({uid,name:'',clinic:''})
     }finally{if(active)setRestoring(false)}
   }
   const stop=access.watchReader(uid=>{
     if(!active)return
     setUser(undefined);setSection('all');setQuery('');setSelecting(false);setCases(rows=>rows.filter(c=>!c.shared&&!c.cloud));setSelected('');setMarked([]);setNote(null);setNewPatient(false);setEdit(false);setPanel(null);setError('')
     setAuthor({author:'',clinic:''})
     setRestoring(!!uid)
     if(uid)void restore()
   })
   window.addEventListener('online',restore)
   return ()=>{active=false;stop();window.removeEventListener('online',restore)}
 },[])
 const [cases,setCases]=useState<ProfessionalCase[]>([]),[selected,setSelected]=useState(''),[file,setFile]=useState<string|null>(null),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[edit,setEdit]=useState(false),[newPatient,setNewPatient]=useState(false),[note,setNote]=useState<ProfessionalNote|null>(null)
 useEffect(()=>{
   let active=true
   const refresh=()=>void professionalCases(reader).then(rows=>{if(active)setCases(rows)})
   refresh()
   const stop=repo.subscribe(refresh)
   return ()=>{active=false;stop()}
 },[reader])
 useEffect(()=>{
  if(!reader||!CLINIC_ENABLED)return
  let active=true,running=false
  async function refresh(){
   if(!active||running||document.hidden||!navigator.onLine)return
   running=true
   try{
    const access=vetAccess(),directory=pairedDirectory(reader)
    const cases=await repo.db.professionalCases.toArray()
    const removed=new Set(cases.filter(c=>c.deletedAt&&c.shared?.reader===reader).map(c=>c.shared!.grantId))
    const links=new Map([...sync.links].filter(([id])=>!removed.has(id)))
    for(const {shared,deletedAt} of cases){
     if(deletedAt)continue
     if(!shared||shared.reader!==reader||shared.expiresAt<=Date.now())continue
     const key=localStorage.getItem('clinic-link:'+reader+':'+shared.grantId)
     if(key)links.set(shared.grantId,key)
    }
    if(directory){try{for(const ref of await access.directoryEntries(directory))if(!removed.has(ref.id))links.set(ref.id,ref.key)}catch{/* Keep independently authenticated grants available. */}}
    for(const [id,key] of links){
     if(!active||document.hidden)return
     try{
      const previous=cases.find(c=>!c.deletedAt&&c.shared?.reader===reader&&c.shared.grantId===id)
      const data=await access.read({id,key},previous?.shared?.version?{version:previous.shared.version,snapshot:previous.snapshot}:undefined)
      if(!active||document.hidden||await access.uid()!==reader)return
      localStorage.setItem('clinic-link:'+reader+':'+id,key)
      await archiveSharedCase(data.snapshot,data.notes.map(n=>({...n,author:n.name})),{reader,grantId:id,expiresAt:data.expiresAt,version:data.version})
     }catch{/* El acceso se vuelve a verificar al abrir la ficha. */}
    }
   }finally{running=false}
  }
  const run=()=>void refresh().catch(()=>{})
  run()
  const timer=setInterval(run,30000)
  document.addEventListener('visibilitychange',run);window.addEventListener('online',run)
  return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',run);window.removeEventListener('online',run)}
 },[reader,sync.links])
 const due=pending(cases.filter(x=>!x.shared).flatMap(x=>x.notes.map(n=>({...n,patient:x.snapshot.pet.name,caseId:x.id}))),toLocalDate(new Date()))
 const c=cases.find(x=>x.id===selected)
 const now=useMemo(()=>new Date(),[selected,c])
 const [query,setQuery]=useState(''),[initialSearch,setInitialSearch]=useState('')
 const entries=useMemo(()=>c?caseHistory(c,now):[],[c,now])
 const isShared=(item:ProfessionalCase)=>!!item.shared&&item.shared.reader===reader&&item.shared.expiresAt>Date.now()
 const patients=useMemo(()=>{
  const terms=searchTerms(query)
  return cases.flatMap(item=>{
   const pet=item.snapshot.pet
   const profile=matchesText(terms,pet.name,pet.speciesName,pet.breed,pet.notes,...pet.allergies,...pet.conditions)
   const hits=terms.length?caseHistory(item,new Date()).filter(e=>matchesEntry(terms,e,pet.name)):[]
   return profile||hits.length?[{item,match:hits[0],historyQuery:profile?'':query}]:[]
  })
 },[cases,query])
 const sharedCount=cases.filter(isShared).length
 const sharedPatients:typeof patients=[], ownPatients:typeof patients=[]
 for(const row of patients)(isShared(row.item)?sharedPatients:ownPatients).push(row)
 const showShared=section!=='local'||!!query.trim()
 const showOwn=section!=='shared'||!!query.trim()
 const count=(showShared?sharedPatients.length:0)+(showOwn?ownPatients.length:0)
 const [optionsFor,setOptionsFor]=useState('')
 const [marked,setMarked]=useState<string[]>([]),[selecting,setSelecting]=useState(false),[exporting,setExporting]=useState(false)
 function toggle(id:string){setSelecting(true);setMarked(ids=>ids.includes(id)?ids.filter(k=>k!==id):[...ids,id])}
 function leaveSelection(){setMarked([]);setSelecting(false)}
 async function migrate(){
  if(!user||busy)return
  const rows=cases.filter(x=>marked.includes(x.id)&&!x.shared&&!x.cloud)
  if(!rows.length||!await confirmDialog('¿Sincronizar '+rows.length+' fichas locales con '+user.name+' · '+user.clinic+'? Comprueba que pertenecen a esta cuenta.'))return
  setBusy(true)
  try{
   if(await vetAccess().uid()!==reader)throw Error()
   const table=repo.db.professionalCases
   await repo.db.transaction('rw',table,async()=>{
    for(const row of rows){
     const current=await table.get(row.id)
     if(!current||current.deletedAt||current.cloud||current.shared)throw Error()
     if(await table.filter(x=>x.cloud?.uid===reader&&x.snapshot.pet.id===current.snapshot.pet.id).first())throw Error()
     await table.update(row.id,{cloud:{uid:reader},updatedAt:new Date().toISOString()})
    }
   })
   repo.touch();leaveSelection();sync.retry()
  }catch{setError('Comprueba la conexión y si ya existe una ficha con ese identificador.')}
  finally{setBusy(false)}
 }
 async function erase(rows:ProfessionalCase[]){
  if(!rows.length||busy)return
  const names=rows.map(r=>r.snapshot.pet.name).join(', ')
  if(rows.some(r=>r.cloud)){
   setError('Para proteger el historial sincronizado, las fichas de la clínica no se pueden borrar desde el archivo local.')
   return
  }
  if(!await confirmDialog('¿Eliminar del archivo profesional '+names+' y sus consultas locales? La historia del dueño y su permiso se conservan.'))return
  setBusy(true);setError('')
  try{
   const reminders=rows.flatMap(row=>row.notes.filter(n=>n.reminderPhone||row.shared&&!n.reminderGrant||n.reminderGrant&&n.followup).map(n=>({id:n.id,legacy:!n.reminderGrant,grant:n.reminderGrant??row.shared?.grantId})))
   if(reminders.length){
    const uid=await vetAccess().uid()
    if(rows.some(r=>r.shared&&r.shared.reader!==uid))throw Error()
    for(const n of reminders)if(!await queueReminder(uid,n)){
     setError('Cancelación de WhatsApp pendiente. Comprueba la conexión y vuelve a eliminar la ficha.')
     return
    }
   }
   await repo.db.transaction('rw',repo.db.professionalCases,async()=>{for(const r of rows)await removeProfessionalCase(r.id)})
   repo.touch();setSelected('');leaveSelection()
  }catch{setError('No se pudieron eliminar las fichas. Comprueba tu sesión profesional.')}
  finally{setBusy(false)}
 }
 async function shareSelected(){
  setBusy(true);setError('')
  try{const rows=cases.filter(x=>marked.includes(x.id))
   const text=await exportCases(rows,password)
   await shareFile(new Blob([text],{type:'application/json'}),'Mimuko-fichas-'+toLocalDate(new Date())+'.json','Exportar fichas')
   setExporting(false);setPassword('');leaveSelection()
  }catch(e){setError(e instanceof Error?e.message:'No se pudo exportar.')}
  finally{setBusy(false)}
 }
 async function pick(){try{const text=await pickTextFile();if(text){setFile(text);setPassword('');setError('')}}catch{setError(tl('El archivo clínico no es válido.'))}}
 async function load(){
  if(!file||busy)return
  setBusy(true);setError('')
  try{const id=isCaseBundle(file)?await importCases(file,password):await importClinicalCase(parseClinicalSnapshot(await decryptPortable(file,password,CLINICAL_FORMAT)));setSelected(id);setFile(null);setPassword('')}
  catch(e){setError(e instanceof Error?e.message:tl('El archivo clínico no es válido.'))}
  finally{setBusy(false)}
 }
 async function exportNote(format:'pdf'|'html'|'text'){
  if(!c||!note)return
  setBusy(true)
  try{
   const {notePdf,noteHtml,noteText}=await import('../../report/clinicalNote')
   const name='Mimuko-'+safeFileName(c.snapshot.pet.name)+'-consulta-'+note.id.slice(0,8)
   if(format==='text'){const result=await shareText(tl('Informe de consulta'),noteText(c.snapshot.pet.name,note));if(result==='copied')await copyText(noteText(c.snapshot.pet.name,note))}
   else await shareFile(format==='pdf'?notePdf(c.snapshot.pet.name,note):noteHtml(c.snapshot.pet.name,note),name+'.'+format,tl('Informe de consulta'))
  }catch{setError(tl('No se pudo guardar.'))}
  finally{setBusy(false)}
 }
 if(restoring)return <main className="screen"><p role="status">Abriendo archivo profesional…</p></main>
 return <div className="app clinical-app">
 <header className="topbar">{c?<button className="icon-btn" onClick={()=>{setSelected('');setError('')}} aria-label={tl('Volver')}><IconBack/></button>:<Link to="/perfiles" className="icon-btn" aria-label={tl('Cambiar de perfil')}><IconGear/></Link>}<h1>{tl('Mimuko Profesional')}</h1></header>
 {!c&&<nav className="clinic-nav" aria-label={tl('Mimuko Profesional')}>
   <button aria-pressed={!panel} onClick={()=>{setPanel(null);setSection('all');setQuery('')}}><IconPaw/>{tl('Pacientes')}</button>
   <button onClick={()=>{setPanel('Agenda');setFilter('')}}><IconToday/>{tl('Agenda')}</button>
   <button onClick={()=>{setPanel('Consultas');setFilter('')}}><IconDoc/>{tl('Consultas')}</button>
   <button onClick={()=>setPanel('Gestión')}><IconGear/>{tl('Gestión')}</button>
 </nav>}
 {reader&&<WhatsAppAlerts key={reader} uid={reader} onReview={()=>{setPanel(null);setSelected('');setSection('shared')}}/>}
 {panel&&<Sheet title={tl(panel)} onClose={()=>setPanel(null)}>
   {panel==='Equipo'?<Team key={reader} uid={reader} name={author.author} clinic={author.clinic}/>:panel==='Gestión'?<>
     <button className="btn block" onClick={()=>navigate('/perfiles')}><IconGear/>{tl('Cambiar de perfil')}</button>
     <button className="btn block" onClick={()=>navigate('/profesional/directo')}><IconPaw/>{tl('Cuenta profesional')}</button>
     {CLINIC_ENABLED&&<button className="btn primary block" onClick={()=>location.assign('./clinica.html')}>{tl('Clínica en la nube')}</button>}
   </>:<>
     {panel==='Agenda'&&CLINIC_ENABLED&&<button className="btn primary block" onClick={()=>reader?setPanel('Equipo'):navigate('/profesional/directo')}><IconToday/>{reader?'Agenda del equipo':'Iniciar sesión para ver el equipo'}</button>}
     <p className="hint">Mis pacientes</p>
     <DictateField value={filter} onChange={setFilter} placeholder={tl('Buscar pacientes o consultas')}/>
     {CLINIC_ENABLED&&<button className="btn block" onClick={()=>location.assign('./clinica.html')}>{tl('Clínica en la nube')}</button>}
     {(()=>{
       const records=cases.filter(x=>!x.shared).flatMap(x=>x.notes.map(n=>({
         patient:x.snapshot.pet.name,id:x.id,n,date:panel==='Agenda'?n.followup:n.at
       }))).filter(r=>r.date&&matchesText(searchTerms(filter),r.patient,r.n.reason,r.date))
       records.sort((a,b)=>(panel==='Agenda'?1:-1)*String(a.date).localeCompare(String(b.date))||
         (a.n.followupTime||'').localeCompare(b.n.followupTime||''))
       return records.length?records.map(r=><button className="clinic-record" key={r.id+r.n.id} onClick={()=>{
         setSelected(r.id);setNote(r.n);setPanel(null)
       }}><b>{r.patient}</b><span>{panel==='Agenda'?r.date+' '+(r.n.followupTime||''):formatDateTime(r.n.at)}</span>{r.n.reason}</button>):<p>{tl('Sin resultados')}</p>
     })()}
   </>}
 </Sheet>}
 <main className={'screen'+(c?'':' patient-screen')}>
 {!c&&<div className="directory-head">
   <h2>{tl('Pacientes')} <span aria-live="polite">{cases.length}</span></h2>
   <button className="btn primary" onClick={()=>setNewPatient(true)}><IconPlus/>{tl('Nuevo paciente')}</button>
 </div>}
 <div className={c?'health-scroll':'directory-body'}>
 {c&&<> <PassportButton onClick={()=>{setScanOpen(true);setNewPatient(true)}} detail={c.snapshot.pet.name}/>
 <section className={"health-card clinical-hero" +(c?" case-card case-local":"")}>{c&&<Avatar pet={c.snapshot.pet}/>}<h2>{c?c.snapshot.pet.name:tl('Pacientes')}</h2>{c&&<p>{[speciesLabel(c.snapshot.pet.species,c.snapshot.pet.speciesName),c.snapshot.pet.breed].filter(Boolean).join(' · ')}</p>}<p className="hint">{c?c.cloud?'Archivo de la clínica':<><CaseBadge/> Solo en este dispositivo</>:'Busca por paciente, medicamento o cualquier palabra del historial.'}</p>{c&&<p>{tl('Datos recibidos el {0}',formatDateTime(c.snapshot.exportedAt))}</p>}</section>
 {c&&<OwnerContact caseId={c.id}/>}
 {c&&<ImportReport target={c.id} name={c.snapshot.pet.name} professional/>}
 </>}
 {CLINIC_ENABLED&&(!c||c.cloud)&&<div className="directory-sync">
 {user?<>{sync.locked?<><small role="status">{sync.status}</small>
 <SyncInvitation key={reader} user={user} offer={sync.offerSync} done={sync.retry}/></>:
 <details><summary><span role="status">{sync.status||'Comprobando archivo…'}</span></summary>
 <button className="btn" type="button" onClick={sync.retry}>Sincronizar ahora</button>
 <button className="btn" type="button" onClick={()=>location.assign('./clinica.html')}>Abrir clínica en la nube</button>
 {!c&&cases.some(x=>!x.shared&&!x.cloud)&&<small>Para añadir fichas anteriores, usa «Seleccionar fichas» y «Sincronizar seleccionadas».</small>}</details>}</>:<Link to="/profesional/directo">Iniciar sesión para sincronizar</Link>}</div>}
 {!c?<DirectoryScroll reset={JSON.stringify([section,query,reader])} count={count}>
 {!c&&!!due.length&&<details className="pro-box"><summary>Citas de hoy y anteriores · {due.length}</summary>{due.map(n=><div key={n.caseId+n.id} className="pro-row"><span>{n.followup} {n.followupTime} · {n.patient} · {n.reason}</span><button onClick={()=>{setSelected(n.caseId);setNote(cases.find(x=>x.id===n.caseId)?.notes.find(x=>x.id===n.id)??null)}}>Revisar</button></div>)}</details>}
 <DictateField aria-label={tl('Buscar pacientes o consultas')} value={query} onChange={setQuery} placeholder={tl('Nombre, medicamento o palabra')}/>
 <div className="directory-tabs" role="group" aria-label="Tipo de ficha">
 {([['all','Todos',cases.length],['local',user?'Mis pacientes':'Fichas locales',cases.length-sharedCount],['shared','Fichas compartidas',sharedCount]] as const).map(([key,label,total])=>
   <button key={key} aria-pressed={(query.trim()?'all':section)===key} onClick={()=>{setOptionsFor('');setSection(key);setQuery('')}}>
     <span>{label}</span> <b>{total}</b>
   </button>)}
 </div>
 <div className="patient-tools directory-tools">
 <small role="status">{query.trim()?'Resultados · '+count+' de '+cases.length:count===1?'1 paciente':count+' pacientes'}</small>
 <button className="btn" onClick={()=>selecting?leaveSelection():setSelecting(true)}>{selecting?<Actions.IconClose/>:<Actions.IconCheck/>}{selecting?'Cancelar selección':'Seleccionar fichas'}</button>
 {selecting&&<><b aria-live="polite">{marked.length} seleccionadas</b>{user&&!sync.locked&&marked.length>0&&cases.filter(x=>marked.includes(x.id)).every(x=>!x.cloud&&!x.shared)&&<button className="btn" disabled={busy} onClick={()=>void migrate()}>Sincronizar seleccionadas</button>}<button className="btn" disabled={!marked.length||busy} onClick={()=>{setExporting(true);setPassword('');setError('')}}><IconShare/> Exportar</button><button className="btn danger" disabled={!marked.length||busy||cases.some(x=>x.cloud&&marked.includes(x.id))} onClick={()=>void erase(cases.filter(x=>marked.includes(x.id)))}><Actions.IconTrash/> Eliminar</button></>}</div>
 {showShared&&sharedPatients.map(({item,match,historyQuery})=><div key={item.id} className="shared-patient-actions"><div className="shared-row"><PatientButton className="health-card professional-patient case-card case-shared" selecting={selecting} selected={marked.includes(item.id)} onSelect={()=>toggle(item.id)} onOpen={()=>{
 const grant=item.shared!,key=localStorage.getItem('clinic-link:'+reader+':'+grant.grantId)
 navigate('/profesional/directo',{state:key?{invitation:'MC1.'+grant.grantId+'.'+key}:null})
 }}><Avatar pet={item.snapshot.pet}/><span><b>{item.snapshot.pet.name}</b><small><CaseBadge shared/></small>{match&&<small>{match.title}</small>}</span>{marked.includes(item.id)?<Actions.IconCheck/>:<IconNext/>}</PatientButton>
 {!selecting&&section!=='shared'&&<button className="shared-options" aria-label={'Opciones de '+item.snapshot.pet.name} aria-expanded={optionsFor===item.id} onClick={()=>setOptionsFor(optionsFor===item.id?'':item.id)}>•••</button>}</div>
 {!selecting&&(section==='shared'||optionsFor===item.id)&&<div className="patient-tools"><button className="btn" onClick={()=>{setInitialSearch(historyQuery);setSelected(item.id)}}><Actions.IconDevice/> Abrir copia local</button><button className="btn patient-trash" aria-label={'Eliminar copia local de '+item.snapshot.pet.name} onClick={()=>void erase([item])}><Actions.IconTrash/></button></div>}</div>)}
 {section==='shared'&&!query.trim()&&!sharedPatients.length&&<p>No hay fichas compartidas abiertas previamente con esta cuenta.</p>}
 {query.trim()&&!patients.length&&<p role="status">{tl('Sin resultados')}</p>}
 {showOwn&&ownPatients.map(({item:x,match,historyQuery})=><PatientButton className="health-card professional-patient case-card case-local" key={x.id} selecting={selecting} selected={marked.includes(x.id)} onSelect={()=>toggle(x.id)} onOpen={()=>{setInitialSearch(historyQuery);setSelected(x.id)}}><Avatar pet={x.snapshot.pet}/><span><b>{x.snapshot.pet.name}</b><small>{x.cloud?'Clínica':<CaseBadge/>} · {match?formatDateTime(match.at)+' · '+match.title:formatDateTime(x.snapshot.exportedAt)}</small></span>{marked.includes(x.id)?<Actions.IconCheck/>:<IconNext/>}</PatientButton>)}
 <div data-patients-end=""/>
 {!query.trim()&&!count&&section!=='shared'&&<p className="hint">{sync.locked?'Sincroniza con la web para ver las fichas de la clínica.':'No hay pacientes en esta lista.'}</p>}
  <PassportButton onClick={()=>{setScanOpen(true);setNewPatient(true)}} detail={tl('Dar de alta con una foto')}/>
 <button className="btn block" onClick={()=>void pick()}><Actions.IconDownload/> {tl('Importar copia clínica')}</button><Link className="btn block" to="/profesional/directo"><Actions.IconStethoscope/> {tl('Acceso profesional')}</Link><p className="hint">{tl('Pide al propietario una copia clínica cifrada desde el modo consulta. Los informes PDF y HTML no requieren instalar Mimuko.')}</p></DirectoryScroll>:<>
 <button className="btn block" onClick={()=>setNewPatient(true)}><Actions.IconEdit/> {tl('Editar ficha')}</button><section className="health-card"><h2>{tl('Alergias')}</h2><p>{c.snapshot.pet.allergies.join(' · ')||tl('Sin datos')}</p><h2>{tl('Patologías')}</h2><p>{c.snapshot.pet.conditions.join(' · ')||tl('Sin datos')}</p></section>
 <TreatmentReview snapshot={c.snapshot}/><Documents patient={c.snapshot.pet.name}/><section className="health-card"><h2>{tl('Consultas')}</h2><button className="btn primary block" onClick={()=>setEdit(true)}><IconPlus/>{tl('Nueva consulta')}</button>{c.notes.slice().reverse().map(n=><button className="list-item" key={n.id} onClick={()=>{setNote(n);setError('')}}><IconDoc/><span className="txt"><b>{n.reason||tl('Informe de consulta')}</b><small>{formatDateTime(n.at)} · {n.author}</small></span><IconNext/></button>)}</section>
 <HistoryView key={c.id} initialQuery={initialSearch} patient={c.snapshot.pet.name} entries={entries} now={now} onConsultation={id=>setNote(c.notes.find(n=>n.id===id)??null)}/>
 <button className="btn block" onClick={()=>void pick()}><Actions.IconDownload/> {tl('Importar copia clínica')}</button>
 {!c.cloud&&<button className="btn danger block" disabled={busy} onClick={()=>void erase([c])}><Actions.IconTrash/> {tl('Eliminar registro')}</button>}
 </>}
 {error&&!file&&!note&&<p role="alert" className="error">{error}</p>}
 </div></main>
 {exporting&&<Sheet title="Exportar fichas seleccionadas" onClose={()=>{if(!busy){setExporting(false);setPassword('');setError('')}}}><label className="field">Contraseña para importar estas fichas<input className="input" type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><p>Mínimo 12 caracteres.</p>{error&&<p role="alert">{error}</p>}<button className="btn primary" disabled={busy||password.length<12} onClick={()=>void shareSelected()}><IconShare/> Exportar {marked.length} fichas</button></Sheet>}
 {file&&<Sheet title={tl('Importar copia clínica')} onClose={()=>{if(!busy){setFile(null);setPassword('');setError('')}}}><label className="field"><span className="lbl">{tl('Contraseña')}</span><input className="input" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy} className="btn primary block" onClick={()=>void load()}><Actions.IconDownload/> {tl('Importar')}</button></Sheet>}
 {newPatient&&<NewPatient uid={reader||undefined} initial={scanOpen} patient={c} onClose={()=>{setScanOpen(false);setNewPatient(false)}} onSave={id=>{setSelected(id);setScanOpen(false);setNewPatient(false)}}/>}
 {edit&&c&&<ConsultEditor author={author} remember={setAuthor} caseId={c.id} initial={note} onClose={()=>{setEdit(false);setNote(null)}}/>}
 {note&&!edit&&c&&<Sheet title={tl('Informe de consulta')} onClose={()=>{if(!busy)setNote(null)}}><button className="btn" onClick={()=>setEdit(true)}><Actions.IconEdit/> {tl('Editar')}</button><p className="hint">{formatDateTime(note.at)} · {note.author}</p><Documents key={note.id} patient={c.snapshot.pet.name} note={note}/><p className="health-note">{[note.reason,note.findings,note.assessment,note.plan,note.followup].filter(Boolean).join('\n\n')}</p><button className="btn primary block" disabled={busy} onClick={()=>void exportNote('pdf')}><IconShare/> {tl('Compartir informe en PDF')}</button><button className="btn block" disabled={busy} onClick={()=>void exportNote('html')}><Actions.IconShare/> {tl('Compartir archivo HTML')}</button><button className="btn block" disabled={busy} onClick={()=>void exportNote('text')}><Actions.IconShare/> {tl('Compartir resumen de texto')}</button><p className="hint">{tl('El destinatario puede abrir el informe sin instalar Mimuko ni crear una cuenta.')}</p>{error&&<p role="alert" className="error">{error}</p>}</Sheet>}
 </div>
}
// DEF-04: contador persistente de avisos de WhatsApp sin confirmar. Se ve sin
// entrar en ninguna sección y se mantiene hasta marcarlo como revisado; los
// avisos nuevos o que cambien de estado vuelven a contar. No hay reintento
// directo (ver clinic/whatsapp.ts): reprogramar es editar la cita en la ficha
// compartida, a donde lleva «Revisar citas».
function WhatsAppAlerts({uid,onReview}:{uid:string;onReview:()=>void}){
 const {alerts,count,acknowledge}=useWhatsAppAlerts(uid)
 if(!count)return null
 return <section className="pro-box" role="alert">
  <b>{count===1?'1 aviso de WhatsApp sin confirmar':count+' avisos de WhatsApp sin confirmar'}</b>
  <details><summary>Ver avisos</summary>
   {alerts.map((r,i)=><p key={i}>{r.date} {r.time} · {r.days} días antes · {WHATSAPP_STATE_LABELS[r.state]??r.state}</p>)}
  </details>
  <p><small>Para reprogramar un aviso, abre la ficha compartida y edita la cita: se volverá a programar con la autorización vigente del dueño. Si el resultado es desconocido, comprueba antes en WhatsApp que no se envió.</small></p>
  <div className="patient-tools">
   <button className="btn" onClick={onReview}>Revisar citas</button>
   <button className="btn" onClick={acknowledge}>Marcar como revisados</button>
  </div>
 </section>
}
function ConsultEditor({caseId,initial,onClose,author,remember}:{author:AuthorDetails;remember:(value:AuthorDetails)=>void;caseId:string;initial:ProfessionalNote|null;onClose:()=>void}){
 const [data,setData]=useState({reminderPhone:initial?.reminderPhone??'',author:initial?.author??author.author,clinic:initial?.clinic??author.clinic,reason:initial?.reason??'',findings:initial?.findings??'',assessment:initial?.assessment??'',plan:initial?.plan??'',followup:initial?.followup??'',followupTime:initial?.followupTime??''}),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{
   if(!initial&&author.author)setData(d=>({...d,author:d.author||author.author,clinic:d.clinic||author.clinic}))
 },[author,initial])
 const [when,setWhen]=useState(toInputDateTime(initial?.at??new Date().toISOString()))
 const fields=[['author',tl('Profesional (identidad declarada)')],['clinic',tl('Clínica')],['reason',tl('Motivo de consulta')],['findings',tl('Exploración y hallazgos')],['assessment',tl('Valoración clínica')],['plan',tl('Plan y seguimiento')]] as const
 async function save(){
  if(!when||!data.author.trim()||!data.reason.trim())return
  setBusy(true)
  try{const at=initial&&when===toInputDateTime(initial.at)?initial.at:fromInputDateTime(when);const fields={...data,reminderPhone:''}
   if(initial?.reminderPhone){
    const identity=await vetAccess().professionalSession()
    const row=await repo.db.professionalCases.get(caseId)
    if(!identity||!row||(row.shared&&row.shared.reader!==identity.uid))throw Error()
    const ok=await queueReminder(identity.uid,{id:initial.id,grant:initial.reminderGrant??row.shared?.grantId,legacy:!initial.reminderGrant})
    if(!ok){
     setError('Cancelación de WhatsApp pendiente. Comprueba la conexión y vuelve a guardar.')
     setBusy(false);return
    }
   }
   if(initial)await updateProfessionalNote(caseId,{...initial,...fields,at})
   else {await appendProfessionalNote(caseId,fields,at);remember({author:data.author,clinic:data.clinic})}
   onClose()}catch{setError(tl('No se pudo guardar.'));setBusy(false)}
 }
 return <Sheet title={initial?tl('Editar registro'):tl('Nueva consulta')} onClose={()=>{if(!busy)onClose()}}><p className="hint">{tl('Identidad del autor no verificada por Mimuko. Documento redactado por su autor, no generado como recomendación médica por la app.')}</p> {!initial?.booking&&<Assistant data={data} apply={v=>setData(d=>({...d,...v}))} reasonMax={180} />} {fields.map(([key,label])=><label className="field" key={key}><span className="lbl">{label}</span>{['findings','assessment','plan'].includes(key)?<DictateField multiline rows={3} maxLength={5000} value={data[key]} onChange={text =>setData(d=>({...d,[key]:text}))}/>:<DictateField maxLength={180} value={data[key]} onChange={text =>setData(d=>({...d,[key]:text}))}/>}</label>)}<label className="field"><span className="lbl">{tl('Fecha y hora')}</span><input type="datetime-local" className="input" value={when} onChange={e=>setWhen(e.target.value)}/></label><label className="field"><span className="lbl">{tl('Próxima cita')}</span><input type="date" className="input" value={data.followup} onChange={e=>setData(d=>({...d,followup:e.target.value,followupTime:e.target.value?d.followupTime:''}))}/></label>{data.followup&&<label className="field">Hora de la cita<input className="input" type="time" value={data.followupTime} onChange={e=>setData(d=>({...d,followupTime:e.target.value}))}/></label>}{initial?.reminderPhone&&<p>Guardar la copia local cancelará los avisos de esta consulta. Para reprogramarlos, edita la ficha compartida.</p>}{data.followup&&<p>Los avisos de WhatsApp requieren una ficha compartida activa.</p>} {error&&<p className="error">{error}</p>}<button className="btn primary block" disabled={busy||!data.author.trim()||!data.reason.trim()} onClick={()=>void save()}><Actions.IconCheck/> {tl('Guardar')}</button></Sheet>
}

function NewPatient({uid,initial,patient,onClose,onSave}:{uid?:string;initial:boolean;patient?:ProfessionalCase;onClose:()=>void;onSave:(id:string)=>void}){
 const pet=patient?.snapshot.pet
 const [name,setName]=useState(pet?.name??''),[species,setSpecies]=useState<Species>(pet?.species??'dog'),[sex,setSex]=useState<Sex>(pet?.sex??'unknown'),[breed,setBreed]=useState(pet?.breed??''),[birth,setBirth]=useState(pet?.birthDate??''),[allergies,setAllergies]=useState(pet?.allergies.join(', ')??''),[conditions,setConditions]=useState(pet?.conditions.join(', ')??''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [avatarStyle,setAvatarStyle]=useState(pet?.avatarStyle)
 const [animal,setAnimal]=useState(pet?.speciesName??'')
 const [scan,setScan]=useState<Scan>({pet:{},entries:[]})
 function applyScan(result:Scan){
   const next=result.pet
   setScan({pet:{...scan.pet,...next},entries:result.entries})
   if(next.name!==undefined)setName(next.name)
   if(next.species&&next.species!==species){setSpecies(next.species);setAvatarStyle(undefined)}
   if(next.sex)setSex(next.sex)
   if(next.breed!==undefined)setBreed(next.breed)
   if(next.birthDate!==undefined)setBirth(next.birthDate)
 }
 const ownerName=scan.pet.ownerName??pet?.ownerName??patient?.contact?.name
 const ownerPhone=scan.pet.ownerPhone??pet?.ownerPhone??patient?.contact?.phone
 const split=(s:string)=>s.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean)
 async function save(){
  if(!name.trim()||busy)return
  if(birth>toLocalDate(new Date()))return setError('La fecha de nacimiento no puede ser futura.')
  if(name.length>100)return setError('El nombre admite hasta 100 caracteres.')
  if(species==='other'&&!animal.trim())return setError(tl('Indica el tipo de animal.'))
  setBusy(true)
  try{const fields={...scan.pet,name:name.trim(),species,avatarStyle,speciesName:species==='other'?animal.trim():undefined,sex,breed:breed.trim()||undefined,birthDate:birth||undefined,allergies:split(allergies),conditions:split(conditions)};onSave(patient?await updateProfessionalPatient(patient.id,fields,scan.entries):await createProfessionalPatient(fields,scan.entries,uid))}
  catch{setError(tl('No se pudo guardar.'));setBusy(false)}
 }
 return <Sheet title={patient?tl('Editar ficha'):tl('Nuevo paciente')} onClose={()=>{if(!busy)onClose()}}>
 <PassportForm draft={scan} onApply={applyScan} current={{...pet,...scan.pet,name,species:pet||species!=='dog'?species:undefined,sex,breed,birthDate:birth,ownerName,ownerPhone}} professional history={patient?.snapshot.healthItems} initial={initial}/>
 <p className="hint">{tl('El propietario no necesita instalar Mimuko para recibir un informe de consulta.')}</p>
 <label className="field"><span className="lbl">{tl('Nombre')}</span><DictateField value={name} onChange={text =>setName(text)} maxLength={100}/></label>
 <div className="two"><label className="field"><span className="lbl">{tl('Especie')}</span><select className="input" value={species} onChange={e=>{setSpecies(e.target.value as Species);setBreed('');setAvatarStyle(undefined)}}>{SPECIES_ORDER.map(s=><option key={s} value={s}>{speciesLabel(s)}</option>)}</select></label><label className="field"><span className="lbl">{tl('Sexo')}</span><select className="input" value={sex} onChange={e=>setSex(e.target.value as Sex)}><option value="unknown">{tl('Sin especificar')}</option><option value="male">{tl('Macho')}</option><option value="female">{tl('Hembra')}</option></select></label></div>
 {species==='other'&&<label className="field"><span className="lbl">{tl('Tipo de animal')}</span><DictateField maxLength={80} value={animal} onChange={setAnimal}/></label>}
 <label className="field"><span className="lbl">{tl('Raza')}</span><DictatedBreed species={species} animal={animal} value={breed} onChange={setBreed}/></label>
 {!pet?.photo&&<PortraitChoice pet={{species,breed,speciesName:animal,avatarStyle}} choose={setAvatarStyle}/>}
 <label className="field"><span className="lbl">{tl('Nacimiento')}</span><input type="date" max={toLocalDate(new Date())} className="input" value={birth} onChange={e=>setBirth(e.target.value)}/></label>
 <label className="field"><span className="lbl">{tl('Alergias')}</span><DictateField multiline rows={2} value={allergies} onChange={text =>setAllergies(text)}/></label>
 <label className="field"><span className="lbl">{tl('Patologías')}</span><DictateField multiline rows={2} value={conditions} onChange={text =>setConditions(text)}/></label>
 {error&&<p role="alert" className="error">{error}</p>}
 <button className="btn primary block" disabled={!name.trim()||busy} onClick={()=>void save()}><Actions.IconCheck/> {tl('Guardar')}</button>
 </Sheet>
}
