#!/usr/bin/env bash
# Configuração inicial da VPS (Ubuntu/Debian). Rode como root, de qualquer pasta (o script baixa o repositório):
#   curl -fsSL https://raw.githubusercontent.com/LACibermedicina/blinknbrick/main/scripts/setup-vps.sh -o /tmp/setup-vps.sh
#   REBRICKABLE_API_KEY=... bash /tmp/setup-vps.sh        (ADMIN_EMAIL opcional: padrão = 1º ADMIN_EMAILS do APPET)
# Opcionais: CERTBOT_EMAIL (padrão: ADMIN_EMAIL), REPO_URL (padrão: o repositório público), APPET_ENV_FILE
# (padrão: /opt/appet/server/.env — de onde vêm as chaves compartilhadas com o APPET: Stripe/Mercado Pago, Agora, Anthropic).
# O servidor é compartilhado com o APPET: o blinknbrick roda numa porta livre acima de 1000 (só em 127.0.0.1)
# e é publicado pelo nginx/Caddy que já existe no servidor (scripts/host-proxy.sh), sem disputar as portas 80/443.
set -euo pipefail
trap 'echo "ERRO na linha ${LINENO} (comando: ${BASH_COMMAND}). Copie esta saída e envie." >&2' ERR
PROJETO_NOME="blinknbrick"
DOMAIN="blinknbrick.m3d.pro"
EXPECT_IP="${EXPECT_IP:-159.223.22.82}"
APP_DIR="/opt/${PROJETO_NOME}"
OWNER="${SUDO_USER:-root}"
REPO_URL="${REPO_URL:-https://github.com/LACibermedicina/blinknbrick.git}"
# .env do APPET (chaves compartilhadas): o informado, ou o primeiro encontrado nos lugares de costume
if [ -z "${APPET_ENV_FILE:-}" ]; then
  for f in /opt/appet/server/.env /opt/appet/.env /srv/appet/server/.env /var/www/appet/server/.env /root/appet/server/.env /home/*/appet/server/.env; do
    [ -f "$f" ] && grep -q '^STRIPE_SECRET_KEY=' "$f" && { APPET_ENV_FILE="$f"; break; }
  done
fi
APPET_ENV_FILE="${APPET_ENV_FILE:-/opt/appet/server/.env}"
[ -f "$APPET_ENV_FILE" ] && echo "==> Chaves do APPET em: ${APPET_ENV_FILE}" || echo "==> AVISO: .env do APPET não encontrado (use APPET_ENV_FILE=/caminho/.env)"
# reinstalação/atualização: reaproveita o que já está no .env do blinknbrick (e-mail do administrador, chave do Rebrickable)
ENV_ANTIGO="${APP_DIR:-/opt/blinknbrick}/.env"
if [ -f "$ENV_ANTIGO" ]; then
  for k in ADMIN_EMAIL REBRICKABLE_API_KEY; do
    if [ -z "${!k:-}" ]; then v="$(grep -E "^${k}=" "$ENV_ANTIGO" | tail -1 | cut -d= -f2- || true)"; [ -n "$v" ] && export "$k=$v"; fi
  done
fi
# sem ADMIN_EMAIL, usa o primeiro administrador do APPET
if [ -z "${ADMIN_EMAIL:-}" ] && [ -f "$APPET_ENV_FILE" ]; then
  ADMIN_EMAIL="$(grep -E '^ADMIN_EMAILS=' "$APPET_ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '"'"'"' ' | cut -d, -f1 || true)"
fi
# ainda sem e-mail: pergunta (se houver terminal)
if [ -z "${ADMIN_EMAIL:-}" ] && [ -r /dev/tty ]; then read -rp "E-mail do administrador do blinknbrick: " ADMIN_EMAIL < /dev/tty; fi
: "${ADMIN_EMAIL:?defina ADMIN_EMAIL (e-mail da conta de administrador do app)}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-$ADMIN_EMAIL}"
case "$ADMIN_EMAIL$CERTBOT_EMAIL" in *…*|*"..."*) echo "ERRO: troque … pelo seu e-mail de verdade." >&2; exit 1;; esac
echo "==> Administrador do app: ${ADMIN_EMAIL}"
[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo -E)." >&2; exit 1; }

echo "==> DNS: ${DOMAIN} deve apontar para ${EXPECT_IP}"
RESOLVED="$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}')"
[ "$RESOLVED" = "$EXPECT_IP" ] || { echo "ERRO: ${DOMAIN} resolve para '${RESOLVED:-nada}'. Crie o registro A e tente de novo." >&2; exit 1; }

echo "==> Pacotes e Docker"
export DEBIAN_FRONTEND=noninteractive
# SKIP_APT=1: atualização automática (os pacotes já estão instalados)
[ "${SKIP_APT:-0}" = 1 ] || { apt-get update -y && apt-get install -y ca-certificates curl git ufw openssl; }
if ! docker compose version >/dev/null 2>&1; then
  apt-get install -y docker.io docker-compose-v2 2>/dev/null || { curl -fsSL https://get.docker.com | sh; }
fi
systemctl enable --now docker
[ "$OWNER" = root ] || usermod -aG docker "$OWNER"

echo "==> Firewall (UFW)"
if ufw status 2>/dev/null | grep -q "^Status: active"; then
  # servidor compartilhado: não mexe nas regras existentes, só garante 80/443
  ufw allow 80/tcp >/dev/null || true; ufw allow 443/tcp >/dev/null || true
  echo "   UFW já ativo: regras mantidas (80/443 liberadas)"
else
  SSH_PORT="$( (sshd -T 2>/dev/null || true) | awk '/^port /{print $2; exit}')"; SSH_PORT="${SSH_PORT:-22}"
  echo "   SSH liberado ANTES de ativar (porta ${SSH_PORT})"
  ufw default deny incoming; ufw default allow outgoing
  ufw limit "${SSH_PORT}/tcp"; ufw allow 80/tcp; ufw allow 443/tcp
  ufw --force enable
fi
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
AI_MODEL=claude-haiku-5-5
ENV
  chown "$OWNER": .env
  echo "   -> .env criado (segredos do banco e do login gerados aqui)."
fi

# preenche uma chave do .env só se ela estiver vazia ou ausente (nunca sobrescreve o que já foi configurado)
put(){ local k="$1" v="$2"; [ -n "$v" ] || return 0
  if grep -qE "^${k}=.+" .env; then return 0; fi
  if grep -q "^${k}=" .env; then sed -i "/^${k}=$/d" .env; fi
  printf '%s=%s\n' "$k" "$v" >> .env; echo "   -> ${k} configurada"; }
# sync: deixa a chave com exatamente o valor informado (vazio = remove), sem mostrar o valor
sync(){ local k="$1" v="$2" atual; atual="$(grep -E "^${k}=" .env | tail -1 | cut -d= -f2- || true)"
  [ "$atual" = "$v" ] && return 0
  grep -vE "^${k}=" .env > .env.tmp || true; [ -n "$v" ] && printf '%s=%s\n' "$k" "$v" >> .env.tmp
  cat .env.tmp > .env; rm -f .env.tmp; echo "   -> ${k} atualizada (igual ao APPET)"; }
# .env de uma instalação anterior: completa o que faltar (sem trocar senhas que o banco já usa)
put DOMAIN "$DOMAIN"; put ALLOWED_ORIGIN "https://${DOMAIN}"; put APP_PORT "$APP_PORT_LIVRE"
put ADMIN_EMAIL "$ADMIN_EMAIL"; put CERTBOT_EMAIL "$CERTBOT_EMAIL"
put POSTGRES_PASSWORD "$(openssl rand -hex 24)"; put JWT_SECRET "$(openssl rand -hex 32)"
echo "==> Chaves"
put REBRICKABLE_API_KEY "${REBRICKABLE_API_KEY:-}"
if [ -f "$APPET_ENV_FILE" ]; then
  echo "   (copiando as chaves compartilhadas de ${APPET_ENV_FILE}: mesma configuração de pagamento do APPET)"
  lerapp(){ grep -E "^${1}=" "$APPET_ENV_FILE" | tail -1 | cut -d= -f2- | sed -e 's/^["'"'"']//' -e 's/["'"'"']$//' || true; }
  # pagamento: SEMPRE igual ao APPET (mesma conta Stripe/Mercado Pago, mesmas chaves, mesmos segredos de webhook).
  # Se o APPET trocar de chave (ex.: teste → produção), a próxima atualização traz a troca. Chave ausente lá: mantém a daqui.
  for k in PAYMENT_PROVIDER STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY STRIPE_PMC_TEST STRIPE_PMC_LIVE STRIPE_PAYMENT_METHOD_CONFIGURATION \
           STRIPE_WEBHOOK_SECRET STRIPE_CONNECT_WEBHOOK_SECRET MERCADOPAGO_ACCESS_TOKEN; do
    v="$(lerapp "$k")"; [ -n "$v" ] && sync "$k" "$v"
  done
  # demais chaves compartilhadas: só preenche o que falta (o blinknbrick pode ter as próprias)
  for k in AGORA_APP_ID AGORA_APP_CERTIFICATE ANTHROPIC_API_KEY; do put "$k" "$(lerapp "$k")"; done
  modo="$(grep -E '^STRIPE_SECRET_KEY=' .env | cut -d= -f2- | grep -oE '^(sk|rk)_(test|live)' || true)"
  echo "   Stripe: ${modo:-sem chave} · provedor: $(grep -E '^PAYMENT_PROVIDER=' .env | cut -d= -f2- || echo stripe)"
else
  echo "   AVISO: ${APPET_ENV_FILE} não encontrado; preencha STRIPE_* e as demais chaves em ${APP_DIR}/.env"
fi
chmod 600 .env; chown "$OWNER": .env   # o deploy roda como ${OWNER}

echo "==> Deploy (containers em 127.0.0.1:${APP_PORT_LIVRE})"
chown -R "$OWNER": "$APP_DIR"   # instalação anterior pode ter deixado arquivos do root (o git recusa repositório de outro dono)
git config --global --add safe.directory "$APP_DIR" 2>/dev/null || true
sudo -u "$OWNER" -H bash scripts/deploy.sh "${DEPLOY_REF:-origin/main}"

echo "==> Proxy reverso do servidor + HTTPS (mesmo nginx/Caddy do APPET)"
bash scripts/host-proxy.sh
echo "==> Atualização automática (a cada 5 min publica a main nova que passou no CI; AUTO_UPDATE=0 desliga)"
if [ "${AUTO_UPDATE:-1}" = 1 ]; then
  cat >/etc/systemd/system/blinknbrick-auto.service <<UNIT
[Unit]
Description=blinknbrick: publica automaticamente a main nova do GitHub (só com CI aprovado)
After=network-online.target docker.service
Wants=network-online.target
[Service]
Type=oneshot
ExecStart=/bin/bash ${APP_DIR}/scripts/auto-update.sh
TimeoutStartSec=1800
UNIT
  cat >/etc/systemd/system/blinknbrick-auto.timer <<UNIT
[Unit]
Description=blinknbrick: confere a main do GitHub a cada 5 minutos
[Timer]
OnBootSec=3min
OnUnitActiveSec=5min
RandomizedDelaySec=30
Persistent=true
[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload && systemctl enable --now blinknbrick-auto.timer >/dev/null
  echo "   ligada: systemctl status blinknbrick-auto.timer  ·  log: tail /var/log/blinknbrick-auto.log"
else
  systemctl disable --now blinknbrick-auto.timer 2>/dev/null || true; echo "   desligada (AUTO_UPDATE=0)"
fi
echo "==> Conferindo a versão publicada"
LOCAL="$(curl -fsS "http://127.0.0.1:$(grep -E '^APP_PORT=' .env | cut -d= -f2)/api/health" || true)"
PUBLICO="$(curl -fsS "https://${DOMAIN}/api/health" || curl -fsS "http://${DOMAIN}/api/health" || true)"
echo "   local:   ${LOCAL:-sem resposta}"; echo "   público: ${PUBLICO:-sem resposta}"
if [ -n "$LOCAL" ] && [ "$LOCAL" != "$PUBLICO" ]; then
  echo "AVISO: ${DOMAIN} ainda está servindo outra instalação. Veja: nginx -T | grep -n ${DOMAIN}  e  docker ps" >&2
fi
WH="$(curl -s -o /dev/null -w '%{http_code}' -X POST "https://${DOMAIN}/api/stripe/webhook" || true)"
echo "   POST /api/stripe/webhook -> HTTP ${WH} (400 = rota ok e segredo configurado; 503 = falta STRIPE_WEBHOOK_SECRET)"
for f in frontend/vendor/three/three.min.js frontend/vendor/leaflet/leaflet.js; do
  [ -s "$f" ] || echo "AVISO: $f não foi baixado (rode: bash scripts/vendor.sh). O app usa a vista reserva, mais simples." >&2
done
echo "Pronto: https://${DOMAIN}"
echo "Webhook do Stripe: o Stripe só entrega eventos na URL cadastrada. Com o whsec_ do APPET, a rota do blinknbrick já"
echo "aceita a assinatura; para recebê-los, acrescente https://${DOMAIN}/api/stripe/webhook como destino na mesma conta"
echo "(checkout.session.completed e checkout.session.async_payment_succeeded). Sem isso, os créditos entram pela"
echo "confirmação da sessão de pagamento no retorno do checkout (já implementado)."
