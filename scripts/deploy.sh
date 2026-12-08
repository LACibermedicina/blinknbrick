#!/usr/bin/env bash
# Executado na VPS (pelo GitHub Actions ou manualmente). Idempotente.
# O blinknbrick roda em 127.0.0.1:APP_PORT (porta livre > 1000); o HTTPS fica no nginx/Caddy do servidor (scripts/host-proxy.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "ERRO: .env ausente. Rode scripts/setup-vps.sh primeiro." >&2; exit 1; }
set -a; . ./.env; set +a
DOMAIN="${DOMAIN:-blinknbrick.m3d.pro}"
: "${APP_PORT:?defina APP_PORT no .env (porta livre acima de 1000; o setup-vps.sh escolhe uma)}"
[ "$APP_PORT" -gt 1000 ] || { echo "ERRO: APP_PORT precisa ser maior que 1000." >&2; exit 1; }

git fetch --prune origin main
git reset --hard "${1:-origin/main}"          # a VPS já tem a chave SSH do GitHub
export APP_VERSION="$(cat VERSION)"

mkdir -p runtime/nginx
bash scripts/vendor.sh                       # three.js, SDK da Agora e Leaflet servidos localmente
sed "s/__DOMAIN__/${DOMAIN}/g" nginx/site.conf > runtime/nginx/default.conf

docker compose up -d --build --remove-orphans
docker compose exec -T proxy nginx -t && docker compose exec -T proxy nginx -s reload
docker image prune -f >/dev/null
docker compose ps
curl -fsS -o /dev/null "http://127.0.0.1:${APP_PORT}/" && echo "ok: http://127.0.0.1:${APP_PORT} respondendo"
echo "blinknbrick v${APP_VERSION} no ar -> https://${DOMAIN} (porta interna ${APP_PORT})"
