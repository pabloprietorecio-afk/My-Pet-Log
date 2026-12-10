import {Capacitor,registerPlugin} from '@capacitor/core'
import {App} from '@capacitor/app'
import {repo} from '../data/instance'
import {DEFAULT_REMINDERS,reminderTimes} from '../domain/reminders'
import {tl} from '../i18n'
interface ReminderPlugin {
 status():Promise<{granted:boolean}>
 enable():Promise<{granted:boolean}>
 replace(o:{times:number[];title:string;body:string;channel:string;timezoneBody:string}):Promise<void>
}
const Native=registerPlugin<ReminderPlugin>('MimukoReminders')
export const remindersAvailable=()=>Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('MimukoReminders')
export async function notificationPermission(request=false){
 if(!remindersAvailable())return false
 try{return (await (request?Native.enable():Native.status())).granted}catch{return false}
}
let timer:ReturnType<typeof setTimeout>|undefined
let running:Promise<void>=Promise.resolve()
export function refreshReminders(){
 if(!remindersAvailable())return Promise.resolve()
 running=running.catch(()=>{}).then(async()=>{
   const settings=await repo.ensureSettings(), cfg=settings.reminders??DEFAULT_REMINDERS
   const data=await repo.exportAll()
   const ids=new Set(data.pets.filter(p=>!p.deletedAt).map(p=>p.id))
   const times=reminderTimes(data.treatments.filter(t=>ids.has(t.petId)),data.doseLogs.filter(l=>ids.has(l.petId)),(data.healthItems??[]).filter(h=>ids.has(h.petId)),cfg,new Date())
   await Native.replace({times,title:tl('Mimuko · Recordatorio'),body:tl('Revisa las tomas y cuidados pendientes. Comprueba el historial antes de administrar medicación.'),channel:tl('Recordatorios'),timezoneBody:tl('Abre Mimuko para actualizar los horarios tras cambiar la hora del teléfono.')})
 })
 return running
}
export function startReminders(quick=false){
 if(!remindersAvailable())return
 const refresh=()=>{clearTimeout(timer);timer=setTimeout(()=>void refreshReminders().catch(console.error),200)}
 repo.subscribe(refresh)
 if(!quick)void App.addListener('appStateChange',s=>{if(s.isActive)refresh()})
 refresh()
}
