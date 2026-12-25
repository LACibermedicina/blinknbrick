/* Janela BrickMaster (apps/brickmaster.html): editor 3D, passos, peças, STL, manual e relatório. Depende de three.js (vendor/), bm-core.js e bm-report.js. */
const $=s=>document.querySelector(s);
const {COL,B,esc,norm}=BM;
const CAT=new Set('b1x1 b1x2 b1x3 b1x4 b2x2 b2x3 b2x4 b2x6 p1x1 p1x2 p1x4 p2x2 p2x4 p2x6'.split(' '));
let S={ps:BM.list(),cur:null,n:0,auto:true,tab:'steps',play:null};
function notify(){try{parent!==window&&parent.postMessage({t:'changed'},location.origin)}catch(e){}}
// grava só o projeto aberto sobre a lista atual (outra janela ou a sincronização podem ter mudado os demais)
const save=()=>{const p=P(),a=BM.list();if(p){p.upd=Date.now();const i=a.findIndex(x=>x.id==p.id);i<0?a.push(p):a[i]=p}S.ps=a;BM.write(a);notify()};
const P=()=>S.ps.find(p=>p.id==S.cur);
const H=b=>b.t=='b'?9.6:b.t=='c'?b.hp*3.2:3.2,topY=b=>b.y+(b.t=='b'?3:b.t=='c'?b.hp:1);
const key=b=>b.t=='c'?'c'+b.cp:b.t+Math.min(b.w,b.l)+'x'+Math.max(b.w,b.l);
const pname=k=>k[0]=='c'?BM.partName(k):(k[0]=='b'?'Tijolo ':'Placa ')+k.slice(1);
/* peças customizadas (Estúdio Paramétrico): a janela principal carrega a peça e manda a malha para cá (CPM: id → malha) */
const CPM=new Map(),CPW=new Set();
const askParent=m=>{try{parent!==window&&parent.postMessage(m,location.origin)}catch(e){}};
function needMesh(id){if(CPM.has(id)||CPW.has(id))return;CPW.add(id);askParent({t:'cpGet',id})}
const FR=['Vamos lá!','Quase mágico!','Mãos à obra, mestre construtor!','Clique! Encaixou!','Que aventura!'];
const txt=(b,i)=>b.n?esc(b.n):b.t=='c'?`${FR[i%5]} Pegue a peça custom “${esc(b.cn)}” e encaixe na coluna ${b.x+1}, linha ${b.z+1}, camada ${Math.floor(b.y/3)+1}.`:`${FR[i%5]} Pegue ${pname(key(b))} ${COL[b.c][0].toLowerCase()} e encaixe na coluna ${b.x+1}, linha ${b.z+1}, camada ${Math.floor(b.y/3)+1}${b.w!=b.l?` (orientação ${b.w}×${b.l})`:''}.`;
/* ---------- 3D ---------- */
// three.js (WebGL) quando disponível; senão, uma vista reserva em canvas 2D com a mesma interface (sem quebrar o app)
const HAS3=(()=>{try{if(!window.THREE)return false;const c=document.createElement('canvas');return!!(c.getContext('webgl2')||c.getContext('webgl'))}catch{return false}})();
const V3=()=>({x:0,y:0,z:0,set(a,b,c){this.x=a;this.y=b;this.z=c;return this}});
let R,SC,CAM,G,meshes=[],cam={th:.8,ph:1.15,d:260,t:HAS3?new THREE.Vector3():V3()},anim=null,sz='',grid=null;
const STUD=HAS3?new THREE.CylinderGeometry(2.4,2.4,1.7,16):null;
function mk(b){if(b.t=='c')needMesh(b.cp);
 if(!HAS3){const h=H(b),y=b.y*3.2+h/2;return{b,visible:true,miss:!CAT.has(key(b)),position:{y},userData:{y,m:{emissive:{hex:0,setHex(v){this.hex=v}}}}}}
 if(b.t=='c'&&CPM.has(b.cp))return mkCustom(b,CPM.get(b.cp));
 const g=new THREE.Group(),h=H(b),W=b.w*8,L=b.l*8,miss=!CAT.has(key(b));
 const m=new THREE.MeshStandardMaterial({color:COL[b.c][1],roughness:.35,metalness:.05}),bg=new THREE.BoxGeometry(W-.2,h,L-.2);
 g.add(new THREE.Mesh(bg,m));g.add(new THREE.LineSegments(new THREE.EdgesGeometry(bg),new THREE.LineBasicMaterial({color:miss?0xfe8a18:0x000000,transparent:true,opacity:miss?1:.35})));
 for(let i=0;i<b.w;i++)for(let j=0;j<b.l;j++){const s=new THREE.Mesh(STUD,m);s.position.set(i*8+4-W/2,h/2+.85,j*8+4-L/2);g.add(s)}
 g.position.set(b.x*8+W/2,b.y*3.2+h/2,b.z*8+L/2);g.userData.y=g.position.y;g.userData.m=m;return g}
