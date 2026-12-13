import {useEffect,useState} from 'react'
import {whatsapp,type ReminderStatus} from '../clinic/whatsapp'

const labels:Record<string,string>={pending:'Programado',sent:'Enviado a Meta',paused:'Pausado. Revisa la conexión y la plantilla.',failed:'Fallido',claimed:'Envío sin confirmar',unknown:'Resultado desconocido. Comprueba WhatsApp antes de repetir.'}
export function ReminderHistory(){
 const [rows,setRows]=useState<ReminderStatus[]>([]),[error,setError]=useState(false)
 useEffect(()=>{
  let active=true
  async function load(){
   if(document.hidden)return
   try{
    const result=await whatsapp('history')
    if(active){setRows(result.items??[]);setError(false)}
   }catch{if(active)setError(true)}
  }
  void load()
  const timer=setInterval(load,60000)
  document.addEventListener('visibilitychange',load)
  return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',load)}
 },[])
 if(error)return <p role="alert">No se pudo consultar el estado de los avisos de WhatsApp.</p>
 if(!rows.length)return null
 const attention=rows.filter(r=>!['pending','sent'].includes(r.state)).length
 return <section>
  {!!attention&&<p role="alert">Revisa {attention} avisos de WhatsApp sin confirmar.</p>}
  <details><summary>Recordatorios de WhatsApp ({rows.length})</summary>
   {rows.map((r,i)=><p key={i}>{r.date} {r.time} · {r.days} días antes · {labels[r.state]??r.state}</p>)}
  </details>
 </section>
}
