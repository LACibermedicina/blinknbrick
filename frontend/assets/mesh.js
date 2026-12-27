'use strict';
/* Geometria das peças customizadas (Peças 3D): tudo roda no navegador, sem dependências.
   Malhas = lista de triângulos [[x,y,z]×3] em mm, Z para cima (mesmo formato de BM.stlBin/BM.zip).
   Todas as malhas são fechadas (cada aresta é usada por exatamente dois triângulos, em sentidos opostos),
   o que os fatiadores (Cura, PrusaSlicer, Bambu Studio) esperam. Testes em tests/mesh.test.js.

   Tipos de peça (part.kind) e parâmetros (part.params):
   plate      {w,d,h,r,holes:[{x,y,d}]}   placa/chapa com cantos arredondados e furos (desenho técnico)
   cylinder   {d,h}                        cilindro maciço
   tube       {d,di,h}                     bucha / espaçador
   block      {gx,gy,hu,iface,clr,foot,hollow}  Bloco Paramétrico Customizado (modelo neutro; ver block())
   brick      {w,l,t:'b'|'p',tol,hollow}   legado: convertido em block
   relief     {w,base,depth,invert}+img    foto em relevo (claro = alto)
   litho      {w,tmin,tmax}+img            litofania (contraluz: escuro = grosso)
   cartoon    {w,base,step,outline}+img    foto cartunizada: cada cor vira um degrau (troca de filamento por altura)
   silhouette {w,h}+img                    contorno recortado e extrudado
   slope_window {tol,ridge,lip,winw,winl,frame,depth,shift}  acervo: telhado 2×2 oco com janela na rampa
   hinge_plate  {tol,clear}                acervo: placa 1×2 + 2×2 com dobradiça impressa já montada
   figure     {h,cores,style,…}            personagem (cores e estilo de uma foto)
   articulated {model,h,clr,cores,pose,motions}  peça articulada com rotinas de movimento (joint.js)
   (img = imagem já processada e pequena, guardada como PNG junto da peça) */
const MESH=(()=>{
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const num=(v,lo,hi,d)=>{v=+v;return Number.isFinite(v)?clamp(v,lo,hi):d};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
const dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
// triângulo com a face para fora: inverte a ordem se a normal não aponta para n
function tri(T,a,b,c,n){const k=cross(sub(b,a),sub(c,a));if(dot(k,n)<0)T.push([a,c,b]);else T.push([a,b,c])}
function quad(T,a,b,c,d,n){tri(T,a,b,c,n);tri(T,a,c,d,n)}

/* ---------- máscara 2D extrudada (silhueta, placa com furos, cores do cartoon) ----------
   mask: Uint8Array W×H (linha 0 = topo da imagem), cell = mm por pixel, sólido entre z0 e z1.
   Topo e fundo são faixas por linha (runs) trianguladas em "zíper" incluindo os pontos de quebra das linhas vizinhas,
   para não haver vértices em T: a malha fica fechada mesmo juntando pixels. */
function runsOf(mask,W,H){const R=[];for(let j=0;j<H;j++){const r=[];let i=0;
 while(i<W){if(mask[j*W+i]){const s=i;while(i<W&&mask[j*W+i])i++;r.push([s,i])}else i++}R.push(r)}return R}
function extrudeMask(mask,W,H,cell,z0,z1,T=[]){
 const R=runsOf(mask,W,H),X=i=>i*cell,Y=j=>(H-j)*cell; // y cresce para cima
 const breaks=(row,a,b)=>{const s=new Set([a,b]);if(row)for(const [p,q] of row){if(p>a&&p<b)s.add(p);if(q>a&&q<b)s.add(q)}return[...s].sort((x,y)=>x-y)};
 const zip=(A,B,yt,yb,z,up)=>{const n=[0,0,up?1:-1];let i=0,j=0;
  while(i<A.length-1||j<B.length-1){if(j>=B.length-1||(i<A.length-1&&A[i+1]<=B[j+1])){tri(T,[X(A[i]),yt,z],[X(B[j]),yb,z],[X(A[i+1]),yt,z],n);i++}
   else{tri(T,[X(A[i]),yt,z],[X(B[j]),yb,z],[X(B[j+1]),yb,z],n);j++}}};
 // trechos de [a,b] não cobertos pelas faixas da linha vizinha (paredes horizontais)
 const exposed=(row,a,b)=>{const out=[];let x=a;for(const [p,q] of (row||[])){if(q<=x||p>=b)continue;if(p>x)out.push([x,p]);x=Math.max(x,q)}if(x<b)out.push([x,b]);return out};
 for(let j=0;j<H;j++){const yt=Y(j),yb=Y(j+1);
  for(const [a,b] of R[j]){const A=breaks(R[j-1],a,b),B=breaks(R[j+1],a,b);
   zip(A,B,yt,yb,z1,true);zip(A,B,yt,yb,z0,false);
   for(const [p,q] of exposed(R[j-1],a,b))quad(T,[X(p),yt,z0],[X(q),yt,z0],[X(q),yt,z1],[X(p),yt,z1],[0,1,0]);
   for(const [p,q] of exposed(R[j+1],a,b))quad(T,[X(p),yb,z0],[X(q),yb,z0],[X(q),yb,z1],[X(p),yb,z1],[0,-1,0]);
   quad(T,[X(a),yb,z0],[X(a),yt,z0],[X(a),yt,z1],[X(a),yb,z1],[-1,0,0]);
   quad(T,[X(b),yb,z0],[X(b),yt,z0],[X(b),yt,z1],[X(b),yb,z1],[1,0,0])}}
 return T}

/* ---------- campo de alturas (relevo, litofania, cartoon) ----------
   Z: Float32Array nx×ny de alturas (> 0) nos vértices; fundo plano em z=0; paredes no contorno. */
function heightfield(Z,nx,ny,cell,T=[]){
 const X=i=>i*cell,Y=j=>(ny-1-j)*cell,top=(i,j)=>[X(i),Y(j),Z[j*nx+i]],bot=(i,j)=>[X(i),Y(j),0];
 for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const a=top(i,j),b=top(i+1,j),c=top(i+1,j+1),d=top(i,j+1);
  // diagonal que acompanha melhor a superfície
  if(Math.abs(a[2]-c[2])<Math.abs(b[2]-d[2])){tri(T,a,d,c,[0,0,1]);tri(T,a,c,b,[0,0,1])}else{tri(T,a,d,b,[0,0,1]);tri(T,b,d,c,[0,0,1])}}
 const per=[];for(let i=0;i<nx-1;i++)per.push([i,0]);for(let j=0;j<ny-1;j++)per.push([nx-1,j]);for(let i=nx-1;i>0;i--)per.push([i,ny-1]);for(let j=ny-1;j>0;j--)per.push([0,j]);
 const cx=X(nx-1)/2,cy=Y(0)/2,ctr=[cx,cy,0];
 for(let k=0;k<per.length;k++){const p=per[k],q=per[(k+1)%per.length],pt=top(...p),qt=top(...q),pb=bot(...p),qb=bot(...q);
  const n=[(pb[0]+qb[0])/2-cx,(pb[1]+qb[1])/2-cy,0];quad(T,pb,qb,qt,pt,n);tri(T,ctr,pb,qb,[0,0,-1])}
 return T}

/* ---------- sólidos de revolução ---------- */
function ring(r,z,seg){const P=[];for(let i=0;i<seg;i++){const a=i/seg*2*Math.PI;P.push([r*Math.cos(a),r*Math.sin(a),z])}return P}
function cylinder(d,h,seg=96,T=[]){const r=d/2,B=ring(r,0,seg),U=ring(r,h,seg);
 for(let i=0;i<seg;i++){const k=(i+1)%seg,n=[B[i][0]+B[k][0],B[i][1]+B[k][1],0];quad(T,B[i],B[k],U[k],U[i],n);tri(T,[0,0,h],U[i],U[k],[0,0,1]);tri(T,[0,0,0],B[i],B[k],[0,0,-1])}return T}
function tube(d,di,h,seg=96,T=[]){const Bo=ring(d/2,0,seg),Uo=ring(d/2,h,seg),Bi=ring(di/2,0,seg),Ui=ring(di/2,h,seg);
 for(let i=0;i<seg;i++){const k=(i+1)%seg,n=[Bo[i][0]+Bo[k][0],Bo[i][1]+Bo[k][1],0],m=[-n[0],-n[1],0];
  quad(T,Bo[i],Bo[k],Uo[k],Uo[i],n);quad(T,Bi[i],Bi[k],Ui[k],Ui[i],m);quad(T,Ui[i],Ui[k],Uo[k],Uo[i],[0,0,1]);quad(T,Bi[i],Bi[k],Bo[k],Bo[i],[0,0,-1])}return T}

/* ---------- placa do desenho técnico: retângulo com cantos arredondados menos furos ---------- */
function plateMask(p){const w=p.w,d=p.d,cell=clamp(Math.max(w,d)/500,.05,.5),W=Math.max(1,Math.round(w/cell)),H=Math.max(1,Math.round(d/cell)),
  cw=w/W,ch=d/H,r=Math.min(p.r||0,w/2,d/2),m=new Uint8Array(W*H);
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){const x=(i+.5)*cw,y=d-(j+.5)*ch;let ok=true;
  if(r>0){const qx=x<r?r:x>w-r?w-r:x,qy=y<r?r:y>d-r?d-r:y;if((x-qx)**2+(y-qy)**2>r*r)ok=false}
  if(ok)for(const o of p.holes)if((x-o.x)**2+(y-o.y)**2<(o.d/2)**2){ok=false;break}
  m[j*W+i]=ok?1:0}
 return{m,W,H,cell:cw,ch}}