// malha da peça custom no three.js (Z do Estúdio vira Y aqui); cores próprias (personagem) ou a cor do passo
function mkCustom(b,cm){const g=new THREE.Group(),h=H(b),W=b.w*8,L=b.l*8,n=cm.tris.length,pos=new Float32Array(n*9),colA=cm.hex?new Float32Array(n*9):null;
 cm.tris.forEach((t,i)=>{t.forEach((v,k)=>{pos.set([v[0],v[2]-h/2,v[1]],i*9+k*3);if(colA){const c=new THREE.Color(cm.hex[i]);colA.set([c.r,c.g,c.b],i*9+k*3)}})});
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));if(colA)geo.setAttribute('color',new THREE.BufferAttribute(colA,3));geo.computeVertexNormals();
 const m=new THREE.MeshStandardMaterial({color:colA?0xffffff:COL[b.c][1],vertexColors:!!colA,roughness:.4,metalness:.05,side:THREE.DoubleSide});
 g.add(new THREE.Mesh(geo,m));g.position.set(b.x*8+W/2,b.y*3.2+h/2,b.z*8+L/2);g.userData.y=g.position.y;g.userData.m=m;return g}
function init3(){if(R)return;const cv=$('#cv');if(!HAS3){R=lite(cv);CAM={aspect:1,updateProjectionMatrix(){},position:{set(){}},lookAt(){}};G={clear(){},add(){}};SC=null}else{R=new THREE.WebGLRenderer({canvas:cv,antialias:true,preserveDrawingBuffer:true,alpha:true});SC=new THREE.Scene();CAM=new THREE.PerspectiveCamera(40,1,1,4000);
 SC.add(new THREE.HemisphereLight(0xffffff,0x8899aa,.95));const d=new THREE.DirectionalLight(0xffffff,.8);d.position.set(100,200,120);SC.add(d);G=new THREE.Group();SC.add(G)}
 let dr=null;cv.onpointerdown=e=>{dr=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId);cv.style.cursor='grabbing'};cv.onpointerup=()=>{dr=null;cv.style.cursor='grab'};
 cv.onpointermove=e=>{if(!dr)return;cam.th-=(e.clientX-dr[0])*.01;cam.ph=Math.min(3,Math.max(.15,cam.ph-(e.clientY-dr[1])*.01));dr=[e.clientX,e.clientY]};
 cv.onwheel=e=>{e.preventDefault();cam.d*=e.deltaY>0?1.08:.92};loop()}
function build(){init3();G.clear();meshes=[];const p=P();let mx=[1,1,1],mn=[0,0,0];
 p.bricks.forEach(b=>{const m=mk(b);G.add(m);meshes.push(m);mx=[Math.max(mx[0],(b.x+b.w)*8),Math.max(mx[1],topY(b)*3.2),Math.max(mx[2],(b.z+b.l)*8)]});
 grid={s:Math.max(mx[0],mx[2])*2+40,cx:mx[0]/2,cz:mx[2]/2};if(HAS3){const gr=new THREE.GridHelper(grid.s,Math.ceil(Math.max(mx[0],mx[2])/4+5),0x8899aa,0xaabbcc);gr.position.set(mx[0]/2,-.1,mx[2]/2);G.add(gr)}
 cam.t.set(mx[0]/2,mx[1]/2,mx[2]/2);cam.d=Math.max(...mx)*2.4+40;show(Math.min(S.n,p.bricks.length),false)}
function show(n,an){S.n=n;meshes.forEach((m,i)=>{m.visible=i<n;m.userData.m.emissive.setHex(i==n-1?0x3a3300:0)});if(an&&n>0)anim={i:n-1,t:0};if(!S.quiet)ui()}
function loop(){requestAnimationFrame(loop);const c=$('#cvw');if(!c)return;const k=c.clientWidth+'x'+c.clientHeight;if(k!=sz&&c.clientWidth){sz=k;R.setSize(c.clientWidth,c.clientHeight,false);CAM.aspect=c.clientWidth/c.clientHeight;CAM.updateProjectionMatrix()}
 if(S.auto&&!anim)cam.th+=.006;if(anim){anim.t+=.045;const m=meshes[anim.i],e=Math.min(1,anim.t),q=1-Math.pow(1-e,3);if(m)m.position.y=m.userData.y+(1-q)*80+(e<1?0:0);if(e>=1){if(m)m.position.y=m.userData.y;anim=null}}
 place();R.render(SC,CAM)}
