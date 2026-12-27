'use strict';
/* Desktop principal: ícones no fundo (ações + projetos do BrickMaster), movíveis, com menu de contexto
   (botão direito ou segurar sem mover). Depende de app.js (openWin, MODULES, api, LS, toast, applyLang) e bm-core.js (BM). */
(()=>{
const layer=document.createElement('div');layer.id='icons';$('#desk').prepend(layer);
const CW=96,CH=112,PAD=14,DOCK=84;
const SYS=[
 {k:'sys:new',emo:'➕',name:'Novo projeto',c:'#ff5a5f',act:'new'},
 {k:'sys:imp',emo:'📥',name:'Importar',c:'#fe8a18',act:'imp'},
 {k:'sys:help',emo:'❓',name:'Como usar',c:'#2d7ff9',act:'help'},
 {k:'sys:src',emo:'📚',name:'Fontes',c:'#1fa35b',act:'src'}];
const items=()=>[...SYS.map(s=>({...s,sys:1})),...BM.list().map(p=>({k:'p:'+p.id,id:p.id,emo:p.emo||'🧱',name:p.name,imp:p.imp,from:p.from,c:(BM.COL[p.bricks?.[0]?.c??1]||BM.COL[1])[1]}))];
const byKey=k=>items().find(i=>i.k===k),elOf=k=>[...layer.children].find(x=>x.dataset.k===k);
let selKey=null;

/* ---------- ponte com a janela BrickMaster (só abre quando há ação do usuário: dock, ou ícone de projeto) ---------- */
let brickQ=[];
const brickFrame=()=>$('.win[data-id="brick"] iframe');
function brickSend(msg,open=true){let f=brickFrame();
 if(open){if(!f)brickQ=[];openWin(MODULES.find(m=>m.id==='brick'));f=brickFrame()}
 if(!f)return;
 if(f.dataset.ready==='1'&&f.contentWindow)f.contentWindow.postMessage(msg,location.origin);else if(open)brickQ.push(msg)}
addEventListener('message',e=>{if(e.origin!==location.origin)return;const f=brickFrame();if(!f||e.source!==f.contentWindow)return;const m=e.data||{};
 if(m.t==='ready'){f.dataset.ready='1';brickQ.splice(0).forEach(x=>f.contentWindow.postMessage(x,location.origin))}
 if(m.t==='changed')render();
 // peças customizadas no BrickMaster: a janela principal tem a conta e o Estúdio Paramétrico (o BrickMaster não)
 const reply=x=>f.contentWindow.postMessage(x,location.origin),meshOf=async id=>{const c=await CAT.custom(id);
  return{tris:c.tris.map(t=>t.map(v=>[+v[0].toFixed(3),+v[1].toFixed(3),+v[2].toFixed(3)])),hex:Array.isArray(c.col)&&typeof c.col[0]==='string'?c.col:null,w:c.w,l:c.l,h:c.h,name:c.name}};
 if(m.t==='cpGet'&&m.id>0)meshOf(+m.id).then(mesh=>reply({t:'cpMesh',id:+m.id,mesh})).catch(()=>reply({t:'cpFail',id:+m.id}));
 if(m.t==='cpPick')cpPicker(id=>meshOf(id).then(mesh=>reply({t:'cpAdd',id,mesh})).catch(x=>toast('⚠ '+ERR.msg(x))));
 if(m.t==='cpFull'&&Array.isArray(m.ids))(async()=>{const meshes={};
  for(const id of m.ids.slice(0,200)){try{const part=await api('/api/parts/'+(+id));meshes[+id]=(await P3.printTris(part)).map(t=>t.map(v=>[+v[0],+v[1],+v[2]]))}catch{}}
  reply({t:'cpFullRes',req:m.req,meshes})})();
 if(m.t==='cpStl'&&m.id>0)(async()=>{try{const part=await api('/api/parts/'+m.id);if(part.kind==='articulated')await P3.saveKit(part.params,part.name);else await P3.saveSTL(await P3.tris(part),part.name)}catch(x){toast('⚠ '+ERR.msg(x))}})()});
// seletor de peça custom para os projetos: as suas (inclusive privadas) e as compartilhadas no catálogo público
async function cpPicker(done){if(!LS.get('token'))return toast('Entre na sua conta (🔐) para usar peças customizadas nos projetos.');
 const d=document.createElement('div');d.className='dm';d.innerHTML=`<div class="box" role="dialog" aria-modal="true" aria-labelledby="cph" style="max-width:620px">
  <h2 id="cph">🧩 Peça custom para o projeto</h2><div class="bar"><input id="cpq" placeholder="🔎 Buscar peça ou personagem…" style="flex:1" class="no-tr"></div>
  <div class="pgrid" id="cpg" style="max-height:52vh;overflow:auto"><p class="hint">Carregando…</p></div>
  <div class="bar"><button class="b g" data-c="new">🛠️ Criar no Estúdio Paramétrico</button><span style="flex:1"></span><button class="b" data-c="x">Fechar</button></div></div>`;
 document.body.append(d);applyLang(d);const close=()=>d.remove();let qt=0;
 const load=async q=>{const g=$('#cpg',d);try{const rows=await CAT.customList(q,0);g.innerHTML='<button class="pcard pnew" data-c="draw"><span class="pplus" aria-hidden="true">➕</span><b>Desenhar peça</b><span class="hint">pinte o formato na grade</span></button>'+(rows.length?rows.map(p=>`<button class="pcard" data-id="${p.id}"><img alt="" data-th="${p.id}"${p.preview?` src="${esc(p.preview)}"`:''}><b class="no-tr">${esc(p.name)}</b><span class="hint no-tr">${p.kind==='figure'?'🧑 personagem · ':p.kind==='articulated'?'🦾 articulada · ':''}${p.mine?(p.visibility==='public'?'🌐 sua, compartilhada':'🔒 sua, privada'):esc(p.author)}</span></button>`).join(''):'<p class="hint">Nenhuma peça encontrada. Desenhe uma em ➕ ou crie no 🛠️ Estúdio Paramétrico (inclusive personagens a partir de foto).</p>');applyLang(g);
  // miniaturas das peças sem prévia salva (geradas aqui, como no Estúdio)
  for(const p of rows)if(!p.preview&&typeof thumbOf==='function')thumbOf(p).then(src=>{const im=g.querySelector(`[data-th="${p.id}"]`);if(im&&src)im.src=src}).catch(()=>{})}catch(x){g.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}};
 d.onclick=e=>{const t=e.target.closest('[data-id],[data-c]');if(e.target===d)return close();if(!t)return;
  if(t.dataset.c==='x')return close();if(t.dataset.c==='new'){close();return openWin(MODULES.find(m=>m.id==='parts'))}
  // ➕ desenhar: a peça salva entra direto no projeto
  if(t.dataset.c==='draw'){close();return SKETCH.open({onSaved:p=>done(p.id)})}
  close();done(+t.dataset.id)};
 $('#cpq',d).oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>load(e.target.value.trim()),350)};load('');$('#cpq',d).focus()}

