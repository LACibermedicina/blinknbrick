'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS={get:(k,d)=>{try{return JSON.parse(localStorage.getItem('bnb.'+k))??d}catch{return d}},set:(k,v)=>{try{localStorage.setItem('bnb.'+k,JSON.stringify(v))}catch{}}};
async function api(path,opt={}){const t=LS.get('token');let r;
 try{r=await fetch(path,{...opt,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{}),...opt.headers}})}
 catch{throw ERR.user('Sem conexão com o servidor. Verifique a internet e tente de novo.',{status:0})}
 if(!r.ok){const j=await r.json().catch(()=>({})),d=j.detail;
  // 5xx: o servidor já registrou e mandou só o código; sem JSON (proxy fora do ar) a mensagem é genérica
  if(r.status>=500)throw ERR.user(typeof d==='string'?d:'Serviço temporariamente indisponível. Tente de novo em instantes.',{status:r.status,code:j.code});
  throw ERR.user(typeof d==='string'?d:r.status===422?'Dados inválidos: confira os campos e tente de novo.':'Não foi possível concluir o pedido.',{status:r.status})}
 return r.status===204?null:r.json()}
function dl(txt,name,type='application/json'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type}));a.download=name;a.click()}
function drag(h,t){h.addEventListener('pointerdown',e=>{if(e.target.closest('button,.tl'))return;const r=t.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;h.setPointerCapture(e.pointerId);
 const mv=ev=>{const o=t.offsetParent?t.offsetParent.getBoundingClientRect():{left:0,top:0};t.style.left=Math.max(0,ev.clientX-o.left-dx)+'px';t.style.top=Math.max(0,ev.clientY-o.top-dy)+'px';t.style.right=t.style.bottom='auto'};
 const up=()=>{h.removeEventListener('pointermove',mv);h.removeEventListener('pointerup',up)};h.addEventListener('pointermove',mv);h.addEventListener('pointerup',up)})}

/* ---------- Idiomas: tradução contextual por IA (/ai/translate) ---------- */
const FLAGS=[['pt-BR','🇧🇷','Português'],['en','🇬🇧','English'],['es','🇪🇸','Español'],['zh-CN','🇨🇳','中文'],['hi','🇮🇳','हिन्दी']];
const SKIP=new Set(['SCRIPT','STYLE','TEXTAREA','INPUT','IFRAME','CANVAS','VIDEO']);
function textNodes(root){const out=[],w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>{const p=n.parentElement;
 return(!p||p.closest('.no-tr')||SKIP.has(p.tagName.toUpperCase())||!/\p{L}{2,}/u.test(n.nodeValue))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}});while(w.nextNode())out.push(w.currentNode);return out}
