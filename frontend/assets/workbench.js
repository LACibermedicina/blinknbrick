'use strict';
/* 🧰 Mesa de Montagem: gadget 3D no fundo do desktop principal.
   Uma mesa de madeira com a placa-base e caixas cheias de Blocos Paramétricos Customizados (Sistema de Encaixe Padrão 8mm)
   em cores e tamanhos aleatórios. Clique numa peça da caixa (ou numa caixa, para ver o conteúdo) e depois na placa para montar;
   ou busque a peça pelo nome/medida, ou descreva o que quer montar para o Brick sugerir um kit (caixa ✨).
   Geometria leve e própria (caixa + pinos octogonais, rampa 45°), só a partir do modelo neutro {gridX, gridY, heightUnits,
   interfaceType}: nenhuma malha de peça comercial. O formato salvo é o mesmo do 🗺️ Planejamento Virtual (/api/builds).
   Abrir qualquer janela oculta a mesa; quando as janelas fecham ela volta exatamente como estava.
   Depende de app.js (api, LS, esc, $, $$, toast, applyLang, openWin), catalog.js (CAT) e errors.js (ERR). */
const MESA=(()=>{
const P=8,U=3.2,G=32,PX0=-G*P/2,PY0=-150,TB={x0:-390,x1:390,y0:-250,y1:285},WALL=42;
const COLORS=[4,1,14,2,15,0,71,72,25,19,70,27,73,288,320,47];
const desk=$('#desk');if(!desk)return{};
let root,cv,g,on=false,auto=false,built=false,raf=0;
const S={items:[],sel:null,ghost:null,armed:null,cam:{yaw:0,pitch:.82,dist:720,tx:0,ty:-5},color:4,hist:[],bid:null,local:null,name:'Minha montagem',seq:1,
 space:false,drag:null,last:null,hover:null,dirty:false};
let bins=[],sceneT=null;

/* ---------- peças: nome, código neutro e malha leve ---------- */
const nm=m=>{const s=`${m.gridX}×${m.gridY}`;if(m.interfaceType==='slope45')return'Rampa 45° '+s;if(m.heightUnits===1)return(m.interfaceType==='smooth'?'Placa lisa ':'Placa ')+s;
 return(m.heightUnits>3?'Bloco alto ':'Tijolo ')+s+(m.heightUnits>3?` (${m.heightUnits}u)`:'')};
const gen=(gx,gy,hu,iface)=>{const m={gridX:gx,gridY:gy,heightUnits:hu,interfaceType:iface,export3d:true};return{p:`gen-${gx}x${gy}x${hu}-${iface}`,n:nm(m),m}};
const BINS=[
 ['🧱','Tijolos',['1x1','1x2','1x3','1x4','1x6','2x2','2x3','2x4','2x6'].map(s=>gen(...s.split('x').map(Number),3,'studs'))],
 ['🟫','Placas',['1x1','1x2','1x4','1x6','2x2','2x4','2x6','4x4','2x8'].map(s=>gen(...s.split('x').map(Number),1,'studs'))],
 ['⬜','Lisos',['1x1','1x2','1x4','2x2','2x4'].map(s=>gen(...s.split('x').map(Number),1,'smooth'))],
 ['📐','Rampas',['1x2','2x2','1x3','2x3','2x4'].map(s=>gen(...s.split('x').map(Number),3,'slope45'))],
 ['🏛️','Altos e longos',[gen(1,1,9,'studs'),gen(1,2,6,'studs'),gen(2,2,6,'studs'),gen(1,8,3,'studs'),gen(2,10,3,'studs'),gen(4,6,1,'studs'),gen(1,10,1,'studs')]]];

const meshes=new Map();
async function cpMesh(p){const id=CAT.cpId(p);if(!id)return null;const k='cp'+id;if(meshes.has(k))return meshes.get(k);const c=await CAT.custom(id);let out=c;
 if(c.tris.length>900){const w=c.w*P-.2,l=c.l*P-.2,b=lpBox(w,l,c.h);out={...c,tris:b,col:null,simple:true}}meshes.set(k,out);return out}
function lpBox(w,l,h){const x0=-w/2,y0=-l/2,v=(i,j,k)=>[i?x0+w:x0,j?y0+l:y0,k?h:0],q=(a,b,c,d)=>[[a,b,c],[a,c,d]];
 return[...q(v(0,0,0),v(0,1,0),v(1,1,0),v(1,0,0)),...q(v(0,0,1),v(1,0,1),v(1,1,1),v(0,1,1)),...q(v(0,0,0),v(1,0,0),v(1,0,1),v(0,0,1)),...q(v(0,1,0),v(0,1,1),v(1,1,1),v(1,1,0)),...q(v(0,0,0),v(0,0,1),v(0,1,1),v(0,1,0)),...q(v(1,0,0),v(1,1,0),v(1,1,1),v(1,0,1))]}
function lp(m){const gx=m.gridX|0||1,gy=m.gridY|0||1,hu=m.heightUnits|0||3,iface=m.interfaceType==='slope45'&&gy>=2?'slope45':m.interfaceType==='smooth'?'smooth':m.interfaceType==='reference'?'ref':'studs',
  k=[gx,gy,hu,iface].join('|');if(meshes.has(k))return meshes.get(k);
 const w=gx*P-.2,l=gy*P-.2,h=hu*U,x0=-w/2,y0=-l/2,T=[];
 // orienta cada triângulo para fora do primitivo convexo (centro c)
 const add=(tris,c)=>{for(const t of tris){const [a,b,d]=t,n=cr(sub(b,a),sub(d,a)),m3=[(a[0]+b[0]+d[0])/3-c[0],(a[1]+b[1]+d[1])/3-c[1],(a[2]+b[2]+d[2])/3-c[2]];T.push(dot(n,m3)<0?[a,d,b]:t)}};
 const quad=(a,b,c,d)=>[[a,b,c],[a,c,d]];
 const box=(ax,ay,az,bx,by,bz)=>{const v=(i,j,k)=>[i?bx:ax,j?by:ay,k?bz:az];
  add([...quad(v(0,0,0),v(1,0,0),v(1,1,0),v(0,1,0)),...quad(v(0,0,1),v(1,0,1),v(1,1,1),v(0,1,1)),...quad(v(0,0,0),v(1,0,0),v(1,0,1),v(0,0,1)),
   ...quad(v(0,1,0),v(1,1,0),v(1,1,1),v(0,1,1)),...quad(v(0,0,0),v(0,1,0),v(0,1,1),v(0,0,1)),...quad(v(1,0,0),v(1,1,0),v(1,1,1),v(1,0,1))],[(ax+bx)/2,(ay+by)/2,(az+bz)/2])};
 const stud=(cx,cy,z)=>{const r=2.4,hh=1.7,N=8,ring=[];for(let i=0;i<N;i++){const a=(i+.5)/N*Math.PI*2;ring.push([cx+r*Math.cos(a),cy+r*Math.sin(a)])}
  const tr=[];for(let i=0;i<N;i++){const [ax,ay]=ring[i],[bx,by]=ring[(i+1)%N];tr.push(...quad([ax,ay,z],[bx,by,z],[bx,by,z+hh],[ax,ay,z+hh]));if(i>0&&i<N-1)tr.push([[ring[0][0],ring[0][1],z+hh],[ax,ay,z+hh],[bx,by,z+hh]])}
  add(tr,[cx,cy,z+hh/2])};
 if(iface==='slope45'){const yb=(gy-1)*P,zl=Math.max(U/2,h-yb),pr=[[y0,0],[y0+l,0],[y0+l,h],[y0+yb,h],[y0,zl]],tr=[];
  for(let i=0;i<pr.length;i++){const [ay,az]=pr[i],[by,bz]=pr[(i+1)%pr.length];tr.push(...quad([x0,ay,az],[x0+w,ay,az],[x0+w,by,bz],[x0,by,bz]))}
  for(let i=1;i<pr.length-1;i++)for(const x of[x0,x0+w])tr.push([[x,...pr[0]],[x,...pr[i]],[x,...pr[i+1]]]);
  add(tr,[0,y0+l*.6,h*.45]);for(let i=0;i<gx;i++)stud(x0+.1+(i+.5)*P,y0+.1+(gy-.5)*P,h)}
 else{box(x0,y0,0,x0+w,y0+l,h);if(iface==='studs')for(let i=0;i<gx;i++)for(let j=0;j<gy;j++)stud(x0+.1+(i+.5)*P,y0+.1+(j+.5)*P,h)}
 const out={tris:T,w:gx,l:gy,h,ref:iface==='ref'};meshes.set(k,out);return out}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],cr=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
 nrm=a=>{const l=Math.hypot(...a)||1;return[a[0]/l,a[1]/l,a[2]/l]};

// malha no mundo: centro (cx,cy), base z, rotação em quartos de volta
function place(mesh,cx,cy,z,r){const n=mesh.tris.length,V=new Float32Array(n*9),N=new Float32Array(n*3),[ca,sa]=[[1,0],[0,1],[-1,0],[0,-1]][r&3];
 for(let i=0;i<n;i++){const t=mesh.tris[i];for(let k=0;k<3;k++){const [x,y,zz]=t[k];V[i*9+k*3]=cx+ca*x-sa*y;V[i*9+k*3+1]=cy+sa*x+ca*y;V[i*9+k*3+2]=z+zz}
  const o=i*9,nn=nrm(cr([V[o+3]-V[o],V[o+4]-V[o+1],V[o+5]-V[o+2]],[V[o+6]-V[o],V[o+7]-V[o+1],V[o+8]-V[o+2]]));N[i*3]=nn[0];N[i*3+1]=nn[1];N[i*3+2]=nn[2]}
 return{V,N}}

/* ---------- peças na placa (mesmo formato do Planejamento Virtual) ---------- */
const foot=(m,r)=>r%2?[m.l,m.w]:[m.w,m.l];
function bake(it){const m=it._m||(it._m=lp(it.m)),[fw,fl]=foot(m,it.r),o=place(m,PX0+(it.x+fw/2)*P,PY0+(it.y+fl/2)*P,it.z,it.r);it._v=o.V;it._n=o.N;return it}
const overlap=(a,fa,b,fb)=>a.x<b.x+fb[0]&&b.x<a.x+fa[0]&&a.y<b.y+fb[1]&&b.y<a.y+fa[1];
function topAt(x,y,f,skip,among=S.items){let z=0;for(const it of among){if(it===skip||it===S.ghost||!it._m)continue;if(overlap({x,y},f,it,foot(it._m,it.r)))z=Math.max(z,it.z+it._m.h)}return z}
function placeAt(o,sx,sy){const f=foot(o._m,o.r);let z=0,c=null;
 for(let k=0;k<3;k++){const w=unproj(sx,sy,z+o._m.h/2);if(!w)break;const cx=(w[0]-PX0)/P-f[0]/2,cy=(w[1]-PY0)/P-f[1]/2;
  if(cx<-3||cy<-3||cx>G-f[0]+3||cy>G-f[1]+3){o.hidden=true;return o} // fora da placa: some (para poder clicar nas caixas)
  c=[Math.max(0,Math.min(G-f[0],Math.round(cx))),Math.max(0,Math.min(G-f[1],Math.round(cy)))];const nz=topAt(c[0],c[1],f,o.moving);if(Math.abs(nz-z)<.01)break;z=nz}
 if(!c){o.hidden=true;return o}o.hidden=false;o.x=c[0];o.y=c[1];o.z=topAt(o.x,o.y,f,o.moving);return bake(o)}

/* ---------- caixas com peças aleatórias ---------- */
const rnd=(a,b)=>a+Math.random()*(b-a),pickr=a=>a[Math.floor(Math.random()*a.length)];
function fillBin(b,list,n,colorOf){b.parts=list;b.heap=[];const ix0=b.x0+5,iy0=b.y0+5,ix1=b.x1-5,iy1=b.y1-5;
 for(let t=0;t<n*3&&b.heap.length<n;t++){const it=typeof list[0].qty==='number'?pickW(list):pickr(list),m=lp(it.m),r=Math.random()*4|0,fw=(r%2?m.l:m.w)*P,fl=(r%2?m.w:m.l)*P;
  if(fw>ix1-ix0||fl>iy1-iy0)continue;const cx=rnd(ix0+fw/2,ix1-fw/2),cy=rnd(iy0+fl/2,iy1-fl/2);
  let z=0;for(const h of b.heap)if(Math.abs(h.cx-cx)<(fw+h.fw)/2&&Math.abs(h.cy-cy)<(fl+h.fl)/2)z=Math.max(z,h.z+h.m.h);if(z+m.h>WALL*1.25)continue;
  const o=place(m,cx,cy,z,r);b.heap.push({part:it,c:colorOf?colorOf(it):pickr(COLORS),cx,cy,z,fw,fl,m,_v:o.V,_n:o.N,bin:b})}
 sceneT=null}
const pickW=list=>{let s=list.reduce((a,x)=>a+x.qty,0)*Math.random();for(const x of list)if((s-=x.qty)<=0)return x;return list[list.length-1]};
function makeBins(){const wdt=136,gap=14,tot=BINS.length*wdt+(BINS.length-1)*gap;bins=BINS.map(([icon,name,list],i)=>{const x0=-tot/2+i*(wdt+gap);
  const b={icon,name,x0,x1:x0+wdt,y0:152,y1:248,col:['#2d7ff9','#e74c3c','#f1c40f','#27ae60','#8e44ad'][i%5]};fillBin(b,list,15);return b});
 bins.push({icon:'✨',name:'Sugestões',sug:true,x0:200,x1:330,y0:-120,y1:-10,col:'#ff8c1a',parts:[],heap:[]});
 bins.push({icon:'🧩',name:'Peças custom',com:true,x0:-330,x1:-200,y0:-120,y1:-10,col:'#16a085',parts:[],heap:[]});fillCommunity()}
// peças customizadas compartilhadas pelos usuários (e as suas): uma amostra na caixa 🧩
async function fillCommunity(){const b=bins.find(x=>x.com);if(!b||!LS.get('token'))return;
 try{const rows=(await CAT.customList('',0)).slice(0,24),parts=[];
  for(const r of rows){try{const m=await cpMesh('cp:'+r.id);if(m.w*P<=b.x1-b.x0-10&&m.l*P<=b.y1-b.y0-10)parts.push({p:'cp:'+r.id,n:'🧩 '+r.name,m:null,_cm:m})}catch{}if(parts.length>=10)break}
  if(!parts.length)return;b.parts=parts;b.heap=[];const ix0=b.x0+5,iy0=b.y0+5,ix1=b.x1-5,iy1=b.y1-5;
  for(let t=0;t<40&&b.heap.length<12;t++){const it=pickr(parts),m=it._cm,r=Math.random()*4|0,fw=(r%2?m.l:m.w)*P,fl=(r%2?m.w:m.l)*P;if(fw>ix1-ix0||fl>iy1-iy0)continue;
   const cx=rnd(ix0+fw/2,ix1-fw/2),cy=rnd(iy0+fl/2,iy1-fl/2);let z=0;for(const h of b.heap)if(Math.abs(h.cx-cx)<(fw+h.fw)/2&&Math.abs(h.cy-cy)<(fl+h.fl)/2)z=Math.max(z,h.z+h.m.h);if(z+m.h>WALL*1.4)continue;
   const o=place(m,cx,cy,z,r);b.heap.push({part:it,c:pickr(COLORS),cx,cy,z,fw,fl,m,_v:o.V,_n:o.N,bin:b})}req()}catch{}}
// paredes da caixa em pedaços menores (a ordem de pintura erra menos com as peças de dentro)
function binTris(b){const out=[],z1=WALL,sx=4,sz=2,seg=(a,c,n)=>Array.from({length:n+1},(_,i)=>a+(c-a)*i/n);
 const wall=(xa,ya,xb,yb)=>{const xs=seg(xa,xb,sx),ys=seg(ya,yb,sx),zs=seg(0,z1,sz);for(let i=0;i<sx;i++)for(let k=0;k<sz;k++){
  const a=[xs[i],ys[i],zs[k]],c=[xs[i+1],ys[i+1],zs[k]],d=[xs[i+1],ys[i+1],zs[k+1]],e=[xs[i],ys[i],zs[k+1]],o=wo(xa,ya,xb,yb);out.push({t:[a,c,d],o},{t:[a,d,e],o})}};
 // normal para fora da caixa e ponto da parede (para saber se a parede fica na frente ou atrás do conteúdo)
 const wo=(xa,ya,xb,yb)=>{const mx=(xa+xb)/2,my=(ya+yb)/2,cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2;return[Math.sign(mx-cx)*(xa===xb),Math.sign(my-cy)*(ya===yb),mx,my]};
 wall(b.x0,b.y0,b.x1,b.y0);wall(b.x1,b.y0,b.x1,b.y1);wall(b.x1,b.y1,b.x0,b.y1);wall(b.x0,b.y1,b.x0,b.y0);
 const fx=seg(b.x0,b.x1,3),fy=seg(b.y0,b.y1,3);for(let i=0;i<3;i++)for(let j=0;j<3;j++)out.push({t:[[fx[i],fy[j],.5],[fx[i+1],fy[j],.5],[fx[i+1],fy[j+1],.5]],o:null},{t:[[fx[i],fy[j],.5],[fx[i+1],fy[j+1],.5],[fx[i],fy[j+1],.5]],o:null});
 return out}

/* ---------- câmera em perspectiva ---------- */
let CB=null;const F=()=>cv.height*1.15;
function basis(){const {yaw,pitch,dist,tx,ty}=S.cam,e=[tx+dist*Math.cos(pitch)*Math.sin(yaw),ty-dist*Math.cos(pitch)*Math.cos(yaw),dist*Math.sin(pitch)],
 f=nrm(sub([tx,ty,0],e)),r=nrm(cr(f,[0,0,1])),u=cr(r,f);CB={e,f,r,u,F:F(),W:cv.width/2,H:cv.height*.54}}
function proj(x,y,z){const {e,f,r,u,F,W,H}=CB,v=[x-e[0],y-e[1],z-e[2]],Z=dot(v,f);return[W+F*dot(v,r)/Z,H-F*dot(v,u)/Z,Z]}
function unproj(sx,sy,h){if(!CB)basis();const {e,f,r,u,F,W,H}=CB,a=(sx-W)/F,b=(H-sy)/F,d=[f[0]+a*r[0]+b*u[0],f[1]+a*r[1]+b*u[1],f[2]+a*r[2]+b*u[2]];
 if(Math.abs(d[2])<1e-6)return null;const t=(h-e[2])/d[2];return t>0?[e[0]+t*d[0],e[1]+t*d[1]]:null}
const dpr=()=>Math.min(2,window.devicePixelRatio||1),evp=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*dpr(),(e.clientY-r.top)*dpr()]};