function place(){CAM.position.set(cam.t.x+cam.d*Math.sin(cam.ph)*Math.sin(cam.th),cam.t.y+cam.d*Math.cos(cam.ph),cam.t.z+cam.d*Math.sin(cam.ph)*Math.cos(cam.th));CAM.lookAt(cam.t)}
/* vista reserva (sem WebGL): caixas com pinos, pintor de trás para frente, mesma câmera orbital */
function lite(cv){const g=cv.getContext('2d');let clear=null;const hex=c=>{const n=typeof c==='number'?c:parseInt(String(c).slice(1),16);return[n>>16&255,n>>8&255,n&255]};
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],cr=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dt=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],nz=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
 function render(){const W=cv.width,Hh=cv.height;if(clear){g.fillStyle=clear;g.fillRect(0,0,W,Hh)}else g.clearRect(0,0,W,Hh);
  const t=[cam.t.x,cam.t.y,cam.t.z],e=[t[0]+cam.d*Math.sin(cam.ph)*Math.sin(cam.th),t[1]+cam.d*Math.cos(cam.ph),t[2]+cam.d*Math.sin(cam.ph)*Math.cos(cam.th)],
   f=nz(sub(t,e)),r=nz(cr(f,[0,1,0])),u=cr(r,f),F=Hh/(2*Math.tan(20*Math.PI/180)),L=nz([.4,1,.6]);
  const pr=p=>{const v=sub(p,e),z=dt(v,f);return z>1?[W/2+F*dt(v,r)/z,Hh/2-F*dt(v,u)/z,z]:null};
  if(grid){g.strokeStyle='rgba(136,153,170,.45)';g.lineWidth=1;const n=Math.ceil(grid.s/8/2);for(let i=-n;i<=n;i++)for(const k of[0,1]){const a=k?[grid.cx+i*8,0,grid.cz-n*8]:[grid.cx-n*8,0,grid.cz+i*8],b=k?[grid.cx+i*8,0,grid.cz+n*8]:[grid.cx+n*8,0,grid.cz+i*8],A=pr(a),B=pr(b);if(A&&B){g.beginPath();g.moveTo(A[0],A[1]);g.lineTo(B[0],B[1]);g.stroke()}}}
  const faces=[],box=(x0,y0,z0,x1,y1,z1,col,em,edge)=>{const v=(i,j,k)=>[i?x1:x0,j?y1:y0,k?z1:z0];
   for(const [n,q] of [[[0,1,0],[v(0,1,0),v(1,1,0),v(1,1,1),v(0,1,1)]],[[0,-1,0],[v(0,0,0),v(0,0,1),v(1,0,1),v(1,0,0)]],[[1,0,0],[v(1,0,0),v(1,0,1),v(1,1,1),v(1,1,0)]],[[-1,0,0],[v(0,0,0),v(0,1,0),v(0,1,1),v(0,0,1)]],[[0,0,1],[v(0,0,1),v(0,1,1),v(1,1,1),v(1,0,1)]],[[0,0,-1],[v(0,0,0),v(1,0,0),v(1,1,0),v(0,1,0)]]]){
    const c=[(x0+x1)/2+n[0]*(x1-x0)/2,(y0+y1)/2+n[1]*(y1-y0)/2,(z0+z1)/2+n[2]*(z1-z0)/2];if(dt(n,sub(e,c))<=0)continue;const P=q.map(pr);if(P.some(p=>!p))continue;
    const k=.55+.45*Math.max(0,dt(n,L)),cc=col.map((x,i)=>Math.min(255,Math.round(x*k+(em?[58,51,0][i]:0))));faces.push({P,z:P.reduce((a,p)=>a+p[2],0)/4,fill:`rgb(${cc})`,edge})}};
  for(const m of meshes){if(!m.visible)continue;if(m.b.t=='c'&&CPM.has(m.b.cp)){const b=m.b,cm=CPM.get(b.cp),cx=b.x*8+b.w*4,cz=b.z*8+b.l*4,y0=m.position.y-H(b)/2,base=hex(COL[b.c][1]),em=m.userData.m.emissive.hex;
    cm.tris.forEach((t,i)=>{const P=t.map(v=>pr([cx+v[0],y0+v[2],cz+v[1]]));if(P.some(q=>!q))return;const nn=nz(cr(sub(P[1],P[0]),sub(P[2],P[0]))),k=.6+.4*Math.abs(nn[2]||.5),c=cm.hex?hex(cm.hex[i]):base;
     faces.push({P,z:(P[0][2]+P[1][2]+P[2][2])/3,fill:`rgb(${c.map((x,j)=>Math.min(255,Math.round(x*k+(em?[58,51,0][j]:0))))})`,edge:null})});continue}
   const b=m.b,h=H(b),W8=b.w*8,L8=b.l*8,x0=b.x*8,z0=b.z*8,y0=m.position.y-h/2,col=hex(COL[b.c][1]),em=m.userData.m.emissive.hex,ed=m.miss?'#fe8a18':'rgba(0,0,0,.35)';
   box(x0+.1,y0,z0+.1,x0+W8-.1,y0+h,z0+L8-.1,col,em,ed);for(let i=0;i<b.w;i++)for(let j=0;j<b.l;j++)box(x0+i*8+1.6,y0+h,z0+j*8+1.6,x0+i*8+6.4,y0+h+1.7,z0+j*8+6.4,col,em,null)}
  faces.sort((a,b)=>b.z-a.z);for(const q of faces){g.beginPath();q.P.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();g.fillStyle=q.fill;g.fill();g.strokeStyle=q.edge||q.fill;g.lineWidth=q.edge?1:.5;g.stroke()}}
 return{domElement:cv,render,setSize(w,h){cv.width=w;cv.height=h},setClearColor(c,a){clear=a?'#'+hex(c).map(x=>x.toString(16).padStart(2,'0')).join(''):null}}}
