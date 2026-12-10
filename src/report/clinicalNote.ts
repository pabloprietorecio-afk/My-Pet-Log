import {jsPDF} from 'jspdf'
import type {ProfessionalNote} from '../data/professional'
import {pdfSafe} from './pdfText'
import {formatDateTime} from '../domain/time'
import {tl} from '../i18n'
import {esc} from '../charts/svg'
type AccreditedAuthor={uid:string}
export function noteText(patient:string,n:ProfessionalNote,accredited?:AccreditedAuthor){
 const rows=[[tl('Mascota'),patient],[tl('Fecha'),formatDateTime(n.at)],[accredited?tl('Profesional acreditado'):tl('Profesional (identidad declarada)'),n.author],[accredited?tl('Identificador del veterinario'):'',accredited?.uid??''],[tl('Clínica'),n.clinic],[tl('Motivo de consulta'),n.reason],[tl('Exploración y hallazgos'),n.findings],[tl('Valoración clínica'),n.assessment],[tl('Plan y seguimiento'),n.plan],[tl('Próxima cita'),n.followup??'']].filter(([,v])=>v)
 return tl('Informe de consulta')+'\n\n'+rows.map(([k,v])=>k+': '+v).join('\n\n')+'\n\n'+ (accredited?tl('Autor acreditado al registrar la consulta. Este informe no es una firma electrónica cualificada.'):tl('Identidad del autor no verificada por Mimuko. Documento redactado por su autor, no generado como recomendación médica por la app.'))
}
export function noteHtml(patient:string,n:ProfessionalNote,accredited?:AccreditedAuthor){
 return new Blob(['<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(tl('Informe de consulta'))+'</title><style>body{max-width:760px;margin:40px auto;padding:24px;font:16px/1.6 system-ui;color:#162e2c}pre{white-space:pre-wrap;font:inherit;overflow-wrap:anywhere}</style><main><h1>Mimuko</h1><pre>'+esc(noteText(patient,n,accredited))+'</pre></main></html>'],{type:'text/html;charset=utf-8'})
}
export function notePdf(patient:string,n:ProfessionalNote,accredited?:AccreditedAuthor){
 const doc=new jsPDF({unit:'mm',format:'a4'})
 doc.setProperties({title:pdfSafe(tl('Informe de consulta')+' · '+patient),creator:'Mimuko'})
 let y=18
 const heading=()=>{doc.setFillColor(22,70,69);doc.rect(0,0,210,7,'F');doc.setFont('helvetica','bold');doc.setFontSize(18);doc.setTextColor(22,70,69);doc.text('Mimuko',16,18);y=29;doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(22,38,38)}
 heading()
 for(const paragraph of noteText(patient,n,accredited).split('\n')){
  const lines=doc.splitTextToSize(pdfSafe(paragraph)||' ',178) as string[]
  for(const line of lines){if(y>278){doc.addPage();heading()}doc.text(line,16,y);y+=5}
 }
 for(let i=1;i<=doc.getNumberOfPages();i++){doc.setPage(i);doc.setFontSize(8);doc.text(String(i)+' / '+doc.getNumberOfPages(),194,289,{align:'right'})}
 return doc.output('blob')
}
