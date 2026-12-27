# blinknbrick

Desktop web de engenharia paramétrica para blocos de montar compatíveis com o **Sistema de Encaixe Padrão 8mm** (passo 8 mm, pino Ø4,8 mm, altura 3,2 mm): **BrickMaster** (editor 3D com passos, desenho técnico, STL, manual e relatório em PDF), **🛠️ Estúdio Paramétrico** (Blocos Paramétricos Customizados, peças por medidas, desenho técnico e fotos), **🗺️ Planejamento Virtual** e **📸 Identificar por imagem** (referência externa via Rebrickable), **Rede 3D** (makers, impressores e pedidos com créditos), grafo de montagem, agenda, amigos, comunidade, chat com vídeo e o assistente **Brick**. Ferramenta independente, sem afiliação a fabricantes de brinquedos.

Versão atual: veja [`VERSION`](VERSION).

## Arquitetura

| Serviço | Pasta | O que faz |
|---|---|---|
| `proxy` | `nginx/`, `frontend/` | nginx interno: serve o front estático, CSP, limites de taxa e proxy para a API e a IA. Publicado só em `127.0.0.1:APP_PORT` (porta livre > 1000); o HTTPS fica no nginx/Caddy do servidor |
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

O servidor (159.223.22.82) é compartilhado com o APPET, que já usa as portas 80/443. Por isso o blinknbrick segue o mesmo modelo dele:
os containers ficam só em `127.0.0.1:APP_PORT` (uma porta livre acima de 1000, gravada no `.env`) e o nginx (ou Caddy) do servidor
publica `blinknbrick.m3d.pro` com HTTPS, encaminhando para essa porta.

1. Primeira vez, como root na VPS: `REPO_URL=… CERTBOT_EMAIL=… ADMIN_EMAIL=… bash scripts/setup-vps.sh`. Ele instala o Docker,
   escolhe a porta livre (8090–8999), cria o `.env` com segredos gerados, sobe os containers e roda `scripts/host-proxy.sh`
   (virtual host no nginx/Caddy existente + certificado).
2. Atualizações: **automáticas**. O setup liga o timer `blinknbrick-auto.timer`, que a cada 5 min roda `scripts/auto-update.sh`:
   se a `main` mudou e o CI daquele commit passou, publica a nova versão (instalador sem reinstalar pacotes) e confere
   `/api/health`. Se a versão nova não subir, volta sozinho para a anterior e não tenta de novo até outro commit.
   CI reprovado não é publicado. Log: `/var/log/blinknbrick-auto.log`. Forçar agora: `bash scripts/auto-update.sh`;
   à mão: `bash scripts/atualizar.sh`; desligar: `AUTO_UPDATE=0 bash scripts/atualizar.sh`.

Depois do primeiro deploy, faça commit do `vendor.lock` gerado na VPS para fixar os hashes das bibliotecas.

## Vídeo (Agora.io)

A API emite um token RTC (AccessToken2) por sala em `GET /api/video/token?room=…`, válido por 1 hora e renovado pelo front. Áudio e vídeo vão direto entre o navegador e a Agora; nada é gravado. O canal na Agora é `bnb-<sala>`, e o `uid` é o id do usuário. Sem `AGORA_APP_CERTIFICATE`, o projeto Agora precisa estar em modo de teste (só App ID).

## Nuvem (projetos e agenda)

Projetos do BrickMaster e notas da Agenda ficam no navegador e são copiados para `/api/data/{projects,agenda}` da conta. Cada item tem `upd` (última alteração) e cada exclusão deixa uma lápide; a sincronização junta os dois lados item a item (`frontend/assets/sync.js`). Se outra conta entrar no mesmo navegador, o app pergunta se junta ou troca os dados.

## 🛠️ Estúdio Paramétrico (geração 3D customizada)

Toda geometria é gerada por código paramétrico próprio no navegador (`frontend/assets/mesh.js`, malhas fechadas conferidas em `tests/mesh.test.js`):

- **Bloco Paramétrico Customizado** (`block`): entrada neutra `{gridX, gridY, heightUnits, interfaceType}` (pinos, liso ou rampa 45°).
  Só as medidas funcionais de encaixe são padrão; o resto é desenho para manufatura aditiva: folga configurável (0,05–0,3 mm),
  chanfro de base contra o pé de elefante, teto da cavidade com chanfros de 45° (sem suporte), topo dos pinos chanfrado e
  retenção por nervuras próprias (estrela diagonal entre 4 pinos ou lâmina entre 2), sem tubos.