/* ---------- STL (o gerador fica em BM, bm-core.js: o mesmo vale para a Comunidade) ---------- */
function dl(d,fn,type){try{BM.download(d,fn,type||'text/plain')}catch(e){}}
const kw=BM.keyDims;
function closeOv(){['#man','#rep'].forEach(q=>$(q).style.display='none');document.body.classList.remove('pr-man','pr-rep')}
// aviso de responsabilidade sobre o conteúdo (diretrizes de PI, item 5), uma vez por sessão
const ugcOk=()=>{try{if(sessionStorage.getItem('bnb.ugc')==='1')return true}catch{}const ok=confirm('Antes de exportar: você é o único responsável pela originalidade dos textos, logotipos e formas que inserir. O blinknbrick gera Blocos Paramétricos Customizados compatíveis com o Sistema de Encaixe Padrão 8mm; não use marcas ou desenhos de terceiros sem autorização.\n\nContinuar?');if(ok)try{sessionStorage.setItem('bnb.ugc','1')}catch{}return ok};
function stlOne(w,l,t,tol,ho,ascii){if(!ugcOk())return;const lo=Math.min(w,l),hi=Math.max(w,l),nm=BM.fileSafe(t+lo+'x'+hi),T=BM.stlTris(lo,hi,t,tol,ho);
 dl(ascii?BM.stlAscii(T,nm):BM.stlBin(T),nm+'.stl','model/stl')}
function stlDlg(w,l,t,tol,ho){const nm=BM.fileSafe(t+Math.min(w,l)+'x'+Math.max(w,l));S.stl=[w,l,t,tol,ho];
 modal(`<h2>🖨️ STL: ${nm.replace('_',' ')}</h2><p>Unidade: mm, Z para cima. Bloco Paramétrico Customizado: folga de ${tol} mm por lado, chanfro de base${ho?', oco com nervuras de retenção próprias':', maciço'}. Valide no fatiador (Cura/PrusaSlicer) e teste o encaixe.</p><div class="r" style="display:flex;gap:6px;flex-wrap:wrap"><button class="b k" data-act="stl1" data-ascii="0">⬇️ Baixar .stl (binário)</button><button class="b g" data-act="stl1" data-ascii="1">⬇️ Baixar .stl (texto ASCII)</button></div>`)}
function stlZipDl(only){const p=P();if(!p||!ugcOk())return;
 if(only&&!BM.parts(p).some(x=>!x.cat))return modal('<h3>✅ Todas as peças deste projeto estão no acervo padrão: nenhuma peça customizada para imprimir.</h3>');
 const o={tol:+($('#ztol')?.value||.1),hollow:!!$('#zho')?.checked,onlyCustom:only},ids=[...new Set(p.bricks.filter(b=>b.t=='c').map(b=>b.cp))],
  go=custom=>BM.download(BM.stlZip(p,{...o,custom}),BM.fileName(p).replace(BM.EXT,'')+'-stl.zip','application/zip');
 if(!ids.length)return go({});
 // peças custom: a janela principal busca a malha completa no Estúdio Paramétrico e devolve aqui
 const req=Date.now()+Math.random();S.zipReq={req,go,timer:setTimeout(()=>{if(S.zipReq?.req===req){S.zipReq=null;$('#md').style.display='none';go({})}},60000)};
 modal('<h3>⏳ Preparando o .zip com as peças customizadas…</h3>');askParent({t:'cpFull',ids,req})}
/* ---------- desenho técnico ---------- */
function tech(w,l,t){const lo=Math.min(w,l),hi=Math.max(w,l),U=16,pw=hi*U,ph=lo*U,h=t=='b'?9.6:3.2,sh=h/8*U,Wd=pw+90,Ht=ph+sh+84;let s=`<svg viewBox="0 0 ${Wd} ${Ht}" font-size="10" fill="currentColor" stroke="currentColor" stroke-width="1.2"><text x="30" y="12" stroke="none">Vista superior</text><text x="${30+pw/2-20}" y="26" stroke="none">${hi*8} mm</text><rect x="30" y="30" width="${pw}" height="${ph}" fill="none" stroke-width="2"/>`;
 for(let i=0;i<lo;i++)for(let j=0;j<hi;j++)s+=`<circle cx="${30+U/2+j*U}" cy="${30+U/2+i*U}" r="${U*.3}" fill="none"/>`;
 s+=`<text x="${pw+36}" y="${30+ph/2}" stroke="none">${lo*8} mm</text><text x="30" y="${ph+52}" stroke="none">Vista lateral</text>`;
 const y0=ph+60;for(let j=0;j<hi;j++)s+=`<rect x="${30+j*U+U*.2}" y="${y0-1.7/8*U}" width="${U*.6}" height="${1.7/8*U}" fill="none"/>`;
 return s+`<rect x="30" y="${y0}" width="${pw}" height="${sh}" fill="none" stroke-width="2"/><text x="${pw+36}" y="${y0+sh/2+3}" stroke="none">${h} mm</text><text x="30" y="${y0+sh+14}" stroke="none">Pino Ø4,8 × 1,7 mm · passo 8 mm</text></svg>`}
