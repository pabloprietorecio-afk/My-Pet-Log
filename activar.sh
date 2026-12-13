#!/usr/bin/env bash
set -euo pipefail
project=petloj-72431
export GOOGLE_CLOUD_PROJECT="$project" GCLOUD_PROJECT="$project" CLOUDSDK_CORE_PROJECT="$project"
if [[ -n "${FIRESTORE_EMULATOR_HOST:-}${FUNCTIONS_EMULATOR:-}${FIREBASE_AUTH_EMULATOR_HOST:-}" ]]; then exit 1; fi
if ! node -e 'process.exit(+!(Number(process.versions.node.split(".")[0])>=22))'; then
  source "$HOME/.nvm/nvm.sh"
  nvm install 24
fi
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
cd "$dir"
git clone -q --depth 1 --branch v0.3.108 https://github.com/pabloprietorecio-afk/My-Pet-Log.git mimuko
cd mimuko
test "$(git rev-parse HEAD)" = e9233976dea0d84592202ce444becbbdeedc0d7b
cli(){ npx --yes firebase-tools@15.36.0 "$@" --project "$project"; }
cli functions:list >/dev/null
npm ci --no-fund --no-audit --ignore-scripts
npm ci --prefix firebase/functions --no-fund --no-audit --ignore-scripts
npm run build:clinic
(
 cd firebase/functions
 node index-teams.mjs
 node --input-type=module <<'JS'
import {initializeApp} from 'firebase-admin/app'
import {getFirestore} from 'firebase-admin/firestore'
const db=getFirestore(initializeApp({projectId:'petloj-72431'}))
let teams=0,members=0
for(const root of await db.collection('clinicTeams').listDocuments()){
 teams++
 for(const member of (await root.collection('members').get()).docs){
  if(!(await db.doc('clinicTeamUsers/'+member.id+'/teams/'+root.id).get()).exists) throw Error('Índice incompleto')
  members++
 }
}
console.log('Equipos comprobados',teams,'Miembros indexados',members)
JS
)
(cd firebase && cli deploy --only functions:clinicTeam)
cli deploy --only hosting --config hosting.clinic.json
cli functions:list | grep -i clinicTeam
echo 'Mimuko 108 · Equipos verificados y web desplegada'
