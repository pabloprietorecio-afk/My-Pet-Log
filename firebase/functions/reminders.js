export function reminderDates(date, zone, now=new Date()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Fecha inválida')
 const day=new Date(date+'T10:00:00Z')
 if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==date)throw Error('Fecha inválida')
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:zone,timeZoneName:'longOffset'})
 return [5,1].flatMap(days=>{
  const utc=+day-days*86400000
  const offset=clock.formatToParts(utc).find(p=>p.type==='timeZoneName').value
  const match=/^GMT([+-])(\d{2}):(\d{2})$/.exec(offset)
  const minutes=match?(Number(match[2])*60+Number(match[3]))*(match[1]==='-'?-1:1):0
  const due=utc-minutes*60000
  return due>=+now?[{days,due}]:[]
 })
}
export function normalizePhone(value){
 let phone=String(value??'').replace(/[ ()-]/g,'').replace(/^00/,'+')
 if(/^[6789]\d{8}$/.test(phone))phone='+34'+phone
 if(!/^\+[1-9]\d{7,14}$/.test(phone))throw Error('Teléfono internacional inválido')
 return phone
}

// History row for one reminder job. `id` is the Firestore document id (a hash
// of uid+grant+note+days): it identifies this exact reminder so the client
// can acknowledge alerts one by one, and it exposes no phone or personal data.
export function reminderHistoryItem(id,data,state){
 const {date,time,days,scheduled}=data
 return {id,date,time,days,state,scheduled}
}
