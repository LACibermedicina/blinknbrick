#!/usr/bin/env bash
# Atualização automática do blinknbrick (roda no servidor a cada 5 min pelo timer do systemd blinknbrick-auto.timer).
# 1. Confere se a main do GitHub mudou (sem chave: o repositório é público).
# 2. Só publica um commit cujo CI terminou com sucesso. Se o CI ainda está rodando, espera a próxima rodada; se falhou,
#    não publica e anota no log uma vez só.
# 3. Publica com o mesmo instalador de sempre (setup-vps.sh, sem reinstalar pacotes), e confere /api/health.
# 4. Se a nova versão não responder, volta ao commit anterior e publica de novo.
# Log: /var/log/blinknbrick-auto.log  ·  estado: /var/lib/blinknbrick-auto
# Rodar à mão (força a conferência agora):  bash /opt/blinknbrick/scripts/auto-update.sh
# Desligar: systemctl disable --now blinknbrick-auto.timer
set -uo pipefail
export HOME="${HOME:-/root}" PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO="${AUTO_REPO:-LACibermedicina/blinknbrick}"
LOG=/var/log/blinknbrick-auto.log STATE=/var/lib/blinknbrick-auto
mkdir -p "$STATE"
log(){ echo "$(date '+%Y-%m-%d %H:%M:%S') $*" | tee -a "$LOG"; }
# uma rodada por vez
exec 9>"$STATE/lock"; flock -n 9 || exit 0
# log curto: guarda as últimas 2000 linhas
[ -f "$LOG" ] && [ "$(wc -l <"$LOG")" -gt 4000 ] && { tail -n 2000 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"; }

G(){ git -c safe.directory='*' -C "$DIR" "$@"; }
G fetch -q origin main 2>>"$LOG" || { log "não consegui buscar a main no GitHub (rede?)"; exit 0; }
ATUAL="$(G rev-parse HEAD)" NOVO="$(G rev-parse origin/main)"
[ "$ATUAL" = "$NOVO" ] && exit 0
CURTO="${NOVO:0:7}"
# versão que já falhou ao subir (e foi desfeita) não é tentada de novo; publique outra ou rode atualizar.sh
[ "$(cat "$STATE/bloqueado" 2>/dev/null)" = "$NOVO" ] && [ -f "$STATE/desfeito" ] && exit 0

# situação do CI para o commit novo (API pública do GitHub)
CI="$(curl -fsS -m 20 -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/${REPO}/commits/${NOVO}/check-runs?per_page=50" 2>/dev/null)" || { log "${CURTO}: não consegui consultar o CI agora; tento de novo depois"; exit 0; }
TOTAL="$(grep -o '"status": *"[a-z_]*"' <<<"$CI" | wc -l)"
PENDENTE="$(grep -o '"status": *"[a-z_]*"' <<<"$CI" | grep -vc '"completed"')"
RUIM="$(grep -o '"conclusion": *"[a-z_]*"' <<<"$CI" | grep -Evc '"(success|skipped|neutral)"')"
if [ "$TOTAL" -eq 0 ] || [ "$PENDENTE" -gt 0 ]; then
  # commit recente sem CI registrado ainda, ou CI rodando: espera (até 1 h; depois publica mesmo sem CI)
  IDADE=$(( $(date +%s) - $(G log -1 --format=%ct "$NOVO") ))
  if [ "$IDADE" -lt 3600 ]; then exit 0; fi
  [ "$TOTAL" -eq 0 ] && log "${CURTO}: sem CI registrado há mais de 1 h; publicando assim mesmo"
fi
if [ "$RUIM" -gt 0 ]; then
  [ "$(cat "$STATE/bloqueado" 2>/dev/null)" = "$NOVO" ] || log "${CURTO}: CI falhou; esta versão NÃO será publicada (o site continua em ${ATUAL:0:7})"
  echo "$NOVO" >"$STATE/bloqueado"; exit 0
fi

VERSAO="$(G show "$NOVO:VERSION" 2>/dev/null | tr -d '[:space:]')"
log "${CURTO}: publicando v${VERSAO} (antes: ${ATUAL:0:7})"
publica(){ G reset -q --hard "$1" && DEPLOY_REF="$1" SKIP_APT=1 bash "$DIR/scripts/setup-vps.sh" >>"$LOG" 2>&1; }
saude(){ local p; p="$(grep -E '^APP_PORT=' "$DIR/.env" | cut -d= -f2)"
  for _ in $(seq 1 30); do curl -fsS -m 5 "http://127.0.0.1:${p}/api/health" 2>/dev/null | grep -q "\"version\": *\"$1\"" && return 0; sleep 5; done; return 1; }
if publica "$NOVO" && saude "$VERSAO"; then
  log "${CURTO}: v${VERSAO} no ar em https://blinknbrick.m3d.pro"; rm -f "$STATE/bloqueado" "$STATE/desfeito"; echo "$NOVO" >"$STATE/publicado"
else
  log "${CURTO}: a v${VERSAO} não respondeu; voltando para ${ATUAL:0:7}"
  echo "$NOVO" >"$STATE/bloqueado"; touch "$STATE/desfeito"
  if publica "$ATUAL"; then log "${ATUAL:0:7}: versão anterior restaurada"; else log "ERRO: falhou também ao restaurar ${ATUAL:0:7}; veja este log"; fi
fi