/* ---------- posições ---------- */
const clamp=(x,y)=>[Math.max(0,Math.min(layer.clientWidth-CW,x)),Math.max(0,Math.min(layer.clientHeight-CH-DOCK+24,y))];
function freeSlot(used){const rows=Math.max(1,Math.floor((layer.clientHeight-PAD-DOCK)/CH));
 for(let col=0;col<60;col++)for(let row=0;row<rows;row++){const x=PAD+col*CW,y=PAD+row*CH;
  if(!used.some(u=>Math.abs(u[0]-x)<CW*.8&&Math.abs(u[1]-y)<CH*.8))return[x,y]}return[PAD,PAD]}

/* ---------- desenho dos ícones ---------- */
function render(){const its=items(),pos=LS.get('pos',{});let dirty=false;
 for(const k of Object.keys(pos))if(!its.some(i=>i.k===k)){delete pos[k];dirty=true}
 const used=its.filter(i=>pos[i.k]).map(i=>pos[i.k]);
 its.forEach(i=>{if(!pos[i.k]){pos[i.k]=freeSlot(used);used.push(pos[i.k]);dirty=true}});if(dirty)LS.set('pos',pos);
 layer.innerHTML=its.map(i=>{const [x,y]=clamp(...pos[i.k]);
  const tip=i.sys?'':` title="Duplo clique (ou toque) para abrir · botão direito ou segurar: opções"`;
  return`<div class="dk${selKey===i.k?' sel':''}" tabindex="0" data-k="${esc(i.k)}" style="left:${x}px;top:${y}px;--c:${i.c}"${tip}>`+
  `<div class="t no-tr">${esc(i.emo)}</div><span class="nm${i.sys?'':' no-tr'}">${esc(i.name)}</span>`+
  (i.sys?'':`<small class="tg">Projeto</small>`)+
  (i.imp?`<small class="tg imp"${i.from?` title="Recebido de ${esc(i.from)}"`:''}>Importado</small>`:'')+`</div>`}).join('');
 applyLang(layer)}
