'use strict';
/* 🗺️ Planejamento Virtual (referência externa): composição interativa com as peças do catálogo de referência (Rebrickable),
   organizadas por grupos. Cada peça é desenhada a partir do modelo neutro {gridX, gridY, heightUnits, interfaceType} como
   Bloco Paramétrico Customizado; itens protegidos ou sem equivalente paramétrico aparecem como volume de referência translúcido.
   Arraste peças da paleta para a placa (ou clique numa peça e depois na placa), clique numa peça colocada para selecionar
   e arraste para mover; segure Espaço e mova o mouse para girar a vista; Delete/Backspace ou a lixeira apagam;
   R gira a peça; setas movem; Ctrl+Z desfaz. Desenho em canvas 2D (sem WebGL): ordem de pintura e sombreamento plano.
   Exporta a lista de peças (CSV, importável no Rebrickable) e STL só das Peças Compatíveis geradas pelo motor paramétrico. */
const BUILD=(()=>{
const G=32,P=8,C0=G*P/2,DEF_COLORS=[4,1,14,2,15,0,71,72,25,19,70,27,73,288,320,47];
let W=null;
function open(part,name,model){openWin(MODULES.find(m=>m.id==='build'));if(part&&W)W.arm(part,name,model)}

function mod(el){
 el.classList.add('bldwrap');el.innerHTML=`<div class="area area-plan">🗺️ <b>Planejamento Virtual</b> · Referência externa (catálogo Rebrickable). Para imprimir, gere Peças Compatíveis no 🛠️ Estúdio Paramétrico.</div><div class="bld"><aside class="pal"><div class="bar" style="margin:0 0 4px"><input id="bq" placeholder="Buscar peça ou código…" class="no-tr" style="flex:1;min-width:0"></div>
   <label class="ck"><input type="checkbox" id="bmine"> Só meu repertório</label>
   <div id="bfam" class="fams" role="tablist" aria-label="Grupos de peças"></div><div id="bcats" class="cats"></div>
   <div id="bparts" class="cgrid pgrid2"><p class="hint">Carregando o catálogo…</p></div><button class="b g" id="bmore" hidden>Mais peças</button>${CAT.credit}</aside>
  <section class="stage"><div class="bar tbar"><div id="bsw" class="sws" role="radiogroup" aria-label="Cor"></div><select id="bcol" class="no-tr" aria-label="Mais cores" style="max-width:130px"></select>
   <button class="b g" data-b="rot" title="Girar a peça (R)">⟳</button><button class="b g" data-b="undo" title="Desfazer (Ctrl+Z)">↶</button><button class="b g" data-b="del" title="Apagar a peça selecionada (Delete)">🗑</button>
   <span style="flex:1"></span><input id="bname" class="no-tr" maxlength="80" value="Minha montagem" aria-label="Nome da montagem" style="width:140px">
   <button class="b k" data-b="save">💾</button><button class="b g" data-b="open" title="Abrir montagem">📂</button><button class="b g" data-b="bom" title="Lista de peças">📋</button><button class="b g" data-b="exp" title="Exportar">⬇️</button><button class="b" style="background:#c0392b" data-b="clear" title="Limpar a placa">🧹</button></div>
   <div class="vp"><canvas tabindex="0" aria-label="Área de montagem 3D. Arraste peças para cá."></canvas><div class="trash" title="Solte aqui para apagar">🗑️</div>
    <div class="vhint">Arraste peças da paleta · clique para selecionar e arraste para mover · <b>Espaço</b> (segure) + mouse: girar a vista · roda: zoom · <b>R</b>: girar a peça · <b>Delete</b> ou lixeira: apagar · Ctrl+Z: desfazer</div>
    <div class="vstat no-tr"></div></div></section></div>`;
 const cv=$('canvas',el),vp=$('.vp',el),trash=$('.trash',el),g=cv.getContext('2d'),stat=$('.vstat',el);
 const S={items:[],sel:null,ghost:null,armed:null,cam:{yaw:-.65,pitch:.62,zoom:1,px:0,py:0},color:4,space:false,drag:null,hist:[],bid:null,seq:1,
  fam:null,cat:null,q:'',mine:false,off:0,last:null};

 /* ---------- câmera ---------- */
 const scale=()=>Math.min(cv.width,cv.height)/(G*P*1.15)*S.cam.zoom;
 function proj(x,y,z){const {yaw,pitch}=S.cam,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),X=x-C0,Y=y-C0,u=cy*X-sy*Y,Yr=sy*X+cy*Y,s=scale();
  return[cv.width/2+S.cam.px+u*s,cv.height/2+S.cam.py-(sp*Yr+cp*z)*s,cp*Yr-sp*z]}
 function unproj(px,py,h){const {yaw,pitch}=S.cam,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),s=scale(),
  u=(px-cv.width/2-S.cam.px)/s,v=-(py-cv.height/2-S.cam.py)/s,Yr=(v-cp*h)/sp;return[cy*u+sy*Yr+C0,-sy*u+cy*Yr+C0]}
 const dpr=()=>Math.min(2,window.devicePixelRatio||1);
 const evp=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*dpr(),(e.clientY-r.top)*dpr()]};

 /* ---------- geometria das peças colocadas ---------- */
 const foot=(m,r)=>r%2?[m.l,m.w]:[m.w,m.l];
 function bake(it){const m=it._m,[fw,fl]=foot(m,it.r),cx=(it.x+fw/2)*P,cy=(it.y+fl/2)*P,n=m.tris.length,V=new Float32Array(n*9),N=new Float32Array(n*3),
  rot=[[1,0],[0,1],[-1,0],[0,-1]][it.r],ca=rot[0],sa=rot[1];
  for(let i=0;i<n;i++){const t=m.tris[i];for(let k=0;k<3;k++){const [x,y,z]=t[k];V[i*9+k*3]=cx+ca*x-sa*y;V[i*9+k*3+1]=cy+sa*x+ca*y;V[i*9+k*3+2]=it.z+z}
   const o=i*9,ux=V[o+3]-V[o],uy=V[o+4]-V[o+1],uz=V[o+5]-V[o+2],wx=V[o+6]-V[o],wy=V[o+7]-V[o+1],wz=V[o+8]-V[o+2];let nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;const l=Math.hypot(nx,ny,nz)||1;N[i*3]=nx/l;N[i*3+1]=ny/l;N[i*3+2]=nz/l}
  it._v=V;it._n=N;return it}
 const overlap=(a,fa,b,fb)=>a.x<b.x+fb[0]&&b.x<a.x+fa[0]&&a.y<b.y+fb[1]&&b.y<a.y+fa[1];
 // altura de empilhamento: topo do corpo (sem pinos) da peça mais alta sob a pegada
 function topAt(x,y,f,skip,among=S.items){let z=0;for(const it of among){if(it===skip||!it._m)continue;const fi=foot(it._m,it.r);if(overlap({x,y},f,it,fi))z=Math.max(z,it.z+it._m.h)}return z}
 function placeAt(o,px,py){const f=foot(o._m,o.r);let z=0,c;for(let k=0;k<3;k++){const [wx,wy]=unproj(px,py,z+o._m.h/2);
   c=[Math.round(wx/P-f[0]/2),Math.round(wy/P-f[1]/2)];c[0]=Math.max(0,Math.min(G-f[0],c[0]));c[1]=Math.max(0,Math.min(G-f[1],c[1]));
   const nz=topAt(c[0],c[1],f,o.moving);if(Math.abs(nz-z)<.01)break;z=nz}
  o.x=c[0];o.y=c[1];o.z=topAt(o.x,o.y,f,o.moving);return o}

 /* ---------- desenho ---------- */
 const cache=new Map();let picks=null;
 function fill(hex,k,a){const key=hex+(k*20|0)+a;let s=cache.get(key);if(!s){const n=parseInt(hex.slice(1),16),f=x=>Math.round(Math.min(255,x*(.38+.62*k)));
  s=`rgba(${f(n>>16&255)},${f(n>>8&255)},${f(n&255)},${a})`;if(cache.size>4000)cache.clear();cache.set(key,s)}return s}
 let raf=0;const req=()=>raf||(raf=requestAnimationFrame(draw));
 function draw(){raf=0;const w=Math.max(50,vp.clientWidth),h=Math.max(50,vp.clientHeight);if(cv.width!==Math.round(w*dpr())||cv.height!==Math.round(h*dpr())){cv.width=Math.round(w*dpr());cv.height=Math.round(h*dpr())}
  g.clearRect(0,0,cv.width,cv.height);const {yaw,pitch}=S.cam,dx=Math.cos(pitch)*Math.sin(yaw),dy=Math.cos(pitch)*Math.cos(yaw),dz=-Math.sin(pitch),L=[-.35,.45,.82],Ll=Math.hypot(...L);
  // placa-base com a grade de pinos
  const q=[[0,0],[G*P,0],[G*P,G*P],[0,G*P]].map(([x,y])=>proj(x,y,0));g.fillStyle='#cfe8d6';g.beginPath();q.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();
  g.strokeStyle='rgba(30,90,50,.18)';g.lineWidth=1;g.beginPath();for(let i=0;i<=G;i++){let a=proj(i*P,0,0),b=proj(i*P,G*P,0);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);a=proj(0,i*P,0);b=proj(G*P,i*P,0);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])}g.stroke();
  const list=S.items.filter(it=>it._v&&!it.moving);if(S.ghost&&S.ghost._m&&!S.ghost.hidden)list.push(bake(S.ghost));
  let n=0;for(const it of list)n+=it._v.length/9;
  const SX=new Float32Array(n*6),D=new Float32Array(n),O=new Uint32Array(n),src=new Array(n),idx=new Uint32Array(n);let k=0;
  for(const it of list){const V=it._v,m=V.length/9;for(let i=0;i<m;i++){let d=0;for(let j=0;j<3;j++){const p=proj(V[i*9+j*3],V[i*9+j*3+1],V[i*9+j*3+2]);SX[k*6+j*2]=p[0];SX[k*6+j*2+1]=p[1];d+=p[2]}
   D[k]=d;O[k]=i;src[k]=it;idx[k]=k;k++}}
  idx.sort((a,b)=>D[b]-D[a]);picks={SX,idx,src,n};
  for(const t of idx){const it=src[t],i=O[t],N=it._n;let nx=N[i*3],ny=N[i*3+1],nz=N[i*3+2];if(nx*dx+ny*dy+nz*dz>0){nx=-nx;ny=-ny;nz=-nz} // dupla face
   const lit=Math.max(0,(nx*L[0]+ny*L[1]+nz*L[2])/Ll),code=it._m.col[i],cid=code===16?it.c:code,ghost=it===S.ghost;
   let hex=typeof cid==='string'?cid:CAT.rgb(cid);if(it===S.sel)hex=mix(hex,'#3b82f6',.45);if(ghost&&it.bad)hex='#e74c3c';
   if(it._m.ref&&!ghost)hex=mix(hex,'#9aa5b1',.5);const a=ghost?.55:it._m.ref?.42:CAT.isTrans(cid)?.6:1;g.fillStyle=fill(hex,lit,a);g.strokeStyle=a<1?'transparent':g.fillStyle;g.lineWidth=.7;
   g.beginPath();g.moveTo(SX[t*6],SX[t*6+1]);g.lineTo(SX[t*6+2],SX[t*6+3]);g.lineTo(SX[t*6+4],SX[t*6+5]);g.closePath();g.fill();if(a===1)g.stroke()}
  stat.textContent=`${S.items.length} peças${S.sel?` · selecionada: ${S.sel.n||S.sel.p}${S.sel._m&&S.sel._m.ref?' (referência visual)':''}`:''}${S.armed?` · colocando: ${S.armed.n||S.armed.p} (Esc para parar)`:''}`;
  clearTimeout(S.st);S.st=setTimeout(save,800)}
 const mix=(a,b,t)=>{const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16),f=s=>Math.round((x>>s&255)*(1-t)+(y>>s&255)*t);return'#'+((f(16)<<16)|(f(8)<<8)|f(0)).toString(16).padStart(6,'0')};
 // seleção: a peça mais à frente sob o ponteiro (teste ponto-no-triângulo na ordem de pintura, de trás para frente)
 function pick(px,py){if(!picks)return null;const {SX,idx,src}=picks;let hit=null;
  for(const t of idx){const it=src[t];if(it===S.ghost)continue;const ax=SX[t*6],ay=SX[t*6+1],bx=SX[t*6+2],by=SX[t*6+3],cx=SX[t*6+4],cy=SX[t*6+5];
   const d1=(px-bx)*(ay-by)-(ax-bx)*(py-by),d2=(px-cx)*(by-cy)-(bx-cx)*(py-cy),d3=(px-ax)*(cy-ay)-(cx-ax)*(py-ay);
   if(!((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0)))hit=it}return hit}

 /* ---------- edição ---------- */
 const snap=()=>S.items.map(({p,n,c,x,y,z,r,m})=>({p,n,c,x,y,z,r,m}));
 const push=()=>{S.hist.push(JSON.stringify(snap()));if(S.hist.length>60)S.hist.shift()};
 async function withMesh(o){const cp=CAT.cpId(o.p);
  if(cp){try{o._m=await CAT.custom(cp);return o}catch{o._m=CAT.proxy(null);return o}} // peça customizada (Estúdio Paramétrico)
  if(!o.m){try{o.m=(await CAT.models([o.p]))[o.p]}catch{}}o._m=CAT.proxy(o.m);return o}
 async function load(items){S.items=[];S.sel=null;const out=items.slice(0,3000).map(d=>({...d,id:S.seq++})),need=out.filter(it=>!it.m).map(it=>it.p);
  if(need.length){try{const ms=await CAT.models(need);out.forEach(it=>{if(!it.m)it.m=ms[it.p]})}catch{}}
  await Promise.all(out.map(withMesh));S.items=out.map(bake);req()}
 function add(o){push();const it={p:o.p,n:o.n,c:o.c,x:o.x,y:o.y,z:o.z,r:o.r,m:o.m,id:S.seq++,_m:o._m};S.items.push(bake(it));S.sel=it;req();return it}
 function del(it){if(!it)return;push();S.items=S.items.filter(x=>x!==it);if(S.sel===it)S.sel=null;restack();req()}
 // depois de apagar ou mover, as peças acima descem até apoiar (de baixo para cima)
 function restack(){const by=[...S.items].sort((a,b)=>a.z-b.z),done=[];for(const it of by){it.z=topAt(it.x,it.y,foot(it._m,it.r),it,done);done.push(it);bake(it)}}
 function rotate(){if(S.ghost){S.ghost.r=(S.ghost.r+1)%4;if(S.last)placeAt(S.ghost,...S.last);return req()}
  const it=S.sel;if(!it)return;push();it.r=(it.r+1)%4;const f=foot(it._m,it.r);it.x=Math.min(it.x,G-f[0]);it.y=Math.min(it.y,G-f[1]);it.z=topAt(it.x,it.y,f,it);bake(it);restack();req()}
 function nudge(dx,dy){const it=S.sel;if(!it)return;push();const f=foot(it._m,it.r);it.x=Math.max(0,Math.min(G-f[0],it.x+dx));it.y=Math.max(0,Math.min(G-f[1],it.y+dy));
  it.z=topAt(it.x,it.y,f,it);bake(it);restack();req()}
 function recolor(c){S.color=c;$$('[data-c]',$('#bsw',el)).forEach(b=>b.setAttribute('aria-checked',+b.dataset.c===c));$('#bcol',el).value=c;
  if(S.sel){push();S.sel.c=c}if(S.ghost)S.ghost.c=c;req()}
 // armar uma peça da paleta: o fantasma segue o ponteiro até o clique (ou o soltar do arrastar)
 async function arm(p,n,m){const o={p,n,m,c:S.color,r:0,x:0,y:0,z:0};S.armed=o;S.ghost=o;await withMesh(o);if(S.ghost!==o)return;if(S.last)placeAt(o,...S.last);else{o.x=G/2-2;o.y=G/2-2}req();cv.focus()}
 function disarm(){S.armed=null;S.ghost=null;req()}

 /* ---------- ponteiro, teclado, arrastar e soltar ---------- */
 const overTrash=e=>{const r=trash.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom};
 cv.addEventListener('pointerdown',e=>{cv.focus();const [px,py]=evp(e);S.last=[px,py];cv.setPointerCapture(e.pointerId);
  if(S.space||e.button===1||e.button===2){S.drag={mode:'orbit',x:e.clientX,y:e.clientY};return}
  if(S.armed&&S.ghost&&S.ghost._m){placeAt(S.ghost,px,py);add(S.ghost);S.ghost={...S.armed,_m:S.armed._m};S.armed=S.ghost;placeAt(S.ghost,px,py);return req()}
  const hit=pick(px,py);if(hit){S.sel=hit;S.drag={mode:'move',it:hit,x:e.clientX,y:e.clientY,moved:false};return req()}
  S.sel=null;S.drag={mode:'pan',x:e.clientX,y:e.clientY};req()});
 cv.addEventListener('pointermove',e=>{const [px,py]=evp(e);S.last=[px,py];const d=S.drag;if(S.ghost)S.ghost.hidden=false;
  if(S.space&&(!d||d.mode!=='move')){if(S.pm){S.cam.yaw-=(e.clientX-S.pm[0])*.01;S.cam.pitch=Math.max(.15,Math.min(1.5,S.cam.pitch+(e.clientY-S.pm[1])*.008))}S.pm=[e.clientX,e.clientY];return req()}
  S.pm=null;
  if(d&&d.mode==='orbit'){S.cam.yaw-=(e.clientX-d.x)*.01;S.cam.pitch=Math.max(.15,Math.min(1.5,S.cam.pitch+(e.clientY-d.y)*.008));d.x=e.clientX;d.y=e.clientY;return req()}
  if(d&&d.mode==='pan'){S.cam.px+=(e.clientX-d.x)*dpr();S.cam.py+=(e.clientY-d.y)*dpr();d.x=e.clientX;d.y=e.clientY;return req()}
  if(d&&d.mode==='move'){if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;
   if(!d.moved){d.moved=true;push();d.it.moving=d.it;S.ghost={...d.it,moving:d.it};S.ghost._m=d.it._m}
   trash.classList.toggle('on',overTrash(e));placeAt(S.ghost,px,py);return req()}
  if(S.ghost&&S.ghost._m){placeAt(S.ghost,px,py);req()}});
 const end=e=>{const d=S.drag;S.drag=null;if(!d)return;
  if(d.mode==='move'&&d.moved){const it=d.it;trash.classList.remove('on');delete it.moving;
   if(overTrash(e)){S.hist.pop();S.ghost=S.armed;del(it);toast('Peça apagada.')}
   else{Object.assign(it,{x:S.ghost.x,y:S.ghost.y,z:S.ghost.z});bake(it);S.ghost=S.armed;restack()}req()}};
 cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
 cv.addEventListener('pointerleave',()=>{if(S.ghost&&S.ghost===S.armed&&!S.drag){S.ghost.hidden=true;req()}});
 cv.addEventListener('contextmenu',e=>e.preventDefault());
 cv.addEventListener('wheel',e=>{e.preventDefault();S.cam.zoom=Math.max(.3,Math.min(6,S.cam.zoom*(e.deltaY>0?.9:1.11)));req()},{passive:false});
 trash.addEventListener('click',()=>{if(S.sel){del(S.sel);toast('Peça apagada.')}else toast('Selecione uma peça (clique nela) ou arraste-a até a lixeira.')});
 // teclado: só quando a janela da Montagem está em uso e o foco não está num campo de texto
 const typing=t=>/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
 el.addEventListener('keydown',e=>{if(typing(e.target))return;const k=e.key;
  if(k===' '){e.preventDefault();if(!S.space){S.space=true;vp.classList.add('orbit')}return}
  if(k==='Delete'||k==='Backspace'){e.preventDefault();if(S.sel){del(S.sel);toast('Peça apagada.')}return}
  if(k==='r'||k==='R'){e.preventDefault();return rotate()}
  if(k==='Escape'){S.sel=null;return disarm()}
  if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='z'){e.preventDefault();return undo()}
  const mv={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[k];if(mv&&S.sel){e.preventDefault();nudge(...mv)}});
 el.addEventListener('keyup',e=>{if(e.key===' '){S.space=false;S.pm=null;vp.classList.remove('orbit')}});
 cv.addEventListener('blur',()=>{S.space=false;S.pm=null;vp.classList.remove('orbit')});
 // arrastar da paleta (HTML5): o fantasma aparece sob o ponteiro e a peça é colocada ao soltar
 let dragPart=null;
 const modelOf=c=>{try{return JSON.parse(c.dataset.model)}catch{return null}};
 el.addEventListener('dragstart',e=>{const c=e.target.closest('[data-part]');if(!c)return;dragPart={p:c.dataset.part,n:c.dataset.name};e.dataTransfer.setData('text/plain',dragPart.p);e.dataTransfer.effectAllowed='copy';
  const o={p:dragPart.p,n:dragPart.n,m:modelOf(c),c:S.color,r:S.ghost?.r||0,x:0,y:0,z:0};dragPart.o=o;withMesh(o)});
 cv.addEventListener('dragover',e=>{if(!dragPart)return;e.preventDefault();e.dataTransfer.dropEffect='copy';const o=dragPart.o;if(!o._m)return;
  if(S.ghost!==o){S.ghost=o;S.armed=null}const [px,py]=evp(e);S.last=[px,py];placeAt(o,px,py);req()});
 cv.addEventListener('dragleave',()=>{if(dragPart&&S.ghost===dragPart.o){S.ghost=S.armed;req()}});
 cv.addEventListener('drop',async e=>{if(!dragPart)return;e.preventDefault();const o=dragPart.o;dragPart=null;await withMesh(o);const [px,py]=evp(e);placeAt(o,px,py);add(o);S.ghost=S.armed;cv.focus();req()});
 el.addEventListener('dragend',()=>{if(dragPart){if(S.ghost===dragPart.o)S.ghost=S.armed;dragPart=null;req()}});
 function undo(){const h=S.hist.pop();if(h==null)return toast('Nada para desfazer.');load(JSON.parse(h))}

 /* ---------- paleta por grupos ---------- */
 const fams=$('#bfam',el),cats=$('#bcats',el),grid=$('#bparts',el),more=$('#bmore',el);let groups=[];
 async function loadGroups(){try{groups=await api('/api/catalog/groups')}catch(x){grid.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`;return}
  fams.innerHTML=`<button role="tab" data-f="" aria-selected="true">⭐ Todas</button><button role="tab" data-f="custom" aria-selected="false">🧩 Peças customizadas</button>`+groups.map(f=>`<button role="tab" data-f="${f.id}" aria-selected="false"><span class="no-tr">${f.icon}</span> ${esc(f.name)} <span class="hint no-tr">${f.count}</span></button>`).join('');applyLang(fams);parts(true)}
 async function parts(reset){if(reset){S.off=0;grid.innerHTML='<p class="hint">Carregando…</p>'}
  if(S.fam==='custom')return customParts(reset);
  const qs=new URLSearchParams({limit:60,offset:S.off,q:S.q,mine:S.mine});if(S.fam!=null)qs.set('family',S.fam);if(S.cat!=null)qs.set('cat',S.cat);
  try{const rows=await api('/api/catalog/parts?'+qs);if(reset)grid.innerHTML='';
   grid.insertAdjacentHTML('beforeend',rows.map(p=>`<button class="pc${p.model&&!p.model.export3d?' refp':''}" draggable="true" data-part="${esc(p.part_num)}" data-name="${esc(p.name)}" data-model="${esc(JSON.stringify(p.model||null))}" title="${esc(p.name)} (#${esc(p.part_num)}) · arraste para a placa ou clique e depois clique na placa${p.model&&p.model.protected?' · '+esc(CAT.REF_MSG):''}">${CAT.imgTag(p.img,p.name)}<span class="no-tr">${esc(p.name)}</span><small class="no-tr">#${esc(p.part_num)}${p.have?' · tenho '+p.have:''}</small>${p.model&&!p.model.export3d?'<i class="rb" title="Só referência de planejamento: exportação 3D indisponível">🔒</i>':''}</button>`).join('')||(reset?`<p class="hint">${S.mine?'Seu repertório está vazio neste grupo. Adicione peças pelo 📸 Importar por imagem ou pela 📋 lista.':'Nenhuma peça encontrada.'}</p>`:''));
   S.off+=rows.length;more.hidden=rows.length<60}catch(x){grid.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}
 // categoria das peças customizadas: as compartilhadas por todos os usuários no catálogo público e as suas
 async function customParts(reset){try{const rows=await CAT.customList(S.q,S.off);
   if(reset)grid.innerHTML='<p class="hint" style="grid-column:1/-1">🧩 Peças criadas no 🛠️ Estúdio Paramétrico: as compartilhadas por todos os usuários e as suas. Para compartilhar uma peça sua, abra-a no Estúdio e escolha “Compartilhar no catálogo público”.</p>';
   grid.insertAdjacentHTML('beforeend',rows.map(p=>`<button class="pc" draggable="true" data-part="cp:${p.id}" data-name="${esc(p.name)}" data-model="null" title="${esc(p.name)} · ${esc(p.author)} · arraste para a placa ou clique e depois clique na placa">${p.preview?CAT.imgTag(p.preview,p.name):'<span class="no-tr" style="font-size:26px">🧩</span>'}<span class="no-tr">${esc(p.name)}</span><small class="no-tr">${p.official?'⭐ ':''}${esc(p.author)}${p.mine&&p.visibility!=='public'?' · 🔒 privada':''}</small></button>`).join('')||(reset?'<p class="hint">Nenhuma peça customizada encontrada.</p>':''));
   applyLang(grid);S.off+=rows.length;more.hidden=rows.length<60}catch(x){grid.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}
 fams.onclick=e=>{const b=e.target.closest('[data-f]');if(!b)return;$$('[data-f]',fams).forEach(x=>x.setAttribute('aria-selected',x===b));S.fam=b.dataset.f===''?null:b.dataset.f==='custom'?'custom':+b.dataset.f;S.cat=null;
  const f=groups.find(x=>x.id===S.fam);cats.innerHTML=f&&f.categories.length>1?f.categories.map(c=>`<button data-k="${c.id}" class="no-tr">${esc(c.name)} <span class="hint">${c.count}</span></button>`).join(''):'';parts(true)};
 cats.onclick=e=>{const b=e.target.closest('[data-k]');if(!b)return;const on=b.classList.toggle('on');$$('[data-k]',cats).forEach(x=>x!==b&&x.classList.remove('on'));S.cat=on?+b.dataset.k:null;parts(true)};
 grid.onclick=e=>{const c=e.target.closest('[data-part]');if(!c)return;$$('.pc.on',grid).forEach(x=>x.classList.remove('on'));c.classList.add('on');arm(c.dataset.part,c.dataset.name,modelOf(c))};
 more.onclick=()=>parts(false);
 let qt=0;$('#bq',el).oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{S.q=e.target.value.trim();parts(true)},300)};
 $('#bmine',el).onchange=e=>{S.mine=e.target.checked;parts(true)};

 /* ---------- cores ---------- */
 CAT.colors().then(cs=>{const ok=new Set(cs.map(c=>c.id));$('#bsw',el).innerHTML=DEF_COLORS.filter(c=>ok.has(c)).map(c=>`<button role="radio" aria-checked="${c===S.color}" data-c="${c}" title="${esc(cs.find(x=>x.id===c).name)}" style="background:${CAT.rgb(c)}"></button>`).join('');
  $('#bcol',el).innerHTML=cs.map(c=>`<option value="${c.id}"${c.id===S.color?' selected':''}>${esc(c.name)}</option>`).join('');req()}).catch(()=>{});
 $('#bsw',el).onclick=e=>{const b=e.target.closest('[data-c]');b&&recolor(+b.dataset.c)};$('#bcol',el).onchange=e=>recolor(+e.target.value);

 /* ---------- salvar, abrir, exportar ---------- */
 function save(){try{LS.set('build.draft',{name:$('#bname',el).value,bid:S.bid,items:snap()})}catch{}}
 const data=()=>({v:1,grid:G,items:snap()});
 async function saveServer(){const name=$('#bname',el).value.trim()||'Montagem';
  try{if(S.bid)await api('/api/builds/'+S.bid,{method:'PUT',body:JSON.stringify({name,data:data()})});else S.bid=(await api('/api/builds',{method:'POST',body:JSON.stringify({name,data:data()})})).id;toast('Montagem salva.');save()}catch(x){toast(ERR.msg(x))}}
 async function openDlg(){let rows;try{rows=await api('/api/builds')}catch(x){return toast(ERR.msg(x))}
  const m=P3.modal(`<h2>📂 Minhas montagens</h2>${rows.length?rows.map(r=>`<div class="note bar" style="margin:4px 0"><b class="no-tr" style="flex:1">${esc(r.name)}</b><span class="hint no-tr">${r.n} peças · ${P3.date(r.updated_at)}</span><button class="b g" data-o="${r.id}">Abrir</button><button class="b" style="background:#c0392b" data-d="${r.id}" aria-label="Excluir">✖</button></div>`).join(''):'<p class="hint">Nenhuma montagem salva.</p>'}
   <div class="bar"><button class="b g" data-n="1">➕ Nova montagem</button></div>`);
  m.el.addEventListener('click',async e=>{const o=e.target.closest('[data-o]'),d=e.target.closest('[data-d]');
   try{if(o){const b=await api('/api/builds/'+o.dataset.o);S.bid=b.id;$('#bname',el).value=b.name;S.hist=[];await load(b.data.items||[]);m.close()}
    if(d&&confirm('Excluir esta montagem?')){await api('/api/builds/'+d.dataset.d,{method:'DELETE'});d.closest('.note').remove()}
    if(e.target.closest('[data-n]')){S.bid=null;S.hist=[];$('#bname',el).value='Minha montagem';await load([]);m.close()}}catch(x){toast(ERR.msg(x))}})}
 // peças iguais (código + cor) agrupadas
 const bom=()=>{const m=new Map();for(const it of S.items){const k=it.p+'|'+it.c;const r=m.get(k)||{p:it.p,n:it.n,c:it.c,q:0};r.q++;m.set(k,r)}return[...m.values()].sort((a,b)=>b.q-a.q)};
 async function bomDlg(){const rows=bom();let inv=[];try{inv=await api('/api/inventory')}catch{}const have=new Map(inv.map(r=>[r.part_num+'|'+r.color_id,r.qty]));const cs=await CAT.colors().catch(()=>[]),cn=id=>cs.find(c=>c.id===id)?.name||id;
  const m=P3.modal(`<h2>📋 Lista de peças <span class="hint no-tr">(${S.items.length})</span></h2>${rows.length?`<table class="tx"><thead><tr><th></th><th>Peça</th><th>Cor</th><th>Precisa</th><th>Tem</th><th></th></tr></thead><tbody>${rows.map(r=>{const h=have.get(r.p+'|'+r.c)||0;
    return`<tr><td><span class="sw" style="background:${CAT.rgb(r.c)}"></span></td><td class="no-tr">${esc(r.n||r.p)} <span class="hint">${CAT.cpId(r.p)?'🧩 customizada':'#'+esc(r.p)}</span></td><td class="no-tr">${esc(cn(r.c))}</td><td class="no-tr">${r.q}</td><td class="no-tr ${h>=r.q?'pos':'neg'}">${h}</td>
    <td class="no-tr">${CAT.cpId(r.p)?`<span class="hint">Estúdio Paramétrico</span>`:`<a href="https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(r.p)}" target="_blank" rel="noopener">BrickLink</a> · <a href="https://www.brickowl.com/search/catalog?query=${encodeURIComponent(r.p)}" target="_blank" rel="noopener">BrickOwl</a> · <a href="https://rebrickable.com/parts/${encodeURIComponent(r.p)}/" target="_blank" rel="noopener">Rebrickable</a>`}</td></tr>`}).join('')}</tbody></table>
   <div class="bar"><button class="b g" data-x2="csv">⬇️ CSV (Rebrickable)</button><button class="b g" data-x2="inv">📦 Adicionar ao meu repertório</button></div>`:'<p class="hint">A placa está vazia.</p>'}`);
  m.el.addEventListener('click',async e=>{const b=e.target.closest('[data-x2]');if(!b)return;if(b.dataset.x2==='csv')return exportCSV();
   b.disabled=true;try{for(const r of rows.filter(r=>!CAT.cpId(r.p)))await api('/api/inventory',{method:'POST',body:JSON.stringify({part_num:r.p,color_id:r.c,qty:r.q})});toast('Peças adicionadas ao repertório.')}catch(x){toast(ERR.msg(x))}finally{b.disabled=false}})}
 const fname=()=>P3.slug($('#bname',el).value);
 function exportCSV(){BM.download(new Blob(['Part,Color,Quantity\n'+bom().filter(r=>!CAT.cpId(r.p)).map(r=>`${r.p},${r.c},${r.q}`).join('\n')+'\n'],{type:'text/csv'}),fname()+'.csv','text/csv')}
 // peça customizada pesada: a montagem mostra uma caixa, mas o STL leva a malha completa na mesma posição
 async function fullCustom(it){const part=await api('/api/parts/'+CAT.cpId(it.p)),raw=await P3.tris(part),b=MESH.bounds(raw),m=it._m,[fw,fl]=foot(m,it.r),
  cx=(it.x+fw/2)*P,cy=(it.y+fl/2)*P,o=[(b.lo[0]+b.hi[0])/2,(b.lo[1]+b.hi[1])/2,b.lo[2]],[ca,sa]=[[1,0],[0,1],[-1,0],[0,-1]][it.r&3];
  return raw.map(t=>t.map(([x,y,z])=>{x-=o[0];y-=o[1];return[cx+ca*x-sa*y,cy+sa*x+ca*y,it.z+z-o[2]]}))}
 // STL só das Peças Compatíveis (motor paramétrico); volumes de referência ficam de fora
 async function exportSTL(){const T=[],skip=S.items.filter(it=>it._m.ref).length;for(const it of S.items){if(it._m.ref)continue;
  if(it._m.simple){T.push(...await fullCustom(it));continue}const V=it._v;for(let i=0;i<V.length;i+=9)T.push([[V[i],V[i+1],V[i+2]],[V[i+3],V[i+4],V[i+5]],[V[i+6],V[i+7],V[i+8]]])}
  if(!T.length)return toast(skip?'Só há peças de referência visual: exportação 3D indisponível.':'A placa está vazia.');
  if(!await UGC.ok('exportar'))return;BM.download(BM.stlBin(T),fname()+'.stl','model/stl');if(skip)toast(`${skip} peça(s) de referência visual ficaram fora do STL.`)}
 function expDlg(){const m=P3.modal(`<h2>⬇️ Exportar planejamento</h2><div class="bar"><button class="b g" data-e="csv">📋 Lista de peças (CSV)</button><button class="b g" data-e="stl">🖨️ STL das Peças Compatíveis</button></div>
  <p class="hint">A lista CSV pode ser importada no Rebrickable (Part, Color, Quantity). O STL junta as Peças Compatíveis geradas pelo motor paramétrico próprio (folga, chanfros e nervuras para impressão 3D); itens de referência visual ficam de fora.</p>`);
  m.el.addEventListener('click',e=>{const b=e.target.closest('[data-e]');if(!b)return;({csv:exportCSV,stl:exportSTL})[b.dataset.e]()})}
 $('.tbar',el).onclick=e=>{const b=e.target.closest('[data-b]');if(!b)return;
  ({rot:rotate,undo,del:()=>S.sel?del(S.sel):toast('Selecione uma peça primeiro.'),save:saveServer,open:openDlg,bom:bomDlg,exp:expDlg,
   clear:()=>{if(S.items.length&&confirm('Tirar todas as peças da placa?')){push();S.items=[];S.sel=null;req()}}})[b.dataset.b]()};

 const ro=new ResizeObserver(req);ro.observe(vp);
 W={arm};el.__close=()=>{ro.disconnect();if(W&&W.arm===arm)W=null};
 const d=LS.get('build.draft',null);if(d&&Array.isArray(d.items)){$('#bname',el).value=d.name||'Minha montagem';S.bid=d.bid||null;load(d.items)}
 loadGroups();req()}
(window.EXTRA_MODULES=window.EXTRA_MODULES||[]).push({id:'build',icon:'🗺️',title:'Planejamento Virtual',color:'#d35400',w:980,h:660,render:mod});
return{open}})();
