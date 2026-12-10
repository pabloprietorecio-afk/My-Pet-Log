import {useState} from 'react'
import {repo} from '../data/instance'
import {clinicalSnapshot} from '../domain/clinicalSnapshot'
import {CLINICAL_FORMAT,encryptPortable} from '../data/encryptedBackup'
import {safeFileName} from '../report/export'
import {shareFile} from '../platform/files'
import type {Pet} from '../domain/types'
import {Sheet} from './components'
import {tl} from '../i18n'
export function ClinicalExport({pet,onClose}:{pet:Pet;onClose:()=>void}){
 const [password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[documents,setDocuments]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function send(){
  if(password.length<12||password!==repeat){setError(tl('Las contraseñas deben coincidir y tener al menos 12 caracteres.'));return}
  setBusy(true);setError('')
  try{
   const snap=clinicalSnapshot(await repo.exportAll(),pet.id,documents)
   const text=await encryptPortable(JSON.stringify(snap),password,CLINICAL_FORMAT)
   const result=await shareFile(new Blob([text],{type:'application/json'}),'Mimuko-'+(safeFileName(pet.name)||'pet')+'-clinica.json',tl('Copia clínica cifrada'))
   if(result!=='cancelled'){setPassword('');setRepeat('');onClose()}
  }catch(e){setError(e instanceof Error?e.message:tl('No se pudo guardar.'))}
  finally{setBusy(false)}
 }
 return <Sheet title={tl('Copia clínica cifrada')} onClose={()=>{if(!busy)onClose()}}>
 <p>{tl('Exporta una copia del historial de esta mascota, sin gastos ni seguros. El destinatario podrá importarla en Mimuko Profesional.')}</p>
 <p className="hint">{tl('Una copia ya enviada no se puede revocar. Comparte la contraseña por otro canal. Para quien no tenga Mimuko, utiliza el PDF.')}</p>
 <label className="health-check"><input type="checkbox" checked={documents} onChange={e=>setDocuments(e.target.checked)}/>{tl('Incluir fotos y documentos originales')}</label>
 <label className="field"><span className="lbl">{tl('Contraseña')}</span><input type="password" autoComplete="new-password" className="input" value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <label className="field"><span className="lbl">{tl('Repetir contraseña')}</span><input type="password" autoComplete="new-password" className="input" value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
 {error&&<p role="alert" className="error">{error}</p>}
 <button className="btn primary block" disabled={busy} onClick={()=>void send()}>{tl('Compartir')}</button>
 </Sheet>
}
