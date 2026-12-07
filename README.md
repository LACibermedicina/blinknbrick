# blinknbrick

Desktop web para montar figuras de blocos estilo LEGO: **BrickMaster** (editor 3D com passos, peças, desenho técnico, STL para impressão 3D, manual e relatório em PDF), grafo de montagem, agenda, amigos, comunidade com ranking e votos, chat com vídeo em grupo, o assistente **Brick** com IA, **Peças 3D** (base de peças customizadas e criador), **Rede 3D** (makers, impressores e pedidos de impressão com créditos), **📸 Importar por imagem** e **🏗️ Montagem** (composição interativa com o catálogo Rebrickable/LDraw).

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
- **Carteira**: livro-caixa em `credit_tx`; compra de pacotes com a **mesma integração do APPET** (appet.m3d.pro): mesma conta Stripe e mesmas variáveis (`PAYMENT_PROVIDER`, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_PMC_*`, `MERCADOPAGO_ACCESS_TOKEN`), Checkout Session em formulário embutido (`ui_mode: form`, API `2026-03-25.dahlia`, Checkout Studio `custom_embedded_web_0001`) aberto dentro do app com `js.stripe.com/dahlia/stripe.js`, ou link do Mercado Pago. Os créditos entram pelo webhook ou pela consulta da sessão ao confirmar (Pix e 3D Secure são conferidos depois), sem duplicar. Como a conta Stripe é a mesma do APPET, cada pagamento leva `metadata.app=blinknbrick` e só esses são creditados aqui; o APPET ignora os do blinknbrick (pedido desconhecido). O admin pode lançar créditos na aba Carteira (`POST /api/admin/credits`).

### Ativar o pagamento

1. Copie do segredo `APPET_ENV` (GitHub do APPET) para o `.env` do blinknbrick: `PAYMENT_PROVIDER`, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` e, se houver, `STRIPE_PMC_LIVE` e `MERCADOPAGO_ACCESS_TOKEN`.
2. No Stripe, em Workbench → Webhooks, crie um endpoint **novo** `https://blinknbrick.m3d.pro/api/stripe/webhook` com `checkout.session.completed` e `checkout.session.async_payment_succeeded`, e coloque o `whsec_…` dele em `STRIPE_WEBHOOK_SECRET`. Sem webhook também funciona (o app consulta a sessão), mas ele garante o crédito se a pessoa fechar o navegador.
3. Mercado Pago (se `PAYMENT_PROVIDER=mercadopago`): a notificação vai para `https://blinknbrick.m3d.pro/api/wallet/webhook/mercadopago` (enviada automaticamente em cada pagamento).
4. Testes com chave `sk_test_`: cartão `4242 4242 4242 4242` (aprovado), `4000 0025 0000 3155` (pede autenticação).

## Catálogo, 📸 Importar por imagem e 🏗️ Montagem

- **Catálogo** (`backend/catalog.py`): peças, categorias e cores do [Rebrickable](https://rebrickable.com) (CSV públicos, importados sozinhos na primeira inicialização e de novo em `POST /api/admin/catalog/import`; até lá vale um repertório inicial de ~40 peças básicas). As ~70 categorias são reunidas em grupos (tijolos, placas, azulejos, telhados, Technic, minifiguras…). Com `REBRICKABLE_API_KEY`, cada peça ganha a imagem oficial e os IDs no BrickLink, BrickOwl, LDraw e LEGO; sem a chave, os links usam o próprio código da peça.
- **Geometria 3D**: o servidor baixa o `.dat` da peça e os subarquivos na biblioteca [LDraw](https://www.ldraw.org) (CC BY 4.0), achata em triângulos (mm, Z para cima) e guarda (`GET /api/ldraw/<peça>.bin`). Se a LDraw não responder, tijolos, placas e azulejos são gerados pelo nome.
- **📸 Importar por imagem**: fotos de peças são reconhecidas pelo [Brickognize](https://brickognize.com); para cada candidato, links do Rebrickable, BrickLink, BrickOwl e LDraw, e as ações: ➕ guardar no repertório (com a cor), 🏗️ usar na Montagem, ⬇️ STL para imprimir, 💾 salvar na base de peças. Peça desconhecida: gerar a partir da foto (cartoon, relevo, litofania, silhueta ou medidas pela IA).
- **🏗️ Montagem**: paleta por grupos e categorias (busca, "só meu repertório"), placa de 32×32 pinos com empilhamento automático.
  - Colocar: arraste da paleta para a placa, ou clique na peça e depois na placa (repete até Esc).
  - Mover: clique para selecionar e arraste.
  - Vista: segure **Espaço** e mova o mouse para girar; roda para zoom; arrastar no vazio desloca.
  - Apagar: **Delete**/Backspace ou arraste até a 🗑️ lixeira.
  - Outros atalhos: **R** gira a peça, setas movem, Ctrl+Z desfaz.
  - Montagens salvas na conta, rascunho automático no navegador. Lista de peças com o que você tem e links de compra. Exporta `.ldr` (LDView, LeoCAD, BrickLink Studio), CSV no formato do Rebrickable e STL.
