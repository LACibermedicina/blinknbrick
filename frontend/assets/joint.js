'use strict';
/* 🦾 Peças articuladas: segmentos rígidos ligados por articulações de pino de desenho próprio (lingueta entre as duas
   faces de um garfo, ou encaixe lateral), com furo justo de um lado, furo com folga do outro e pino impresso à parte.
   Tudo paramétrico e gerado no navegador; nenhuma malha de peça comercial.
   params: {model:'boneco'|'robo', h, clr, cores…, pose:{junta:graus},
            motions:[{name, target:'all'|[juntas], loop, on, keys:[{t, a:{junta:graus}}]}]}
   - build(p)          malha colorida na pose salva (prévias, Mesa, Planejamento, BrickMaster)
   - rig(p)/posed(R,a) esqueleto + malha colorida numa pose; T.seg = índice do segmento de cada triângulo (editor)
   - parts(p)          peças separadas, com furos, e os pinos: para imprimir e montar
   - plate(p)          as mesmas peças lado a lado numa malha só (um STL)
   - sample/mix        ângulos de uma rotina (ou de várias rotinas vinculadas) no instante t */
const ART=(()=>{
const M=typeof MESH!=='undefined'?MESH:require('./mesh.js'),{CSG}=M;
const HEX=/^#[0-9a-f]{6}$/i,hexOr=(v,d)=>HEX.test(String(v||''))?String(v).toLowerCase():d;
const num=(v,lo,hi,d)=>{v=+v;return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d};
const STYLES=['curto','comprido','coque','cacheado','careca'];
// juntas de cada modelo: [nome, mínimo, máximo] em graus (positivo = para a frente / para cima / abrir)
const JOINTS={
 boneco:{cabeca:['Cabeça',-90,90],bracoE:['Braço esquerdo',-180,180],bracoD:['Braço direito',-180,180],pernaE:['Perna esquerda',-80,80],pernaD:['Perna direita',-80,80]},
 robo:{giro:['Giro da base',-180,180],ombro:['Ombro',-90,90],cotovelo:['Cotovelo',-35,135],pulso:['Pulso',-90,90],garraA:['Garra de cima',-8,45],garraB:['Garra de baixo',-8,45]}};
const MODELS={boneco:{name:'Boneco articulado',h:[60,160,90]},robo:{name:'Braço robótico',h:[60,200,110]}};
const POSE0={boneco:{bracoD:20,bracoE:-10,pernaE:8,pernaD:-8},robo:{ombro:15,cotovelo:25,pulso:-25,garraA:18,garraB:18}};
const COL0={boneco:{skin:'#e0ac8a',hair:'#3b2a1e',top:'#2d7ff9',bottom:'#2c3e50',shoes:'#222222',accent:'#ff8c1a'},
 robo:{top:'#ff8c1a',bottom:'#34495e',accent:'#2c3e50'}};
// rotinas de exemplo
const PRESETS={
 boneco:[{name:'Acenar',target:['bracoD'],loop:false,keys:[[0,{bracoD:0}],[.6,{bracoD:150}],[.9,{bracoD:120}],[1.2,{bracoD:150}],[1.5,{bracoD:120}],[1.8,{bracoD:150}],[2.4,{bracoD:0}]]},
  {name:'Andar',target:['bracoE','bracoD','pernaE','pernaD'],loop:true,keys:[[0,{pernaE:25,pernaD:-25,bracoE:-25,bracoD:25}],[.5,{pernaE:-25,pernaD:25,bracoE:25,bracoD:-25}],[1,{pernaE:25,pernaD:-25,bracoE:-25,bracoD:25}]]},
  {name:'Não com a cabeça',target:['cabeca'],loop:false,keys:[[0,{cabeca:0}],[.3,{cabeca:40}],[.7,{cabeca:-40}],[1.1,{cabeca:40}],[1.5,{cabeca:0}]]}],
 robo:[{name:'Pegar e soltar',target:'all',loop:false,keys:[[0,{giro:0,ombro:0,cotovelo:0,pulso:0,garraA:30,garraB:30}],[1,{ombro:35,cotovelo:-30,pulso:-40}],[1.6,{garraA:2,garraB:2}],
   [2.6,{giro:90,ombro:10,cotovelo:10,pulso:-10}],[3.2,{garraA:30,garraB:30}],[4.2,{giro:0,ombro:0,cotovelo:0,pulso:0}]]},
  {name:'Varredura',target:['giro'],loop:true,keys:[[0,{giro:-90}],[2,{giro:90}],[4,{giro:-90}]]},
  {name:'Abrir e fechar a garra',target:['garraA','garraB'],loop:true,keys:[[0,{garraA:0,garraB:0}],[.5,{garraA:40,garraB:40}],[1,{garraA:0,garraB:0}]]}]};
const presets=model=>(PRESETS[model]||[]).map(m=>({name:m.name,target:m.target==='all'?'all':[...m.target],loop:m.loop,on:true,keys:m.keys.map(([t,a])=>({t,a:{...a}}))}));
const MAXM=12,MAXK=400;

function cleanAngles(model,a){const J=JOINTS[model],o={};if(a&&typeof a==='object')for(const [k,v] of Object.entries(a))if(J[k]){const x=+v;if(Number.isFinite(x))o[k]=Math.round(Math.min(J[k][2],Math.max(J[k][1],x))*10)/10}return o}
function cleanMotion(model,m){if(!m||typeof m!=='object'||!Array.isArray(m.keys))return null;const J=JOINTS[model];
 const keys=m.keys.slice(0,MAXK).map(k=>({t:Math.round(num(k&&k.t,0,120,0)*1000)/1000,a:cleanAngles(model,k&&k.a)})).filter(k=>Object.keys(k.a).length).sort((x,y)=>x.t-y.t);
 if(!keys.length)return null;
 const tg=Array.isArray(m.target)?[...new Set(m.target.filter(x=>J[x]))]:[];
 return{name:String(m.name||'Rotina').replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,40)||'Rotina',target:tg.length?tg:'all',loop:!!m.loop,on:m.on!==false,keys}}
function clean(p){p=p||{};const model=MODELS[p.model]?p.model:'boneco',[h0,h1,hd]=MODELS[model].h,o={model,h:num(p.h,h0,h1,hd),clr:num(p.clr,.15,.6,.35)};
 for(const [k,d] of Object.entries(COL0[model]))o[k]=hexOr(p[k],d);
 if(model==='boneco'){o.skin=M.skinOf(o.skin);o.style=STYLES.includes(p.style)?p.style:'curto';for(const k of ['glasses','beard','cap'])o[k]=!!p[k]}
 o.pose=p.pose&&typeof p.pose==='object'?cleanAngles(model,p.pose):{...POSE0[model]};
 o.motions=(Array.isArray(p.motions)?p.motions:[]).slice(0,MAXM).map(m=>cleanMotion(model,m)).filter(Boolean);
 return o}
// só o que muda a geometria (cores, tamanho, estilo): o esqueleto é refeito quando isto muda
const geoKey=p=>{const q=clean(p);delete q.pose;delete q.motions;return JSON.stringify(q)};

/* ---------- esqueletos ---------- */
function rig(params){const p=clean(params),s=p.h/(p.model==='robo'?100:44),segs=[],holes=[],pins=[];
 const B=(x0,y0,z0,x1,y1,z1)=>CSG.box(x0*s,y0*s,z0*s,x1*s,y1*s,z1*s),
  cZ=(x,y,z0,z1,r,n=24)=>CSG.cylZ(x*s,y*s,z0*s,z1*s,r*s,n),cY=(x,z,y0,y1,r,n=24)=>CSG.cylY(x*s,z*s,y0*s,y1*s,r*s,n),
  cX=(y,z,x0,x1,r,n=24)=>CSG.rotY(CSG.cylZ(-z*s,y*s,x0*s,x1*s,r*s,n),Math.PI/2,0,0),
  oct=(w,d,z0,z1,c)=>(c=Math.min(c,(z1-z0)/2-.05,w/2-.05),CSG.prismXZ([[-w/2+c,z0],[w/2-c,z0],[w/2,z0+c],[w/2,z1-c],[w/2-c,z1],[-w/2+c,z1],[-w/2,z1-c],[-w/2,z0+c]].map(([x,z])=>[x*s,z*s]),-d/2*s,d/2*s));
 const seg=(id,parent,axis,piv,sgn,solids)=>{const J=JOINTS[p.model][id];segs.push({id,name:J?J[0]:id==='tronco'?'Tronco':'Base',parent,axis,piv:piv.map(v=>v*s),sgn,min:J?J[1]:0,max:J?J[2]:0,solids})};
 // pino: eixo, ponto do eixo (unidades), diâmetro, comprimento e trechos furados em cada segmento (t = justo, l = com folga)
 const pin=(axis,c,d,len,hs)=>{pins.push({d:d*s,len:len*s});for(const [sg,a0,a1,fit] of hs)holes.push({seg:sg,axis,c:c.map(v=>v*s),a0:a0*s,a1:a1*s,d:d*s,fit})};
 if(p.model==='boneco'){
  const face=[cY(-3.3,28,-7.1,-6.2,1.25,20),cY(3.3,28,-7.1,-6.2,1.25,20),B(-2.6,-6.9,23.6,2.6,-6.2,24.5)];
  if(p.glasses)face.push(B(-6.4,-7.4,26,-.9,-6.4,26.7),B(-6.4,-7.4,29.4,-.9,-6.4,30.1),B(-6.4,-7.4,26,-5.7,-6.4,30.1),B(-1.6,-7.4,26,-.9,-6.4,30.1),
   B(.9,-7.4,26,6.4,-6.4,26.7),B(.9,-7.4,29.4,6.4,-6.4,30.1),B(.9,-7.4,26,1.6,-6.4,30.1),B(5.7,-7.4,26,6.4,-6.4,30.1),B(-.9,-7.4,28.6,.9,-6.4,29.3));
  const hair=[];
  if(p.style!=='careca'){hair.push(oct(16,14,30.4,34.6,3.2),B(-7.9,.3,24.4,7.9,7.05,32.7));
   // cabelo comprido termina acima do tronco e dos ombros: a cabeça gira sem bater
   if(p.style==='comprido')hair.push(B(-8,1,19.8,8,7.4,26),B(-8.2,-4,21,-7.2,5,32),B(7.2,-4,21,8.2,5,32));
   if(p.style==='coque')hair.push(cY(0,32.6,6.8,10.4,3.2,20));
   if(p.style==='cacheado')for(const [x,y] of [[-5,-3],[0,-4],[5,-3],[-6,2],[0,1],[6,2],[-3,5],[3,5]])hair.push(cZ(x,y,33.6,35.8,2.3,14))}
  if(p.beard)hair.push(B(-6,-7,21.2,6,-5.8,23.4),B(-6.6,-6.6,21.2,-5.4,1,27),B(5.4,-6.6,21.2,6.6,1,27));
  // tronco (raiz): corpo, lingueta do quadril entre as pernas
  seg('tronco',null,null,[0,0,0],1,[[p.top,[CSG.prismXZ([[-5,10],[5,10],[6.2,19],[-6.2,19]].map(([x,z])=>[x*s,z*s]),-3.1*s,3.3*s)]],
   [p.bottom,[B(-1.6,-2.2,7.4,1.6,2.4,10.2),cX(.1,7.4,-1.6,1.6,2.3)]]]);
  const head=[[p.skin,[cZ(0,0,19.3,21,2.3),oct(15,13,20.6,33.4,3)]],[p.accent,[cZ(0,0,33,37,.7,12),cZ(0,0,36.6,39,1.7,16)]],['#1e1e24',face]];
  if(hair.length)head.push([p.hair,hair]);if(p.cap)head.push([p.accent,[oct(16.4,14.4,32.4,36,3.4),B(-6.4,-12.6,32.4,6.4,-6,33.4)]]);
  seg('cabeca','tronco','z',[0,0,0],1,head);
  for(const [id,k] of [['bracoE',-1],['bracoD',1]]){const x0=k>0?6.4:-9.2,x1=k>0?9.2:-6.4;
   seg(id,'tronco','x',[0,.1,17.2],-1,[[p.top,[cX(.1,17.2,x0,x1,1.8),B(x0,-1.7,11.4,x1,1.9,17.2)]],[p.skin,[cZ(k*7.8,.1,9.6,11.6,1.5,20)]]])}
  for(const [id,k] of [['pernaE',-1],['pernaD',1]]){const x0=k>0?2:-5,x1=k>0?5:-2;
   seg(id,'tronco','x',[0,.1,7.4],-1,[[p.bottom,[B(x0,-2.2,2,x1,2.4,7.4),cX(.1,7.4,x0,x1,2.3)]],[p.shoes,[B(k>0?1.8:-5.2,-3.6,0,k>0?5.2:-1.8,3,2.2)]]])}
  pin('x',[0,.1,7.4],1.4,10.4,[['tronco',-1.8,1.8,'t'],['pernaE',-5.3,-1.9,'l'],['pernaD',1.9,5.3,'l']]);
  pin('x',[0,.1,17.2],1.4,5.6,[['tronco',-6.4,-3.6,'t'],['bracoE',-9.4,-6.2,'l']]);
  pin('x',[0,.1,17.2],1.4,5.6,[['tronco',3.6,6.4,'t'],['bracoD',6.2,9.4,'l']]);
  pin('z',[0,0,0],1.4,7.7,[['tronco',15.5,19.2,'t'],['cabeca',19.1,23.5,'l']])}
 else{const fork=(x,z,y0,y1,r)=>[cY(x,z,-y1,-y0,r),cY(x,z,y0,y1,r)];
  seg('base',null,null,[0,0,0],1,[[p.bottom,[cZ(0,0,0,6,14,28)]],[p.accent,[cZ(0,0,6,8,7,20)]]]);
  seg('giro','base','z',[0,0,0],1,[[p.bottom,[cZ(0,0,8.4,12,12,28)]],[p.top,[B(-5,-7,12,5,-4,26),B(-5,4,12,5,7,26),...fork(0,26,4,7,5)]]]);
  seg('ombro','giro','y',[0,0,26],1,[[p.top,[B(-4,-3.7,26,4,3.7,66)]],[p.accent,[cY(0,26,-3.7,3.7,5),cY(0,66,-3.7,3.7,5)]]]);
  seg('cotovelo','ombro','y',[0,0,66],-1,[[p.top,[B(0,-7,61,13,-4,71),B(0,4,61,13,7,71),...fork(0,66,4,7,5),B(7,-7,61,13,7,71),B(13,-3.7,62,40,3.7,70)]],[p.accent,[cY(40,66,-3.7,3.7,4)]]]);
  seg('pulso','cotovelo','y',[40,0,66],-1,[[p.top,[B(40,-6.4,62,48,-4,70),B(40,4,62,48,6.4,70),...fork(40,66,4,6.4,4),B(46,-6.4,60,52,6.4,72)]],
   [p.accent,[B(50,-2,67.5,55.5,2,72.5),cY(55.5,70,-2,2,2.5,20),B(50,-2,59.5,55.5,2,64.5),cY(55.5,62,-2,2,2.5,20)]]]);
  seg('garraA','pulso','y',[55.5,0,70],-1,[[p.accent,[B(55.5,-5,67.5,59,-2.4,72.5),B(55.5,2.4,67.5,59,5,72.5),...fork(55.5,70,2.4,5,2.5),B(59,-5,68.5,69.5,5,71.5),B(67.5,-5,66.4,69.5,5,68.5)]]]);
  seg('garraB','pulso','y',[55.5,0,62],1,[[p.accent,[B(55.5,-5,59.5,59,-2.4,64.5),B(55.5,2.4,59.5,59,5,64.5),...fork(55.5,62,2.4,5,2.5),B(59,-5,60.5,69.5,5,63.5),B(67.5,-5,63.5,69.5,5,65.6)]]]);
  pin('z',[0,0,0],3,9.5,[['base',2.5,8.2,'t'],['giro',8,12.6,'l']]);
  pin('y',[0,0,26],3,14,[['giro',-7.2,7.2,'t'],['ombro',-7.2,7.2,'l']]);
  pin('y',[0,0,66],3,14,[['cotovelo',-7.2,7.2,'t'],['ombro',-7.2,7.2,'l']]);
  pin('y',[40,0,66],2.6,12.8,[['pulso',-6.6,6.6,'t'],['cotovelo',-6.6,6.6,'l']]);
  pin('y',[55.5,0,70],1.8,10,[['garraA',-5.2,5.2,'t'],['pulso',-5.2,5.2,'l']]);
  pin('y',[55.5,0,62],1.8,10,[['garraB',-5.2,5.2,'t'],['pulso',-5.2,5.2,'l']])}
 // malha de repouso de cada segmento (cada sólido triangulado à parte: cascas fechadas que os fatiadores unem)
 for(const g of segs){const T=[],hex=[];for(const [c,ss] of g.solids)for(const ps of ss)for(const t of M.toTris(ps)){T.push(t);hex.push(c)}g.T=T;g.hex=hex}
 const idx=Object.fromEntries(segs.map((g,i)=>[g.id,i])),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
 for(const g of segs){g.pi=g.parent==null?-1:idx[g.parent];for(const t of g.T)for(const v of t)for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],v[a]);hi[a]=Math.max(hi[a],v[a])}}
 return{p,s,segs,holes,pins,idx,joints:segs.filter(g=>g.axis),center:lo.map((l,a)=>(l+hi[a])/2),radius:Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2}}

