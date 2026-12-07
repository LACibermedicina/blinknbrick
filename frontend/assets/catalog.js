'use strict';
/* Catálogo de peças (Rebrickable + LDraw) compartilhado pelos painéis de Montagem e Importar por imagem,
   e o painel 📸 Importar por imagem. Usa em tempo de execução $, $$, esc, api, LS, toast, applyLang, openWin (app.js),
   BM (bm-core.js), MESH/V3D (mesh.js, view3d.js) e P3 (market.js). Créditos: dados do Rebrickable, geometria LDraw (CC BY 4.0),
   reconhecimento Brickognize; BrickLink e BrickOwl só por links. */
const CAT=(()=>{
 const meshes=new Map(),pending=new Map();let colorsP=null,colorMap=null;
 const colors=()=>colorsP||(colorsP=api('/api/catalog/colors').then(a=>{colorMap=new Map(a.map(c=>[c.id,c]));return a}).catch(e=>{colorsP=null;throw e}));
 const rgb=id=>{const c=colorMap&&colorMap.get(+id);return c?'#'+c.rgb:({0:'#05131d',1:'#0055bf',2:'#237841',4:'#c91a09',14:'#f2cd37',15:'#ffffff',71:'#a0a5a9',72:'#6c6e68'})[id]||'#a0a5a9'};
 const isTrans=id=>!!(colorMap&&colorMap.get(+id)?.trans);
 // malha de reserva quando a biblioteca LDraw não responde: tijolos, placas e azulejos pelo nome (geometria do BM)
 function fallback(part,name){const m=/(brick|plate|tile)[^\d]*(\d+)\s*x\s*(\d+)/i.exec(name||'');
  const w=m?+m[2]:1,l=m?+m[3]:1,t=m&&/brick/i.test(m[1])?'b':'p';let T=BM.stlTris(Math.min(w,l),Math.max(w,l),t,0,false);
  if(m&&/tile/i.test(m[1]))T=T.filter(tr=>tr.every(v=>v[2]<=3.2001));
  return{tris:T,col:new Uint16Array(T.length).fill(16),ldraw:false}}
 function parse(buf){const dv=new DataView(buf),n=dv.getUint32(0,true),pos=new Float32Array(buf.slice(4,4+n*36)),col=new Uint16Array(buf.slice(4+n*36,4+n*36+n*2));
  const T=new Array(n);for(let i=0;i<n;i++){const o=i*9;T[i]=[[pos[o],pos[o+1],pos[o+2]],[pos[o+3],pos[o+4],pos[o+5]],[pos[o+6],pos[o+7],pos[o+8]]]}return{tris:T,col,ldraw:true}}
 // normaliza: centro em X/Y, base em z=0; pegada em pinos e altura do corpo (sem os pinos) para empilhar
 function meta(m){const b=MESH.bounds(m.tris),off=[(b.lo[0]+b.hi[0])/2,(b.lo[1]+b.hi[1])/2,b.lo[2]];
  for(const t of m.tris)for(const v of t){v[0]-=off[0];v[1]-=off[1];v[2]-=off[2]}
  const H=b.size[2],w=Math.max(1,Math.round(b.size[0]/8)),l=Math.max(1,Math.round(b.size[1]/8)),h=Math.max(1.6,Math.floor((H+.25)/3.2)*3.2||H);
  // origem LDraw da peça (para exportar .ldr): nos arquivos LDraw ela é o próprio zero; na reserva, o topo do corpo
  return Object.assign(m,{off:m.ldraw?off:[0,0,-h],w,l,h:Math.min(h,H),size:b.size})}
 async function mesh(part,name){if(meshes.has(part))return meshes.get(part);if(pending.has(part))return pending.get(part);
  const p=(async()=>{let m;try{const r=await fetch('/api/ldraw/'+encodeURIComponent(part)+'.bin',{headers:{Authorization:'Bearer '+LS.get('token')}});
    if(!r.ok)throw 0;m=parse(await r.arrayBuffer());if(!m.tris.length)throw 0}catch{m=fallback(part,name)}
   m=meta(m);meshes.set(part,m);pending.delete(part);if(meshes.size>120)meshes.delete(meshes.keys().next().value);return m})();
  pending.set(part,p);return p}
 // triângulos prontos (com a cor) para STL
 async function tris(part,name){const m=await mesh(part,name);return m.tris.map(t=>t.map(v=>v.slice()))}
 const refsHTML=r=>`<span class="refs no-tr"><a href="${esc(r.rebrickable)}" target="_blank" rel="noopener">Rebrickable</a> · <a href="${esc(r.bricklink)}" target="_blank" rel="noopener">BrickLink</a> · <a href="${esc(r.brickowl)}" target="_blank" rel="noopener">BrickOwl</a> · <a href="${esc(r.ldraw)}" target="_blank" rel="noopener">LDraw</a></span>`;
 const credit='<p class="hint credit">Dados de peças: <a href="https://rebrickable.com" target="_blank" rel="noopener">Rebrickable</a> · geometria 3D: <a href="https://www.ldraw.org" target="_blank" rel="noopener">LDraw</a> (CC BY 4.0) · reconhecimento: <a href="https://brickognize.com" target="_blank" rel="noopener">Brickognize</a> · referências: BrickLink e BrickOwl.</p>';
 const imgTag=(src,alt='')=>`<img loading="lazy" alt="${esc(alt)}" src="${esc(src||'')}">`;
 return{colors,rgb,isTrans,mesh,tris,refsHTML,credit,imgTag,fallback}})();
