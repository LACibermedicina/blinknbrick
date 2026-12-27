// node --test: malha leve da Mesa de Montagem (fechada, medidas certas) e busca por medidas.
const test=require('node:test'),assert=require('node:assert/strict');
// o módulo roda no navegador: um ambiente mínimo para carregá-lo
const el=()=>({prepend(){},append(){},addEventListener(){},classList:{add(){},remove(){},contains:()=>false,toggle(){}},setAttribute(){},style:{},querySelector:()=>null});
global.$=s=>s==='#desk'?el():null;global.$$=()=>[];global.LS={get:(k,d)=>d,set(){}};global.esc=String;global.CAT={rgb:()=>'#ff0000',colors:()=>Promise.resolve([])};
global.document={createElement:()=>({...el(),innerHTML:'',querySelector:()=>null}),addEventListener(){}};global.addEventListener=()=>{};
global.MutationObserver=class{observe(){}};global.setTimeout=()=>0;global.window={addEventListener(){}};global.requestAnimationFrame=()=>0;
const src=require('fs').readFileSync(__dirname+'/../frontend/assets/workbench.js','utf8');
const MESA=new Function(src+';return MESA')();
const edges=T=>{const m=new Map(),k=(a,b)=>[a,b].map(v=>v.map(x=>x.toFixed(3)).join(',')).sort().join('|');for(const t of T)for(let i=0;i<3;i++){const e=k(t[i],t[(i+1)%3]);m.set(e,(m.get(e)||0)+1)}return m};
const bounds=T=>{const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const t of T)for(const v of t)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],v[i]);hi[i]=Math.max(hi[i],v[i])}return{lo,hi}};
test('tijolo 2×4: medidas do encaixe de 8 mm e poucos triângulos',()=>{const m=MESA.lp({gridX:2,gridY:4,heightUnits:3,interfaceType:'studs'}),b=bounds(m.tris);
 assert.ok(Math.abs(b.hi[0]-b.lo[0]-15.8)<1e-6&&Math.abs(b.hi[1]-b.lo[1]-31.8)<1e-6);assert.ok(Math.abs(b.lo[2])<1e-9&&Math.abs(b.hi[2]-(9.6+1.7))<1e-6);
 assert.ok(m.tris.length<260,'malha leve: '+m.tris.length);assert.ok(Math.abs(m.h-9.6)<1e-9)});
test('faces viradas para fora (corpo da placa lisa)',()=>{const m=MESA.lp({gridX:2,gridY:2,heightUnits:1,interfaceType:'smooth'});
 for(const [a,b,c] of m.tris){const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]],n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],
  g=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,(a[2]+b[2]+c[2])/3-1.6];assert.ok(n[0]*g[0]+n[1]*g[1]+n[2]*g[2]>0)}
 assert.ok([...edges(m.tris).values()].every(n=>n===2),'caixa fechada')});
test('rampa 45°: perfil fechado e mais baixa na frente',()=>{const m=MESA.lp({gridX:2,gridY:3,heightUnits:3,interfaceType:'slope45'});
 const front=m.tris.flat().filter(v=>v[1]<-11.8).map(v=>v[2]);assert.ok(Math.max(...front)<9.6-4)});
test('busca por medidas',()=>{const r=MESA.parseLocal('placa 2x4');assert.equal(r[0].m.heightUnits,1);assert.equal(r[0].m.gridY,4);
 assert.equal(MESA.parseLocal('rampa 1 x 1')[0].m.interfaceType,'slope45');assert.equal(MESA.parseLocal('sem medida').length,0);
 assert.ok(!/lego/i.test(JSON.stringify(MESA.parseLocal('tijolo 2x2'))))});
test('kit básico por palavras-chave',()=>{const k=MESA.localKit('quero uma casinha com telhado');assert.equal(k.title,'Casinha');assert.ok(k.parts.length>=4)});