/* ---------- pose ---------- */
// matriz 3×4 [r00 r01 r02 r10 r11 r12 r20 r21 r22 tx ty tz]
const I=[1,0,0,0,1,0,0,0,1,0,0,0];
function rotAbout(axis,a,c){const C=Math.cos(a),S=Math.sin(a),R=axis==='x'?[1,0,0,0,C,-S,0,S,C]:axis==='y'?[C,0,S,0,1,0,-S,0,C]:[C,-S,0,S,C,0,0,0,1];
 return[...R,c[0]-(R[0]*c[0]+R[1]*c[1]+R[2]*c[2]),c[1]-(R[3]*c[0]+R[4]*c[1]+R[5]*c[2]),c[2]-(R[6]*c[0]+R[7]*c[1]+R[8]*c[2])]}
function mul(A,B){const o=new Array(12);for(let r=0;r<3;r++){for(let c=0;c<3;c++)o[r*3+c]=A[r*3]*B[c]+A[r*3+1]*B[3+c]+A[r*3+2]*B[6+c];o[9+r]=A[r*3]*B[9]+A[r*3+1]*B[10]+A[r*3+2]*B[11]+A[9+r]}return o}
const ap=(m,v)=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2]+m[9],m[3]*v[0]+m[4]*v[1]+m[5]*v[2]+m[10],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]+m[11]];
function clampAng(g,v){return Math.min(g.max,Math.max(g.min,+v||0))}
function matrices(R,ang){const Ms=[];R.segs.forEach((g,i)=>{Ms[i]=g.pi<0?I:mul(Ms[g.pi],rotAbout(g.axis,clampAng(g,ang&&ang[g.id])*g.sgn*Math.PI/180,g.piv))});return Ms}
function posed(R,ang){const Ms=matrices(R,ang),T=[],hex=[],seg=[];
 R.segs.forEach((g,i)=>{const m=Ms[i];for(let k=0;k<g.T.length;k++){const t=g.T[k];T.push([ap(m,t[0]),ap(m,t[1]),ap(m,t[2])]);hex.push(g.hex[k]);seg.push(i)}});
 T.hex=hex;T.seg=seg;return T}