/* ---------- normalização de parâmetros (nunca confia no que veio de fora) ---------- */
function cleanParams(kind,p){p=p&&typeof p==='object'?p:{};
 switch(kind){
  case 'plate':{const w=num(p.w,1,400,40),d=num(p.d,1,400,20);
   return{w,d,h:num(p.h,.4,100,3),r:num(p.r,0,Math.min(w,d)/2,0),
    holes:(Array.isArray(p.holes)?p.holes:[]).slice(0,64).map(o=>({x:num(o&&o.x,0,w,w/2),y:num(o&&o.y,0,d,d/2),d:num(o&&o.d,.5,Math.min(w,d),3)}))}}
  case 'cylinder':return{d:num(p.d,1,400,20),h:num(p.h,.4,400,10)};
  case 'tube':{const d=num(p.d,1.2,400,20);return{d,di:num(p.di,.4,d-.8,Math.min(d-.8,d/2)),h:num(p.h,.4,400,10)}}
  case 'block':return{gx:Math.round(num(p.gx??p.gridX,1,16,2)),gy:Math.round(num(p.gy??p.gridY,1,16,4)),hu:Math.round(num(p.hu??p.heightUnits,1,12,3)),
   iface:['studs','smooth','slope45'].includes(p.iface??p.interfaceType)?(p.iface??p.interfaceType):'studs',clr:num(p.clr,.05,.3,.12),foot:num(p.foot,0,.8,.4),hollow:p.hollow!==false};
  case 'shape':return cleanShape(p);
  case 'brick':return{w:Math.round(num(p.w,1,16,2)),l:Math.round(num(p.l,1,16,4)),t:p.t==='p'?'p':'b',tol:num(p.tol,0,.5,.1),hollow:!!p.hollow};
  case 'relief':return{w:num(p.w,10,300,80),base:num(p.base,.6,20,2),depth:num(p.depth,.2,30,3),invert:!!p.invert};
  case 'litho':{const tmin=num(p.tmin,.4,5,.8);return{w:num(p.w,10,300,100),tmin,tmax:num(p.tmax,tmin+.2,10,3.2)}}
  case 'cartoon':return{w:num(p.w,10,300,80),base:num(p.base,.4,10,1.2),step:num(p.step,.2,5,.6),outline:!!p.outline};
  case 'silhouette':return{w:num(p.w,10,300,60),h:num(p.h,.4,50,3)};
  case 'slope_window':return{tol:num(p.tol,0,.3,.1),ridge:num(p.ridge,1.5,6,3),lip:num(p.lip,1.2,4,2.4),winw:num(p.winw,4,11,9),winl:num(p.winl,3,9,6.5),
   frame:num(p.frame,.4,2,1.2),depth:num(p.depth,.4,.9,.6),shift:num(p.shift,-2,2,0)};
  case 'hinge_plate':return{tol:num(p.tol,0,.3,.1),clear:num(p.clear,.2,.6,.35)};
  case 'stl':return{};
  case 'figure':return cleanFigure(p);
  case 'articulated':return artLib().clean(p);
  default:throw new Error('Tipo de peça desconhecido')}}
/* ---------- personagem (proporções próprias do blinknbrick: cabeça grande com antena, corpo e pernas curtos) ----------
   Só cores e opções de estilo; nada de foto, rosto ou medidas da pessoa. */
const HAIR=['curto','comprido','coque','cacheado','careca'],HEX=/^#[0-9a-f]{6}$/i;
const hexOr=(v,d)=>HEX.test(String(v||''))?String(v).toLowerCase():d;
// a pele amarela clássica de bonecos de montar não é usada: cores muito perto dela viram um tom de pele natural
function skinOf(v){const h=hexOr(v,'#e0ac8a'),n=parseInt(h.slice(1),16),r=n>>16&255,g=n>>8&255,b=n&255;
 return(r>200&&g>170&&b<90&&Math.abs(r-g)<70)?'#e8b98f':h}
function cleanFigure(p){return{h:num(p.h,30,120,44),skin:skinOf(p.skin),hair:hexOr(p.hair,'#3b2a1e'),top:hexOr(p.top,'#2d7ff9'),bottom:hexOr(p.bottom,'#2c3e50'),
 shoes:hexOr(p.shoes,'#222222'),accent:hexOr(p.accent,'#ff8c1a'),style:HAIR.includes(p.style)?p.style:'curto',glasses:!!p.glasses,beard:!!p.beard,cap:!!p.cap,base:p.base!==false}}
