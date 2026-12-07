#!/usr/bin/env bash
# Executado na VPS (pelo GitHub Actions ou manualmente). Idempotente.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "ERRO: .env ausente. Rode scripts/setup-vps.sh primeiro." >&2; exit 1; }
set -a; . ./.env; set +a

git fetch --prune origin main
git reset --hard "${1:-origin/main}"          # a VPS já tem a chave SSH do GitHub
export APP_VERSION="$(cat VERSION)"

mkdir -p runtime/certbot-www runtime/letsencrypt runtime/nginx
bash scripts/vendor.sh                       # three.js e SDK da Agora servidos localmente
if [ -f "runtime/letsencrypt/live/${DOMAIN}/fullchain.pem" ]; then MODE=https; else MODE=http; fi
sed "s/__DOMAIN__/${DOMAIN}/g" "nginx/site-${MODE}.conf" > runtime/nginx/default.conf

docker compose up -d --build --remove-orphans
docker compose exec -T proxy nginx -t && docker compose exec -T proxy nginx -s reload
docker image prune -f >/dev/null
docker compose ps
echo "blinknbrick v${APP_VERSION} no ar (${MODE}) -> ${DOMAIN}"
