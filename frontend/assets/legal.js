'use strict';
/* ⚖️ Sobre e Termos: versão do app, histórico de atualizações e os textos jurídicos.
   O aceite é versionado (LEGAL.TERMS_V, igual a TERMS_VERSION em backend/main.py): pedido na 1ª visita e a cada mudança,
   guardado no navegador e, com conta, registrado no servidor (POST /api/me/terms).
   Depende de app.js (api, LS, esc, $, $$, openWin, MODULES, applyLang) em tempo de execução. */
const LEGAL={TERMS_V:'2026-12-25',info:null,log:null,
 async load(){if(!this.info)this.info=await fetch('/api/legal').then(r=>r.ok?r.json():null).catch(()=>null);
  if(!this.log)this.log=await fetch('assets/changelog.json').then(r=>r.json()).catch(()=>[]);return this},
 contact(){return this.info&&this.info.contact?`<a href="mailto:${esc(this.info.contact)}" class="no-tr">${esc(this.info.contact)}</a>`:'o canal de contato indicado na página do projeto'},
 accepted(){return LS.get('terms')===this.TERMS_V},
 async record(){if(!LS.get('token')||!this.accepted())return;
  try{await api('/api/me/terms',{method:'POST',body:JSON.stringify({version:this.TERMS_V})})}catch{}}};

