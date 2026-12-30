#!/usr/bin/env bash
# Abre, actualiza o cierra el issue de datos que no se publicaron (lo usan los workflows
# "Datos desde ESPN" y "Planteles desde Promiedos").
#
# Uso: scripts/avisar-datos.sh "Título del issue" ARCHIVO
#   ARCHIVO existe              → hubo datos rechazados: se abre el issue o se actualiza el abierto
#   ARCHIVO.incompleto existe   → algo no se pudo bajar: no se toca el issue
#   ninguno                     → todo pasó la validación: se cierra el issue si estaba abierto
# Necesita GH_TOKEN. Si GitHub falla, avisa en la corrida y no la hace fallar.
set -u
titulo="$1"
informe="$2"
corrida="${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}"

if [ ! -f "$informe" ] && [ -f "$informe.incompleto" ]; then
  echo "Corrida incompleta: el issue \"$titulo\" queda como está."
  exit 0
fi

numero=$(TITULO="$titulo" gh issue list --state open --search "\"$titulo\" in:title" --json number,title \
  --jq "map(select(.title == env.TITULO)) | .[0].number // empty") || { echo "::warning::No se pudieron leer los issues"; exit 0; }

if [ -f "$informe" ]; then
  printf '\nÚltima corrida: %s\n' "$corrida" >> "$informe"
  if [ -n "$numero" ]; then
    gh issue edit "$numero" --body-file "$informe" || echo "::warning::No se pudo actualizar el issue #$numero"
  else
    gh issue create --title "$titulo" --body-file "$informe" || echo "::warning::No se pudo abrir el issue"
  fi
elif [ -n "$numero" ]; then
  gh issue close "$numero" --comment "Los datos volvieron a pasar la validación y ya se publican. Corrida: $corrida" || true
fi
exit 0