function layout(){[...layer.children].forEach(el=>{const [x,y]=clamp(el.offsetLeft,el.offsetTop);el.style.left=x+'px';el.style.top=y+'px'})}
function select(k){selKey=k;[...layer.children].forEach(el=>el.classList.toggle('sel',el.dataset.k===k))}
function flash(k){const el=elOf(k);if(el){select(k);el.classList.add('new');setTimeout(()=>el.classList.remove('new'),1200)}}
function changed(fromSync){render();brickSend({t:'refresh'},false);fromSync||window.SYNC&&SYNC.soon()}

/* ---------- arrastar / clique / segurar ---------- */
let press=null,lastTap={k:null,t:0};
layer.addEventListener('pointerdown',e=>{const el=e.target.closest('.dk');if(!el||e.target.tagName==='INPUT'||e.button!==0||e.ctrlKey)return;
 hideMenu();const k=el.dataset.k,it=byKey(k);select(k);
 press={el,k,it,sx:e.clientX,sy:e.clientY,ox:el.offsetLeft,oy:el.offsetTop,moved:false,long:false,type:e.pointerType,id:e.pointerId};
 try{el.setPointerCapture(e.pointerId)}catch{}
 if(it&&!it.sys){const p=press;p.timer=setTimeout(()=>{if(press===p&&!p.moved){p.long=true;showMenu(it.id,p.sx+4,p.sy+4,true)}},550)}});
layer.addEventListener('pointermove',e=>{if(!press||e.pointerId!==press.id)return;const dx=e.clientX-press.sx,dy=e.clientY-press.sy;
 if(!press.moved&&Math.hypot(dx,dy)>6){if(press.long)return;press.moved=true;clearTimeout(press.timer);press.el.classList.add('drag')}
 if(press.moved){const [x,y]=clamp(press.ox+dx,press.oy+dy);press.el.style.left=x+'px';press.el.style.top=y+'px'}});
const endPress=e=>{if(!press||e.pointerId!==press.id)return;const p=press;press=null;clearTimeout(p.timer);p.el.classList.remove('drag');
 if(e.type==='pointercancel')return;
 if(p.moved){const pos=LS.get('pos',{});pos[p.k]=[p.el.offsetLeft,p.el.offsetTop];LS.set('pos',pos);return}
 if(p.long)return;
 const now=Date.now();
 if(p.type!=='mouse'||(lastTap.k===p.k&&now-lastTap.t<450)){lastTap={k:null,t:0};activate(p.k)}else lastTap={k:p.k,t:now}};
layer.addEventListener('pointerup',endPress);layer.addEventListener('pointercancel',endPress);
layer.addEventListener('contextmenu',e=>{const el=e.target.closest('.dk');if(!el)return;e.preventDefault();const it=byKey(el.dataset.k);if(it&&!it.sys){select(it.k);showMenu(it.id,e.clientX,e.clientY)}});
layer.addEventListener('keydown',e=>{const el=e.target.closest('.dk');if(!el||e.target.tagName==='INPUT')return;const it=byKey(el.dataset.k);if(!it)return;
 if(e.key==='Enter'){e.preventDefault();activate(it.k)}
 if(!it.sys){if(e.key==='F2')rename(it.id);if(e.key==='Delete')del(it.id);
  if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();const r=el.getBoundingClientRect();showMenu(it.id,r.left+r.width/2,r.top+r.height/2)}}});
$('#desk').addEventListener('pointerdown',e=>{if(e.target.id==='desk'){select(null);hideMenu()}});
addEventListener('resize',layout);

/* ---------- menu de contexto (criado uma vez, para a tradução também cobri-lo) ---------- */
const ctx=document.createElement('div');ctx.id='ctx';ctx.className='ctx';ctx.hidden=true;ctx.setAttribute('role','menu');
ctx.innerHTML='<div class="ch no-tr"></div>'+[['open','📂','Abrir'],['ren','✏️','Editar nome'],['send','📨','Enviar para amigo'],['pub','🌐','Publicar na comunidade'],['link','🔗','Copiar link público'],['stl','🖨️','Baixar peças em STL (.zip)'],['rep','📄','Relatório em PDF'],['dl','💾','Baixar (.BnBrick)'],['del','🗑️','Eliminar']]
 .map(([a,i,t])=>`<button role="menuitem" data-a="${a}"${a==='del'?' class="dng"':''}><i class="no-tr">${i}</i>${t}</button>`).join('');
