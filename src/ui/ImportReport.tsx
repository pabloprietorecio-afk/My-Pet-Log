import * as Actions from './icons'
import {useState} from 'react'
import {Sheet} from './components'
import {readReport,fromText,type Incoming} from '../report/readReport'
import {importReport} from '../data/importReport'

export function ImportReport({target,name,professional=false}:{target:string;name:string;professional?:boolean}){
 const [encrypted,setEncrypted]=useState<File|null>(null),[password,setPassword]=useState('')
 const [open,setOpen]=useState(false),[incoming,setIncoming]=useState<Incoming|null>(null)
 const [text,setText]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 async function run(work:()=>Promise<void>){
   setBusy(true);setMessage('')
   try{await work()}catch(e){setMessage(e instanceof Error?e.message:'No se pudo importar el informe.')}finally{setBusy(false)}
 }
 return <><button className="btn block" onClick={()=>{setIncoming(null);setText('');setMessage('');setEncrypted(null);setPassword('');setOpen(true)}}><Actions.IconDownload/> Importar informe</button>
 {open&&<Sheet title="Importar informe" onClose={()=>{if(!busy)setOpen(false)}}>
 {!incoming?<><label className="field">Seleccionar archivo<input type="file" disabled={busy} accept=".pdf,.html,.htm,.txt,.csv,.json" onChange={e=>{
   const file=e.target.files?.[0];e.target.value=''
   setEncrypted(null);setPassword('')
   if(file&&/\.json$/i.test(file.name)){setEncrypted(file);return}
   if(file)void run(async()=>setIncoming(await readReport(file)))
 }}/></label>{encrypted&&<><label>Contraseña de la copia<input className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="btn" disabled={busy||!password} onClick={()=>void run(async()=>{setIncoming(await readReport(encrypted,password));setPassword('');setEncrypted(null)})}><Actions.IconDownload/> Abrir copia clínica</button></>}<label className="field">O pegar el informe<textarea className="input" value={text} onChange={e=>setText(e.target.value)}/></label>
 <button className="btn" disabled={busy||!text.trim()} onClick={()=>void run(async()=>setIncoming(await fromText(text,'Informe recibido')))}><Actions.IconEye/> Revisar texto</button></>:<>
 <p>Guardar en la ficha de <b>{name}</b></p>{incoming.report.patient&&<p>Mascota del informe: {incoming.report.patient}</p>}
 <div style={{maxHeight:'35vh',overflow:'auto'}}>{incoming.report.notes.map((n,i)=><details key={i}><summary>{n.reason}</summary><p style={{whiteSpace:'pre-wrap'}}>{[n.at,n.author,n.clinic,n.findings,n.assessment,n.plan,n.followup].filter(Boolean).join('\n')}</p></details>)}</div>
 <button className="btn primary block" disabled={busy} onClick={()=>void run(async()=>{
   const added=await importReport(incoming,target,professional);setIncoming(null);setText('')
   setMessage(added?'Registros importados: '+added:'Este informe ya estaba importado.')
 })}><Actions.IconCheck/> Confirmar importación</button></>}
 {message&&<p role="status">{message}</p>}</Sheet>}</>
}
