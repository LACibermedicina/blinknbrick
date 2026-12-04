#!/usr/bin/env bash
# Configuração inicial da VPS (Ubuntu/Debian). Rode como root:
#   REPO_URL=git@github.com:SEU_USUARIO/blinknbrick.git CERTBOT_EMAIL=voce@exemplo.com \
#   ADMIN_EMAIL=voce@exemplo.com bash setup-vps.sh
set -euo pipefail
PROJETO_NOME="blinknbrick"
DOMAIN="blinknbrick.m3d.pro"
EXPECT_IP="${EXPECT_IP:-159.223.22.82}"
APP_DIR="/opt/${PROJETO_NOME}"
OWNER="${SUDO_USER:-root}"
: "${REPO_URL:?defina REPO_URL}" "${CERTBOT_EMAIL:?defina CERTBOT_EMAIL}" "${ADMIN_EMAIL:?defina ADMIN_EMAIL}"
[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo -E)." >&2; exit 1; }

echo "==> DNS: ${DOMAIN} deve apontar para ${EXPECT_IP}"
RESOLVED="$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}')"
[ "$RESOLVED" = "$EXPECT_IP" ] || { echo "ERRO: ${DOMAIN} resolve para '${RESOLVED:-nada}'. Crie o registro A e tente de novo." >&2; exit 1; }

echo "==> Pacotes e Docker"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y && apt-get install -y ca-certificates curl git ufw openssl
if ! docker compose version >/dev/null 2>&1; then
  apt-get install -y docker.io docker-compose-v2 2>/dev/null || { curl -fsSL https://get.docker.com | sh; }
fi
systemctl enable --now docker
[ "$OWNER" = root ] || usermod -aG docker "$OWNER"

echo "==> Firewall (UFW) — SSH liberado ANTES de ativar"
SSH_PORT="$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}')"; SSH_PORT="${SSH_PORT:-22}"
ufw default deny incoming; ufw default allow outgoing
ufw limit "${SSH_PORT}/tcp"; ufw allow 80/tcp; ufw allow 443/tcp
ufw --force enable
# Atenção: portas publicadas pelo Docker ignoram o UFW. Só o proxy publica portas (80/443).

echo "==> Árvore de diretórios e código em ${APP_DIR}"
mkdir -p "$APP_DIR"; chown "$OWNER": "$APP_DIR"
if [ ! -d "$APP_DIR/.git" ]; then sudo -u "$OWNER" -H git clone "$REPO_URL" "$APP_DIR"; fi
cd "$APP_DIR"

echo "==> .env (segredos gerados localmente, nunca versionados)"
if [ ! -f .env ]; then
  umask 077
  cat > .env <<ENV
DOMAIN=${DOMAIN}
ALLOWED_ORIGIN=https://${DOMAIN}
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
ADMIN_EMAIL=${ADMIN_EMAIL}
CERTBOT_EMAIL=${CERTBOT_EMAIL}
ANTHROPIC_API_KEY=
AI_MODEL=claude-haiku-5-5
ENV
  chown "$OWNER": .env
  echo "   -> Edite ${APP_DIR}/.env e preencha ANTHROPIC_API_KEY (tradução e avatar)."
fi

echo "==> Primeiro deploy em HTTP (necessário para o desafio do Let's Encrypt)"
sudo -u "$OWNER" -H bash scripts/deploy.sh

if [ ! -f "runtime/letsencrypt/live/${DOMAIN}/fullchain.pem" ]; then
  echo "==> Certificado Let's Encrypt"
  docker compose run --rm -T --entrypoint certbot certbot certonly --webroot -w /var/www/certbot \
    -d "$DOMAIN" --email "$CERTBOT_EMAIL" --agree-tos --no-eff-email --non-interactive
  sudo -u "$OWNER" -H bash scripts/deploy.sh          # troca para a config HTTPS
fi

echo "==> Renovação automática"
cat > /etc/cron.d/blinknbrick-certbot <<CRON
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
17 3 * * * root cd ${APP_DIR} && docker compose run --rm -T --entrypoint certbot certbot renew --quiet && docker compose exec -T proxy nginx -s reload
CRON
echo "Pronto: https://${DOMAIN}"
