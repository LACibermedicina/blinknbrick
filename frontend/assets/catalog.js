'use strict';
/* Catálogo externo como REFERÊNCIA de planejamento (diretrizes de PI, docs/DIRETRIZES-PI.md), usado pelo
   🗺️ Planejamento Virtual e pelo 📸 Identificar por imagem. Nenhuma geometria de peça comercial é usada: cada peça vira o
   modelo neutro {gridX, gridY, heightUnits, interfaceType} e é desenhada como Bloco Paramétrico Customizado (mesh.js → block);
   formas sem equivalente e itens protegidos aparecem como volume de referência, sem exportação 3D.
   Usa $, $$, esc, api, LS, toast, applyLang, openWin (app.js), MESH (mesh.js) e P3/UGC (market.js).
   Créditos: dados do Rebrickable; reconhecimento Brickognize; BrickLink e BrickOwl só por links. */
const CAT=(()=>{
 const meshes=new Map(),pending=new Map();let colorsP=null,colorMap=null;
 const colors=()=>colorsP||(colorsP=api('/api/catalog/colors').then(a=>{colorMap=new Map(a.map(c=>[c.id,c]));return a}).catch(e=>{colorsP=null;throw e}));
 const rgb=id=>{const c=colorMap&&colorMap.get(+id);return c?'#'+c.rgb:({0:'#05131d',1:'#0055bf',2:'#237841',4:'#c91a09',14:'#f2cd37',15:'#ffffff',71:'#a0a5a9',72:'#6c6e68'})[id]||'#a0a5a9'};
 const isTrans=id=>!!(colorMap&&colorMap.get(+id)?.trans);
 // geometria de planejamento a partir do modelo neutro (nunca do código da peça); guardada por modelo
 const key=m=>[m.gridX,m.gridY,m.heightUnits,m.interfaceType].join('|');
 function proxy(m){m=m||{gridX:1,gridY:1,heightUnits:3,interfaceType:'reference'};const k=key(m);if(meshes.has(k))return meshes.get(k);
  const ref=!m.export3d||m.interfaceType==='reference',p={gx:m.gridX,gy:m.gridY,hu:m.heightUnits,iface:ref?'smooth':m.interfaceType,hollow:!ref&&m.gridX*m.gridY<=16};
  // o motor compartilha vértices entre triângulos: cria cópias já centralizadas (nunca desloca o mesmo vértice duas vezes)
  const raw=MESH.build('block',p),b=MESH.bounds(raw),o=[(b.lo[0]+b.hi[0])/2,(b.lo[1]+b.hi[1])/2,b.lo[2]],
   tris=raw.map(t=>t.map(v=>[v[0]-o[0],v[1]-o[1],v[2]-o[2]]));
  const out={tris,col:new Uint16Array(tris.length).fill(16),w:m.gridX,l:m.gridY,h:m.heightUnits*3.2,ref,protected:!!m.protected};
  meshes.set(k,out);if(meshes.size>200)meshes.delete(meshes.keys().next().value);return out}
 // modelos de várias peças (montagens salvas antes de guardar o modelo junto)
 async function models(parts){const u=[...new Set(parts)].slice(0,300);if(!u.length)return{};return api('/api/catalog/models?'+u.map(p=>'p='+encodeURIComponent(p)).join('&'))}
 const refsHTML=r=>`<span class="refs no-tr"><a href="${esc(r.rebrickable)}" target="_blank" rel="noopener">Rebrickable</a> · <a href="${esc(r.bricklink)}" target="_blank" rel="noopener">BrickLink</a> · <a href="${esc(r.brickowl)}" target="_blank" rel="noopener">BrickOwl</a></span>`;
 const credit='<p class="hint credit">Catálogo de referência: dados do <a href="https://rebrickable.com" target="_blank" rel="noopener">Rebrickable</a> · reconhecimento: <a href="https://brickognize.com" target="_blank" rel="noopener">Brickognize</a> · links para BrickLink e BrickOwl. Uso só para planejamento: a geometria 3D é sempre gerada pelo Estúdio Paramétrico.</p>';
 const REF_MSG='Referência Visual de Planejamento Virtual (Exportação 3D indisponível)';
 const imgTag=(src,alt='')=>`<img loading="lazy" alt="${esc(alt)}" src="${esc(src||'')}">`;
 // peça customizada (Estúdio Paramétrico) para as montagens: malha centrada, área em pinos e altura em mm.
 // Malhas muito pesadas (relevo de foto, STL) viram uma caixa do mesmo tamanho na montagem; o STL da peça continua completo.
 const customs=new Map(),CP=8,MAXT=4000;
 const cpId=p=>{const m=/^cp:(\d+)$/.exec(p||'');return m?+m[1]:null};
 async function custom(id){if(customs.has(id))return customs.get(id);const pr=(async()=>{const part=await api('/api/parts/'+id),raw=part.kind==='shape'?MESH.shapeLite(part.params||{}):await P3.tris(part),b=MESH.bounds(raw);
  const o=[(b.lo[0]+b.hi[0])/2,(b.lo[1]+b.hi[1])/2,b.lo[2]],sz=b.size,w=Math.max(1,Math.round(sz[0]/CP)),l=Math.max(1,Math.round(sz[1]/CP));let tris,simple=false;
  if(raw.length<=MAXT||part.kind==='shape'){tris=raw.map(t=>t.map(v=>[v[0]-o[0],v[1]-o[1],v[2]-o[2]]));if(raw.hex)tris.hex=raw.hex}
  else{simple=true;const hx=sz[0]/2,hy=sz[1]/2,h=sz[2],v=(i,j,k)=>[i?hx:-hx,j?hy:-hy,k?h:0],q=(a,b,c,d)=>[[a,b,c],[a,c,d]];
   tris=[...q(v(0,0,0),v(0,1,0),v(1,1,0),v(1,0,0)),...q(v(0,0,1),v(1,0,1),v(1,1,1),v(0,1,1)),...q(v(0,0,0),v(1,0,0),v(1,0,1),v(0,0,1)),...q(v(0,1,0),v(0,1,1),v(1,1,1),v(1,1,0)),...q(v(0,0,0),v(0,0,1),v(0,1,1),v(0,1,0)),...q(v(1,0,0),v(1,1,0),v(1,1,1),v(1,0,1))]}
  // personagem: cada triângulo com a própria cor (pele, cabelo, roupa…); demais peças: a cor escolhida na montagem (16)
  return{tris,col:tris.hex?tris.hex.slice():new Uint16Array(tris.length).fill(16),w,l,h:sz[2],ref:false,custom:true,simple,noCull:true,name:part.name,author:part.author}})();
  customs.set(id,pr);pr.catch(()=>customs.delete(id));return pr}
 // a categoria "Peças customizadas" do catálogo: as compartilhadas por todos e as suas
 const customList=(q='',off=0,scope='all')=>api('/api/parts?'+new URLSearchParams({scope,q,limit:60,offset:off}));
 return{colors,rgb,isTrans,proxy,models,refsHTML,credit,imgTag,REF_MSG,custom,customList,cpId}})();
