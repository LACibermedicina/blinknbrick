# blinknbrick

Desktop web para montar figuras de blocos estilo LEGO: **BrickMaster** (editor 3D com passos, peças, desenho técnico, STL para impressão 3D, manual e relatório em PDF), grafo de montagem, agenda, amigos, comunidade com ranking e votos, chat com vídeo em grupo, o assistente **Brick** com IA, **Peças 3D** (base de peças customizadas e criador) e **Rede 3D** (makers, impressores e pedidos de impressão com créditos).

Versão atual: veja [`VERSION`](VERSION).

## Arquitetura

| Serviço | Pasta | O que faz |
|---|---|---|
| `proxy` | `nginx/`, `frontend/` | nginx: serve o front estático, TLS (Let's Encrypt), CSP, limites de taxa e proxy para a API e a IA |
| `api` | `backend/` | FastAPI + Postgres: contas (RBAC), perfil/avatar, nuvem de projetos e agenda, amigos, comunidade, WebSocket do chat, tokens de vídeo da Agora.io, Rede 3D (`market.py`), LGPD (exportar/apagar) |
| `ai` | `ai/` | Tradução da interface, o assistente Brick e a leitura de desenhos técnicos (API da Anthropic) |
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

## Peças 3D

Base de peças customizadas, com malhas geradas no navegador (`frontend/assets/mesh.js`, sem dependências; malhas fechadas, conferidas em `tests/mesh.test.js`):

- **Desenho técnico**: placa com furos e cantos arredondados, cilindro, bucha e bloco fora do acervo, por medidas digitadas ou lidas de uma foto/scan do desenho pela IA (`POST /ai/drawing`, que o usuário revisa antes de salvar).
- **Fotos**: relevo, litofania, cartoon 3D (cores reduzidas, contorno e um degrau por cor, com STL por cor em .zip para multicor) e silhueta extrudada.
- **STL enviado** (até 8 MB).
- **Acervo de fábrica** (semeado na inicialização, ajustável e copiável): *Telhado 2×2 com janela* e *Placa com dobradiça 1×2 + 2×2* (print-in-place), modelados por sólidos construtivos (CSG).

O servidor guarda só os parâmetros e a imagem já processada (pequena); o STL é gerado na hora de baixar. Peças públicas exigem o perfil de maker.

## Rede 3D (makers, impressores e pedidos)

- **Cadastro**: maker (publica peças) e/ou impressor (impressoras com modelo, tecnologia, volume e materiais). O endereço e a coordenada exata ficam só no cadastro; os outros veem a cidade e uma posição aproximada (~1 km), e a distância é calculada a partir dela. O endereço de entrega é combinado na conversa do pedido.
- **Mapa**: impressoras mais próximas (Leaflet + OpenStreetMap, servidos de `/vendor`; sem a biblioteca, um esquema simples).
- **Pedido**: solicitado → orçado (créditos e prazo) → aceito (créditos reservados do solicitante) → imprimindo → pronto → entregue. Cancelamentos devolvem os créditos.
- **Entrega por QR**: quem recebe mostra o QR Code do pedido (`frontend/assets/qr.js`); o impressor lê pela câmera (navegadores com `BarcodeDetector`), pelo app de câmera do celular (o link abre o app e confirma) ou digitando o código. A leitura libera os créditos para o impressor. Dez tentativas erradas bloqueiam o código.
- **Carteira**: livro-caixa em `credit_tx`; compra de pacotes pelo Stripe Checkout (`STRIPE_SECRET_KEY`; créditos entram pelo webhook `/api/stripe/webhook` ou na volta do pagamento, sem duplicar). O admin pode lançar créditos na aba Carteira (`POST /api/admin/credits`).
