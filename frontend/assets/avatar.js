'use strict';
/* Avatar Brick do usuário: personagem voxel 3D de desenho próprio (cabeça grande com antena, corpo e pernas curtos —
   proporções distintas das figuras comerciais de blocos), animado e desenhado em <canvas> 2D (sem bibliotecas).
   Depende de bm-core.js (BM.COL = paleta de cores dos blocos). A configuração do avatar é sempre validada por BA.clean —
   o mesmo conjunto de valores é aceito pelo servidor (backend/main.py → clean_avatar). */
const BA=(()=>{
const SKINS=['#f1c9a5','#d9a066','#a86b3c','#6b4226','#9ad0c2'];
const COLORS=BM.COL.map(c=>c[1]),NAMES=BM.COL.map(c=>c[0]);
const HATS=[['none','Sem chapéu'],['hair','Cabelo'],['mohawk','Moicano'],['cap','Boné'],['crown','Coroa']];
const FACES=[['smile','Sorriso'],['grin','Sorrisão'],['surprised','Surpreso'],['smirk','Sorriso de lado']];
const ACCS=[['none','Nenhum'],['glasses','Óculos'],['cape','Capa'],['backpack','Mochila']];
const ANIMS=[['idle','Parado'],['wave','Acenar'],['walk','Andar'],['dance','Dançar']];
const DEF={skin:SKINS[0],torso:'#0055bf',legs:'#1b2a34',hatc:'#fe8a18',hat:'none',face:'smile',acc:'none',anim:'idle'};
const pick=(list,v,d)=>typeof v==='string'&&list.includes(v)?v:d;
const keys=l=>l.map(x=>x[0]);
function clean(a){a=a&&typeof a==='object'?a:{};
 return{skin:pick(SKINS,a.skin,DEF.skin),torso:pick(COLORS,a.torso,DEF.torso),legs:pick(COLORS,a.legs,DEF.legs),hatc:pick(COLORS,a.hatc,DEF.hatc),
  hat:pick(keys(HATS),a.hat,DEF.hat),face:pick(keys(FACES),a.face,DEF.face),acc:pick(keys(ACCS),a.acc,DEF.acc),anim:pick(keys(ANIMS),a.anim,DEF.anim)}}
const rnd=l=>l[Math.floor(Math.random()*l.length)];
const random=()=>clean({skin:rnd(SKINS),torso:rnd(COLORS),legs:rnd(COLORS),hatc:rnd(COLORS),hat:rnd(keys(HATS)),face:rnd(keys(FACES)),acc:rnd(keys(ACCS)),anim:rnd(keys(ANIMS))});

/* ---------- modelo: partes de voxels (x direita, y cima, z frente; 1 voxel = 1 unidade) ---------- */
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),dark=(c,k)=>c.map(v=>Math.round(v*k));
const DIRS=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const QUAD=[[[1,0,0],[1,1,0],[1,1,1],[1,0,1]],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],[[0,1,0],[0,1,1],[1,1,1],[1,1,0]],
 [[0,0,0],[1,0,0],[1,0,1],[0,0,1]],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],[[0,0,0],[0,1,0],[1,1,0],[1,0,0]]];