// regiões coloridas: [cor, lista de sólidos convexos fechados]. Não há união por CSG (sólidos sobrepostos são fechados um a um,
// e os fatiadores os unem na impressão): malha sem arestas abertas e geração rápida
function figureRegions(p){const s=p.h/44,B=p.base?3.2:0,box=(x0,y0,z0,x1,y1,z1)=>CSG.box(x0*s,y0*s,B+z0*s,x1*s,y1*s,B+z1*s),
  cz=(x,y,z0,z1,r,seg=24)=>CSG.cylZ(x*s,y*s,B+z0*s,B+z1*s,r*s,seg),cy=(x,z,y0,y1,r,seg=20)=>CSG.cylY(x*s,B+z*s,y0*s,y1*s,r*s,seg),
  oct=(w,d,z0,z1,c)=>(c=Math.min(c,(z1-z0)/2-.05,w/2-.05),CSG.prismXZ([[-w/2+c,z0],[w/2-c,z0],[w/2,z0+c],[w/2,z1-c],[w/2-c,z1],[-w/2+c,z1],[-w/2,z1-c],[-w/2,z0+c]].map(([x,z])=>[x*s,B+z*s]),-d/2*s,d/2*s)),
  U=(...l)=>l.filter(Boolean),R=[];
 // pés, pernas, tronco com ombros, braços, mãos, pescoço, cabeça octogonal e antena (a marca do personagem)
 R.push([p.shoes,U(box(-5,-3.6,0,-.4,3,2.2),box(.4,-3.6,0,5,3,2.2))]);
 R.push([p.bottom,U(box(-4.6,-2.2,2,-.6,2.4,9.4),box(.6,-2.2,2,4.6,2.4,9.4),box(-5,-2.6,8.6,5,2.8,10.4))]);
 R.push([p.top,U(CSG.prismXZ([[-5,10],[5,10],[6.2,19],[-6.2,19]].map(([x,z])=>[x*s,B+z*s]),-3.1*s,3.3*s),box(-8.8,-1.6,11.4,-6,1.8,19),box(6,-1.6,11.4,8.8,1.8,19))]);
 R.push([p.skin,U(cz(-7.4,.1,9.8,11.6,1.6),cz(7.4,.1,9.8,11.6,1.6),cz(0,0,18.6,20.8,2.3),oct(15,13,20.4,33.4,3))]);
 R.push([p.accent,U(cz(0,0,33,37,.7,12),cz(0,0,36.6,39,1.7,16))]);
 // rosto: olhos e sorriso em relevo (frente = -Y)
 const face=[cy(-3.3,28,-7.1,-6.2,1.25),cy(3.3,28,-7.1,-6.2,1.25),box(-2.6,-6.9,23.6,2.6,-6.2,24.5)];
 if(p.glasses){face.push(box(-6.4,-7.4,26,-.9,-6.4,26.7),box(-6.4,-7.4,29.4,-.9,-6.4,30.1),box(-6.4,-7.4,26,-5.7,-6.4,30.1),box(-1.6,-7.4,26,-.9,-6.4,30.1),
  box(.9,-7.4,26,6.4,-6.4,26.7),box(.9,-7.4,29.4,6.4,-6.4,30.1),box(.9,-7.4,26,1.6,-6.4,30.1),box(5.7,-7.4,26,6.4,-6.4,30.1),box(-.9,-7.4,28.6,.9,-6.4,29.3))}
 R.push(['#1e1e24',U(...face)]);
 const hair=[];
 if(p.style!=='careca'){hair.push(oct(16,14,30.4,34.6,3.2),box(-7.9,.3,24.4,7.9,7.05,32.7));
  if(p.style==='comprido')hair.push(box(-8,1,15.2,8,7.4,26),box(-8.2,-4,19.4,-7.2,5,32),box(7.2,-4,19.4,8.2,5,32));
  if(p.style==='coque')hair.push(cy(0,32.6,6.8,10.4,3.2,20));
  if(p.style==='cacheado')for(const [x,y] of [[-5,-3],[0,-4],[5,-3],[-6,2],[0,1],[6,2],[-3,5],[3,5]])hair.push(cz(x,y,33.6,35.8,2.3,14))}
 if(p.beard)hair.push(box(-6,-7,20.6,6,-5.8,23.4),box(-6.6,-6.6,20.6,-5.4,1,27),box(5.4,-6.6,20.6,6.6,1,27));
 if(hair.length)R.push([p.hair,U(...hair)]);
 if(p.cap)R.push([p.accent,U(oct(16.4,14.4,32.4,36,3.4),box(-6.4,-12.6,32.4,6.4,-6,33.4))]);
 return R}
// cores por triângulo para as prévias e montagens; o STL é um sólido só (regiões unidas)
function figureColored(params){const p=cleanFigure(params),T=[],hex=[];
 if(p.base){const b=block(cleanParams('block',{gx:2,gy:2,hu:1,iface:'smooth'})),bb=bounds(b),dx=(bb.lo[0]+bb.hi[0])/2,dy=(bb.lo[1]+bb.hi[1])/2;
  for(const t of b){T.push(t.map(([x,y,z])=>[x-dx,y-dy,z]));hex.push(p.accent)}}
 for(const [c,ss] of figureRegions(p))for(const ps of ss)for(const t of toTris(ps)){T.push(t);hex.push(c)}
 T.hex=hex;return T}
// STL e prévia usam a mesma geometria; T.hex leva a cor de cada triângulo (o STL ignora)
function figure(params){return figureColored(params)}
// peças articuladas ficam em joint.js (carregado depois deste arquivo)
const artLib=()=>typeof ART!=='undefined'?ART:require('./joint.js');
const IMG_KINDS=new Set(['relief','litho','cartoon','silhouette']);

/* ---------- peça → triângulos. px = pixels já decodificados da imagem da peça ({width,height,data} RGBA) ---------- */
function build(kind,params,px){const p=cleanParams(kind,params);
 if(kind==='plate'){const {m,W,H,cell,ch}=plateMask(p),T=extrudeMask(m,W,H,cell,0,p.h);if(Math.abs(ch-cell)>1e-9){const s=ch/cell;T.forEach(t=>t.forEach(v=>{v[1]*=s}))}return T}
 if(kind==='cylinder')return cylinder(p.d,p.h);
 if(kind==='tube')return tube(p.d,p.di,p.h);
 if(kind==='slope_window')return toTris(slopeWindow(p));
 if(kind==='hinge_plate')return toTris(hingePlate(p));
 if(kind==='block')return block(p);
 if(kind==='shape')return shape(p);
 if(kind==='figure')return figure(p);
 if(kind==='articulated')return artLib().build(p);
 if(kind==='brick')return block(cleanParams('block',{gx:p.w,gy:p.l,hu:p.t==='b'?3:1,clr:Math.max(.05,p.tol),hollow:p.hollow}));
 if(!IMG_KINDS.has(kind))throw new Error('Esta peça não é gerada por parâmetros');
 if(!px||!px.width)throw new Error('Imagem da peça ausente');
 const {width:nx,height:ny,data}=px,cell=p.w/(nx-1),L=new Float32Array(nx*ny);
 for(let k=0;k<nx*ny;k++)L[k]=(.299*data[4*k]+.587*data[4*k+1]+.114*data[4*k+2])/255;
 if(kind==='silhouette'){const m=new Uint8Array(nx*ny);for(let k=0;k<m.length;k++)m[k]=data[4*k+3]>127&&L[k]<.5?1:0;return extrudeMask(m,nx,ny,p.w/nx,0,p.h)}
 const Z=new Float32Array(nx*ny);
 if(kind==='relief')for(let k=0;k<Z.length;k++)Z[k]=p.base+(p.invert?1-L[k]:L[k])*p.depth;
 if(kind==='litho')for(let k=0;k<Z.length;k++)Z[k]=p.tmin+(1-L[k])*(p.tmax-p.tmin);
 if(kind==='cartoon'){const lv=levelsOf(data,nx*ny);for(let k=0;k<Z.length;k++)Z[k]=p.base+lv.level[k]*p.step}
 return heightfield(Z,nx,ny,cell)}

/* níveis do cartoon: as cores da imagem ordenadas da mais escura (nível mais alto) para a mais clara */
function levelsOf(data,n){const cols=new Map();
 for(let k=0;k<n;k++){const key=(data[4*k]<<16)|(data[4*k+1]<<8)|data[4*k+2];cols.set(key,(cols.get(key)||0)+1)}
 const pal=[...cols.keys()].sort((a,b)=>lum(b)-lum(a)),idx=new Map(pal.map((c,i)=>[c,i])),level=new Uint8Array(n);
 for(let k=0;k<n;k++)level[k]=idx.get((data[4*k]<<16)|(data[4*k+1]<<8)|data[4*k+2]);
 return{pal,level}}
const lum=c=>.299*(c>>16&255)+.587*(c>>8&255)+.114*(c&255);

