# blinknbrick — instruções para desenvolvimento

## Propriedade intelectual (obrigatório)
Toda mudança deve seguir **docs/DIRETRIZES-PI.md**. Antes de implementar qualquer feature nova (tipo de peça, importador,
gerador de textura, exportação, integração), avalie se ela esbarra nessas diretrizes e proponha a alternativa mais segura
antes de escrever código. Resumo do que já está implementado e não pode regredir:

- **Sem malhas de peças comerciais.** Nenhum .stl/.obj/.step/.ldr que replique peça protegida é gerado, importado, guardado
  ou distribuído. Não há integração com bibliotecas de geometria de peças (ex.: LDraw) nem exportação .ldr.
- **Geometria só paramétrica e própria**: `frontend/assets/mesh.js` (`block` e demais tipos) a partir de entradas
  matemáticas, com folga, chanfro de base (pé de elefante), chanfros de 45° e retenção por nervuras próprias
  (estrela/lâmina) — nunca tubos ou disposições internas copiadas.
- **Catálogo externo (Rebrickable) = referência de planejamento.** O motor 3D recebe só o modelo neutro
  `{gridX, gridY, heightUnits, interfaceType}` (`backend/catalog.py → neutral`), nunca o código da peça.
- **Categorias protegidas bloqueadas** no back-end (`/api/catalog/parts/{n}/model` → 403; `/api/parts` recusa `ref`
  protegido) e na UI ("Referência Visual de Planejamento Virtual (Exportação 3D indisponível)").
- **API do Rebrickable só no servidor**, ≤ 1 req/s, cache de 90 dias; atribuição visível.
- **Marcas**: nada de nomes de fabricantes/franquias em classes, rotas, títulos, botões ou como adjetivo. Use
  "Sistema de Encaixe Padrão 8mm", "Bloco Paramétrico Customizado", "Peça Compatível".
- **Áreas separadas na UI**: 🗺️ Planejamento Virtual (referência externa) × 🛠️ Estúdio Paramétrico (geração 3D).
- **Personagens** com proporções próprias (avatar: cabeça grande com antena, corpo curto; sem pele amarela clássica).
- **Personagem a partir de foto** (`figure` em `mesh.js`): a foto é analisada só no navegador e nunca é enviada; a peça guarda
  só cores e estilo (`backend/market.py → clean_figure`, e o servidor recusa imagem nesse tipo). Consentimento obrigatório antes de abrir a foto.
- **Peças articuladas** (`frontend/assets/joint.js`, editor em `artedit.js`): articulações de pino de desenho próprio (lingueta/garfo,
  furo justo × furo com folga, pino impresso à parte); rotinas guardam só ângulos por junta (`backend/market.py → clean_articulated`).
- **Peça desenhada** (`shape` em `mesh.js`, editor `sketch.js`): contorno livre na grade de pivôs com a mesma estrutura própria do
  `block` (folga, chanfro de base, estrela/lâmina); nas montagens usa `shapeLite` (só o exterior), o STL usa a malha completa.
- **UGC**: aviso de responsabilidade antes de exportar/publicar (`UGC.ok`); `is_public`, `moderation_status`,
  `dmca_takedown_flag` em peças e projetos publicados; `POST /api/admin/takedown`.

## Erros e versão
- Nenhuma mensagem técnica ou chave chega ao usuário: 5xx e exceções passam por `backend/errlog.py` (segredos removidos),
  o usuário recebe só `E-<id>`; o administrador vê em 🔔 Erros do sistema (`/api/admin/errors`). No front, use `ERR.msg(x)`
  para mostrar erros (nunca `x.message` direto) e `ERR.user('texto')` para erros com mensagem para o usuário.
- A cada versão: atualize `VERSION`, `frontend/assets/changelog.json` (1º item = VERSION) e, se os textos jurídicos mudarem,
  `TERMS_VERSION` (backend/main.py) e `LEGAL.TERMS_V` (frontend/assets/legal.js) — os testes conferem.

## Testes
`make test` (pytest da API + `node --test tests/*.test.js`). O CI roda os testes da API com Postgres.