/* ---------- desenho ---------- */
const cache=new Map();
function shade(hex,k,a){const key=hex+(k*24|0)+a;let s=cache.get(key);if(!s){const n=parseInt(hex.slice(1),16),f=x=>Math.round(Math.min(255,x*(.42+.62*k)));
 s=`rgba(${f(n>>16&255)},${f(n>>8&255)},${f(n&255)},${a})`;if(cache.size>5000)cache.clear();cache.set(key,s)}return s}
const mix=(a,b,t)=>{const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16),f=s=>Math.round((x>>s&255)*(1-t)+(y>>s&255)*t);return'#'+((f(16)<<16)|(f(8)<<8)|f(0)).toString(16).padStart(6,'0')};
const req=()=>{if(on&&!raf)raf=requestAnimationFrame(draw)};
const hovBin=()=>S.hover?(S.hover.heap?S.hover:S.hover.bin||null):null;
let picks=null;
const NEAR=6;
function cam3(x,y,z){const {e,f,r,u}=CB,v=[x-e[0],y-e[1],z-e[2]];return[dot(v,r),dot(v,u),dot(v,f)]}
// polígono do mundo → tela, recortado no plano próximo (sem inverter o que fica atrás da câmera)
function projPoly(P3){const c=P3.map(p=>cam3(...p)),out=[];for(let i=0;i<c.length;i++){const a=c[i],b=c[(i+1)%c.length],ia=a[2]>=NEAR,ib=b[2]>=NEAR;
  if(ia)out.push(a);if(ia!==ib){const t=(NEAR-a[2])/(b[2]-a[2]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),NEAR])}}
 return out.map(([x,y,z])=>[CB.W+CB.F*x/z,CB.H-CB.F*y/z])}