/* uma malha por cor do cartoon (impressão multicor/multimaterial): cada cor é um bloco da base até o seu degrau */
function cartoonLayers(params,px){const p=cleanParams('cartoon',params),{width:nx,height:ny,data}=px,lv=levelsOf(data,nx*ny),out=[];
 for(let c=0;c<lv.pal.length;c++){const m=new Uint8Array(nx*ny);let any=0;for(let k=0;k<m.length;k++)if(lv.level[k]===c){m[k]=1;any=1}
  if(any)out.push({color:'#'+lv.pal[c].toString(16).padStart(6,'0'),tris:extrudeMask(m,nx,ny,p.w/nx,0,p.base+c*p.step)})}
 return out}

/* ---------- processamento de foto (na criação; o resultado pequeno é o que fica guardado) ---------- */
function gray(px){const n=px.width*px.height,g=new Float32Array(n),d=px.data;for(let k=0;k<n;k++)g[k]=(.299*d[4*k]+.587*d[4*k+1]+.114*d[4*k+2])/255;return g}
function blur(g,w,h,r=1){const o=new Float32Array(g.length);for(let j=0;j<h;j++)for(let i=0;i<w;i++){let s=0,c=0;
 for(let b=-r;b<=r;b++)for(let a=-r;a<=r;a++){const x=i+a,y=j+b;if(x>=0&&y>=0&&x<w&&y<h){s+=g[y*w+x];c++}}o[j*w+i]=s/c}return o}
function otsu(g){const hist=new Array(256).fill(0);for(const v of g)hist[Math.min(255,Math.max(0,Math.round(v*255)))]++;
 let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];let sb=0,wb=0,best=0,th=127;const n=g.length;
 for(let i=0;i<256;i++){wb+=hist[i];if(!wb)continue;const wf=n-wb;if(!wf)break;sb+=i*hist[i];const mb=sb/wb,mf=(sum-sb)/wf,v=wb*wf*(mb-mf)**2;if(v>best){best=v;th=i}}
 return(th+.5)/255}
// remove manchas menores que minFrac da área (ruído da foto)
function despeckle(m,w,h,minFrac=.004){const seen=new Uint8Array(m.length),min=Math.max(4,m.length*minFrac),st=[];
 for(let s=0;s<m.length;s++){if(!m[s]||seen[s])continue;const comp=[];st.push(s);seen[s]=1;
  while(st.length){const k=st.pop();comp.push(k);const i=k%w,j=(k-i)/w;
   for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const x=i+a,y=j+b,q=y*w+x;if(x>=0&&y>=0&&x<w&&y<h&&m[q]&&!seen[q]){seen[q]=1;st.push(q)}}}
  if(comp.length<min)for(const k of comp)m[k]=0}return m}
function silhouette(px,o={}){const {width:w,height:h}=px,g=blur(gray(px),w,h,1),t=o.threshold??otsu(g),m=new Uint8Array(w*h);
 for(let k=0;k<m.length;k++){const dark=g[k]<t;m[k]=(o.invert?!dark:dark)?1:0}return despeckle(m,w,h)}
// k-means simples nas cores (k cores), sementes espalhadas pelo brilho
function kmeans(px,k){const n=px.width*px.height,d=px.data,g=gray(px),ord=[...Array(n).keys()].sort((a,b)=>g[a]-g[b]),C=[];
 for(let c=0;c<k;c++){const q=ord[Math.min(n-1,Math.floor((c+.5)/k*n))];C.push([d[4*q],d[4*q+1],d[4*q+2]])}
 const lab=new Uint8Array(n);
 for(let it=0;it<8;it++){const S=C.map(()=>[0,0,0,0]);
  for(let p=0;p<n;p++){let b=0,bd=1e9;for(let c=0;c<k;c++){const e=(d[4*p]-C[c][0])**2+(d[4*p+1]-C[c][1])**2+(d[4*p+2]-C[c][2])**2;if(e<bd){bd=e;b=c}}lab[p]=b;const s=S[b];s[0]+=d[4*p];s[1]+=d[4*p+1];s[2]+=d[4*p+2];s[3]++}
  S.forEach((s,c)=>{if(s[3])C[c]=[s[0]/s[3],s[1]/s[3],s[2]/s[3]]})}
 return{lab,C:C.map(c=>c.map(Math.round))}}
function modeFilter(lab,w,h,k){const o=new Uint8Array(lab.length),cnt=new Array(k);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){cnt.fill(0);for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const x=i+a,y=j+b;if(x>=0&&y>=0&&x<w&&y<h)cnt[lab[y*w+x]]++}
  let best=lab[j*w+i];for(let c=0;c<k;c++)if(cnt[c]>cnt[best])best=c;o[j*w+i]=best}return o}
/* cartunizar: suaviza, reduz a k cores, limpa e (opcional) contorna as bordas com a cor mais escura.
   Devolve pixels RGBA prontos (só k cores) — é essa imagem que vira a peça. */
function cartoonize(px,o={}){const k=clamp(Math.round(o.colors||4),2,8),{width:w,height:h}=px,d=px.data,sm={width:w,height:h,data:new Uint8ClampedArray(d.length)};
 for(let ch=0;ch<3;ch++){const g=new Float32Array(w*h);for(let p=0;p<w*h;p++)g[p]=d[4*p+ch];const b=blur(g,w,h,1);for(let p=0;p<w*h;p++)sm.data[4*p+ch]=b[p]}
 for(let p=0;p<w*h;p++)sm.data[4*p+3]=255;
 let {lab,C}=kmeans(sm,k);lab=modeFilter(modeFilter(lab,w,h,k),w,h,k);
 const dark=C.reduce((b,c,i)=>lum((c[0]<<16)|(c[1]<<8)|c[2])<lum((C[b][0]<<16)|(C[b][1]<<8)|C[b][2])?i:b,0);
 if(o.outline){const e=new Uint8Array(lab);for(let j=0;j<h;j++)for(let i=0;i<w;i++){const v=lab[j*w+i];if((i+1<w&&lab[j*w+i+1]!==v)||(j+1<h&&lab[(j+1)*w+i]!==v))e[j*w+i]=dark}lab=e}
 const out=new Uint8ClampedArray(w*h*4);for(let p=0;p<w*h;p++){const c=C[lab[p]];out[4*p]=c[0];out[4*p+1]=c[1];out[4*p+2]=c[2];out[4*p+3]=255}
 return{width:w,height:h,data:out}}


/* ---------- sólidos construtivos (CSG por árvore BSP, no estilo do csg.js de Evan Wallace) ----------
   Usado nas peças de fábrica do acervo (telhado com janela, dobradiça). Polígonos convexos {v:[[x,y,z]…], n, w}. */
const EPS=1e-5;
const nrm=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l)};
function poly(v){const n=nrm(cross(sub(v[1],v[0]),sub(v[2],v[0])));return{v,n,w:dot(n,v[0])}}
const flipP=p=>({v:[...p.v].reverse(),n:p.n.map(x=>-x),w:-p.w});
function split(pl,p,cf,cb,f,b){let t=0;const ty=p.v.map(v=>{const d=dot(pl.n,v)-pl.w,k=d<-EPS?2:d>EPS?1:0;t|=k;return k});
 if(t===0)(dot(pl.n,p.n)>0?cf:cb).push(p);else if(t===1)f.push(p);else if(t===2)b.push(p);
 else{const F=[],B=[];for(let i=0;i<p.v.length;i++){const j=(i+1)%p.v.length,ti=ty[i],tj=ty[j],vi=p.v[i],vj=p.v[j];
   if(ti!==2)F.push(vi);if(ti!==1)B.push(vi);
   if((ti|tj)===3){const u=(pl.w-dot(pl.n,vi))/dot(pl.n,sub(vj,vi)),v=[vi[0]+(vj[0]-vi[0])*u,vi[1]+(vj[1]-vi[1])*u,vi[2]+(vj[2]-vi[2])*u];F.push(v);B.push(v)}}
  if(F.length>=3)f.push({v:F,n:p.n,w:p.w});if(B.length>=3)b.push({v:B,n:p.n,w:p.w})}}