let cache={k:'',R:null};
function rigCached(p){const k=geoKey(p);if(cache.k!==k)cache={k,R:rig(p)};return cache.R}
function build(p){const q=clean(p);return posed(rigCached(q),q.pose)}

/* ---------- impressão: peças com furos + pinos ---------- */
function bboxP(ps){const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const q of ps)for(const v of q.v)for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],v[a]);hi[a]=Math.max(hi[a],v[a])}return{lo,hi}}
function holeSolid(h,clr){const r=(h.d+(h.fit==='t'?.1:clr))/2,[x,y,z]=h.c;
 if(h.axis==='z')return CSG.cylZ(x,y,h.a0,h.a1,r,24);if(h.axis==='y')return CSG.cylY(x,z,h.a0,h.a1,r,24);
 return CSG.rotY(CSG.cylZ(-z,y,h.a0,h.a1,r,24),Math.PI/2,0,0)}
function parts(params){const R=rig(params),out=[];
 for(const g of R.segs){const hs=R.holes.filter(h=>h.seg===g.id).map(h=>holeSolid(h,R.p.clr)),T=[];
  for(const [,ss] of g.solids)for(let ps of ss){const b=bboxP(ps);
   for(const H of hs){const c=bboxP(H);if([0,1,2].every(a=>c.lo[a]<b.hi[a]&&c.hi[a]>b.lo[a]))ps=CSG.sub(ps,H)}
   if(ps.length)T.push(...M.toTris(ps))}
  out.push({name:g.id,label:g.name,tris:T})}
 R.pins.forEach((q,i)=>out.push({name:'pino-'+(i+1),label:`Pino ${i+1} (Ø ${q.d.toFixed(1).replace('.',',')} × ${(q.len-.3).toFixed(1).replace('.',',')} mm)`,tris:M.cylinder(q.d,q.len-.3,32)}));
 return out}