/* ---------- UI ---------- */
const MN=[['🆕','Novo','new'],['📥','Importar','imp'],['🪜','Passos','steps',1],['🧩','Peças','parts',1],['🛠️','Peça custom','parts',1],['📐','Técnico','tech',1],['🕸️','Grafo','graph',1],['🎬','Animação 3D','anim',1],['📘','Manual','man',1],['📄','Relatório PDF','rep',1],['🖨️','Baixar STL','stlz',1],['💾','Baixar .BnBrick','dlp',1],['✖️','Fechar projeto','close',1],['📚','Fontes','src'],['❓','Ajuda','help']];
// botões de edição só existem enquanto há um projeto aberto
function menu(){$('#menu').innerHTML=MN.filter(m=>!m[3]||P()).map(m=>`<button class="mi" data-a="${m[2]}"><i>${m[0]}</i>${m[1]}</button>`).join('')}
$('#menu').onclick=e=>{const a=e.target.closest('[data-a]');a&&go(a.dataset.a)};
function modal(h){$('#md').innerHTML=`<div class="box">${h}<div class="r" style="margin-top:8px"><button class="b g" data-act="mdclose">Fechar</button></div></div>`;$('#md').style.display='flex'}
function go(a){if(a=='new')return newDlg();if(a=='imp')return impFile();if(a=='src')return modal(BM.SRC);if(a=='help')return modal(BM.HELP);
 if(!P())return modal('<h3>Abra ou crie um projeto primeiro 🧱</h3>');
 if(a=='close')return welcome();if(a=='dlp'){BM.exportProject(S.cur);return}
 if(a=='man')return manual();if(a=='rep')return report();if(a=='stlz')return tab('tech');if(a=='anim'){S.auto=true;play(true);return}tab(a)}
function newDlg(){modal(`<h2>✨ O que vamos construir?</h2><p>Descreva sua figura (ex.: “um robô amigo”, “casa com telhado vermelho”, “carro de corrida”, “torre”, “árvore”). O app monta a base com o acervo padrão de blocos e você ajusta depois.</p><textarea id="dsc" style="height:80px;width:100%" placeholder="Descreva o objetivo…"></textarea><div class="r" style="margin-top:8px"><button class="b" data-act="mkp">🚀 Gerar projeto</button></div>`)}
function mkP(){const p=BM.create($('#dsc').value||'figura livre');if(!p)return modal('<h3>⚠ Sem espaço no navegador para salvar o projeto.</h3>');S.ps=BM.list();$('#md').style.display='none';notify();open_(p.id)}
async function impFile(){const f=await BM.pickFile();if(!f)return;try{const p=await BM.importFile(f);S.ps=BM.list();notify();open_(p.id)}catch(e){modal('<h3>⚠ '+esc(ERR.msg(e))+'</h3>')}}
function welcome(){S.cur=null;if(S.play){clearInterval(S.play);S.play=null}anim=null;$('#pj').classList.remove('on');const h=$('#home');h.style.display='flex';
 h.innerHTML=`<div class="wl"><div class="big">🧱</div><h2>BrickMaster</h2><p>Crie um projeto, importe um arquivo <b>.BnBrick</b> ou abra um projeto existente.</p><div class="r"><button class="b" data-a="new">➕ Novo projeto</button><button class="b g" data-a="imp">📥 Importar</button></div>${S.ps.length?`<h3>Seus projetos</h3><div class="chips">${S.ps.map(p=>`<button data-o="${esc(p.id)}">${esc(p.emo)} ${esc(p.name)}${p.imp?' <span class="badge">Importado</span>':''}</button>`).join('')}</div>`:''}</div>`;menu()}
$('#home').onclick=e=>{const o=e.target.closest('[data-o]');if(o)return open_(o.dataset.o);const a=e.target.closest('[data-a]');a&&go(a.dataset.a)};
function open_(id){S.ps=BM.list();if(!BM.get(id))return welcome();S.cur=id;S.n=P().bricks.length;S.tab='steps';$('#home').style.display='none';$('#pj').classList.add('on');init3();build();menu();tab('steps')}
function tab(t){S.tab=t;$('#tabs').innerHTML=[['steps','🪜 Passos'],['parts','🧩 Peças'],['tech','📐 Técnico'],['graph','🕸️ Grafo']].map(x=>`<button data-t="${x[0]}" class="${x[0]==t?'on':''}">${x[1]}</button>`).join('');$('#tabs').onclick=e=>{const b=e.target.closest('[data-t]');b&&tab(b.dataset.t)};render()}
function ui(){const p=P();if(!p)return;$('#tb').innerHTML=`<input id="pn" value="${esc(p.name)}" style="width:130px"><button class="b g" data-c="0">⏮</button><button class="b g" data-c="-">◀</button><b>${S.n}/${p.bricks.length}</b><button class="b g" data-c="+">▶</button><button class="b g" data-c="e">⏭</button><button class="b k" data-c="p">${S.play?'⏸ Pausar':'▶️ Animar'}</button><button class="b" data-c="r">🔄 ${S.auto?'Girando':'Parado'}</button>`;
 $('#pn').onchange=e=>{p.name=BM.cleanName(e.target.value)||p.name;e.target.value=p.name;save()};if(S.tab=='steps'||S.tab=='graph')render()}
