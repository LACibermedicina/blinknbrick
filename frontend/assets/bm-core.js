'use strict';
/* Núcleo compartilhado do BrickMaster: usado pelo desktop (index.html) e pela janela BrickMaster (apps/brickmaster.html).
   Guarda os projetos em localStorage['bm'] e define o formato de arquivo .BnBrick.
   Cada projeto leva `upd` (última alteração, ms) e cada exclusão deixa uma lápide em localStorage['bm.del'] ({id: ms}):
   é o que a sincronização com a nuvem (sync.js) usa para juntar as alterações de vários aparelhos. */
const BM=(()=>{
const KEY='bm',DEL='bm.del',MAGIC='BnBrick',EXT='.bnbrick',MAXFILE=2e6,MAXBRICKS=1500;
const COL=[['Vermelho','#d01012'],['Azul','#0055bf'],['Amarelo','#f2cd37'],['Verde','#237841'],['Preto','#1b2a34'],['Branco','#f2f3f2'],['Cinza','#9ba19d'],['Marrom','#6b3f1f'],['Laranja','#fe8a18']];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const B=(w,l,t,x,y,z,c)=>({w,l,t,x,y,z,c,n:''});
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

/* ---------- armazenamento ---------- */
const list=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a:[]}catch{return[]}};
const write=a=>{try{localStorage.setItem(KEY,JSON.stringify(a));return true}catch{return false}};
const get=id=>list().find(p=>p.id==id);
function add(p,meta={}){const a=list();p={...p,id:uid(),upd:Date.now(),...(meta.imp?{imp:true,from:meta.from||''}:{})};a.push(p);return write(a)?p:null}
function rename(id,name){const a=list(),p=a.find(x=>x.id==id);if(!p)return false;p.name=cleanName(name)||p.name;p.upd=Date.now();return write(a)}
function tombs(){try{const d=JSON.parse(localStorage.getItem(DEL)||'{}');return d&&typeof d==='object'&&!Array.isArray(d)?d:{}}catch{return{}}}
function remove(id){const d=tombs();d[id]=Date.now();try{localStorage.setItem(DEL,JSON.stringify(d))}catch{}return write(list().filter(p=>p.id!=id))}

/* ---------- formato .BnBrick (JSON com cabeçalho) ---------- */
const cleanName=s=>String(s??'').replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,40);
const int=(v,lo,hi,d)=>{v=Math.round(+v);return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d};
function clean(p){ // nunca confia em dados de fora (arquivo ou amigo): reconstrói só campos conhecidos
 if(!p||typeof p!=='object'||!Array.isArray(p.bricks))throw new Error('Arquivo não é um projeto BnBrick válido.');
 if(p.bricks.length>MAXBRICKS)throw new Error('Projeto grande demais.');
 // t: 'b' tijolo, 'p' placa, 'c' peça customizada do Estúdio Paramétrico (cp = id da peça, hp = altura em placas, cn = nome)
 const bricks=p.bricks.filter(b=>b&&typeof b==='object').map(b=>{const t=b.t==='p'?'p':b.t==='c'&&int(b.cp,0,1e9,0)>0?'c':'b',o={w:int(b.w,1,16,1),l:int(b.l,1,16,1),t,x:int(b.x,0,999,0),y:int(b.y,0,9999,0),z:int(b.z,0,999,0),c:int(b.c,0,COL.length-1,0),n:String(b.n??'').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,300)};
  if(t==='c')Object.assign(o,{w:int(b.w,1,40,1),l:int(b.l,1,40,1),cp:int(b.cp,1,1e9,1),hp:int(b.hp,1,60,3),cn:String(b.cn??'Peça custom').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,60)});return o});
 const emo=Array.from(String(p.emo??'')).slice(0,2).join('')||'🧱';
 return{name:cleanName(p.name)||'Projeto importado',desc:String(p.desc??'').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,300),emo,bricks}}