async function applyLang(root=$('#shell')){const l=LS.get('lang','pt-BR');document.documentElement.lang=l;const ns=textNodes(root);
 ns.forEach(n=>{if(n.__o==null)n.__o=n.nodeValue;else n.nodeValue=n.__o});if(l==='pt-BR')return;
 const src=[...new Set(ns.map(n=>n.__o.trim()))].slice(0,300);if(!src.length)return;
 try{const r=await fetch('/ai/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lang:l,strings:src})});
  if(!r.ok)throw 0;const {t}=await r.json();if(LS.get('lang')!==l)return;const m=Object.fromEntries(src.map((s,i)=>[s,t[i]]));
  ns.forEach(n=>{const o=n.__o,k=o.trim();if(m[k])n.nodeValue=o.replace(k,m[k])})}catch{toast('Tradução indisponível (configure ANTHROPIC_API_KEY).')}}
function setLang(l){LS.set('lang',l);$$('#flags button').forEach(b=>b.classList.toggle('on',b.dataset.l===l));applyLang()}
function toast(t){const d=document.createElement('div');d.textContent=t;d.className='bubble no-tr';d.style.cssText='position:fixed;left:50%;top:48px;transform:translateX(-50%);z-index:99';document.body.append(d);setTimeout(()=>d.remove(),3500)}
$('#flags').innerHTML=FLAGS.map(f=>`<button data-l="${f[0]}" title="${f[2]}" aria-label="${f[2]}">${f[1]}</button>`).join('');
$('#flags').onclick=e=>{const b=e.target.closest('[data-l]');b&&setLang(b.dataset.l)};
setInterval(()=>$('#clk').textContent=new Date().toLocaleTimeString(LS.get('lang','pt-BR'),{hour:'2-digit',minute:'2-digit'}),5000);

/* ---------- Janelas estilo macOS ---------- */
let zTop=10,focused=null;
function raise(w){w.style.zIndex=++zTop;focused=w;$$('#side button').forEach(b=>b.classList.toggle('on',b.dataset.id===w.dataset.id))}
function openWin(m){let w=$(`.win[data-id="${m.id}"]`);if(w){w.classList.remove('min');return raise(w)}
 const n=$$('.win').length;w=document.createElement('section');w.className='win';w.dataset.id=m.id;
 w.style.cssText=`left:${40+n*28}px;top:${24+n*28}px;width:${m.w||560}px;height:${m.h||400}px`;
 w.innerHTML=`<header><span class="tl"><b class="x" title="Fechar"></b><b class="mn" title="Minimizar"></b><b class="mx" title="Maximizar"></b></span><h2>${m.icon} ${m.title}</h2></header><div class="body ${m.flush?'flush':''}"></div>`;
 $('#desk').append(w);drag($('header',w),w);m.render($('.body',w));raise(w);applyLang(w);dockState();
 w.addEventListener('pointerdown',()=>raise(w));
 w.querySelector('.tl').onclick=e=>{const c=e.target.className;if(c==='x')closeWin(w);if(c==='mn')w.classList.toggle('min');if(c==='mx')w.classList.toggle('max')}}
function dockState(){$$('#dock .ic3d').forEach(b=>b.classList.toggle('open',!!$(`.win[data-id="${b.dataset.id}"]`)))}
// fechar com duplo clique fora (no fundo do desktop) a janela em foco
function closeWin(w){try{$('.body',w).__close?.()}catch{}w.remove();if(focused===w)focused=null;dockState()}
$('#desk').addEventListener('dblclick',e=>{if(e.target.id==='desk'&&focused&&focused.isConnected)closeWin(focused)});

/* ---------- Módulos ---------- */
function brickMod(el){el.innerHTML='<iframe src="apps/brickmaster.html" title="BrickMaster" allow="clipboard-write"></iframe>'}

/* Grafos: ilustra a ordem e a dependência dos passos de montagem de cada projeto do BrickMaster (somente leitura). */
function graphMod(el){
 el.innerHTML=`<div class="bar"><label class="hint">Projeto <select id="gp" class="no-tr"></select></label><button class="b" id="gr" title="Atualizar">↻</button></div><div id="gv"></div>`;
 const sel=$('#gp',el),gv=$('#gv',el);
 const draw=()=>{const ps=BM.list();
  if(!ps.length){sel.innerHTML='';sel.disabled=true;gv.innerHTML='<p>Ainda não há projetos. Use <b>➕ Novo projeto</b> no desktop para criar um e ver o grafo dos passos de montagem.</p>';return applyLang(gv)}
  sel.disabled=false;const want=sel.value||LS.get('graphp',''),cur=ps.find(p=>p.id==want)||ps[0];
  sel.innerHTML=ps.map(p=>`<option value="${esc(p.id)}"${p.id==cur.id?' selected':''}>${esc(p.emo||'🧱')} ${esc(p.name)}</option>`).join('');
  LS.set('graphp',cur.id);BM.graphView(gv,cur);applyLang(gv)};
 sel.onchange=()=>{LS.set('graphp',sel.value);draw()};sel.onpointerdown=()=>{const v=sel.value;if(BM.list().length!==sel.options.length)draw();sel.value=v};
 $('#gr',el).onclick=draw;draw()}

function agendaMod(el){const now=new Date(),st={y:now.getFullYear(),m:now.getMonth()},iso=(y,m,d)=>`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;let sel=iso(st.y,st.m,now.getDate());
 const notes=()=>LS.get('agenda',[]);
 const draw=()=>{const L=LS.get('lang','pt-BR'),first=new Date(st.y,st.m,1).getDay(),n=new Date(st.y,st.m+1,0).getDate(),N=notes(),
  wk=[...Array(7)].map((_,i)=>new Date(2023,0,1+i).toLocaleDateString(L,{weekday:'short'}));let cells='';for(let i=0;i<first;i++)cells+='<span></span>';
  for(let d=1;d<=n;d++){const k=iso(st.y,st.m,d);cells+=`<button data-d="${k}" class="${N.some(x=>x.days.includes(k))?'has':''} ${k===sel?'sel':''}">${d}</button>`}
  el.innerHTML=`<div class="bar no-tr"><button class="b" data-s="-1">◀</button><b>${new Date(st.y,st.m,1).toLocaleDateString(L,{month:'long',year:'numeric'})}</b><button class="b" data-s="1">▶</button></div>
  <div class="cal no-tr">${wk.map(w=>`<b>${w}</b>`).join('')}${cells}</div>
  <h4 class="no-tr" style="margin:10px 0 0">${sel}</h4><div class="no-tr">${N.filter(x=>x.days.includes(sel)).map(x=>`<div class="note">${esc(x.t)}<br>${x.days.filter(k=>k!==sel).map(k=>`<span class="chip" data-d="${k}">🔗 ${k}</span>`).join('')} <button class="b" data-x="${x.id}">🗑</button></div>`).join('')}</div>
  <div class="bar"><input id="nt" placeholder="Nova nota…" style="flex:1"><input id="nd" placeholder="Vincular dias (AAAA-MM-DD, …)" style="width:210px"><button class="b" data-a="1">Adicionar</button></div>`};
 el.onclick=e=>{const t=e.target.closest('[data-s],[data-d],[data-x],[data-a]');if(!t)return;
  if(t.dataset.s){st.m+=+t.dataset.s;if(st.m<0){st.m=11;st.y--}if(st.m>11){st.m=0;st.y++}}
  if(t.dataset.d){sel=t.dataset.d;st.y=+sel.slice(0,4);st.m=+sel.slice(5,7)-1}
  if(t.dataset.x){LS.set('agenda',notes().filter(x=>x.id!=t.dataset.x));LS.set('agenda.del',{...LS.get('agenda.del',{}),[t.dataset.x]:Date.now()});window.SYNC&&SYNC.soon()}
  if(t.dataset.a){const tx=$('#nt',el).value.trim();if(tx){const ex=$('#nd',el).value.split(',').map(s=>s.trim()).filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s));LS.set('agenda',[...notes(),{id:Date.now(),t:tx.slice(0,500),days:[...new Set([sel,...ex])],upd:Date.now()}]);window.SYNC&&SYNC.soon()}}
  draw();applyLang(el)};draw();
 const re=()=>{if(!el.isConnected)return removeEventListener('bnb:data',re);if(!el.contains(document.activeElement)){draw();applyLang(el)}};addEventListener('bnb:data',re)}

/* ---------- Chat (WebSocket) e vídeo em grupo (Agora.io) ----------
   O SDK da Agora é servido pelo próprio site (frontend/vendor, ver scripts/vendor.sh) e só carrega quando alguém entra no vídeo.
   A API só emite o token; áudio e vídeo vão direto entre o navegador e a Agora. Nada é gravado. */
const AGORA_SDK='vendor/agora/AgoraRTC_N-production.js';let agoraP=null;
const loadAgora=()=>agoraP||(agoraP=new Promise((ok,no)=>{if(window.AgoraRTC)return ok(window.AgoraRTC);const s=document.createElement('script');s.src=AGORA_SDK;
 s.onload=()=>window.AgoraRTC?ok(window.AgoraRTC):no(new Error('SDK de vídeo inválido'));s.onerror=()=>{agoraP=null;s.remove();no(new Error('SDK de vídeo não instalado no servidor (rode scripts/vendor.sh).'))};document.head.append(s)}));
let ws=null;
function chatMod(el){el.innerHTML=`<div class="bar"><input id="rm" value="geral" size="10" maxlength="40" class="no-tr" aria-label="Sala" title="Sala: letras, números e hífen"><button class="b" id="cj">Entrar</button><button class="b" id="cv">📹 Entrar no vídeo</button><button class="b g" id="cmic" hidden title="Ligar/desligar microfone">🎤</button><button class="b g" id="ccam" hidden title="Ligar/desligar câmera">📷</button></div>
 <div id="vg" class="vids no-tr" hidden></div><div id="log" class="log no-tr"></div>
 <div class="bar"><input id="ci" placeholder="Mensagem…" style="flex:1" maxlength="500"><button class="b" id="cs">Enviar</button></div>
 <p class="hint">Vídeo em grupo pela Agora.io: todos na mesma sala se veem. Nada é gravado, nem o vídeo nem as mensagens.</p>`;
 const log=$('#log',el),vg=$('#vg',el),say=(n,m)=>{const d=document.createElement('div');d.textContent=(n?n+': ':'')+m;log.append(d);log.scrollTop=1e9};
 const send=o=>ws&&ws.readyState===1&&ws.send(JSON.stringify(o));
 const room=()=>{const i=$('#rm',el),r=i.value.trim().replace(/[^A-Za-z0-9-]/g,'').slice(0,40)||'geral';i.value=r;return r};
 let V=null;const names={};
 const label=u=>u===V?.uid?'eu':names[u]||'Construtor #'+u;
 const tile=u=>{let t=vg.querySelector(`[data-u="${u}"]`);if(!t){t=document.createElement('div');t.className='vt';t.dataset.u=u;t.innerHTML='<div class="vv"></div><span></span>';vg.append(t)}
  t.querySelector('span').textContent=label(u);return t};
 const btns=()=>{$('#cv',el).textContent=V?'⏹ Sair do vídeo':'📹 Entrar no vídeo';const [mic,cam]=V?V.tracks:[];
  $('#cmic',el).hidden=!mic;$('#ccam',el).hidden=!cam;if(mic)$('#cmic',el).textContent=mic.muted?'🔇':'🎤';if(cam)$('#ccam',el).textContent=cam.enabled?'📷':'🚫';vg.hidden=!V};
 function connect(){const tk=LS.get('token');if(!tk){say('','Entre na sua conta primeiro (🔐).');return false}const r=room();
  if(ws&&ws.readyState<2&&ws.room===r)return true;if(ws){ws.onclose=null;ws.close()}
  ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws/'+encodeURIComponent(r));ws.room=r;
  ws.onopen=()=>{ws.send(JSON.stringify({token:tk}));say('','✅ conectado à sala '+r);V&&send({t:'vid',on:true})};ws.onclose=()=>say('','desconectado');
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}
   if(m.t==='chat')return say(m.from,m.m);
   if(m.t==='vid'){const known=m.uid in names;names[m.uid]=m.from;const t=vg.querySelector(`[data-u="${m.uid}"]`);t&&(t.querySelector('span').textContent=label(m.uid));
    if(m.on&&!known&&V)send({t:'vid',on:true}) /* quem chegou ainda não sabe o meu nome: respondo uma vez */}};return true}
 async function vStart(){const r=room();if(!connect())return;const b=$('#cv',el);b.disabled=true;
  try{const [A,cfg]=await Promise.all([loadAgora(),api('/api/video/token?room='+encodeURIComponent(r))]);A.setLogLevel&&A.setLogLevel(3);
   const cl=A.createClient({mode:'rtc',codec:'vp8'});V={cl,uid:cfg.uid,room:r,tracks:[]};
   cl.on('user-joined',u=>tile(u.uid));cl.on('user-left',u=>vg.querySelector(`[data-u="${u.uid}"]`)?.remove());
   cl.on('user-published',async(u,kind)=>{try{await cl.subscribe(u,kind);kind==='video'?u.videoTrack.play(tile(u.uid).firstChild):u.audioTrack.play()}catch(x){say('','⚠ vídeo: '+ERR.msg(x))}});
   cl.on('token-privilege-will-expire',async()=>{try{const n=await api('/api/video/token?room='+encodeURIComponent(r));n.token&&await cl.renewToken(n.token)}catch(x){say('','⚠ vídeo: '+ERR.msg(x))}});
   cl.on('connection-state-change',(cur,_,why)=>{if(cur==='DISCONNECTED'&&V&&V.cl===cl&&why&&why!=='LEAVE'){say('',why==='UID_BANNED'?'⚠ vídeo encerrado.':'⚠ vídeo desconectado ('+why+'). Talvez você tenha entrado em outra aba.');vStop(true)}});
   await cl.join(cfg.app_id,cfg.channel,cfg.token,cfg.uid);
   try{V.tracks=await A.createMicrophoneAndCameraTracks()}catch{try{V.tracks=[await A.createMicrophoneAudioTrack()];say('','Sem câmera: entrando só com áudio.')}catch{say('','Sem câmera nem microfone: você só assiste.')}}
   const cam=V.tracks[1];tile(cfg.uid);cam&&cam.play(tile(cfg.uid).firstChild,{mirror:true});V.tracks.length&&await cl.publish(V.tracks);
   send({t:'vid',on:true});say('','📹 no vídeo da sala '+r)}
  catch(x){say('','⚠ vídeo: '+ERR.msg(x));await vStop(true)}finally{b.disabled=false;btns()}}
 async function vStop(quiet){const v=V;V=null;vg.innerHTML='';btns();if(!v)return;
  v.tracks.forEach(t=>{try{t.close()}catch{}});try{await v.cl.leave()}catch{}send({t:'vid',on:false});quiet||say('','saiu do vídeo')}
 $('#cj',el).onclick=connect;
 $('#cv',el).onclick=()=>V?vStop():vStart();
 $('#cmic',el).onclick=async()=>{const m=V?.tracks[0];if(m){await m.setMuted(!m.muted);btns()}};
 $('#ccam',el).onclick=async()=>{const c=V?.tracks[1];if(c){await c.setEnabled(!c.enabled);btns()}};
 const sendChat=()=>{const i=$('#ci',el);if(!i.value.trim())return;if(!ws||ws.readyState!==1)return say('','Clique em Entrar para conectar à sala.');send({t:'chat',m:i.value});say('eu',i.value);i.value=''};
 $('#cs',el).onclick=sendChat;$('#ci',el).onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)sendChat()}; // não devolver false: num on…, false cancela a tecla
 el.__close=()=>{vStop(true);if(ws){ws.onclose=null;ws.close();ws=null}}}

/* ---------- Avatar do usuário na barra superior (abre a janela Conta) ---------- */
const ME=(()=>{let h=null;return{
 init(){h=BA.mount($('#mecv'),BA.clean(LS.get('avatar',null)),{w:30,h:30,focus:'bust',fps:12,yaw:.45,drag:false})},
 set(p){LS.set('avatar',p.avatar);h&&h.set(p.avatar)},
 reset(){LS.set('avatar',null);h&&h.set(BA.DEF)}}})();

/* ---------- Conta: perfil editável, avatar Brick (personagem voxel 3D de desenho próprio) e dados LGPD ---------- */
function accMod(el){
 const SW=[['skin','Pele',BA.SKINS,null],['torso','Camisa',BA.COLORS,BA.NAMES],['legs','Calças',BA.COLORS,BA.NAMES],['hatc','Cor do chapéu e dos acessórios',BA.COLORS,BA.NAMES]],
  GR=[['hat','Chapéu',BA.HATS],['face','Rosto',BA.FACES],['acc','Acessório',BA.ACCS],['anim','Animação',BA.ANIMS]],
  TABS=[['perfil','👤 Perfil'],['avatar','🧱 Avatar'],['dados','🔒 Dados e privacidade']],
  norm=r=>({display_name:r.display_name||'',bio:r.bio||'',city:r.city||'',website:r.website||'',interests:Array.isArray(r.interests)?r.interests:[],avatar:BA.clean(r.avatar)}),
  parseInt_=v=>[...new Set(v.split(',').map(s=>s.trim().slice(0,24)).filter(Boolean))].slice(0,8);
 let me=null,P=null,av=null,tab='perfil';
 const who=()=>P.display_name.trim()||me.email.split('@')[0],
  mark=d=>{const s=$('#sv',el);if(s)s.textContent=d?'● alterações não salvas':''};
 const login=()=>{av=null;el.innerHTML=`<div style="padding:10px"><div class="bar"><input id="em" type="email" placeholder="e-mail" class="no-tr"><input id="pw" type="password" placeholder="senha (mín. 10)"></div>
  <label><input id="cs" type="checkbox"> Li e aceito os <a href="#" data-legal="termos">Termos de Uso</a> e a <a href="#" data-legal="privacidade">Política de Privacidade</a>, e concordo com o tratamento dos meus dados (e-mail, senha criptografada, cópia na nuvem dos meus projetos e notas da agenda e, se você preencher, os dados do perfil e do avatar) para operar a conta, conforme a LGPD.</label>
  <div class="bar" style="margin-top:8px"><button class="b" data-p="login">Entrar</button><button class="b" data-p="register">Criar conta</button></div><p id="er" class="hint"></p></div>`;applyLang(el)};
 const pane=()=>{const pn=$('#pane',el);
  $$('.tabs button',el).forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===tab));
  if(tab==='perfil')pn.innerHTML=`<label class="fld"><span>Nome de exibição</span><input data-f="display_name" maxlength="40" class="no-tr" value="${esc(P.display_name)}"><small class="hint">Aparece no chat da Comunidade no lugar do seu e-mail.</small></label>
   <label class="fld"><span>Sobre você</span><textarea data-f="bio" rows="4" maxlength="280" class="no-tr">${esc(P.bio)}</textarea><small class="hint no-tr" id="bc">${P.bio.length}/280</small></label>
   <label class="fld"><span>Cidade e país</span><input data-f="city" maxlength="60" class="no-tr" value="${esc(P.city)}"></label>
   <label class="fld"><span>Site ou portfólio</span><input data-f="website" type="url" maxlength="200" class="no-tr" placeholder="https://…" value="${esc(P.website)}"></label>
   <label class="fld"><span>Interesses</span><input data-f="interests" class="no-tr" placeholder="blocos de montar, impressão 3D, robótica" value="${esc(P.interests.join(', '))}"><small class="hint">Separe por vírgula, até 8.</small></label>
   <p class="hint">Todos os campos são opcionais. Só você vê estes dados, e você pode exportá-los ou apagá-los quando quiser.</p>`;
  else if(tab==='avatar')pn.innerHTML=`<p class="hint">Arraste o avatar para girar · duplo clique reativa o giro automático.</p>`+
   SW.map(([k,t,l,nm])=>`<h4>${t}</h4><div class="swr">${l.map((c,i)=>`<button class="sw" data-k="${k}" data-v="${c}" style="background:${c}" aria-label="${nm?nm[i]:'Tom '+(i+1)}" title="${nm?nm[i]:'Tom '+(i+1)}" aria-pressed="${P.avatar[k]===c}"></button>`).join('')}</div>`).join('')+
   GR.map(([k,t,l])=>`<h4>${t}</h4><div class="swr">${l.map(([v,n])=>`<button class="pill" data-k="${k}" data-v="${v}" aria-pressed="${P.avatar[k]===v}">${n}</button>`).join('')}</div>`).join('')+
   `<div class="bar" style="margin-top:12px"><button class="b" data-rand="1">🎲 Surpreender</button><button class="b" data-reset="1" style="background:#6b7c8c">↺ Padrão</button></div>`;
  else pn.innerHTML=`<p>Consentimento LGPD registrado em <b class="no-tr">${esc(new Date(me.consent_at).toLocaleDateString(LS.get('lang','pt-BR')))}</b>.</p>
   <h4>☁️ Nuvem</h4><p class="hint">Seus projetos do BrickMaster e as notas da Agenda são copiados para a sua conta e aparecem em qualquer navegador em que você entrar.</p>
   <div class="bar"><button class="b g" id="sy">🔄 Sincronizar agora</button><span id="sys" class="hint no-tr"></span></div><h4>🔒 Seus dados</h4>
   <div class="bar"><button class="b" id="ex">⬇️ Exportar meus dados</button><button class="b" id="out">Sair</button><button class="b" id="del" style="background:#c0392b">🗑 Excluir conta</button></div>
   <p class="hint">LGPD: você pode exportar (inclui perfil, avatar, projetos e notas) ou apagar seus dados a qualquer momento. Sair da conta mantém os projetos neste navegador.</p>`;
  syncLine();
  applyLang(pn)};
 const syncLine=()=>{const sy=$('#sys',el);if(!sy||!window.SYNC)return;const q=SYNC.state();
  sy.textContent=q.busy?'Sincronizando…':q.err?'⚠ '+q.err:q.last?'✅ Sincronizado às '+new Date(q.last).toLocaleTimeString(LS.get('lang','pt-BR'),{hour:'2-digit',minute:'2-digit'}):''};
 const onSync=()=>{if(!el.isConnected)return removeEventListener('bnb:sync',onSync);syncLine()};addEventListener('bnb:sync',onSync);
 const shell=()=>{el.innerHTML=`<div class="acc"><div class="top"><canvas id="avc" class="avbox no-tr" role="img" aria-label="Seu avatar Brick" title="Arraste para girar"></canvas>
   <div class="who"><b id="wn" class="no-tr">${esc(who())}</b><span class="hint no-tr">${esc(me.email)}</span><span class="hint">Papel: <b class="no-tr">${esc(me.role)}</b></span></div></div>
   <div class="tabs" role="tablist">${TABS.map(([k,t])=>`<button role="tab" data-tab="${k}">${t}</button>`).join('')}</div><div id="pane"></div>
   <div class="bar savebar"><button class="b" data-save="1">💾 Salvar</button><span id="sv" class="hint"></span></div></div>`;
  av=BA.mount($('#avc',el),P.avatar,{w:170,h:190,auto:true});pane();applyLang(el)};
 const draw=async()=>{if(!LS.get('token'))return login();
  try{const [m,p]=await Promise.all([api('/api/me'),api('/api/me/profile')]);me=m;P=norm(p);ME.set(P);shell()}
  catch(x){if(/Sessão|Conta não/.test(ERR.msg(x))){LS.set('token',null);ME.reset();login()}else{el.innerHTML=`<div style="padding:10px"><p>⚠ ${esc(ERR.msg(x))}</p><button class="b" data-retry="1">Tentar de novo</button></div>`;applyLang(el)}}};
 const save=async()=>{const b=$('[data-save]',el),sv=$('#sv',el);b.disabled=true;sv.textContent='Salvando…';
  try{P=norm(await api('/api/me/profile',{method:'PUT',body:JSON.stringify({display_name:P.display_name,bio:P.bio,city:P.city,website:P.website,interests:P.interests,avatar:BA.clean(P.avatar)})}));
   ME.set(P);$('#wn',el).textContent=who();pane();sv.textContent='✅ Salvo'}
  catch(x){sv.textContent='⚠ '+ERR.msg(x)}finally{b.disabled=false}};
 el.oninput=e=>{const f=e.target.dataset.f;if(!f||!P)return;
  if(f==='interests')P.interests=parseInt_(e.target.value);else P[f]=e.target.value;
  if(f==='display_name')$('#wn',el).textContent=who();if(f==='bio')$('#bc',el).textContent=P.bio.length+'/280';mark(true)};
 el.onclick=async e=>{const lg=e.target.closest('[data-legal]');if(lg){e.preventDefault();return LEGAL.open(lg.dataset.legal)}
  const t=e.target.closest('[data-p],[data-tab],[data-k],[data-rand],[data-reset],[data-save],[data-retry],#sy,#ex,#out,#del');if(!t)return;
  try{
   if(t.dataset.p){const r=await api('/api/auth/'+t.dataset.p,{method:'POST',body:JSON.stringify({email:$('#em',el).value,password:$('#pw',el).value,consent:$('#cs',el).checked,terms:$('#cs',el).checked})});LS.set('token',r.token);if($('#cs',el).checked)LS.set('terms',LEGAL.TERMS_V);LEGAL.sync();window.ADMIN&&ADMIN.check();window.SYNC&&SYNC.start();await draw();return handleHash()}
   if(t.dataset.retry)return draw();
   if(t.dataset.tab){tab=t.dataset.tab;return pane()}
   if(t.dataset.k){P.avatar[t.dataset.k]=t.dataset.v;P.avatar=BA.clean(P.avatar);av.set(P.avatar);if(t.dataset.k==='anim')av.play(P.avatar.anim);mark(true);return pane()}
   if(t.dataset.rand){P.avatar=BA.random();av.set(P.avatar);mark(true);return pane()}
   if(t.dataset.reset){P.avatar=BA.clean(null);av.set(P.avatar);mark(true);return pane()}
   if(t.dataset.save)return save();
   if(t.id==='sy')return SYNC.start();
   if(t.id==='ex')return dl(JSON.stringify(await api('/api/me/export'),null,2),'blinknbrick-meus-dados.json');
   if(t.id==='out'){LS.set('token',null);ME.reset();window.ADMIN&&ADMIN.check();return draw()}
   if(t.id==='del'&&confirm('Excluir conta e dados definitivamente?')){await api('/api/me',{method:'DELETE'});LS.set('token',null);ME.reset();draw()}
  }catch(x){const s=$('#sv',el)||$('#er',el);s?s.textContent='⚠ '+ERR.msg(x):toast(ERR.msg(x))}};
 draw()}

function friendsMod(el){const fail=x=>{const m=$('#fm',el);m?m.textContent=ERR.msg(x):toast(ERR.msg(x))};
 const draw=async()=>{if(!LS.get('token')){el.innerHTML='<p>Entre na sua conta (🔐) para adicionar amigos e receber projetos.</p>';return applyLang(el)}
  try{const [fr,inb]=await Promise.all([api('/api/friends'),api('/api/inbox')]),acc=fr.filter(f=>f.status==='accepted'),inc=fr.filter(f=>f.status==='pending'&&!f.outgoing),out=fr.filter(f=>f.status==='pending'&&f.outgoing),
    row=(f,btns)=>`<div class="note"><span class="no-tr">👤 ${esc(f.email)}</span> <span class="bar" style="display:inline-flex;margin:0 0 0 6px">${btns}</span></div>`,
    rm=(f,t='Remover')=>`<button class="b" style="background:#c0392b" data-fr="${f.id}">${t}</button>`;
   el.innerHTML=`<div class="bar"><input id="fe" type="email" placeholder="e-mail do amigo" class="no-tr" style="flex:1"><button class="b" data-fa="1">➕ Adicionar</button></div><p id="fm" class="hint"></p>`+
    (inb.length?`<h4>📨 Projetos recebidos</h4>`+inb.map(i=>`<div class="note"><b class="no-tr">${esc(i.name)}</b> <span class="hint">de <span class="no-tr">${esc(i.from)}</span></span><div class="bar" style="margin:6px 0 0"><button class="b" data-ia="${i.id}">Aceitar</button><button class="b" style="background:#c0392b" data-ir="${i.id}">Recusar</button></div></div>`).join(''):'')+
    (inc.length?`<h4>Pedidos de amizade</h4>`+inc.map(f=>row(f,`<button class="b" data-fo="${f.id}">Aceitar</button>${rm(f,'Recusar')}`)).join(''):'')+
    `<h4>Meus amigos</h4>`+(acc.length?acc.map(f=>row(f,rm(f))).join(''):'<p class="hint">Nenhum amigo ainda.</p>')+
    (out.length?`<h4>Aguardando resposta</h4>`+out.map(f=>row(f,rm(f,'Cancelar'))).join(''):'');
  }catch(x){el.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}applyLang(el)};
 el.onclick=async e=>{const b=e.target.closest('[data-fa],[data-fo],[data-fr],[data-ia],[data-ir]');if(!b)return;const d=b.dataset;
  try{if(d.fa){const v=$('#fe',el).value.trim();if(!v)return;await api('/api/friends',{method:'POST',body:JSON.stringify({email:v})});await draw();const m=$('#fm',el);if(m)m.textContent='Pedido enviado (se o e-mail tiver conta no blinknbrick).';return}
   if(d.fo)await api('/api/friends/'+d.fo+'/accept',{method:'POST'});
   if(d.fr)await api('/api/friends/'+d.fr,{method:'DELETE'});
   if(d.ir)await api('/api/inbox/'+d.ir,{method:'DELETE'});
   if(d.ia){const r=await api('/api/inbox/'+d.ia),p=BM.add(BM.clean(r.body),{imp:true,from:r.from});if(!p)throw new Error('Sem espaço no navegador para salvar o projeto.');
    await api('/api/inbox/'+d.ia,{method:'DELETE'});window.DESK&&DESK.changed();toast('Projeto recebido! Ele está no desktop como “Importado”.')}
   draw()}catch(x){fail(x)}};
 draw()}

/* ---------- Comunidade: chat + ranking de projetos publicados (votos, link, cópia e STL) ---------- */
const CM={show:null},pubUrl=id=>location.origin+'/#p='+id;
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch{return false}}
function communityMod(el){
 el.innerHTML=`<div class="tabs" role="tablist" style="margin:0 0 6px"><button role="tab" data-ct="chat" aria-selected="true">💬 Chat</button><button role="tab" data-ct="rank" aria-selected="false">🏆 Ranking</button></div><div id="cp-chat"></div><div id="cp-rank" hidden></div>`;
 const pc=$('#cp-chat',el),pr=$('#cp-rank',el);chatMod(pc);rankMod(pr);el.__close=()=>pc.__close?.();
 const tab=(t,skip)=>{pc.hidden=t!=='chat';pr.hidden=t!=='rank';$$('[data-ct]',el).forEach(b=>b.setAttribute('aria-selected',b.dataset.ct===t));if(t==='rank'&&!skip)pr.__load()};
 $('.tabs',el).onclick=e=>{const b=e.target.closest('[data-ct]');b&&tab(b.dataset.ct)};
 CM.show=id=>{tab('rank',true);pr.__open(id)}}
function rankMod(el){let sort='top',scope='all',cur=null;
 const medal=i=>['🥇','🥈','🥉'][i]||'#'+(i+1),say=t=>{const m=$('#rk-m',el);m?m.textContent=t:toast(t)},
  vbtn=r=>`<button class="b rkv${r.voted?' on':''}" data-rv="${r.id}" ${r.mine?'disabled title="Você não vota no próprio projeto"':`title="${r.voted?'Remover meu voto':'Votar neste projeto'}"`}>❤️ <span class="no-tr">${r.votes}</span></button>`;
 const needLogin=t=>{el.innerHTML=`<p>Entre na sua conta (🔐) para ${t}.</p>`;applyLang(el)};
 const list=async()=>{cur=null;if(!LS.get('token'))return needLogin('ver o ranking, votar e publicar projetos');
  try{const rows=await api(`/api/community?sort=${sort}&scope=${scope}`),rank=sort==='top'&&scope==='all';
   el.innerHTML=`<div class="bar"><select id="rk-s" aria-label="Ordenar"><option value="top"${sort==='top'?' selected':''}>🏆 Mais votados</option><option value="new"${sort==='new'?' selected':''}>🆕 Mais recentes</option></select>
    <select id="rk-c" aria-label="Filtrar"><option value="all"${scope==='all'?' selected':''}>🌍 Todos</option><option value="friends"${scope==='friends'?' selected':''}>👥 Dos meus amigos</option><option value="mine"${scope==='mine'?' selected':''}>🙋 Meus</option></select><button class="b" data-rk="reload" title="Atualizar">↻</button></div><p id="rk-m" class="hint"></p>`+
    (rows.length?rows.map((r,i)=>`<div class="note rk"><span class="rkn no-tr">${rank?medal(i):''}</span><span class="rke no-tr">${esc(r.emo)}</span><span class="rkt"><b class="no-tr">${esc(r.name)}</b><span class="hint no-tr">${esc(r.author)} · ${r.bricks} peças · ${r.visibility==='friends'?'👥':'🌍'}</span></span><button class="b g" data-ro="${r.id}">Ver</button>${vbtn(r)}</div>`).join(''):
     '<p class="hint">Nada por aqui ainda. Para publicar: clique com o botão direito (ou segure) no ícone de um projeto do desktop → <b>🌐 Publicar na comunidade</b>.</p>')}
  catch(x){el.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p><button class="b" data-rk="reload">Tentar de novo</button>`}applyLang(el)};
 const detail=async id=>{if(!LS.get('token'))return needLogin('abrir este projeto');
  try{const r=await api('/api/community/'+id),p=BM.clean(r.body),pt=BM.parts(p);cur=r;
   el.innerHTML=`<div class="bar"><button class="b" data-rk="back">◀ Voltar</button></div><div class="isov no-tr">${BM.iso(p)}</div><h3 class="no-tr" style="margin:6px 0 2px">${esc(r.emo)} ${esc(r.name)}</h3>
    <p class="hint no-tr">por ${esc(r.author)} · ${p.bricks.length} peças · ${pt.length} tipos · ${r.visibility==='friends'?'👥 só amigos':'🌍 todos'}</p>${r.descr?`<p class="no-tr">${esc(r.descr)}</p>`:''}
    <div class="bar">${vbtn(r)}<button class="b g" data-rk="link">🔗 Copiar link</button><button class="b k" data-rk="save">📥 Salvar cópia no desktop</button><button class="b" data-rk="stl" style="background:#8e44ad">🖨️ Baixar STL (.zip)</button>${r.mine?'<button class="b" data-rk="unpub" style="background:#c0392b">Despublicar</button>':''}</div><p id="rk-m" class="hint"></p>
    <p class="hint">Para gerar o relatório em PDF, salve uma cópia no desktop e use <b>📄 Relatório PDF</b> no BrickMaster.</p>`}
  catch(x){el.innerHTML=`<div class="bar"><button class="b" data-rk="back">◀ Voltar</button></div><p>⚠ ${esc(ERR.msg(x))}</p>`}applyLang(el)};
 el.__load=list;el.__open=detail;
 el.onchange=e=>{if(e.target.id==='rk-s')sort=e.target.value;else if(e.target.id==='rk-c')scope=e.target.value;else return;list()};
 el.onclick=async e=>{const t=e.target.closest('[data-rk],[data-rv],[data-ro]');if(!t)return;const d=t.dataset;
  try{
   if(d.ro)return detail(+d.ro);
   if(d.rv){if(t.disabled)return;await api(`/api/community/${d.rv}/vote`,{method:t.classList.contains('on')?'DELETE':'POST'});return cur?detail(+d.rv):list()}
   if(d.rk==='reload'||d.rk==='back')return list();
   if(d.rk==='link')return say((await copyText(pubUrl(cur.id)))?'✅ Link copiado!':'Link: '+pubUrl(cur.id));
   if(d.rk==='save'){const p=BM.add(BM.clean(cur.body),{imp:true,from:cur.author});if(!p)throw new Error('Sem espaço no navegador para salvar o projeto.');window.DESK&&DESK.changed();return say('✅ Cópia salva no desktop (etiqueta “Importado”).')}
   if(d.rk==='stl'){const p=BM.clean(cur.body);return BM.download(BM.stlZip(p),BM.fileName(p).replace(BM.EXT,'')+'-stl.zip','application/zip')}
   if(d.rk==='unpub'&&confirm('Despublicar este projeto? Os votos serão apagados.')){await api('/api/community/'+cur.id,{method:'DELETE'});
    const m=LS.get('pub',{});for(const k in m)if(m[k].id===cur.id)delete m[k];LS.set('pub',m);return list()}
  }catch(x){say('⚠ '+ERR.msg(x))}};
 el.__load=list}

