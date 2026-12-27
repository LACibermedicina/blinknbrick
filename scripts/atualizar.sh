#!/usr/bin/env bash
# Atualiza o blinknbrick no servidor com um comando curto (bom para terminais web que cortam linhas longas):
#   bash /opt/blinknbrick/scripts/atualizar.sh
# Baixa a main, roda a instalação (que também liga a atualização automática a cada 5 min) (que reaproveita o .env existente: e-mail do administrador, chaves) e mostra a versão.
set -euo pipefail
export HOME="${HOME:-/root}"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
git -c safe.directory='*' -C "$DIR" fetch origin main
git -c safe.directory='*' -C "$DIR" reset --hard origin/main
rm -f /var/lib/blinknbrick-auto/bloqueado /var/lib/blinknbrick-auto/desfeito 2>/dev/null || true
exec bash "$DIR/scripts/setup-vps.sh"