class Node{constructor(ps){this.pl=null;this.f=null;this.b=null;this.ps=[];if(ps)this.build(ps)}
 invert(){this.ps=this.ps.map(flipP);if(this.pl)this.pl={n:this.pl.n.map(x=>-x),w:-this.pl.w};this.f&&this.f.invert();this.b&&this.b.invert();[this.f,this.b]=[this.b,this.f]}
 clip(ps){if(!this.pl)return ps.slice();let f=[],b=[];for(const p of ps)split(this.pl,p,f,b,f,b);if(this.f)f=this.f.clip(f);b=this.b?this.b.clip(b):[];return f.concat(b)}
 clipTo(o){this.ps=o.clip(this.ps);this.f&&this.f.clipTo(o);this.b&&this.b.clipTo(o)}
 all(){let a=this.ps.slice();if(this.f)a=a.concat(this.f.all());if(this.b)a=a.concat(this.b.all());return a}
 build(ps){if(!ps.length)return;if(!this.pl)this.pl={n:ps[0].n,w:ps[0].w};const f=[],b=[];for(const p of ps)split(this.pl,p,this.ps,this.ps,f,b);
  if(f.length)(this.f||(this.f=new Node)).build(f);if(b.length)(this.b||(this.b=new Node)).build(b)}}
const CSG={
 union(a,b){const A=new Node(a),B=new Node(b);A.clipTo(B);B.clipTo(A);B.invert();B.clipTo(A);B.invert();A.build(B.all());return A.all()},
 sub(a,b){const A=new Node(a),B=new Node(b);A.invert();A.clipTo(B);B.clipTo(A);B.invert();B.clipTo(A);B.invert();A.build(B.all());A.invert();return A.all()},
 inter(a,b){const A=new Node(a),B=new Node(b);A.invert();B.clipTo(A);B.invert();A.clipTo(B);B.clipTo(A);A.build(B.all());A.invert();return A.all()},
 unionAll(list){return list.reduce((a,b)=>a?CSG.union(a,b):b,null)},
 // primitivas (faces para fora)
 box(x0,y0,z0,x1,y1,z1){const c=(i,j,k)=>[i?x1:x0,j?y1:y0,k?z1:z0];
  return[[c(0,0,0),c(0,0,1),c(0,1,1),c(0,1,0)],[c(1,0,0),c(1,1,0),c(1,1,1),c(1,0,1)],[c(0,0,0),c(1,0,0),c(1,0,1),c(0,0,1)],
   [c(0,1,0),c(0,1,1),c(1,1,1),c(1,1,0)],[c(0,0,0),c(0,1,0),c(1,1,0),c(1,0,0)],[c(0,0,1),c(1,0,1),c(1,1,1),c(0,1,1)]].map(poly)},
 cylZ(cx,cy,z0,z1,r,seg=48){const P=[],a=i=>i/seg*2*Math.PI;for(let i=0;i<seg;i++){const p=a(i),q=a(i+1);
   P.push(poly([[cx+r*Math.cos(p),cy+r*Math.sin(p),z0],[cx+r*Math.cos(q),cy+r*Math.sin(q),z0],[cx+r*Math.cos(q),cy+r*Math.sin(q),z1],[cx+r*Math.cos(p),cy+r*Math.sin(p),z1]]))}
  const ring=z=>[...Array(seg)].map((_,i)=>[cx+r*Math.cos(a(i)),cy+r*Math.sin(a(i)),z]);P.push(poly(ring(z1)),poly(ring(z0).reverse()));return P},
 // perfil convexo no plano XZ (pontos [x,z] em sentido anti-horário visto de -Y) extrudado de y0 a y1
 prismXZ(pts,y0,y1){const n=pts.length,P=[];let A=0;for(let i=0;i<n;i++){const [x1,z1]=pts[i],[x2,z2]=pts[(i+1)%n];A+=x1*z2-x2*z1}
  if(A<0)pts=[...pts].reverse();
  for(let i=0;i<n;i++){const [x1,z1]=pts[i],[x2,z2]=pts[(i+1)%n];P.push(poly([[x1,y0,z1],[x1,y1,z1],[x2,y1,z2],[x2,y0,z2]]))}
  P.push(poly(pts.map(([x,z])=>[x,y0,z])),poly([...pts].reverse().map(([x,z])=>[x,y1,z])));return P},
 move(ps,dx,dy,dz){return ps.map(p=>poly(p.v.map(([x,y,z])=>[x+dx,y+dy,z+dz])))},
 // rotação em torno do eixo Y passando por (px,pz)
 rotY(ps,ang,px,pz){const c=Math.cos(ang),s=Math.sin(ang);return ps.map(p=>poly(p.v.map(([x,y,z])=>{const u=x-px,w=z-pz;return[px+c*u+s*w,y,pz-s*u+c*w]})))}};
// cilindro ao longo de Y (eixo em x=cx, z=cz): (x,y,z)→(x,z,y) espelha, então cada polígono é invertido
CSG.cylY=(cx,cz,y0,y1,r,seg=48)=>CSG.cylZ(0,0,y0,y1,r,seg).map(p=>poly(p.v.map(([x,y,z])=>[cx+x,z,cz+y]).reverse()));

/* polígonos → triângulos sem vértices em T: solda vértices, insere nas arestas os vértices que caem sobre elas
   e triangula cada polígono (convexo) em leque a partir do centro. Resultado: malha fechada que os fatiadores aceitam limpa. */
function toTris(ps){const V=new Map(),W=new Map(),wc=1e-3,wk=(i,j,k)=>i+','+j+','+k;
 // solda vértices a menos de 0,3 µm (os cortes da BSP recalculam o mesmo ponto com pequenas diferenças)
 const snap=v=>{const c=v.map(x=>Math.floor(x/wc));for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let d=-1;d<=1;d++)for(const u of W.get(wk(c[0]+a,c[1]+b,c[2]+d))||[])
   if(Math.abs(u[0]-v[0])<3e-4&&Math.abs(u[1]-v[1])<3e-4&&Math.abs(u[2]-v[2])<3e-4)return u;
  const u=v.slice(),k=wk(...c);(W.get(k)||W.set(k,[]).get(k)).push(u);V.set(V.size,u);return u};
 const P=ps.map(p=>p.v.map(snap)).filter(v=>v.length>=3),G=new Map(),cs=1,gk=(i,j,k)=>i+','+j+','+k;
 for(const v of V.values()){const k=gk(...v.map(x=>Math.floor(x/cs)));(G.get(k)||G.set(k,[]).get(k)).push(v)}
 const onSeg=(a,b)=>{const lo=[0,1,2].map(i=>Math.floor((Math.min(a[i],b[i])-1e-3)/cs)),hi=[0,1,2].map(i=>Math.floor((Math.max(a[i],b[i])+1e-3)/cs)),d=sub(b,a),L2=dot(d,d),out=[];
  for(let i=lo[0];i<=hi[0];i++)for(let j=lo[1];j<=hi[1];j++)for(let k=lo[2];k<=hi[2];k++)for(const v of G.get(gk(i,j,k))||[]){if(v===a||v===b)continue;
   const w=sub(v,a),t=dot(w,d)/L2;if(t<=1e-6||t>=1-1e-6)continue;const c=cross(w,d);if(dot(c,c)/L2<1e-8)out.push([t,v])}
  return out.sort((x,y)=>x[0]-y[0]).map(x=>x[1])};
 const T=[];
 for(const v of P){const ring=[];for(let i=0;i<v.length;i++){ring.push(v[i]);ring.push(...onSeg(v[i],v[(i+1)%v.length]))}
  const n=poly(v).n;
  if(ring.length===3){T.push([ring[0],ring[1],ring[2]]);continue}
  const c=[0,1,2].map(a=>ring.reduce((s,q)=>s+q[a],0)/ring.length);
  for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],k=cross(sub(a,c),sub(b,c));if(dot(k,k)>1e-14)tri(T,c,a,b,n)}}
 return T}