/* ---------- textos (a versão em português é a que vale; traduções automáticas são só para conveniência) ---------- */
const LEGAL_DOCS=()=>[
 ['termos','📜 Termos de Uso',`
 <p class="hint">Vigência: <b class="no-tr">${LEGAL.TERMS_V}</b>. Ao usar o blinknbrick você concorda com estes Termos e com a Política de Privacidade.</p>
 <h4>1. O que é o blinknbrick</h4>
 <p>Ferramenta on-line de planejamento, desenho paramétrico e organização de modelos de blocos de montar do <b>Sistema de Encaixe Padrão 8mm</b>, com recursos de comunidade e uma rede de impressão 3D entre usuários. O serviço está em <b>fase de testes (alpha)</b>: pode mudar, falhar, perder dados ou ficar fora do ar, e é oferecido <b>“no estado em que se encontra”</b>.</p>
 <h4>2. Conta e idade</h4>
 <p>Para criar conta você declara ter <b>18 anos ou mais</b> ou usar com <b>autorização e supervisão de pai, mãe ou responsável legal</b>, que responde pelos atos do menor. Compras de créditos e o cadastro como impressor são permitidos só a maiores de 18 anos. Você é responsável por manter a senha em sigilo e por tudo o que for feito com a sua conta.</p>
 <h4>3. Uso permitido</h4>
 <p>É proibido usar o serviço para: violar direitos de terceiros (autorais, de marca, de desenho industrial, de imagem); publicar conteúdo ilegal, ofensivo, discriminatório, sexual envolvendo menores ou que incentive violência; fabricar armas, peças de armas ou objetos destinados a causar dano; criar personagens a partir de fotos de pessoas sem a autorização delas (ou do responsável, no caso de menores) ou para ridicularizar, assediar ou enganar; enganar outros usuários ou fraudar pagamentos e créditos; tentar invadir, sobrecarregar ou extrair dados do sistema de forma automatizada.</p>
 <h4>4. Conteúdo do usuário</h4>
 <p>Projetos, peças, imagens, textos e mensagens que você cria continuam seus. Ao publicar algo como público, você concede ao blinknbrick uma licença gratuita, não exclusiva e revogável (ao despublicar) para exibir e distribuir esse conteúdo dentro da plataforma. <b>Você é o único responsável</b> pela originalidade e pelos direitos sobre o que insere, exporta ou publica.</p>
 <h4>5. Moderação</h4>
 <p>Podemos ocultar ou retirar conteúdo e suspender contas que violem estes Termos ou a lei, inclusive após notificação de terceiros (ver “Denúncias”). Sempre que possível, o autor é avisado e pode contestar.</p>
 <h4>6. Alterações</h4>
 <p>Quando estes Termos mudarem, a nova versão será mostrada e o uso continuado dependerá de novo aceite. O histórico de versões do app fica em “Atualizações”.</p>
 <h4>7. Lei aplicável</h4>
 <p>Aplicam-se as leis da República Federativa do Brasil, inclusive o Código de Defesa do Consumidor (Lei 8.078/1990), o Marco Civil da Internet (Lei 12.965/2014) e a LGPD (Lei 13.709/2018). Fica eleito o foro do domicílio do consumidor.</p>`],
 ['privacidade','🔒 Privacidade (LGPD)',`
 <h4>Dados que tratamos e por quê</h4>
 <ul><li><b>Conta</b>: e-mail e senha (guardada só como hash Argon2) — para autenticação (execução de contrato, art. 7º, V).</li>
 <li><b>Projetos, notas, peças, montagens e perfil/avatar</b> que você salva na nuvem — para oferecer o serviço.</li>
 <li><b>Comunidade</b>: projetos publicados, votos, amigos, mensagens do chat (o chat não é armazenado no servidor; circula em tempo real).</li>
 <li><b>Rede 3D</b>: dados de maker/impressor, modelo da impressora e <b>endereço</b>. O endereço exato é guardado para a operação, <b>nunca é mostrado</b> a outros usuários; o mapa exibe só uma posição aproximada.</li>
 <li><b>Personagem a partir de foto</b>: a foto é analisada <b>só no seu navegador</b> e <b>não é enviada nem guardada</b>. A peça leva apenas as cores e o estilo escolhidos (sem rosto, medidas ou dados biométricos). Use só fotos suas ou de quem autorizou; de menores de 18 anos, com autorização do responsável.</li>
 <li><b>Créditos e pagamentos</b>: histórico de créditos. Dados de cartão são digitados diretamente no provedor de pagamento e <b>não passam nem ficam</b> no blinknbrick.</li>
 <li><b>Registros técnicos</b>: endereço IP e data/hora de acesso, guardados por 6 meses (Marco Civil, art. 15), e o registro do seu aceite destes Termos (versão e data). Quando algo falha, gravamos um registro técnico do erro (sem senhas nem chaves), vinculado à sua conta se você estiver logado, por até 6 meses, só para corrigir o problema.</li></ul>
 <h4>Com quem compartilhamos (operadores)</h4>
 <p>Só o necessário para cada função: provedor de hospedagem (servidor em nuvem); <b>Stripe</b> e <b>Mercado Pago</b> (pagamentos); <b>Agora.io</b> (vídeo, quando você entra numa chamada); <b>Anthropic</b> (assistente Brick, tradução e leitura de desenhos — só o texto ou a imagem que você envia); serviço de reconhecimento de imagem de peças (só a foto enviada em “Identificar por imagem”); <b>OpenStreetMap</b> (o seu navegador baixa os blocos do mapa). Alguns desses provedores ficam fora do Brasil; a transferência ocorre para executar o serviço que você pediu (art. 33, IX). Não vendemos dados pessoais nem os usamos para publicidade.</p>
 <h4>Seus direitos</h4>
 <p>Em 🔐 Conta você pode <b>exportar</b> todos os seus dados (portabilidade) e <b>excluir</b> a conta (eliminação) a qualquer momento. Para confirmação, correção, informação sobre compartilhamento ou revogação do consentimento, escreva para ${LEGAL.contact()}. Registros financeiros e de pedidos podem ser mantidos pelo prazo exigido por lei mesmo após a exclusão.</p>
 <h4>Armazenamento no navegador</h4>
 <p>Usamos o armazenamento local do navegador (não cookies de rastreamento) para guardar sessão, preferências e projetos offline.</p>
 <h4>Segurança</h4>
 <p>Conexão HTTPS, senhas com hash, política de segurança de conteúdo, chaves de serviços só no servidor. Nenhum sistema é 100% seguro; em caso de incidente relevante, avisaremos os afetados e a ANPD conforme a lei.</p>`],
 ['pi','🧩 Propriedade Intelectual',`
 <p>O blinknbrick é uma <b>ferramenta neutra de engenharia paramétrica</b>. As peças são geradas por funções matemáticas próprias a partir de medidas funcionais de domínio público do sistema de encaixe de 8&nbsp;mm (passo, diâmetro de pino, altura de placa), com soluções de projeto próprias (folga, chanfro de base, chanfros de 45°, nervuras internas próprias).</p>
 <ul><li>A plataforma <b>não distribui, importa nem gera</b> malhas 3D que reproduzam peças comerciais protegidas.</li>
 <li>Catálogos externos (Rebrickable, BrickLink, BrickOwl) são usados <b>só como referência de planejamento</b>, com atribuição; imagens e dados pertencem aos seus titulares. Categorias protegidas (figuras, cabeças, acessórios de personagens, peças estampadas, adesivos) aparecem só como “Referência Visual de Planejamento Virtual (Exportação 3D indisponível)”.</li>
 <li>O blinknbrick <b>não é afiliado, patrocinado nem endossado</b> por nenhum fabricante de brinquedos de blocos de montar. Marcas de terceiros eventualmente citadas por usuários pertencem aos seus titulares.</li>
 <li>“Compatível” indica apenas encaixe mecânico com o padrão de 8&nbsp;mm, não origem, qualidade ou licença de qualquer fabricante.</li>
 <li>Não use logotipos, personagens, estampas ou desenhos de terceiros sem autorização. O blinknbrick não verifica previamente o conteúdo dos usuários.</li></ul>
 <p class="hint">Código do blinknbrick: os autores detêm os direitos do código e do desenho do app e dos personagens próprios (avatar Brick). Bibliotecas de terceiros seguem as próprias licenças.</p>`],
 ['seguranca','⚠️ Uso Responsável e Segurança',`
 <h4>Peças pequenas</h4>
 <p class="warnbox"><b>ATENÇÃO: risco de asfixia.</b> Contém ou permite produzir peças pequenas. <b>Não é adequado para menores de 3 anos.</b> Peças impressas em casa não passaram pelos ensaios de segurança de brinquedos (ex.: certificação do INMETRO) e não devem ser dadas a crianças pequenas sem supervisão.</p>
 <h4>Impressão 3D</h4>
 <ul><li>Os modelos são <b>estimativas digitais</b>. Encaixe, resistência e acabamento dependem da impressora, do material, da calibração e de quem imprime; teste antes de produzir em quantidade.</li>
 <li>Peças impressas podem ter <b>bordas cortantes, rebarbas e lascas</b>; lixe e inspecione. Não use em aplicações estruturais, que sustentem pessoas, em contato com alimentos, em equipamentos médicos ou de segurança.</li>
 <li>Siga as instruções do fabricante da impressora e do filamento/resina: ventilação, temperatura, luvas e descarte. Resinas são irritantes; bicos e mesas aquecidas causam queimaduras.</li>
 <li>Não deixe a impressora funcionando sem supervisão.</li></ul>
 <h4>Ferramentas automáticas</h4>
 <p>O reconhecimento de peças por foto, a leitura de desenhos técnicos e o assistente Brick usam IA e <b>podem errar</b>. Confira medidas e respostas antes de usá-las. As respostas do assistente não são orientação profissional.</p>
 <h4>Convivência</h4>
 <p>Seja respeitoso na Comunidade e no vídeo. Não compartilhe dados pessoais (endereço, telefone, documentos) em mensagens públicas. Encontros para entrega de peças são combinados entre os usuários, sob responsabilidade deles: prefira locais públicos e, para menores, a presença de um responsável.</p>`],
 ['pagamentos','💳 Créditos e Pagamentos',`
 <ul><li>Créditos são uma unidade interna para pagar impressões na Rede 3D. <b>Não são moeda</b>, não rendem juros e só podem ser usados dentro da plataforma.</li>
 <li>O pagamento é processado pelo Stripe ou pelo Mercado Pago; o blinknbrick não recebe nem guarda dados de cartão.</li>
 <li><b>Direito de arrependimento</b>: você pode desistir da compra de créditos em até <b>7 dias</b> (CDC, art. 49) e receber de volta o valor dos créditos <b>não utilizados</b>. Peça pelo contato ${LEGAL.contact()}.</li>
 <li>Ao aceitar um orçamento, os créditos ficam <b>reservados</b>. Eles só passam ao impressor quando você mostra o QR de entrega; se o pedido for recusado ou cancelado antes da produção, voltam para a sua carteira.</li>
 <li>Créditos obtidos por fraude, estorno indevido ou erro do sistema podem ser cancelados.</li></ul>`],
 ['rede','🖨️ Rede 3D (makers e impressores)',`
 <ul><li>O blinknbrick <b>aproxima</b> quem precisa de uma peça e quem imprime. O blinknbrick <b>não fabrica, não vende e não transporta</b> as peças, e não é parte do acordo entre os usuários.</li>
 <li>O <b>impressor</b> é responsável pela qualidade, segurança, prazo e entrega do que produz, e por cumprir as obrigações legais e fiscais da sua atividade.</li>
 <li>O <b>solicitante</b> é responsável por ter os direitos sobre o modelo enviado e por só mostrar o QR de entrega quando receber a peça. <b>Mostrar o QR confirma o recebimento</b> e libera os créditos ao impressor.</li>
 <li>O impressor pode recusar pedidos que pareçam violar direitos de terceiros, a lei ou estes Termos (ex.: armas, réplicas de peças protegidas).</li>
 <li>Divergências devem primeiro ser tratadas pelas mensagens do pedido; a equipe pode mediar pelo contato ${LEGAL.contact()}, sem obrigação de resultado.</li></ul>`],
 ['denuncias','🚩 Denúncias e Retirada',`
 <p>Se algum conteúdo viola seus direitos (autorais, de marca, de imagem) ou a lei, envie para ${LEGAL.contact()}: (1) seu nome e contato; (2) o link ou a identificação do conteúdo; (3) qual direito é violado e prova de titularidade; (4) declaração de boa-fé de que as informações são verdadeiras.</p>
 <p>Após análise, o conteúdo pode ser retirado do acesso público (Notice &amp; Takedown). O autor é avisado e pode apresentar contranotificação. Atendemos ordens judiciais nos termos do Marco Civil da Internet (art. 19 e 21). Denúncias falsas ou de má-fé podem gerar responsabilidade de quem as fizer.</p>`],
 ['responsabilidade','🛡️ Limitação de Responsabilidade',`
 <p>Na <b>máxima extensão permitida pela lei</b>, o blinknbrick e os seus autores, mantenedores e colaboradores <b>não respondem</b> por:</p>
 <ul><li>conteúdo, modelos, projetos e mensagens criados, publicados, exportados ou impressos por usuários;</li>
 <li>danos causados por peças impressas, pelo uso de impressoras 3D e materiais, ou por uso em desacordo com os avisos de segurança;</li>
 <li>negócios, entregas e encontros entre usuários da Rede 3D;</li>
 <li>erros de ferramentas automáticas (reconhecimento por imagem, desenho técnico, assistente), de medidas ou de compatibilidade de encaixe;</li>
 <li>interrupções, perda de dados não sincronizados e falhas de serviços de terceiros (pagamento, vídeo, IA, mapas, catálogos).</li></ul>
 <p>Nada nestes Termos afasta direitos que a lei garante ao consumidor e que não podem ser renunciados. Recomendamos guardar cópias dos seus projetos (exportar dados em 🔐 Conta).</p>`]];