function poly(pts,fill,stroke){if(pts.length<3)return;g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.stroke()}}
function draw(){raf=0;if(!on)return;const w=Math.max(50,root.clientWidth),h=Math.max(50,root.clientHeight),d=dpr();
 if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}basis();
 const bg=g.createLinearGradient(0,0,0,cv.height);bg.addColorStop(0,'#3b2a20');bg.addColorStop(.5,'#5a4030');bg.addColorStop(1,'#2a1d15');g.fillStyle=bg;g.fillRect(0,0,cv.width,cv.height);
 // mesa de madeira (tampo, veios e borda da frente)
 const c=projPoly([[TB.x0,TB.y0,0],[TB.x1,TB.y0,0],[TB.x1,TB.y1,0],[TB.x0,TB.y1,0]]),ys=c.map(p=>p[1]);
 const wd=g.createLinearGradient(0,Math.min(...ys,0),0,Math.max(...ys,1));wd.addColorStop(0,'#a8743f');wd.addColorStop(1,'#d39a5c');poly(c,wd);
 g.lineWidth=1*d;for(let y=TB.y0+18;y<TB.y1;y+=26){const a=proj(TB.x0,y,0),b=proj(TB.x1,y+((y*7)%11-5),0);if(a[2]<NEAR||b[2]<NEAR)continue;g.strokeStyle='rgba(90,50,20,.16)';g.beginPath();g.moveTo(a[0],a[1]);g.quadraticCurveTo((a[0]+b[0])/2,(a[1]+b[1])/2+((y*13)%9-4)*d,b[0],b[1]);g.stroke()}
 poly(projPoly([[TB.x0,TB.y0,0],[TB.x1,TB.y0,0],[TB.x1,TB.y0,-26],[TB.x0,TB.y0,-26]]),'#7a5230');
 // placa-base com a grade de pinos
 const pc=projPoly([[0,0],[G,0],[G,G],[0,G]].map(([i,j])=>[PX0+i*P,PY0+j*P,.2]));poly(projPoly([[PX0-3,PY0-3,.1],[PX0+G*P+3,PY0-3,.1],[PX0+G*P+3,PY0+G*P+3,.1],[PX0-3,PY0+G*P+3,.1]]),'rgba(0,0,0,.25)');
 poly(pc,'#2f9e55');g.fillStyle='#46b86b';
 for(let i=0;i<G;i++)for(let j=0;j<G;j++){const p=proj(PX0+(i+.5)*P,PY0+(j+.5)*P,.2);if(p[2]<NEAR)continue;const r=CB.F*2.4/p[2];g.beginPath();g.ellipse(p[0],p[1]-r*.25,r,r*.62,0,0,Math.PI*2);g.fill()}
 // triângulos: caixas, conteúdo, peças montadas e fantasma (pintor, de trás para frente)
 if(!sceneT){sceneT=[];for(const b of bins){for(const {t,o} of binTris(b))sceneT.push({t,o,b})}}
 const list=[];for(const b of bins)for(const hp of b.heap)list.push(hp);for(const it of S.items)if(!it.moving&&it._v)list.push(it);
 if(S.ghost&&S.ghost._v&&!S.ghost.hidden)list.push(S.ghost);
 let n=sceneT.length;for(const o of list)n+=o._v.length/9;
 const SX=new Float32Array(n*6),D=new Float32Array(n),K=new Float32Array(n),src=new Array(n),col=new Array(n),idx=[];let k=0;const L=nrm([-.35,-.55,.9]),e=CB.e;
 for(const {t,o,b} of sceneT){let z=0,bad=false;for(let j=0;j<3;j++){const p=proj(...t[j]);if(p[2]<NEAR)bad=true;SX[k*6+j*2]=p[0];SX[k*6+j*2+1]=p[1];z+=p[2]}if(bad)continue;
  const nn=nrm(cr(sub(t[1],t[0]),sub(t[2],t[0])));
  // fundo e paredes de trás antes do conteúdo; paredes da frente depois (o pintor não mistura as duas)
  D[k]=!o?z+3*300:(o[0]*(e[0]-o[2])+o[1]*(e[1]-o[3])>0?z-3*90:z+3*90);K[k]=Math.abs(dot(nn,L));src[k]=b;col[k]=!o?mix(b.col,'#000000',.35):(hovBin()===b?mix(b.col,'#ffffff',.25):b.col);idx.push(k);k++}
 for(const o of list){const V=o._v,N=o._n,m=V.length/9,nc=o._m&&o._m.noCull,tc=o._m&&o._m.col&&typeof o._m.col[0]==='string'?o._m.col:null,hex0=CAT.rgb(o.c),sel=o===S.sel,gh=o===S.ghost,hov=S.hover===o;
  const hex=gh&&o.bad?'#e74c3c':sel?mix(hex0,'#3b82f6',.45):hov?mix(hex0,'#ffffff',.3):hex0;
  for(let i=0;i<m;i++){const cx=(V[i*9]+V[i*9+3]+V[i*9+6])/3-e[0],cy=(V[i*9+1]+V[i*9+4]+V[i*9+7])/3-e[1],cz=(V[i*9+2]+V[i*9+5]+V[i*9+8])/3-e[2];
   if(!nc&&N[i*3]*cx+N[i*3+1]*cy+N[i*3+2]*cz>0)continue; // face de trás
   let z=0,bad=false;for(let j=0;j<3;j++){const p=proj(V[i*9+j*3],V[i*9+j*3+1],V[i*9+j*3+2]);if(p[2]<NEAR)bad=true;SX[k*6+j*2]=p[0];SX[k*6+j*2+1]=p[1];z+=p[2]}if(bad)continue;
   col[k]=tc?(gh&&o.bad?'#e74c3c':sel?mix(tc[i],'#3b82f6',.45):hov?mix(tc[i],'#ffffff',.3):tc[i]):hex;D[k]=z;K[k]=nc?Math.abs(N[i*3]*L[0]+N[i*3+1]*L[1]+N[i*3+2]*L[2]):Math.max(0,N[i*3]*L[0]+N[i*3+1]*L[1]+N[i*3+2]*L[2]);src[k]=o;idx.push(k);k++}}
 idx.sort((a,b)=>D[b]-D[a]);picks={SX,idx,src};g.lineWidth=.6*d;
 for(const t of idx){const o=src[t],gh=o===S.ghost,a=gh?.55:(o.c!=null&&CAT.isTrans(o.c))?.6:1;
  g.fillStyle=shade(col[t],K[t],a);g.strokeStyle=a<1?'transparent':g.fillStyle;g.beginPath();g.moveTo(SX[t*6],SX[t*6+1]);g.lineTo(SX[t*6+2],SX[t*6+3]);g.lineTo(SX[t*6+4],SX[t*6+5]);g.closePath();g.fill();if(a===1)g.stroke()}
 // etiquetas das caixas
 g.textAlign='center';g.textBaseline='middle';for(const b of bins){const p=proj((b.x0+b.x1)/2,b.y0,WALL+2);if(p[2]<NEAR)continue;const s=Math.max(10,Math.min(15,CB.F*6/p[2]/d)),hb=hovBin()===b;g.font=`700 ${Math.round(s*d)}px system-ui,sans-serif`;
  const txt=`${b.icon} ${b.sug&&b.title?b.title:b.name}${b.sug&&!b.heap.length?' (vazia)':''}`,tw=g.measureText(txt).width+12*d;
  g.fillStyle=hb?'rgba(255,255,255,.95)':'rgba(20,20,30,.72)';g.beginPath();g.roundRect?g.roundRect(p[0]-tw/2,p[1]-11*d,tw,22*d,8*d):g.rect(p[0]-tw/2,p[1]-11*d,tw,22*d);g.fill();
  g.fillStyle=hb?'#111':'#fff';g.fillText(txt,p[0],p[1]);
  // ➕ na caixa de peças custom: desenhar uma peça nova
  if(b.com){const r=14*d,ax=p[0]+tw/2+r+6*d,ay=p[1],ho=S.addHover;b._add=[ax,ay,r+3*d];g.beginPath();g.arc(ax,ay,r,0,7);g.fillStyle=ho?'#e67300':'#ff8c1a';g.fill();
   g.lineWidth=2*d;g.strokeStyle='#fff';g.stroke();g.fillStyle='#fff';g.font=`800 ${Math.round(20*d)}px system-ui,sans-serif`;g.fillText('+',ax,ay+1.5*d)}}
 stat();clearTimeout(S.st);S.st=setTimeout(saveDraft,700)}

