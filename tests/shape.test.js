// node --test: ✏️ peça desenhada na grade de pivôs (malha fechada, recorte da região ligada, pivôs e retenção própria).
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../frontend/assets/mesh.js');
test('formatos desenhados geram malha fechada com a medida da grade menos a folga',()=>{
 for(const cells of [['1'],['1111'],['100','100','111'],['010','111','010'],['111','101','111'],['11','11']]){const p=M.cleanParams('shape',{cells}),T=M.build('shape',p),b=M.bounds(T);
  assert.equal(M.openEdges(T),0,cells.join('/'));assert.ok(Math.abs(b.size[0]-(cells[0].length*8-2*p.clr))<.01);assert.ok(Math.abs(b.size[2]-(9.6+1.7))<.01)}});
test('só a maior região ligada vira peça, recortada ao seu tamanho',()=>{const p=M.cleanParams('shape',{cells:['0000','0110','0010','0000','1000']});
 assert.deepEqual(p.cells,['11','01'])});
test('desenho vazio vira 2×2; topo liso não tem pivôs; placa é mais baixa',()=>{assert.deepEqual(M.cleanParams('shape',{cells:[]}).cells,['11','11']);
 const s=M.build('shape',{cells:['11'],iface:'smooth',hu:1}),b=M.bounds(s);assert.ok(Math.abs(b.size[2]-3.2)<.01)});
test('anel tem furo no meio (sem pivô nem teto na casa vazia)',()=>{const T=M.build('shape',{cells:['111','101','111'],hu:3});
 const mid=T.filter(t=>t.every(v=>v[0]>9&&v[0]<15&&v[1]>9&&v[1]<15));assert.equal(mid.length,0)});