/* ---------- janela ⚖️ Sobre e Termos ---------- */
function legalMod(el){let tab=el.__tab||'sobre';
 const tabs=()=>[['sobre','ℹ️ Sobre'],['log','🆕 Atualizações'],...LEGAL_DOCS().map(d=>[d[0],d[1]])];
 const body=()=>{if(tab==='sobre'){const i=LEGAL.info||{},v=i.version||(LEGAL.log[0]||{}).version||'?';
   return `<p><b class="no-tr">blinknbrick</b> — estúdio de blocos do Sistema de Encaixe Padrão 8mm.</p>
   <p>Versão <b class="no-tr">${esc(v)}</b> · Termos vigentes de <b class="no-tr">${LEGAL.TERMS_V}</b>${LEGAL.accepted()?' · ✅ aceitos neste navegador':''}</p>
   <p class="hint">Fase alpha: recursos podem mudar e ainda há falhas. Guarde cópias dos seus projetos.</p>
   <p>Contato (LGPD, denúncias, reembolsos): ${LEGAL.contact()}</p>
   <p class="hint">Dados de catálogo: <a href="https://rebrickable.com" target="_blank" rel="noopener" class="no-tr">Rebrickable</a> (referência de planejamento). Mapas © colaboradores do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" class="no-tr">OpenStreetMap</a>. Não afiliado a nenhum fabricante de brinquedos.</p>
   <div class="bar"><button class="b" data-lg="log">🆕 Ver atualizações</button><button class="b g" data-lg="termos">📜 Ler os Termos</button></div>`}
  if(tab==='log')return (LEGAL.log||[]).map(r=>`<div class="note"><b class="no-tr">v${esc(r.version)}</b> · <span class="hint no-tr">${esc(r.date)}</span> — <b>${esc(r.title)}</b><ul>${r.items.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`).join('');
  const d=LEGAL_DOCS().find(x=>x[0]===tab);return d?d[2]+`<p class="hint">Em caso de diferença entre traduções, vale o texto em português.</p>`:''};
 const draw=()=>{el.innerHTML=`<div class="legal"><div class="tabs" role="tablist">${tabs().map(([k,t])=>`<button role="tab" data-lg="${k}" aria-selected="${k===tab}">${t}</button>`).join('')}</div><div class="lgb">${body()}</div></div>`;applyLang(el)};
 el.onclick=e=>{const t=e.target.closest('[data-lg]');if(!t)return;tab=t.dataset.lg;draw();$('.lgb',el).scrollTop=0};
 el.__show=k=>{tab=k;draw()};
 el.innerHTML='<p class="hint">Carregando…</p>';LEGAL.load().then(draw)}
