#!/usr/bin/env bash
# Configuração inicial da VPS (Ubuntu/Debian). Rode como root:
#   REPO_URL=git@github.com:SEU_USUARIO/blinknbrick.git CERTBOT_EMAIL=voce@exemplo.com \
#   ADMIN_EMAIL=voce@exemplo.com bash setup-vps.sh
# O servidor é compartilhado com o APPET: o blinknbrick roda numa porta livre acima de 1000 (só em 127.0.0.1)
# e é publicado pelo nginx/Caddy que já existe no servidor (scripts/host-proxy.sh), sem disputar as portas 80/443.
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
# A porta do blinknbrick é publicada só em 127.0.0.1 (não fica exposta na internet, com ou sem UFW).

echo "==> Árvore de diretórios e código em ${APP_DIR}"
mkdir -p "$APP_DIR"; chown "$OWNER": "$APP_DIR"
if [ ! -d "$APP_DIR/.git" ]; then sudo -u "$OWNER" -H git clone "$REPO_URL" "$APP_DIR"; fi
cd "$APP_DIR"

echo "==> Porta livre acima de 1000 para o blinknbrick"
livre(){ ! ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q .; }
APP_PORT_LIVRE="${APP_PORT:-}"
if [ -f .env ] && grep -q '^APP_PORT=' .env; then APP_PORT_LIVRE="$(grep '^APP_PORT=' .env | cut -d= -f2)"; fi
if [ -z "$APP_PORT_LIVRE" ]; then for p in $(seq 8090 8999); do livre "$p" && { APP_PORT_LIVRE=$p; break; }; done; fi
[ -n "$APP_PORT_LIVRE" ] && [ "$APP_PORT_LIVRE" -gt 1000 ] || { echo "ERRO: nenhuma porta livre entre 8090 e 8999." >&2; exit 1; }
echo "   -> APP_PORT=${APP_PORT_LIVRE}"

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
APP_PORT=${APP_PORT_LIVRE}
ANTHROPIC_API_KEY=
AI_MODEL=claude-haiku-5-5
ENV
  chown "$OWNER": .env
  echo "   -> Edite ${APP_DIR}/.env e preencha ANTHROPIC_API_KEY (tradução e avatar)."
fi
grep -q '^APP_PORT=' .env || echo "APP_PORT=${APP_PORT_LIVRE}" >> .env

echo "==> Deploy (containers em 127.0.0.1:${APP_PORT_LIVRE})"
sudo -u "$OWNER" -H bash scripts/deploy.sh

echo "==> Proxy reverso do servidor + HTTPS (mesmo nginx/Caddy do APPET)"
bash scripts/host-proxy.sh
echo "Pronto: https://${DOMAIN}"