$('#shell').append(ctx);let ctxId=null,ctxAt=0;
function showMenu(id,x,y,guard){const p=BM.get(id);if(!p)return;ctxId=id;ctxAt=guard?Date.now():0;$('.ch',ctx).textContent=p.name;const pb=LS.get('pub',{})[id];$('[data-a=link]',ctx).hidden=!pb;$('[data-a=pub]',ctx).lastChild.textContent=pb?'Atualizar publicação':'Publicar na comunidade';ctx.hidden=false;
 const w=ctx.offsetWidth,h=ctx.offsetHeight;ctx.style.left=Math.max(4,Math.min(x,innerWidth-w-4))+'px';ctx.style.top=Math.max(4,Math.min(y,innerHeight-h-4))+'px';$('button',ctx).focus({preventScroll:true})}
function hideMenu(){ctx.hidden=true;ctxId=null}
ctx.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||Date.now()-ctxAt<300)return;const id=ctxId;hideMenu();
 ({open:()=>openProject(id),ren:()=>rename(id),send:()=>sendDlg(id),pub:()=>publishDlg(id),link:()=>shareLink(id),stl:()=>stlZip(id),rep:()=>brickSend({t:'report',id}),dl:()=>download(id),del:()=>del(id)})[b.dataset.a]?.()});
ctx.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('pointerdown',e=>{if(!ctx.hidden&&!ctx.contains(e.target))hideMenu()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideMenu()});
addEventListener('blur',hideMenu);

/* ---------- ações ---------- */
function activate(k){const it=byKey(k);if(!it)return;
 if(!it.sys)return openProject(it.id);
 ({new:newDlg,imp:importPick,help:()=>dmodal(BM.HELP),src:()=>dmodal(BM.SRC)})[it.act]()}