function serialize(p){return JSON.stringify({format:MAGIC,version:1,app:'blinknbrick',created:new Date().toISOString(),project:clean(p)},null,1)}
function parse(text){let o;try{o=JSON.parse(text)}catch{throw new Error('Arquivo não é um projeto BnBrick válido.')}
 if(!o||o.format!==MAGIC||typeof o.version!=='number'||o.version>1)throw new Error('Arquivo não é um projeto BnBrick válido (ou é de uma versão mais nova).');return clean(o.project)}
const fileName=p=>(norm(p.name||'projeto').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'projeto')+EXT;
function download(text,name,type='application/json'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
function exportProject(id){const p=get(id);if(!p)return false;download(serialize(p),fileName(p));return true}
async function importFile(file,meta){if(file.size>MAXFILE)throw new Error('Arquivo grande demais (máx. 2 MB).');
 if(!file.name.toLowerCase().endsWith(EXT))throw new Error('Escolha um arquivo '+EXT+' gerado pelo blinknbrick.');
 const p=add(parse(await file.text()),{imp:true,...meta});if(!p)throw new Error('Sem espaço no navegador para salvar o projeto.');return p}
function pickFile(){return new Promise(res=>{const i=document.createElement('input');i.type='file';i.accept=EXT;i.onchange=()=>res(i.files[0]||null);i.addEventListener('cancel',()=>res(null));i.click()})}

/* ---------- gerador de figura base ---------- */
function gen(d){const s=norm(d),a=[];let e='🧱',n='Figura livre';
 if(/casa|castelo|house/.test(s)){e='🏠';n='Casinha';a.push(B(8,8,'p',0,0,0,3));for(let k=0;k<3;k++){const y=1+3*k,c=k==1?5:2;a.push(B(4,1,'b',1,y,1,c),B(1,4,'b',5,y,1,c),B(4,1,'b',2,y,5,c),B(1,4,'b',1,y,2,c))}a.push(B(7,7,'p',0,10,0,0),B(5,5,'p',1,11,1,0),B(3,3,'p',2,12,2,0),B(1,1,'b',3,13,3,2))}
 else if(/carro|car|auto/.test(s)){e='🚗';n='Carrinho';[[-1,1],[4,1],[-1,5],[4,5]].forEach(q=>a.push(B(1,2,'b',q[0]+1,0,q[1],4)));a.push(B(4,8,'p',1,3,0,6),B(4,8,'b',1,4,0,0),B(4,3,'b',1,7,2,1),B(4,3,'p',1,10,2,0),B(1,1,'p',1,7,0,2),B(1,1,'p',4,7,0,2))}
 else if(/robo|robot|personagem|boneco/.test(s)){e='🤖';n='Robozinho';a.push(B(2,2,'b',1,0,1,6),B(2,2,'b',3,0,1,6),B(4,2,'p',1,3,1,4),B(4,2,'b',1,4,1,1),B(4,2,'b',1,7,1,1),B(1,2,'b',0,4,1,6),B(1,2,'b',5,4,1,6),B(2,2,'b',2,10,1,2),B(1,1,'p',2,13,1,0),B(1,1,'p',3,13,1,0),B(1,1,'b',2,14,1,0))}
 else if(/arvore|tree|planta/.test(s)){e='🌳';n='Árvore';for(let k=0;k<3;k++)a.push(B(2,2,'b',2,3*k,2,7));a.push(B(6,6,'p',0,9,0,3),B(4,4,'p',1,10,1,3),B(2,2,'b',2,11,2,3))}
 else if(/torre|tower|predio/.test(s)){e='🗼';n='Torre colorida';for(let k=0;k<8;k++)a.push(B(2,2,'b',0,3*k,0,k%9));a.push(B(1,1,'p',0,24,0,2))}
 else{a.push(B(6,6,'b',0,0,0,1),B(4,4,'b',1,3,1,2),B(2,2,'b',2,6,2,0),B(1,1,'p',2,9,2,5))}
 return{name:n,desc:String(d||'').slice(0,300),emo:e,bricks:a}}
const create=d=>add(gen(d));

/* ---------- grafo de dependência dos passos (SOMENTE LEITURA: ilustra, não edita) ----------
   Cada peça do projeto é um passo. Um passo depende de outro quando a peça dele se apoia em cima da peça do outro
   (base de uma ficha encostando na face de cima, com área de sobreposição). Colunas = rodadas de montagem. */
const topY=b=>b.y+(b.t==='b'?3:b.t==='c'?b.hp:1),pieceName=b=>b.t==='c'?'🧩 '+b.cn:(b.t==='b'?'Tijolo ':'Placa ')+Math.min(b.w,b.l)+'x'+Math.max(b.w,b.l);
const GCAP=400,mean=(l,row)=>l.reduce((s,i)=>s+row[i],0)/(l.length||1);
function graphModel(all){
 const bs=all.slice(0,GCAP),n=bs.length,E=[],up=bs.map(()=>[]),dn=bs.map(()=>[]);
 for(let j=0;j<n;j++){const b=bs[j];if(!b.y)continue;for(let i=0;i<n;i++){const a=bs[i];
  if(i!==j&&b.y===topY(a)&&a.x<b.x+b.w&&b.x<a.x+a.w&&a.z<b.z+b.l&&b.z<a.z+a.l){E.push([i,j]);up[j].push(i);dn[i].push(j)}}}
 const lv=bs.map(()=>0);[...bs.keys()].sort((a,b)=>bs[a].y-bs[b].y||a-b).forEach(j=>up[j].forEach(i=>{lv[j]=Math.max(lv[j],lv[i]+1)}));
 const cols=[],row=[];lv.forEach((l,i)=>(cols[l]=cols[l]||[]).push(i));
 cols.forEach((c,l)=>{if(l)c.sort((a,b)=>mean(up[a],row)-mean(up[b],row)||a-b);c.forEach((i,r)=>{row[i]=r})});
 return{bs,total:all.length,E,up,dn,lv,cols,row,bad:E.filter(e=>e[0]>e[1])}}
const GCSS=`.bg{color:var(--ink,#1d2b3a);font-size:13px}.bg p{margin:4px 0}.bgh{font-size:12px;color:var(--mut,#5b6b7c)}.bgw{color:#c0392b;font-weight:700}
.bgs{overflow:auto;max-height:min(60vh,520px);border:1px solid var(--bd,#c2d4ee);border-radius:10px;background:var(--bg,#dcebff)}.bgs svg{display:block}
.bg .e{fill:none;stroke:var(--mut,#5b6b7c);stroke-width:1.6;opacity:.85}.bg .e.bad{stroke:#c0392b;stroke-dasharray:5 4;stroke-width:2}
.bg .ma{fill:var(--mut,#5b6b7c)}.bg .mb{fill:#c0392b}
.bg .n{cursor:pointer;outline:0}.bg .n rect{stroke:#0005;stroke-width:1.5}.bg .n.fl rect{stroke:var(--ink,#1d2b3a);stroke-dasharray:4 3}
.bg .n.cur rect{stroke:#ff5a5f;stroke-width:3.5}.bg .n.sel rect,.bg .n:focus-visible rect{stroke:#ffd400;stroke-width:3.5}
.bg .dim{opacity:.14}.bg text{pointer-events:none;font:700 11px "Trebuchet MS",system-ui,sans-serif}.bg .t2{font-weight:400;font-size:10px}.bg .hd{fill:var(--mut,#5b6b7c);font-size:10px}
.bgi{min-height:1.4em;font-weight:700}`;
let gid=0;
const NW=104,NH=34,GX=46,GY=8,PD=12,HD=16,lst=a=>a.length?a.map(i=>i+1).join(', '):'—';
function graphView(el,p,o={}){
 const bs=p&&Array.isArray(p.bricks)?p.bricks:[];
 if(!bs.length){el.innerHTML='<p style="color:var(--mut)">Este projeto ainda não tem passos.</p>';return}
 if(el.__pid!==p.id){el.__sel=null;el.__pid=p.id}
 const g=graphModel(bs),id='bg'+(++gid),pos=i=>[PD+g.lv[i]*(NW+GX),PD+HD+g.row[i]*(NH+GY)],nc=g.cols.length,
  W=PD*2+nc*NW+(nc-1)*GX,Hh=PD*2+HD+Math.max(...g.cols.map(c=>c.length))*(NH+GY)-GY,old=el.querySelector('.bgs'),sc=old&&[old.scrollLeft,old.scrollTop];
 const ed=g.E.map(([i,j])=>{const [x1,y1]=pos(i),[x2,y2]=pos(j),a=x1+NW,b=y1+NH/2,c=y2+NH/2,m=(a+x2)/2,bad=i>j;
  return`<path class="e${bad?' bad':''}" data-a="${i}" data-b="${j}" d="M${a},${b} C${m},${b} ${m},${c} ${x2-2},${c}" marker-end="url(#${id}${bad?'b':'a'})"/>`}).join('');
 const nd=g.bs.map((b,i)=>{const [x,y]=pos(i),c=COL[b.c][1],r=[1,3,5].map(k=>parseInt(c.slice(k,k+2),16)),fg=(r[0]*299+r[1]*587+r[2]*114)/1000>150?'#1d2b3a':'#fff';
  return`<g class="n${b.y&&!g.up[i].length?' fl':''}${o.cur===i?' cur':''}" data-i="${i}" transform="translate(${x},${y})" tabindex="0" role="button" aria-label="Passo ${i+1}, ${pieceName(b)}"><rect width="${NW}" height="${NH}" rx="9" fill="${c}"/><text x="8" y="14" fill="${fg}">Passo ${i+1}</text><text class="t2" x="8" y="27" fill="${fg}">${pieceName(b)}</text></g>`}).join('');
 const hd=g.cols.map((_,l)=>`<text class="hd" x="${PD+l*(NW+GX)}" y="${PD+8}">R${l+1}</text>`).join('');
 el.innerHTML=`<div class="bg"><style>${GCSS}</style>
 <p><b class="no-tr">${g.bs.length}</b> passos · <b class="no-tr">${g.E.length}</b> dependências · <b class="no-tr">${nc}</b> rodadas de montagem</p>
 ${g.total>g.bs.length?`<p class="bgh">Mostrando os <b class="no-tr">${g.bs.length}</b> primeiros de <b class="no-tr">${g.total}</b> passos.</p>`:''}
 ${g.bad.length?`<p class="bgw">⚠ <b class="no-tr">${g.bad.length}</b> dependência(s) fora de ordem (setas vermelhas): o passo se apoia numa peça que só é montada depois dele.</p>`:''}
 <div class="bgs"><svg class="no-tr" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Grafo de dependência dos passos de montagem"><defs>
  <marker id="${id}a" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="7" refY="4" orient="auto"><path class="ma" d="M0,0 L8,4 L0,8z"/></marker>
  <marker id="${id}b" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="7" refY="4" orient="auto"><path class="mb" d="M0,0 L8,4 L0,8z"/></marker></defs>${hd}${ed}${nd}</svg></div>
 <p class="bgi no-tr" aria-live="polite"></p>
 <p class="bgh">Cada seta vai da peça de baixo para a peça que se apoia nela: a de baixo precisa estar montada antes. Passos da mesma coluna (R1, R2…) não dependem um do outro. Contorno tracejado: peça sem apoio direto embaixo. Clique numa peça para destacar o que ela exige (⬅) e o que ela libera (➡).</p></div>`;
 const root=el.firstElementChild,paint=()=>{const s=el.__sel,rel=new Set();
  if(s!=null){const walk=(i,adj)=>{for(const k of adj[i])if(!rel.has(k)){rel.add(k);walk(k,adj)}};rel.add(s);walk(s,g.up);walk(s,g.dn)}
  root.querySelectorAll('.n').forEach(n=>{const i=+n.dataset.i;n.classList.toggle('dim',s!=null&&!rel.has(i));n.classList.toggle('sel',i===s)});
  root.querySelectorAll('.e').forEach(e=>e.classList.toggle('dim',s!=null&&!(rel.has(+e.dataset.a)&&rel.has(+e.dataset.b))));
  root.querySelector('.bgi').textContent=s==null?'':`Passo ${s+1} · ${pieceName(g.bs[s])} · ⬅ ${lst(g.up[s])} · ➡ ${lst(g.dn[s])}`};
 const pick=n=>{const i=n?+n.dataset.i:null;el.__sel=i!==null&&i!==el.__sel?i:null;paint()};
 root.addEventListener('click',e=>pick(e.target.closest('.n')));
 root.addEventListener('keydown',e=>{const n=e.target.closest&&e.target.closest('.n');if(n&&(e.key==='Enter'||e.key===' ')){e.preventDefault();pick(n)}});
 paint();if(sc){const n=el.querySelector('.bgs');n.scrollLeft=sc[0];n.scrollTop=sc[1]}}

/* ---------- lista de peças, STL e ZIP (sem dependências: servem ao BrickMaster e à Comunidade) ---------- */
const CAT=new Set('b1x1 b1x2 b1x3 b1x4 b2x2 b2x3 b2x4 b2x6 p1x1 p1x2 p1x4 p2x2 p2x4 p2x6'.split(' '));
const partKey=b=>b.t==='c'?'c'+b.cp:b.t+Math.min(b.w,b.l)+'x'+Math.max(b.w,b.l);
const keyDims=k=>{const [a,b]=k.slice(1).split('x');return[+a,+b]};
const CNAME={};// nomes das peças customizadas vistas no projeto (cp → nome)
const partName=k=>k[0]==='c'?'🧩 '+(CNAME[k.slice(1)]||'Peça custom #'+k.slice(1)):(k[0]==='b'?'Tijolo ':'Placa ')+k.slice(1);
const fileSafe=k=>k[0]==='c'?'Custom_'+k.slice(1):(k[0]==='b'?'Tijolo_':'Placa_')+k.slice(1);
function parts(p){const m=new Map();for(const b of p.bricks){const k=partKey(b);let e=m.get(k);
 if(b.t==='c')CNAME[b.cp]=b.cn;
 if(!e){e={key:k,t:b.t,w:Math.min(b.w,b.l),l:Math.max(b.w,b.l),n:0,cols:{},cat:CAT.has(k),...(b.t==='c'?{cp:b.cp,cn:b.cn,custom:true}:{})};m.set(k,e)}e.n++;e.cols[b.c]=(e.cols[b.c]||0)+1}
 return[...m.values()].sort((a,b)=>a.t.localeCompare(b.t)||a.w-b.w||a.l-b.l)}
const PITCH=8,HB=9.6,HP=3.2,SR=2.4,SH=1.7,SEG=32;
// triângulos [[x,y,z]×3] em mm, Z para cima, centrado em X/Y; tol = folga por lado (encaixe por fricção); hollow = parede 1,5 mm e topo 1 mm
/* STL de um bloco: usa o Bloco Paramétrico Customizado (mesh.js) quando carregado — estrutura própria para impressão 3D
   (folga, chanfro de base, nervuras de retenção). Abaixo, geometria simples de reserva (maciça ou só paredes). */
function stlTris(w,l,t,tol=.1,hollow=false){if(typeof MESH!=='undefined'&&MESH.block)return MESH.build('block',{gx:int(w,1,16,1),gy:int(l,1,16,1),hu:t==='b'?3:1,clr:Math.max(.05,+tol||0),hollow});
 w=int(w,1,16,1);l=int(l,1,16,1);tol=Math.min(.5,Math.max(0,+tol||0));
 const h=t==='b'?HB:HP,W=w*PITCH-2*tol,L=l*PITCH-2*tol,T=[],q=(a,b,c,d)=>T.push([a,b,c],[a,c,d]);
 const box=(x0,x1,y0,y1,z0,z1)=>{const a=[x0,y0,z0],b=[x1,y0,z0],c=[x1,y1,z0],d=[x0,y1,z0],e=[x0,y0,z1],f=[x1,y0,z1],g=[x1,y1,z1],k=[x0,y1,z1];
  q(b,c,g,f);q(a,e,k,d);q(d,k,g,c);q(a,b,f,e);q(e,f,g,k);q(a,d,c,b)};
 const cyl=(cx,cz,y0,y1)=>{const P=[];for(let i=0;i<SEG;i++){const a=i/SEG*2*Math.PI;P.push([cx+SR*Math.cos(a),cz+SR*Math.sin(a)])}
  for(let i=0;i<SEG;i++){const p=P[i],n=P[(i+1)%SEG],p0=[p[0],y0,p[1]],p1=[n[0],y0,n[1]],p2=[n[0],y1,n[1]],p3=[p[0],y1,p[1]];
   T.push([p0,p3,p2],[p0,p2,p1],[[cx,y1,cz],p2,p3],[[cx,y0,cz],p0,p1])}};
 if(hollow){const th=1.5,tt=1,e=.1,hh=h-tt+e;box(-W/2,W/2,h-tt,h,-L/2,L/2);box(-W/2,W/2,0,hh,-L/2,-L/2+th);box(-W/2,W/2,0,hh,L/2-th,L/2);
  box(-W/2,-W/2+th,0,hh,-L/2+th-e,L/2-th+e);box(W/2-th,W/2,0,hh,-L/2+th-e,L/2-th+e)}
 else box(-W/2,W/2,0,h,-L/2,L/2);
 for(let i=0;i<w;i++)for(let j=0;j<l;j++)cyl(i*PITCH+PITCH/2-w*PITCH/2,j*PITCH+PITCH/2-l*PITCH/2,h-.2,h+SH);
 return T.map(tr=>tr.map(([x,y,z])=>[x,-z,y]))}
const nrm=([a,b,c])=>{const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]],n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],m=Math.hypot(...n)||1;return n.map(x=>x/m)};
function stlAscii(T,name){const f=v=>v.map(n=>n.toFixed(4)).join(' ');let o='solid '+name+'\n';
 for(const t of T)o+=' facet normal '+f(nrm(t))+'\n  outer loop\n'+t.map(v=>'   vertex '+f(v)+'\n').join('')+'  endloop\n endfacet\n';return o+'endsolid '+name+'\n'}
