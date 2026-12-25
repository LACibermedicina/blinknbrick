// node --test: personagem paramétrico (proporções próprias, malha fechada, cores por triângulo, sem pele amarela clássica).
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../frontend/assets/mesh.js');
test('malha fechada em todos os estilos e opções',()=>{for(const style of ['curto','comprido','coque','cacheado','careca'])for(const ex of [{},{glasses:true,beard:true,cap:true},{base:false},{h:30},{h:120}]){
 const T=M.build('figure',{style,...ex});assert.equal(M.openEdges(T),0,style+JSON.stringify(ex));assert.equal(T.hex.length,T.length)}});
test('altura segue o parâmetro e a cabeça é grande (proporção própria)',()=>{const T=M.build('figure',{h:88,base:false}),b=M.bounds(T);
 assert.ok(Math.abs(b.hi[2]-b.lo[2]-88*39/44)<.5,'altura '+(b.hi[2]-b.lo[2]));const head=T.filter((t,i)=>T.hex[i]===M.cleanFigure({}).skin&&t.every(v=>v[2]>20.4*2));assert.ok(head.length>0)});
test('pele amarela clássica vira tom natural; cores inválidas caem no padrão',()=>{assert.notEqual(M.skinOf('#f5cd2f'),'#f5cd2f');assert.equal(M.skinOf('#8d5524'),'#8d5524');
 const p=M.cleanFigure({top:'red',style:'moicano',foto:'data:x'});assert.match(p.top,/^#[0-9a-f]{6}$/);assert.equal(p.style,'curto');assert.equal(p.foto,undefined)});
test('base de encaixe 2×2 opcional',()=>{const a=M.bounds(M.build('figure',{base:true})),b=M.bounds(M.build('figure',{base:false}));assert.ok(a.hi[2]-b.hi[2]>3)});