/* ---------- Bloco Paramétrico Customizado (Sistema de Encaixe Padrão 8mm) ----------
   Entrada neutra, sem vínculo com código de peça: {gx, gy (pinos), hu (alturas de 3,2 mm), iface}.
   Só as medidas funcionais de encaixe são padrão (passo 8 mm, pino Ø4,8 × 1,7 mm, altura 3,2 mm por unidade);
   o resto é desenho próprio para manufatura aditiva:
   - folga configurável no contorno (clr) e chanfro na base contra o "pé de elefante" (foot);
   - teto da cavidade com chanfros de 45° (auto-suportável) e topo dos pinos chanfrado;
   - retenção por nervuras próprias: "estrela" diagonal que toca os 4 pinos vizinhos em um ponto cada
     (peças com 2+ fileiras) ou lâmina transversal entre dois pinos (peças de 1 fileira) — não há tubos. */
const PITCH=8,STUD_R=2.4,STUD_H=1.7,UNIT=3.2;
function convex(faces){const all=faces.flat(),c=[0,1,2].map(a=>all.reduce((s,v)=>s+v[a],0)/all.length);
 return faces.map(v=>{const p=poly(v),fc=[0,1,2].map(a=>v.reduce((s,q)=>s+q[a],0)/v.length);return dot(p.n,sub(fc,c))<0?flipP(p):p})}
// retângulos empilhados [z,x0,y0,x1,y1] → sólido convexo (caixas, chanfros, cortadores)
function stackRect(L){const R=l=>[[l[1],l[2],l[0]],[l[3],l[2],l[0]],[l[3],l[4],l[0]],[l[1],l[4],l[0]]],F=[R(L[0]),R(L[L.length-1])];
 for(let i=0;i+1<L.length;i++){const a=R(L[i]),b=R(L[i+1]);for(let k=0;k<4;k++)F.push([a[k],a[(k+1)%4],b[(k+1)%4],b[k]])}return convex(F)}
// anéis empilhados [z,r] → cilindro/tronco convexo
function stackRing(cx,cy,L,seg=32){const R=([z,r])=>[...Array(seg)].map((_,i)=>[cx+r*Math.cos(i/seg*2*Math.PI),cy+r*Math.sin(i/seg*2*Math.PI),z]),F=[R(L[0]),R(L[L.length-1])];
 for(let i=0;i+1<L.length;i++){const a=R(L[i]),b=R(L[i+1]);for(let k=0;k<seg;k++)F.push([a[k],a[(k+1)%seg],b[(k+1)%seg],b[k]])}return convex(F)}
// polígono convexo 2D extrudado ao longo de um eixo
function prism(pts,axis,a0,a1){const M=axis==='x'?(u,v,a)=>[a,u,v]:axis==='y'?(u,v,a)=>[u,a,v]:(u,v,a)=>[u,v,a],n=pts.length,F=[pts.map(([u,v])=>M(u,v,a0)),pts.map(([u,v])=>M(u,v,a1))];
 for(let i=0;i<n;i++){const [u1,v1]=pts[i],[u2,v2]=pts[(i+1)%n];F.push([M(u1,v1,a0),M(u2,v2,a0),M(u2,v2,a1),M(u1,v1,a1)])}return convex(F)}
// cortador do chanfro de base: abaixo de "foot" o contorno recua 45°; acima, abre para fora (não toca nas laterais)
const footCutter=(W,L,foot)=>stackRect([[0,foot,foot,W-foot,L-foot],[foot,0,0,W,L],[foot+40,-40,-40,W+40,L+40]]);
const stud=(cx,cy,z)=>stackRing(cx,cy,[[z-.2,STUD_R],[z+STUD_H-.3,STUD_R],[z+STUD_H,STUD_R-.3]],28);
// estrela de retenção no ponto entre 4 pinos: duas nervuras diagonais que terminam encostando em cada pino
function star(px,py,z0,z1,clr,t=1){const reach=PITCH*Math.SQRT1_2-STUD_R-clr/2,P=[];
 for(const [dx,dy] of [[1,1],[1,-1]]){const d=[dx*Math.SQRT1_2,dy*Math.SQRT1_2],e=[-d[1],d[0]];
  P.push(prism([[px-d[0]*reach-e[0]*t/2,py-d[1]*reach-e[1]*t/2],[px+d[0]*reach-e[0]*t/2,py+d[1]*reach-e[1]*t/2],[px+d[0]*reach+e[0]*t/2,py+d[1]*reach+e[1]*t/2],[px-d[0]*reach+e[0]*t/2,py-d[1]*reach+e[1]*t/2]],'z',z0,z1))}
 P.push(stackRing(px,py,[[z0,1.1],[z1,1.1]],16));return P}
// lâmina entre dois pinos vizinhos (peças de 1 fileira): espessura = vão entre pinos menos a folga
const blade=(x,y0,y1,z0,z1,clr,alongY)=>{const t=(PITCH-2*STUD_R-clr)/2;return alongY?stackRect([[z0,y0,x-t,y1,x+t],[z1,y0,x-t,y1,x+t]]):stackRect([[z0,x-t,y0,x+t,y1],[z1,x-t,y0,x+t,y1]])};
// estrutura de retenção para uma cavidade W×L: lista de sólidos convexos (pinos de cima no padrão da grade, deslocados pela folga)
function retention(gx,gy,clr,z0,z1,W,L,wall){const P=[],o=-clr;
 if(gx>=2&&gy>=2){for(let i=1;i<gx;i++)for(let j=1;j<gy;j++)P.push(...star(i*PITCH+o,j*PITCH+o,z0,z1,clr))}
 else if(gx>=2)for(let i=1;i<gx;i++)P.push(blade(i*PITCH+o,wall-.1,L-wall+.1,z0,z1,clr,false));
 else if(gy>=2)for(let j=1;j<gy;j++)P.push(blade(j*PITCH+o,wall-.1,W-wall+.1,z0,z1,clr,true));
 return P}
/* ---------- peças de fábrica (acervo blinknbrick) ----------
   Medidas funcionais do Sistema de Encaixe Padrão 8mm: passo 8 mm, placa 3,2 mm, tijolo 9,6 mm, pino Ø4,8 × 1,7 mm.
   Estrutura interna própria (estrela/lâmina de retenção, chanfros) — ver block().
   tol = folga por lado no contorno (impressora FDM típica: 0,1 mm). */
const P8=8,PL=3.2,HB=9.6,SD=4.8,SH=1.7,WALL=1.2,TOP=1;
const studs=(xs,ys,z)=>{let u=null;for(const x of xs)for(const y of ys){const c=CSG.cylZ(x,y,z-.2,z+SH,SD/2,40);u=u?CSG.union(u,c):c}return u};
// Telhado 2×2 com janela (desenho do usuário): rampa oca, cumeeira estreita atrás, borda baixa na frente, janela emoldurada na rampa e tubo por baixo
function slopeWindow(p){const t=p.tol,D=2*P8-2*t,H=HB,rx=p.ridge,lip=p.lip,k=(H-lip)/(D-rx),s=Math.hypot(1,k),ang=Math.atan(k);
 const zs=x=>H-(x-rx)*k;
 const ch=Math.min(.8,rx/2),outer=[[0,0],[D,0],[D,lip],[rx,H],[ch,H],[0,H-ch]]; // chanfro na quina de trás
 let body=CSG.prismXZ(outer,0,D);
 // cavidade de baixo: o mesmo perfil, recuado pela espessura de parede (rampa paralela por dentro)
 const zi=x=>zs(x)-TOP*s,xr=rx-TOP*(s-1)/k,xin=Math.max(WALL+.01,xr);
 body=CSG.sub(body,CSG.prismXZ([[WALL,-1],[D-WALL,-1],[D-WALL,zi(D-WALL)],[xin,H-TOP],[WALL,H-TOP]],WALL,D-WALL));
 // janela: moldura rebaixada + vão passante, alinhados à rampa
 const xm=(rx+D)/2+p.shift,zm=zs(xm),L=Math.hypot(D-rx,H-lip),fw=Math.min(p.winw+2*p.frame,D-2*WALL-.6),fl=Math.min(p.winl+2*p.frame,L-2);
 const cut=(w,l,d0,d1)=>CSG.rotY(CSG.box(xm-l/2,(D-w)/2,zm-d1,xm+l/2,(D+w)/2,zm+d0),ang,xm,zm);
 body=CSG.sub(body,cut(fw,fl,3,p.depth));body=CSG.sub(body,cut(p.winw,p.winl,3,4));
 // retenção própria (estrela diagonal) no lugar de um tubo, e chanfro de base contra o pé de elefante
 body=CSG.inter(body,footCutter(D,D,.4));const clip=CSG.prismXZ(outer,0,D);
 return star(D/2,D/2,0,zi(D/2)+.3,t).map(r=>CSG.inter(r,clip)).reduce((a,b)=>a.concat(b),body)}
