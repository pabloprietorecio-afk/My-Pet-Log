import {useEffect,useState} from 'react'
import {repo} from '../data/instance'
import {DictateField} from './DictateField'
import {IconCheck} from './icons'
import {liveQuery} from 'dexie'
import type {ProfessionalCase} from '../data/professional'

export function OwnerContact({caseId}:{caseId:string}){
 const [record,setRecord]=useState<ProfessionalCase>()
 useEffect(()=>{
  setRecord(undefined)
  const sub=liveQuery(()=>repo.db.professionalCases.get(caseId)).subscribe(setRecord)
  return ()=>sub.unsubscribe()
 },[caseId])
 if(!record||record.id!==caseId)return null
 return <ContactFields key={caseId} record={record}/>
}
function ContactFields({record}:{record:ProfessionalCase}){
 const pet=record.snapshot.pet
 const [name,setName]=useState(record.contact?.name??''),[phone,setPhone]=useState(record.contact?.phone??''),[message,setMessage]=useState('')
 async function save(){
  try{
   await repo.db.transaction('rw',repo.db.professionalCases,async()=>{
    const row=await repo.db.professionalCases.get(record.id)
    if(!row||row.deletedAt)throw Error()
    await repo.db.professionalCases.update(row.id,{contact:{name:row.snapshot.pet.ownerName?'':name.trim(),phone:row.snapshot.pet.ownerPhone?'':phone.trim()},updatedAt:new Date().toISOString()})
   })
   repo.touch();setMessage('Contacto guardado en la ficha profesional.')
  }catch{setMessage('No se pudo guardar el contacto.')}
 }
 return <section className="health-card"><h2>Contacto del dueño</h2>
 <label className="field"><span className="lbl">Nombre del dueño</span>{pet.ownerName?<b>{pet.ownerName}</b>:<DictateField value={name} onChange={setName} maxLength={120}/>}</label>
 <label className="field"><span className="lbl">Teléfono del dueño</span>{pet.ownerPhone?<b>{pet.ownerPhone}</b>:<DictateField inputMode="tel" value={phone} onChange={setPhone} maxLength={32}/>}</label>
 {(!pet.ownerName||!pet.ownerPhone)&&<button className="btn" onClick={()=>void save()}><IconCheck/> Guardar contacto</button>}
 {message&&<p role="status">{message}</p>}</section>
}