function pick(px,py){if(!picks)return null;const {SX,idx,src}=picks;let hit=null;
 for(const t of idx){const o=src[t];if(o===S.ghost)continue;const ax=SX[t*6],ay=SX[t*6+1],bx=SX[t*6+2],by=SX[t*6+3],cx=SX[t*6+4],cy=SX[t*6+5];
  const d1=(px-bx)*(ay-by)-(ax-bx)*(py-by),d2=(px-cx)*(by-cy)-(bx-cx)*(py-cy),d3=(px-ax)*(cy-ay)-(cx-ax)*(py-ay);
  if(!((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0)))hit=o}return hit} // o último que contém o ponto é o da frente
// o que está sob o ponteiro: peça montada, peça de uma caixa ou a própria caixa
const kindOf=h=>!h?null:h.part?'heap':h.heap?'bin':'item';

/* ---------- edição ---------- */
const snap=()=>S.items.map(({p,n,c,x,y,z,r,m})=>({p,n,c,x,y,z,r,m}));
const push=()=>{S.hist.push(JSON.stringify(snap()));if(S.hist.length>60)S.hist.shift();S.dirty=true};
function load(items){const ok=(items||[]).slice(0,3000).filter(d=>d&&(d.m||CAT.cpId(d.p)));S.items=ok.filter(d=>d.m).map(d=>bake({...d,id:S.seq++}));S.sel=null;req();
 // peças customizadas chegam depois (a malha vem do Estúdio Paramétrico)
 for(const d of ok.filter(d=>!d.m))cpMesh(d.p).then(m=>{S.items.push(bake({...d,id:S.seq++,_m:m}));restack();req()}).catch(()=>{})}
function add(o){push();const it=bake({p:o.p,n:o.n,c:o.c,x:o.x,y:o.y,z:o.z,r:o.r,m:o.m,id:S.seq++,_m:o._m});S.items.push(it);S.sel=it;req();return it}
function del(it){if(!it)return;push();S.items=S.items.filter(x=>x!==it);if(S.sel===it)S.sel=null;restack();req()}
function restack(){const by=[...S.items].sort((a,b)=>a.z-b.z),done=[];for(const it of by){it.z=topAt(it.x,it.y,foot(it._m,it.r),it,done);done.push(it);bake(it)}}
function rotate(){if(S.ghost&&S.armed){S.ghost.r=(S.ghost.r+1)%4;if(S.last)placeAt(S.ghost,...S.last);return req()}
 const it=S.sel;if(!it)return toast('Selecione uma peça na placa (clique nela) para girar.');push();it.r=(it.r+1)%4;const f=foot(it._m,it.r);it.x=Math.min(it.x,G-f[0]);it.y=Math.min(it.y,G-f[1]);
 it.z=topAt(it.x,it.y,f,it);bake(it);restack();req()}
function nudge(dx,dy){const it=S.sel;if(!it)return;push();const f=foot(it._m,it.r);it.x=Math.max(0,Math.min(G-f[0],it.x+dx));it.y=Math.max(0,Math.min(G-f[1],it.y+dy));it.z=topAt(it.x,it.y,f,it);bake(it);restack();req()}
function undo(){const h=S.hist.pop();if(h==null)return toast('Nada para desfazer.');load(JSON.parse(h))}
async function arm(part,c){let mm;if(CAT.cpId(part.p)){try{mm=await cpMesh(part.p)}catch(x){return toast('⚠ '+ERR.msg(x))}}else mm=lp(part.m);
 const o={p:part.p,n:part.n,m:part.m||null,c:c??S.color,r:S.ghost?.r||0,x:0,y:0,z:0,_m:mm,hidden:true};S.armed=o;S.ghost=o;if(c!=null)setColor(c,false);
 if(S.last)placeAt(o,...S.last);hint(`Segurando: <b class="no-tr">${esc(part.n)}</b> · clique na placa para colocar (várias vezes) · R gira · Esc solta`);cv.focus();req()}
function disarm(){S.armed=null;S.ghost=null;hint();req()}
function setColor(c,apply=true){S.color=c;$$('.ms-sw [data-c]',root).forEach(b=>b.setAttribute('aria-checked',+b.dataset.c===c));if(apply&&S.sel){push();S.sel.c=c}if(S.ghost)S.ghost.c=c;req()}

