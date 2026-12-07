#!/usr/bin/env bash
# Publica o blinknbrick pelo proxy reverso do servidor, no mesmo modelo do APPET (appet.m3d.pro):
# usa o nginx ou o Caddy que já está no servidor (ou instala o nginx) e pede o certificado HTTPS.
# O app fica só em 127.0.0.1:APP_PORT; nada do blinknbrick ocupa as portas 80/443.
# Uso (root): bash scripts/host-proxy.sh   (lê DOMAIN, APP_PORT e CERTBOT_EMAIL do .env)
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
: "${DOMAIN:?}" "${APP_PORT:?}"
[ "$(id -u)" = 0 ] || { echo "Rode como root." >&2; exit 1; }
ativo(){ systemctl is-active --quiet "$1" 2>/dev/null; }

if ativo nginx; then MODO=nginx
elif ativo caddy; then MODO=caddy
else
  DONO="$(ss -ltnpH '( sport = :80 or sport = :443 )' 2>/dev/null | head -1)"
  [ -z "$DONO" ] || { echo "ERRO: as portas 80/443 estão com outro programa que não é nginx nem Caddy: $DONO" >&2; exit 1; }
  echo "==> Nenhum proxy no servidor: instalando o nginx"
  apt-get update -qq && apt-get install -y -qq nginx; systemctl enable --now nginx; MODO=nginx
fi

if [ "$MODO" = nginx ]; then
  if [ -d /etc/nginx/sites-available ]; then CONF="/etc/nginx/sites-available/${DOMAIN}.conf"; LINK="/etc/nginx/sites-enabled/${DOMAIN}.conf"
  else CONF="/etc/nginx/conf.d/${DOMAIN}.conf"; LINK=""; fi
  if [ -f "$CONF" ]; then  # já existe (talvez com o bloco HTTPS do certbot): só acerta a porta
    sed -i -E "s#proxy_pass http://127\.0\.0\.1:[0-9]+;#proxy_pass http://127.0.0.1:${APP_PORT};#" "$CONF"
  else
  cat > "$CONF" <<NGX
# blinknbrick -> 127.0.0.1:${APP_PORT} (gerado por scripts/host-proxy.sh; o certbot acrescenta o bloco HTTPS)
map \$http_upgrade \$bnb_connection_upgrade { default upgrade; '' close; }
server {
  listen 80; listen [::]:80;
  server_name ${DOMAIN};
  client_max_body_size 12m;
  location / {
    proxy_pass http://127.0.0.1:${APP_PORT};
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection \$bnb_connection_upgrade;
    proxy_read_timeout 120s;
  }
}
NGX
  fi
  [ -z "$LINK" ] || ln -sf "$CONF" "$LINK"
  # outro vhost com o mesmo domínio (ex.: instalação antiga) "ganha" do nosso: desativa se for só do blinknbrick
  for f in $(grep -rlE "server_name[^;]*\b${DOMAIN//./\\.}\b" /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null || true); do
    real="$(readlink -f "$f")"; [ "$real" = "$CONF" ] && continue
    if grep -E "server_name" "$f" | grep -vqE "server_name[[:space:]]+${DOMAIN//./\\.}[[:space:]]*;"; then
      echo "AVISO: $f também declara ${DOMAIN} junto com outros domínios; ajuste à mão (proxy_pass deve ir para 127.0.0.1:${APP_PORT})." >&2
    else
      mkdir -p /etc/nginx/desativados-blinknbrick
      mv "$f" /etc/nginx/desativados-blinknbrick/; echo "   vhost antigo desativado: $f (movido para /etc/nginx/desativados-blinknbrick/)"
    fi
  done
  nginx -t && systemctl reload nginx
  if [ -d "/etc/letsencrypt/live/${DOMAIN}" ] && ! grep -q ssl_certificate "$CONF"; then
    certbot install --nginx --cert-name "$DOMAIN" --non-interactive --redirect || echo "AVISO: rode certbot --nginx -d ${DOMAIN}"
    nginx -t && systemctl reload nginx
  elif ! [ -d "/etc/letsencrypt/live/${DOMAIN}" ]; then
    command -v certbot >/dev/null || { apt-get update -qq && apt-get install -y -qq certbot python3-certbot-nginx; }
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect ${CERTBOT_EMAIL:+--email "$CERTBOT_EMAIL"} ${CERTBOT_EMAIL:---register-unsafely-without-email} \
      || echo "AVISO: não consegui o certificado agora (o DNS de ${DOMAIN} aponta para este servidor? a porta 80 está aberta?). Rode de novo depois."
  fi
  echo "nginx: ${CONF} -> 127.0.0.1:${APP_PORT}"
else
  CADDYFILE=/etc/caddy/Caddyfile
  if ! grep -q "^${DOMAIN} " "$CADDYFILE" 2>/dev/null; then
    printf '\n%s {\n  request_body { max_size 12MB }\n  reverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$APP_PORT" >> "$CADDYFILE"
  fi
  systemctl reload caddy
  echo "Caddy: ${DOMAIN} -> 127.0.0.1:${APP_PORT} (HTTPS automático)"
fi
