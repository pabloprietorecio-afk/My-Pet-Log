import {useEffect,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {listenShareIn,setIncomingInvoice} from '../platform/shareIn'
import {fileToAttachment} from '../platform/invoice'
import {professionalCases} from '../data/professional'
import {repo} from '../data/instance'
import {readReport,type Incoming} from '../report/readReport'
import {importReport} from '../data/importReport'
import {Sheet,useToast} from './components'

type Destination={id:string;name:string;professional:boolean}
export function ShareIn(){
 const nav=useNavigate(),toast=useToast()
 const [file,setFile]=useState<File|null>(null),[destinations,setDestinations]=useState<Destination[]>([])
 const [selected,setSelected]=useState(''),[incoming,setIncoming]=useState<Incoming|null>(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>listenShareIn(setFile,msg=>toast.show(msg??'No se pudo leer el archivo compartido.')),[toast])
 useEffect(()=>{
   let active=true
   setSelected('');setIncoming(null);setError('');setDestinations([])
   if(!file)return
   setBusy(true)
   Promise.all([repo.listPets(),professionalCases()]).then(async([pets,cases])=>{
     const options=[...pets.map(p=>({id:p.id,name:p.name,professional:false})),...cases.map(c=>({id:c.id,name:c.snapshot.pet.name,professional:true}))]
     if(!active)return
     setDestinations(options)
     if(options.length===1)setSelected('0')
     if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
       const {PDFDocument}=await import('pdf-lib')
       const doc=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false})
       if(doc.getKeywords()?.startsWith('MIMUKO_REPORT_V1:')){
         const result=await readReport(file)
         if(active)setIncoming(result)
       }
     }
   }).catch(()=>{/* Otros documentos se clasifican manualmente. */}).finally(()=>{if(active)setBusy(false)})
   return ()=>{active=false}
 },[file])
 if(!file)return null
 const target=selected===''?undefined:destinations[Number(selected)]
 async function act(action:()=>Promise<void>){
   setBusy(true);setError('')
   try{await action()}catch(e){setError(e instanceof Error?e.message:'No se pudo guardar el archivo.')}finally{setBusy(false)}
 }
 return <Sheet title={incoming?'Importar informe':'Archivo recibido'} onClose={()=>{if(!busy)setFile(null)}}>
 <p>{file.name}</p>{incoming?.report.patient&&<p>Mascota del informe: <b>{incoming.report.patient}</b></p>}
 <label className="field">Ficha de destino<select className="input" value={selected} onChange={e=>setSelected(e.target.value)}>
 <option value="">Selecciona la ficha</option>{destinations.map((d,i)=><option key={i} value={i}>{d.name} · {d.professional?'Paciente profesional':'Mi mascota'}</option>)}</select></label>
 {!busy&&!destinations.length&&<p>Crea primero la ficha de la mascota o del paciente para importar el archivo.</p>}
 {incoming?<><p>{incoming.report.notes.length} registros en el informe</p>
 <button className="btn primary block" disabled={!target||busy} onClick={()=>void act(async()=>{
   if(!target)return
   const added=await importReport(incoming,target.id,target.professional)
   setFile(null);toast.show(added?'Informe importado.':'El informe ya estaba importado.')
 })}>Confirmar importación</button></>:<>
 <button className="btn primary block" disabled={busy||!target} onClick={()=>void act(async()=>setIncoming(await readReport(file)))}>Importar como informe clínico</button></>}
 {(file.type.startsWith('image/')||file.type==='application/pdf'||/\.pdf$/i.test(file.name))&&
 <button className="btn block" disabled={busy||!target||target.professional} onClick={()=>void act(async()=>{
   if(!target)return
   setIncomingInvoice(await fileToAttachment(file));setFile(null)
   nav('/pet/'+target.id+'/gastos?factura='+Date.now())
 })}>Registrar como gasto</button>}
 {error&&<p role="alert">{error}</p>}</Sheet>
}
