import { AccountDeletionLink } from '../AccountDeletion'
import {getApp} from 'firebase/app'
import {getFunctions,httpsCallable} from 'firebase/functions'
import * as Actions from '../icons'
import {invitationLink, invitationText} from '../../clinic/invite'
import {useEffect,useState} from 'react'
import {Link,Navigate,useParams} from 'react-router-dom'
import {usePet} from '../../data/hooks'
import {formatDateTime} from '../../domain/time'
import {CLINIC_ENABLED,ownerAccess,grantCode,type VetIdentity,type OwnerGrant,type ClinicalConsultation} from '../../clinic/access'
import {createGrant,refreshGrant,revokeGrant,savedGrants,syncClinicalGrants} from '../../clinic/grants'
import {shareFile,shareText,copyText,openExternal,whatsappUrl} from '../../platform/files'
import {notePdf,noteText,noteHtml} from '../../report/clinicalNote'
import {safeFileName} from '../../report/export'
import {confirmDialog,Sheet} from '../components'
import {IconBack,IconShare} from '../icons'
import {tl} from '../../i18n'
type Session={uid:string;email:string}

type ServerGrant=Awaited<ReturnType<ReturnType<typeof ownerAccess>['listOwnerGrants']>>[number]
export function ClinicOwner(){
 const {petId}=useParams(),pet=usePet(petId)
 const [session,setSession]=useState<Session|null>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[reader,setReader]=useState(''),[days,setDays]=useState(30),[docs,setDocs]=useState(false),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[rows,setRows]=useState<ServerGrant[]>([]),[local,setLocal]=useState<OwnerGrant[]>([]),[code,setCode]=useState(''),[notes,setNotes]=useState<ClinicalConsultation[]|null>(null)
 const [recover,setRecover]=useState(false)
 const [matches,setMatches]=useState<VetIdentity[]|null>(null)
 const [recipient,setRecipient]=useState<VetIdentity|null>(null)
 async function refresh(uid:string){
  const access=ownerAccess()
  const [server,stored]=await Promise.all([access.listOwnerGrants(),savedGrants(uid)])
  setRows(server);setLocal(stored)
 }
 useEffect(()=>{
  if(!CLINIC_ENABLED)return
  let alive=true
  void ownerAccess().ownerSession().then(async s=>{if(alive&&s){setSession(s);await refresh(s.uid)}}).catch(()=>{if(alive)setError(tl('Acceso clínico no disponible o revocado.'))})
  return ()=>{alive=false}
 },[])
 async function run(work:()=>Promise<void>){
  if(busy)return
  setBusy(true);setError('');setMessage('')
  try{await work()}catch{setError(tl('Acceso clínico no disponible o revocado.'))}finally{setBusy(false)}
 }
 if(pet===undefined)return null
 if(!pet)return <Navigate to="/" replace/>
 const subject=pet
 async function create(){
  if(!session||!consent||!recipient)return
  await run(async()=>{try{setCode(await createGrant(subject.id,recipient.uid,docs,days,recipient.alias));setMatches(null);setRecipient(null);setReader('');setConsent(false)}finally{await refresh(session.uid)}})
 }
 async function exportNote(n:ClinicalConsultation,format:'pdf'|'html'|'text'){
  await run(async()=>{
   const p={id:n.id,at:n.at,author:n.name,clinic:n.clinic,reason:n.reason,findings:n.findings,assessment:n.assessment,plan:n.plan,followup:n.followup}
   const identity={uid:n.author}
   if(format==='text')await shareText(tl('Informe de consulta'),noteText(subject.name,p,identity))
   else await shareFile(format==='pdf'?notePdf(subject.name,p,identity):noteHtml(subject.name,p,identity),'Mimuko-'+safeFileName(subject.name)+'-consulta.'+format,tl('Informe de consulta'))
  })
 }
 return <div className="app clinical-app"><header className="topbar"><Link to={`/consulta/${subject.id}`} className="icon-btn" aria-label={tl('Volver')}><IconBack/></Link><h1>{tl('Dar Acceso a Veterinario')}</h1></header><main className="screen"><div className="health-scroll">
 <section className="health-card clinical-hero"><h2>{subject.name}</h2><p>{tl('Acceso temporal a la historia clínica, sin compartir gastos ni seguros.')}</p></section>
 {!CLINIC_ENABLED?<section className="health-card"><p>{tl('El acceso en directo aún no está habilitado. Puedes compartir el PDF o una copia clínica cifrada.')}</p></section>:!session?<section className="health-card"><h2>Dar acceso a mi veterinario</h2><button className="btn primary block" disabled={busy} onClick={()=>void run(async()=>{const s=await ownerAccess().deviceOwner();setSession(s);await refresh(s.uid)})}><Actions.IconDevice/> Continuar con este móvil</button><p className="hint">Este móvil recordará tus permisos. Puedes añadir un correo de recuperación después.</p><details><summary>Ya tengo una cuenta de propietario</summary><label className="field"><span className="lbl">{tl('Correo')}</span><input type="email" autoComplete="email" className="input" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span className="lbl">{tl('Contraseña')}</span><input type="password" autoComplete="current-password" className="input" value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <button className="btn primary" disabled={busy||!email.trim()||!password} onClick={()=>void run(async()=>{const s=await ownerAccess().ownerLogin(email,password);setSession(s);setPassword('');await refresh(s.uid);void syncClinicalGrants()})}><Actions.IconLink/> {tl('Iniciar sesión')}</button>
 <p className="hint">Para crear una cuenta, usa una contraseña de al menos 8 caracteres.</p>
 <button className="btn" disabled={busy||!email.trim()||password.length<8} onClick={()=>void run(async()=>{await ownerAccess().registerOwner(email,password);setPassword('');setMessage(tl('Confirma tu correo y después inicia sesión.'))})}><Actions.IconPlus/> {tl('Crear cuenta')}</button>
 <button className="btn" disabled={busy||!email.trim()} onClick={()=>void run(async()=>{await ownerAccess().resetPassword(email);setMessage(tl('Consulta tu correo para recuperar la contraseña.'))})}><Actions.IconMail/> {tl('Recuperar contraseña')}</button></details></section>:<>
 <section className="health-card"><small>{session.email||'Permisos guardados en este móvil'}</small>
 {!session.email&&<><button className="btn" onClick={()=>setRecover(!recover)}><Actions.IconMail/> Añadir recuperación por correo</button>
 {recover&&<><label>Correo de recuperación<input className="input" type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <label>Contraseña de recuperación (mínimo 8 caracteres)<input className="input" type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <button className="btn" disabled={busy||!email.trim()||password.length<8} onClick={()=>void run(async()=>{await ownerAccess().linkOwnerRecovery(email,password);setRecover(false);setPassword('');setSession(null);setMessage('Verifica el correo y entra con tu cuenta para recuperar tus permisos.')})}><Actions.IconMail/> Vincular correo</button></>}</>}
 {session.email&&<button className="btn" disabled={busy} onClick={()=>void run(async()=>{await ownerAccess().logout();setSession(null);setRows([]);setLocal([]);setNotes(null);setCode('');setConsent(false)})}><Actions.IconClose/> {tl('Cerrar sesión')}</button>}</section>
 <section className="health-card"><h2>{tl('Autorizar veterinario')}</h2><label className="field"><span className="lbl">Nombre, clínica o alias</span><input className="input" autoComplete="off" disabled={busy} maxLength={128} value={reader} onChange={e=>{setReader(e.target.value);setMatches(null);setRecipient(null);setConsent(false)}}/></label><button className="btn" disabled={busy||!reader.trim()} onClick={()=>void run(async()=>{setConsent(false);setRecipient(null);setMatches(null);setMatches(await ownerAccess().findProfessionals(reader))})}><Actions.IconSearch/> Buscar profesional</button>
 {matches&&<fieldset><legend>Selecciona un profesional</legend>
 {matches.length===0&&<p role="status">No se encontraron profesionales. Prueba con el comienzo del nombre, la clínica o el alias.</p>}
 {matches.map(v=><label key={v.uid} className="health-check"><input type="radio" name="profesional" checked={recipient?.uid===v.uid} onChange={()=>{setRecipient(v);setConsent(false)}}/><span><b>{v.name}</b> · {v.clinic} · @{v.alias}</span></label>)}
 </fieldset>}
 <p className="hint">Confirma el alias con tu clínica y envíale el código de acceso por el canal habitual.</p><label className="field"><span className="lbl">{tl('Duración del acceso')}</span><select className="input" value={days} onChange={e=>{setDays(Number(e.target.value));setConsent(false)}}>{[7,30,90].map(n=><option key={n} value={n}>{tl('{0} días',n)}</option>)}</select></label>
 <label className="health-check"><input type="checkbox" checked={docs} onChange={e=>{setDocs(e.target.checked);setConsent(false)}}/>{tl('Incluir fotos y documentos originales')}</label>
 <p className="hint">{'Se compartirán el nombre y el teléfono del dueño si figuran en la ficha. El profesional conservará en su dispositivo una copia del historial y las consultas. Al revocar el permiso se interrumpen el acceso en directo y las actualizaciones. La copia ya recibida permanece en su archivo.'}</p>
 <label className="health-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{tl('Autorizo expresamente este acceso')}</label><button className="btn primary" disabled={busy||!recipient||!consent} onClick={()=>void create()}><Actions.IconCheck/> {tl('Conceder acceso')}</button></section>
 <section className="health-card"><h2>{tl('Permisos de la cuenta')}</h2><button className="btn" disabled={busy} onClick={()=>void run(()=>refresh(session.uid))}><Actions.IconRefresh/> {tl('Actualizar')}</button>{rows.filter(r=>!local.some(g=>g.id===r.id&&g.petId!==subject.id)).map(r=>{
  const g=local.find(g=>g.id===r.id),active=r.active&&r.expiresAt.toMillis()>Date.now()
  const profile=r.professional,alias=r.alias||profile?.alias
  const name=profile?.name.trim()||(alias?'@'+alias:tl('Veterinario sin nombre disponible'))
  const details=[g&&subject.name,profile?.clinic,profile&&alias&&'@'+alias].filter(Boolean).join(' · ')
  return <article className="clinical-line" key={r.id}>
  <b>{active?tl('Compartido con {0}',name):tl('Compartido anteriormente con {0}',name)}</b>
  {details&&<small>{details}</small>}
  <small>{active?tl('Caduca el {0}',formatDateTime(r.expiresAt.toDate().toISOString())):tl('Acceso finalizado')}</small>{!g&&<p className="hint">{tl('Permiso recuperado de la cuenta; no se dispone de su clave en este dispositivo.')}</p>}
  {g&&active&&<div className="two"><button className="btn" disabled={busy||!r.version} onClick={()=>setCode(grantCode(g))}><Actions.IconShare/> {tl('Invitar')}</button><button className="btn" disabled={busy} onClick={()=>void run(async()=>{await refreshGrant(g);await refresh(session.uid)})}><Actions.IconRefresh/> {tl('Actualizar')}</button></div>}
  {g&&<button className="btn block" disabled={busy} onClick={()=>void run(async()=>setNotes(await ownerAccess().consultations(g)))}><Actions.IconDoc/> {tl('Consultas')}</button>}
  {active&&<OwnerReminders key={r.id} grant={r.id}/>}
  {active&&<button className="btn danger block" disabled={busy} onClick={async()=>{if(await confirmDialog(tl('¿Revocar el acceso de {0}? Dejará de recibir actualizaciones y conservará la copia que ya haya recibido.',name), {confirmLabel: tl('Revocar acceso')}))await run(async()=>{await revokeGrant(r.id);await refresh(session.uid)})}}><Actions.IconClose/> {tl('Revocar acceso')}</button>}</article>
 })}</section></>}
 {CLINIC_ENABLED&&<p className="hint"><AccountDeletionLink /></p>}
 {error&&<p role="alert" className="error">{error}</p>}{message&&<p role="status">{message}</p>}
 </div></main>
 {code&&<Sheet title={tl('Invitar')} onClose={()=>setCode('')}><p className="hint">{tl('Envía este código al profesional que has autorizado. Necesitará iniciar sesión con su propia cuenta.')}</p><input className="input" aria-label="Enlace de invitación" readOnly value={invitationLink(code)}/><button className="btn primary block" onClick={()=>void run(async()=>{const text=invitationText(subject.name,code);if(!await openExternal(whatsappUrl(text)))await shareText(tl('Invitación de Mimuko'),text)})}><Actions.IconChat/> Enviar por WhatsApp</button><button className="btn primary block" onClick={()=>void shareText(tl('Invitación de Mimuko'),invitationText(subject.name,code))}><IconShare/>{tl('Compartir')}</button><button className="btn" onClick={()=>void copyText(invitationText(subject.name,code))}><Actions.IconCopy/> {tl('Copiar texto')}</button></Sheet>}
 {notes&&<Sheet title={tl('Consultas')} onClose={()=>setNotes(null)}>{notes.length===0&&<p>{tl('Sin datos')}</p>}{notes.map(n=><section className="health-card" key={n.id}><b>{n.name} · {n.clinic}</b><small>{formatDateTime(n.at)}</small><p className="health-note">{[n.reason,n.findings,n.assessment,n.plan,n.followup].filter(Boolean).join('\n\n')}</p><button className="btn" disabled={busy} onClick={()=>void exportNote(n,'pdf')}><Actions.IconShare/> {tl('Compartir informe en PDF')}</button><button className="btn" disabled={busy} onClick={()=>void exportNote(n,'html')}><Actions.IconShare/> {tl('Compartir archivo HTML')}</button><button className="btn" disabled={busy} onClick={()=>void exportNote(n,'text')}><Actions.IconShare/> {tl('Compartir resumen de texto')}</button></section>)}</Sheet>}
 </div>
}