/* ---------- HUD ---------- */
const hintDef='Clique numa caixa para ver a lista: marque as peças e insira na placa (ou clique numa peça da lista e depois na placa) · arraste peças montadas · <b>Espaço</b> + mouse ou arrastar o fundo: girar a vista · roda: zoom · Shift + arrastar: mover a vista · <b>R</b> gira · <b>Delete</b> apaga · Ctrl+Z desfaz';
function hint(h){const e=$('.ms-hint',root);if(e){e.innerHTML=h||hintDef;applyLang(e)}}
function stat(){const e=$('.ms-stat',root);if(e)e.textContent=`${S.items.length} peças${S.sel?` · selecionada: ${S.sel.n}`:''}${S.dirty?' · não salva':''}`}
function build(){root=document.createElement('div');root.id='mesa';root.hidden=true;
 root.innerHTML=`<canvas tabindex="0" aria-label="Mesa de montagem 3D"></canvas>
 <div class="ms-top"><div class="ms-pan"><b>🧰 Mesa de Montagem</b><input class="ms-name no-tr" maxlength="80" aria-label="Nome da montagem">
  <div class="bar"><button class="b k" data-m="save">💾 Salvar</button><button class="b g" data-m="list">📂 Salvas <span class="ms-n no-tr"></span></button><button class="b g" data-m="new">➕ Nova</button><button class="b" style="background:#c0392b" data-m="reset">🔄 Reiniciar</button></div>
  <div class="bar"><button class="b g" data-m="rot" title="Girar (R)">⟳</button><button class="b g" data-m="undo" title="Desfazer (Ctrl+Z)">↶</button><button class="b g" data-m="del" title="Apagar a selecionada (Delete)">🗑</button><button class="b g" data-m="plan" title="Abrir no Planejamento Virtual">🗺️</button><button class="b g" data-m="shuffle" title="Misturar as caixas">🎲</button></div>
  <div class="ms-sw sws" role="radiogroup" aria-label="Cor"></div><span class="ms-stat hint no-tr"></span></div>
 <div class="ms-find"><div class="bar"><input class="ms-q no-tr" placeholder="🔎 Buscar peça: placa 2x4, rampa, tijolo 1x6…" aria-label="Buscar peça"><button class="b k" data-m="ask">✨ Descrever</button><button class="b g" data-m="custom" title="Suas peças customizadas e as compartilhadas pelos usuários">🧩 Peças custom</button></div>
  <div class="ms-ask" hidden><textarea class="ms-txt no-tr" rows="2" maxlength="400" placeholder="Descreva o que quer montar: uma casinha com telhado vermelho, um carro, uma ponte…"></textarea><div class="bar"><button class="b k" data-m="kit">✨ Sugerir peças</button><span class="hint">O Brick separa as peças na caixa ✨ Sugestões.</span></div></div></div></div>
 <aside class="ms-tray" hidden><div class="bar"><b class="ms-tt"></b><span style="flex:1"></span><button class="b g" data-m="tclose" aria-label="Fechar">✖</button></div><div class="ms-tl"></div></aside>
 <aside class="ms-saved" hidden><div class="bar"><b>📂 Montagens salvas</b><span style="flex:1"></span><button class="b g" data-m="sclose" aria-label="Fechar">✖</button></div><div class="ms-sl"></div></aside>
 <div class="trash ms-trash" title="Solte aqui para apagar">🗑️</div><div class="ms-hint hint"></div>
 <p class="ms-area hint">Blocos Paramétricos Customizados · Sistema de Encaixe Padrão 8mm</p>`;
 desk.prepend(root);cv=$('canvas',root);g=cv.getContext('2d');
 $('.ms-sw',root).innerHTML=COLORS.map(c=>`<button role="radio" aria-checked="${c===S.color}" data-c="${c}" style="background:${CAT.rgb(c)}" aria-label="Cor ${c}"></button>`).join('');
 CAT.colors().then(cs=>{$$('.ms-sw [data-c]',root).forEach(b=>{const x=cs.find(c=>c.id===+b.dataset.c);if(x){b.title=x.name;b.style.background=CAT.rgb(x.id)}});req()}).catch(()=>{});
 wire();makeBins();restoreDraft();hint();new ResizeObserver(req).observe(root);built=true}

/* ---------- ponteiro e teclado ---------- */
const trashEl=()=>$('.ms-trash',root),overTrash=e=>{const r=trashEl().getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom};
function wire(){
 cv.addEventListener('pointerdown',e=>{cv.focus();const [px,py]=evp(e);S.last=[px,py];try{cv.setPointerCapture(e.pointerId)}catch{}
  if(S.space||e.button===1||e.button===2){S.drag={mode:'orbit',x:e.clientX,y:e.clientY};return}
  if(e.shiftKey){S.drag={mode:'pan',x:e.clientX,y:e.clientY};return}
  if(onAdd(px,py))return drawNew();
  if(S.armed&&S.ghost&&!S.ghost.hidden){placeAt(S.ghost,px,py);if(!S.ghost.hidden){add(S.ghost);const o={...S.armed,_m:S.armed._m};S.armed=S.ghost=o;placeAt(o,px,py);return req()}}
  const h=pick(px,py),k=kindOf(h);
  if(k==='item'){S.sel=h;S.drag={mode:'move',it:h,x:e.clientX,y:e.clientY,moved:false};return req()}
  if(k==='heap'){openBin(h.bin,{at:[e.clientX,e.clientY],mark:h.part});return}
  if(k==='bin'){openBin(h,{at:[e.clientX,e.clientY]});return}
  if(!$('.ms-tray',root).hidden&&$('.ms-tray',root).classList.contains('pop'))$('.ms-tray',root).hidden=true;
  S.sel=null;S.drag={mode:'orbit',x:e.clientX,y:e.clientY,click:true};req()});
 cv.addEventListener('pointermove',e=>{const [px,py]=evp(e);S.last=[px,py];const d=S.drag;
  if(S.space&&(!d||d.mode!=='move')){if(S.pm)orbit(e.clientX-S.pm[0],e.clientY-S.pm[1]);S.pm=[e.clientX,e.clientY];return}S.pm=null;
  if(d&&d.mode==='orbit'){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>2)d.click=false;orbit(e.clientX-d.x,e.clientY-d.y);d.x=e.clientX;d.y=e.clientY;return}
  if(d&&d.mode==='pan'){const s=S.cam.dist/700;S.cam.tx=Math.max(-300,Math.min(300,S.cam.tx-(e.clientX-d.x)*s*Math.cos(S.cam.yaw)));S.cam.ty=Math.max(-200,Math.min(220,S.cam.ty+(e.clientY-d.y)*s));d.x=e.clientX;d.y=e.clientY;return req()}
  if(d&&d.mode==='move'){if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;
   if(!d.moved){d.moved=true;push();d.it.moving=d.it;S.ghost={...d.it,moving:d.it,_m:d.it._m}}
   trashEl().classList.toggle('on',overTrash(e));placeAt(S.ghost,px,py);return req()}
  if(S.ghost&&S.armed){placeAt(S.ghost,px,py);req()}
  const ad=onAdd(px,py);if(ad!==!!S.addHover){S.addHover=ad;cv.style.cursor=ad?'pointer':'grab';req();if(ad&&!S.armed)hint('<b>➕ Desenhar uma peça custom nova</b>: pinte o formato na grade de pivôs')}if(ad)return;
  const hv=pick(px,py)||null;if(hv!==S.hover){S.hover=hv;cv.style.cursor=hv?'pointer':S.armed?'copy':'grab';req();
   const k=kindOf(hv);if(!S.armed)hint(k==='heap'?`<b class="no-tr">${esc(hv.part.n)}</b> · clique para ver a lista da caixa ${esc(hv.bin.icon)} e escolher as peças`:k==='bin'?`Caixa <b>${esc(hv.name)}</b>: clique para ver a lista e escolher as peças`:k==='item'?`<b class="no-tr">${esc(hv.n)}</b> · arraste para mover · Delete apaga`:'')}});
 const end=e=>{const d=S.drag;S.drag=null;if(!d)return;
  if(d.mode==='move'&&d.moved){const it=d.it;trashEl().classList.remove('on');delete it.moving;
   if(overTrash(e)||S.ghost.hidden){S.hist.pop();del(it);toast('Peça apagada.')}else{Object.assign(it,{x:S.ghost.x,y:S.ghost.y,z:S.ghost.z});bake(it);restack()}S.ghost=S.armed;req()}};
 cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
 cv.addEventListener('pointerleave',()=>{if(S.ghost&&S.ghost===S.armed&&!S.drag){S.ghost.hidden=true;req()}if(S.hover){S.hover=null;req()}});
 cv.addEventListener('contextmenu',e=>e.preventDefault());
 cv.addEventListener('wheel',e=>{e.preventDefault();S.cam.dist=Math.max(260,Math.min(1400,S.cam.dist*(e.deltaY>0?1.1:.91)));req()},{passive:false});
 trashEl().addEventListener('click',()=>{if(S.sel){del(S.sel);toast('Peça apagada.')}else toast('Selecione uma peça (clique nela) ou arraste-a até a lixeira.')});
 const typing=t=>/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable;
 document.addEventListener('keydown',e=>{if(!on||typing(e.target)||document.querySelector('.dm'))return;const k=e.key;
  if(k===' '){e.preventDefault();if(!S.space){S.space=true;root.classList.add('orbit')}return}
  if(k==='Delete'||k==='Backspace'){if(S.sel){e.preventDefault();del(S.sel);toast('Peça apagada.')}return}
  if(k==='r'||k==='R'){e.preventDefault();return rotate()}
  if(k==='Escape'){const t=$('.ms-tray',root);if(t.classList.contains('pop')&&!t.hidden){t.hidden=true;return}S.sel=null;return disarm()}
  if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='z'){e.preventDefault();return undo()}
  const mv={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[k];if(mv&&S.sel){e.preventDefault();nudge(...mv)}});
 document.addEventListener('keyup',e=>{if(e.key===' '){S.space=false;S.pm=null;root&&root.classList.remove('orbit')}});
 // botões, bandeja e busca
 root.addEventListener('click',e=>{const sw=e.target.closest('.ms-sw [data-c]');if(sw)return setColor(+sw.dataset.c);
  const t=e.target.closest('[data-m],[data-tp],[data-so],[data-sd],[data-ld]');if(!t)return;const d=t.dataset;
  if(d.tp!=null){const it=tray[+d.tp];return it&&arm(it,it.color)}
  if(d.so)return openSaved(d.so);if(d.sd)return delSaved(d.sd);if(d.ld!=null)return openLocal(+d.ld);
  ({save,list:savedList,new:()=>fresh(false),reset:()=>fresh(true),rot:rotate,undo,del:()=>S.sel?del(S.sel):toast('Selecione uma peça primeiro.'),
   plan:toPlan,shuffle:()=>{makeBins();req();toast('Caixas misturadas.')},ask:()=>{const a=$('.ms-ask',root);a.hidden=!a.hidden;a.hidden||$('.ms-txt',root).focus()},
   kit:askKit,custom:()=>customTray(),draw:drawNew,ins:insertMarked,studio:()=>openWin(MODULES.find(m=>m.id==='parts')),tclose:()=>{$('.ms-tray',root).hidden=true},sclose:()=>{$('.ms-saved',root).hidden=true}})[d.m]?.()});
 root.addEventListener('change',e=>{const t=e.target;if(t.dataset.tall!=null){$$('.ms-tray [data-tc]',root).forEach(x=>x.checked=t.checked);return insCount()}if(t.dataset.tc!=null)insCount()});
 let qt=0;$('.ms-q',root).addEventListener('input',e=>{clearTimeout(qt);qt=setTimeout(()=>search(e.target.value.trim()),350)});
 $('.ms-q',root).addEventListener('keydown',e=>{if(e.key==='Enter'){clearTimeout(qt);search(e.target.value.trim())}});
 $('.ms-txt',root).addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();askKit()}});
 $('.ms-name',root).addEventListener('input',e=>{S.name=e.target.value;S.dirty=true;saveDraft()})}
