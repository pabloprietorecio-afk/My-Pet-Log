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
if [[ ! -x node_modules/.bin/vite || ! -f node_modules/.package-lock.json || package-lock.json -nt node_modules/.package-lock.json ]]; then
  npm ci --no-fund --no-audit --ignore-scripts
fi
if [[ ! -f firebase/functions/node_modules/.package-lock.json || firebase/functions/package-lock.json -nt firebase/functions/node_modules/.package-lock.json ]]; then
  npm ci --prefix firebase/functions --no-fund --no-audit --ignore-scripts
fi
cd firebase
cli functions:list >/dev/null
if gcloud secrets versions list MIMUKO_ANTHROPIC_KEY --project="$project" --filter='state=ENABLED' --format='value(name)' --limit=1 2>/dev/null | grep -q .; then
  echo 'El secreto ya está configurado. No se sustituirá.'
else
  while true; do
    printf '%s\n' 'Abre el portapapeles del teclado y elige la clave completa de Mimuko (sk-ant-…).'
    IFS= read -rs -p 'Pega la clave y pulsa Intro. No se verá al pegarla. Ctrl+C cancela: ' key </dev/tty
    echo
    # Strip terminal paste delimiters, copied quotes and surrounding whitespace.
    key="${key//$'\033[200~'/}"
    key="${key//$'\033[201~'/}"
    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"
    if [[ "$key" == \"*\" || "$key" == \'*\' ]]; then key="${key:1:-1}"; fi
    if [[ -z "$key" ]]; then
      echo 'No ha llegado ningún texto. Mantén pulsado en la terminal y selecciona Pegar.'
    elif [[ "$key" == *activar-pasaporte.sh* || "$key" == git\ * ]]; then
      echo 'Has pegado el comando. Elige la entrada anterior del portapapeles.'
    elif [[ "$key" == *...* || "$key" == *…* || "$key" == *'***'* ]]; then
      echo 'La clave está enmascarada. Usa la copia original que guardaste al crearla.'
    elif [[ "$key" != sk-ant-* ]]; then
      echo 'Ese texto no empieza por sk-ant-. No se ha enviado.'
    elif [[ "$key" =~ [[:space:][:cntrl:]] || ${#key} -lt 30 || ${#key} -gt 512 ]]; then
      echo 'La clave parece incompleta o tiene espacios. Pega la clave entera en una línea.'
    else
      if printf '%s' "$key" | node functions/check-passport.mjs; then
        break
      else
        status=$?
        if [[ "$status" != 41 ]]; then exit "$status"; fi
      fi
    fi
    unset key
  done
  printf '%s' "$key" | cli functions:secrets:set MIMUKO_ANTHROPIC_KEY --data-file - --non-interactive
  unset key
fi
(cd .. && npm run build:clinic)
cli deploy --only functions:mimukoPassportVision,functions:mimukoPassportUsage
cli deploy --only hosting --config hosting.clinic.json
cli functions:list | grep -Ei 'mimukoPassport(Vision|Usage)'
echo 'Panel de Firebase Hosting: https://petloj-72431.web.app/admin'