$('#tb').onclick=e=>{const c=e.target.closest('[data-c]')?.dataset.c,p=P();if(!c)return;const N=p.bricks.length;
 if(c=='0')show(0,0);if(c=='-')show(Math.max(0,S.n-1),0);if(c=='+')show(Math.min(N,S.n+1),1);if(c=='e')show(N,0);if(c=='r'){S.auto=!S.auto;ui()}if(c=='p')play()};
function play(fromStart){const p=P();if(S.play){clearInterval(S.play);S.play=null;return ui()}if(fromStart||S.n>=p.bricks.length)show(0,0);
 S.play=setInterval(()=>{if(S.n>=p.bricks.length){clearInterval(S.play);S.play=null;return ui()}show(S.n+1,1)},1100);ui()}
function render(){const p=P(),b=$('#body');if(!p)return;
 if(S.tab=='steps')b.innerHTML=`<p style="color:var(--mut);margin:2px 0 8px">${esc(p.emo)} <b>${esc(p.desc||p.name)}</b></p>`+p.bricks.map((x,i)=>`<div class="st ${i==S.n-1?'on':''}" data-i="${i}"><b>Passo ${i+1}</b> ${CAT.has(key(x))?'':`<span class="badge" data-stl="${i}">🖨️ imprimir STL</span>`}<br>${txt(x,i)}<input data-n="${i}" placeholder="✏️ Detalhar / alterar instrução…" value="${esc(x.n)}"><div class="r"><button class="b g" data-m="up${i}">▲</button><button class="b g" data-m="dn${i}">▼</button><button class="b" data-m="rm${i}">🗑</button></div></div>`).join('');
 if(S.tab=='parts'){const mt=p.bricks.reduce((m,x)=>Math.max(m,topY(x)),0);b.innerHTML=`<b>Acervo padrão</b><div class="chips">${[...CAT].map(k=>`<button data-k="${k}">${pname(k)}</button>`).join('')}</div><b>🧩 Peças customizadas e personagens</b><p style="color:var(--mut);margin:2px 0">Use peças do Estúdio Paramétrico (as suas e as compartilhadas), inclusive personagens criados a partir de foto. A posição é a do formulário abaixo.</p><div class="r" style="margin:4px 0 10px"><button class="b k" data-f="cp">🧩 Escolher peça custom…</button></div><b>Adicionar bloco / tamanho fora do acervo</b><p style="color:var(--mut);margin:2px 0">Tamanhos fora do acervo ficam marcados em laranja e geram STL.</p><div class="frm"><label>Largura (pinos)<input id="fw" type="number" min="1" max="16" value="2"></label><label>Comprimento<input id="fl" type="number" min="1" max="16" value="2"></label><label>Tipo<select id="ft"><option value="b">Tijolo (9,6 mm)</option><option value="p">Placa (3,2 mm)</option></select></label><label>Cor<select id="fc">${COL.map((c,i)=>`<option value="${i}">${c[0]}</option>`).join('')}</select></label><label>Coluna x<input id="fx" type="number" min="0" value="0"></label><label>Linha z<input id="fz" type="number" min="0" value="0"></label><label>Altura y (placas)<input id="fy" type="number" min="0" value="${mt}"></label><label>Tolerância mm<input id="ftol" type="number" step=".05" value=".1"></label><label><input id="fho" type="checkbox" style="width:auto"> Oca (economiza filamento)</label></div><div class="r" style="margin-top:8px;display:flex;gap:6px"><button class="b k" data-f="add">➕ Adicionar ao projeto</button><button class="b g" data-f="stl">🖨️ Gerar STL</button></div>`}
 if(S.tab=='graph')return BM.graphView(b,p,{cur:S.n-1});
 if(S.tab=='tech'){const pt=BM.parts(p),np=pt.filter(x=>!x.cat).length;
  b.innerHTML=`<div class="card"><b>🖨️ Baixar peças em STL</b><div class="frm" style="margin:6px 0"><label>Tolerância mm<input id="ztol" type="number" step=".05" min="0" max=".5" value=".1"></label><label><input id="zho" type="checkbox" style="width:auto"> Oca (economiza filamento)</label></div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="b k" data-z="all">📦 Todas (${pt.length}) .zip</button><button class="b g" data-z="cust">🖨️ Só fora do acervo (${np}) .zip</button></div></div>`+
  pt.map(x=>`<div class="card"><b>${pname(x.key)}</b> × ${x.n} ${x.cat?'✅ no acervo':'<span class="badge">🖨️ imprimir</span>'} <button class="b g" data-s1="${x.key}" style="padding:2px 8px">⬇️ STL</button>${x.custom?`<p style="color:var(--mut);margin:4px 0">Peça do Estúdio Paramétrico: ${x.w}×${x.l} pinos de área. O STL vem completo do Estúdio e entra no .zip junto com os blocos.</p>`:tech(x.w,x.l,x.t)}</div>`).join('')}}
