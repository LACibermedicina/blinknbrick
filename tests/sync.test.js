// node --test tests/ — testa a junção (merge) da sincronização com a nuvem, sem navegador.
const test=require('node:test'),assert=require('node:assert/strict');
const {merge}=require('../frontend/assets/sync.js');
const NOW=1_800_000_000_000,ids=r=>r.items.map(i=>i.id);

test('une itens dos dois lados mantendo a ordem local',()=>{
 const r=merge({items:[{id:'b',upd:1},{id:'a',upd:1}],del:{}},{items:[{id:'a',upd:1},{id:'c',upd:1}],del:{}},NOW);
 assert.deepEqual(ids(r),['b','a','c'])});

test('vence a alteração mais recente; empate fica com o local',()=>{
 const r=merge({items:[{id:'a',upd:5,n:'local'},{id:'b',upd:9,n:'local'},{id:'c',upd:3,n:'local'}],del:{}},
  {items:[{id:'a',upd:7,n:'nuvem'},{id:'b',upd:2,n:'nuvem'},{id:'c',upd:3,n:'nuvem'}],del:{}},NOW);
 assert.deepEqual(r.items.map(i=>i.n),['nuvem','local','local'])});

test('exclusão vence versões iguais ou mais antigas, mas não uma edição posterior',()=>{
 const t=NOW-1000,r=merge({items:[{id:'a',upd:t-5},{id:'b',upd:t+5},{id:'c',upd:t}],del:{}},{items:[],del:{a:t,b:t,c:t}},NOW);
 assert.deepEqual(ids(r),['b']);assert.deepEqual(r.del,{a:t,b:t,c:t})});

test('ids numéricos e texto são o mesmo item (agenda usa números)',()=>{
 const r=merge({items:[{id:123,upd:NOW-9}],del:{}},{items:[],del:{'123':NOW-5}},NOW);assert.equal(r.items.length,0)});

test('lápides antigas (90+ dias) são descartadas; a mais recente de cada lado prevalece',()=>{
 const old=NOW-91*864e5,r=merge({items:[],del:{x:old,y:NOW-50}},{items:[],del:{y:NOW-1}},NOW);
 assert.deepEqual(r.del,{y:NOW-1})});

test('ignora lixo vindo da nuvem',()=>{
 const r=merge({items:[{id:'a'}],del:{}},{items:[null,1,'x',{nome:'sem id'},{id:'b',upd:'abc'}],del:'ruim'},NOW);
 assert.deepEqual(ids(r),['a','b'])});

test('lado ausente não quebra (primeira sincronização)',()=>{
 assert.deepEqual(ids(merge({items:[{id:'a'}],del:{}},null,NOW)),['a'])});
