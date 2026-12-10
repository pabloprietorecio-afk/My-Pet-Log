import {useEffect,useMemo,useState} from 'react'
import {Link} from 'react-router-dom'
import {repo} from '../../data/instance'
import {professionalCases,importClinicalCase,createProfessionalPatient,appendProfessionalNote,removeProfessionalCase,type ProfessionalCase,type ProfessionalNote} from '../../data/professional'
import {CLINICAL_FORMAT,decryptPortable} from '../../data/encryptedBackup'
import {parseClinicalSnapshot} from '../../domain/clinicalSnapshot'
import {clinicalHistory,type ClinicalEntry} from '../../domain/clinicalHistory'
import {SPECIES_ORDER,speciesLabel} from '../../domain/eventTypes'
import type {Species,Sex} from '../../domain/types'
import {pickTextFile,shareFile,shareText,copyText} from '../../platform/files'
import {safeFileName} from '../../report/export'
import {formatDateTime,toLocalDate} from '../../domain/time'
import {HistoryView} from '../ClinicalTimeline'
import {IconBack,IconPlus,IconShare,IconDoc,IconNext} from '../icons'
import {Avatar,Sheet,confirmDialog} from '../components'
import {tl} from '../../i18n'
export function Professional(){
 const [cases,setCases]=useState<ProfessionalCase[]>([]),[selected,setSelected]=useState(''),[file,setFile]=useState<string|null>(null),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[edit,setEdit]=useState(false),[newPatient,setNewPatient]=useState(false),[note,setNote]=useState<ProfessionalNote|null>(null)
 useEffect(()=>{const refresh=()=>void professionalCases().then(setCases);refresh();return repo.subscribe(refresh)},[])
 const c=cases.find(x=>x.id===selected)
 const now=useMemo(()=>new Date(),[selected,c])
 const entries=useMemo(()=>{
  if(!c)return []
  const rows=clinicalHistory(c.snapshot.pet.id,c.snapshot.types,c.snapshot.events,c.snapshot.treatments,c.snapshot.doseLogs,c.snapshot.healthItems,now)
  const visits:ClinicalEntry[]=c.notes.map(n=>({id:'consult:'+n.id,at:n.at,title:n.reason,detail:[n.author,n.clinic,n.findings,n.assessment,n.plan].filter(Boolean).join(' · '),category:'clinical',icon:'🩺',milestone:true,source:'professional'}))
  return [...rows,...visits].sort((a,b)=>b.at.localeCompare(a.at))
 },[c,now])
 async function pick(){try{const text=await pickTextFile();if(text){setFile(text);setPassword('');setError('')}}catch{setError(tl('El archivo clínico no es válido.'))}}
 async function load(){
  if(!file||busy)return
  setBusy(true);setError('')
  try{const snap=parseClinicalSnapshot(await decryptPortable(file,password,CLINICAL_FORMAT));const id=await importClinicalCase(snap);setSelected(id);setFile(null);setPassword('')}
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
 return <div className="app clinical-app">
 <header className="topbar">{c?<button className="icon-btn" onClick={()=>{setSelected('');setError('')}} aria-label={tl('Volver')}><IconBack/></button>:<Link to="/" className="icon-btn" aria-label={tl('Volver')}><IconBack/></Link>}<h1>{tl('Mimuko Profesional')}</h1></header>
 <main className="screen"><div className="health-scroll">
 <section className="health-card clinical-hero"><h2>{c?c.snapshot.pet.name:tl('Pacientes')}</h2><p className="hint">{tl('Archivo local de copias clínicas autorizadas. Identidad profesional no verificada. No es acceso en directo.')}</p>{c&&<p>{tl('Datos recibidos el {0}',formatDateTime(c.snapshot.exportedAt))}</p>}</section>
 {!c?<>{cases.map(x=><button className="health-card professional-patient" key={x.id} onClick={()=>setSelected(x.id)}><Avatar pet={x.snapshot.pet}/><span><b>{x.snapshot.pet.name}</b><small>{formatDateTime(x.snapshot.exportedAt)}</small></span><IconNext/></button>)}<button className="btn primary block" onClick={()=>setNewPatient(true)}><IconPlus/>{tl('Nuevo paciente')}</button><button className="btn block" onClick={()=>void pick()}>{tl('Importar copia clínica')}</button><Link className="btn block" to="/profesional/directo">{tl('Acceso profesional acreditado')}</Link><p className="hint">{tl('Pide al propietario una copia clínica cifrada desde el modo consulta. Los informes PDF y HTML no requieren instalar Mimuko.')}</p></>:<>
 <section className="health-card"><h2>{tl('Alergias')}</h2><p>{c.snapshot.pet.allergies.join(' · ')||tl('Sin datos')}</p><h2>{tl('Patologías')}</h2><p>{c.snapshot.pet.conditions.join(' · ')||tl('Sin datos')}</p></section>
 <section className="health-card"><h2>{tl('Consultas')}</h2><button className="btn primary block" onClick={()=>setEdit(true)}><IconPlus/>{tl('Nueva consulta')}</button>{c.notes.slice().reverse().map(n=><button className="list-item" key={n.id} onClick={()=>{setNote(n);setError('')}}><IconDoc/><span className="txt"><b>{n.reason||tl('Informe de consulta')}</b><small>{formatDateTime(n.at)} · {n.author}</small></span><IconNext/></button>)}</section>
 <HistoryView entries={entries} now={now}/>
 <button className="btn block" onClick={()=>void pick()}>{tl('Importar copia clínica')}</button>
 <button className="btn danger block" onClick={async()=>{if(await confirmDialog(tl('¿Eliminar este paciente y sus consultas locales?'))){await removeProfessionalCase(c.id);setSelected('')}}}>{tl('Eliminar registro')}</button>
 </>}
 {error&&!file&&!note&&<p role="alert" className="error">{error}</p>}
 </div></main>
 {file&&<Sheet title={tl('Importar copia clínica')} onClose={()=>{if(!busy){setFile(null);setPassword('');setError('')}}}><label className="field"><span className="lbl">{tl('Contraseña')}</span><input className="input" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{error&&<p role="alert" className="error">{error}</p>}<button disabled={busy} className="btn primary block" onClick={()=>void load()}>{tl('Importar')}</button></Sheet>}
 {newPatient&&<NewPatient onClose={()=>setNewPatient(false)} onSave={id=>{setSelected(id);setNewPatient(false)}}/>}
 {edit&&c&&<ConsultEditor caseId={c.id} onClose={()=>setEdit(false)}/>}
 {note&&c&&<Sheet title={tl('Informe de consulta')} onClose={()=>{if(!busy)setNote(null)}}><p className="hint">{formatDateTime(note.at)} · {note.author}</p><p className="health-note">{[note.reason,note.findings,note.assessment,note.plan,note.followup].filter(Boolean).join('\n\n')}</p><button className="btn primary block" disabled={busy} onClick={()=>void exportNote('pdf')}><IconShare/>{tl('Compartir informe en PDF')}</button><button className="btn block" disabled={busy} onClick={()=>void exportNote('html')}>{tl('Compartir archivo HTML')}</button><button className="btn block" disabled={busy} onClick={()=>void exportNote('text')}>{tl('Compartir resumen de texto')}</button><p className="hint">{tl('El destinatario puede abrir el informe sin instalar Mimuko ni crear una cuenta.')}</p>{error&&<p role="alert" className="error">{error}</p>}</Sheet>}
 </div>
}
function ConsultEditor({caseId,onClose}:{caseId:string;onClose:()=>void}){
 const [data,setData]=useState({author:'',clinic:'',reason:'',findings:'',assessment:'',plan:'',followup:''}),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const fields=[['author',tl('Profesional (identidad declarada)')],['clinic',tl('Clínica')],['reason',tl('Motivo de consulta')],['findings',tl('Exploración y hallazgos')],['assessment',tl('Valoración clínica')],['plan',tl('Plan y seguimiento')]] as const
 async function save(){
  if(!data.author.trim()||!data.reason.trim())return
  setBusy(true)
  try{await appendProfessionalNote(caseId,data);onClose()}catch{setError(tl('No se pudo guardar.'));setBusy(false)}
 }
 return <Sheet title={tl('Nueva consulta')} onClose={()=>{if(!busy)onClose()}}><p className="hint">{tl('Identidad del autor no verificada por Mimuko. Documento redactado por su autor, no generado como recomendación médica por la app.')}</p>{fields.map(([key,label])=><label className="field" key={key}><span className="lbl">{label}</span>{['findings','assessment','plan'].includes(key)?<textarea className="input" rows={3} maxLength={5000} value={data[key]} onChange={e=>setData(d=>({...d,[key]:e.target.value}))}/>:<input className="input" maxLength={180} value={data[key]} onChange={e=>setData(d=>({...d,[key]:e.target.value}))}/>}</label>)}<label className="field"><span className="lbl">{tl('Próxima cita')}</span><input type="date" className="input" value={data.followup} onChange={e=>setData(d=>({...d,followup:e.target.value}))}/></label>{error&&<p className="error">{error}</p>}<button className="btn primary block" disabled={busy||!data.author.trim()||!data.reason.trim()} onClick={()=>void save()}>{tl('Guardar')}</button></Sheet>
}

function NewPatient({onClose,onSave}:{onClose:()=>void;onSave:(id:string)=>void}){
 const [name,setName]=useState(''),[species,setSpecies]=useState<Species>('dog'),[sex,setSex]=useState<Sex>('unknown'),[breed,setBreed]=useState(''),[birth,setBirth]=useState(''),[allergies,setAllergies]=useState(''),[conditions,setConditions]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const split=(s:string)=>s.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean)
 async function save(){
  if(!name.trim()||busy)return
  setBusy(true)
  try{onSave(await createProfessionalPatient({name,species,sex,breed:breed.trim()||undefined,birthDate:birth||undefined,allergies:split(allergies),conditions:split(conditions)}))}
  catch{setError(tl('No se pudo guardar.'));setBusy(false)}
 }
 return <Sheet title={tl('Nuevo paciente')} onClose={()=>{if(!busy)onClose()}}>
 <p className="hint">{tl('El propietario no necesita instalar Mimuko para recibir un informe de consulta.')}</p>
 <label className="field"><span className="lbl">{tl('Nombre')}</span><input className="input" value={name} onChange={e=>setName(e.target.value)} maxLength={100}/></label>
 <div className="two"><label className="field"><span className="lbl">{tl('Especie')}</span><select className="input" value={species} onChange={e=>setSpecies(e.target.value as Species)}>{SPECIES_ORDER.map(s=><option key={s} value={s}>{speciesLabel(s)}</option>)}</select></label><label className="field"><span className="lbl">{tl('Sexo')}</span><select className="input" value={sex} onChange={e=>setSex(e.target.value as Sex)}><option value="unknown">{tl('Sin especificar')}</option><option value="male">{tl('Macho')}</option><option value="female">{tl('Hembra')}</option></select></label></div>
 <label className="field"><span className="lbl">{tl('Raza')}</span><input className="input" value={breed} onChange={e=>setBreed(e.target.value)}/></label>
 <label className="field"><span className="lbl">{tl('Nacimiento')}</span><input type="date" max={toLocalDate(new Date())} className="input" value={birth} onChange={e=>setBirth(e.target.value)}/></label>
 <label className="field"><span className="lbl">{tl('Alergias')}</span><textarea rows={2} className="input" value={allergies} onChange={e=>setAllergies(e.target.value)}/></label>
 <label className="field"><span className="lbl">{tl('Patologías')}</span><textarea rows={2} className="input" value={conditions} onChange={e=>setConditions(e.target.value)}/></label>
 {error&&<p role="alert" className="error">{error}</p>}
 <button className="btn primary block" disabled={!name.trim()||busy} onClick={()=>void save()}>{tl('Guardar')}</button>
 </Sheet>
}