$('#body').onclick=e=>{const p=P(),t=e.target;let a;
 if(a=t.closest('[data-z]'))return stlZipDl(a.dataset.z=='cust');
 if(a=t.closest('[data-s1]')){if(a.dataset.s1[0]=='c')return askParent({t:'cpStl',id:+a.dataset.s1.slice(1)});const[w,l]=kw(a.dataset.s1);return stlOne(w,l,a.dataset.s1[0],+($('#ztol')?.value||.1),!!$('#zho')?.checked,false)}
 if(a=t.closest('[data-stl]')){const x=p.bricks[+a.dataset.stl];if(x.t=='c')return askParent({t:'cpStl',id:x.cp});return stlDlg(x.w,x.l,x.t,.1,false)}
 if(a=t.closest('[data-m]')){const m=a.dataset.m,i=+m.slice(2);if(m[0]=='r'){p.bricks.splice(i,1);S.n=Math.min(S.n,p.bricks.length)}else{const j=m[0]=='u'?i-1:i+1;if(j>=0&&j<p.bricks.length)[p.bricks[i],p.bricks[j]]=[p.bricks[j],p.bricks[i]]}save();build();return render()}
 if(a=t.closest('[data-k]')){const k=a.dataset.k;fw.value=k[1];fl.value=k.slice(3);ft.value=k[0];return}
 if((a=t.closest('[data-f]'))&&a.dataset.f=='cp'){S.cpAt={x:+fx.value,y:+fy.value,z:+fz.value,c:+fc.value};return askParent({t:'cpPick'})}
 if(a=t.closest('[data-f]')){const w=+fw.value,l=+fl.value,tt=ft.value;if(a.dataset.f=='stl')return stlDlg(w,l,tt,+ftol.value,fho.checked);
  p.bricks.push(B(w,l,tt,+fx.value,+fy.value,+fz.value,+fc.value));S.n=p.bricks.length;save();build();return render()}
 if(a=t.closest('[data-i]')&&!t.matches('input'))show(+a.dataset.i+1,1)};
$('#body').onchange=e=>{const i=e.target.dataset.n;if(i!=null){P().bricks[+i].n=e.target.value;save();render()}};
function manual(){const p=P(),keep=S.n,c=$('#cv'),W=c.width,Hh=c.height,o=document.createElement('canvas');o.width=520;o.height=Math.round(520*Hh/W);const x=o.getContext('2d'),oa=S.auto;S.auto=false;anim=null;const ic=[];
 meshes.forEach(m=>m.position.y=m.userData.y);
 p.bricks.forEach((b,i)=>{show(i+1,0);R.render(SC,CAM);x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);x.drawImage(c,0,0,o.width,o.height);ic.push(o.toDataURL('image/jpeg',.7))});
 S.auto=oa;show(keep,0);const q={};p.bricks.forEach(b=>q[key(b)]=(q[key(b)]||0)+1);
 $('#man').innerHTML=`<div class="mn"><div class="nop" style="display:flex;gap:6px"><button class="b" data-act="closeov">✖ Fechar</button><button class="b k" data-act="print">🖨️ Salvar como PDF</button><button class="b g" data-act="dlman">⬇️ Baixar .html</button></div>
 <div class="mp cov">${esc(p.emo)}<h1 style="color:var(--ac);margin:4px">Manual de Montagem: ${esc(p.name)}</h1><div style="font-size:16px">${esc(p.desc||'')}<br>🧱 ${p.bricks.length} passos · ${Object.keys(q).length} tipos de peça</div></div>
 <div class="mp"><h2>🧰 Peças necessárias</h2>${Object.keys(q).map(k=>`<div style="display:inline-block;width:48%;vertical-align:top"><b>${pname(k)} × ${q[k]}</b> ${CAT.has(k)?'':'🖨️'}${tech(...kw(k),k[0])}</div>`).join('')}<p>🖨️ = peça fora do acervo: imprima o STL gerado na aba Peças.</p></div>
 ${p.bricks.map((b,i)=>`<div class="mp"><h2>Passo ${i+1} de ${p.bricks.length}</h2><img src="${ic[i]}"><p>${txt(b,i)}</p><p>🧩 Peça: <b>${pname(key(b))}</b> · cor <b>${COL[b.c][0]}</b></p></div>`).join('')}
 <div class="mp cov">🎉<h2>Parabéns, mestre construtor!</h2><div style="font-size:16px">Sua figura está pronta. Que tal inventar um novo projeto?</div></div></div>`;document.body.classList.add('pr-man');$('#man').style.display='block'}