function build(a){
 const parts=[],mk=(name,pv)=>{const p={name,pv,m:new Map(),faces:[]};parts.push(p);return p};
 const col=v=>typeof v==='string'?rgb(v):v;
 const put=(p,x,y,z,c,b)=>p.m.set(x+','+y+','+z,{x,y,z,c:col(c),b:b?col(b):null});
 const box=(p,x0,x1,y0,y1,z0,z1,c)=>{for(let x=x0;x<x1;x++)for(let y=y0;y<y1;y++)for(let z=z0;z<z1;z++)put(p,x,y,z,c)};
 // proporções próprias: cabeça 8×7 (maior que o tronco), tronco 6×5, pernas 4, antena no lugar de pino
 const legL=mk('legL',[-1.5,4,0]),legR=mk('legR',[1.5,4,0]),torso=mk('torso',[0,6.5,0]),armL=mk('armL',[-4,8.5,0]),armR=mk('armR',[4,8.5,0]),head=mk('head',[0,9,0]);
 const DK='#1b2a34',hc=a.hatc;
 box(legL,-3,0,0,4,-2,2,a.legs);box(legR,0,3,0,4,-2,2,a.legs);
 box(torso,-3,3,4,9,-2,2,a.torso);box(torso,-3,3,4,5,-2,2,dark(rgb(a.torso),.68)); // cinto
 box(armL,-5,-3,6,9,-1,1,a.torso);box(armL,-5,-3,4,6,-1,1,a.skin);
 box(armR,3,5,6,9,-1,1,a.torso);box(armR,3,5,4,6,-1,1,a.skin);
 box(head,-4,4,9,16,-2,2,a.skin);
 if(a.hat==='none'){box(head,0,1,16,18,0,1,DK);box(head,-1,2,18,19,-1,2,hc)} // antena
 // rosto na camada da frente (z=1); olhos têm cor alternativa (pele) para piscar
 const EY=[[-2,13],[1,13]];EY.forEach(([x,y])=>put(head,x,y,1,DK,a.skin));
 const MO={smile:[[-2,12],[1,12],[-1,11],[0,11]],grin:[[-2,12],[1,12],[-1,11],[0,11]],surprised:[[-1,11],[0,11],[-1,12],[0,12]],smirk:[[-2,11],[-1,11],[0,11],[1,12]]};
 MO[a.face].forEach(([x,y])=>put(head,x,y,1,DK));
 if(a.face==='grin'){put(head,-1,12,1,'#f2f3f2');put(head,0,12,1,'#f2f3f2')}
 // chapéus
 if(a.hat==='hair'){box(head,-4,4,16,17,-2,2,hc);box(head,-4,4,10,16,-2,-1,hc);box(head,-4,-3,12,16,-2,1,hc);box(head,3,4,12,16,-2,1,hc);box(head,-4,4,15,16,-2,2,hc)}
 if(a.hat==='mohawk'){box(head,-1,1,16,18,-2,2,hc);box(head,-1,1,18,19,-1,1,hc)}
 if(a.hat==='cap'){box(head,-4,4,16,17,-2,2,hc);box(head,-4,4,15,16,-2,-1,hc);box(head,-4,4,15,16,1,2,hc);box(head,-4,-3,15,16,-2,2,hc);box(head,3,4,15,16,-2,2,hc);box(head,-4,4,15,16,2,4,hc)}
 if(a.hat==='crown'){box(head,-4,4,16,17,-2,2,hc);for(const [x,z] of [[-4,-2],[-4,1],[3,-2],[3,1]])box(head,x,x+1,17,19,z,z+1,hc);box(head,-1,1,17,18,-2,-1,hc);box(head,-1,1,17,18,1,2,hc)}
 // acessórios
 if(a.acc==='glasses')for(const [ex,ey] of EY)for(const [dx,dy] of [[-1,0],[1,0],[0,1]])put(head,ex+dx,ey+dy,2,DK);
 if(a.acc==='cape')box(torso,-3,3,2,9,-3,-2,hc);
 if(a.acc==='backpack')box(torso,-2,2,4,8,-4,-2,hc);
 // só as faces expostas de cada parte
 for(const p of parts)for(const v of p.m.values())DIRS.forEach((d,i)=>{if(!p.m.has((v.x+d[0])+','+(v.y+d[1])+','+(v.z+d[2])))p.faces.push({v,n:d,q:QUAD[i].map(o=>[v.x+o[0],v.y+o[1],v.z+o[2]])})});
 return parts}

/* ---------- animações: [rotX, rotY, rotZ, dx, dy, dz] por parte ---------- */
const Z=()=>[0,0,0,0,0,0];
function pose(an,t){const P={legL:Z(),legR:Z(),torso:Z(),armL:Z(),armR:Z(),head:Z()},all=(i,v)=>{for(const k in P)P[k][i]+=v},sn=Math.sin;
 if(an==='walk'){const s=sn(t*6);P.legL[0]=s*.7;P.legR[0]=-s*.7;P.armL[0]=-s*.6;P.armR[0]=s*.6;all(4,Math.abs(Math.cos(t*6))*.35);P.head[1]=sn(t*3)*.1}
 else if(an==='wave'){all(4,sn(t*2)*.18);P.armR[2]=2.6+sn(t*9)*.35;P.armL[0]=sn(t*2)*.06;P.head[2]=-.08;P.head[1]=sn(t*1.2)*.12}
 else if(an==='dance'){const s=sn(t*5);all(4,Math.abs(s)*.9);all(3,sn(t*2.5)*.6);P.armL[2]=-(2.1+s*.5);P.armR[2]=2.1+Math.cos(t*5)*.5;P.legL[0]=s*.35;P.legR[0]=-s*.35;P.head[2]=sn(t*2.5)*.18;P.head[1]=-sn(t*2.5)*.3}
 else{all(4,sn(t*2)*.18);P.armL[0]=sn(t*2)*.06;P.armR[0]=-sn(t*2)*.06;P.head[1]=sn(t*.9)*.15}
 return P}

/* ---------- matemática 3x3 (linha a linha) ---------- */
const rx=a=>{const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,c,-s,0,s,c]},ry=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,0,s,0,1,0,-s,0,c]},rz=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,-s,0,s,c,0,0,0,1]};
const mul=(A,B)=>{const R=[];for(let i=0;i<3;i++)for(let j=0;j<3;j++)R.push(A[i*3]*B[j]+A[i*3+1]*B[3+j]+A[i*3+2]*B[6+j]);return R};
const app=(M,v)=>[M[0]*v[0]+M[1]*v[1]+M[2]*v[2],M[3]*v[0]+M[4]*v[1]+M[5]*v[2],M[6]*v[0]+M[7]*v[1]+M[8]*v[2]];
const LIGHT=(()=>{const l=[-.35,.75,.55],n=Math.hypot(...l);return l.map(v=>v/n)})();
const RM=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- montagem no canvas ----------
   opts: w,h (px CSS) · auto (gira sozinho) · yaw · focus:'full'|'bust' · fps · drag:false desliga o arrastar */
