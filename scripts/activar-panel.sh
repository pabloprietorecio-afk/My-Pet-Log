#!/usr/bin/env bash
# Ejecutar en Google Cloud Shell desde una copia revisada del proyecto.
set -euo pipefail
cd "$(dirname "$0")/../firebase"
project=petloj-72431
if [[ -n "${FIREBASE_AUTH_EMULATOR_HOST:-}" || -n "${FIRESTORE_EMULATOR_HOST:-}" ]]; then
  echo 'Hay emuladores configurados. Operación interrumpida.' >&2
  exit 1
fi
read -r -p 'Correo verificado de la cuenta administradora de Mimuko: ' email
test -n "$email"
export GOOGLE_CLOUD_PROJECT="$project"
npm ci --prefix functions --ignore-scripts --no-audit --no-fund
node --test functions/metrics.test.js
check_account() {
  (cd functions && node --input-type=module - "$email" "$1" <<'JS'
import {initializeApp} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
const email=process.argv[2].trim().toLowerCase()
const [action,expectedUid]=process.argv[3].split(':')
const auth=getAuth(initializeApp({projectId:'petloj-72431'}))
try {
 const account=await auth.getUserByEmail(email)
 if(account.disabled||!account.emailVerified||account.email?.toLowerCase()!==email)
  throw Error('Se requiere una cuenta activa con correo verificado.')
 if(action==='grant'){
  if(account.uid!==expectedUid)throw Error('La cuenta ha cambiado. Repite la comprobación.')
  if(account.customClaims?.mimukoAdmin!==true)
   await auth.setCustomUserClaims(account.uid,{...account.customClaims,mimukoAdmin:true})
  const updated=await auth.getUser(account.uid)
  if(updated.customClaims?.mimukoAdmin!==true)throw Error('No se pudo confirmar el permiso.')
  console.log('Permiso del panel verificado. Inicia sesión en https://mimukoapp.github.io/admin.html')
 }else console.log(account.uid)
}catch(e){
 console.error(e.code==='auth/user-not-found'?'La cuenta no existe en Mimuko.':e.message)
 process.exitCode=1
}
JS
  )
}
uid=$(check_account verify)
test -n "$uid"
echo "Proyecto $project. Se activará la consulta de estadísticas para $email."
read -r -p 'Escribe ACTIVAR para confirmar la dirección: ' answer
[[ "$answer" == ACTIVAR ]] || exit 1
if command -v firebase >/dev/null; then
  firebase deploy --project "$project" --only functions:mimukoAccountCounts
else
  npx --yes firebase-tools@15.36.0 deploy --project "$project" --only functions:mimukoAccountCounts
fi
check_account "grant:$uid"
