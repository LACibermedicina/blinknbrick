// node --test: o .zip de STL do BrickMaster inclui as peças custom (malha completa do Estúdio) e os projetos as guardam.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
global.localStorage={getItem:()=>null,setItem(){}};
const BM=new Function(fs.readFileSync(__dirname+'/../frontend/assets/bm-core.js','utf8')+';return BM')();
const names=z=>{const u=new Uint8Array(z),out=[];for(let i=0;i+30<u.length;i++)if(u[i]===0x50&&u[i+1]===0x4b&&u[i+2]===1&&u[i+3]===2){const n=u[i+28]|u[i+29]<<8;out.push(Buffer.from(u.slice(i+46,i+46+n)).toString())}return out};
const tri=[[[0,0,0],[10,0,0],[0,10,0]],[[0,0,0],[0,10,0],[0,0,10]]];
const proj=BM.clean({name:'Casa com personagem',bricks:[{w:2,l:4,t:'b',x:0,y:0,z:0,c:1},{w:2,l:2,t:'c',cp:42,hp:13,cn:'Ana em bloquinho',x:0,y:3,z:0,c:0},{w:1,l:1,t:'c',cp:7,hp:2,cn:'Sumiu',x:5,y:0,z:5,c:0}]});
test('projeto guarda a peça custom',()=>{const c=proj.bricks[1];assert.equal(c.t,'c');assert.equal(c.cp,42);assert.equal(c.hp,13);assert.equal(c.cn,'Ana em bloquinho')});
test('zip inclui blocos e customizadas com malha; avisa as que faltam',async()=>{const z=BM.stlZip(proj,{custom:{42:tri}}),n=names(await z.arrayBuffer()),txt=Buffer.from(await z.arrayBuffer()).toString('latin1');
 assert.ok(n.some(x=>/^Tijolo_2x4\.stl$/.test(x)),n.join());assert.ok(n.some(x=>/^Custom_42_Ana_em_bloquinho\.stl$/.test(x)),n.join());assert.ok(!n.some(x=>x.startsWith('Custom_7')));assert.ok(n.includes('LEIA-ME.txt'));assert.match(txt,/Nao incluidas[^\n]*Sumiu/)});
test('só customizadas (fora do acervo) também leva as peças do Estúdio',async()=>{const n=names(await BM.stlZip(proj,{onlyCustom:true,custom:{42:tri,7:tri}}).arrayBuffer());assert.ok(n.some(x=>x.startsWith('Custom_42'))&&n.some(x=>x.startsWith('Custom_7')))});
