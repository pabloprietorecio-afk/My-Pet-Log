import { clinicHtml, clinicPdf, clinicText } from './clinicFooter'
import {encodeReport} from './portable'
import {jsPDF} from 'jspdf'
import type {ProfessionalNote} from '../data/professional'
import {pdfSafe} from './pdfText'
import {formatDateTime} from '../domain/time'
import {tl} from '../i18n'
import {esc} from '../charts/svg'
type AccreditedAuthor={uid:string}
function readableNote(patient:string,n:ProfessionalNote,accredited?:AccreditedAuthor){
 const rows=[[tl('Mascota'),patient],[tl('Fecha'),formatDateTime(n.at)],[accredited?tl('Cuenta profesional'):tl('Profesional (identidad declarada)'),n.author],[accredited?tl('Identificador del veterinario'):'',accredited?.uid??''],[tl('Clínica'),n.clinic],[tl('Motivo de consulta'),n.reason],[tl('Exploración y hallazgos'),n.findings],[tl('Valoración clínica'),n.assessment],[tl('Plan y seguimiento'),n.plan],[tl('Próxima cita'),[n.followup,n.followupTime].filter(Boolean).join(' ')]].filter(([,v])=>v)
 return tl('Informe de consulta')+'\n\n'+rows.map(([k,v])=>k+': '+v).join('\n\n')+'\n\n'+ (accredited?tl('Registrado con una cuenta profesional de Mimuko.'):tl('Identidad del autor no verificada por Mimuko. Documento redactado por su autor, no generado como recomendación médica por la app.'))
}
export function noteHtml(patient:string,n:ProfessionalNote,accredited?:AccreditedAuthor){
 return new Blob(['<!doctype html><html><meta charset="utf-8"><meta name="mimuko-report" content="'+marker(patient,n)+'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(tl('Informe de consulta'))+'</title><style>body{max-width:760px;margin:40px auto;padding:24px;font:16px/1.6 system-ui;color:#162e2c}pre{white-space:pre-wrap;font:inherit;overflow-wrap:anywhere}</style><main><h1>Mimuko</h1><pre>'+esc(readableNote(patient,n,accredited))+'</pre>'+clinicHtml()+'</main></html>'],{type:'text/html;charset=utf-8'})
}
export function notePdf(patient:string,n:ProfessionalNote,accredited?:AccreditedAuthor,art?:{logo:string;signature:string}){
 const doc=new jsPDF({unit:'mm',format:'a4'})
 doc.setProperties({title:pdfSafe(tl('Informe de consulta')+' · '+patient),creator:'Mimuko',keywords:marker(patient,n)})
 let y=18
 const heading=()=>{doc.setFillColor(22,70,69);doc.rect(0,0,210,7,'F');doc.setFont('helvetica','bold');doc.setFontSize(18);doc.setTextColor(22,70,69);doc.text('Mimuko',16,18);y=29;doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(22,38,38)}
 heading()
 if(art?.logo)doc.addImage(art.logo,'PNG',149,9,45,13.5)
 for(const paragraph of readableNote(patient,n,accredited).split('\n')){
  const lines=doc.splitTextToSize(pdfSafe(paragraph)||' ',178) as string[]
  for(const line of lines){if(y>278){doc.addPage();heading()}doc.text(line,16,y);y+=5}
 }
 if(art?.signature){
  if(y>242){doc.addPage();heading()}
  doc.text('Firma manuscrita del profesional',16,y+5)
  doc.addImage(art.signature,'PNG',16,y+7,95,26)
  y+=33
 }
 if(y+36>281){doc.addPage();heading()}
 clinicPdf(doc,y+4)
 for(let i=1;i<=doc.getNumberOfPages();i++){doc.setPage(i);doc.setFontSize(8);doc.text(String(i)+' / '+doc.getNumberOfPages(),194,289,{align:'right'})}
 return doc.output('blob')
}

function marker(patient:string,n:ProfessionalNote){return encodeReport({version:1,patient,notes:[{id:n.id,at:n.at,author:n.author,clinic:n.clinic,reason:n.reason,findings:n.findings,assessment:n.assessment,plan:n.plan,followup:n.followup,followupTime:n.followupTime}]})}
export function noteText(patient:string,n:ProfessionalNote,accredited?:AccreditedAuthor){
 return readableNote(patient,n,accredited)+'\n\n'+clinicText()+'\n\n'+marker(patient,n)
}