- **Por medidas ou desenho técnico**: placa com furos e cantos arredondados, cilindro, bucha; a IA lê foto/scan do desenho (`POST /ai/drawing`) e o usuário revisa.
- **Fotos**: relevo, litofania, cartoon 3D (um degrau por cor, STL por cor em .zip) e silhueta.
- **STL enviado** (até 8 MB) e **acervo de fábrica** (desenhos do usuário: rampa 2×2 com janela e placa articulada 1×2 + 2×2 impressa já montada).

O servidor guarda só parâmetros e a imagem processada. Antes de exportar ou publicar, o usuário confirma que é o único responsável pela originalidade do que inseriu.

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

## 🗺️ Planejamento Virtual e 📸 Identificar por imagem (referência externa)

- **Catálogo de referência** (`backend/catalog.py`): peças, categorias e cores do [Rebrickable](https://rebrickable.com) (CSV públicos, importados na primeira
  inicialização; antes disso vale um repertório inicial), reunidos em grupos. Com `REBRICKABLE_API_KEY`, imagem oficial e IDs no BrickLink/BrickOwl,
  consultados só pelo servidor (≤ 1 req/s, cache de 90 dias). Nenhuma geometria de peça comercial é baixada ou distribuída.
- **Modelo neutro**: cada peça vira `{gridX, gridY, heightUnits, interfaceType}` sem o código da peça; tijolos, placas, azulejos e rampas 45° viram
  Peças Compatíveis no Estúdio. Formas sem equivalente paramétrico e **categorias protegidas** (figuras e acessórios, animais/criaturas,
  estampadas/adesivos/licenciadas) são só *Referência Visual de Planejamento Virtual (Exportação 3D indisponível)*, travadas no servidor e na interface.
- **📸 Identificar por imagem**: o [Brickognize](https://brickognize.com) reconhece a peça na foto; links do Rebrickable, BrickLink e BrickOwl;
  guardar no repertório, planejar, ou gerar a Peça Compatível no Estúdio. Peça desconhecida: criar uma nova a partir da foto.
- **🗺️ Planejamento Virtual**: paleta por grupos (busca, "só meu repertório"), placa de 32×32 pinos com empilhamento.
  Arraste da paleta (ou clique e clique na placa), clique para selecionar e arraste para mover, **Espaço** + mouse gira a vista,
  **Delete**/lixeira apagam, **R** gira, setas movem, Ctrl+Z desfaz. Lista de peças (CSV no formato do Rebrickable) e STL só das Peças Compatíveis.

## ⚖️ Sobre e Termos · 🔔 Erros do sistema
- **Sobre e Termos** (dock): versão do app, histórico de atualizações (`frontend/assets/changelog.json`), Termos de Uso,
  Privacidade (LGPD), Propriedade Intelectual, Uso Responsável e Segurança, Créditos e Pagamentos, Rede 3D, Denúncias e
  Limitação de Responsabilidade. O aceite é versionado e registrado na conta (`POST /api/me/terms`, entra na exportação).
  Contato exibido: `LEGAL_CONTACT` (padrão: `ADMIN_EMAIL`). **Os textos são um modelo: revise com um advogado.**
- **Erros**: o usuário vê só `Código do erro: E-<id>`. O detalhe (sem chaves/tokens/senhas) fica em `error_log` e aparece para
  o administrador no sino 🔔 da barra superior. Registros com mais de 180 dias são apagados.

## Propriedade intelectual

O projeto segue [docs/DIRETRIZES-PI.md](docs/DIRETRIZES-PI.md): interoperabilidade técnica, não cópia; catálogo externo só como referência;
trava de categorias protegidas; desenho próprio para impressão 3D; nomenclatura neutra; áreas separadas (Planejamento Virtual × Estúdio Paramétrico);
aviso de responsabilidade do usuário e moderação com Notice & Takedown (`is_public`, `moderation_status`, `dmca_takedown_flag`;
`POST /api/admin/takedown`). Novas features passam por essa avaliação antes do código (ver `CLAUDE.md`).
