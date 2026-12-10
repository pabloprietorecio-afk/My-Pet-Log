import {receiveAppointments} from '../data/clinicalAppointments'
import {repo} from '../data/instance'
import {clinicalSnapshot} from '../domain/clinicalSnapshot'
import {b64url} from '../sync/crypto'
import {CLINIC_ENABLED,ownerAccess,grantCode,type OwnerGrant} from './access'

const keyFor=(uid:string)=>'clinical-owner-grants:'+uid
let queue:Promise<unknown>=Promise.resolve()
function serial<T>(work:()=>Promise<T>):Promise<T>{
 const p=queue.catch(()=>{}).then(work)
 queue=p;return p
}
export async function savedGrants(uid:string):Promise<OwnerGrant[]>{
 const row=await repo.db.meta.get(keyFor(uid))
 return Array.isArray(row?.value)?(row.value as OwnerGrant[]).filter(g=>g.owner===uid):[]
}
async function store(g:OwnerGrant){
 await repo.db.transaction('rw',repo.db.meta,async()=>{
  const rows=await savedGrants(g.owner)
  await repo.db.meta.put({key:keyFor(g.owner),value:[...rows.filter(x=>x.id!==g.id),g]})
 })
}
async function forget(g:OwnerGrant){
 await repo.db.transaction('rw',repo.db.meta,async()=>repo.db.meta.put({key:keyFor(g.owner),value:(await savedGrants(g.owner)).filter(x=>x.id!==g.id)}))
}
async function update(g:OwnerGrant,force=false){
 const access=ownerAccess(),uid=await access.uid()
 if(uid!==g.owner)throw Error('Account changed')
 if(!force)await receiveAppointments(g,await access.consultations(g))
 const state=await access.status(g)
 if(!state.active||state.expiresAt.toMillis()<=Date.now()){await forget(g);return false}
 const data=await repo.exportAll()
 if(!data.pets.some(p=>p.id===g.petId&&!p.deletedAt)){
  await access.revoke(g);await forget(g);return false
 }
 const snap=clinicalSnapshot(data,g.petId,g.documents,new Date(),true)
 const digest=b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({...snap,exportedAt:''})))))
 if(!force&&state.version&&g.digest===digest)return true
 await access.publish(g,snap)
 await store({...g,digest})
 return true
}
export function createGrant(petId:string,reader:string,documents:boolean,days:number,alias?:string){
 return serial(async()=>{
  const access=ownerAccess()
  if(!await repo.getPet(petId))throw Error('Patient not found')
  const g=await access.create(petId,reader,documents,days,alias)
  // Guardar primero: si se corta la red, aún podremos actualizar o revocar.
  try{await store(g)}catch(e){await access.revoke(g).catch(()=>{});throw e}
  if(!await update(g,true))throw Error('Grant inactive')
  return grantCode(g)
 })
}
export function refreshGrant(g:OwnerGrant){return serial(()=>update(g,true))}
export function revokeGrant(id:string){
 return serial(async()=>{
  const access=ownerAccess(),uid=await access.uid()
  await access.revoke({id})
  const g=(await savedGrants(uid)).find(g=>g.id===id)
  // Retener la clave en el teléfono del titular para leer las consultas recibidas.
  if(g){await receiveAppointments(g,await access.consultations(g));await store({...g,expiresAt:0})}
 })
}
export function syncClinicalGrants(){
 if(!CLINIC_ENABLED)return Promise.resolve()
 return serial(async()=>{
  let uid:string
  try{uid=await ownerAccess().uid()}catch{return}
  for(const g of await savedGrants(uid)){
   if(g.expiresAt===0)continue
   try{await update(g)}catch{/* Se conserva el acceso local y se vuelve a intentar al regresar la red. */}
  }
 })
}
export function startClinicalSync(){
 if(!CLINIC_ENABLED)return
 let timer:ReturnType<typeof setTimeout>|undefined
 const refresh=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(document.visibilityState==='visible')void syncClinicalGrants().catch(()=>{})},1000)}
 repo.subscribe(refresh)
 document.addEventListener('visibilitychange',refresh)
 window.addEventListener('online',refresh)
 refresh()
}

export function syncPetAppointments(petId:string){
 if(!CLINIC_ENABLED)return Promise.resolve()
 return serial(async()=>{
   const access=ownerAccess(),uid=await access.uid()
   for(const g of await savedGrants(uid)){
     if(g.petId===petId&&g.expiresAt>0)await receiveAppointments(g,await access.consultations(g))
   }
 })
}
