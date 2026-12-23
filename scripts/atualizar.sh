#!/usr/bin/env bash
# Atualiza o blinknbrick no servidor com um comando curto (bom para terminais web que cortam linhas longas):
#   bash /opt/blinknbrick/scripts/atualizar.sh
# Baixa a main, roda a instalação (que reaproveita o .env existente: e-mail do administrador, chaves) e mostra a versão.
set -euo pipefail
export HOME="${HOME:-/root}"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
git -c safe.directory='*' -C "$DIR" fetch origin main
git -c safe.directory='*' -C "$DIR" reset --hard origin/main
exec bash "$DIR/scripts/setup-vps.sh"