function stlBin(T){const b=new ArrayBuffer(84+50*T.length),d=new DataView(b);new Uint8Array(b).set(new TextEncoder().encode('blinknbrick STL (mm)'));d.setUint32(80,T.length,true);let o=84;
 for(const t of T){[nrm(t),...t].forEach(v=>v.forEach(x=>{d.setFloat32(o,x,true);o+=4}));d.setUint16(o,0,true);o+=2}return new Uint8Array(b)}
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=u=>{let c=-1;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return(c^-1)>>>0};
function zip(files){const enc=new TextEncoder(),out=[],cen=[],d=new Date();let off=0;
 const dt=((d.getFullYear()-1980)<<9|(d.getMonth()+1)<<5|d.getDate())&0xffff,tm=(d.getHours()<<11|d.getMinutes()<<5|d.getSeconds()>>1)&0xffff;
 for(const f of files){const nm=enc.encode(f.name),crc=crc32(f.data),n=f.data.length,h=new DataView(new ArrayBuffer(30)),c=new DataView(new ArrayBuffer(46));
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,tm,true);h.setUint16(12,dt,true);h.setUint32(14,crc,true);h.setUint32(18,n,true);h.setUint32(22,n,true);h.setUint16(26,nm.length,true);
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,tm,true);c.setUint16(14,dt,true);c.setUint32(16,crc,true);c.setUint32(20,n,true);c.setUint32(24,n,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
  out.push(new Uint8Array(h.buffer),nm,f.data);cen.push(new Uint8Array(c.buffer),nm);off+=30+nm.length+n}
 const cs=cen.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);
 return new Blob([...out,...cen,new Uint8Array(e.buffer)],{type:'application/zip'})}
