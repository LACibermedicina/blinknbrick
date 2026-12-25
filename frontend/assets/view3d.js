'use strict';
/* Visualizador 3D leve para as Peças 3D: desenha triângulos num <canvas> 2D (sombreamento plano, ordem de pintura),
   sem WebGL nem bibliotecas. Arraste para girar, roda do mouse para zoom. Também gera a miniatura PNG das peças. */
const V3D=(()=>{
const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
function prep(T){const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const t of T)for(const v of t)for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],v[a]);hi[a]=Math.max(hi[a],v[a])}
 const c=lo.map((l,a)=>(l+hi[a])/2),r=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2||1,n=T.length,P=new Float32Array(n*9),N=new Float32Array(n*3);
 T.forEach((t,i)=>{for(let k=0;k<3;k++)for(let a=0;a<3;a++)P[i*9+k*3+a]=t[k][a]-c[a];
  const u=[t[1][0]-t[0][0],t[1][1]-t[0][1],t[1][2]-t[0][2]],w=[t[2][0]-t[0][0],t[2][1]-t[0][1],t[2][2]-t[0][2]],x=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...x)||1;
  N[i*3]=x[0]/l;N[i*3+1]=x[1]/l;N[i*3+2]=x[2]/l});
 return{P,N,n,r,size:hi.map((h,a)=>h-lo[a]),hex:Array.isArray(T.hex)&&T.hex.length===n?T.hex.map(hex):null}} // T.hex: cor de cada triângulo (personagens)
function draw(cv,M,o){const g=cv.getContext('2d'),W=cv.width,H=cv.height,{P,N,n,r}=M,cy=Math.cos(o.yaw),sy=Math.sin(o.yaw),cp=Math.cos(o.pitch),sp=Math.sin(o.pitch),
  s=Math.min(W,H)/(2.3*r)*o.zoom,col=hex(o.color||'#9aa5b1'),L=[-.4,.6,-.7],ln=Math.hypot(...L),depth=new Float32Array(n),idx=[],S=new Float32Array(n*6),lit=new Float32Array(n);
 // câmera: gira em Z (yaw) e olha de cima com elevação pitch (0 = de lado, π/2 = de cima). Devolve [direita, cima, profundidade]
 const tf=(x,y,z)=>{const X=cy*x-sy*y,Y=sy*x+cy*y;return[X,sp*Y+cp*z,cp*Y-sp*z]};
 for(let i=0;i<n;i++){const a=tf(P[i*9],P[i*9+1],P[i*9+2]),b=tf(P[i*9+3],P[i*9+4],P[i*9+5]),c=tf(P[i*9+6],P[i*9+7],P[i*9+8]),m=tf(N[i*3],N[i*3+1],N[i*3+2]);
  if(m[2]>0)continue; // de costas para a câmera
  depth[i]=(a[2]+b[2]+c[2])/3;S.set([a[0],a[1],b[0],b[1],c[0],c[1]],i*6);lit[i]=Math.max(0,(m[0]*L[0]+m[1]*L[1]+m[2]*L[2])/ln);idx.push(i)}
 idx.sort((p,q)=>depth[q]-depth[p]);
 g.clearRect(0,0,W,H);if(o.bg){g.fillStyle=o.bg;g.fillRect(0,0,W,H)}
 for(const i of idx){const k=.42+.58*lit[i],cc=M.hex?M.hex[i]:col,f=`rgb(${cc.map(v=>Math.round(v*k)).join(',')})`;g.fillStyle=f;g.strokeStyle=f;g.lineWidth=.6;g.beginPath();
  g.moveTo(W/2+S[i*6]*s,H/2-S[i*6+1]*s);g.lineTo(W/2+S[i*6+2]*s,H/2-S[i*6+3]*s);g.lineTo(W/2+S[i*6+4]*s,H/2-S[i*6+5]*s);g.closePath();g.fill();g.stroke()}}
// monta num canvas: devolve {set(T), destroy()}
function mount(cv,T,o={}){const st={yaw:o.yaw??-.6,pitch:o.pitch??.55,zoom:1,color:o.color,bg:o.bg},dpr=Math.min(2,window.devicePixelRatio||1);let M=T&&T.length?prep(T):null,raf=0;
 const paint=()=>{raf=0;const w=cv.clientWidth||o.w||300,h=cv.clientHeight||o.h||220;if(cv.width!==w*dpr||cv.height!==h*dpr){cv.width=w*dpr;cv.height=h*dpr}
  const g=cv.getContext('2d');if(!M){g.clearRect(0,0,cv.width,cv.height);return}draw(cv,M,st)},req=()=>raf||(raf=requestAnimationFrame(paint));
 let d=null;cv.style.touchAction='none';
 cv.onpointerdown=e=>{d=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)};cv.onpointerup=cv.onpointercancel=()=>d=null;
 cv.onpointermove=e=>{if(!d)return;st.yaw-=(e.clientX-d[0])*.01;st.pitch=Math.min(1.55,Math.max(-.6,st.pitch+(e.clientY-d[1])*.01));d=[e.clientX,e.clientY];req()};
 cv.onwheel=e=>{e.preventDefault();st.zoom=Math.min(8,Math.max(.3,st.zoom*(e.deltaY>0?.9:1.1)));req()};
 const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(req):null;ro&&ro.observe(cv);req();
 return{set(T2,c){M=T2&&T2.length?prep(T2):null;if(c)st.color=c;req()},destroy(){ro&&ro.disconnect()}}}
// miniatura PNG (fundo claro) para a lista da base de peças
function thumb(T,size=160,color='#9aa5b1'){const cv=document.createElement('canvas');cv.width=cv.height=size;if(!T.length)return null;
 draw(cv,prep(T),{yaw:-.6,pitch:.55,zoom:1,color,bg:'#eef3fa'});return cv.toDataURL('image/png')}
return{mount,thumb,draw,prep}})();
window.V3D=V3D;