// placa oca (contorno w×l pinos) com pinos em cima e encaixe por baixo, canto em (x0,0)
function plate(x0,w,l,t){const W=w*P8-2*t,L=l*P8-2*t;let b=CSG.box(x0,0,0,x0+W,L,PL);
 b=CSG.sub(b,CSG.box(x0+WALL,WALL,-1,x0+W-WALL,L-WALL,PL-TOP));
 const xs=[...Array(w)].map((_,i)=>x0+P8/2+i*P8-t),ys=[...Array(l)].map((_,j)=>P8/2+j*P8-t);
 b=CSG.union(b,studs(xs,ys,PL));
 b=CSG.inter(b,CSG.move(footCutter(W,L,.4),x0,0,0));
 // retenção própria: estrela (2×2) ou lâmina transversal (1×2), sem tubos
 const R=w===2&&l===2?star(x0+W/2,L/2,0,PL-TOP+.2,t):w===1&&l===2?[blade(L/2,x0+WALL-.1,x0+W-WALL+.1,0,PL-TOP+.2,t,true)]:[];
 return R.reduce((a,r)=>CSG.union(a,r),b)}
// Placa com dobradiça 1×2 + 2×2, impressa já montada (desenho do usuário): pino da esquerda passa por dentro da articulação da direita
function hingePlate(p){const t=p.tol,c=p.clear,L=2*P8-2*t,R=2.8,pin=1.4,ax=P8-2*t+4,gy=.4;
 const yA=[0,L*.3-gy/2],yB=[L*.3+gy/2,L*.7-gy/2],yC=[L*.7+gy/2,L];
 // lado esquerdo: placa 1×2 + braços + duas articulações externas unidas pelo pino
 let left=plate(0,1,2,t);
 for(const [y0,y1] of [yA,yC]){left=CSG.union(left,CSG.box(P8-2*t-.5,y0,0,ax,y1,PL));left=CSG.union(left,CSG.cylY(ax,R,y0,y1,R,48))}
 left=CSG.union(left,CSG.cylY(ax,R,yA[1]-.2,yC[0]+.2,pin,32));
 // lado direito: placa 2×2 + braço + articulação central com furo (folga c em volta do pino)
 const x2=ax+4;let right=plate(x2,2,2,t);
 right=CSG.union(right,CSG.box(ax,yB[0],0,x2+.5,yB[1],PL));right=CSG.union(right,CSG.cylY(ax,R,yB[0],yB[1],R,48));
 right=CSG.sub(right,CSG.cylY(ax,R,yB[0]-1,yB[1]+1,pin+c,32));
 return left.concat(right)}
function block(p){const {gx,gy,hu,clr,foot,hollow}=p,iface=p.iface==='slope45'&&gy>=2?'slope45':p.iface,W=gx*PITCH-2*clr,L=gy*PITCH-2*clr,H=hu*UNIT,wall=1.2,top=1,o=-clr;
 const ceil=H-top,c2=Math.max(.2,Math.min(1.2,ceil/2,(Math.min(W,L)-2*wall)/2-.3)),out=[];
 let body;
 if(iface==='slope45'){ // rampa descendo para a frente (y=0); a última fileira fica plana e com pinos
  const yb=(gy-1)*PITCH+o,zl=Math.max(UNIT/2,H-yb),k=(H-zl)/yb,off=top*Math.sqrt(1+k*k);
  body=CSG.inter(prism([[0,0],[L,0],[L,H],[yb,H],[0,zl]],'x',0,W),footCutter(W,L,foot));
  if(hollow){const yi=Math.max(wall+.2,yb-(off-top)/k),zi=y=>zl+k*y-off,inner=prism([[wall,-1],[L-wall,-1],[L-wall,ceil],[yi,ceil],[wall,Math.max(.6,zi(wall))]],'x',wall,W-wall);
   body=CSG.sub(body,inner);const clip=prism([[wall,0],[L-wall,0],[L-wall,ceil+.3],[yi,ceil+.3],[wall,Math.max(.6,zi(wall))+.3]],'x',wall,W-wall);
   for(const r of retention(gx,gy,clr,0,H,W,L,wall)){const q=CSG.inter(r,clip);if(q.length)out.push(q)}}
  for(let i=0;i<gx;i++)out.push(stud((i+.5)*PITCH+o,(gy-.5)*PITCH+o,H))}
 else{const lv=[[0,foot,foot,W-foot,L-foot],[foot,0,0,W,L]];
  if(iface==='smooth')lv.push([H-.3,0,0,W,L],[H,.3,.3,W-.3,L-.3]);else lv.push([H,0,0,W,L]);
  body=stackRect(lv);
  if(hollow){body=CSG.sub(body,stackRect([[-1,wall,wall,W-wall,L-wall],[ceil-c2,wall,wall,W-wall,L-wall],[ceil,wall+c2,wall+c2,W-wall-c2,L-wall-c2]]));
   out.push(...retention(gx,gy,clr,0,ceil+.3,W,L,wall))}
  if(iface==='studs')for(let i=0;i<gx;i++)for(let j=0;j<gy;j++)out.push(stud((i+.5)*PITCH+o,(j+.5)*PITCH+o,H))}
 // cada sólido é triangulado à parte: cascas fechadas que se tocam/encaixam (os fatiadores as unem)
 return out.reduce((T,q)=>T.concat(toTris(q)),toTris(body))}

/* ---------- ✏️ peça desenhada: contorno livre na grade de pivôs (8 mm) ----------
   params: {cells:['0110','1111',…] (fileiras de y=0 para cima, até 16×16, células ligadas entre si), hu, iface, clr, foot}
   Mesma estrutura própria do block(): folga só no contorno exposto, chanfro de base contra o pé de elefante,
   paredes de 1,2 mm, teto de 1 mm, estrela de retenção onde 4 células se encontram e lâmina entre duas células
   vizinhas sem estrela (sem tubos). Cada parte é um sólido fechado; os fatiadores unem as cascas. */
