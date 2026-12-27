// node --test: peças articuladas (malhas fechadas, furos e pinos, pose por articulação, rotinas e vínculo grupo/peças).
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../frontend/assets/mesh.js'),A=require('../frontend/assets/joint.js');
for(const model of ['boneco','robo'])test(`${model}: peças separadas e pinos fechados, com furos`,()=>{const R=A.rig({model}),P=A.parts({model});
 assert.equal(P.length,R.segs.length+R.pins.length);
 for(const q of P)assert.equal(M.openEdges(q.tris),0,q.name);
 R.segs.forEach((g,i)=>assert.ok(Math.abs(M.volume(P[i].tris))<Math.abs(M.volume(g.T)),'furo em '+g.id));
 assert.equal(M.openEdges(A.plate({model})),0)});
test('MESH.build usa a pose salva e cores por triângulo',()=>{const a=M.build('articulated',{model:'robo',pose:{}}),b=M.build('articulated',{model:'robo',pose:{giro:90}});
 assert.equal(a.length,b.length);assert.equal(a.hex.length,a.length);assert.ok(M.bounds(b).hi[1]>M.bounds(a).hi[1]+30)});
test('ângulos respeitam os limites de cada articulação',()=>{const p=A.clean({model:'robo',pose:{cotovelo:999,garraA:-50,x:3}});assert.deepEqual(p.pose,{cotovelo:135,garraA:-8})});
test('girar uma articulação move só ela e as peças presas a ela',()=>{const R=A.rig({model:'boneco'}),a=A.posed(R,{}),b=A.posed(R,{bracoD:90}),moved=new Set();
 a.forEach((t,i)=>{if(Math.abs(t[0][1]-b[i][0][1])+Math.abs(t[0][2]-b[i][0][2])>1e-6)moved.add(R.segs[a.seg[i]].id)});assert.deepEqual([...moved],['bracoD'])});
test('rotina interpola entre quadros e só move as peças vinculadas',()=>{const m=A.cleanMotion('robo',{name:'x',target:['giro'],keys:[{t:0,a:{giro:0,ombro:0}},{t:2,a:{giro:90,ombro:60}}]});
 assert.equal(A.sample(m,1).giro,45);const v=A.mix([m],1,{ombro:10});assert.equal(v.giro,45);assert.equal(v.ombro,10);
 const all={...m,target:'all'};assert.equal(A.mix([all],2,{}).ombro,60);
 const lp={...m,loop:true};assert.equal(A.mix([lp],3,{}).giro,45);assert.ok(A.done([m],2.1)&&!A.done([lp],99))});
test('rotinas de exemplo são válidas e limpas',()=>{for(const model of ['boneco','robo']){const p=A.clean({model,motions:A.presets(model)});assert.equal(p.motions.length,3);
 for(const m of p.motions)assert.ok(A.dur(m)>0)}
 const p=A.clean({model:'boneco',motions:[{name:'<b>oi</b>',target:['nada'],keys:[{t:-3,a:{cabeca:30}},{t:500,a:{zz:1}}]}]});
 assert.equal(p.motions[0].name,'boi/b');assert.equal(p.motions[0].target,'all');assert.equal(p.motions[0].keys.length,1);assert.equal(p.motions[0].keys[0].t,0)});
