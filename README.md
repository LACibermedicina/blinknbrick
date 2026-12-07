# blinknbrick

Desktop web para montar figuras de blocos estilo LEGO: **BrickMaster** (editor 3D com passos, peças, desenho técnico, STL para impressão 3D, manual e relatório em PDF), grafo de montagem, agenda, amigos, comunidade com ranking e votos, chat com vídeo em grupo e o assistente **Brick** com IA.

Versão atual: veja [`VERSION`](VERSION).

## Arquitetura

| Serviço | Pasta | O que faz |
|---|---|---|
| `proxy` | `nginx/`, `frontend/` | nginx: serve o front estático, TLS (Let's Encrypt), CSP, limites de taxa e proxy para a API e a IA |
| `api` | `backend/` | FastAPI + Postgres: contas (RBAC), perfil/avatar, nuvem de projetos e agenda, amigos, comunidade, WebSocket do chat, tokens de vídeo da Agora.io, LGPD (exportar/apagar) |
| `ai` | `ai/` | Tradução da interface e o assistente Brick (API da Anthropic) |
| `db` | — | Postgres 16 |

O front não tem build: são arquivos estáticos em `frontend/`. Bibliotecas de terceiros (three.js e o SDK web da Agora) são baixadas por `scripts/vendor.sh` para `frontend/vendor/` (fora do git), com SHA-256 conferido em `vendor.lock`. Assim a CSP aceita scripts só do próprio site.

## Rodar localmente

Precisa de Docker com Compose.

```bash
make dev        # cria .env a partir do .env.example, baixa o vendor e sobe tudo em http://localhost
make logs
make down
```

Preencha no `.env` o que for usar: `ANTHROPIC_API_KEY` (tradução e Brick) e `AGORA_APP_ID` / `AGORA_APP_CERTIFICATE` (vídeo).

## Testes

```bash
make test       # pytest da API + node --test do front
```

Os testes de integração da API (`backend/tests/test_api.py`) precisam de Postgres em `DATABASE_URL` e de `pip install -r backend/requirements-dev.txt`; sem isso eles são pulados. O GitHub Actions (`.github/workflows/ci.yml`) roda tudo a cada push.

## Deploy (VPS)

1. Primeira vez, como root na VPS: `REPO_URL=… CERTBOT_EMAIL=… ADMIN_EMAIL=… bash scripts/setup-vps.sh` (Docker, firewall, `.env` com segredos gerados, certificado e renovação).
2. Atualizações: `make up` (ou `bash scripts/deploy.sh`) na VPS: puxa a `main`, baixa o vendor, sobe os containers e recarrega o nginx.

Depois do primeiro deploy, faça commit do `vendor.lock` gerado na VPS para fixar os hashes das bibliotecas.

## Vídeo (Agora.io)

A API emite um token RTC (AccessToken2) por sala em `GET /api/video/token?room=…`, válido por 1 hora e renovado pelo front. Áudio e vídeo vão direto entre o navegador e a Agora; nada é gravado. O canal na Agora é `bnb-<sala>`, e o `uid` é o id do usuário. Sem `AGORA_APP_CERTIFICATE`, o projeto Agora precisa estar em modo de teste (só App ID).

## Nuvem (projetos e agenda)

Projetos do BrickMaster e notas da Agenda ficam no navegador e são copiados para `/api/data/{projects,agenda}` da conta. Cada item tem `upd` (última alteração) e cada exclusão deixa uma lápide; a sincronização junta os dois lados item a item (`frontend/assets/sync.js`). Se outra conta entrar no mesmo navegador, o app pergunta se junta ou troca os dados.
