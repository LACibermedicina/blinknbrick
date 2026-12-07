// node --test tests/*.test.js — geometria das Peças 3D: malhas fechadas, medidas e volume corretos.
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../frontend/assets/mesh.js');
const near=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol,`${a} ≉ ${b} (±${tol})`);
function img(w,h,f){const d=new Uint8ClampedArray(w*h*4);for(let j=0;j<h;j++)for(let i=0;i<w;i++){const [r,g,b,a=255]=f(i,j),k=4*(j*w+i);d[k]=r;d[k+1]=g;d[k+2]=b;d[k+3]=a}return{width:w,height:h,data:d}}

test('máscara extrudada é fechada, inclusive com furo, ilhas e cantos encostados',()=>{
 const W=7,H=6,s=['1111110','1000110','1011111','1111000','0001010','0110101'].join('');
 const m=Uint8Array.from(s,c=>+c),T=M.extrudeMask(m,W,H,1,0,2);
 assert.equal(M.openEdges(T),0);near(M.volume(T),[...s].filter(c=>c==='1').length*2,1e-6)});

test('placa com furos: medidas, malha fechada e volume ≈ analítico',()=>{
 const p={w:40,d:20,h:3,r:2,holes:[{x:8,y:10,d:5},{x:32,y:10,d:5}]},T=M.build('plate',p),b=M.bounds(T);
 assert.equal(M.openEdges(T),0);assert.deepEqual(b.size,[40,20,3]);
 const exact=(40*20-(4-Math.PI)*4-2*Math.PI*2.5**2)*3;near(M.volume(T),exact,exact*.01)});

test('cilindro e tubo',()=>{
 const c=M.build('cylinder',{d:20,h:10}),t=M.build('tube',{d:20,di:12,h:10});
 assert.equal(M.openEdges(c),0);assert.equal(M.openEdges(t),0);
 near(M.volume(c),Math.PI*100*10,30);near(M.volume(t),Math.PI*(100-36)*10,30);assert.ok(M.volume(t)>0)});

test('relevo e litofania: fechados, espessuras nos limites pedidos',()=>{
 const px=img(30,20,(i,j)=>[i*8,i*8,i*8]);
 const r=M.build('relief',{w:60,base:2,depth:3},px),l=M.build('litho',{w:60,tmin:.8,tmax:3.2},px);
 for(const T of [r,l]){assert.equal(M.openEdges(T),0);assert.ok(M.volume(T)>0)}
 assert.equal(M.bounds(r).size[0],60);near(M.bounds(r).size[1],60*19/29,.01);near(M.bounds(r).hi[2],2+3*(29*8/255),.01);
 near(M.bounds(l).hi[2],3.2,.01)});

test('silhueta: reconhece a figura escura e recorta só ela',()=>{
 const px=img(40,40,(i,j)=>(i-20)**2+(j-20)**2<100?[20,20,20]:[240,240,240]);
 const m=M.silhouette(px),inside=m.reduce((s,v)=>s+v,0);near(inside,Math.PI*100,40);
 const mask=img(40,40,(i,j)=>m[j*40+i]?[0,0,0,255]:[255,255,255,0]),T=M.build('silhouette',{w:40,h:3},mask);
 assert.equal(M.openEdges(T),0);near(M.volume(T),inside*3,1e-6)});

test('cartoon: reduz a k cores e cada cor vira um degrau; camadas por cor fechadas',()=>{
 const px=img(32,24,(i,j)=>i<10?[200,30,30]:i<20?[30,30,200]:[240,240,240]);
 const c=M.cartoonize(px,{colors:3});const lv=M.levelsOf(c.data,32*24);assert.equal(lv.pal.length,3);
 const T=M.build('cartoon',{w:64,base:1,step:.5},c);assert.equal(M.openEdges(T),0);near(M.bounds(T).hi[2],2,.01);
 const L=M.cartoonLayers({w:64,base:1,step:.5},c);assert.equal(L.length,3);L.forEach(x=>assert.equal(M.openEdges(x.tris),0))});

test('parâmetros absurdos são limitados',()=>{
 const p=M.cleanParams('plate',{w:1e9,d:-5,h:'x',holes:[{x:1e6,d:1e6}],evil:1});
 assert.deepEqual(Object.keys(p),['w','d','h','r','holes']);assert.equal(p.w,400);assert.equal(p.d,1);assert.ok(p.holes[0].d<=1);
 assert.throws(()=>M.cleanParams('bomba',{}))});

test('CSG: subtração e união com volumes exatos e malha fechada',()=>{
 const C=M.CSG,a=M.toTris(C.sub(C.box(0,0,0,4,4,4),C.box(1,1,-1,3,3,5))),b=M.toTris(C.union(C.box(0,0,0,4,4,4),C.box(2,2,2,6,6,6)));
 assert.equal(M.openEdges(a),0);near(M.volume(a),64-16,1e-6);assert.equal(M.openEdges(b),0);near(M.volume(b),120,1e-6)});

