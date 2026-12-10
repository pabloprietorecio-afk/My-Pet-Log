import {entry,type PortableReport} from './portable'

/** Posiciones estables en todos los idiomas. Las celdas entre comillas pueden ocupar varias líneas. */
export function readExpensesCsv(text:string):PortableReport{
 const rows:string[][]=[]
 let cells:string[]=[],value='',quoted=false
 const source=text.replace(/^\uFEFF/,'')
 for(let i=0;i<source.length;i++){
   const ch=source[i]
   if(ch==='"'){
     if(quoted&&source[i+1]==='"'){value+='"';i++}else quoted=!quoted
   }else if(ch===';'&&!quoted){cells.push(value);value=''}
   else if(ch==='\n'&&!quoted){cells.push(value.replace(/\r$/,''));rows.push(cells);cells=[];value=''}
   else value+=ch
 }
 if(value||cells.length)rows.push([...cells,value])
 const header=rows.shift()
 if(quoted||header?.length!==8||!rows.length)throw Error('Tabla de gastos no válida')
 const patient=rows[0][1]
 const notes=rows.map((row,i)=>{
   if(row.length!==8||row[1]!==patient||!/^\d{4}-\d{2}-\d{2}$/.test(row[0]))throw Error('Fila de gastos no válida')
   return entry('expense:'+JSON.stringify(row)+':'+rows.slice(0,i).filter(r=>r.join(';')===row.join(';')).length,new Date(row[0]+'T12:00:00Z').toISOString(),row[2],row.slice(3,7).filter(Boolean).join(' · '))
 })
 return {version:1,patient,notes}
}