function OwnerReminders({grant}:{grant:string}){
 const [phone,setPhone]=useState(''),[status,setStatus]=useState(''),[saving,setSaving]=useState(false)
 async function save(active?:boolean){
  setSaving(true)
  try{
   const call=httpsCallable<Record<string,unknown>,{authorized:boolean;suffix:string}>(getFunctions(getApp('mimuko-clinic-owner'),'europe-west1'),'clinicWhatsApp')
   const {data}=await call({action:'ownerConsent',grant,...(active===undefined?{}:{active,phone})})
   setStatus(data.authorized?'Autorizado para el número terminado en '+data.suffix+'.':'Sin autorización para enviar avisos.')
   setPhone('')
  }catch{setStatus('No se pudo confirmar el permiso. Revisa la conexión y el número con prefijo internacional.')}
  finally{setSaving(false)}
 }
 return <details onToggle={e=>{if(e.currentTarget.open&&!saving)void save()}}>
  <summary>Recordatorios por WhatsApp</summary>
  <p>Autorizo a este profesional a enviarme por WhatsApp (Meta) recordatorios de citas cinco días antes y el día anterior. Este permiso solo vale para esta ficha. Si cambio o retiro el número, la clínica tendrá que reprogramar los avisos pendientes.</p>
  <label>Mi teléfono con prefijo internacional<input className="input" type="tel" value={phone} disabled={saving} maxLength={24} onChange={e=>setPhone(e.target.value)}/></label>
  <button className="btn" disabled={saving||!phone.trim()} onClick={()=>void save(true)}>Autorizar este número</button>
  <button className="btn" disabled={saving} onClick={()=>void save(false)}>Retirar autorización de WhatsApp</button>
  <p role="status">{status}</p>
 </details>
}