function cleanShape(p){let rows=(Array.isArray(p.cells)?p.cells:[]).slice(0,16).map(r=>String(r||'').slice(0,16).replace(/[^01]/g,'0'));
 const gx=Math.max(0,...rows.map(r=>r.length));rows=rows.map(r=>r.padEnd(gx,'0'));
 let on=[];rows.forEach((r,y)=>[...r].forEach((c,x)=>c==='1'&&on.push([x,y])));
 // só a maior região ligada (lados que se tocam): peça inteiriça
 const key=(x,y)=>x+','+y,set=new Set(on.map(([x,y])=>key(x,y))),seen=new Set();let best=[];
 for(const [x,y] of on){if(seen.has(key(x,y)))continue;const comp=[],st=[[x,y]];seen.add(key(x,y));
  while(st.length){const [a,b]=st.pop();comp.push([a,b]);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const k=key(a+dx,b+dy);if(set.has(k)&&!seen.has(k)){seen.add(k);st.push([a+dx,b+dy])}}}
  if(comp.length>best.length)best=comp}
 if(!best.length)best=[[0,0],[1,0],[0,1],[1,1]];
 const x0=Math.min(...best.map(c=>c[0])),y0=Math.min(...best.map(c=>c[1])),X=Math.max(...best.map(c=>c[0]))-x0+1,Y=Math.max(...best.map(c=>c[1]))-y0+1,
  g=[...Array(Y)].map(()=>Array(X).fill('0'));for(const [x,y] of best)g[y-y0][x-x0]='1';
 return{cells:g.map(r=>r.join('')),hu:Math.round(num(p.hu,1,12,3)),iface:p.iface==='smooth'?'smooth':'studs',clr:num(p.clr,.05,.3,.12),foot:num(p.foot,0,.8,.4)}}
function shape(p){const {cells,hu,iface,clr,foot}=p,Y=cells.length,X=cells[0].length,H=hu*UNIT,wall=1.2,top=1,ceil=H-top,out=[];
 const F=(x,y)=>x>=0&&y>=0&&x<X&&y<Y&&cells[y][x]==='1';
 for(let y=0;y<Y;y++)for(let x=0;x<X;x++){if(!F(x,y))continue;const a=x*PITCH,b=y*PITCH,A=a+PITCH,B=b+PITCH,
   eL=F(x-1,y)?-.05:clr,eR=F(x+1,y)?-.05:clr,eD=F(x,y-1)?-.05:clr,eU=F(x,y+1)?-.05:clr;
  // teto da célula
  out.push(stackRect([[ceil,a+eL,b+eD,A-eR,B-eU],[H,a+eL,b+eD,A-eR,B-eU]]));
  // paredes só nos lados expostos; nas pontas, avança até a parede vizinha (cantos internos) ou recua a folga (cantos externos)
  const ext=(n)=>n?clr:-clr; // n = célula vizinha ao longo da parede existe
  if(!F(x,y-1)){const o=b+clr,i=o+wall,x1=a-ext(F(x-1,y)),x2=A+ext(F(x+1,y));out.push(prism([[o+foot,0],[i,0],[i,H],[o,H],[o,foot]],'x',x1,x2))}
  if(!F(x,y+1)){const o=B-clr,i=o-wall,x1=a-ext(F(x-1,y)),x2=A+ext(F(x+1,y));out.push(prism([[i,0],[o-foot,0],[o,foot],[o,H],[i,H]],'x',x1,x2))}
  if(!F(x-1,y)){const o=a+clr,i=o+wall,y1=b-ext(F(x,y-1)),y2=B+ext(F(x,y+1));out.push(prism([[o+foot,0],[i,0],[i,H],[o,H],[o,foot]],'y',y1,y2))}
  if(!F(x+1,y)){const o=A-clr,i=o-wall,y1=b-ext(F(x,y-1)),y2=B+ext(F(x,y+1));out.push(prism([[i,0],[o-foot,0],[o,foot],[o,H],[i,H]],'y',y1,y2))}
  if(iface==='studs')out.push(stud(a+PITCH/2,b+PITCH/2,H))}
 // retenção própria
 const starAt=(i,j)=>F(i-1,j-1)&&F(i,j-1)&&F(i-1,j)&&F(i,j);
 for(let j=1;j<Y;j++)for(let i=1;i<X;i++)if(starAt(i,j))out.push(...star(i*PITCH,j*PITCH,0,ceil+.3,clr));
 for(let y=0;y<Y;y++)for(let x=0;x<X;x++){
  if(F(x,y)&&F(x+1,y)&&!starAt(x+1,y)&&!starAt(x+1,y+1))out.push(blade((x+1)*PITCH,y*PITCH+(F(x,y-1)?0:clr+wall-.1),(y+1)*PITCH-(F(x,y+1)?0:clr+wall-.1),0,ceil+.3,clr,false));
  if(F(x,y)&&F(x,y+1)&&!starAt(x,y+1)&&!starAt(x+1,y+1))out.push(blade((y+1)*PITCH,x*PITCH+(F(x-1,y)?0:clr+wall-.1),(x+1)*PITCH-(F(x+1,y)?0:clr+wall-.1),0,ceil+.3,clr,true))}
 return out.reduce((T,q)=>T.concat(toTris(q)),[])}

// versão leve para as montagens (Mesa, Planejamento, BrickMaster): só o exterior (contorno e pivôs); o STL usa shape()
function shapeLite(p){p=cleanShape(p);const {cells,hu,iface,clr}=p,Y=cells.length,X=cells[0].length,H=hu*UNIT,F=(x,y)=>x>=0&&y>=0&&x<X&&y<Y&&cells[y][x]==='1',out=[];
 // fileiras contínuas viram uma caixa só (a diferença de folga entre casas não aparece na montagem)
 for(let y=0;y<Y;y++)for(let x=0;x<X;){if(!F(x,y)){x++;continue}let e=x;while(F(e+1,y))e++;
  const dn=[...Array(e-x+1)].every((_,k)=>!F(x+k,y-1))?clr:0,up=[...Array(e-x+1)].every((_,k)=>!F(x+k,y+1))?clr:0,r=[x*PITCH+clr,y*PITCH+dn,(e+1)*PITCH-clr,(y+1)*PITCH-up];
  out.push(stackRect([[0,...r],[H,...r]]));x=e+1}
 if(iface==='studs')for(let y=0;y<Y;y++)for(let x=0;x<X;x++)if(F(x,y))out.push(stackRing(x*PITCH+PITCH/2,y*PITCH+PITCH/2,[[H,STUD_R],[H+STUD_H,STUD_R]],8));
 return out.reduce((T,q)=>T.concat(toTris(q)),[])}

/* ---------- utilidades ---------- */
function bounds(T){const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const t of T)for(const v of t)for(let a=0;a<3;a++){if(v[a]<lo[a])lo[a]=v[a];if(v[a]>hi[a])hi[a]=v[a]}return{lo,hi,size:hi.map((h,a)=>+(h-lo[a]).toFixed(2))}}
function volume(T){let v=0;for(const [a,b,c] of T)v+=dot(a,cross(b,c));return v/6}
// conferência de malha fechada: devolve o número de arestas sem par (0 = fechada e orientada)
function openEdges(T){const m=new Map(),k=v=>v.map(x=>Math.round(x*1e4)).join(',');
 for(const t of T)for(let i=0;i<3;i++){const a=k(t[i]),b=k(t[(i+1)%3]),f=a+'|'+b,r=b+'|'+a;if(m.get(r)>0)m.set(r,m.get(r)-1);else m.set(f,(m.get(f)||0)+1)}
 let n=0;for(const v of m.values())n+=v;return n}
// gramas aproximados em PLA (densidade 1,24 g/cm³) com preenchimento: paredes cheias + infill
const grams=(T,infill=.2)=>{const cm3=Math.abs(volume(T))/1000;return Math.round(cm3*1.24*(.35+.65*infill)*10)/10};

return{CSG,toTris,block,shape,shapeLite,cleanShape,stackRect,footCutter,build,cleanParams,IMG_KINDS,figureColored,cleanFigure,skinOf,extrudeMask,heightfield,cylinder,tube,plateMask,cartoonLayers,levelsOf,
 gray,blur,otsu,silhouette,cartoonize,kmeans,bounds,volume,openEdges,grams}})();
if(typeof module!=='undefined')module.exports=MESH;else window.MESH=MESH;