// todas as peças lado a lado na mesa de impressão (fileiras de até 160 mm)
function plate(params){const P=parts(params),T=[];let x=0,y=0,row=0;
 for(const q of P){const b=M.bounds(q.tris),w=b.size[0],d=b.size[1];if(x>0&&x+w>160){x=0;y+=row+4;row=0}
  const dx=x-b.lo[0],dy=y-b.lo[1],dz=-b.lo[2];for(const t of q.tris)T.push(t.map(v=>[v[0]+dx,v[1]+dy,v[2]+dz]));x+=w+4;row=Math.max(row,d)}
 return T}

/* ---------- rotinas ---------- */
const dur=m=>m&&m.keys.length?m.keys[m.keys.length-1].t:0;
const smooth=u=>u*u*(3-2*u);
// ângulos de uma rotina no instante t (cada junta é interpolada entre os quadros em que aparece)
function sample(m,t){const o={},by={};for(const k of m.keys)for(const [j,v] of Object.entries(k.a))(by[j]||(by[j]=[])).push([k.t,v]);
 for(const [j,L] of Object.entries(by)){if(t<=L[0][0]){o[j]=L[0][1];continue}if(t>=L[L.length-1][0]){o[j]=L[L.length-1][1];continue}
  let i=0;while(L[i+1][0]<t)i++;const [t0,a]=L[i],[t1,b]=L[i+1],u=t1>t0?smooth((t-t0)/(t1-t0)):1;o[j]=a+(b-a)*u}
 return o}
// várias rotinas vinculadas ao mesmo tempo: cada uma só move as juntas do seu alvo (grupo inteiro ou peças escolhidas)
function mix(ms,t,base){const o={...(base||{})};for(const m of ms){const d=dur(m),tt=m.loop&&d>0?t%d:Math.min(t,d),v=sample(m,tt);
 for(const [j,a] of Object.entries(v))if(m.target==='all'||m.target.includes(j))o[j]=a}return o}
const done=(ms,t)=>ms.every(m=>!m.loop&&t>=dur(m));

return{JOINTS,MODELS,STYLES,COL0,POSE0,clean,cleanMotion,geoKey,rig,rigCached,posed,matrices,build,parts,plate,presets,sample,mix,dur,done,MAXM,MAXK}})();
if(typeof module!=='undefined')module.exports=ART;else window.ART=ART;
