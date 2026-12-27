'use strict';
/* 🛠️ Estúdio Paramétrico (geração 3D customizada: base de peças e criador) e Rede 3D (mapa de impressoras, pedidos, painel do impressor,
   carteira e cadastro de maker/impressor). Carregado antes de app.js; usa em tempo de execução $, $$, esc, api, LS,
   toast, applyLang e openWin de app.js, BM (bm-core.js), MESH (mesh.js), V3D (view3d.js) e QR (qr.js). */
const KINDS={block:['🧱','Bloco Paramétrico Customizado'],plate:['📐','Placa com furos'],cylinder:['⚪','Cilindro'],tube:['⭕','Bucha / tubo'],brick:['🧱','Bloco (versão anterior)'],
 relief:['🏔️','Foto em relevo'],litho:['💡','Litofania'],cartoon:['🎨','Cartoon 3D'],silhouette:['✂️','Silhueta'],stl:['📦','STL enviado'],
 slope_window:['🏠','Rampa com janela'],hinge_plate:['🔗','Placa articulada'],figure:['🧑','Personagem (a partir de foto)'],articulated:['🦾','Peça articulada (com rotinas de movimento)'],shape:['✏️','Peça desenhada na grade de pivôs']};
const OSTATUS={requested:['🕓','Aguardando orçamento'],quoted:['💬','Orçamento recebido'],accepted:['🔒','Pago (créditos reservados)'],printing:['🖨️','Imprimindo'],
 ready:['📦','Pronto para entrega'],delivered:['✅','Entregue'],declined:['🚫','Recusado'],cancelled:['✖️','Cancelado']};
const FIELDS={
 block:[['gx','Largura (pinos)',1,16,1],['gy','Comprimento (pinos)',1,16,1],['hu','Altura (unidades de 3,2 mm)',1,12,1],['clr','Folga por lado (mm)',.05,.3,.01],['foot','Chanfro da base (mm)',0,.8,.05]],
 plate:[['w','Largura (mm)',1,400,.1],['d','Profundidade (mm)',1,400,.1],['h','Espessura (mm)',.4,100,.1],['r','Raio dos cantos (mm)',0,200,.1]],
 cylinder:[['d','Diâmetro (mm)',1,400,.1],['h','Altura (mm)',.4,400,.1]],
 tube:[['d','Diâmetro externo (mm)',1.2,400,.1],['di','Diâmetro interno (mm)',.4,399,.1],['h','Altura (mm)',.4,400,.1]],
 brick:[['w','Largura (pinos)',1,16,1],['l','Comprimento (pinos)',1,16,1],['tol','Folga por lado (mm)',0,.5,.05]],
 relief:[['w','Largura (mm)',10,300,1],['base','Base (mm)',.6,20,.1],['depth','Altura do relevo (mm)',.2,30,.1]],
 litho:[['w','Largura (mm)',10,300,1],['tmin','Espessura mínima (mm)',.4,5,.1],['tmax','Espessura máxima (mm)',.6,10,.1]],
 cartoon:[['w','Largura (mm)',10,300,1],['base','Base (mm)',.4,10,.1],['step','Altura por cor (mm)',.2,5,.1]],
 silhouette:[['w','Largura (mm)',10,300,1],['h','Espessura (mm)',.4,50,.1]],
 slope_window:[['tol','Folga do contorno (mm)',0,.3,.05],['winw','Largura da janela (mm)',4,11,.1],['winl','Altura da janela (mm)',3,9,.1]],
 hinge_plate:[['tol','Folga do contorno (mm)',0,.3,.05],['clear','Folga do pino (mm)',.2,.6,.05]],stl:[],
 figure:[['h','Altura total (mm)',30,120,1]],
 articulated:[['h','Tamanho (mm)',60,200,1],['clr','Folga do pino (mm)',.15,.6,.05]]};
/* ---------- personagem a partir de foto: a foto é analisada só aqui no navegador e nunca sai dele ----------
   Da foto saem apenas cores (pele, cabelo, roupa) e uma sugestão de cabelo; o personagem tem as proporções do blinknbrick. */
const FIG_COLORS=[['skin','Pele'],['hair','Cabelo / barba'],['top','Roupa (cima)'],['bottom','Calça / saia'],['shoes','Sapatos'],['accent','Detalhe (antena, boné, base)']];
const FIG_STYLES=[['curto','Curto'],['comprido','Comprido'],['coque','Coque'],['cacheado','Cacheado'],['careca','Sem cabelo']];
const toHex=([r,g,b])=>'#'+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
// mediana de cada canal numa região (frações da imagem): resiste a reflexos e sombras
function regionColor(px,x0,y0,x1,y1){const {width:w,height:h,data:d}=px,R=[],G=[],B=[];
 for(let y=Math.floor(y0*h);y<Math.ceil(y1*h);y++)for(let x=Math.floor(x0*w);x<Math.ceil(x1*w);x++){const k=4*(y*w+x);R.push(d[k]);G.push(d[k+1]);B.push(d[k+2])}
 const med=a=>{a.sort((p,q)=>p-q);return a[a.length>>1]||0};return[med(R),med(G),med(B)]}
const cdist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
// retrato com a pessoa mais ou menos centralizada: rosto ~30–42% da altura, cabelo no alto, roupa embaixo
function figAnalyze(img){const px=P3.pixels(img,220),{width:w,height:h}=px,tall=h/w>1.6,bg=regionColor(px,0,0,.12,.12);
 const skin=regionColor(px,.42,tall?.12:.3,.58,tall?.18:.42),hairTop=regionColor(px,.38,tall?.03:.08,.62,tall?.07:.16),
  sides=[regionColor(px,.2,tall?.16:.4,.3,tall?.26:.6),regionColor(px,.7,tall?.16:.4,.8,tall?.26:.6)],
  top=regionColor(px,.3,tall?.3:.72,.7,tall?.45:.9),bottom=tall?regionColor(px,.35,.62,.65,.8):null,shoes=tall?regionColor(px,.3,.93,.7,.99):null;
 const bald=cdist(hairTop,skin)<38||cdist(hairTop,bg)<26,long=!bald&&sides.every(c=>cdist(c,hairTop)<45&&cdist(c,bg)>30);
 return{skin:toHex(skin),hair:toHex(bald?[60,42,30]:hairTop),top:toHex(top),...(bottom?{bottom:toHex(bottom)}:{}),...(shoes?{shoes:toHex(shoes)}:{}),style:bald?'careca':long?'comprido':'curto'}}
const DRAW_KINDS=['block','plate','cylinder','tube'],PHOTO_KINDS=['relief','litho','cartoon','silhouette'];
const PHOTO_MAX={relief:200,litho:220,cartoon:180,silhouette:260};