// um .stl (binário) por tipo de peça do projeto + LEIA-ME; o=>{tol,hollow,onlyCustom}
function stlZip(p,o={}){const tol=Math.min(.5,Math.max(0,+o.tol??.1)),enc=new TextEncoder(),all=parts(p).filter(x=>!o.onlyCustom||!x.cat),
  CM=o.custom||{},ps=all.filter(x=>!x.custom),cs=all.filter(x=>x.custom&&Array.isArray(CM[x.cp])&&CM[x.cp].length),falta=all.filter(x=>x.custom&&!cs.includes(x));
 // blocos: gerados aqui (motor paramétrico); peças custom: malha completa do Estúdio Paramétrico, como foi criada
 const files=[...ps.map(x=>({name:fileSafe(x.key)+'.stl',data:stlBin(stlTris(x.w,x.l,x.t,tol,!!o.hollow))})),
  ...cs.map(x=>({name:fileSafe(x.key)+'_'+String(x.cn||'').normalize('NFD').replace(/[^\w-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40)+'.stl',data:stlBin(CM[x.cp])}))];
 const rd=`blinknbrick - pecas em STL do projeto "${p.name}"\n\nUnidade: mm. Z para cima. Bloco Parametrico Customizado (Sistema de Encaixe Padrao 8mm). Folga: ${tol} mm por lado; chanfro de base contra pe de elefante${o.hollow?'; pecas ocas com nervuras de retencao proprias':'; pecas macicas'}.\n\n`+
  ps.map(x=>`${fileSafe(x.key)}.stl  -  precisa de ${x.n} unidade(s)${x.cat?' (peca do acervo padrao)':' (peca customizada)'}`).join('\n')+
  (cs.length?'\n\nPecas customizadas do Estudio Parametrico (malha original do autor; a folga acima nao se aplica):\n'+cs.map(x=>`${files.find(f=>f.name.startsWith(fileSafe(x.key)+'_')).name}  -  "${x.cn}", precisa de ${x.n} unidade(s)`).join('\n'):'')+
  (falta.length?'\n\nNao incluidas (sem acesso a peca ou removida pelo autor): '+falta.map(x=>`"${x.cn}"`).join(', '):'')+
  '\n\nValide no fatiador (Cura/PrusaSlicer) e teste o encaixe: a folga ideal depende da sua impressora.\nGeometria gerada por codigo parametrico proprio a partir das medidas funcionais de encaixe (passo 8 mm, pino 4,8 mm, altura 3,2 mm).\nVoce e o unico responsavel pela originalidade de textos, logotipos e formas que inserir.\n';
 return zip([...files,{name:'LEIA-ME.txt',data:enc.encode(rd)}])}

/* ---------- prévia isométrica em SVG (vale para qualquer projeto, sem WebGL) ---------- */
function iso(p,o={}){const bs=(p&&p.bricks||[]).slice(0,600).map(b=>({...b,h:b.t==='b'?3:b.t==='c'?b.hp:1})).sort((a,b)=>a.y-b.y||(a.x+a.w+a.z+a.l)-(b.x+b.w+b.z+b.l));
 if(!bs.length)return'';const K=10,PX=(x,y,z)=>[(x-z)*.866*K,((x+z)*.5-y*.4)*K],studs=bs.length<=250;
 const shade=(hx,f)=>'#'+[1,3,5].map(i=>Math.round(parseInt(hx.slice(i,i+2),16)*f).toString(16).padStart(2,'0')).join('');
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,s='';const pt=a=>{for(const[x,y]of a){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}return a.map(q=>q[0].toFixed(1)+','+q[1].toFixed(1)).join(' ')};
 for(const b of bs){const c=COL[b.c][1],ax=b.x,bx=b.x+b.w,az=b.z,bz=b.z+b.l,ay=b.y,by=b.y+b.h;
  s+=`<polygon points="${pt([PX(ax,ay,bz),PX(bx,ay,bz),PX(bx,by,bz),PX(ax,by,bz)])}" fill="${shade(c,.8)}"/><polygon points="${pt([PX(bx,ay,az),PX(bx,ay,bz),PX(bx,by,bz),PX(bx,by,az)])}" fill="${shade(c,.62)}"/><polygon points="${pt([PX(ax,by,az),PX(bx,by,az),PX(bx,by,bz),PX(ax,by,bz)])}" fill="${c}"/>`;
  if(studs)for(let i=0;i<b.w;i++)for(let j=0;j<b.l;j++){const[cx,cy]=PX(b.x+i+.5,by,b.z+j+.5);s+=`<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(.27*K*1.2).toFixed(1)}" ry="${(.27*K*.7).toFixed(1)}" fill="${shade(c,.92)}" stroke="${shade(c,.7)}" stroke-width=".6"/>`}}
 const pd=6;return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0-pd).toFixed(1)} ${(y0-pd).toFixed(1)} ${(x1-x0+2*pd).toFixed(1)} ${(y1-y0+2*pd).toFixed(1)}" role="img" aria-label="${esc(o.label||('Prévia 3D de '+(p.name||'projeto')))}">${s}</svg>`}

