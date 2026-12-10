// Exclusivo de los emuladores locales; nunca emplear una cuenta de servicio real.
import {createRequire} from 'node:module'
import {join} from 'node:path'
const local=/^(127\.0\.0\.1|localhost):\d+$/
if(!local.test(process.env.FIREBASE_AUTH_EMULATOR_HOST??'')||!local.test(process.env.FIRESTORE_EMULATOR_HOST??''))throw Error('Local emulators required')
const dir=process.env.MIMUKO_TEST_ADMIN_DIR
if(!dir)throw Error('Install firebase-admin@14.6.0 in a separate test directory and set MIMUKO_TEST_ADMIN_DIR')
const require=createRequire(join(dir,'package.json'))
const {initializeApp,deleteApp}=require('firebase-admin/app')
const {getAuth}=require('firebase-admin/auth')
const {getFirestore}=require('firebase-admin/firestore')
const app=initializeApp({projectId:'demo-petlog'})
try{
 const auth=getAuth(app),db=getFirestore(app)
 for(const [role,verified,vet] of [['owner',true,false],['vet',true,true],['other',true,true],['unverified',false,false]]){
  const uid='mimuko-test-'+role
  await auth.createUser({uid,email:role+'@example.invalid',password:'demo-test-password-only',emailVerified:verified})
  if(vet){
   await auth.setCustomUserClaims(uid,{veterinarian:true})
   await db.collection('verifiedVeterinarians').doc(uid).set({active:true,name:'Profesional '+role,clinic:'Clínica de prueba'})
  }
 }
}finally{await deleteApp(app)}
