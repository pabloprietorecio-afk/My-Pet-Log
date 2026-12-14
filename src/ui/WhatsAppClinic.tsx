import {ReminderHistory} from './ReminderHistory'
import {useEffect,useState} from 'react'
import {whatsapp,retryReminders} from '../clinic/whatsapp'
import {CLINIC_ENABLED} from '../clinic/access'
import {repo} from '../data/instance'
import {openExternal} from '../platform/files'
import {IconChat,IconClose,IconRefresh} from './icons'

export function WhatsAppClinic(){
 const [number,setNumber]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[configured,setConfigured]=useState(true)
 async function update(){
  try{const state=await whatsapp('status');setNumber(state.number??'');setConfigured(state.configured!==false);setMessage(state.configured===false&&!state.number?'Los recordatorios automáticos por WhatsApp están pendientes de configuración.':!state.number||state.template==='APPROVED'?'':state.template==='REJECTED'?'Meta ha rechazado la plantilla. Revísala en WhatsApp Manager.':'Plantilla de recordatorio pendiente de aprobación en Meta.')
   await retryReminders()
  }catch{setMessage('No se pudo conectar con el servicio de recordatorios.')}
 }
 useEffect(()=>{void update();const refresh=()=>{if(!document.hidden)void update()}
 document.addEventListener('visibilitychange',refresh);window.addEventListener('online',refresh)
 return ()=>{document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh)}},[])
 async function change(){
  setBusy(true)
  try{if(number){await whatsapp('disconnect');await update()}
   else{const {url}=await whatsapp('connect');if(!url||!await openExternal(url))throw Error()}
  }catch{setMessage('No se pudo completar la conexión con WhatsApp Business.')}
  finally{setBusy(false)}
 }
 return <section className="health-card"><h2>WhatsApp de la clínica</h2>{number&&<p>{number}</p>}
 <button className="btn" disabled={busy||(!number&&!configured)} onClick={()=>void change()}>{number?<IconClose/>:<IconChat/>}{number?'Desconectar número':configured?'Conectar WhatsApp Business':'WhatsApp automático pendiente'}</button>
 <button className="btn" onClick={()=>void update()}><IconRefresh/> Actualizar estado</button>{message&&<p role="status">{message}</p>}<ReminderHistory key={number}/></section>
}
export function ReminderChoice({caseId,phone,onChange}:{caseId:string;phone:string;onChange:(phone:string)=>void}){
 const [recipient,setRecipient]=useState(''),[sender,setSender]=useState('')
 useEffect(()=>{let active=true
 if(CLINIC_ENABLED)void Promise.all([repo.db.professionalCases.get(caseId),whatsapp('status')]).then(([c,s])=>{
  if(active){setRecipient(c?.snapshot.pet.ownerPhone||c?.contact?.phone||'');setSender(s.template==='APPROVED'?s.number??'':'')}
 }).catch(()=>{})
 return ()=>{active=false}
 },[caseId])
 if(!sender&&!phone)return null
 return <label className="health-check"><input type="checkbox" checked={!!phone} disabled={!phone&&(!recipient||!sender)} onChange={e=>onChange(e.target.checked?recipient:'')}/>
 <span>{recipient||phone?'Solicitar avisos por WhatsApp al '+(phone||recipient)+' cinco días antes y el día anterior. El dueño debe autorizar este número en los permisos de la app.':'Añade el teléfono del dueño para activar los avisos.'}</span></label>
}
