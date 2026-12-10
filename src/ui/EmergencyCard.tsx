import {useState} from 'react'
import {useTreatments,useDoseLogs,useNow} from '../data/hooks'
import {doseText,isTreatmentActive,recordedDose,scheduleText} from '../domain/schedule'
import {formatDateTime} from '../domain/time'
import type {Pet} from '../domain/types'
import {Sheet} from './components'
import {shareText,openExternal} from '../platform/files'
import {tl} from '../i18n'
export function EmergencyCard({pet,onClose}:{pet:Pet;onClose:()=>void}){
 const now=useNow(),treatments=useTreatments(pet.id),logs=useDoseLogs(pet.id),[error,setError]=useState(false)
 const active=(treatments??[]).filter(t=>isTreatmentActive(t,now))
 const latest=(logs??[]).filter(l=>l.status==='given'&&l.at<=now.toISOString()).sort((a,b)=>b.at.localeCompare(a.at))[0]
 const last=latest?recordedDose(latest,(treatments??[]).find(t=>t.id===latest.treatmentId)):undefined
 const rows=[{label:tl('Mascota'),value:pet.name},{label:tl('Alergias'),value:pet.allergies.join(', ')||tl('Sin datos registrados')},{label:tl('Patologías'),value:pet.conditions.join(', ')||tl('Sin datos registrados')},{label:tl('Veterinario habitual'),value:[pet.vet.name,pet.vet.clinic,pet.vet.phone].filter(Boolean).join(' · ')||tl('Sin datos registrados')},{label:tl('Tratamientos en curso'),value:active.map(t=>t.name+' · '+doseText(t)+' · '+scheduleText(t)).join('\n')||tl('Sin datos registrados')},{label:tl('Última administración registrada'),value:last&&latest?[last.name,last.dose,formatDateTime(latest.at)].join(' · '):tl('Sin datos registrados')}]
 const title=tl('Ficha de urgencias')
 const warning=tl('Datos aportados por el propietario; confirma su vigencia con el veterinario. En una urgencia, contacta con un servicio veterinario. Esta ficha no indica qué medicación administrar.')
 const phone=pet.vet.phone?.replace(/[^+\d]/g,'')
 return <Sheet title={title} onClose={onClose}><p className="hint">{warning}</p>{rows.map(r=><section className="health-card" key={r.label}><h3>{r.label}</h3><p className="health-note">{r.value}</p></section>)}{phone&&/^\+?\d{3,15}$/.test(phone)&&<button className="btn primary block" onClick={()=>void openExternal('tel:'+phone).then(ok=>setError(!ok))}>{tl('Llamar al veterinario')}</button>}<button className="btn block" disabled={!logs||!treatments} onClick={()=>void shareText(title,[title,...rows.map(r=>r.label+': '+r.value),warning].join('\n\n')).catch(()=>setError(true))}>{tl('Compartir')}</button>{error&&<p role="alert" className="error">{tl('No se pudo completar: {0}',tl('error desconocido'))}</p>}</Sheet>
}