// o onerror inline das miniaturas não roda com a CSP: trata o erro de imagem por delegação
document.addEventListener('error',e=>{const t=e.target;if(t.tagName==='IMG'&&t.closest('.cgrid,.rcand,.inv'))t.classList.add('noimg')},true);

/* ======================= 📸 Identificar por imagem (Planejamento Virtual · referência externa) ======================= */
function importMod(el){
 el.innerHTML=`<div class="area area-plan">🗺️ <b>Planejamento Virtual</b> · Referência externa</div><p class="hint">Fotografe uma peça (de preferência sozinha, sobre fundo liso). O app identifica a referência no catálogo, mostra os links (Rebrickable, BrickLink, BrickOwl) e você pode guardá-la no repertório ou usá-la no planejamento. Para imprimir, o 🛠️ Estúdio Paramétrico gera uma Peça Compatível de desenho próprio com as mesmas medidas de encaixe, ou uma peça nova a partir da foto.</p>
  <div class="drop" tabindex="0" role="button" aria-label="Escolher fotos de peças"><b>📸 Solte fotos aqui</b><span class="hint">ou clique para escolher (várias de uma vez)</span></div>
  <div class="bar"><label>Cor para o repertório <select id="icol" class="no-tr"></select></label><button class="b g" data-i="inv">📦 Meu repertório</button></div>
  <div id="ilist"></div>${CAT.credit}`;
 const list=$('#ilist',el),sel=$('#icol',el);
 CAT.colors().then(cs=>{sel.innerHTML=cs.map(c=>`<option value="${c.id}"${c.id===71?' selected':''}>${esc(c.name)}</option>`).join('')}).catch(()=>{});
 const drop=$('.drop',el);
 const take=async files=>{for(const f of [...files].filter(f=>/^image\//.test(f.type)).slice(0,12))await one(f)};
 drop.onclick=()=>{const i=document.createElement('input');i.type='file';i.accept='image/*';i.multiple=true;i.onchange=()=>take(i.files);i.click()};
 drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();drop.click()}};
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('on')};drop.ondragleave=()=>drop.classList.remove('on');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('on');take(e.dataTransfer.files)};
 async function one(f){const card=document.createElement('div');card.className='note icard';list.prepend(card);
  const url=await P3.readURL(f),img=await P3.img(url),px=P3.pixels(img,1024),cv=document.createElement('canvas');cv.width=px.width;cv.height=px.height;cv.getContext('2d').putImageData(px,0,0);
  const small=cv.toDataURL('image/jpeg',.85);card.__img=img;card.__name=f.name.replace(/\.[^.]+$/,'').slice(0,60);
  card.innerHTML=`<div class="bar" style="margin:0;align-items:flex-start"><img class="ithumb" alt="Foto enviada" src="${small}"><div style="flex:1;min-width:0"><b class="no-tr">${esc(f.name)}</b><div class="rc hint">🔎 Reconhecendo a peça…</div></div></div>`;
  try{const r=await api('/api/catalog/recognize',{method:'POST',body:JSON.stringify({image:small})});card.__items=r.items;render(card,r.items)}
  catch(x){render(card,[],ERR.msg(x))}}
 function render(card,items,err){const rc=$('.rc',card);
  rc.innerHTML=(items.length?`<div class="rcand">${items.slice(0,3).map((it,i)=>`<div class="rci${i?'':' best'}" data-part="${esc(it.part_num)}" data-name="${esc(it.name)}">${CAT.imgTag(it.img,it.name)}
    <div style="flex:1;min-width:0"><b class="no-tr">${esc(it.name)}</b><div class="hint no-tr">#${esc(it.part_num)}${it.category?' · '+esc(it.category):''} · ${Math.round(it.score*100)}% de confiança${it.in_catalog?'':' · fora do catálogo local'}</div>${CAT.refsHTML(it.refs)}
    ${it.model&&!it.model.export3d?`<div class="refonly">🔒 ${esc(it.model.protected?CAT.REF_MSG:it.model.reason||CAT.REF_MSG)}</div>`:''}
    <div class="bar" style="margin:4px 0 0">${it.in_catalog?'<button class="b k" data-i="add">➕ Repertório</button><button class="b g" data-i="use">🗺️ Planejar</button>':''}${it.in_catalog&&it.model&&it.model.export3d?'<button class="b g" data-i="gen">🛠️ Gerar Peça Compatível no Estúdio</button>':''}</div></div></div>`).join('')}</div>`:
   `<p>${err?'⚠ '+esc(err):'Não reconheci esta peça no catálogo.'}</p>`)+
   `<details class="gen"${items.length?'':' open'}><summary>✨ Criar uma peça nova a partir desta foto (Estúdio Paramétrico)</summary><div class="bar">
     <button class="b g" data-g="cartoon">🎨 Cartoon 3D</button><button class="b g" data-g="relief">🏔️ Relevo</button><button class="b g" data-g="litho">💡 Litofania</button><button class="b g" data-g="silhouette">✂️ Silhueta</button><button class="b g" data-g="ai">🤖 Medidas pela IA</button></div></details>`;
  applyLang(card)}
 el.addEventListener('click',async e=>{const b=e.target.closest('[data-i],[data-g]');if(!b)return;const card=b.closest('.icard'),ci=b.closest('[data-part]'),part=ci&&ci.dataset.part,name=ci&&ci.dataset.name;
  try{switch(b.dataset.i){
   case 'inv':return invDlg();
   case 'add':{const r=await api('/api/inventory',{method:'POST',body:JSON.stringify({part_num:part,color_id:+sel.value||71,qty:1})});return toast(`Adicionada ao repertório (agora você tem ${r.qty}).`)}
   case 'use':return BUILD.open(part,name,(card.__items||[]).find(x=>x.part_num===part)?.model);
   case 'gen':{// o servidor confere a trava de categorias e devolve só o modelo neutro
    const m=await api('/api/catalog/parts/'+encodeURIComponent(part)+'/model');openWin(MODULES.find(x=>x.id==='parts'));const body=$('.win[data-id=parts] .body');
    return body&&body.__seed&&body.__seed({kind:'block',params:MESH.cleanParams('block',{gx:m.gridX,gy:m.gridY,hu:m.heightUnits,iface:m.interfaceType}),
     name:`Bloco ${m.gridX}×${m.gridY}${m.interfaceType==='slope45'?' rampa':m.interfaceType==='smooth'?' liso':''}`,descr:'Peça Compatível gerada pelo Estúdio Paramétrico (Sistema de Encaixe Padrão 8mm).',vis:'private',opts:{},ref:part})}}
   if(b.dataset.g){const g=b.dataset.g,w=openWin(MODULES.find(m=>m.id==='parts'));const body=$('.win[data-id=parts] .body');
    if(g==='ai')return body&&body.__drawing&&body.__drawing(card.__img);
    return body&&body.__seed&&body.__seed({kind:g,params:MESH.cleanParams(g,{}),name:card.__name,descr:'',vis:'private',opts:{colors:4,outline:true,threshold:null,invert:false},src:card.__img})}
  }catch(x){toast(ERR.msg(x))}});
 async function invDlg(){let rows=[];try{rows=await api('/api/inventory')}catch(x){return toast(ERR.msg(x))}
  const m=P3.modal(`<h2>📦 Meu repertório</h2><p class="hint">As peças que você tem. Na Montagem, ative "Só meu repertório" para montar só com elas.</p>
   <div class="inv">${rows.length?rows.map(r=>`<div class="bar" data-p="${esc(r.part_num)}" data-c="${r.color_id}">${CAT.imgTag(r.img,r.name)}<span class="sw" style="background:#${esc(r.rgb||'999999')}"></span><span style="flex:1" class="no-tr">${esc(r.name||r.part_num)} <span class="hint">#${esc(r.part_num)} · ${esc(r.color||'')}</span></span>
    <button class="b g" data-q="-1" aria-label="Menos uma">−</button><b class="no-tr">${r.qty}</b><button class="b g" data-q="1" aria-label="Mais uma">+</button></div>`).join(''):'<p class="hint">Vazio. Reconheça peças por foto ou adicione pela Montagem.</p>'}</div>`);
  m.el.addEventListener('click',async e=>{const q=e.target.closest('[data-q]');if(!q)return;const row=q.closest('[data-p]');
   try{const r=await api('/api/inventory',{method:'POST',body:JSON.stringify({part_num:row.dataset.p,color_id:+row.dataset.c,qty:+q.dataset.q})});r.qty?row.querySelector('b').textContent=r.qty:row.remove()}catch(x){toast(ERR.msg(x))}})}
}
(window.EXTRA_MODULES=window.EXTRA_MODULES||[]).push({id:'imgimp',icon:'📸',title:'Identificar por imagem',color:'#8e44ad',w:640,h:620,render:importMod});