/* ---------- utilidades de imagem, malha e arquivo ---------- */
const P3={
 img:src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('Imagem inválida'));i.src=src}),
 pixels(img,max=1e9){const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height,s=Math.min(1,max/Math.max(W,H)),w=Math.max(2,Math.round(W*s)),h=Math.max(2,Math.round(H*s));
  const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(img,0,0,w,h);return g.getImageData(0,0,w,h)},
 png(px){const c=document.createElement('canvas');c.width=px.width;c.height=px.height;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.data),px.width,px.height),0,0);return c.toDataURL('image/png')},
 readURL:f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(new Error('Não consegui ler o arquivo'));r.readAsDataURL(f)}),
 pick:accept=>new Promise(res=>{const i=document.createElement('input');i.type='file';i.accept=accept;i.onchange=()=>res(i.files[0]||null);i.addEventListener('cancel',()=>res(null));i.click()}),
 b64(buf){const u=new Uint8Array(buf);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)},
 parseSTL(buf){const dv=new DataView(buf),n=buf.byteLength>=84?dv.getUint32(80,true):0,T=[];
  if(n&&84+50*n===buf.byteLength){for(let i=0;i<n;i++){const o=84+50*i+12,t=[];for(let k=0;k<3;k++)t.push([dv.getFloat32(o+k*12,true),dv.getFloat32(o+k*12+4,true),dv.getFloat32(o+k*12+8,true)]);T.push(t)}return T}
  const txt=new TextDecoder().decode(buf),v=[...txt.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map(m=>[+m[1],+m[2],+m[3]]);for(let i=0;i+2<v.length;i+=3)T.push([v[i],v[i+1],v[i+2]]);return T},
 async stlBuf(id){const r=await fetch('/api/parts/'+id+'/stl',{headers:{Authorization:'Bearer '+LS.get('token')}});if(!r.ok)throw new Error('Não consegui baixar o STL');return r.arrayBuffer()},
 // peça salva → triângulos (STL enviado vem do servidor; as demais são geradas aqui a partir dos parâmetros)
 async tris(part){if(part.kind==='stl')return P3.parseSTL(await P3.stlBuf(part.id));
  const px=part.img?P3.pixels(await P3.img(part.img)):null;return MESH.build(part.kind,part.params||{},px)},
 slug:s=>(String(s||'peca').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'peca'),
 // peça articulada: peças separadas com furos + pinos (.zip com instruções) ou todas lado a lado num STL só
 async saveKit(params,name){if(!await UGC.ok('exportar'))return;const P=ART.parts(params),A=ART.clean(params),J=ART.JOINTS[A.model],enc=new TextEncoder(),rd=`blinknbrick · Peça articulada: ${name||ART.MODELS[A.model].name}\r\n\r\nPeças (${P.length}):\r\n${P.map(q=>' - '+q.name+'.stl  '+q.label).join('\r\n')}\r\n\r\nMontagem: cada pino entra justo de um lado e gira com folga do outro (folga ${A.clr} mm). Imprima os pinos em pé, com 100% de preenchimento; se travar, lixe o pino ou aumente a folga no Estúdio.\r\nArticulações: ${Object.values(J).map(j=>j[0]).join(', ')}.\r\nRotinas de movimento salvas: ${A.motions.map(m=>m.name).join(', ')||'nenhuma'} (abra a peça no Estúdio para tocar).\r\n\r\nPeças pequenas: risco de asfixia. Não indicado para menores de 3 anos.\r\n`;BM.download(BM.zip([...P.map(q=>({name:q.name+'.stl',data:BM.stlBin(q.tris)})),{name:'LEIA-ME.txt',data:enc.encode(rd)}]),P3.slug(name)+'-pecas.zip','application/zip')},
 async printTris(part){return part.kind==='articulated'?ART.plate(part.params||{}):P3.tris(part)},
 async saveSTL(T,name){if(await UGC.ok('exportar'))BM.download(BM.stlBin(T),P3.slug(name)+'.stl','model/stl')},
 info(T){const b=MESH.bounds(T);return{size:b.size,grams:MESH.grams(T),tris:T.length}},
 fmt:s=>s.map(x=>(+x).toLocaleString('pt-BR',{maximumFractionDigits:1})).join(' × ')+' mm',
 role(){try{return JSON.parse(atob(LS.get('token').split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role}catch{return''}},
 date:d=>new Date(d).toLocaleDateString(LS.get('lang','pt-BR'),{day:'2-digit',month:'short'}),
 modal(html){const d=document.createElement('div');d.className='dm';d.innerHTML=`<div class="box" role="dialog" aria-modal="true">${html}<div class="bar" style="margin:10px 0 0"><button class="b" style="background:#6b7c8c" data-x="1">Fechar</button></div></div>`;
  const close=()=>{d.__close&&d.__close();d.remove()};d.addEventListener('pointerdown',e=>{if(e.target===d)close()});d.addEventListener('click',e=>{if(e.target.closest('[data-x]'))close()});
  d.addEventListener('keydown',e=>e.key==='Escape'&&close());$('#shell').append(d);applyLang(d);return{el:d,close}}};
// miniatura das peças sem prévia guardada (peças de fábrica): gerada uma vez por sessão
const THUMBS={};async function thumbOf(p){if(p.preview)return p.preview;if(THUMBS[p.id])return THUMBS[p.id];
 try{THUMBS[p.id]=V3D.thumb(await P3.tris(await api('/api/parts/'+p.id)),160,'#c8c2b4')}catch{THUMBS[p.id]=''}return THUMBS[p.id]}

/* ---------- aviso de responsabilidade do usuário (diretrizes de PI, item 5): antes de exportar ou publicar ---------- */
const UGC={ok(what){try{if(sessionStorage.getItem('bnb.ugc')==='1')return Promise.resolve(true)}catch{}
 return new Promise(res=>{const m=P3.modal(`<h2>⚖️ Antes de ${what==='publicar'?'publicar':'exportar'}</h2>
  <p>Você é o <b>único responsável</b> pela originalidade dos textos, logotipos, imagens e formas que inserir ou usar, e por ter os direitos sobre eles.</p>
  <p class="hint">O blinknbrick é uma ferramenta neutra de engenharia paramétrica para Peças Compatíveis com o Sistema de Encaixe Padrão 8mm. Não use marcas, personagens, estampas ou desenhos de terceiros sem autorização. Conteúdo público pode ser retirado após notificação (Notice &amp; Takedown).</p>
  <label class="ck"><input type="checkbox" class="ugcs"> Não mostrar de novo nesta sessão</label><div class="bar"><button class="b k ugco">Concordo e continuar</button></div>`);
  m.el.__close=()=>res(false);$('.ugco',m.el).onclick=()=>{if($('.ugcs',m.el).checked)try{sessionStorage.setItem('bnb.ugc','1')}catch{}m.el.__close=null;res(true);m.close()}})}};

/* ======================= 🛠️ Estúdio Paramétrico ======================= */
function partsMod(el){let tab='base',scope='all',q='',kindF='',mineF='',off=0,v3=null,C=null,timer=0,T=[];
 let ae=null;const kill=()=>{v3&&v3.destroy();v3=null;ae&&ae.destroy();ae=null};el.__close=kill;
 el.innerHTML=`<div class="area area-studio">🛠️ <b>Estúdio Paramétrico</b> · Geração 3D customizada a partir das suas medidas e imagens</div><div class="tabs" role="tablist" style="margin:0 0 8px"><button role="tab" data-pt="base">🔎 Todas as peças</button><button role="tab" data-pt="mine">🙋 Minhas peças customizadas</button><button role="tab" data-pt="new">➕ Criar peça</button></div><div id="pp"></div>`;
 const pp=$('#pp',el),msg=t=>{const m=$('#p3m',el);m?m.textContent=t:toast(t)};
 const setTab=t=>{if(t!==tab)q='';tab=t;kill();$$('[data-pt]',el).forEach(b=>b.setAttribute('aria-selected',b.dataset.pt===t));t==='base'?list():t==='mine'?mine():creator()};
 $('.tabs',el).onclick=e=>{const b=e.target.closest('[data-pt]');b&&setTab(b.dataset.pt)};
 const needLogin=()=>{pp.innerHTML='<p>Entre na sua conta (🔐) para ver e criar peças.</p>';applyLang(pp)};

  /* ---------- todas as peças: acervo, compartilhadas por todos os usuários e as minhas ---------- */
 const card=p=>`<button class="pcard" data-pid="${p.id}"><img alt="" data-th="${p.id}"${p.preview?` src="${esc(p.preview)}"`:''}>
    <b class="no-tr">${esc(p.name)}</b><span class="hint"><span class="no-tr">${KINDS[p.kind]?.[0]||'🧩'}</span> ${esc(KINDS[p.kind]?.[1]||p.kind)}</span>
    <span class="hint no-tr">${p.official?'⭐ ':''}${esc(p.author)}${p.size_mm?' · '+P3.fmt(p.size_mm):''}</span>${p.removed?'<span class="tg2" style="background:#c0392b">retirada</span>':p.mine?(p.visibility==='public'?'<span class="tg2" style="background:#27ae60">🌐 compartilhada</span>':'<span class="tg2">🔒 privada</span>'):''}</button>`;
 const thumbs=(g,rows)=>{for(const p of rows)if(!p.preview)thumbOf(p).then(src=>{const im=g.querySelector(`[data-th="${p.id}"]`);if(im&&src)im.src=src})};
 const kindOpts=()=>`<option value="">Todos os tipos</option>`+Object.entries(KINDS).map(([k,v])=>`<option value="${k}"${kindF===k?' selected':''}>${v[0]} ${esc(v[1])}</option>`).join('');
 async function list(more){if(!LS.get('token'))return needLogin();
  if(!more){off=0;pp.innerHTML=`<div class="bar"><input id="p3q" placeholder="🔎 Buscar em todas as peças disponíveis (nome ou descrição)…" value="${esc(q)}" style="flex:1;min-width:180px">
   <select id="p3s" aria-label="Quais peças"><option value="all"${scope==='all'?' selected':''}>📚 Todas que posso usar</option><option value="public"${scope==='public'?' selected':''}>🌍 Catálogo público (compartilhadas)</option><option value="community"${scope==='community'?' selected':''}>🧩 Customizadas de outros usuários</option></select>
   <select id="p3k" aria-label="Tipo">${kindOpts()}</select><button class="b" data-p3="new">➕ Criar</button></div>
   <p class="hint">Aparecem as peças do acervo, as peças customizadas que os usuários compartilharam no catálogo público e as suas (inclusive as privadas, que só você vê).</p><p id="p3m" class="hint"></p><div class="pgrid" id="p3g"><p class="hint">Carregando…</p></div><div class="bar"><button class="b g" id="p3more" data-p3="more" hidden>Mostrar mais</button></div>`;applyLang(pp)}
  try{const rows=await api(`/api/parts?scope=${scope}&q=${encodeURIComponent(q)}&kind=${kindF}&limit=60&offset=${off}`),g=$('#p3g',pp);if(!g)return;
   if(!more)g.innerHTML='';g.insertAdjacentHTML('beforeend',rows.map(card).join('')||(more?'':`<p class="hint">Nenhuma peça encontrada${q?` para “<span class="no-tr">${esc(q)}</span>”`:''}.</p>`));
   off+=rows.length;$('#p3more',pp).hidden=rows.length<60;applyLang(g);thumbs(g,rows)}
  catch(x){const g=$('#p3g',pp);if(g)g.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}
 /* ---------- minhas peças customizadas: revisar o que é privado e o que está compartilhado ---------- */
 async function mine(){if(!LS.get('token'))return needLogin();
  pp.innerHTML=`<div id="p3sum" class="note"><p class="hint">Carregando…</p></div><div class="bar"><input id="p3q" placeholder="🔎 Buscar nas minhas peças…" value="${esc(q)}" style="flex:1;min-width:160px">
   <select id="p3f" aria-label="Situação"><option value="">Todas as minhas</option><option value="public"${mineF==='public'?' selected':''}>🌐 Compartilhadas no catálogo público</option><option value="private"${mineF==='private'?' selected':''}>🔒 Privadas</option><option value="removed"${mineF==='removed'?' selected':''}>⛔ Retiradas pela moderação</option></select><button class="b" data-p3="new">➕ Criar</button></div>
   <p id="p3m" class="hint"></p><div class="pgrid" id="p3g"><p class="hint">Carregando…</p></div>`;applyLang(pp);
  try{const [sm,rows]=await Promise.all([api('/api/parts/summary'),api(`/api/parts?scope=mine&q=${encodeURIComponent(q)}&limit=200`)]),g=$('#p3g',pp);if(!g)return;
   $('#p3sum',pp).innerHTML=`<b>Você tem ${sm.total} peça(s) customizada(s)</b>: 🌐 ${sm.shared} compartilhada(s) no catálogo público · 🔒 ${sm.private} privada(s)${sm.removed?` · ⛔ ${sm.removed} retirada(s)`:''}.
    <p class="hint">Só as compartilhadas aparecem para todos, na categoria 🧩 Peças customizadas da comunidade (${sm.community} no total). Abra uma peça para revisar, ajustar, compartilhar ou tornar privada.</p>`;
   const vis=rows.filter(p=>!mineF||(mineF==='removed'?p.removed:!p.removed&&p.visibility===mineF));
   g.innerHTML=vis.length?vis.map(card).join(''):`<p class="hint">${rows.length?'Nenhuma peça com esse filtro.':'Você ainda não criou peças. Use ➕ Criar peça.'}</p>`;applyLang($('#p3sum',pp));applyLang(g);thumbs(g,vis)}
  catch(x){const g=$('#p3g',pp);if(g)g.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}
 async function detail(id){kill();pp.innerHTML='<p class="hint">Carregando peça…</p>';
  try{const p=await api('/api/parts/'+id);T=await P3.tris(p);const inf=P3.info(T),k=KINDS[p.kind]||['🧩',p.kind];
   pp.innerHTML=`<div class="bar"><button class="b" style="background:#6b7c8c" data-p3="back">◀ Voltar</button></div>
    <div class="p3d"><canvas class="v3 no-tr" aria-label="Prévia 3D da peça" title="Arraste para girar · roda para zoom"></canvas>
    <div><h3 class="no-tr" style="margin:0 0 4px">${esc(p.name)}</h3><p class="hint"><span class="no-tr">${k[0]}</span> ${esc(k[1])} · por <span class="no-tr">${p.official?'⭐ ':''}${esc(p.author)}</span></p>
     ${p.descr?`<p class="no-tr">${esc(p.descr)}</p>`:''}${p.removed?`<p class="note" style="border-color:#c0392b">⛔ Retirada da base pública por moderação${p.takedown_reason?': <span class="no-tr">'+esc(p.takedown_reason)+'</span>':''}. Só você a vê.</p>`:''}<p class="no-tr hint">📏 ${P3.fmt(inf.size)} · ⚖️ ≈ ${inf.grams} g de PLA (20% de preenchimento)</p>
     <div class="bar"><button class="b k" data-p3="stl">${p.kind==='articulated'?'⬇️ Peças + pinos (.zip)':'⬇️ Baixar STL'}</button><button class="b" data-p3="order">🖨️ Pedir impressão</button>
      ${p.kind==='articulated'?`<button class="b k" data-p3="artedit">🎛️ Mover e rotinas${p.params?.motions?.length?' ('+p.params.motions.length+')':''}</button><button class="b g" data-p3="stlone">⬇️ STL único</button>`:''}${p.kind==='shape'?'<button class="b g" data-p3="resketch">✏️ Redesenhar e salvar cópia</button>':''}${p.kind!=='stl'&&p.kind!=='articulated'&&p.kind!=='shape'?'<button class="b g" data-p3="tweak">🛠️ Ajustar e salvar cópia</button>':''}
      ${p.mine?`<button class="b g" data-p3="vis">${p.visibility==='public'?'🔒 Tornar privada':'🌐 Compartilhar no catálogo público'}</button><button class="b" style="background:#c0392b" data-p3="del">🗑 Excluir</button>`:''}</div>
     <p id="p3m" class="hint"></p></div></div>`;
   v3=V3D.mount($('canvas',pp),T,{color:'#c8c2b4'});C={detail:p};applyLang(pp)}
  catch(x){pp.innerHTML=`<div class="bar"><button class="b" data-p3="back">◀ Voltar</button></div><p>⚠ ${esc(ERR.msg(x))}</p>`;applyLang(pp)}}

 /* ---------- criador ---------- */
 function creator(seed){if(!LS.get('token'))return needLogin();
  C=seed||{kind:null,params:{},name:'',descr:'',vis:'private',opts:{colors:4,outline:true,threshold:null,invert:false}};
  if(!C.kind){pp.innerHTML=`<h4 style="margin:4px 0">📐 A partir de desenho técnico ou medidas</h4><div class="kpick">${DRAW_KINDS.map(k=>`<button data-k="${k}"><i class="no-tr">${KINDS[k][0]}</i>${KINDS[k][1]}</button>`).join('')}<button data-k="ai"><i class="no-tr">🤖</i>Ler desenho técnico (foto ou scan) com IA</button></div>
   <h4 style="margin:10px 0 4px">📷 A partir de uma foto</h4><div class="kpick">${PHOTO_KINDS.map(k=>`<button data-k="${k}"><i class="no-tr">${KINDS[k][0]}</i>${KINDS[k][1]}</button>`).join('')}</div>
   <h4 style="margin:10px 0 4px">🧑 Personagem a partir de foto de pessoa</h4><div class="kpick"><button data-k="figure"><i class="no-tr">🧑</i>Personagem customizado (cores e estilo da foto)</button></div>
   <h4 style="margin:10px 0 4px">✏️ Desenhar o formato</h4><div class="kpick"><button data-p3="sketch"><i class="no-tr">✏️</i>Desenhar na grade de pivôs (L, T, cruz, anel…)</button></div>
   <h4 style="margin:10px 0 4px">🦾 Peça articulada com movimento</h4><div class="kpick"><button data-k="articulated" data-m="robo"><i class="no-tr">🤖</i>Braço robótico (6 articulações e garra)</button><button data-k="articulated" data-m="boneco"><i class="no-tr">🧑</i>Boneco articulado (cores de uma foto)</button></div>
   <h4 style="margin:10px 0 4px">📦 Peça já digitalizada</h4><div class="kpick"><button data-k="stl"><i class="no-tr">📦</i>Enviar arquivo STL (até 8 MB)</button></div>
   <p class="hint">Fotos: relevo (claro = alto), litofania (para ver contra a luz), cartoon (cada cor vira um degrau: troque o filamento por altura) e silhueta (recorta o contorno escuro).</p>`;
   return applyLang(pp)}
  const k=C.kind,photo=PHOTO_KINDS.includes(k);
  pp.innerHTML=`<div class="bar"><button class="b" style="background:#6b7c8c" data-p3="kinds">◀ Tipos</button><b><span class="no-tr">${KINDS[k][0]}</span> ${KINDS[k][1]}</b></div>
   <div class="p3d"><div><canvas class="v3 no-tr" aria-label="Prévia 3D" title="Arraste para girar · roda para zoom"></canvas><p class="hint no-tr" id="p3i"></p>${photo?'<img id="p3img" class="p3img" alt="Imagem processada">':''}</div>
   <div class="p3f">${photo?`<div class="bar"><button class="b g" data-p3="photo">📷 Escolher foto</button></div>`:''}${k==='stl'?`<div class="bar"><button class="b g" data-p3="stlfile">📂 Escolher arquivo .stl</button></div>`:''}
    ${C.ai?`<div class="note"><b>🤖 Lido pela IA</b> <span class="hint no-tr">(confiança ${Math.round((C.ai.confidence||0)*100)}%)</span><br><span class="no-tr">${esc(C.ai.notes||'')}</span><br><span class="hint">Confira as medidas antes de salvar.</span></div>`:''}
    <div class="frm2">${FIELDS[k].map(([f,l,mn,mx,st])=>`<label>${l}<input type="number" data-f="${f}" min="${mn}" max="${mx}" step="${st}" value="${C.params[f]??''}"></label>`).join('')}
    ${k==='block'?`<label>Interface do topo<select data-f="iface"><option value="studs"${C.params.iface==='studs'?' selected':''}>Pinos</option><option value="smooth"${C.params.iface==='smooth'?' selected':''}>Liso</option><option value="slope45"${C.params.iface==='slope45'?' selected':''}>Rampa 45° (2+ fileiras)</option></select></label><label class="ck"><input type="checkbox" data-f="hollow"${C.params.hollow!==false?' checked':''}> Oca com nervuras de retenção</label>`:''}
    ${k==='brick'?`<label>Tipo<select data-f="t"><option value="b"${C.params.t!=='p'?' selected':''}>Tijolo (9,6 mm)</option><option value="p"${C.params.t==='p'?' selected':''}>Placa (3,2 mm)</option></select></label><label class="ck"><input type="checkbox" data-f="hollow"${C.params.hollow?' checked':''}> Oca</label>`:''}
    ${k==='relief'?`<label class="ck"><input type="checkbox" data-f="invert"${C.params.invert?' checked':''}> Inverter (escuro = alto)</label>`:''}
    ${k==='cartoon'?`<label>Cores<input type="number" data-o="colors" min="2" max="8" step="1" value="${C.opts.colors}"></label><label class="ck"><input type="checkbox" data-o="outline"${C.opts.outline?' checked':''}> Contorno</label>`:''}
    ${k==='silhouette'?`<label>Limiar (0–100, vazio = automático)<input type="number" data-o="threshold" min="0" max="100" step="1" value="${C.opts.threshold==null?'':Math.round(C.opts.threshold*100)}"></label><label class="ck"><input type="checkbox" data-o="invert"${C.opts.invert?' checked':''}> Figura clara em fundo escuro</label>`:''}</div>
    ${k==='figure'?figUI():''}${k==='articulated'?artUI():''}
    ${k==='plate'?`<h4 style="margin:8px 0 2px">Furos passantes <span class="hint">(centro medido do canto inferior esquerdo)</span></h4><div id="p3h"></div><button class="b g" data-p3="hole">➕ Furo</button>`:''}
    <label class="fld"><span>Nome</span><input id="p3n" maxlength="60" class="no-tr" value="${esc(C.name)}"></label>
    <label class="fld"><span>Descrição</span><textarea id="p3d" rows="2" maxlength="600" class="no-tr">${esc(C.descr)}</textarea></label>
    <label class="fld"><span>Quem vê</span><select id="p3v"><option value="private">🔒 Só eu (e o impressor dos meus pedidos)</option><option value="public"${C.vis==='public'?' selected':''}>🌐 Compartilhar no catálogo público (todos os usuários)</option></select></label>
    <div class="bar">${C.editId?'<button class="b k" data-p3="saveart">💾 Salvar nesta peça</button>':''}<button class="b ${C.editId?'g':'k'}" data-p3="save">💾 Salvar ${C.editId?'como cópia':'na base'}</button>${k==='articulated'?'<button class="b g" data-p3="kit">⬇️ Peças + pinos (.zip)</button><button class="b g" data-p3="dl">⬇️ STL único</button>':'<button class="b g" data-p3="dl">⬇️ STL</button>'}${k==='cartoon'?'<button class="b g" data-p3="layers">🎨 STL por cor (.zip)</button>':''}</div><p id="p3m" class="hint"></p></div></div>`;
  if(k==='articulated'){const cv=$('canvas',pp);cv.classList.add('v3a');cv.title='Clique numa peça e arraste para movê-la · arraste o fundo para girar a vista · roda para zoom';
   ae=ARTED.mount({cv,panel:$('#artp',pp),C,info:t=>{const i=$('#p3i',pp);if(i)i.textContent=t},msg,changed:()=>{}})}
  else v3=V3D.mount($('canvas',pp),[],{color:'#c8c2b4'});holes();applyLang(pp);
  if(photo&&C.processed)showImg();if(k==='figure'||(k==='articulated'&&C.params.model==='boneco'))figPhoto();rebuild(0)}
 function holes(){const h=$('#p3h',pp);if(!h)return;const H=C.params.holes||(C.params.holes=[]);
  h.innerHTML=H.length?H.map((o,i)=>`<div class="bar hrow"><label>x<input type="number" step=".1" data-h="${i}" data-hk="x" value="${o.x}"></label><label>y<input type="number" step=".1" data-h="${i}" data-hk="y" value="${o.y}"></label><label>Ø<input type="number" step=".1" data-h="${i}" data-hk="d" value="${o.d}"></label><button class="b" style="background:#c0392b" data-hx="${i}" aria-label="Remover furo">✖</button></div>`).join(''):'<p class="hint">Sem furos.</p>'}
 function showImg(){const i=$('#p3img',pp);if(i&&C.img)i.src=C.img}
 function figUI(art){const P=C.params;C.fpick=C.fpick||'skin';
  return`<div class="note fgbox"><b>📷 Cores a partir de uma foto</b> <span class="hint">(opcional)</span>
   <p class="hint">A foto é analisada só neste navegador: ela <b>não é enviada nem guardada</b>. A peça leva apenas as cores e o estilo escolhidos. O personagem segue as proporções do blinknbrick (cabeça grande com antena, corpo curto): não é um retrato da pessoa.</p>
   <label class="ck"><input type="checkbox" id="fgok"${C.fok?' checked':''}> A foto é minha ou tenho autorização da pessoa (e do responsável legal, se ela tiver menos de 18 anos).</label>
   <div class="bar"><button class="b g" data-p3="fphoto"${C.fok?'':' disabled'}>📷 Escolher foto</button><button class="b g" data-p3="fclear"${C.fimg?'':' hidden'}>🗑 Descartar foto</button></div>
   <canvas id="fgc" class="fgc" hidden aria-label="Foto para conferir as cores (fica só no navegador)"></canvas>
   <div class="fgpick">${FIG_COLORS.map(([k,l])=>`<label><button type="button" class="fgsw" data-p3="fpick" data-fk="${k}" aria-pressed="${C.fpick===k}" title="Escolher esta cor tocando na foto">🎯</button><input type="color" data-f="${k}" value="${esc(P[k])}" aria-label="${l}"><span>${l}</span></label>`).join('')}</div></div>
   <div class="frm2"><label>Cabelo<select data-f="style">${FIG_STYLES.map(([v,l])=>`<option value="${v}"${P.style===v?' selected':''}>${l}</option>`).join('')}</select></label>
    <label class="ck"><input type="checkbox" data-f="glasses"${P.glasses?' checked':''}> Óculos</label><label class="ck"><input type="checkbox" data-f="beard"${P.beard?' checked':''}> Barba</label>
    <label class="ck"><input type="checkbox" data-f="cap"${P.cap?' checked':''}> Boné</label>${art?'':`<label class="ck"><input type="checkbox" data-f="base"${P.base!==false?' checked':''}> Base de encaixe 2×2</label>`}</div>`}
 // peça articulada: modelo, cores (o boneco usa as mesmas cores de foto do personagem) e o painel de articulações e rotinas (artedit.js)
 function artUI(){const P=ART.clean(C.params);return`<div class="frm2"><label>Modelo<select data-f="model">${Object.entries(ART.MODELS).map(([v,m])=>`<option value="${v}"${P.model===v?' selected':''}>${m.name}</option>`).join('')}</select></label></div>
   ${P.model==='boneco'?figUI(true):`<div class="fgpick">${[['top','Corpo'],['bottom','Base'],['accent','Juntas e garra']].map(([k,l])=>`<label><input type="color" data-f="${k}" value="${P[k]}" aria-label="${l}"><span>${l}</span></label>`).join('')}</div>`}
   <div id="artp" class="artp"></div>`}
 // mostra a foto (só na tela) e permite pegar a cor tocando nela
 function figPhoto(){const cv=$('#fgc',pp),cl=$('[data-p3=fclear]',pp);if(!cv)return;cl&&(cl.hidden=!C.fimg);if(!C.fimg){cv.hidden=true;return}
  const px=P3.pixels(C.fimg,260);cv.width=px.width;cv.height=px.height;cv.getContext('2d').putImageData(px,0,0);cv.hidden=false;
  cv.onclick=e=>{const r=cv.getBoundingClientRect(),x=Math.round((e.clientX-r.left)/r.width*cv.width),y=Math.round((e.clientY-r.top)/r.height*cv.height),
   d=cv.getContext('2d').getImageData(Math.max(0,x-2),Math.max(0,y-2),5,5).data,c=[0,1,2].map(i=>{let s=0;for(let k=i;k<d.length;k+=4)s+=d[k];return s/(d.length/4)});
   C.params[C.fpick]=toHex(c);figSync();rebuild(0)}}
 function figSync(){const P=MESH.cleanFigure(C.params);for(const [k] of FIG_COLORS){const i=$(`input[data-f="${k}"]`,pp);if(i)i.value=P[k]}
  const st=$('select[data-f="style"]',pp);if(st)st.value=P.style;if(P.skin!==C.params.skin&&C.params.skin){C.params.skin=P.skin;msg('Tom de pele ajustado: o amarelo clássico de bonecos de montar não é usado.')}}
 function rebuild(ms=250){clearTimeout(timer);timer=setTimeout(()=>{const inf=$('#p3i',pp);if(!inf)return;
   try{if(C.kind==='articulated'){if(!ae)return;ae.refresh();T=MESH.build('articulated',C.params);return}
    if(C.kind==='stl')T=C.stlT||[];else if(PHOTO_KINDS.includes(C.kind)&&!C.processed){T=[];inf.textContent='Escolha uma foto para começar.';v3&&v3.set([]);return}
    else T=MESH.build(C.kind,C.params,C.processed);
    if(!T.length){inf.textContent=C.kind==='stl'?'Escolha um arquivo .stl.':'';v3&&v3.set([]);return}
    const i=P3.info(T);inf.textContent=`📏 ${P3.fmt(i.size)} · ⚖️ ≈ ${i.grams} g · ${i.tris.toLocaleString('pt-BR')} triângulos`;v3&&v3.set(T)}
   catch(x){inf.textContent='⚠ '+ERR.msg(x)}},ms)}
 function process(){const k=C.kind,src=C.src;if(!src)return;const px=P3.pixels(src,PHOTO_MAX[k]);let out;
  if(k==='relief'||k==='litho'){const g=MESH.blur(MESH.gray(px),px.width,px.height,1),d=new Uint8ClampedArray(px.data.length);for(let i=0;i<g.length;i++){const v=Math.round(g[i]*255);d[4*i]=d[4*i+1]=d[4*i+2]=v;d[4*i+3]=255}out={width:px.width,height:px.height,data:d}}
  if(k==='cartoon')out=MESH.cartoonize(px,{colors:C.opts.colors,outline:C.opts.outline});
  if(k==='silhouette'){const m=MESH.silhouette(px,{threshold:C.opts.threshold??undefined,invert:C.opts.invert}),d=new Uint8ClampedArray(px.data.length);
   for(let i=0;i<m.length;i++){const v=m[i]?0:255;d[4*i]=d[4*i+1]=d[4*i+2]=v;d[4*i+3]=m[i]?255:0}out={width:px.width,height:px.height,data:d}}
  C.img=P3.png(out);C.processed=out;showImg();rebuild(0)}
 // peça articulada já salva (sua): grava pose, rotinas e cores nela mesma
 async function saveArt(){const b=$('[data-p3=saveart]',pp);b.disabled=true;msg('Salvando…');
  try{const T2=MESH.build('articulated',C.params),i=P3.info(T2);await api('/api/parts/'+C.editId,{method:'PATCH',body:JSON.stringify({name:($('#p3n',pp).value.trim()||C.name).slice(0,60),descr:$('#p3d',pp).value.trim().slice(0,600),params:ART.clean(C.params),preview:V3D.thumb(T2,160,'#c8c2b4'),size_mm:i.size,grams:i.grams})});
   msg(`Salvo: ${ART.clean(C.params).motions.length} rotina(s) nesta peça.`);toast('Peça articulada atualizada!')}catch(x){msg('⚠ '+ERR.msg(x))}finally{b.isConnected&&(b.disabled=false)}}
 function setTabSilent(t){tab=t;$$('[data-pt]',el).forEach(b=>b.setAttribute('aria-selected',b.dataset.pt===t))}
 async function save(){const b=$('[data-p3=save]',pp);if(!T.length)return msg('Nada para salvar ainda.');b.disabled=true;msg('Salvando…');
  try{if($('#p3v',pp).value==='public'&&!await UGC.ok('publicar'))return msg('');
   const i=P3.info(T),body={name:($('#p3n',pp).value.trim()||KINDS[C.kind][1]).slice(0,60),descr:$('#p3d',pp).value.trim().slice(0,600),kind:C.kind,
    params:C.kind==='stl'?{}:{...MESH.cleanParams(C.kind,C.params),...(C.ref?{ref:C.ref}:{})},img:PHOTO_KINDS.includes(C.kind)?C.img:null,stl_b64:C.kind==='stl'?C.stlB64:null,
    preview:V3D.thumb(T,160,'#c8c2b4'),size_mm:i.size,grams:i.grams,visibility:$('#p3v',pp).value};
   const r=await api('/api/parts',{method:'POST',body:JSON.stringify(body)});toast(C.kind==='articulated'?`Peça articulada salva com ${(body.params.motions||[]).length} rotina(s)!`:'Peça salva na base!');scope='mine';setTab('base');detail(r.id)}
  catch(x){msg('⚠ '+ERR.msg(x))}finally{b.isConnected&&(b.disabled=false)}}
 async function readDrawing(img){let im=img;if(!im){const f=await P3.pick('image/*');if(!f)return;im=await P3.img(await P3.readURL(f))}msg('Lendo as medidas com IA… (alguns segundos)');
  try{const px=P3.pixels(im,1600),cv=document.createElement('canvas');cv.width=px.width;cv.height=px.height;cv.getContext('2d').putImageData(px,0,0);
   const hint=prompt('Alguma dica sobre o desenho? (opcional: unidade, qual vista, material)')||'';
   const s=await api('/ai/drawing',{method:'POST',body:JSON.stringify({image:cv.toDataURL('image/jpeg',.85),hint})});
   const kd=s.shape==='brick'?'block':s.shape,pr=s.shape==='brick'?{gx:s.params.w,gy:s.params.l,hu:s.params.t==='p'?1:3}:s.params;
   creator({kind:kd,params:{...MESH.cleanParams(kd,{}),...pr},name:'Peça do desenho',descr:s.notes||'',vis:'private',opts:{},ai:s})}
  catch(x){msg('⚠ '+ERR.msg(x))}}

 pp.oninput=e=>{const t=e.target;if(!C||!C.kind)return;
  if(t.dataset.f==='model'&&C.kind==='articulated'){if(e.type!=='change')return;const nm=Object.values(ART.MODELS).some(m=>m.name===C.name)?ART.MODELS[t.value].name:C.name;kill();return creator({...C,name:nm,params:{...ART.clean({model:t.value}),motions:ART.presets(t.value)}})}
  if(t.dataset.f){const f=t.dataset.f;C.params[f]=t.type==='checkbox'?t.checked:t.tagName==='SELECT'||t.type==='color'?t.value:t.value===''?undefined:+t.value;rebuild()}
  if(t.id==='fgok'){C.fok=t.checked;const b=$('[data-p3=fphoto]',pp);if(b)b.disabled=!t.checked}
  if(t.dataset.h!=null){C.params.holes[+t.dataset.h][t.dataset.hk]=+t.value;rebuild()}
  if(t.dataset.o){const o=t.dataset.o;C.opts[o]=t.type==='checkbox'?t.checked:o==='threshold'?(t.value===''?null:Math.min(1,Math.max(0,t.value/100))):+t.value;clearTimeout(C.pt);C.pt=setTimeout(process,300)}
  if(t.id==='p3n')C.name=t.value;if(t.id==='p3d')C.descr=t.value;if(t.id==='p3v')C.vis=t.value};
 pp.onchange=pp.oninput;
 pp.onclick=async e=>{const t=e.target.closest('[data-p3],[data-pid],[data-k],[data-hx]');if(!t)return;const d=t.dataset;
  try{
   if(d.pid)return detail(+d.pid);
   if(d.k){if(d.k==='ai')return readDrawing();if(d.k==='articulated'){const pr=ART.clean({model:d.m});pr.motions=ART.presets(d.m);
     return creator({kind:'articulated',params:pr,name:ART.MODELS[d.m].name,descr:'',vis:'private',opts:{}})}
    return creator({kind:d.k,params:MESH.cleanParams(d.k==='stl'?'stl':d.k,{}),name:'',descr:'',vis:'private',opts:{colors:4,outline:true,threshold:null,invert:false}})}
   if(d.hx!=null){C.params.holes.splice(+d.hx,1);holes();return rebuild()}
   switch(d.p3){
    case 'new':return setTab('new');
    case 'fphoto':{if(!$('#fgok',pp)?.checked)return msg('Confirme antes que você tem autorização para usar a foto.');const f=await P3.pick('image/*');if(!f)return;
     const url=await P3.readURL(f),img=await P3.img(url);C.fimg=img;Object.assign(C.params,figAnalyze(img));figPhoto();figSync();rebuild(0);
     return msg('Cores sugeridas a partir da foto. Para corrigir uma cor, escolha-a abaixo da foto e toque no ponto da foto (ou use o seletor de cor).')}
    case 'fpick':{C.fpick=d.fk;$$('[data-p3=fpick]',pp).forEach(b=>b.setAttribute('aria-pressed',b.dataset.fk===C.fpick));return}
    case 'fclear':{C.fimg=null;figPhoto();return msg('Foto descartada (ela nunca foi enviada).')}
    case 'back':return tab==='mine'?mine():list();
    case 'more':return list(true);
    case 'kinds':kill();return creator();
    case 'hole':{const p=MESH.cleanParams('plate',C.params);C.params.holes.push({x:+(p.w/2).toFixed(1),y:+(p.d/2).toFixed(1),d:3});holes();return rebuild()}
    case 'photo':{const f=await P3.pick('image/*');if(!f)return;C.src=await P3.img(await P3.readURL(f));if(!C.name)C.name=f.name.replace(/\.[^.]+$/,'').slice(0,60);$('#p3n',pp).value=C.name;return process()}
    case 'stlfile':{const f=await P3.pick('.stl');if(!f)return;if(f.size>8e6)return msg('⚠ Arquivo grande demais (máx. 8 MB).');const buf=await f.arrayBuffer();C.stlT=P3.parseSTL(buf);
     if(!C.stlT.length)return msg('⚠ Arquivo não parece ser um STL.');C.stlB64=P3.b64(buf);if(!C.name)C.name=f.name.replace(/\.stl$/i,'').slice(0,60);$('#p3n',pp).value=C.name;return rebuild(0)}
    case 'save':return save();
    case 'saveart':return saveArt();
    case 'sketch':return SKETCH.open({onSaved:p=>{scope='mine';setTab('base');detail(p.id)}});
    case 'resketch':return SKETCH.open({params:C.detail.params,name:C.detail.name,onSaved:p=>{scope='mine';setTab('base');detail(p.id)}});
    case 'kit':return P3.saveKit(C.params,$('#p3n',pp)?.value||C.name);
    case 'stlone':return P3.saveSTL(ART.plate(C.detail.params),C.detail.name);
    case 'artedit':{const p=C.detail;kill();setTabSilent('new');const pr=ART.clean(p.params);if(p.official&&!pr.motions.length)pr.motions=ART.presets(pr.model);return creator({kind:'articulated',params:pr,name:p.official?p.name.replace(/ \(exemplo\)$/,''):p.name,descr:p.descr||'',vis:p.visibility,opts:{},editId:p.mine?p.id:null})}
    case 'dl':if(C.kind==='articulated')return P3.saveSTL(ART.plate(C.params),$('#p3n',pp)?.value||C.name);return T.length?P3.saveSTL(T,$('#p3n',pp)?.value||C.detail?.name):msg('Nada para baixar ainda.');
    case 'layers':{if(!C.processed)return;const L=MESH.cartoonLayers(C.params,C.processed);
     return BM.download(BM.zip(L.map((x,i)=>({name:`cor-${i+1}-${x.color.slice(1)}.stl`,data:BM.stlBin(x.tris)}))),P3.slug(C.name)+'-cores.zip','application/zip')}
    case 'stl':return C.detail.kind==='articulated'?P3.saveKit(C.detail.params,C.detail.name):P3.saveSTL(T,C.detail.name);
    case 'order':return NET.order(C.detail);
    case 'tweak':{const p=C.detail,px=p.img?P3.pixels(await P3.img(p.img)):null;kill();
     return creator({kind:p.kind,params:{...MESH.cleanParams(p.kind,{}),...p.params},name:(p.name+' (ajustada)').slice(0,60),descr:p.descr,vis:'private',opts:{colors:4,outline:true,threshold:null,invert:false},img:p.img,processed:px})}
    case 'vis':if(C.detail.visibility!=='public'&&!await UGC.ok('publicar'))return;await api('/api/parts/'+C.detail.id,{method:'PATCH',body:JSON.stringify({visibility:C.detail.visibility==='public'?'private':'public'})});return detail(C.detail.id);
    case 'del':if(confirm('Excluir esta peça da base?')){await api('/api/parts/'+C.detail.id,{method:'DELETE'});scope='mine';return setTab('base')}return}
  }catch(x){msg('⚠ '+ERR.msg(x))}};
 pp.addEventListener('change',e=>{const t=e.target;if(t.id==='p3s'){scope=t.value;list()}if(t.id==='p3k'){kindF=t.value;list()}if(t.id==='p3f'){mineF=t.value;mine()}});
 pp.addEventListener('keydown',e=>{if(e.target.id==='p3q'&&e.key==='Enter'){q=e.target.value.trim();tab==='mine'?mine():list()}});
 pp.addEventListener('input',e=>{if(e.target.id!=='p3q')return;clearTimeout(timer);timer=setTimeout(()=>{q=e.target.value.trim();const at=e.target.selectionStart;(tab==='mine'?mine():list()).then(()=>{const i=$('#p3q',pp);if(i){i.focus();try{i.setSelectionRange(at,at)}catch{}}})},450)});
 el.__detail=id=>{setTab('base');detail(id)};
 // vindos do 📸 Importar por imagem: abre o criador já com a foto, ou lê as medidas da foto com a IA
 el.__seed=seed=>{setTab('new');kill();creator(seed);if(seed.src)process()};
 el.__drawing=img=>{setTab('new');readDrawing(img)};
 setTab('base')}

/* ---------- pagamento: mesma integração do APPET (Stripe Checkout em formulário embutido, ou Mercado Pago) ---------- */
const PAY={
 appear:{theme:'stripe',labels:'auto',inputs:'spaced',variables:{borderRadius:'4px',colorBackground:'#ffffff',colorDanger:'#df1b41',colorPrimary:'#0570de',colorSuccess:'#00c853',colorText:'#30313d',fontFamily:'default',fontSizeBase:'16px',spacingUnit:'4px'}},
 js:null,
 load(){if(window.Stripe)return Promise.resolve(window.Stripe);
  return PAY.js||(PAY.js=new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://js.stripe.com/dahlia/stripe.js';sc.onload=()=>window.Stripe?ok(window.Stripe):no(new Error('Stripe indisponível'));
   sc.onerror=()=>{PAY.js=null;sc.remove();no(new Error('Não foi possível carregar o pagamento.'))};document.head.append(sc)}))},
 // sessões abertas ficam guardadas: Pix e 3D Secure podem confirmar depois, mesmo com a janela fechada
 pend:()=>LS.get('paypend',[]).filter(x=>Date.now()-x.t<864e5),
 add(sid){LS.set('paypend',[...PAY.pend().filter(x=>x.sid!==sid),{sid,t:Date.now()}])},
 drop(sid){LS.set('paypend',PAY.pend().filter(x=>x.sid!==sid))},
 async check(sid){const r=await api('/api/wallet/confirm',{method:'POST',body:JSON.stringify({session_id:sid})});if(r.paid||r.status==='expired')PAY.drop(sid);return r},
 async wait(sid,tries=20){for(let i=0;i<tries;i++){try{if((await PAY.check(sid)).paid)return true}catch{}await new Promise(r=>setTimeout(r,i<5?1500:3000))}return false},
 async checkAll(){let n=0;for(const p of PAY.pend()){try{if((await PAY.check(p.sid)).paid)n++}catch{}}return n},
 async buy(pack,after){const r=await api('/api/wallet/checkout',{method:'POST',body:JSON.stringify({pack:pack.id})});
  if(r.url){location.href=r.url;return}
  const m=P3.modal(`<h2>💳 Comprar <span class="no-tr">${pack.credits}</span> créditos</h2><div class="payf"><p class="hint">Abrindo o pagamento seguro…</p></div>
   <p class="hint">🔒 Pagamento processado pelo Stripe. O blinknbrick não vê nem guarda os dados do seu cartão.</p>`),box=$('.payf',m.el);PAY.add(r.id);
  try{const S=await PAY.load(),stripe=S(r.publishable_key),co=stripe.initCheckoutFormSdk({clientSecret:Promise.resolve(r.client_secret),appearance:PAY.appear});
   box.innerHTML='<div id="checkout-form"></div>';const form=co.createForm({layout:'expanded'});form.mount('#checkout-form');
   const la=await co.loadActions();if(la.type!=='success')throw new Error('Não foi possível abrir o formulário de pagamento.');
   form.on('confirm',async ev=>{try{const res=await la.actions.confirm({formConfirmEvent:ev});
     if(res&&res.type==='error')return toast(res.error?.message||'Pagamento não concluído. Tente outro método.');
     box.innerHTML='<p style="text-align:center"><b>Confirmando pagamento…</b><br><span class="hint">Falando com o Stripe</span></p>';
     const ok=await PAY.wait(r.id);m.close();toast(ok?'Pagamento aprovado ✓ Créditos adicionados.':'Pagamento em processamento: os créditos entram assim que o Stripe confirmar (Pix pode levar alguns minutos).');after&&after()}
    catch(x){toast(ERR.msg(x)||String(x))}})}
  catch(x){box.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}};

/* ======================= Rede 3D ======================= */
const NET=(()=>{let el=null,tab='map',L=null,map=null,leaflet=null;
 const ok=()=>!!LS.get('token');
 const loadLeaflet=()=>leaflet||(leaflet=new Promise((res,rej)=>{if(window.L)return res(window.L);const c=document.createElement('link');c.rel='stylesheet';c.href='vendor/leaflet/leaflet.css';document.head.append(c);
  const s=document.createElement('script');s.src='vendor/leaflet/leaflet.js';s.onload=()=>window.L?res(window.L):rej();s.onerror=()=>{leaflet=null;s.remove();rej()};document.head.append(s)}));
 const myloc=()=>LS.get('myloc',null);
 // posição do navegador, com a causa real da falha (permissão, sem sinal ou demora)
 const here=(hi)=>new Promise((ok,no)=>{if(!navigator.geolocation)return no(ERR.user('Este navegador não informa a localização. Digite a cidade ou marque o ponto no mapa.'));
  if(!window.isSecureContext)return no(ERR.user('A localização só funciona em conexão segura (https).'));
  navigator.geolocation.getCurrentPosition(ok,e=>no(ERR.user(e.code===1?'Permissão de localização negada. Libere a localização para este site nas configurações do navegador, ou digite a cidade.':
   e.code===3?'A localização demorou demais para responder. Tente de novo, digite a cidade ou marque o ponto no mapa.':'Não consegui obter sua posição agora (GPS ou rede). Digite a cidade ou marque o ponto no mapa.')),
   {enableHighAccuracy:!!hi,timeout:hi?20000:12000,maximumAge:hi?0:6e5})});
 const placeOf=async(lat,lon)=>{try{return await api(`/api/geo/reverse?lat=${lat}&lon=${lon}`)}catch{return{city:'',region:''}}};
 function open(t){const w=openWin(MODULES.find(m=>m.id==='net'));if(t)show(t)}
 function mod(body){el=body;el.innerHTML=`<div class="tabs" role="tablist" style="margin:0 0 8px">${[['map','🗺️ Impressoras'],['mine','📦 Meus pedidos'],['printer','🖨️ Painel do impressor'],['wallet','💳 Carteira'],['me','🙋 Meu cadastro']].map(([k,t])=>`<button role="tab" data-nt="${k}">${t}</button>`).join('')}</div><div id="np"></div>`;
  $('.tabs',el).onclick=e=>{const b=e.target.closest('[data-nt]');b&&show(b.dataset.nt)};el.__close=()=>{map&&map.remove();map=null;el=null};show(tab)}
 function show(t){tab=t;if(!el)return;$$('[data-nt]',el).forEach(b=>b.setAttribute('aria-selected',b.dataset.nt===t));map&&map.remove();map=null;const np=$('#np',el);
  if(!ok()){np.innerHTML='<p>Entre na sua conta (🔐) para usar a Rede 3D.</p>';return applyLang(np)}
  ({map:mapTab,mine:()=>orders(np,'requester'),printer:()=>orders(np,'printer'),wallet:walletTab,me:meTab})[t](np)}
 const say=(np,t)=>{const m=$('.nm',np);m?m.textContent=t:toast(t)};

 /* ---------- mapa de impressoras ---------- */
 async function mapTab(np){const loc=myloc();
  np.innerHTML=`<div class="bar"><button class="b g" data-n="geo">📍 Usar minha localização</button><input id="ncity" placeholder="ou digite cidade / bairro" class="no-tr" style="flex:1" value="${esc(loc?.label||'')}"><button class="b g" data-n="city">Buscar</button></div>
   <p class="hint nm">${loc?'Impressoras mais próximas de <b class="no-tr">'+esc(loc.label)+'</b>. A posição de cada impressora no mapa é aproximada (~1 km): o endereço exato não é mostrado.':'Informe onde você está para ver as impressoras mais próximas.'}</p>
   <div id="nmap" class="nmap"></div><div id="nlist"><p class="hint">Carregando…</p></div>`;applyLang(np);
  let rows=[];try{rows=await api('/api/printers/near'+(loc?`?lat=${loc.lat}&lon=${loc.lon}`:''))}catch(x){const l=$('#nlist',np);if(l)l.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`;return}
  if(!$('#nlist',np))return;
  const others=rows.filter(r=>!r.mine),meP=rows.find(r=>r.mine);
  if(!others.length){$('#nlist',np).innerHTML=`<div class="note empty3d"><p><b>🔎 Nenhum usuário impressor foi localizado ainda${loc?` perto de <span class="no-tr">${esc(loc.label)}</span>`:''}.</b></p>
    ${meP?'<p class="hint">Você já está no mapa como impressor: assim que outros usuários pedirem, os pedidos aparecem em 🖨️ Painel do impressor.</p>':
    '<p class="hint">Tem uma impressora 3D? Entre na rede como impressor: você aparece no mapa (só com a posição aproximada) e recebe pedidos com pagamento em créditos garantidos por reserva.</p><div class="bar"><button class="b k" data-n="beprinter">🖨️ Quero ser impressor</button></div>'}</div>`;
   applyLang($('#nlist',np));np.__rows=rows;return drawMap($('#nmap',np),rows,loc)}
  $('#nlist',np).innerHTML=rows.length?rows.map(r=>`<div class="note prow" data-u="${r.user_id}"><div class="bar" style="margin:0"><b class="no-tr">🖨️ ${esc(r.name)}</b><span class="hint no-tr">${esc(r.city)}${r.region?' / '+esc(r.region):''}${r.km!=null?' · ≈ '+r.km+' km':''}</span><span class="hint">· ${r.done} entregas</span></div>
    ${r.printers.map(p=>`<div class="hint no-tr">• ${esc(p.model)} (${esc(p.tech)})${p.volume[0]?` · ${p.volume.join('×')} mm`:''}${p.materials.length?' · '+esc(p.materials.join(', ')):''}${p.multicolor?' · multicor':''}</div>`).join('')}
    ${r.about?`<div class="no-tr">${esc(r.about)}</div>`:''}${r.price_note?`<div class="hint no-tr">💰 ${esc(r.price_note)}</div>`:''}
    <div class="bar" style="margin:6px 0 0"><span class="hint">Entrega: <span class="no-tr">${r.delivery.map(esc).join(', ')}</span></span>${r.mine?'<span class="hint">(você)</span>':`<button class="b" data-n="req" data-u="${r.user_id}">🖨️ Pedir impressão</button>`}</div></div>`).join(''):
   '<p class="hint">Ainda não há impressoras cadastradas. Tem uma impressora 3D? Cadastre-a em 🙋 Meu cadastro.</p>';applyLang($('#nlist',np));
  np.__rows=rows;drawMap($('#nmap',np),rows,loc)}
 async function drawMap(box,rows,loc){try{const L=await loadLeaflet();if(!box.isConnected)return;
   map=L.map(box,{attributionControl:true});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'© OpenStreetMap'}).addTo(map);
   const pts=[];rows.forEach(r=>{const m=L.circleMarker([r.lat,r.lon],{radius:9,color:'#ff5a5f',fillOpacity:.7}).addTo(map).bindTooltip(r.name+(r.km!=null?` · ≈ ${r.km} km`:''));
    m.on('click',()=>{const c=box.parentNode.querySelector(`.prow[data-u="${r.user_id}"]`);c&&(c.scrollIntoView({behavior:'smooth',block:'nearest'}),c.classList.add('hl'),setTimeout(()=>c.classList.remove('hl'),1500))});pts.push([r.lat,r.lon])});
   if(loc){L.circleMarker([loc.lat,loc.lon],{radius:7,color:'#2d7ff9',fillOpacity:1}).addTo(map).bindTooltip('Você');pts.push([loc.lat,loc.lon])}
   pts.length?map.fitBounds(pts,{maxZoom:12,padding:[24,24]}):map.setView([-15.8,-47.9],4)}
  catch{svgMap(box,rows,loc)}}
 // sem a biblioteca de mapa: esquema simples das posições relativas
 function svgMap(box,rows,loc){const pts=rows.map(r=>[r.lon,r.lat,r]);if(loc)pts.push([loc.lon,loc.lat,null]);if(!pts.length){box.innerHTML='';box.style.display='none';return}
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),sx=x1-x0,sy=y1-y0,W=600,H=220,X=x=>sx?20+(x-x0)/sx*(W-40):W/2,Y=y=>sy?H-20-(y-y0)/sy*(H-40):H/2;
  box.innerHTML=`<svg viewBox="0 0 ${W} ${H}" class="no-tr" role="img" aria-label="Posição aproximada das impressoras">${pts.map(([x,y,r])=>r?`<circle cx="${X(x)}" cy="${Y(y)}" r="8" fill="#ff5a5f"><title>${esc(r.name)}</title></circle>`:`<circle cx="${X(x)}" cy="${Y(y)}" r="6" fill="#2d7ff9"><title>Você</title></circle>`).join('')}</svg>`}
 async function locate(np,how){try{let loc;
   if(how==='geo'){say(np,'📍 Obtendo sua localização…');const p=await here(false),lat=+p.coords.latitude.toFixed(3),lon=+p.coords.longitude.toFixed(3),g=await placeOf(lat,lon);
    loc={lat,lon,label:g.city?(g.city+(g.region?' / '+g.region:'')):'minha localização'}}
   else{const q=$('#ncity',np).value.trim();if(!q)return;const g=await api('/api/geo?q='+encodeURIComponent(q));loc={lat:g.lat,lon:g.lon,label:g.city||q}}
   LS.set('myloc',loc);mapTab(np)}catch(x){say(np,'⚠ '+ERR.msg(x))}}

 /* ---------- pedir impressão ---------- */
 let pendingPart=null;
 function order(part){pendingPart=part;open('map');toast('Escolha uma impressora no mapa e clique em 🖨️ Pedir impressão.')}
 async function requestDlg(np,uid){const r=(np.__rows||[]).find(x=>x.user_id===uid);if(!r)return;
  const [mine,pub]=await Promise.all([api('/api/parts?scope=mine'),api('/api/parts?scope=public')]),all=[...mine,...pub.filter(p=>!mine.some(m=>m.id===p.id))];
  if(!all.length)return toast('Crie ou escolha uma peça no 🛠️ Estúdio Paramétrico primeiro.');
  const mats=[...new Set(r.printers.flatMap(p=>p.materials))],m=P3.modal(`<h2>🖨️ Pedir impressão a <span class="no-tr">${esc(r.name)}</span></h2>
   <label class="fld"><span>Peça</span><select id="op" class="no-tr">${all.map(p=>`<option value="${p.id}"${pendingPart&&pendingPart.id===p.id?' selected':''}>${p.official?'⭐ ':''}${esc(p.name)}${p.size_mm?' ('+P3.fmt(p.size_mm)+')':''}</option>`).join('')}</select></label>
   ${r.printers.length>1?`<label class="fld"><span>Impressora</span><select id="opr" class="no-tr"><option value="">Qualquer uma</option>${r.printers.map(p=>`<option value="${p.id}">${esc(p.model)}</option>`).join('')}</select></label>`:''}
   <div class="frm2"><label>Quantidade<input id="oq" type="number" min="1" max="100" value="1"></label>
   <label>Material<select id="om" class="no-tr"><option value="">Tanto faz</option>${mats.map(x=>`<option>${esc(x)}</option>`).join('')}</select></label>
   <label>Cor<input id="oc" maxlength="30" class="no-tr" placeholder="ex.: vermelho"></label>
   <label>Entrega<select id="od">${r.delivery.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></label></div>
   <label class="fld"><span>Observações</span><textarea id="on" rows="3" maxlength="800" class="no-tr" placeholder="Prazo, acabamento, uso da peça…"></textarea></label>
   <p class="hint">O impressor responde com um orçamento em créditos. Você só paga (os créditos ficam reservados) quando aceitar; ele recebe quando ler o QR Code da entrega.</p>
   <div class="bar"><button class="b k" id="ogo">📨 Enviar pedido</button></div>`);
  $('#ogo',m.el).onclick=async e=>{e.target.disabled=true;try{const pr=$('#opr',m.el);
   const res=await api('/api/orders',{method:'POST',body:JSON.stringify({printer_uid:uid,printer_id:pr&&pr.value?+pr.value:null,part_id:+$('#op',m.el).value,qty:+$('#oq',m.el).value||1,
    material:$('#om',m.el).value,color:$('#oc',m.el).value.trim(),delivery:$('#od',m.el).value,notes:$('#on',m.el).value.trim()})});
   pendingPart=null;m.close();toast('Pedido enviado! Acompanhe em 📦 Meus pedidos.');show('mine')}catch(x){e.target.disabled=false;toast(ERR.msg(x))}}}

 /* ---------- pedidos (solicitante e impressor) ---------- */
 async function orders(np,role){np.innerHTML='<p class="hint">Carregando…</p>';
  try{const rows=await api('/api/orders?role='+role);
   np.innerHTML=(role==='printer'?`<p class="hint">Pedidos que chegaram para você. Orce, imprima e, na entrega, leia o QR Code de quem recebe: os créditos caem na sua carteira.</p>`:'')+`<p class="hint nm"></p>`+
    (rows.length?rows.map(o=>{const s=OSTATUS[o.status]||['',o.status];return`<div class="note orow" data-o="${o.id}"><div class="bar" style="margin:0"><img class="othumb" alt="" ${o.preview?`src="${esc(o.preview)}"`:''}>
     <span style="flex:1;min-width:0"><b class="no-tr">#${o.id} · ${esc(o.part_name)}</b> <span class="hint no-tr">× ${o.qty}</span><br>
     <span class="hint">${role==='printer'?'de':'para'} <span class="no-tr">${esc(role==='printer'?o.requester_name:o.printer_name)}${o.printer_city&&role!=='printer'?' · '+esc(o.printer_city):''} · ${P3.date(o.created_at)}</span></span></span>
     <span class="ost st-${o.status}"><span class="no-tr">${s[0]}</span> ${s[1]}</span>${o.price?`<b class="no-tr">${o.price} cr</b>`:''}</div></div>`}).join(''):
     `<p class="hint">${role==='printer'?'Nenhum pedido recebido. Para receber, ative o perfil de impressor em 🙋 Meu cadastro.':'Você ainda não pediu impressões. Escolha uma impressora em 🗺️ Impressoras.'}</p>`);applyLang(np)}
  catch(x){np.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}
 async function orderDlg(id){let o;try{o=await api('/api/orders/'+id)}catch(x){return toast(ERR.msg(x))}
  const pr=o.role==='printer',s=OSTATUS[o.status]||['',o.status],qr=o.code?location.origin+'/#qr='+o.id+'.'+o.code:'';
  const acts=pr?{requested:['quote','decline'],quoted:['quote','decline'],accepted:['printing','ready','deliver','pcancel'],printing:['ready','deliver','pcancel'],ready:['deliver','pcancel']}[o.status]||[]:
   {requested:['rcancel'],quoted:['accept','rcancel'],accepted:['rcancel']}[o.status]||[];
  const B={quote:'<button class="b g" data-a="quote">💬 Enviar orçamento</button>',decline:'<button class="b" style="background:#c0392b" data-a="decline">Recusar</button>',
   printing:'<button class="b g" data-a="printing">🖨️ Comecei a imprimir</button>',ready:'<button class="b g" data-a="ready">📦 Está pronto</button>',
   deliver:'<button class="b k" data-a="deliver">✅ Confirmar entrega (QR)</button>',pcancel:'<button class="b" style="background:#c0392b" data-a="cancel">Cancelar e devolver créditos</button>',
   accept:`<button class="b k" data-a="accept">✅ Aceitar e pagar ${o.price} créditos</button>`,rcancel:'<button class="b" style="background:#c0392b" data-a="cancel">Cancelar pedido</button>'};
  const m=P3.modal(`<h2>#<span class="no-tr">${o.id}</span> · <span class="no-tr">${esc(o.part_name)}</span></h2>
   <p><span class="ost st-${o.status}"><span class="no-tr">${s[0]}</span> ${s[1]}</span></p>
   <p class="hint">${pr?'Pedido de':'Impressor:'} <b class="no-tr">${esc(pr?o.requester_name:o.printer_name)}</b>${o.printer_model?' · <span class="no-tr">'+esc(o.printer_model)+'</span>':''} · quantidade <b class="no-tr">${o.qty}</b>${o.material?' · <span class="no-tr">'+esc(o.material)+'</span>':''}${o.color?' · <span class="no-tr">'+esc(o.color)+'</span>':''} · entrega: <span class="no-tr">${esc(o.delivery)}</span></p>
   ${o.notes?`<p class="no-tr note">${esc(o.notes)}</p>`:''}
   ${o.price?`<p>💰 Orçamento: <b class="no-tr">${o.price} créditos</b>${o.eta_days!=null?` · prazo <b class="no-tr">${o.eta_days}</b> dia(s)`:''}${o.quote_note?` · <span class="no-tr">${esc(o.quote_note)}</span>`:''}</p>`:''}
   ${qr?`<div class="qrbox"><div class="qr no-tr">${QR.svg(qr,{label:'QR Code da entrega'})}</div><div><b>Código da entrega</b><div class="code no-tr">${o.code.slice(0,4)}-${o.code.slice(4)}</div>
    <p class="hint">Quando receber a peça, mostre este QR Code (ou o código) ao impressor. Ao ler, ele confirma a entrega e recebe os créditos. Não mostre antes de receber.</p></div></div>`:''}
   <div class="bar">${acts.map(a=>B[a]).join('')}${o.part_id?'<button class="b g" data-a="stl">⬇️ STL da peça</button>':''}</div><p class="hint nm"></p>
   <h4 style="margin:10px 0 4px">💬 Conversa do pedido</h4><p class="hint">Combine aqui o endereço ou o ponto de entrega: ele não aparece em nenhum outro lugar.</p>
   <div class="olog no-tr"></div><div class="bar"><input class="omsg" maxlength="1000" placeholder="Mensagem…" style="flex:1"><button class="b" data-a="msg">Enviar</button></div>`);
  const log=$('.olog',m.el),loadMsgs=async()=>{try{const ms=await api(`/api/orders/${id}/messages`);log.innerHTML=ms.length?ms.map(x=>`<div class="${x.mine?'me':''}"><b>${esc(x.mine?'eu':x.author)}:</b> ${esc(x.body)}</div>`).join(''):'<span class="hint">Sem mensagens.</span>';log.scrollTop=1e9}catch{}};
  loadMsgs();const iv=setInterval(()=>m.el.isConnected?loadMsgs():clearInterval(iv),15000);
  const done=t=>{m.close();toast(t);show(tab)};
  m.el.addEventListener('keydown',e=>{if(e.target.classList.contains('omsg')&&e.key==='Enter')m.el.querySelector('[data-a=msg]').click()});
  m.el.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,nm=$('.nm',m.el);
   try{
    if(a==='msg'){const i=$('.omsg',m.el);if(!i.value.trim())return;await api(`/api/orders/${id}/messages`,{method:'POST',body:JSON.stringify({body:i.value})});i.value='';return loadMsgs()}
    if(a==='stl'){nm.textContent='Gerando STL…';const p=await api('/api/parts/'+o.part_id);P3.saveSTL(await P3.tris(p),p.name);nm.textContent='';return}
    if(a==='quote'){const price=+prompt('Preço em créditos (inteiro):',o.price||'');if(!(price>0))return;const eta=+prompt('Prazo em dias:',o.eta_days??3)||0,note=prompt('Observação do orçamento (opcional):',o.quote_note||'')||'';
     await api(`/api/orders/${id}/quote`,{method:'POST',body:JSON.stringify({price:Math.round(price),eta_days:Math.round(eta),note})});return done('Orçamento enviado.')}
    if(a==='decline'){if(confirm('Recusar este pedido?')){await api(`/api/orders/${id}/decline`,{method:'POST'});done('Pedido recusado.')}return}
    if(a==='printing'||a==='ready'){await api(`/api/orders/${id}/status`,{method:'POST',body:JSON.stringify({status:a})});return done('Status atualizado.')}
    if(a==='accept'){if(!confirm(`Reservar ${o.price} créditos da sua carteira para este pedido?`))return;await api(`/api/orders/${id}/accept`,{method:'POST'});m.close();toast('Pedido pago! Os créditos ficam reservados até a entrega.');show('mine');return orderDlg(id)}
    if(a==='cancel'){if(confirm(o.status==='requested'||o.status==='quoted'?'Cancelar o pedido?':'Cancelar? Os créditos reservados voltam para quem pediu.')){await api(`/api/orders/${id}/cancel`,{method:'POST'});done('Pedido cancelado.')}return}
    if(a==='deliver'){m.close();return deliverDlg(id)}
   }catch(x){nm.textContent='⚠ '+ERR.msg(x)}})}
 // impressor confirma a entrega: lê o QR com a câmera (se o navegador souber ler QR) ou digita o código
 function deliverDlg(id,code0=''){const canScan='BarcodeDetector' in window&&navigator.mediaDevices;
  const m=P3.modal(`<h2>✅ Confirmar entrega do pedido #<span class="no-tr">${id}</span></h2><p>Peça para quem recebeu mostrar o QR Code do pedido (em 📦 Meus pedidos).</p>
   ${canScan?'<div class="bar"><button class="b g" data-s="1">📷 Ler QR Code com a câmera</button></div><video class="scan" playsinline muted hidden></video>':
    '<p class="hint">Dica: aponte a câmera do celular para o QR. O link abre o blinknbrick e confirma a entrega na sua conta.</p>'}
   <div class="bar"><input class="dcode no-tr" maxlength="12" placeholder="ou digite o código (ex.: ABCD-2345)" value="${esc(code0)}" style="flex:1;text-transform:uppercase"><button class="b k" data-d="1">Confirmar</button></div><p class="hint nm"></p>`);
  let stream=null,stop=()=>{stream&&stream.getTracks().forEach(t=>t.stop());stream=null};m.el.__close=stop;
  const go=async code=>{const nm=$('.nm',m.el);try{const r=await api(`/api/orders/${id}/deliver`,{method:'POST',body:JSON.stringify({code})});stop();m.close();
   toast(r.already?'Esta entrega já estava confirmada.':`Entrega confirmada! +${r.credited} créditos na sua carteira.`);show('printer')}catch(x){nm.textContent='⚠ '+ERR.msg(x)}};
  m.el.addEventListener('click',async e=>{if(e.target.closest('[data-d]'))return go($('.dcode',m.el).value);
   if(e.target.closest('[data-s]')){const v=$('.scan',m.el);try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});v.srcObject=stream;v.hidden=false;await v.play();
     const det=new BarcodeDetector({formats:['qr_code']}),tick=async()=>{if(!stream)return;try{const c=await det.detect(v);if(c.length){const raw=c[0].rawValue,mm=/#qr=(\d+)\.([A-Z0-9]+)/i.exec(raw);
       if(mm&&+mm[1]!==id){$('.nm',m.el).textContent='⚠ Este QR é de outro pedido (#'+mm[1]+').';}else{stop();v.hidden=true;$('.dcode',m.el).value=mm?mm[2]:raw;return go(mm?mm[2]:raw)}}}catch{}setTimeout(tick,250)};tick()}
    catch(x){$('.nm',m.el).textContent='⚠ Câmera indisponível: '+ERR.msg(x)}}})}

 /* ---------- carteira ---------- */
 async function walletTab(np){np.innerHTML='<p class="hint">Carregando…</p>';
  try{const w=await api('/api/wallet'),money=c=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:w.currency.toUpperCase()}),K={purchase:'🛒 Compra',hold:'🔒 Reserva',refund:'↩️ Devolução',earn:'🖨️ Impressão entregue',admin:'🛠️ Ajuste'};
   np.innerHTML=`<div class="wal"><div><span class="hint">Saldo disponível</span><b class="no-tr">${w.balance} cr</b></div><div><span class="hint">Reservado em pedidos</span><b class="no-tr">${w.held} cr</b></div><div><span class="hint">A receber (impressões)</span><b class="no-tr">${w.incoming} cr</b></div></div>
    <h4>🛒 Comprar créditos</h4>${w.provider?`<div class="bar">${w.packs.map(p=>`<button class="b k" data-buy="${p.id}"><span class="no-tr">${p.credits} cr · ${money(p.cents)}</span></button>`).join('')}</div><p class="hint">${w.provider==='stripe'?'Pagamento seguro pelo Stripe (cartão, Pix e Link, conforme o painel).':'Pagamento pelo Mercado Pago.'} Os créditos entram assim que o pagamento é confirmado.</p>`:
     '<p class="hint">A compra de créditos ainda não está ativa neste servidor.</p>'}<p class="hint nm"></p>
    ${P3.role()==='admin'?`<h4>🛠️ Admin: adicionar ou tirar créditos</h4><div class="bar"><input id="ge" type="email" placeholder="e-mail" class="no-tr"><input id="ga" type="number" placeholder="créditos (+/−)" style="width:120px"><input id="gn" placeholder="motivo" class="no-tr"><button class="b g" data-n="grant">Lançar</button></div>`:''}
    <h4>📜 Extrato</h4>${w.tx.length?`<table class="tx"><tbody>${w.tx.map(t=>`<tr><td class="no-tr">${P3.date(t.created_at)}</td><td>${K[t.kind]||t.kind}${t.order_id?' <span class="no-tr">#'+t.order_id+'</span>':''}</td><td class="no-tr ${t.amount<0?'neg':'pos'}">${t.amount>0?'+':''}${t.amount}</td></tr>`).join('')}</tbody></table>`:'<p class="hint">Sem movimentações.</p>'}`;applyLang(np)}
  catch(x){np.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}

 /* ---------- meu cadastro (maker / impressor) ---------- */
 async function meTab(np){np.innerHTML='<p class="hint">Carregando…</p>';let M;try{M=await api('/api/maker/me')}catch(x){np.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`;return}
  const D={retirada:'🏠 Retirada no local',entrega:'🛵 Entrega em mãos',correio:'📮 Correio'};
  np.innerHTML=`<label class="ck"><input type="checkbox" id="mk"${M.is_maker?' checked':''}> <b>🧑‍🎨 Sou maker</b> <span class="hint">: apareço como criador(a) de peças na Rede 3D</span></label>
   <label class="ck"><input type="checkbox" id="mp"${M.is_printer?' checked':''}> <b>🖨️ Tenho impressora 3D</b> <span class="hint">: recebo pedidos de impressão</span></label>
   <div id="mpx"${M.is_printer?'':' hidden'}>
    <label class="ck"><input type="checkbox" id="ma"${M.accepting?' checked':''}> Aceitando pedidos agora</label>
    <label class="fld"><span>Endereço da impressora <span class="hint">(fica só no seu cadastro: ninguém vê)</span></span><input id="mad" maxlength="300" class="no-tr" value="${esc(M.address)}" placeholder="Rua, número, bairro"></label>
    <div class="frm2"><label>Cidade<input id="mci" maxlength="80" class="no-tr" value="${esc(M.city)}"></label><label>Estado<input id="mre" maxlength="80" class="no-tr" value="${esc(M.region)}"></label></div>
    <div class="bar"><button class="b g" data-n="mgeo">📍 Usar minha localização</button><button class="b g" data-n="maddr">🔎 Localizar pelo endereço</button><span class="hint no-tr" id="mll">${M.lat!=null?`📌 ${(+M.lat).toFixed(5)}, ${(+M.lon).toFixed(5)}`:'sem posição'}</span></div>
    <div id="mmap" class="nmap"></div><p class="hint">Clique no mapa para acertar o ponto. Os outros usuários veem só uma posição aproximada (~1 km) e a cidade.</p>
    <div class="bar">${Object.entries(D).map(([k,t])=>`<label class="ck"><input type="checkbox" data-dv="${k}"${(M.delivery.length?M.delivery:['retirada']).includes(k)?' checked':''}> ${t}</label>`).join('')}</div>
    <label class="fld"><span>Sobre o seu serviço</span><textarea id="mab" rows="2" maxlength="500" class="no-tr">${esc(M.about)}</textarea></label>
    <label class="fld"><span>Referência de preço</span><input id="mpn" maxlength="200" class="no-tr" value="${esc(M.price_note)}" placeholder="ex.: a partir de 5 créditos por peça pequena"></label></div>
   <div class="bar"><button class="b k" data-n="msave">💾 Salvar cadastro</button></div><p class="hint nm"></p>
   <div id="mpr"${M.is_printer?'':' hidden'}><h4>🖨️ Minhas impressoras</h4>${M.printers.map(p=>`<div class="note"><b class="no-tr">${esc(p.model)}</b> <span class="hint no-tr">${esc(p.tech)}${p.volume[0]?' · '+p.volume.join('×')+' mm':''}${p.materials.length?' · '+esc(p.materials.join(', ')):''}${p.multicolor?' · multicor':''}${p.active?'':' · pausada'}</span>
    <button class="b g" data-pe="${p.id}">Editar</button> <button class="b" style="background:#c0392b" data-pd="${p.id}">Remover</button></div>`).join('')||'<p class="hint">Nenhuma impressora ainda.</p>'}
    <button class="b g" data-pe="new">➕ Adicionar impressora</button></div>`;applyLang(np);
  const pos={lat:M.lat,lon:M.lon},mark=()=>{$('#mll',np).textContent=pos.lat!=null?`📌 ${(+pos.lat).toFixed(5)}, ${(+pos.lon).toFixed(5)}`:'sem posição';if(np.__pin)np.__pin.setLatLng([pos.lat,pos.lon]);else if(map&&pos.lat!=null)np.__pin=window.L.circleMarker([pos.lat,pos.lon],{radius:8,color:'#ff5a5f',fillOpacity:.9}).addTo(map);map&&pos.lat!=null&&map.setView([pos.lat,pos.lon],15)};
  np.__pos=pos;np.__mark=mark;np.__M=M;
  const mm=()=>{if(!$('#mmap',np)||$('#mpx',np).hidden||map)return;loadLeaflet().then(L=>{if(!$('#mmap',np))return;map=L.map($('#mmap',np));L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
   map.setView(pos.lat!=null?[pos.lat,pos.lon]:[-15.8,-47.9],pos.lat!=null?15:4);map.on('click',e=>{pos.lat=+e.latlng.lat.toFixed(6);pos.lon=+e.latlng.lng.toFixed(6);mark()});mark()}).catch(()=>{$('#mmap',np).style.display='none'})};
  mm();np.__mm=mm;
  np.onchange=e=>{if(e.target.id==='mp'){$('#mpx',np).hidden=$('#mpr',np).hidden=!e.target.checked;mm()}}}
 function printerDlg(np,p){const T={FDM:'FDM (filamento)',SLA:'SLA / resina',SLS:'SLS (pó)',outra:'Outra'};p=p||{model:'',tech:'FDM',materials:['PLA'],volume:[220,220,250],nozzle:.4,multicolor:false,active:true};
  const m=P3.modal(`<h2>🖨️ ${p.id?'Editar':'Adicionar'} impressora</h2><label class="fld"><span>Modelo</span><input id="pm" maxlength="80" class="no-tr" value="${esc(p.model)}" placeholder="ex.: Bambu Lab A1, Creality Ender 3 V3, Prusa MK4"></label>
   <div class="frm2"><label>Tecnologia<select id="pt">${Object.entries(T).map(([k,t])=>`<option value="${k}"${p.tech===k?' selected':''}>${t}</option>`).join('')}</select></label><label>Bico (mm)<input id="pz" type="number" step=".05" min="0" max="5" value="${p.nozzle}"></label>
   <label>Volume X (mm)<input id="px" type="number" min="0" max="2000" value="${p.volume[0]}"></label><label>Volume Y (mm)<input id="py" type="number" min="0" max="2000" value="${p.volume[1]}"></label><label>Volume Z (mm)<input id="pzz" type="number" min="0" max="2000" value="${p.volume[2]}"></label></div>
   <label class="fld"><span>Materiais <span class="hint">(separe por vírgula)</span></span><input id="pma" class="no-tr" value="${esc(p.materials.join(', '))}" placeholder="PLA, PETG, TPU, ABS"></label>
   <label class="ck"><input type="checkbox" id="pmc"${p.multicolor?' checked':''}> Imprime em várias cores (AMS/MMU)</label> <label class="ck"><input type="checkbox" id="pac"${p.active?' checked':''}> Disponível</label>
   <div class="bar"><button class="b k" id="psv">💾 Salvar</button></div><p class="hint nm"></p>`);
  $('#psv',m.el).onclick=async()=>{const b={model:$('#pm',m.el).value.trim(),tech:$('#pt',m.el).value,materials:$('#pma',m.el).value.split(',').map(s=>s.trim()).filter(Boolean).slice(0,12),
   vol_x:+$('#px',m.el).value||0,vol_y:+$('#py',m.el).value||0,vol_z:+$('#pzz',m.el).value||0,nozzle:+$('#pz',m.el).value||0,multicolor:$('#pmc',m.el).checked,active:$('#pac',m.el).checked};
   try{await api('/api/maker/printers'+(p.id?'/'+p.id:''),{method:p.id?'PUT':'POST',body:JSON.stringify(b)});m.close();show('me')}catch(x){$('.nm',m.el).textContent='⚠ '+ERR.msg(x)}}}
 // "Quero ser impressor": abre o cadastro já com a opção marcada e o mapa para posicionar a impressora
 function becomePrinter(){show('me');const t=setInterval(()=>{const np=el&&$('#np',el),mp=np&&$('#mp',np);if(!mp)return;clearInterval(t);
  if(!mp.checked){mp.checked=true;$('#mpx',np).hidden=$('#mpr',np).hidden=false;np.__mm&&np.__mm()}
  say(np,'Marque a posição da impressora (📍 Usar minha localização ou clique no mapa), confira a cidade e salve. Depois cadastre o modelo da impressora.');
  $('#mpx',np).scrollIntoView({behavior:'smooth',block:'start'})},60);setTimeout(()=>clearInterval(t),5000)}
 async function saveMe(np){const pos=np.__pos,dv=$$('[data-dv]',np).filter(x=>x.checked).map(x=>x.dataset.dv);
  const b={is_maker:$('#mk',np).checked,is_printer:$('#mp',np).checked,accepting:$('#ma',np).checked,address:$('#mad',np).value,city:$('#mci',np).value,region:$('#mre',np).value,
   lat:pos.lat,lon:pos.lon,delivery:dv,about:$('#mab',np).value,price_note:$('#mpn',np).value};
  try{const r=await api('/api/maker/me',{method:'PUT',body:JSON.stringify(b)});say(np,'✅ Cadastro salvo.');
   if(r.is_printer&&!r.printers.length)setTimeout(()=>printerDlg(np),300);else setTimeout(()=>show('me'),600)}catch(x){say(np,'⚠ '+ERR.msg(x))}}

 /* ---------- eventos ---------- */
 document.addEventListener('click',async e=>{if(!el||!el.contains(e.target))return;const np=$('#np',el),b=e.target.closest('[data-n],[data-o],[data-buy],[data-pe],[data-pd]');if(!b)return;const d=b.dataset;
  try{
   if(d.o)return orderDlg(+d.o);
   if(d.buy){b.disabled=true;try{const w=await api('/api/wallet');await PAY.buy(w.packs.find(p=>p.id===d.buy),()=>show('wallet'))}finally{b.disabled=false}return}
   if(d.pe)return printerDlg(np,d.pe==='new'?null:np.__M.printers.find(p=>p.id===+d.pe));
   if(d.pd){if(confirm('Remover esta impressora?')){await api('/api/maker/printers/'+d.pd,{method:'DELETE'});show('me')}return}
   switch(d.n){
    case 'geo':case 'city':return locate(np,d.n);
    case 'req':return requestDlg(np,+d.u);
    case 'grant':{const r=await api('/api/admin/credits',{method:'POST',body:JSON.stringify({email:$('#ge',np).value.trim(),amount:Math.round(+$('#ga',np).value),note:$('#gn',np).value})});toast('Lançado. Saldo do usuário: '+r.balance);return show('wallet')}
    case 'mgeo':{say(np,'📍 Obtendo sua localização…');const p=await here(true);np.__pos.lat=+p.coords.latitude.toFixed(6);np.__pos.lon=+p.coords.longitude.toFixed(6);np.__mark();
     const g=await placeOf(np.__pos.lat,np.__pos.lon);if(g.city&&!$('#mci',np).value)$('#mci',np).value=g.city;if(g.region&&!$('#mre',np).value)$('#mre',np).value=g.region;
     return say(np,'📍 Posição marcada'+(g.city?` em ${g.city}`:'')+'. Ajuste clicando no mapa se precisar e salve o cadastro.')}
    case 'beprinter':return becomePrinter();
    case 'maddr':{const q=[$('#mad',np).value,$('#mci',np).value,$('#mre',np).value].filter(Boolean).join(', ');if(!q)return say(np,'Preencha endereço e cidade.');
     const g=await api('/api/geo?q='+encodeURIComponent(q));np.__pos.lat=g.lat;np.__pos.lon=g.lon;if(!$('#mci',np).value)$('#mci',np).value=g.city;if(!$('#mre',np).value)$('#mre',np).value=g.region;
     say(np,'📍 Ponto aproximado do endereço: ajuste clicando no mapa se precisar.');return np.__mark()}
    case 'msave':return saveMe(np)}
  }catch(x){say(np,'⚠ '+ERR.msg(x));b.disabled=false}});
 document.addEventListener('keydown',e=>{if(el&&e.target.id==='ncity'&&e.key==='Enter')locate($('#np',el),'city')});

 /* ---------- links: QR da entrega e volta do Stripe ---------- */
 function hash(h){let m=/^#qr=(\d{1,9})\.([A-Za-z0-9]{4,12})$/.exec(h);
  if(m){history.replaceState(null,'',location.pathname);if(!ok()){toast('Entre na sua conta (🔐) e abra o link do QR de novo.');return true}
   open('printer');api('/api/orders/'+m[1]).then(o=>o.role==='printer'?deliverDlg(+m[1],m[2]):toast('Este QR é para o impressor do pedido ler na entrega.')).catch(x=>toast(ERR.msg(x)));return true}
  // volta do banco (3D Secure, Pix) para o formulário do Stripe: confere as sessões pendentes
  m=/^#wallet=(ok|cancel)$/.exec(h);
  if(m){history.replaceState(null,'',location.pathname);open('wallet');
   if(m[1]==='ok'&&ok())PAY.checkAll().then(n=>{toast(n?'Pagamento confirmado ✓ Créditos adicionados.':'Pagamento em processamento: os créditos entram assim que for confirmado.');show('wallet')});
   else if(m[1]==='cancel')toast('Compra cancelada.');return true}
  return false}
 // volta do Mercado Pago: ?mp=success&payment_id=…
 (()=>{const q=new URLSearchParams(location.search),pid=q.get('payment_id');if(!q.get('mp'))return;history.replaceState(null,'',location.pathname+location.hash);
  if(q.get('mp')==='failure')return setTimeout(()=>toast('Pagamento não concluído.'),500);
  if(pid&&/^\d+$/.test(pid)&&ok())api('/api/wallet/confirm-mp',{method:'POST',body:JSON.stringify({payment_id:pid})}).then(r=>toast(r.paid?'Pagamento confirmado ✓ Créditos adicionados.':'Pagamento em processamento: os créditos entram assim que o Mercado Pago confirmar.')).catch(x=>toast(ERR.msg(x)))})();

 /* ---------- avisos: pedidos novos (impressor) e orçamentos recebidos (solicitante) ---------- */
 let seen=null;async function poll(){if(!ok())return;try{const [a,b]=await Promise.all([api('/api/orders?role=printer'),api('/api/orders?role=requester')]),
   n={req:a.filter(o=>o.status==='requested').length,quo:b.filter(o=>o.status==='quoted').length};
   if(PAY.pend().length&&await PAY.checkAll())toast('Pagamento confirmado ✓ Créditos adicionados à sua carteira.');
   if(seen){if(n.req>seen.req)toast(`🖨️ Novo pedido de impressão! Veja em Rede 3D → Painel do impressor.`);if(n.quo>seen.quo)toast(`💬 Você recebeu um orçamento! Veja em Rede 3D → Meus pedidos.`)}seen=n}catch{}}
 setInterval(poll,60000);setTimeout(poll,4000);
 return{mod,open,show,order,hash,becomePrinter:()=>{open();becomePrinter()}}})();

(window.EXTRA_MODULES=window.EXTRA_MODULES||[]).push(
 {id:'parts',icon:'🛠️',title:'Estúdio Paramétrico',color:'#16a085',w:820,h:620,render:partsMod},
 {id:'net',icon:'🛰️',title:'Rede 3D',color:'#2c3e50',w:760,h:620,render:b=>NET.mod(b)});