const MODULES=[
 {id:'brick',icon:'🧱',title:'BrickMaster',color:'#d01012',w:900,h:580,flush:true,render:brickMod},
 {id:'graph',icon:'🕸️',title:'Grafos',color:'#0055bf',w:760,h:540,render:graphMod},
 {id:'agenda',icon:'📅',title:'Agenda e notas',color:'#237841',w:560,h:520,render:agendaMod},
 {id:'chat',icon:'💬',title:'Comunidade',color:'#fe8a18',w:620,h:560,render:communityMod},
 {id:'friends',icon:'👥',title:'Amigos',color:'#8e44ad',w:460,h:520,render:friendsMod},
 {id:'acc',icon:'🔐',title:'Conta',color:'#6b3f1f',w:520,h:620,flush:true,render:accMod},
 ...(window.EXTRA_MODULES||[])];
$('#dock').innerHTML=MODULES.map(m=>`<button class="ic3d no-tr" style="--c:${m.color}" data-id="${m.id}" title="${m.title}" aria-label="${m.title}">${m.icon}</button>`).join('');
$('#side').innerHTML=MODULES.map(m=>`<button data-id="${m.id}">${m.icon} ${m.title}</button>`).join('');
// clique no ícone: abre o módulo; se a janela já está aberta e na frente, fecha; se está atrás ou minimizada, traz para a frente.
// o 2º clique de um duplo clique não desfaz o 1º (abrir e fechar na mesma hora)
let lastIc={id:'',t:0};
for(const sel of ['#dock','#side']){$(sel).onclick=e=>{const b=e.target.closest('[data-id]');if(!b)return;const id=b.dataset.id,now=Date.now();
  if(e.detail>1&&lastIc.id===id&&now-lastIc.t<600)return;lastIc={id,t:now};
  const w=$(`.win[data-id="${id}"]`);if(w&&w===focused&&!w.classList.contains('min'))return closeWin(w);
  openWin(MODULES.find(m=>m.id===id))}}