/* ---------- textos de ajuda e fontes ---------- */
const HELP=`<h2>❓ Como usar o BrickMaster</h2><ol><li><b>Desktop</b>: os ícones <b>Novo projeto</b>, <b>Importar</b>, <b>Como usar</b> e <b>Fontes</b> ficam no fundo, junto com cada projeto criado (com a etiqueta <i>Projeto</i>). Arraste para organizar.</li><li><b>Abrir</b>: dê <b>duplo clique</b> (ou toque) no ícone de um projeto, ou clique em <b>BrickMaster</b> no dock.</li><li><b>Menu do projeto</b>: clique com o <b>botão direito</b> (ou segure sem mover) para <b>Abrir</b>, <b>Editar nome</b>, <b>Enviar para amigo</b>, <b>Baixar (.BnBrick)</b> ou <b>Eliminar</b>.</li><li><b>Importar</b>: escolha um arquivo <b>.BnBrick</b> (ou arraste-o para o desktop). Ele entra como um novo projeto com a etiqueta <i>Importado</i>.</li><li><b>Com o projeto aberto</b> aparecem as ferramentas de edição: <b>🪜 Passos</b> (toque num passo para vê-lo encaixar; ▲ ▼ 🗑 reordenam/apagam), <b>🧩 Peças</b> (acervo ou medidas novas; fora do acervo fica <span class="badge">laranja</span>), <b>🛠️ Peça custom</b> (tolerância/oca e <b>Gerar STL</b>), <b>📐 Técnico</b>, <b>🕸️ Grafo</b> (ilustra quais passos dependem de quais; só leitura), <b>🎬 Animação 3D</b> e <b>📘 Manual</b>.</li><li>Arraste no 3D para girar e use a roda para zoom.</li></ol>`;
const SRC=`<h2>📚 Bibliografia e fontes</h2><ul><li><b>Sistema de Encaixe Padrão 8mm</b> (medidas funcionais de domínio público): passo de pino 8 mm; altura de placa 3,2 mm e de tijolo 9,6 mm; pino Ø4,8 mm × 1,7 mm.</li><li><b>Rebrickable</b>: catálogo de referência para o Planejamento Virtual (nenhuma geometria de peça comercial é usada).</li><li><b>Formato STL ASCII</b>: especificação 3D Systems (facet normal / outer loop / vertex).</li><li><b>Impressão FDM</b>: folga típica de 0,1–0,2 mm por lado para encaixe por fricção; calibre no seu equipamento.</li><li><b>three.js r128</b>: renderização 3D.</li></ul><p style="color:var(--mut)">Este app funciona offline com um acervo embutido de 14 blocos básicos. As peças para impressão são Blocos Paramétricos Customizados gerados por código próprio (estrutura interna e chanfros para impressão 3D), compatíveis com o Sistema de Encaixe Padrão 8mm. Ferramenta independente, sem afiliação a fabricantes de brinquedos.</p>`;

return{tombs,write,graphView,graphModel,parts,partKey,keyDims,partName,fileSafe,CAT,stlTris,stlAscii,stlBin,stlZip,zip,iso,COL,B,esc,int,uid,list,get,add,rename,remove,gen,create,clean,serialize,parse,download,exportProject,importFile,pickFile,fileName,cleanName,EXT,HELP,SRC}})();