// ➕ da caixa 🧩: abre o desenho de peça; a peça salva já fica na mão para colocar na placa
function onAdd(px,py){const b=bins.find(x=>x.com&&x._add);if(!b)return false;const [x,y,r]=b._add;return Math.hypot(px-x,py-y)<=r}
function drawNew(){if(typeof SKETCH==='undefined')return;SKETCH.open({onSaved:p=>{fillCommunity();$('.ms-tray',root).hidden=true;arm({p:'cp:'+p.id,n:'🧩 '+p.name,m:null},S.color);
 setTimeout(()=>hint(`Peça nova na mão: clique na placa para colocar <b class="no-tr">${esc(p.name)}</b> (R gira, Esc solta)`),400)}})}
function orbit(dx,dy){S.cam.yaw-=dx*.008;S.cam.pitch=Math.max(.28,Math.min(1.45,S.cam.pitch+dy*.006));req()}

/* ---------- bandeja: conteúdo da caixa, busca, kit ---------- */
let tray=[];
// lista de peças: clique no nome para segurar uma peça e colocar à mão; marque várias e insira todas de uma vez na placa.
// o: {at:[x,y]} abre discretamente perto do clique (lista da caixa); {mark:part} já vem marcada
function showTray(title,items,note,o={}){tray=items;const t=$('.ms-tray',root);t.hidden=false;$('.ms-tt',t).textContent=title;t.classList.toggle('pop',!!o.at);
 $('.ms-tl',t).innerHTML=(note?`<p class="hint">${note}</p>`:'')+(items.length?items.map((it,i)=>`<div class="ms-row${it===o.mark?' mk':''}"><input type="checkbox" data-tc="${i}" aria-label="Marcar ${esc(it.n)}"${it===o.mark?' checked':''}><button class="ms-pc" data-tp="${i}" title="Segurar esta peça e clicar na placa"><span class="sw no-tr" style="background:${CAT.rgb(it.color??S.color)}"></span><span class="no-tr">${esc(it.n)}</span>${it.qty?`<span class="hint no-tr">×${it.qty}</span>`:''}</button></div>`).join('')
  +`<div class="ms-ins bar"><label class="ck"><input type="checkbox" data-tall> Todas</label><span style="flex:1"></span><button class="b k" data-m="ins" disabled>➕ Inserir na placa</button></div>`:'<p class="hint">Nada encontrado.</p>');
 if(o.at){const r=root.getBoundingClientRect(),w=Math.min(270,r.width-20);t.style.width=w+'px';t.style.left=Math.max(10,Math.min(r.width-w-130,o.at[0]-r.left-w/2))+'px';
  t.style.right='auto';const top=o.at[1]-r.top+14;t.style.top=Math.max(10,Math.min(r.height-200,top))+'px'}else{t.style.width=t.style.left=t.style.top='';t.style.right=''}
 insCount();applyLang(t);const mk=$('.ms-row.mk',t);mk&&mk.scrollIntoView({block:'nearest'})}
function insCount(){const t=$('.ms-tray',root),n=[...$$('[data-tc]',t)].filter(x=>x.checked).reduce((s,x)=>s+(tray[+x.dataset.tc]?.qty||1),0),b=$('[data-m=ins]',t);
 if(b){b.disabled=!n;b.textContent=n?`➕ Inserir ${n} na placa`:'➕ Inserir na placa'}const all=$('[data-tall]',t),cs=$$('[data-tc]',t);if(all)all.checked=cs.length&&[...cs].every(x=>x.checked)}
// lugar livre no chão da placa mais perto do centro (se não houver, empilha no centro)
function freeSpot(f){const c=[(G-f[0])/2,(G-f[1])/2],cand=[];for(let x=0;x<=G-f[0];x++)for(let y=0;y<=G-f[1];y++)cand.push([x,y,(x-c[0])**2+(y-c[1])**2]);cand.sort((a,b)=>a[2]-b[2]);
 for(const [x,y] of cand)if(topAt(x,y,f,null)===0)return[x,y];const x=Math.round(c[0]),y=Math.round(c[1]);return[x,y]}
async function insertMarked(){const t=$('.ms-tray',root),list=[...$$('[data-tc]',t)].filter(x=>x.checked).map(x=>tray[+x.dataset.tc]).filter(Boolean);if(!list.length)return;
 const b=$('[data-m=ins]',t);b.disabled=true;let n=0,last=null;push();
 for(const it of list){let mm;try{mm=CAT.cpId(it.p)?await cpMesh(it.p):lp(it.m)}catch(x){toast('⚠ '+ERR.msg(x));continue}
  for(let q=0;q<(it.qty||1);q++){const r=0,f=foot(mm,r),[x,y]=freeSpot(f),o=bake({p:it.p,n:it.n,c:it.color??S.color,x,y,z:topAt(x,y,f,null),r,m:it.m||null,id:S.seq++,_m:mm});S.items.push(o);last=o;n++}}
 if(last){S.sel=last;restack();disarm();req();toast(`${n} peça(s) inserida(s) na placa. Arraste para ajustar a posição.`)}t.hidden=true}
function openBin(b,o={}){if(b.com)return customTray(o);
 if(b.sug&&!b.parts.length)return showTray('✨ Sugestões',[],'Descreva o que quer montar (botão ✨ Descrever) e o Brick separa as peças aqui.',o);
 // a peça clicada no monte vira o item correspondente da lista
 if(o.mark)o={...o,mark:b.parts.find(p=>p.p===o.mark.p&&p.n===o.mark.n)||null};
 showTray(`${b.icon} ${b.sug&&b.title?b.title:b.name}`,b.parts,b.tip?esc(b.tip):'Marque as peças e insira na placa, ou clique numa para colocar à mão.',o)}
