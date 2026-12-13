#!/usr/bin/env bash
# Ejecutar en una sesión de Google Cloud Shell autorizada para Mimuko.
set -euo pipefail
set +x
cd "$(dirname "$0")/.."
project=petloj-72431
if [[ -n "${FIREBASE_AUTH_EMULATOR_HOST:-}${FIRESTORE_EMULATOR_HOST:-}${FUNCTIONS_EMULATOR:-}" ]]; then
  echo 'Hay emuladores configurados. Operación interrumpida.' >&2
  exit 1
fi
if ! node -e 'process.exit(+!(Number(process.versions.node.split(".")[0])>=22))'; then
  source "$HOME/.nvm/nvm.sh"
  nvm install 24
fi
export GOOGLE_CLOUD_PROJECT="$project"
export CLOUDSDK_CORE_PROJECT="$project"
cli(){ npx --yes firebase-tools@15.36.0 "$@" --project "$project"; }
echo 'Preparando el despliegue de Mimuko'
npm ci --no-fund --no-audit --ignore-scripts
npm ci --prefix firebase/functions --no-fund --no-audit --ignore-scripts
npm run build:clinic
cd firebase
cli functions:list >/dev/null
if gcloud secrets versions list MIMUKO_ANTHROPIC_KEY --project="$project" --filter='state=ENABLED' --format='value(name)' --limit=1 2>/dev/null | grep -q .; then
  echo 'El secreto ya está configurado. No se sustituirá.'
else
  read -rsp 'Pega la clave de Anthropic de Mimuko y pulsa Intro (entrada oculta): ' key </dev/tty
  echo
  key="${key%$'\r'}"
  key="${key#"${key%%[![:space:]]*}"}"
  key="${key%"${key##*[![:space:]]}"}"
  [[ "$key" =~ ^sk-ant-[a-zA-Z0-9_-]{30,}$ ]] || { echo 'Formato de clave inesperado.' >&2; exit 1; }
  printf '%s' "$key" | node functions/check-passport.mjs
  printf '%s' "$key" | cli functions:secrets:set MIMUKO_ANTHROPIC_KEY --data-file - --non-interactive
  unset key
fi
cli deploy --only functions:mimukoPassportVision,functions:mimukoPassportUsage
cli deploy --only hosting --config hosting.clinic.json
cli functions:list | grep -Ei 'mimukoPassport(Vision|Usage)'
echo 'Panel de Firebase Hosting: https://petloj-72431.web.app/admin'
