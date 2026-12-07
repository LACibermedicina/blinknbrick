#!/usr/bin/env bash
# Baixa as bibliotecas de terceiros servidas pelo próprio site (frontend/vendor, fora do git), para a CSP aceitar só 'self'.
# Chamado por scripts/deploy.sh e por `make dev`. Idempotente: só baixa o que falta.
#
# Integridade: vendor.lock guarda o SHA-256 de cada arquivo. Se o arquivo tem entrada no lock, o download precisa bater;
# se não tem, o hash é registrado no primeiro download (confiança no primeiro uso). Faça commit do vendor.lock para fixar.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && { set -a; . ./.env; set +a; }

THREE_VERSION="r128"
AGORA_SDK_VERSION="${AGORA_SDK_VERSION:-4.23.0}"
LEAFLET_VERSION="1.9.4"
LOCK="vendor.lock"
touch "$LOCK"

fetch() { # fetch <url> <destino> <obrigatório:1|0>
  local url="$1" dest="$2" required="$3" tmp sum want
  if [ -s "$dest" ]; then return 0; fi
  mkdir -p "$(dirname "$dest")"
  tmp="$(mktemp)"
  if ! curl -fsSL --retry 3 --max-time 120 -o "$tmp" "$url"; then
    rm -f "$tmp"
    if [ "$required" = 1 ]; then echo "ERRO: não consegui baixar $url" >&2; exit 1; fi
    echo "AVISO: não consegui baixar $url ($dest fica indisponível)" >&2; return 0
  fi
  sum="$(sha256sum "$tmp" | cut -d' ' -f1)"
  want="$(awk -v f="$dest" '$2==f{print $1}' "$LOCK")"
  if [ -n "$want" ] && [ "$want" != "$sum" ]; then
    rm -f "$tmp"; echo "ERRO: SHA-256 de $dest não confere com $LOCK (esperado $want, veio $sum)" >&2; exit 1
  fi
  [ -n "$want" ] || { echo "$sum  $dest" >> "$LOCK"; echo "vendor: registrado SHA-256 de $dest em $LOCK"; }
  chmod 644 "$tmp"; mv "$tmp" "$dest"
  echo "vendor: $dest"
}

fetch "https://cdnjs.cloudflare.com/ajax/libs/three.js/${THREE_VERSION}/three.min.js" \
      "frontend/vendor/three/three.min.js" 1
fetch "https://cdn.jsdelivr.net/npm/agora-rtc-sdk-ng@${AGORA_SDK_VERSION}/AgoraRTC_N-production.js" \
      "frontend/vendor/agora/AgoraRTC_N-production.js" 0
fetch "https://cdnjs.cloudflare.com/ajax/libs/leaflet/${LEAFLET_VERSION}/leaflet.min.js" \
      "frontend/vendor/leaflet/leaflet.js" 0
fetch "https://cdnjs.cloudflare.com/ajax/libs/leaflet/${LEAFLET_VERSION}/leaflet.min.css" \
      "frontend/vendor/leaflet/leaflet.css" 0
