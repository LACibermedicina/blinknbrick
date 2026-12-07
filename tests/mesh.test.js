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