function mount(cv,cfg,o={}){
 const w=o.w||200,h=o.h||220,dpr=Math.min(2,window.devicePixelRatio||1),ctx=cv.getContext('2d');
 cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);cv.style.width=w+'px';cv.style.height=h+'px';
 const H={cfg:clean(cfg),yaw:o.yaw??.5,pitch:.28,auto:!!o.auto&&!RM,anim:null,dirty:true,last:0,prev:0,fps:o.fps||60};
 H.model=build(H.cfg);H.anim=H.cfg.anim;
 const bust=o.focus==='bust',S=bust?h*.9/12:h*.88/20,CY=bust?12.5:9.2;
 function draw(now){
  const t=RM?0:now/1000,dt=Math.min(.1,Math.max(0,t-H.prev));H.prev=t;if(H.auto)H.yaw+=dt*.7;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const G=mul(rx(H.pitch),ry(H.yaw)),pz=pose(H.anim,t),blink=!RM&&(t%4)>3.85,out=[],sx=w/2,sy=h/2,C=[0,CY,0];
  for(const p of H.model){const q=pz[p.name],A=mul(G,mul(rz(q[2]),mul(ry(q[1]),rx(q[0])))),
    T0=app(G,[p.pv[0]+q[3]-C[0],p.pv[1]+q[4]-C[1],p.pv[2]+q[5]-C[2]]),Ap=app(A,p.pv),T=[T0[0]-Ap[0],T0[1]-Ap[1],T0[2]-Ap[2]];
   for(const f of p.faces){const n=app(A,f.n);if(n[2]<=.01)continue;
    const k=.62+.5*Math.max(0,n[0]*LIGHT[0]+n[1]*LIGHT[1]+n[2]*LIGHT[2]),c=(blink&&f.v.b)||f.v.c;let d=0;const pts=[];
    for(const v of f.q){const r=app(A,v);pts.push(sx+(r[0]+T[0])*S,sy-(r[1]+T[1])*S);d+=r[2]+T[2]}
    out.push({d,pts,c:`rgb(${Math.min(255,Math.round(c[0]*k))},${Math.min(255,Math.round(c[1]*k))},${Math.min(255,Math.round(c[2]*k))})`})}}
  if(!bust){const g=app(G,[0,-CY,0]),rxs=4.6*S;ctx.fillStyle='rgba(0,0,0,.22)';ctx.beginPath();ctx.ellipse(sx+g[0]*S,sy-g[1]*S,rxs,rxs*(.15+.5*Math.sin(H.pitch)),0,0,7);ctx.fill()}
  out.sort((a,b)=>a.d-b.d);ctx.lineJoin='round';ctx.lineWidth=Math.max(.5,S*.05);ctx.strokeStyle='rgba(0,0,0,.28)';
  for(const f of out){ctx.fillStyle=f.c;ctx.beginPath();ctx.moveTo(f.pts[0],f.pts[1]);for(let i=2;i<8;i+=2)ctx.lineTo(f.pts[i],f.pts[i+1]);ctx.closePath();ctx.fill();ctx.stroke()}}
 function loop(now){if(!cv.isConnected)return;requestAnimationFrame(loop);
  if(document.hidden||now-H.last<1000/H.fps-2)return;if(RM&&!H.dirty)return;H.last=now;H.dirty=false;draw(now)}
 requestAnimationFrame(loop);
 if(o.drag!==false){let d=null;cv.style.touchAction='none';cv.style.cursor='grab';
  cv.addEventListener('pointerdown',e=>{d={x:e.clientX,y:e.clientY};H.auto=false;cv.setPointerCapture(e.pointerId);cv.style.cursor='grabbing'});
  cv.addEventListener('pointermove',e=>{if(!d)return;H.yaw+=(e.clientX-d.x)*.012;H.pitch=Math.max(-.1,Math.min(.8,H.pitch+(e.clientY-d.y)*.006));d={x:e.clientX,y:e.clientY};H.dirty=true});
  const up=()=>{d=null;cv.style.cursor='grab'};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('dblclick',()=>{if(!RM)H.auto=true})}
 return{set(c){H.cfg=clean(c);H.model=build(H.cfg);H.anim=H.cfg.anim;H.dirty=true},play(an){H.anim=pick(keys(ANIMS),an,'idle');H.dirty=true}}}

return{SKINS,COLORS,NAMES,HATS,FACES,ACCS,ANIMS,DEF,clean,random,mount}})();
