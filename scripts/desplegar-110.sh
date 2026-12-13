#!/usr/bin/env bash
set -eo pipefail
set +x
project=petloj-72431
sha=f3d674bbf7cc066b1c8d8024fe29f0e648547b3f
if [[ -n "${FIREBASE_AUTH_EMULATOR_HOST:-}${FIRESTORE_EMULATOR_HOST:-}${FUNCTIONS_EMULATOR:-}" ]];then echo "Cierra el entorno de emulación";exit 1;fi
if ! node -e 'process.exit(+!(Number(process.versions.node.split(".")[0])>=22))'; then
 source "$HOME/.nvm/nvm.sh"
 nvm install 24
fi
export GOOGLE_CLOUD_PROJECT="$project" CLOUDSDK_CORE_PROJECT="$project"
dir=$(mktemp -d)
cd "$dir"
git init -q
git fetch -q --depth=1 https://github.com/pabloprietorecio-afk/My-Pet-Log.git "$sha"
git checkout -q --detach FETCH_HEAD
test "$(git rev-parse HEAD)" = "$sha"
cli(){ npx --yes firebase-tools@15.36.0 "$@" --project "$project" --non-interactive; }
(cd firebase && cli functions:list >/dev/null)
npm ci --no-fund --no-audit
npm ci --prefix firebase/functions --no-fund --no-audit
VITE_MIMUKO_CLINIC_ENABLED=true npm run build:clinic
(cd firebase && cli deploy --only functions:clinicWhatsApp,functions:sendClinicWhatsApp)
cli deploy --config hosting.clinic.json --only hosting
echo "MIMUKO 110 OK — WhatsApp y hosting publicados"