// o onerror inline das miniaturas não roda com a CSP: trata o erro de imagem por delegação
document.addEventListener('error',e=>{const t=e.target;if(t.tagName==='IMG'&&t.closest('.cgrid,.rcand,.inv'))t.classList.add('noimg')},true);

/* ======================= 📸 Importar por imagem ======================= */
function importMod(el){
 el.innerHTML=`<p class="hint">Fotografe uma peça (de preferência sozinha, sobre fundo liso). O app reconhece qual é, mostra as referências no Rebrickable, BrickLink, BrickOwl e LDraw e você escolhe: guardar no seu repertório, usar na Montagem, baixar o STL para imprimir ou salvar na base de peças. Peça que não existe? Gere uma nova a partir da foto.</p>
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
  try{const r=await api('/api/catalog/recognize',{method:'POST',body:JSON.stringify({image:small})});render(card,r.items)}
  catch(x){render(card,[],x.message)}}
 function render(card,items,err){const rc=$('.rc',card);
  rc.innerHTML=(items.length?`<div class="rcand">${items.slice(0,3).map((it,i)=>`<div class="rci${i?'':' best'}" data-part="${esc(it.part_num)}" data-name="${esc(it.name)}">${CAT.imgTag(it.img,it.name)}
    <div style="flex:1;min-width:0"><b class="no-tr">${esc(it.name)}</b><div class="hint no-tr">#${esc(it.part_num)}${it.category?' · '+esc(it.category):''} · ${Math.round(it.score*100)}% de confiança${it.in_catalog?'':' · fora do catálogo local'}</div>${CAT.refsHTML(it.refs)}
    <div class="bar" style="margin:4px 0 0">${it.in_catalog?'<button class="b k" data-i="add">➕ Repertório</button><button class="b g" data-i="use">🏗️ Montar</button>':''}<button class="b g" data-i="stl">⬇️ STL</button><button class="b g" data-i="base">💾 Base de peças</button></div></div></div>`).join('')}</div>`:
   `<p>${err?'⚠ '+esc(err):'Não reconheci esta peça no catálogo.'}</p>`)+
   `<details class="gen"${items.length?'':' open'}><summary>✨ Gerar uma peça nova a partir desta foto</summary><div class="bar">
     <button class="b g" data-g="cartoon">🎨 Cartoon 3D</button><button class="b g" data-g="relief">🏔️ Relevo</button><button class="b g" data-g="litho">💡 Litofania</button><button class="b g" data-g="silhouette">✂️ Silhueta</button><button class="b g" data-g="ai">🤖 Medidas pela IA</button></div></details>`;
  applyLang(card)}
 el.addEventListener('click',async e=>{const b=e.target.closest('[data-i],[data-g]');if(!b)return;const card=b.closest('.icard'),ci=b.closest('[data-part]'),part=ci&&ci.dataset.part,name=ci&&ci.dataset.name;
  try{switch(b.dataset.i){
   case 'inv':return invDlg();
   case 'add':{const r=await api('/api/inventory',{method:'POST',body:JSON.stringify({part_num:part,color_id:+sel.value||71,qty:1})});return toast(`Adicionada ao repertório (agora você tem ${r.qty}).`)}
   case 'use':return BUILD.open(part,name);
   case 'stl':{b.disabled=true;P3.saveSTL(await CAT.tris(part,name),part+'-'+name);b.disabled=false;return}
   case 'base':{const T=await CAT.tris(part,name),i=P3.info(T);
    await api('/api/parts',{method:'POST',body:JSON.stringify({name:(name||part).slice(0,60),descr:`Peça #${part} do catálogo (geometria LDraw).`,kind:'ldraw',params:{part,name:(name||'').slice(0,120)},
     preview:V3D.thumb(T,160,'#c8c2b4'),size_mm:i.size,grams:i.grams,visibility:'private'})});return toast('Salva em 🧩 Peças 3D → Minhas peças.')}}
   if(b.dataset.g){const g=b.dataset.g,w=openWin(MODULES.find(m=>m.id==='parts'));const body=$('.win[data-id=parts] .body');
    if(g==='ai')return body&&body.__drawing&&body.__drawing(card.__img);
    return body&&body.__seed&&body.__seed({kind:g,params:MESH.cleanParams(g,{}),name:card.__name,descr:'',vis:'private',opts:{colors:4,outline:true,threshold:null,invert:false},src:card.__img})}
  }catch(x){toast(x.message)}});
 async function invDlg(){let rows=[];try{rows=await api('/api/inventory')}catch(x){return toast(x.message)}
  const m=P3.modal(`<h2>📦 Meu repertório</h2><p class="hint">As peças que você tem. Na Montagem, ative "Só meu repertório" para montar só com elas.</p>
   <div class="inv">${rows.length?rows.map(r=>`<div class="bar" data-p="${esc(r.part_num)}" data-c="${r.color_id}">${CAT.imgTag(r.img,r.name)}<span class="sw" style="background:#${esc(r.rgb||'999999')}"></span><span style="flex:1" class="no-tr">${esc(r.name||r.part_num)} <span class="hint">#${esc(r.part_num)} · ${esc(r.color||'')}</span></span>
    <button class="b g" data-q="-1" aria-label="Menos uma">−</button><b class="no-tr">${r.qty}</b><button class="b g" data-q="1" aria-label="Mais uma">+</button></div>`).join(''):'<p class="hint">Vazio. Reconheça peças por foto ou adicione pela Montagem.</p>'}</div>`);
  m.el.addEventListener('click',async e=>{const q=e.target.closest('[data-q]');if(!q)return;const row=q.closest('[data-p]');
   try{const r=await api('/api/inventory',{method:'POST',body:JSON.stringify({part_num:row.dataset.p,color_id:+row.dataset.c,qty:+q.dataset.q})});r.qty?row.querySelector('b').textContent=r.qty:row.remove()}catch(x){toast(x.message)}})}
}
(window.EXTRA_MODULES=window.EXTRA_MODULES||[]).push({id:'imgimp',icon:'📸',title:'Importar por imagem',color:'#8e44ad',w:640,h:620,render:importMod});