LEGAL.open=k=>{const m=MODULES.find(x=>x.id==='legal');openWin(m);const b=$('.win[data-id="legal"] .body');b&&b.__show&&k&&LEGAL.load().then(()=>b.__show(k))};

/* ---------- aceite (1ª visita e a cada nova versão dos Termos) ---------- */
LEGAL.gate=function(){
 const ver=$('#ver');if(ver){LEGAL.load().then(()=>{const v=(LEGAL.info&&LEGAL.info.version)||(LEGAL.log[0]||{}).version;if(v)ver.textContent='v'+v});ver.onclick=()=>LEGAL.open('log')}
 if(LEGAL.accepted()){LEGAL.sync();return}
 const d=document.createElement('div');d.className='dm';d.innerHTML=`<div class="box" role="dialog" aria-modal="true" aria-labelledby="lgh">
  <h2 id="lgh">⚖️ Antes de começar</h2>
  <p>O blinknbrick é uma ferramenta em <b>fase de testes</b> para planejar e desenhar modelos de blocos de montar do Sistema de Encaixe Padrão 8mm.</p>
  <ul><li>⚠️ <b>Risco de asfixia</b>: peças pequenas. Não é adequado para menores de 3 anos.</li>
  <li>🖨️ Peças impressas não são brinquedos certificados; siga os avisos de segurança.</li>
  <li>🧩 Você é responsável pelos direitos sobre o que cria, exporta e publica.</li>
  <li>🔒 Tratamos seus dados conforme a LGPD; você pode exportá-los ou apagá-los quando quiser.</li></ul>
  <div class="bar"><button class="b g" data-d="termos">📜 Termos de Uso</button><button class="b g" data-d="privacidade">🔒 Privacidade</button><button class="b g" data-d="seguranca">⚠️ Segurança</button></div>
  <div class="lgdoc" hidden></div>
  <label class="ck"><input type="checkbox" id="lgok"> Li e aceito os Termos de Uso e a Política de Privacidade, e tenho 18 anos ou mais ou uso com autorização e supervisão do meu responsável legal.</label>
  <div class="bar"><button class="b k" id="lggo" disabled>Aceitar e continuar</button></div></div>`;
 document.body.append(d);applyLang(d);
 $('#lgok',d).onchange=e=>$('#lggo',d).disabled=!e.target.checked;
 d.onclick=async e=>{const t=e.target.closest('[data-d]');if(!t)return;await LEGAL.load();const doc=LEGAL_DOCS().find(x=>x[0]===t.dataset.d),box=$('.lgdoc',d);
  box.hidden=false;box.innerHTML=`<h3>${doc[1]}</h3>`+doc[2];box.scrollTop=0;applyLang(box)};
 $('#lggo',d).onclick=()=>{LS.set('terms',LEGAL.TERMS_V);d.remove();LEGAL.record()}};
// com conta: se o aceite registrado no servidor é de outra versão, registra o aceite feito neste navegador
LEGAL.sync=async()=>{if(!LS.get('token'))return;try{const me=await api('/api/me');if(me.terms_version!==LEGAL.TERMS_V)LEGAL.record()}catch{}};

(window.EXTRA_MODULES=window.EXTRA_MODULES||[]).push({id:'legal',icon:'⚖️',title:'Sobre e Termos',color:'#455a64',w:680,h:600,render:legalMod});
addEventListener('DOMContentLoaded',()=>LEGAL.gate());