// "placa 2x4", "rampa 2x3", "tijolo 1 x 6", "liso 2x2"
function parseLocal(q){const m=/(\d{1,2})\s*[x×]\s*(\d{1,2})/i.exec(q),s=q.toLowerCase();if(!m)return[];const a=Math.min(16,+m[1]),b=Math.min(16,+m[2]),[gx,gy]=[Math.min(a,b),Math.max(a,b)];
 if(!gx)return[];const out=[];const want=k=>s.includes(k);
 if(want('ramp')||want('telh')||want('slope'))out.push(gen(gx,Math.max(2,gy),3,'slope45'));
 if(want('lis')||want('tile'))out.push(gen(gx,gy,1,'smooth'));
 if(want('plac')||want('plate'))out.push(gen(gx,gy,1,'studs'));
 if(want('tijol')||want('brick')||want('bloco')||!out.length)out.push(gen(gx,gy,3,'studs'));
 if(!out.some(o=>o.m.heightUnits===1))out.push(gen(gx,gy,1,'studs'));return out}
let sq=0;
async function search(q){if(!q){$('.ms-tray',root).hidden=true;return}const my=++sq,local=parseLocal(q);let rows=[],note='';
 if(LS.get('token')){const [cat,cus]=await Promise.allSettled([api('/api/catalog/parts?'+new URLSearchParams({q,limit:40})),CAT.customList(q,0)]);
  if(cus.status==='fulfilled')rows.push(...cus.value.slice(0,20).map(r=>({p:'cp:'+r.id,n:'🧩 '+r.name+(r.mine&&r.visibility!=='public'?' (privada)':''),m:null})));
  if(cat.status==='fulfilled')rows.push(...cat.value.filter(r=>r.model&&r.model.export3d&&r.model.interfaceType!=='reference').map(r=>({p:r.part_num,n:nm(r.model)+' · '+r.name,m:r.model})));
  else note=esc(ERR.msg(cat.reason))}
 else note='Entre na sua conta (🔐) para buscar no catálogo completo; aqui aparecem as medidas digitadas.';
 if(my!==sq)return;const seen=new Set(),all=[...local,...rows].filter(o=>{const k=o.p;if(seen.has(k))return false;seen.add(k);return true}).slice(0,40);
 showTray(`🔎 ${q}`,all,note||(!local.length&&!rows.length?'Tente uma medida, como “placa 2x4” ou “rampa 2x2”.':''))}
// kit de peças a partir da descrição (Brick/IA); sem IA, uma seleção básica por palavras-chave
const LOCAL_KITS=[[/casa|casinha|chal|cabana/,'Casinha',[[2,4,3,'studs',15,16],[1,2,3,'studs',15,10],[2,3,3,'slope45',4,8],[2,4,3,'slope45',4,6],[1,4,1,'studs',70,6],[2,2,3,'studs',47,2]]],
 [/carro|caminh|ve[ií]culo|ônibus|onibus/,'Carrinho',[[2,4,1,'studs',72,4],[2,6,1,'studs',4,2],[2,2,3,'studs',4,4],[1,2,3,'slope45',47,2],[1,1,3,'studs',0,4],[2,4,1,'smooth',4,2]]],
 [/torre|pr[eé]dio|castelo/,'Torre',[[2,2,3,'studs',71,24],[1,2,3,'studs',71,16],[4,4,1,'studs',72,3],[1,1,3,'studs',72,8],[2,4,1,'smooth',71,2]]],
 [/ponte/,'Ponte',[[1,8,3,'studs',25,6],[2,10,3,'studs',72,2],[1,1,9,'studs',72,6],[2,8,1,'studs',72,4],[1,4,1,'smooth',71,6]]],
 [/[aá]rvore|floresta|jardim/,'Árvore',[[2,2,3,'studs',70,6],[2,4,1,'studs',2,6],[2,2,1,'studs',27,8],[1,2,3,'slope45',288,6],[4,4,1,'studs',2,2]]],
 [/rob[oô]/,'Robô',[[2,4,3,'studs',71,6],[2,2,3,'studs',72,6],[1,2,1,'studs',1,6],[1,1,3,'studs',14,4],[2,2,1,'smooth',0,2]]]];
function localKit(text){const s=text.toLowerCase(),f=LOCAL_KITS.find(([re])=>re.test(s))||[0,'Sortido',[[2,4,3,'studs',4,8],[2,2,3,'studs',1,8],[1,4,1,'studs',14,8],[2,3,3,'slope45',2,4],[1,2,1,'smooth',15,6]]];
 return{title:f[1],tip:'Comece pelas peças maiores como base e suba as paredes alternando as emendas.',parts:f[2].map(([gx,gy,hu,iface,color,qty])=>({gx,gy,hu,iface,color,qty}))}}
async function askKit(){const text=$('.ms-txt',root).value.trim();if(text.length<2)return toast('Descreva o que você quer montar.');const btn=$('[data-m=kit]',root);btn.disabled=true;
 let kit,note='';try{if(!LS.get('token'))throw ERR.user('login');kit=await api('/ai/kit',{method:'POST',body:JSON.stringify({text})})}
 catch(x){kit=localKit(text);note=x&&x.message==='login'?'Sugestão básica (entre na sua conta para o Brick montar um kit sob medida).':'Sugestão básica: '+esc(ERR.msg(x))}
 finally{btn.disabled=false}
 const parts=kit.parts.map(p=>({...gen(p.gx,p.gy,p.hu,p.iface),color:p.color,qty:p.qty}));parts.forEach(p=>{if(p.name)p.n=p.name});
 const b=bins.find(x=>x.sug);b.title=kit.title||'Sugestões';b.tip=kit.tip;fillBin(b,parts,Math.min(32,parts.reduce((a,p)=>a+p.qty,0)),it=>it.color);
 showTray(`✨ ${b.title}`,parts,(note?note+'<br>':'')+(kit.tip?esc(kit.tip):''));req()}

// todas as peças customizadas que posso usar: as minhas (inclusive privadas) e as compartilhadas no catálogo público
async function customTray(o={}){const at=o.at?{at:o.at}:{};const ST=(a,b,c)=>showTray(a,b,c,at);if(!LS.get('token'))return ST('🧩 Peças custom',[],'Entre na sua conta (🔐) para usar e desenhar peças customizadas na mesa.');
 ST('🧩 Peças custom',[],'Carregando…');
 try{const rows=[];for(let off=0;off<400;off+=60){const r=await CAT.customList('',off);rows.push(...r);if(r.length<60)break}
  const mine=rows.filter(r=>r.mine),others=rows.filter(r=>!r.mine),it=r=>({p:'cp:'+r.id,n:`🧩 ${r.name}${r.mine?(r.visibility==='public'?' · 🌐 compartilhada':' · 🔒 privada'):' · '+r.author}`,m:null});
  const add='<button class="b k ms-add" data-m="draw">➕ ✏️ Desenhar nova peça</button> ';
  ST('🧩 Peças custom',[...mine.map(it),...others.map(it)],add+(rows.length?`${mine.length} sua(s) e ${others.length} do acervo e da comunidade. Clique numa peça e depois na placa.`:
   'Ainda não há peças customizadas. <button class="b g" data-m="studio">🛠️ Abrir o Estúdio Paramétrico</button>'))}
 catch(x){ST('🧩 Peças custom',[],'⚠ '+esc(ERR.msg(x)))}}

/* ---------- salvar / abrir / nova / reiniciar ---------- */
const data=()=>({v:1,grid:G,src:'mesa',items:snap()});
function saveDraft(){try{LS.set('mesa.draft',{name:S.name,bid:S.bid,local:S.local,dirty:S.dirty,items:snap(),cam:S.cam})}catch{}}
function restoreDraft(){const d=LS.get('mesa.draft',null);if(d){S.name=d.name||S.name;S.bid=d.bid||null;S.local=d.local??null;S.dirty=!!d.dirty;if(d.cam)Object.assign(S.cam,d.cam);load(d.items)}$('.ms-name',root).value=S.name;savedCount()}
const locals=()=>LS.get('mesa.saves',[]);
async function save(){const name=($('.ms-name',root).value.trim()||'Montagem').slice(0,80);S.name=name;if(!S.items.length)return toast('A placa está vazia.');
 try{if(LS.get('token')){if(S.bid)await api('/api/builds/'+S.bid,{method:'PUT',body:JSON.stringify({name,data:data()})});else S.bid=(await api('/api/builds',{method:'POST',body:JSON.stringify({name,data:data()})})).id}
  else{const L=locals(),rec={id:S.local??Date.now(),name,at:Date.now(),items:snap()},i=L.findIndex(x=>x.id===rec.id);S.local=rec.id;if(i>=0)L[i]=rec;else L.unshift(rec);LS.set('mesa.saves',L.slice(0,12))}
  S.dirty=false;saveDraft();stat();savedCount();toast(LS.get('token')?'Montagem salva na sua conta.':'Montagem salva neste navegador (entre na conta para guardar na nuvem).');
  if(!$('.ms-saved',root).hidden)savedList()}catch(x){toast('⚠ '+ERR.msg(x))}}