/* ---------- relatório: fotos de cada passo em tamanho fixo (não depende do tamanho da janela) ---------- */
function shots(W,Hh,q,stride){const p=P(),c=$('#cvw'),w0=c.clientWidth||W,h0=c.clientHeight||Hh,keep=S.n,oa=S.auto,t0=cam.th,p0=cam.ph,N=p.bricks.length,out=[];
 S.auto=false;anim=null;meshes.forEach(m=>m.position.y=m.userData.y);cam.th=.8;cam.ph=1.12;
 R.setClearColor(0xffffff,1);R.setSize(W,Hh,false);CAM.aspect=W/Hh;CAM.updateProjectionMatrix();
 const snap=n=>{show(n,0);place();R.render(SC,CAM);return R.domElement.toDataURL('image/jpeg',q)};
 try{for(let i=0;i<N;i+=stride)out.push({i,src:snap(i+1)});snap(N);meshes.forEach(m=>m.userData.m.emissive.setHex(0));place();R.render(SC,CAM);var hero=R.domElement.toDataURL('image/jpeg',.85)}
 finally{R.setClearColor(0x000000,0);R.setSize(w0,h0,false);CAM.aspect=w0/h0;CAM.updateProjectionMatrix();sz='';cam.th=t0;cam.ph=p0;S.auto=oa;show(keep,0)}
 return{out,hero}}
function report(){const p=P();if(!p)return;const stride=Math.max(1,Math.ceil(p.bricks.length/120));let sh;S.quiet=true;try{sh=shots(560,380,.72,stride)}finally{S.quiet=false}ui();
 $('#rep').innerHTML=`<div class="nop rb"><button class="b" data-act="closeov">✖ Fechar</button><button class="b k" data-act="print">🖨️ Salvar como PDF</button><span style="color:var(--mut)">Na janela de impressão escolha “Salvar como PDF” e mantenha ligada a opção de cores/gráficos de fundo.</span></div>`+BM.report(p,{hero:sh.hero,shots:sh.out,text:txt,stride});
 document.body.classList.add('pr-rep');$('#rep').style.display='block';$('#rep').scrollTop=0}
addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==parent)return;const m=e.data||{};
 if(m.t==='open'){if(S.cur==m.id&&BM.get(m.id))return;open_(m.id)}
 if(m.t==='report'){if(!BM.get(m.id))return;if(S.cur!=m.id)open_(m.id);report()}
 // malha de uma peça custom (pedida por needMesh) ou peça escolhida para entrar no projeto
 if(m.t==='cpMesh'||m.t==='cpAdd'){const cm=m.mesh;if(!cm||!Array.isArray(cm.tris))return;CPW.delete(m.id);CPM.set(m.id,cm);
  if(m.t==='cpAdd'){const p=P();if(!p)return;const at={...(S.cpAt||{x:0,y:0,z:0,c:0})},fw=Math.max(1,Math.min(40,cm.w)),fl=Math.max(1,Math.min(40,cm.l));
   // não entra dentro do modelo: sobe até o topo do que já estiver nesse ponto
   for(const b of p.bricks)if(at.x<b.x+b.w&&b.x<at.x+fw&&at.z<b.z+b.l&&b.z<at.z+fl)at.y=Math.max(at.y,topY(b));p.bricks.push({t:'c',cp:m.id,cn:String(cm.name||'Peça custom').slice(0,60),w:Math.max(1,Math.min(40,cm.w)),l:Math.max(1,Math.min(40,cm.l)),hp:Math.max(1,Math.min(60,Math.ceil(cm.h/3.2-.05))),x:at.x,y:at.y,z:at.z,c:at.c,n:''});
   S.n=p.bricks.length;save()}
  if(P()){build();render()}return}
 if(m.t==='cpFail'){CPW.delete(m.id);return}
 if(m.t==='cpFullRes'&&S.zipReq&&S.zipReq.req===m.req){const z=S.zipReq;S.zipReq=null;clearTimeout(z.timer);$('#md').style.display='none';z.go(m.meshes||{});return}
 if(m.t==='refresh'){S.ps=BM.list();if(S.cur&&!BM.get(S.cur))return welcome();if(S.cur){ui();render()}else welcome()}});
welcome();
try{parent!==window&&parent.postMessage({t:'ready'},location.origin)}catch(e){}
/* ações dos botões gerados em HTML (sem onclick inline: a CSP do site bloqueia script inline) */
document.addEventListener('click',e=>{const a=e.target.closest('[data-act]');if(!a)return;
 ({stl1:()=>S.stl&&stlOne(...S.stl,a.dataset.ascii==='1'),mdclose:()=>$('#md').style.display='none',mkp:mkP,closeov:closeOv,print:()=>print(),
  dlman:()=>dl(document.querySelector('.mn').outerHTML,'manual.html','text/html')})[a.dataset.act]?.()});