for(const [k,size] of [['slope_window',[15.8,15.8,9.6]],['hinge_plate',[31.6,15.8,5.6]]])
 test(`acervo: ${k} fechada, medidas de bloco e volume independente da posição`,()=>{
  const T=M.build(k,{}),mv=T.map(t=>t.map(v=>[v[0]+50,v[1]-20,v[2]+9]));
  assert.equal(M.openEdges(T),0);assert.deepEqual(M.bounds(T).size,size);assert.ok(M.volume(T)>100);near(M.volume(mv),M.volume(T),1e-3)});

test('dobradiça: pino com folga dentro da articulação (duas peças separadas)',()=>{
 // a folga padrão 0,35 mm: com folga maior, o volume total diminui exatamente pelo anel removido
 const v1=M.volume(M.build('hinge_plate',{clear:.3})),v2=M.volume(M.build('hinge_plate',{clear:.5}));assert.ok(v2<v1)});

// ---- Bloco Paramétrico Customizado (diretrizes de PI: desenho próprio para impressão 3D) ----
// ponto dentro do sólido? (paridade de um raio em +X; cascas separadas que se sobrepõem são tratadas como união por amostragem)
function inside(T,p){let n=0;const [px,py,pz]=p;for(const [a,b,c] of T){
 const e1=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],e2=[c[0]-a[0],c[1]-a[1],c[2]-a[2]],d=[1,0,0],h=[d[1]*e2[2]-d[2]*e2[1],d[2]*e2[0]-d[0]*e2[2],d[0]*e2[1]-d[1]*e2[0]],det=e1[0]*h[0]+e1[1]*h[1]+e1[2]*h[2];
 if(Math.abs(det)<1e-12)continue;const f=1/det,s=[px-a[0],py-a[1],pz-a[2]],u=f*(s[0]*h[0]+s[1]*h[1]+s[2]*h[2]);if(u<0||u>1)continue;
 const q=[s[1]*e1[2]-s[2]*e1[1],s[2]*e1[0]-s[0]*e1[2],s[0]*e1[1]-s[1]*e1[0]],v=f*(d[0]*q[0]+d[1]*q[1]+d[2]*q[2]);if(v<0||u+v>1)continue;
 if(f*(e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])>1e-9)n++}return n%2===1}

for(const [p,size] of [[{gx:2,gy:4,hu:3},[15.76,31.76,11.3]],[{gx:1,gy:4,hu:1},[7.76,31.76,4.9]],[{gx:2,gy:2,hu:1,iface:'smooth'},[15.76,15.76,3.2]],
 [{gx:2,gy:3,hu:3,iface:'slope45'},[15.76,23.76,11.3]],[{gx:4,gy:4,hu:1,hollow:false},[31.76,31.76,4.9]]])
 test(`bloco ${JSON.stringify(p)}: fechado, medidas com folga e volume independente da posição`,()=>{
  const T=M.build('block',p),mv=T.map(t=>t.map(v=>[v[0]+33,v[1]-7,v[2]+5]));
  assert.equal(M.openEdges(T),0);assert.deepEqual(M.bounds(T).size,size);near(M.volume(mv),M.volume(T),1e-3)});

test('bloco: chanfro de base contra pé de elefante (contorno recuado em z=0)',()=>{
 const T=M.build('block',{gx:2,gy:2,hu:3,foot:.4,clr:.12}),base=T.flatMap(t=>t).filter(v=>Math.abs(v[2])<1e-6);
 const xs=base.map(v=>v[0]);near(Math.min(...xs),.4,1e-6);near(Math.max(...xs),15.76-.4,1e-6)});

test('bloco 2×2: retenção própria (estrela), sem tubo: anel de tubo vazio, centro e diagonais preenchidos',()=>{
 const clr=.12,T=M.build('block',{gx:2,gy:2,hu:3,clr}),c=8-clr,z=2;
 // onde estaria a parede de um tubo (raio 3,0 nos eixos) não há material; no centro e na diagonal (nervura) há
 for(const [dx,dy] of [[3,0],[-3,0],[0,3],[0,-3]])assert.equal(inside(T,[c+dx,c+dy,z]),false,`material em (${dx},${dy})`);
 assert.equal(inside(T,[c+.013,c+.007,z]),true);assert.equal(inside(T,[c+2.011,c+2.003,z]),true);
 // a nervura termina antes de invadir o pino vizinho (centro em (4,4)-folga, raio 2,4)
 assert.equal(inside(T,[c-3.6,c-3.6,z]),false)});

test('bloco 1×N: lâmina entre pinos no lugar de pino central',()=>{
 const clr=.12,T=M.build('block',{gx:1,gy:2,hu:1,clr}),x=4-clr,y=8-clr;
 assert.equal(inside(T,[x+.011,y+.007,1]),true);assert.equal(inside(T,[x+.011,y-2.4,1]),false)});

test('tipo legado "brick" vira bloco paramétrico (mesmas medidas)',()=>{
 assert.deepEqual(M.bounds(M.build('brick',{w:2,l:4,t:'b',tol:.12})).size,M.bounds(M.build('block',{gx:2,gy:4,hu:3,clr:.12})).size)});
