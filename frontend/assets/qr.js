'use strict';
/* Gerador de QR Code (modo byte, correção M, versões 1–10: até 213 bytes), sem dependências.
   Usado no código de entrega dos pedidos de impressão. Segue a ISO/IEC 18004; conferido com um leitor real nos testes. */
const QR=(()=>{
// versão: [blocos do grupo 1, dados por bloco g1, blocos g2, dados por bloco g2, EC por bloco]
const M_TABLE=[null,[1,16,0,0,10],[1,28,0,0,16],[1,44,0,0,26],[2,32,0,0,18],[2,43,0,0,24],[4,27,0,0,16],[4,31,0,0,18],[2,38,2,39,22],[3,36,2,37,22],[4,43,1,44,26]];
const ALIGN=[null,[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
const REM=[0,0,7,7,7,7,7,0,0,0,0];
// GF(256), polinômio 0x11D
const EXP=new Uint8Array(512),LOG=new Uint8Array(256);{let x=1;for(let i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d}for(let i=255;i<512;i++)EXP[i]=EXP[i-255]}
const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
function rsGen(n){let g=[1];for(let i=0;i<n;i++){const r=new Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){r[j]^=g[j];r[j+1]^=mul(g[j],EXP[i])}g=r}return g}
function rsRem(data,n){const g=rsGen(n),r=new Array(n).fill(0);
 for(const d of data){const f=d^r[0];r.shift();r.push(0);if(f)for(let i=0;i<n;i++)r[i]^=mul(g[i+1],f)}return r}

function encode(text){const bytes=[...new TextEncoder().encode(String(text))];
 let ver=0;for(let v=1;v<=10;v++){const t=M_TABLE[v],cap=t[0]*t[1]+t[2]*t[3];if(4+(v<10?8:16)+bytes.length*8<=cap*8){ver=v;break}}
 if(!ver)throw new Error('Texto longo demais para o QR');
 const [b1,d1,b2,d2,ec]=M_TABLE[ver],cap=b1*d1+b2*d2,bits=[];
 const put=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push(v>>>i&1)};
 put(4,4);put(bytes.length,ver<10?8:16);bytes.forEach(b=>put(b,8));
 put(0,Math.min(4,cap*8-bits.length));while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a<<1|b,0));
 for(let p=0;data.length<cap;p^=1)data.push(p?0x11:0xec);
 const blocks=[];let o=0;for(let i=0;i<b1+b2;i++){const n=i<b1?d1:d2,d=data.slice(o,o+n);o+=n;blocks.push({d,e:rsRem(d,ec)})}
 const cw=[];for(let i=0;i<Math.max(d1,d2);i++)for(const b of blocks)if(i<b.d.length)cw.push(b.d[i]);
 for(let i=0;i<ec;i++)for(const b of blocks)cw.push(b.e[i]);
 const size=17+4*ver,mod=[...Array(size)].map(()=>new Array(size).fill(false)),fn=[...Array(size)].map(()=>new Array(size).fill(false));
 const set=(x,y,v)=>{mod[y][x]=v;fn[y][x]=true};
 const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const x=cx+dx,y=cy+dy;if(x<0||y<0||x>=size||y>=size)continue;const d=Math.max(Math.abs(dx),Math.abs(dy));set(x,y,d!==2&&d!==4)}};
 for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 finder(3,3);finder(size-4,3);finder(3,size-4);
 const al=ALIGN[ver];for(const ay of al)for(const ax of al){if((ax===6&&ay===6)||(ax===6&&ay===al[al.length-1])||(ax===al[al.length-1]&&ay===6))continue;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ax+dx,ay+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}
 const format=mask=>{const d=0<<3|mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=(d<<10|r)^0x5412,g=i=>(b>>>i&1)===1;
  for(let i=0;i<=5;i++)set(8,i,g(i));set(8,7,g(6));set(8,8,g(7));set(7,8,g(8));for(let i=9;i<15;i++)set(14-i,8,g(i));
  for(let i=0;i<8;i++)set(size-1-i,8,g(i));for(let i=8;i<15;i++)set(8,size-15+i,g(i));set(8,size-8,true)};
 format(0);
 if(ver>=7){let r=ver;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1f25);const b=ver<<12|r;
  for(let i=0;i<18;i++){const v=(b>>>i&1)===1,a=size-11+i%3,c=Math.floor(i/3);set(a,c,v);set(c,a,v)}}
 // dados em zigue-zague, de baixo para cima, pulando a coluna 6 (padrão de tempo)
 const total=cw.length*8+REM[ver];let i=0;
 for(let right=size-1;right>=1;right-=2){if(right===6)right=5;
  for(let v=0;v<size;v++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?size-1-v:v;
   if(!fn[y][x]&&i<total){mod[y][x]=i<cw.length*8?(cw[i>>>3]>>>(7-(i&7))&1)===1:false;i++}}}
 const MASKS=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
  (x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
 const apply=m=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!fn[y][x]&&MASKS[m](x,y))mod[y][x]=!mod[y][x]};
 // escolhe a máscara de menor penalidade (sequências, blocos 2×2, padrões de localizador e equilíbrio claro/escuro)
 const penalty=()=>{let p=0,dark=0;
  for(let a=0;a<2;a++)for(let y=0;y<size;y++){let run=1;for(let x=1;x<=size;x++){const c=x<size&&(a?mod[x][y]:mod[y][x]),prev=a?mod[x-1][y]:mod[y][x-1];
   if(x<size&&c===prev)run++;else{if(run>=5)p+=run-2;run=1}}}
  for(let y=0;y<size-1;y++)for(let x=0;x<size-1;x++){const c=mod[y][x];if(c===mod[y][x+1]&&c===mod[y+1][x]&&c===mod[y+1][x+1])p+=3}
  const pat=[1,0,1,1,1,0,1,0,0,0,0],tap=[...pat].reverse();
  for(let a=0;a<2;a++)for(let y=0;y<size;y++)for(let x=0;x+11<=size;x++){let m1=true,m2=true;for(let k=0;k<11;k++){const c=(a?mod[x+k][y]:mod[y][x+k])?1:0;if(c!==pat[k])m1=false;if(c!==tap[k])m2=false}if(m1||m2)p+=40}
  for(const r of mod)for(const c of r)if(c)dark++;p+=Math.floor(Math.abs(dark*20-size*size*10)/(size*size))*10;return p};
 let best=0,bp=Infinity;for(let m=0;m<8;m++){apply(m);format(m);const p=penalty();if(p<bp){bp=p;best=m}apply(m)}
 apply(best);format(best);return mod}

// SVG com margem de 4 módulos (zona silenciosa)
function svg(text,o={}){const m=encode(text),n=m.length,q=4,s=n+2*q;let d='';
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m[y][x])d+=`M${x+q},${y+q}h1v1h-1z`;
 return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"${o.size?` width="${o.size}" height="${o.size}"`:''} role="img" aria-label="${o.label||'QR Code'}"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`}
return{encode,svg}})();
if(typeof module!=='undefined')module.exports=QR;else window.QR=QR;