const openProject=id=>BM.get(id)&&brickSend({t:'open',id});
function download(id){if(!BM.exportProject(id))toast('Projeto não encontrado.')}
function del(id){const p=BM.get(id);if(p&&confirm('Excluir o projeto “'+p.name+'”? Isso não pode ser desfeito.')){BM.remove(id);changed()}}
function rename(id){const el=elOf('p:'+id),p=BM.get(id);if(!el||!p)return;const nm=$('.nm',el),inp=document.createElement('input');
 inp.className='rn no-tr';inp.value=p.name;inp.maxLength=40;inp.setAttribute('aria-label','Nome do projeto');nm.replaceWith(inp);inp.focus();inp.select();
 let done=false;const fin=ok=>{if(done)return;done=true;if(ok&&inp.value.trim()){BM.rename(id,inp.value);changed()}else render()};
 inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')fin(true);if(e.key==='Escape')fin(false)};inp.onblur=()=>fin(true)}

/* modal simples sobre o desktop */
function dmodal(html){const d=document.createElement('div');d.className='dm';
 d.innerHTML=`<div class="box" role="dialog" aria-modal="true">${html}<div class="bar" style="margin:10px 0 0"><button class="b" style="background:#2d7ff9" data-x="1">Fechar</button></div></div>`;
 const close=()=>d.remove();d.addEventListener('pointerdown',e=>{if(e.target===d)close()});d.addEventListener('click',e=>{if(e.target.closest('[data-x]'))close()});
 d.addEventListener('keydown',e=>e.key==='Escape'&&close());$('#shell').append(d);applyLang(d);(d.querySelector('textarea,input')||d.querySelector('button')).focus();return{el:d,close}}

function newDlg(){const m=dmodal(`<h2>✨ O que vamos construir?</h2><p>Descreva sua figura (ex.: “um robô amigo”, “casa com telhado vermelho”, “carro de corrida”, “torre”, “árvore”). O app monta a base com o acervo padrão de blocos e você ajusta depois.</p><textarea id="dsc" maxlength="300" placeholder="Descreva o objetivo…"></textarea><div class="bar" style="margin-top:8px"><button class="b" data-g="1">🚀 Gerar projeto</button></div>`);
 $('[data-g]',m.el).onclick=()=>{const p=BM.create($('#dsc',m.el).value.trim()||'figura livre');if(!p)return toast('Sem espaço no navegador para salvar o projeto.');
  m.close();changed();flash('p:'+p.id);toast('Projeto criado! Dê duplo clique no ícone para abrir.')}}

async function importFiles(files){let last=null;
 for(const f of [...files].slice(0,10)){try{last=await BM.importFile(f)}catch(e){toast(f.name+': '+ERR.msg(e))}}
 if(last){changed();flash('p:'+last.id);toast('Projeto importado!')}}
async function importPick(){const f=await BM.pickFile();f&&importFiles([f])}
// arrastar um arquivo .BnBrick para o desktop também importa
const hasFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files');
$('#desk').addEventListener('dragover',e=>{if(hasFiles(e))e.preventDefault()});
$('#desk').addEventListener('drop',e=>{if(!hasFiles(e))return;e.preventDefault();importFiles(e.dataTransfer.files)});

/* enviar para amigo (servidor: só entre amigos aceitos) */
async function sendDlg(id){const p=BM.get(id);if(!p)return;
 if(!LS.get('token'))return toast('Entre na sua conta (🔐) para enviar projetos a amigos.');
 const m=dmodal(`<h2>📨 Enviar “<span class="no-tr">${esc(p.name)}</span>”</h2><div class="fl"><p class="hint">Carregando amigos…</p></div>`),box=$('.fl',m.el);
 try{const fr=(await api('/api/friends')).filter(f=>f.status==='accepted');
  box.innerHTML=fr.length?`<p class="hint">Escolha um amigo:</p>`+fr.map(f=>`<button class="b no-tr" data-f="${f.id}" data-e="${esc(f.email)}">👤 ${esc(f.email)}</button>`).join(''):
   `<p>Você ainda não tem amigos na lista. Adicione na janela <b>👥 Amigos</b> e peça para aceitarem o pedido.</p>`;applyLang(m.el);
  box.onclick=async e=>{const b=e.target.closest('[data-f]');if(!b)return;box.querySelectorAll('button').forEach(x=>x.disabled=true);
   try{await api('/api/share',{method:'POST',body:JSON.stringify({to:+b.dataset.f,project:JSON.parse(BM.serialize(p)).project})});m.close();toast('Projeto enviado para '+b.dataset.e+'!')}
   catch(x){box.querySelectorAll('button').forEach(y=>y.disabled=false);toast(ERR.msg(x))}}}
 catch(x){box.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}

/* publicar na comunidade (ranking + votos + link) */
function publishDlg(id){const p=BM.get(id);if(!p)return;if(!LS.get('token'))return toast('Entre na sua conta (🔐) para publicar projetos.');
 const pb=LS.get('pub',{})[id],m=dmodal(`<h2>🌐 Publicar “<span class="no-tr">${esc(p.name)}</span>”</h2><p>Uma cópia do projeto (peças, passos, nome e descrição) vai para a Comunidade, onde pode ser votada, copiada e baixada em STL. Seu e-mail não aparece: o autor é mostrado pelo nome de exibição do seu perfil (ou “Construtor #número”). Você pode despublicar quando quiser.</p>
  <label class="fld"><span>Quem pode ver e votar?</span><select id="pv"><option value="public">🌍 Todos os usuários logados</option><option value="friends">👥 Só os meus amigos</option></select></label>
  <div class="bar"><button class="b" data-pb="1">${pb?'💾 Atualizar publicação':'🚀 Publicar'}</button></div>`);
 if(pb)$('#pv',m.el).value=pb.visibility;
 $('[data-pb]',m.el).onclick=async e=>{const b=e.target,vis=$('#pv',m.el).value;b.disabled=true;
  try{const r=await api('/api/community/publish',{method:'POST',body:JSON.stringify({local_id:String(id),visibility:vis,project:JSON.parse(BM.serialize(p)).project})}),map=LS.get('pub',{});
   map[id]={id:r.id,visibility:vis};LS.set('pub',map);m.close();const ok=await copyText(pubUrl(r.id));toast(ok?'Projeto publicado! Link copiado.':'Projeto publicado! Link: '+pubUrl(r.id))}
  catch(x){b.disabled=false;toast(ERR.msg(x))}}}
async function shareLink(id){const pb=LS.get('pub',{})[id];if(!pb)return toast('Este projeto ainda não foi publicado.');toast((await copyText(pubUrl(pb.id)))?'Link copiado!':'Link: '+pubUrl(pb.id))}
function stlZip(id){const p=BM.get(id);if(!p)return;BM.download(BM.stlZip(p),BM.fileName(p).replace(BM.EXT,'')+'-stl.zip','application/zip')}

/* aviso de projetos recebidos */
let lastInbox=-1;
async function poll(){if(!LS.get('token'))return;try{const n=(await api('/api/inbox')).length;if(n&&n!==lastInbox)toast(`Você tem ${n} projeto(s) recebido(s) de amigos — abra 👥 Amigos.`);lastInbox=n}catch{}}
setInterval(poll,60000);setTimeout(poll,3000);

window.DESK={render,changed};
render();
})();