// barra lateral: ☰ mostra/oculta (lembrado neste navegador)
(()=>{const sh=$('#shell'),bt=$('#sidet'),set=off=>{sh.classList.toggle('noside',off);bt.setAttribute('aria-expanded',String(!off));bt.title=off?'Mostrar a barra lateral':'Ocultar a barra lateral';LS.set('side.off',off)};
 set(LS.get('side.off',false));bt.onclick=()=>set(!sh.classList.contains('noside'))})();

/* ---------- Links de projetos da Comunidade: https://site/#p=ID ---------- */
function handleHash(){if(typeof NET!=='undefined'&&NET.hash(location.hash))return;const m=/^#p=(\d{1,9})$/.exec(location.hash);if(!m)return;openWin(MODULES.find(x=>x.id==='chat'));CM.show(+m[1])}
addEventListener('hashchange',handleHash);handleHash();

/* ---------- Avatar do usuário na barra superior ---------- */
ME.init();$('#me').onclick=()=>openWin(MODULES.find(m=>m.id==='acc'));
if(LS.get('token'))api('/api/me/profile').then(p=>ME.set(p)).catch(()=>{});

/* ---------- Avatar Brick (assistente com IA) ---------- */
(()=>{const av=$('#avatar');let mute=LS.get('mute',false),open=false;
 av.innerHTML=`<div class="bubble" hidden><div id="ar" class="no-tr">Oi! Sou o Brick 🧱 Pergunte sobre peças, passos ou impressão 3D.</div><label class="hint"><input id="sh" type="checkbox"> compartilhar nomes dos meus projetos</label><input id="aq" type="text" placeholder="Pergunte ao Brick…"></div>
 <div class="ctl"><button id="am" title="Silenciar"></button><button id="ao" title="Conversar">💬</button></div><div class="face" title="Brick"><i></i><i></i><u></u></div>`;
 const b=$('.bubble',av),ar=$('#ar',av),upd=()=>$('#am',av).textContent=mute?'🔇':'🔊';upd();drag($('.face',av),av);
 $('#am',av).onclick=()=>{mute=!mute;LS.set('mute',mute);mute&&speechSynthesis.cancel();upd()};
 $('#ao',av).onclick=()=>{open=!open;b.hidden=!open;open&&applyLang(av)};
 // duplo clique fora da caixa do assistente fecha a conversa (e não fecha também a janela em foco)
 document.addEventListener('dblclick',e=>{if(open&&!av.contains(e.target)){open=false;b.hidden=true;e.stopPropagation()}},true);
 $('#aq',av).onkeydown=async e=>{if(e.key!=='Enter'||!e.target.value.trim())return;const q=e.target.value;e.target.value='';ar.textContent='…';
  if(!LS.get('token'))return ar.textContent='Entre na sua conta (🔐) para falar comigo.';
  let ctx='';if($('#sh',av).checked){try{ctx=JSON.stringify(JSON.parse(localStorage.getItem('bm')||'[]').map(p=>({nome:p.name,pecas:p.bricks.length})))}catch{}}
  try{const r=await api('/ai/avatar',{method:'POST',body:JSON.stringify({message:q,context:ctx,lang:LS.get('lang','pt-BR')})});ar.textContent=r.reply;
   if(!mute&&'speechSynthesis' in window){speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(r.reply);u.lang=LS.get('lang','pt-BR');speechSynthesis.speak(u)}}catch(x){ar.textContent='⚠ '+ERR.msg(x)}}})();

setLang(LS.get('lang','pt-BR'));
