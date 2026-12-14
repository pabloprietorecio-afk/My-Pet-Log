import { AccountDeletionLink } from '../AccountDeletion'
import {Archive} from '../../web/archive'
import {connectArchive} from '../../clinic/useClinicArchive'
import {pairedDirectory,publishLinks} from '../../clinic/directory'
import {WhatsAppClinic,ReminderChoice} from '../WhatsAppClinic'
import {queueReminder} from '../../clinic/whatsapp'
import {OwnerContact} from '../OwnerContact'
import * as Actions from '../icons'
import {CaseBadge} from '../CaseBadge'
import {archiveSharedCase,passportProfileFor,saveSharedPassport,sharedPassportFor,type SharedPassport} from '../../data/professional'
import {repo} from '../../data/instance'
import {PassportForm} from '../Passport'
import type {Scan} from '../../domain/passport'
import {invitationCode} from '../../clinic/invite'
import {Assistant} from '../../pro/Assistant'
import {TreatmentReview} from '../../pro/TreatmentReview'
import {Documents} from '../../pro/Documents'
import { DictateField } from '../DictateField'
import {useEffect,useRef,useState} from 'react'
import {Link,useLocation,useNavigate} from 'react-router-dom'
import {CLINIC_ENABLED,vetAccess,parseGrantCode,type VetIdentity,type GrantRef,type ConsultationInput,type ClinicalConsultation} from '../../clinic/access'
import {clinicalHistory,type ClinicalEntry} from '../../domain/clinicalHistory'
import {isTreatmentActive,doseText,scheduleText} from '../../domain/schedule'
import {toInputDateTime,fromInputDateTime,formatDateTime} from '../../domain/time'
import {notePdf,noteHtml,noteText} from '../../report/clinicalNote'
import {safeFileName} from '../../report/export'
import {copyText,shareFile,shareText} from '../../platform/files'
import {HistoryView} from '../ClinicalTimeline'
import {Avatar,Sheet} from '../components'
import {IconBack,IconPlus} from '../icons'
import {tl} from '../../i18n'
type Case=Awaited<ReturnType<ReturnType<typeof vetAccess>['read']>>
function registrationError(error:unknown){
 const messages:Record<string,string>={
  'auth/email-already-in-use':'Ya existe una cuenta con ese correo. Utiliza su contraseña y continúa con el perfil.',
  'auth/invalid-email':'Revisa el formato del correo.',
  'auth/invalid-credential':'El correo y la contraseña no coinciden con una cuenta.',
  'auth/operation-not-allowed':'El alta por correo está desactivada en Firebase.',
  'auth/network-request-failed':'No se pudo conectar. Comprueba tu conexión.',
  'permission-denied':'Firebase ha denegado la operación. Comprueba que las reglas del alta profesional están desplegadas.'
 }
 if(error && typeof error==='object' && 'code' in error)return messages[String(error.code)]??'No se pudo completar el alta. Inténtalo de nuevo.'
 return error instanceof Error?error.message:'No se pudo completar el alta.'
}
export function ClinicVet(){
 const location=useLocation(),navigate=useNavigate()
 const pending=invitationCode(String(location.state?.invitation??''))
 const [identity,setIdentity]=useState<VetIdentity|null>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState(''),[grant,setGrant]=useState<GrantRef|null>(null),[data,setData]=useState<Case|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[editor,setEditor]=useState(false),[note,setNote]=useState<ClinicalConsultation|null>(null)
 const [alias,setAlias]=useState(''),[name,setName]=useState(''),[clinic,setClinic]=useState(''),[setup,setSetup]=useState(false),[message,setMessage]=useState('')
 const [restoring,setRestoring]=useState(CLINIC_ENABLED)
 const [pairing,setPairing]=useState('')
 const [caseId,setCaseId]=useState('')
 const [localPassport,setLocalPassport]=useState<SharedPassport>()
 const [passportDraft,setPassportDraft]=useState<Scan|null>(null)
 const [passportSuspended,setPassportSuspended]=useState(false)
 const [passportSaved,setPassportSaved]=useState(false)
 const picking=useRef(false)
 const generation=useRef(0),working=useRef(false),mounted=useRef(true)
 function clear(){generation.current++;setGrant(null);setData(null);setEditor(false);setNote(null);setCode('');setPairing('');setCaseId('');setLocalPassport(undefined);setPassportDraft(null);setPassportSaved(false);setPassportSuspended(false);picking.current=false}
 useEffect(()=>{
   mounted.current=true
   let active=true
   if(CLINIC_ENABLED)void vetAccess().professionalSession()
     .then(session=>{if(active)setIdentity(session)})
     .catch(()=>{if(active)setError('No se pudo recuperar la sesión profesional.')})
     .finally(()=>{if(active)setRestoring(false)})
   return ()=>{active=false;mounted.current=false;generation.current++}
 },[])
 async function run(work:()=>Promise<void>){
  if(working.current)return
  working.current=true;setBusy(true);setError('')
  try{await work()}catch(e){if(mounted.current)setError(setup&&!identity?registrationError(e):tl('Acceso clínico no disponible o revocado.'))}finally{working.current=false;if(mounted.current)setBusy(false)}
 }
 async function load(g:GrantRef){
  const n=++generation.current
  try{
   const next=await vetAccess().read(g)
   if(mounted.current&&generation.current===n&&document.visibilityState==='visible'){
    if(!identity)return
    const archiveId=await archiveSharedCase(next.snapshot,next.notes.map(n=>({...n,author:n.name})),{reader:identity.uid,grantId:g.id,expiresAt:next.expiresAt,version:next.version})
    localStorage.setItem('clinic-link:'+identity.uid+':'+g.id,g.key)
    if(!grant&&pairedDirectory(identity.uid))void publishLinks(identity.uid).catch(()=>setError('Abre Vincular PC para reintentar la sincronización.'))
    const archived=await repo.db.professionalCases.get(archiveId)
    if(mounted.current&&generation.current===n&&document.visibilityState==='visible'){
     setCaseId(archiveId);setLocalPassport(sharedPassportFor(archived,identity.uid,g.id))
     setGrant(g);setData(next);setPassportSuspended(false)
    }
   }
  }catch(e){if(mounted.current&&generation.current===n){clear();setError(tl('Acceso clínico no disponible o revocado.'))}throw e}
 }
 useEffect(()=>{
  if(!grant||!identity)return
  let alive=true
  const verify=async()=>{
   if(!alive||working.current)return
   try{await load(grant)}catch{/* load clears the protected view */}
  }
  const hide=()=>{
   if(document.visibilityState!=='visible'){
    if(picking.current){generation.current++;setPassportSuspended(true)}
    else clear()
   }else void verify()
  }
  const timer=setInterval(()=>void verify(),15000)
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('offline',clear)
  return()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',hide);window.removeEventListener('offline',clear)}
 },[grant,identity])
 useEffect(()=>{
  if(!identity)return
  return vetAccess().watchReader(uid=>{
   if(uid!==identity.uid){clear();setIdentity(null)}
  })
 },[identity])
 const current=data?.snapshot
 const passportHistory=current?[...current.healthItems,...(localPassport?.entries??[])]:[]
 async function savePassport(){
   if(!grant||!current||!identity||!passportDraft||passportSuspended)return
   const ref=grant,draft=passportDraft,reader=identity.uid,at=generation.current
   await run(async()=>{
    const access=vetAccess()
    if(await access.uid()!==reader){clear();throw Error('Different account')}
    try{await access.status(ref)}catch(error){clear();throw error}
    if(!mounted.current||generation.current!==at||document.visibilityState!=='visible')return
    try{
     const saved=await saveSharedPassport(caseId,reader,ref.id,draft)
     if(mounted.current&&generation.current===at){setLocalPassport(saved);setPassportDraft(null);setPassportSaved(true)}
    }catch{if(mounted.current&&generation.current===at)setError(tl('No se pudo guardar.'))}
   })
 }
 const entries:ClinicalEntry[]=current?[
  ...clinicalHistory(current.pet.id,current.types,current.events,current.treatments,current.doseLogs,passportHistory,new Date()),
  ...(data?.notes??[]).map(n=>({id:'verified:'+n.id,at:n.at,title:n.reason,detail:[n.name,n.clinic,n.findings,n.assessment,n.plan,n.followup].filter(Boolean).join(' · '),category:'clinical' as const,icon:'🩺',milestone:true,source:'accredited' as const}))
 ].sort((a,b)=>b.at.localeCompare(a.at)):[]
 useEffect(()=>{
   if(!identity||!pending)return
   navigate(location.pathname,{replace:true,state:null})
   void run(()=>load(parseGrantCode(pending)))
 },[identity,pending])
 async function sendNote(n:ConsultationInput){
  if(!grant||!current||!data||!identity)throw Error('Missing patient')
  const {id,iv}=await vetAccess().saveConsultation(grant,n,note?.id,note?.revision)
  const saved={...n,id,at:n.visitAt??note?.at??new Date().toISOString(),author:identity.name,clinic:identity.clinic}
  setEditor(false);setNote(null)
  await archiveSharedCase(current,[saved],{reader:identity.uid,grantId:grant.id,expiresAt:data.expiresAt,version:data.version})
  if(n.reminderPhone||note?.reminderPhone){
   const ok=await queueReminder(identity.uid,{id,iv,grant:grant.id,date:n.followup,time:n.followupTime,phone:n.reminderPhone})
   if(!ok)setError('Consulta guardada. El cambio de avisos de WhatsApp está pendiente de sincronización. Comprueba que el dueño ha autorizado el número en los permisos de la app.')
  }
  await load(grant)
 }
 async function exportNote(n:ClinicalConsultation,format:'pdf'|'html'|'text'){
  if(!grant||!current)return
  const name=current.pet.name,g=grant
  await run(async()=>{
   await vetAccess().status(g)
   const p={id:n.id,at:n.at,author:n.name,clinic:n.clinic,reason:n.reason,findings:n.findings,assessment:n.assessment,plan:n.plan,followup:n.followup,followupTime:n.followupTime}
   const author={uid:n.author}
   if(format==='text')await shareText(tl('Informe de consulta'),noteText(name,p,author))
   else await shareFile(format==='pdf'?notePdf(name,p,author):noteHtml(name,p,author),'Mimuko-'+safeFileName(name)+'-consulta.'+format,tl('Informe de consulta'))
  })
 }
 return <div className="app clinical-app"><header className="topbar"><Link to="/profesional" className="icon-btn" aria-label={tl('Volver')}><IconBack/></Link><h1>{current?tl('Ficha compartida'):tl('Acceso profesional')}</h1></header>{passportSuspended&&<p role="status">{tl('Preparando…')}</p>}<main className="screen" style={passportSuspended?{display:'none'}:undefined}><div className="health-scroll">
 {!CLINIC_ENABLED?<section className="health-card"><p>{tl('El acceso en directo aún no está habilitado. Puedes compartir el PDF o una copia clínica cifrada.')}</p></section>:restoring?<p role="status">Comprobando sesión profesional…</p>:!identity?<section className="health-card"><h2>{tl('Identificación profesional')}</h2><p className="hint">{'Entra con tu correo. Tu alias permite al dueño encontrarte.'}</p><label className="field"><span className="lbl">{tl('Correo')}</span><input type="email" autoComplete="username" className="input" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span className="lbl">{tl('Contraseña')}</span><input type="password" autoComplete="current-password" className="input" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="btn primary" disabled={busy||!email.trim()||!password} onClick={()=>void run(async()=>{try{const user=await vetAccess().login(email,password);const unlocked=await connectArchive(user,password);setIdentity(user);if(!unlocked)setError('Desbloquea el archivo en Pacientes para sincronizar.')}finally{setPassword('')}})}><Actions.IconLink/> {tl('Iniciar sesión')}</button>
 <button className="btn" onClick={()=>setSetup(!setup)}><Actions.IconPlus/> Alta profesional</button>
 {setup&&<><p className="hint">Para crear una cuenta nueva, introduce tu correo y una contraseña de al menos 8 caracteres.</p><button className="btn" disabled={busy||!email.trim()||password.length<8} onClick={()=>void run(async()=>{await vetAccess().registerProfessional(email,password);setMessage('Confirma el correo y después guarda tu perfil.')})}><Actions.IconMail/> Crear cuenta y verificar correo</button>
 {message&&<p role="status">{message}</p>}
 <p className="hint">Si ya has verificado el correo, completa estos datos con la contraseña de tu cuenta.</p>
 <label>Alias profesional<input className="input" value={alias} onChange={e=>setAlias(e.target.value)} placeholder="Una palabra o frase"/></label>
 <label>Nombre profesional<input className="input" value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
 <label>Clínica<input className="input" value={clinic} maxLength={120} onChange={e=>setClinic(e.target.value)}/></label>
 <button className="btn primary" disabled={busy||!email.trim()||!password||!alias.trim()||!name.trim()||!clinic.trim()} onClick={()=>void run(async()=>{const user=await vetAccess().claimAlias(email,password,alias,name,clinic);const unlocked=await connectArchive(user,password);setIdentity(user);if(!unlocked)setError('Desbloquea el archivo en Pacientes para sincronizar.');setPassword('')})}><Actions.IconCheck/> Guardar perfil</button>
 </>}</section>:<>
 {!current&&<section className="health-card clinical-hero"><h2>{identity.name}</h2><p>{identity.clinic}</p><small>{identity.alias?'Alias profesional':'Nombre profesional'}</small><p className="health-note">{identity.alias??identity.name}</p><div className="two"><button className="btn" onClick={()=>void copyText(identity.alias??identity.name)}><Actions.IconCopy/> {tl('Copiar texto')}</button><button className="btn" disabled={busy} onClick={()=>void run(async()=>{clear();Archive.clear(identity.uid);await vetAccess().logout();setIdentity(null)})}><Actions.IconClose/> {tl('Cerrar sesión')}</button></div><p className="hint"><AccountDeletionLink /></p></section>}
 {!current&&<section className="health-card"><h2>Mimuko en el ordenador</h2>
 <p>El archivo de la clínica se sincroniza con la misma cuenta. Para incluir fichas antiguas del móvil, selecciónalas en Pacientes. La vinculación manual de fichas compartidas sigue disponible.</p>
 <button className="btn" disabled={busy} onClick={()=>void run(async()=>setPairing(await publishLinks(identity.uid)))}><Actions.IconDevice/> Vincular PC</button>
 {pairing&&<><p>En la web de Mimuko, inicia sesión y pega este código en Vincular. Es privado y reutilizable.</p>
 <textarea readOnly className="input" value={pairing}/><button className="btn" onClick={()=>void copyText(pairing)}>Copiar código</button>
 <button className="btn" onClick={()=>setPairing('')}>Ocultar</button></>}</section>}
 {!current&&<WhatsAppClinic/>}
 {!current?<section className="health-card"><h2>{tl('Abrir historia clínica')}</h2><label className="field"><span className="lbl">{tl('Código clínico')}</span><textarea rows={3} className="input" value={code} onChange={e=>setCode(e.target.value)}/></label><button className="btn primary" disabled={busy||!code.trim()} onClick={()=>void run(async()=>{await load(parseGrantCode(invitationCode(code)??code));setCode('')})}><Actions.IconEyeOpen/> {tl('Abrir historia clínica')}</button><p className="hint">{'Al abrir la ficha se conserva una copia de la historia y las consultas en este dispositivo.'}</p></section>:<>
 <section className="health-card"><div className="health-row"><Avatar pet={current.pet}/><h2>{current.pet.name}</h2></div>
 <PassportForm key={grant?.id} professional current={{...passportProfileFor(current.pet,localPassport),...passportDraft?.pet}}
   history={passportHistory} draft={passportDraft??{pet:{},entries:[]}}
   suspended={passportSuspended} onPicking={active=>{picking.current=active}}
   onApply={draft=>{setPassportDraft(draft);setPassportSaved(false)}}/>
 <p className="hint">{tl('El pasaporte se guarda en este dispositivo. La ficha del propietario no cambia.')}</p>
 {passportDraft&&<div className="two"><button className="btn primary" disabled={busy} onClick={()=>void savePassport()}>{tl('Guardar pasaporte')}</button><button className="btn" disabled={busy} onClick={()=>setPassportDraft(null)}>{tl('Cancelar')}</button></div>}
 {passportSaved&&<small role="status">{tl('Pasaporte guardado en este dispositivo.')}</small>}</section>
 <div className="two"><button className="btn" disabled={busy} onClick={clear}><Actions.IconClose/> {tl('Cerrar historia clínica')}</button><button className="btn" disabled={busy} onClick={()=>grant&&void run(()=>load(grant))}><Actions.IconRefresh/> {tl('Actualizar')}</button></div>
 <section className="health-card case-card case-shared"><CaseBadge shared/><p>{tl('Datos recibidos el {0}',formatDateTime(current.exportedAt))}</p><small>{tl('Caduca el {0}',formatDateTime(new Date(data?.expiresAt??0).toISOString()))}</small><h3>{tl('Alergias')}</h3><p>{current.pet.allergies.join(' · ')||tl('Sin datos')}</p><h3>{tl('Patologías')}</h3><p>{current.pet.conditions.join(' · ')||tl('Sin datos')}</p><h3>{tl('Tratamientos en curso')}</h3>{current.treatments.filter(t=>isTreatmentActive(t,new Date())).map(t=><p key={t.id}>{t.name} · {doseText(t)} · {scheduleText(t)}</p>)}</section>
 <OwnerContact caseId={caseId}/>
 <HistoryView key={grant?.id} patient={current.pet.name} entries={entries} now={new Date()} onConsultation={id=>setNote(data?.notes.find(n=>n.id===id)??null)}/>
 <TreatmentReview snapshot={current}/><Documents patient={current.pet.name}/><section className="health-card"><h2>{tl('Consultas')}</h2><button className="btn primary" disabled={busy} onClick={()=>setEditor(true)}><IconPlus/>{tl('Nueva consulta')}</button>{(data?.notes??[]).map(n=><button className="list-item" key={n.id} onClick={()=>setNote(n)}><Actions.IconDoc/><span className="txt"><b>{n.reason}</b><small>{n.booking?(n.followup?('Cita · '+n.followup+' '+(n.followupTime??'')):'Cita cancelada'):n.name+' · '+formatDateTime(n.at)}</small></span></button>)}</section>
 </>}
 </>}
 {busy&&<p role="status">{tl('Preparando…')}</p>}{error&&<p role="alert" className="error">{error}</p>}
 </div></main>
 {editor&&grant&&current&&<ClinicNoteEditor caseId={caseId} initial={note} onClose={()=>{setEditor(false);setNote(null)}} onSave={sendNote}/>}
 {note&&!editor&&current&&<Sheet title={tl('Informe de consulta')} onClose={()=>setNote(null)}>{note.author===identity?.uid&&<button className="btn" onClick={()=>setEditor(true)}><Actions.IconEdit/> {tl('Editar')}</button>}<p>{note.name} · {note.clinic}</p><Documents key={note.id} patient={current.pet.name} note={{...note,author:note.name}} uid={note.author}/><p className="health-note">{[note.reason,note.findings,note.assessment,note.plan,note.followup].filter(Boolean).join('\n\n')}</p><button className="btn primary" disabled={busy} onClick={()=>void exportNote(note,'pdf')}><Actions.IconShare/> {tl('Compartir informe en PDF')}</button><button className="btn" disabled={busy} onClick={()=>void exportNote(note,'html')}><Actions.IconShare/> {tl('Compartir archivo HTML')}</button><button className="btn" disabled={busy} onClick={()=>void exportNote(note,'text')}><Actions.IconShare/> {tl('Compartir resumen de texto')}</button></Sheet>}
 </div>
}
function ClinicNoteEditor({initial,onClose,onSave,caseId}:{caseId:string;initial:ClinicalConsultation|null;onClose:()=>void;onSave:(n:ConsultationInput)=>Promise<void>}){
 const [data,setData]=useState<ConsultationInput>({booking:initial?.booking,reminderPhone:initial?.reminderPhone??'',reason:initial?.reason??'',findings:initial?.findings??'',assessment:initial?.assessment??'',plan:initial?.plan??'',followup:initial?.followup??'',followupTime:initial?.followupTime??''}),[busy,setBusy]=useState(false),[error,setError]=useState(false)
 const [when,setWhen]=useState(toInputDateTime(initial?.at??new Date().toISOString()))
 const fields=[['reason',tl('Motivo de consulta')],['findings',tl('Exploración y hallazgos')],['assessment',tl('Valoración clínica')],['plan',tl('Plan y seguimiento')]] as const
 return <Sheet title={initial?tl('Editar registro'):tl('Nueva consulta')} onClose={()=>{if(!busy)onClose()}}> {!initial?.booking&&<Assistant data={data} apply={v=>setData(d=>({...d,...v}))}  />} {fields.map(([k,label])=><label key={k} className="field"><span className="lbl">{label}</span><DictateField multiline rows={3} maxLength={5000} value={data[k]} onChange={text =>setData(d=>({...d,[k]:text}))}/></label>)}{!initial?.booking&&<label className="field"><span className="lbl">{tl('Fecha y hora')}</span><input type="datetime-local" className="input" value={when} onChange={e=>setWhen(e.target.value)}/></label>}<label className="field"><span className="lbl">{tl('Próxima cita')}</span><input type="date" className="input" value={data.followup} onChange={e=>setData(d=>({...d,followup:e.target.value,followupTime:e.target.value?d.followupTime:''}))}/></label>{data.followup&&<label className="field">Hora de la cita (opcional)<input type="time" className="input" value={data.followupTime??''} onChange={e=>setData(d=>({...d,followupTime:e.target.value}))}/></label>}{data.followup&&<ReminderChoice caseId={caseId} phone={data.reminderPhone??''} onChange={reminderPhone=>setData(d=>({...d,reminderPhone}))}/>} {error&&<p role="alert" className="error">{tl('No se pudo guardar.')}</p>}<button className="btn primary" disabled={busy||!when||!data.reason.trim()} onClick={async()=>{setBusy(true);try{await onSave({...data,reminderPhone:data.followup?data.reminderPhone:'',visitAt:initial&&when===toInputDateTime(initial.at)?initial.at:fromInputDateTime(when)})}catch{setError(true);setBusy(false)}}}><Actions.IconCheck/> {tl('Guardar')}</button></Sheet>
}
