'use strict';
/* ✏️ Desenhar peça custom: o usuário pinta o contorno da peça na grade de pivôs (8 mm), escolhe altura e topo, vê a
   prévia 3D e salva no Estúdio. A geometria é a do tipo "shape" em mesh.js (estrutura própria, folga e chanfro).
   Aberto pelo ➕ da caixa 🧩 na Mesa de Montagem, pela bandeja de peças custom, pelo seletor do BrickMaster e pelo Estúdio.
   SKETCH.open({params, name, onSaved(part)}) — onSaved recebe {id, name, kind:'shape'}. */
const SKETCH=(()=>{
const HEIGHTS=[[1,'Placa (3,2 mm)'],[2,'2 placas (6,4 mm)'],[3,'Tijolo (9,6 mm)'],[6,'Tijolo duplo (19,2 mm)']];
const MODELS={'L':['100','100','111'],'T':['111','010','010'],'Cruz':['010','111','010'],'U':['101','101','111'],'Anel':['111','101','111'],'Escada':['100','110','011'],'Retângulo 2×4':['11','11','11','11']};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function open(o={}){
 if(!LS.get('token'))return toast('Entre na sua conta (🔐) para criar peças customizadas.');
 const N=16,grid=[...Array(N)].map(()=>Array(N).fill(0)),hist=[];let tool='paint',T=[],v3=null,tm=0;
 const P=MESH.cleanParams('shape',o.params||{cells:['11','11']});
 // desenho inicial no canto de baixo à esquerda da grade (fileira 0 = frente da peça, embaixo na tela)
 P.cells.forEach((r,y)=>[...r].forEach((c,x)=>{if(c==='1'&&y<N&&x<N)grid[N-1-y-2][x+2]=1}));
 const m=P3.modal(`<h2>✏️ Desenhar peça custom</h2>
  <p class="hint">Pinte na grade as casas da peça: cada casa é um pivô do Sistema de Encaixe Padrão 8mm. Clique e arraste para pintar;
  clique numa casa pintada (ou use o botão direito) para apagar. A peça precisa ser inteiriça: casas soltas ficam de fora.</p>
  <div class="sk">
   <div><canvas class="skg" width="384" height="384" aria-label="Grade de desenho da peça"></canvas>
    <div class="bar"><button class="b k" data-sk="paint" aria-pressed="true">✏️ Pintar</button><button class="b g" data-sk="erase" aria-pressed="false">🧽 Apagar</button>
     <button class="b g" data-sk="undo">↶ Desfazer</button><button class="b g" data-sk="clear">🗑 Limpar</button></div>
    <div class="bar"><span class="hint">Modelos:</span>${Object.keys(MODELS).map(k=>`<button class="b g" data-skm="${esc(k)}">${esc(k)}</button>`).join('')}</div></div>
   <div><canvas class="skv" style="width:100%;height:230px;border-radius:12px"></canvas><p class="hint sk-i"></p>
    <div class="frm2"><label>Altura<select class="sk-h">${HEIGHTS.map(([v,l])=>`<option value="${v}"${v===P.hu?' selected':''}>${l}</option>`).join('')}</select></label>
     <label>Topo<select class="sk-t"><option value="studs"${P.iface==='studs'?' selected':''}>Com pivôs</option><option value="smooth"${P.iface==='smooth'?' selected':''}>Liso</option></select></label>
     <label>Folga no contorno (mm)<input class="sk-c" type="number" min=".05" max=".3" step=".01" value="${P.clr}"></label>
     <label>Nome<input class="sk-n" maxlength="60" value="${esc(o.name||'Peça desenhada')}"></label></div>
    <label>Quem vê<select class="sk-v"><option value="private">🔒 Só eu (e o impressor dos meus pedidos)</option><option value="public">🌐 Compartilhar no catálogo público</option></select></label>
    <div class="bar"><button class="b k" data-sk="save">💾 Salvar peça</button><button class="b g" data-sk="stl">⬇️ STL</button></div><p class="hint sk-m" role="status"></p></div>
  </div>`);
 const el=m.el,g=$('.skg',el),cx=g.getContext('2d'),C=g.width/N,msg=t=>{$('.sk-m',el).textContent=t};
 // células ligadas à maior região (as outras aparecem em vermelho e ficam de fora)
 function params(){const rows=[];for(let y=0;y<N;y++)rows.push(grid[N-1-y].map(v=>v?'1':'0').join(''));
  return MESH.cleanParams('shape',{cells:rows,hu:+$('.sk-h',el).value,iface:$('.sk-t',el).value,clr:+$('.sk-c',el).value})}
 function kept(){const on=[];grid.forEach((r,ry)=>r.forEach((v,x)=>v&&on.push([x,ry])));const k=s=>s.join(','),S=new Set(on.map(k)),seen=new Set();let best=new Set();
  for(const c of on){if(seen.has(k(c)))continue;const comp=new Set([k(c)]),st=[c];seen.add(k(c));
   while(st.length){const [a,b]=st.pop();for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const q=[a+dx,b+dy];if(S.has(k(q))&&!seen.has(k(q))){seen.add(k(q));comp.add(k(q));st.push(q)}}}
   if(comp.size>best.size)best=comp}return best}
 function draw(){const K=kept();cx.clearRect(0,0,g.width,g.height);cx.fillStyle='#f4f7fb';cx.fillRect(0,0,g.width,g.height);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const on=grid[y][x],ok=K.has(x+','+y);
   cx.fillStyle=on?(ok?'#ff8c1a':'#f5b7b1'):'#ffffff';cx.fillRect(x*C+1,y*C+1,C-2,C-2);
   cx.beginPath();cx.arc(x*C+C/2,y*C+C/2,C*.3,0,7);cx.fillStyle=on?(ok?'#ffb366':'#fadbd8'):'#e8edf3';cx.fill()}
  cx.strokeStyle='#c9d3df';cx.lineWidth=1;cx.strokeRect(.5,.5,g.width-1,g.height-1);
  cx.fillStyle='#8a97a8';cx.font='11px Inter,sans-serif';cx.fillText('frente ↓',4,g.height-4)}
 function update(){draw();clearTimeout(tm);tm=setTimeout(()=>{const p=params();T=MESH.build('shape',p);const i=P3.info(T),n=p.cells.join('').split('1').length-1,loose=grid.flat().filter(Boolean).length-n;
  v3?v3.set(T):(v3=V3D.mount($('.skv',el),T,{color:'#ff8c1a'}));
  $('.sk-i',el).textContent=`📏 ${i.size.map(v=>v.toFixed(1)).join(' × ')} mm · ${n} pivô(s) · ⚖️ ≈ ${i.grams.toFixed(1)} g de PLA${loose>0?` · ⚠ ${loose} casa(s) solta(s) ficam de fora`:''}`},120)}
 const cell=e=>{const r=g.getBoundingClientRect(),x=Math.floor((e.clientX-r.left)/r.width*N),y=Math.floor((e.clientY-r.top)/r.height*N);return x>=0&&y>=0&&x<N&&y<N?[x,y]:null};
 let paint=null;g.style.touchAction='none';
 g.onpointerdown=e=>{const c=cell(e);if(!c)return;g.setPointerCapture(e.pointerId);hist.push(grid.map(r=>[...r]));if(hist.length>60)hist.shift();
  paint=e.button===2||tool==='erase'||grid[c[1]][c[0]]?0:1;grid[c[1]][c[0]]=paint;update()};
 g.onpointermove=e=>{if(paint==null)return;const c=cell(e);if(c&&grid[c[1]][c[0]]!==paint){grid[c[1]][c[0]]=paint;update()}};
 g.onpointerup=g.onpointercancel=()=>{paint=null};g.oncontextmenu=e=>e.preventDefault();
 el.addEventListener('input',e=>{if(e.target.closest('.sk-h,.sk-t,.sk-c'))update()});
 el.addEventListener('click',async e=>{const b=e.target.closest('[data-sk],[data-skm]');if(!b)return;const d=b.dataset;
  if(d.skm){hist.push(grid.map(r=>[...r]));grid.forEach(r=>r.fill(0));MODELS[d.skm].forEach((row,ry)=>[...row].forEach((c,x)=>{if(c==='1')grid[N-MODELS[d.skm].length-2+ry][x+2]=1}));return update()}
  if(d.sk==='paint'||d.sk==='erase'){tool=d.sk;$$('[data-sk=paint],[data-sk=erase]',el).forEach(x=>{const on=x.dataset.sk===tool;x.setAttribute('aria-pressed',on);x.className='b '+(on?'k':'g')});return}
  if(d.sk==='undo'){const h=hist.pop();if(h)h.forEach((r,y)=>grid[y]=r);return update()}
  if(d.sk==='clear'){hist.push(grid.map(r=>[...r]));grid.forEach(r=>r.fill(0));return update()}
  if(d.sk==='stl'){if(!kept().size)return msg('Pinte pelo menos uma casa.');return P3.saveSTL(MESH.build('shape',params()),$('.sk-n',el).value||'peca-desenhada')}
  if(d.sk==='save'){if(!kept().size)return msg('Pinte pelo menos uma casa.');b.disabled=true;msg('Salvando…');
   try{const vis=$('.sk-v',el).value;if(vis==='public'&&!await UGC.ok('publicar'))return msg('');
    const p=params(),T2=MESH.build('shape',p),i=P3.info(T2),name=($('.sk-n',el).value.trim()||'Peça desenhada').slice(0,60);
    const r=await api('/api/parts',{method:'POST',body:JSON.stringify({name,descr:`Desenhada na grade de pivôs (${p.cells.join('').split('1').length-1} pivôs).`,kind:'shape',params:p,
     preview:V3D.thumb(T2,160,'#c8c2b4'),size_mm:i.size,grams:i.grams,visibility:vis})});
    toast('Peça desenhada salva!');m.close();o.onSaved&&o.onSaved({id:r.id,name,kind:'shape'})}
   catch(x){msg('⚠ '+ERR.msg(x))}finally{b.isConnected&&(b.disabled=false)}}});
 const old=el.__close;el.__close=()=>{v3&&v3.destroy();old&&old()};
 update();return m}
return{open,MODELS}})();
window.SKETCH=SKETCH;