async function savedCount(){const n=$('.ms-n',root);if(!n)return;if(!LS.get('token')){n.textContent=locals().length||'';return}try{n.textContent=(await api('/api/builds')).length||''}catch{n.textContent=''}}
async function savedList(){const box=$('.ms-saved',root),sl=$('.ms-sl',box);box.hidden=false;sl.innerHTML='<p class="hint">Carregando…</p>';
 try{if(LS.get('token')){const rows=await api('/api/builds');sl.innerHTML=rows.length?rows.map(r=>`<div class="ms-row${r.id===S.bid?' on':''}"><button class="b g" data-so="${r.id}"><b class="no-tr">${esc(r.name)}</b> <span class="hint no-tr">${r.n} peças · ${new Date(r.updated_at).toLocaleDateString(LS.get('lang','pt-BR'))}</span></button><button class="b" style="background:#c0392b" data-sd="${r.id}" aria-label="Excluir">✖</button></div>`).join(''):'<p class="hint">Nenhuma montagem salva ainda. Monte algo e clique em 💾 Salvar.</p>'}
  else{const L=locals();sl.innerHTML=(L.length?L.map((r,i)=>`<div class="ms-row${r.id===S.local?' on':''}"><button class="b g" data-ld="${i}"><b class="no-tr">${esc(r.name)}</b> <span class="hint no-tr">${r.items.length} peças</span></button><button class="b" style="background:#c0392b" data-sd="L${r.id}" aria-label="Excluir">✖</button></div>`).join(''):'<p class="hint">Nenhuma montagem salva neste navegador.</p>')+'<p class="hint">Entre na sua conta (🔐) para guardar as montagens na nuvem.</p>'}
  applyLang(box)}catch(x){sl.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}}
const keep=()=>!S.dirty||!S.items.length||confirm('A montagem atual tem mudanças não salvas. Continuar mesmo assim?');
async function openSaved(id){if(!keep())return;try{const b=await api('/api/builds/'+id),items=b.data.items||[],need=items.filter(i=>!i.m).map(i=>i.p);
  if(need.length){const ms=await CAT.models(need).catch(()=>({}));items.forEach(i=>{if(!i.m)i.m=ms[i.p]})}
  S.bid=b.id;S.local=null;S.name=b.name;$('.ms-name',root).value=b.name;S.hist=[];load(items);S.dirty=false;saveDraft();$('.ms-saved',root).hidden=true;toast('Montagem aberta.')}catch(x){toast('⚠ '+ERR.msg(x))}}
function openLocal(i){if(!keep())return;const r=locals()[i];if(!r)return;S.local=r.id;S.bid=null;S.name=r.name;$('.ms-name',root).value=r.name;S.hist=[];load(r.items);S.dirty=false;saveDraft();$('.ms-saved',root).hidden=true}
async function delSaved(id){if(!confirm('Excluir esta montagem salva?'))return;try{if(id[0]==='L'){LS.set('mesa.saves',locals().filter(r=>String(r.id)!==id.slice(1)));if(String(S.local)===id.slice(1))S.local=null}
  else{await api('/api/builds/'+id,{method:'DELETE'});if(S.bid===+id)S.bid=null}savedList();savedCount()}catch(x){toast('⚠ '+ERR.msg(x))}}
// nova: começa outra montagem (a atual fica salva se você salvou); reiniciar: limpa a placa desta mesma montagem
function fresh(reset){if(!S.items.length&&!reset)return;if(reset?!confirm('Tirar todas as peças da placa e recomeçar esta montagem?'):!keep())return;
 push();S.items=[];S.sel=null;disarm();if(!reset){S.bid=null;S.local=null;S.name='Minha montagem';$('.ms-name',root).value=S.name;S.hist=[];S.dirty=false}saveDraft();req()}
function toPlan(){if(!S.items.length)return toast('A placa está vazia.');LS.set('build.draft',{name:S.name,bid:S.bid,items:snap()});openWin(MODULES.find(m=>m.id==='build'))}

/* ---------- mostrar / ocultar ---------- */
const fab=document.createElement('button');fab.id='mesaFab';fab.className='no-tr';fab.setAttribute('aria-pressed','false');
fab.innerHTML='<span class="mf-ic" aria-hidden="true"><i></i><i></i><i></i></span><span class="mf-tx">Mesa de Montagem</span>';fab.title='Mesa de Montagem 3D: clique para mostrar ou ocultar · arraste para mudar o botão de lugar';
desk.append(fab);
const wins=()=>$$('.win',desk).filter(w=>!w.classList.contains('min'));
function show(){if(!built){build();S.cf=Date.now()}else if(Date.now()-(S.cf||0)>30000){S.cf=Date.now();fillCommunity()} // peças custom novas entram na caixa 🧩
 on=true;auto=false;root.hidden=false;desk.classList.add('mesa-on');fab.setAttribute('aria-pressed','true');$('.mf-tx',fab).textContent='Ocultar mesa';
 applyLang(root);savedCount();req();setTimeout(()=>cv&&cv.focus(),50)}
function hide(byWindow){if(!on)return;on=false;auto=!!byWindow;saveDraft();root.hidden=true;desk.classList.remove('mesa-on');fab.setAttribute('aria-pressed','false');$('.mf-tx',fab).textContent='Mesa de Montagem';
 S.space=false;root.classList.remove('orbit')}
fab.onclick=()=>{if(fab.__dragged){fab.__dragged=false;return}if(on){hide(false);LS.set('mesa.on',false);return}wins().forEach(w=>w.classList.add('min'));show();LS.set('mesa.on',true)};
// o botão da mesa pode ser arrastado para qualquer ponto da área de trabalho (posição lembrada neste navegador)
(()=>{const put=(x,y)=>{const r=desk.getBoundingClientRect(),w=fab.offsetWidth||110,h=fab.offsetHeight||100;x=Math.max(4,Math.min(r.width-w-4,x));y=Math.max(4,Math.min(r.height-h-4,y));
  Object.assign(fab.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto',transform:'none'});return[x,y]};
 const fromLS=()=>{const p=LS.get('mesa.fab');if(!p)return;const r=desk.getBoundingClientRect();if(r.width)put(p[0]*r.width,p[1]*r.height)};
 let d=null;fab.addEventListener('pointerdown',e=>{if(e.button)return;const r=fab.getBoundingClientRect();d={sx:e.clientX,sy:e.clientY,ox:e.clientX-r.left,oy:e.clientY-r.top,moved:false};try{fab.setPointerCapture(e.pointerId)}catch{}});
 fab.addEventListener('pointermove',e=>{if(!d)return;if(!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<6)return;d.moved=true;fab.classList.add('drag');
  const r=desk.getBoundingClientRect();put(e.clientX-r.left-d.ox,e.clientY-r.top-d.oy)});
 const up=()=>{if(!d)return;if(d.moved){fab.__dragged=true;fab.classList.remove('drag');const r=desk.getBoundingClientRect(),x=parseFloat(fab.style.left),y=parseFloat(fab.style.top);LS.set('mesa.fab',[x/r.width,y/r.height]);
  setTimeout(()=>{fab.__dragged=false},400)}d=null};
 fab.addEventListener('pointerup',up);fab.addEventListener('pointercancel',up);
 window.addEventListener('resize',fromLS);requestAnimationFrame(fromLS)})();
// abrir qualquer janela oculta a mesa; quando todas fecham ou minimizam, ela volta como estava
new MutationObserver(()=>{const open=wins().length;if(on&&open)hide(true);else if(!on&&auto&&!open)show()}).observe(desk,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
if(LS.get('mesa.on',true))setTimeout(()=>{if(!wins().length)show()},300);
addEventListener('beforeunload',()=>{if(built)saveDraft()});
return{show,hide,get on(){return on},lp,parseLocal,localKit}})();
