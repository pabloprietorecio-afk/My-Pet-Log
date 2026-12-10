import {readExpensesCsv} from './expenseImport'
import {decodeReport,entry,type PortableReport} from './portable'
import {fileToAttachment,recognizeText} from '../platform/invoice'
import type {Attachment} from '../domain/types'

export type Incoming={report:PortableReport;original?:Attachment}
export async function fromText(text:string,filename:string):Promise<Incoming>{
  const marker=text.match(/(?:^|\n)(MIMUKO_REPORT_V1:[A-Za-z0-9+/=]+)\s*$/)?.[1]
  if(marker){const report=decodeReport(marker);if(report)return {report}}
  const body=text.trim()
  if(!body)throw Error('El informe está vacío.')
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))
  const id=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
  return {report:{version:1,patient:'',notes:[entry(id,new Date().toISOString(),filename,body)]}}
}
export async function readReport(file:File,password?:string):Promise<Incoming>{
  if(file.type.startsWith('image/')){
    const original=await fileToAttachment(file)
    const result=await fromText(await recognizeText(original)||file.name,file.name)
    result.report.notes[0].id=(await fromText(original.data,file.name)).report.notes[0].id
    return {...result,original}
  }
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
    const {PDFDocument}=await import('pdf-lib')
    const doc=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false})
    const report=decodeReport(doc.getKeywords()??'')
    if(report)return {report}
    const original=await fileToAttachment(file)
    const result=await fromText(await recognizeText(original)||file.name,file.name)
    result.report.notes[0].id=(await fromText(original.data,file.name)).report.notes[0].id
    return {...result,original}
  }
  let text=await file.text()
  if(/\.json$/i.test(file.name)){
    const {decryptPortable,CLINICAL_FORMAT}=await import('../data/encryptedBackup')
    const {parseClinicalSnapshot}=await import('../domain/clinicalSnapshot')
    const snapshot=parseClinicalSnapshot(await decryptPortable(text,password??'',CLINICAL_FORMAT))
    return {report:{version:1,patient:snapshot.pet.name,snapshot,notes:[entry(snapshot.pet.id,snapshot.exportedAt,'Copia clínica',snapshot.pet.name)]}}
  }
  if(/\.csv$/i.test(file.name))return {report:readExpensesCsv(text)}
  if(/\.html?$/i.test(file.name)){
    const doc=new DOMParser().parseFromString(text,'text/html')
    const report=decodeReport(doc.querySelector('meta[name="mimuko-report"]')?.getAttribute('content')??'')
    if(report)return {report}
    doc.querySelectorAll('style,script').forEach(el=>el.remove())
    text=doc.body.textContent??''
  }
  return fromText(text,file.name)
}
