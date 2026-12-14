import {professionalAlias} from './alias'
import {initializeApp,getApps,type FirebaseApp,type FirebaseOptions} from 'firebase/app'
import {onAuthStateChanged,reauthenticateWithCredential,initializeAuth,browserSessionPersistence,getAuth,signInAnonymously,EmailAuthProvider,linkWithCredential,indexedDBLocalPersistence,browserLocalPersistence,inMemoryPersistence,createUserWithEmailAndPassword,sendEmailVerification,sendPasswordResetEmail,signInWithEmailAndPassword,signOut,getIdTokenResult,connectAuthEmulator,type Auth} from 'firebase/auth'
import {getFirestore,connectFirestoreEmulator,collection,doc,getDoc,getDocs,query,where,orderBy,startAt,endAt,limit,runTransaction,setDoc,updateDoc,writeBatch,serverTimestamp,Timestamp,type Firestore,type DocumentReference} from 'firebase/firestore/lite'
import {FIREBASE_CONFIG} from '../sync/config'
import {importKeys,recordId,newRawKey,randomToken,seal,open} from '../sync/crypto'
import {parseClinicalSnapshot,type ClinicalSnapshot} from '../domain/clinicalSnapshot'
import {tl} from '../i18n'
export const CLINIC_ENABLED=import.meta.env.VITE_MIMUKO_CLINIC_ENABLED==='true'&&!!FIREBASE_CONFIG
export type GrantRef={id:string;key:string}
export type OwnerGrant=GrantRef&{owner:string;petId:string;reader:string;documents:boolean;expiresAt:number;digest?:string}
export type VetIdentity={uid:string;name:string;clinic:string;alias?:string}
export interface ConsultationInput{booking?:boolean;reminderPhone?:string;reason:string;findings:string;assessment:string;plan:string;followup?:string;followupTime?:string;visitAt?:string}
export interface ClinicalConsultation extends ConsultationInput {revision?:string;id:string;author:string;name:string;clinic:string;at:string}
type Grant={owner:string;reader:string;alias?:string;active:boolean;expiresAt:Timestamp;version:string;count:number;updatedAt:Timestamp}
type Chunk={index:number;iv:string;ct:string}
const deny=()=>Error(tl('Acceso clínico no disponible o revocado.'))
export const grantCode=(r:GrantRef)=>'MC1.'+r.id+'.'+r.key
export function parseGrantCode(code:string):GrantRef{
 const m=code.trim().match(/^MC1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/)
 if(!m)throw Error(tl('Código clínico no válido.'))
 return {id:m[1],key:m[2]}
}
export function splitSnapshot(s:ClinicalSnapshot){
 const text=JSON.stringify(s),chunks:string[]=[]
 for(let i=0;i<text.length;i+=85000)chunks.push(text.slice(i,i+85000))
 if(chunks.length>250)throw Error(tl('La historia clínica es demasiado grande. Prueba sin los archivos adjuntos.'))
 return chunks
}
export async function encodeSnapshot(ref:GrantRef,snapshot:ClinicalSnapshot,version:string):Promise<Chunk[]>{
 const k=await importKeys(ref.key)
 return Promise.all(splitSnapshot(snapshot).map(async(text,index)=>({index,...await seal(k,{id:ref.id,version,index,text})})))
}
export async function decodeSnapshot(ref:GrantRef,version:string,count:number,chunks:Chunk[]){
 if(count<1||count>250||chunks.length!==count)throw deny()
 const k=await importKeys(ref.key),sorted=chunks.slice().sort((a,b)=>a.index-b.index),parts:string[]=[]
 for(let i=0;i<sorted.length;i++){
  const c=sorted[i],p=await open<{id:string;version:string;index:number;text:string}>(k,c)
  if(c.index!==i||p.id!==ref.id||p.version!==version||p.index!==i||typeof p.text!=='string')throw deny()
  parts.push(p.text)
 }
 return parseClinicalSnapshot(parts.join(''),true)
}
export class ClinicalAccess {
 private auth:Auth
 private db:Firestore
 constructor(private role:'owner'|'vet',config:FirebaseOptions=FIREBASE_CONFIG!,opts:{session?:boolean;name?:string;emulator?:{firestore:string;auth:string}}={}){
  if(!config)throw deny()
  const name=opts.name??'mimuko-clinic-'+role
  const existing=getApps().find(a=>a.name===name)
  const app:FirebaseApp=existing??initializeApp(config,name)
  this.auth=existing?getAuth(app):initializeAuth(app,{persistence:opts.session?browserSessionPersistence:opts.emulator?inMemoryPersistence:[indexedDBLocalPersistence,browserLocalPersistence]})
  this.db=getFirestore(app)
  if(opts.emulator&&!existing){const [host,port]=opts.emulator.firestore.split(':');connectFirestoreEmulator(this.db,host,Number(port));connectAuthEmulator(this.auth,'http://'+opts.emulator.auth,{disableWarnings:true})}
 }
 private grant(id:string){return doc(this.db,'clinicalGrants',id)}
 async uid():Promise<string>{
  await this.auth.authStateReady()
  const u=this.auth.currentUser
  if(!u)throw deny()
  if(u.isAnonymous&&this.role==='owner')return u.uid
  const token=await getIdTokenResult(u)
  if(token.claims.email_verified!==true)throw deny()
  return u.uid
 }
 async ownerSession(){
  if(this.role!=='owner')throw deny()
  await this.auth.authStateReady()
  const u=this.auth.currentUser
  if(!u)return null
  if(u.isAnonymous)return {uid:u.uid,email:''}
  await u.reload()
  const token=await getIdTokenResult(u,true)
  return token.claims.email_verified===true?{uid:u.uid,email:u.email??''}:null
 }
 async deviceOwner(){
  if(this.role!=='owner')throw deny()
  const existing=await this.ownerSession()
  if(existing)return existing
  if(this.auth.currentUser)throw deny()
  const {user}=await signInAnonymously(this.auth)
  return {uid:user.uid,email:''}
 }
 async linkOwnerRecovery(email:string,password:string){
  const u=this.auth.currentUser
  if(this.role!=='owner'||!u?.isAnonymous)throw deny()
  const {user}=await linkWithCredential(u,EmailAuthProvider.credential(email.trim(),password))
  await sendEmailVerification(user)
 }
 async ownerLogin(email:string,password:string){
  if(this.role!=='owner')throw deny()
  const credential=await signInWithEmailAndPassword(this.auth,email.trim(),password)
  await credential.user.reload()
  if(!credential.user.emailVerified){await signOut(this.auth);throw deny()}
  const session=await this.ownerSession()
  if(!session){await signOut(this.auth);throw deny()}
  return session
 }
 async registerOwner(email:string,password:string){
  if(this.role!=='owner')throw deny()
  const c=await createUserWithEmailAndPassword(this.auth,email.trim(),password)
  try{await sendEmailVerification(c.user)}finally{await signOut(this.auth)}
 }
 async registerProfessional(email:string,password:string){
  if(this.role!=='vet')throw deny()
  const c=await createUserWithEmailAndPassword(this.auth,email.trim(),password)
  try{await sendEmailVerification(c.user)}finally{await signOut(this.auth)}
 }
 async resendProfessionalVerification(email:string,password:string){
  if(this.role!=='vet')throw deny()
  const {user}=await signInWithEmailAndPassword(this.auth,email.trim(),password)
  try{if(!user.emailVerified)await sendEmailVerification(user)}finally{await signOut(this.auth)}
 }
 async claimAlias(email:string,password:string,alias:string,name:string,clinic:string){
  if(this.role!=='vet'||!name.trim()||!clinic.trim())throw deny()
  const key=professionalAlias(alias)
  const {user}=await signInWithEmailAndPassword(this.auth,email.trim(),password)
  if(!user.emailVerified)throw Error('Abre el enlace de verificación enviado a tu correo antes de guardar el perfil.')
  const uid=await this.uid()
  const existing=await getDoc(doc(this.db,'professionalProfiles',uid))
  if(existing.exists())return existing.data() as VetIdentity
  if((await getDoc(doc(this.db,'professionalAliases',key))).exists())throw Error('Ese alias ya está en uso. Elige otro.')
  const profile={uid,alias:key,name:name.trim(),clinic:clinic.trim()}
  const batch=writeBatch(this.db)
  batch.set(doc(this.db,'professionalAliases',key),profile)
  batch.set(doc(this.db,'professionalProfiles',uid),profile)
  await batch.commit()
  return profile
 }
 async findProfessionals(input:string):Promise<VetIdentity[]>{
  if(this.role!=='owner')throw deny()
  const term=input.trim().normalize('NFKC').replace(/\s+/g,' ')
  if(!term)return []
  const lower=term.toLocaleLowerCase('es')
  const variants=new Set([term,lower,lower.replace(/^./u,c=>c.toUpperCase()),lower.replace(/(^| )\S/gu,c=>c.toUpperCase()),term.toUpperCase()])
  const directory=collection(this.db,'professionalAliases')
  const prefix=(field:string,value:string)=>getDocs(query(directory,orderBy(field),startAt(value),endAt(value+'\uf8ff'),limit(25)))
  const pages=await Promise.all([prefix('alias',lower.replace(/ /g,'-')),...Array.from(variants).flatMap(v=>[prefix('name',v),prefix('clinic',v)])])
  const matches=new Map<string,VetIdentity>()
  for(const page of pages)for(const d of page.docs)matches.set(d.id,d.data() as VetIdentity)
  return [...matches.values()].sort((a,b)=>a.name.localeCompare(b.name,'es')||(a.alias??'').localeCompare(b.alias??'','es')).slice(0,25)
 }
 async resetPassword(email:string){await sendPasswordResetEmail(this.auth,email.trim())}
 async listOwnerGrants(){
  if(this.role!=='owner')throw deny()
  const uid=await this.uid()
  const rows=await getDocs(query(collection(this.db,'clinicalGrants'),where('owner','==',uid)))
  const grants=rows.docs.map(d=>({id:d.id,...d.data() as Grant}))
  // Resolve each recipient once, even when several pets or periods share a vet.
  const profiles=new Map<string,VetIdentity>()
  await Promise.all([...new Set(grants.map(g=>g.reader))].map(async reader=>{
   const permissions=grants.filter(g=>g.reader===reader)
   try{
    const directory=collection(this.db,'professionalAliases')
    const entry=(await getDocs(query(directory,where('uid','==',reader),limit(1)))).docs[0]
    const profile=entry?.data() as VetIdentity|undefined
    if(profile?.uid===reader && profile.name?.trim() && profile.alias===entry.id){
     profiles.set(reader,profile)
     return
    }
    // Older verified accounts may only have a name in authenticated consultation metadata.
    for(const grant of permissions){
     const notes=collection(this.grant(grant.id),'consultations')
     const note=(await getDocs(query(notes,limit(1)))).docs[0]?.data()
     if(note?.author===reader && typeof note.name==='string' && note.name.trim()){
      profiles.set(reader,{uid:reader,name:note.name,clinic:note.clinic})
      return
     }
    }
   }catch{/* Directory failures must never prevent listing or revoking a grant. */}
  }))
  return grants.map(g=>({...g,professional:profiles.get(g.reader)}))
 }
 async login(email:string,password:string){
  if(this.role!=='vet')throw deny()
  await signInWithEmailAndPassword(this.auth,email.trim(),password)
  try{return await this.identity()}catch(e){await signOut(this.auth);throw e}
 }
 watchReader(callback:(uid?:string)=>void){
  return onAuthStateChanged(this.auth,u=>callback(u?.uid))
 }
 currentReader(){return this.role==='vet'?this.auth.currentUser?.uid:undefined}
 async verifyPassword(password:string){
  const u=this.auth.currentUser
  if(this.role!=='vet'||!u?.email)throw deny()
  await reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,password))
  return this.identity()
 }
 async professionalSession(){
  await this.auth.authStateReady()
  return this.auth.currentUser?this.identity():null
 }
 async identity():Promise<VetIdentity>{
  const u=this.auth.currentUser
  if(!u||this.role!=='vet')throw deny()
  const token=await getIdTokenResult(u,true)
  if(token.claims.email_verified!==true)throw deny()
  if(token.claims.veterinarian!==true){
    const profile=await getDoc(doc(this.db,'professionalProfiles',u.uid))
    if(!profile.exists())throw Object.assign(deny(),{code:'clinic/not-professional'})
    return profile.data() as VetIdentity
  }
  const s=await getDoc(doc(this.db,'verifiedVeterinarians',u.uid)),v=s.data()
  if(!s.exists()||v?.active!==true||typeof v.name!=='string'||typeof v.clinic!=='string')throw deny()
  return {uid:u.uid,name:v.name,clinic:v.clinic}
 }
 async logout(){await signOut(this.auth)}
 async create(petId:string,reader:string,documents:boolean,days:number,alias?:string):Promise<OwnerGrant>{
  if(this.role!=='owner'||!reader.trim()||reader.length>128||!Number.isInteger(days)||days<1||days>90)throw deny()
  const owner=await this.uid(),id=randomToken(16),key=newRawKey(),expiresAt=Date.now()+days*86400000-60000
  await setDoc(this.grant(id),{owner,reader:reader.trim(),...(alias?{alias}:{}),active:true,expiresAt:Timestamp.fromMillis(expiresAt),version:'',count:0,updatedAt:serverTimestamp()})
  return {id,key,owner,petId,reader:reader.trim(),documents,expiresAt}
 }
 async status(ref:Pick<GrantRef,'id'>):Promise<Grant>{
  await this.uid()
  const s=await getDoc(this.grant(ref.id))
  if(!s.exists())throw deny()
  const g=s.data() as Grant
  if(this.role==='vet'&&(!g.active||g.expiresAt.toMillis()<=Date.now()))throw deny()
  return g
 }
 async publish(ref:GrantRef,snapshot:ClinicalSnapshot){
  if(this.role!=='owner')throw deny()
  const g=await this.status(ref)
  if(!g.active||g.expiresAt.toMillis()<=Date.now())throw deny()
  const version=randomToken(16),chunks=await encodeSnapshot(ref,snapshot,version),root=this.grant(ref.id)
  // Una versión anterior permanece visible hasta completar y publicar la nueva.
  for(let i=0;i<chunks.length;i+=8){
   const b=writeBatch(this.db)
   for(const c of chunks.slice(i,i+8))b.set(doc(root,'snapshots',version,'chunks',String(c.index)),c)
   await b.commit()
  }
  await updateDoc(root,{version,count:chunks.length,updatedAt:serverTimestamp()})
  // La versión anterior ya no es accesible al lector; eliminación de mejor esfuerzo.
  if(g.version){try{await this.deleteVersion(root,g.version,g.count)}catch{/* inaccessible previous version */}}
 }
 private async deleteVersion(root:DocumentReference,version:string,count:number){
  for(let i=0;i<count;i+=100){
   const b=writeBatch(this.db)
   for(let j=i;j<Math.min(i+100,count);j++)b.delete(doc(root,'snapshots',version,'chunks',String(j)))
   await b.commit()
  }
 }
 async revoke(ref:Pick<GrantRef,'id'>){
  if(this.role!=='owner')throw deny()
  const g=await this.status(ref)
  if(g.active)await updateDoc(this.grant(ref.id),{active:false,updatedAt:serverTimestamp()})
 }
 // Espacio cifrado exclusivo del profesional. No se crean invitaciones de grupo.
 async createDirectory(){
  const {uid}=await this.identity(),id=randomToken(),key=newRawKey()
  const root=doc(this.db,'households',id)
  await setDoc(root,{owner:uid,createdAt:serverTimestamp()})
  await setDoc(doc(root,'members',uid),{invite:'',joinedAt:serverTimestamp()})
  await this.addDirectoryEntry({id,key},null)
  return {id,key}
 }
 async addDirectoryEntry(directory:GrantRef,ref:GrantRef|null){
  if(this.role!=='vet')throw deny()
  const uid=await this.uid(),keys=await importKeys(directory.key)
  const rid=await recordId(keys,uid,ref?.id??'header')
  const box=await seal(keys,{uid,directory:directory.id,ref})
  await setDoc(doc(this.db,'households',directory.id,'records',rid),{by:uid,u:serverTimestamp(),...box})
 }
 async directoryEntries(directory:GrantRef){
  if(this.role!=='vet')throw deny()
  const uid=await this.uid(),keys=await importKeys(directory.key)
  const rows=await getDocs(collection(this.db,'households',directory.id,'records'))
  const entries=await Promise.all(rows.docs.map(async row=>{
   const value=await open<{uid:string;directory:string;ref:GrantRef|null}>(keys,row.data() as Chunk)
   if(value.uid!==uid||value.directory!==directory.id||row.id!==await recordId(keys,uid,value.ref?.id??'header'))throw deny()
   return value.ref===null?null:parseGrantCode(grantCode(value.ref))
  }))
  if(!entries.includes(null))throw deny()
  return entries.filter((r):r is GrantRef=>!!r)
 }
 async read(ref:GrantRef,previous?:{version:string;snapshot:ClinicalSnapshot}){
  const g=await this.status(ref)
  if(!g.version||!g.count)throw deny()
  let snapshot:ClinicalSnapshot
  if(previous?.version===g.version)snapshot=previous.snapshot
  else{
   const rows=await getDocs(collection(this.grant(ref.id),'snapshots',g.version,'chunks'))
   snapshot=await decodeSnapshot(ref,g.version,g.count,rows.docs.map(d=>d.data() as Chunk))
  }
  const notes=await this.consultations(ref)
  const latest=await this.status(ref)
  if(!latest.active||latest.expiresAt.toMillis()<=Date.now()||latest.version!==g.version)throw deny()
  return {snapshot,notes,version:g.version,expiresAt:g.expiresAt.toMillis()}
 }
 async consultations(ref:GrantRef):Promise<ClinicalConsultation[]>{
  await this.uid()
  const k=await importKeys(ref.key),rows=await getDocs(collection(this.grant(ref.id),'consultations'))
  const out:ClinicalConsultation[]=[]
  for(const d of rows.docs){
   const row=d.data() as {author:string;name:string;clinic:string;at:Timestamp;iv:string;ct:string}
   const value=await open<ConsultationInput&{grant:string;id:string}>(k,row)
   if(value.grant!==ref.id||value.id!==d.id)throw deny()
   out.push({revision:row.iv,...(value.booking?{booking:true}:{}),...(value.reminderPhone?{reminderPhone:value.reminderPhone}:{}),id:d.id,author:row.author,name:row.name,clinic:row.clinic,at:value.visitAt??row.at.toDate().toISOString(),reason:value.reason,findings:value.findings,assessment:value.assessment,plan:value.plan,followup:value.followup,followupTime:value.followupTime})
  }
  return out.sort((a,b)=>b.at.localeCompare(a.at))
 }
 async addConsultation(ref:GrantRef,n:ConsultationInput,existingId?:string){
  return (await this.saveConsultation(ref,n,existingId)).id
 }
 async saveConsultation(ref:GrantRef,n:ConsultationInput,existingId?:string,revision?:string){
  const vet=await this.identity()
  if(!n.reason.trim()||[n.reason,n.findings,n.assessment,n.plan].some(s=>s.length>5000))throw deny()
  const id=existingId??randomToken(16),box=await seal(await importKeys(ref.key),{...n,grant:ref.id,id})
  const target=doc(this.grant(ref.id),'consultations',id)
  if(existingId&&revision){
   await runTransaction(this.db,async tx=>{
    const current=await tx.get(target)
    if(current.data()?.iv!==revision)throw Error('conflict')
    tx.update(target,{...box})
   })
   return {id,iv:box.iv}
  }
  if(existingId){await updateDoc(target,{...box});return {id,iv:box.iv}}
  await setDoc(target,{author:vet.uid,name:vet.name,clinic:vet.clinic,at:serverTimestamp(),...box})
  return {id,iv:box.iv}
 }
}
let owner:ClinicalAccess|undefined,vet:ClinicalAccess|undefined
export function ownerAccess(){if(!CLINIC_ENABLED)throw deny();return owner??=new ClinicalAccess('owner')}
export function vetAccess(){if(!CLINIC_ENABLED)throw deny();if(import.meta.env.DEV && import.meta.env.VITE_CLINIC_EMULATOR==='true')
  return vet??=new ClinicalAccess('vet',{apiKey:'demo-key',projectId:'demo-petlog',appId:'demo'},{emulator:{auth:'127.0.0.1:9099',firestore:'127.0.0.1:8080'}})
 return vet??=new ClinicalAccess('vet')}
