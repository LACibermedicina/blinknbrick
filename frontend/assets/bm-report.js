'use strict';
/* Relatório de projeto (A4, colorido) em HTML pronto para "Salvar como PDF". Depende de bm-core.js (BM).
   Os ícones são SVG próprios (traço arredondado, grade 24×24), sem fontes nem imagens externas. */
(()=>{
const {COL,esc,parts,partName}=BM;
const I={
 brick:'<rect x="3" y="10" width="18" height="10" rx="2"/><rect x="5.5" y="6" width="3.5" height="4" rx="1"/><rect x="10.25" y="6" width="3.5" height="4" rx="1"/><rect x="15" y="6" width="3.5" height="4" rx="1"/>',
 cube:'<path d="m12 2 9 5v10l-9 5-9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
 palette:'<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 1.6-2.1-.4-1.1.3-2.4 1.6-2.4H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15.5" cy="7.5" r="1"/>',
 layers:'<path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 13 9 5 9-5"/>',
 ruler:'<path d="M3 15 15 3l6 6L9 21z"/><path d="m7 11 2 2M10 8l2 2M13 5l2 2"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 printer:'<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
 star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2l-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
 trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 21h8M9.5 17h5"/>',
 sparkles:'<path d="m12 3 1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8z"/><path d="m19 15 .8 2 2 .8-2 .8L19 21l-.8-2.4-2-.8 2-.8z"/>',
 steps:'<path d="M3 20h5v-5h5v-5h5V5h3"/>',
 check:'<path d="m5 12 5 5 9-10"/>'};
const ic=(n,c='currentColor',s=22,f='none')=>`<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="${f}" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;
const PAL=['#e3262b','#1f6fe5','#1fb25a','#ff8a1f','#8e44ad'];
const CSS=`@page{size:A4;margin:10mm}
.rp{--r:#e3262b;--o:#ff8a1f;--y:#ffd23f;--g:#1fb25a;--b:#1f6fe5;--p:#8e44ad;--t:#0fa3b1;--ink:#1b2a41;--mut:#5d6b82;max-width:794px;margin:0 auto;padding:14px;background:#fff;color:var(--ink);border-radius:22px;font:14px/1.45 "Trebuchet MS",system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rp *{box-sizing:border-box}.rp .ic{flex:none;vertical-align:middle}
.rp .cover{position:relative;overflow:hidden;border-radius:22px;padding:24px 26px 20px;color:#fff;background:linear-gradient(120deg,#e3262b 0%,#ff6a1f 60%,#ff9f1c 100%)}
.rp .cover:before{content:"";position:absolute;inset:0;background:radial-gradient(circle,rgba(255,255,255,.3) 0 5px,transparent 6px) 0 0/30px 30px}
.rp .cover>*{position:relative}.rp .top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.rp .tag{display:inline-flex;gap:6px;align-items:center;background:#fff;color:var(--r);border-radius:20px;padding:4px 12px;font-weight:800;font-size:12px;letter-spacing:.05em;text-transform:uppercase}
.rp .date{font-size:12px;font-weight:700;opacity:.95}
.rp .tt{display:flex;align-items:center;gap:14px;margin-top:12px}.rp .emo{flex:none;width:68px;height:68px;border-radius:20px;background:#fff;display:grid;place-items:center;font-size:40px;box-shadow:0 5px 0 #0003}
.rp h1{margin:0;font-size:32px;line-height:1.1;text-shadow:0 2px 0 #0003;overflow-wrap:anywhere}.rp .ds{margin:4px 0 0;font-size:14px;font-weight:600;opacity:.97;overflow-wrap:anywhere}
.rp .hero{background:#fff;border:4px solid #fff;border-radius:18px;box-shadow:0 6px 0 #0003;margin-top:16px;overflow:hidden}.rp .hero img{display:block;width:100%;height:auto}
.rp h2{display:flex;align-items:center;gap:10px;font-size:19px;margin:24px 0 10px;break-after:avoid}
.rp h2 .bd{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;color:#fff;box-shadow:0 3px 0 #0002}
.rp .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.rp .st{border-radius:16px;padding:12px 14px;color:#fff;box-shadow:0 4px 0 #0002;break-inside:avoid}.rp .st span{display:block;font-size:12px;font-weight:700;margin-top:6px;opacity:.96}.rp .st b{display:block;font-size:22px;line-height:1.1;overflow-wrap:anywhere}
.rp .pills{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px}.rp .pill{display:inline-flex;align-items:center;gap:8px;border-radius:14px;padding:7px 12px;font-weight:800;background:#fff7e0;border:2px solid #ffd23f;break-inside:avoid}
.rp .pill.pr{background:#fff0e0;border-color:#ff8a1f}.rp .pill i{font-style:normal;font-weight:600;color:var(--mut)}
.rp .row{display:flex;align-items:center;gap:12px;border:2px solid #e6ebf5;border-radius:14px;padding:8px 12px;margin-bottom:8px;break-inside:avoid}
.rp .row .nm{flex:1;min-width:0}.rp .row .nm b{display:block}.rp .row .nm small{color:var(--mut)}.rp .sw{display:inline-flex;align-items:center;gap:4px;margin-right:8px;font-size:12px;color:var(--mut);white-space:nowrap}.rp .sw u{display:inline-block;width:14px;height:14px;border-radius:50%;border:1px solid #0004;text-decoration:none}
.rp .qty{font-weight:800;font-size:18px;color:var(--b);min-width:44px;text-align:right}.rp .ok,.rp .pr2{display:inline-flex;align-items:center;gap:4px;border-radius:12px;padding:3px 10px;font-weight:800;font-size:12px;white-space:nowrap}.rp .ok{background:#e1f6ea;color:#127a3e}.rp .pr2{background:#ffe9d1;color:#b35400}
.rp .bar{height:12px;border-radius:8px;background:#eef2fa;overflow:hidden;flex:1}.rp .bar i{display:block;height:100%;border-radius:8px}
.rp .sg{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.rp .stp{border:2px solid #e6ebf5;border-radius:16px;overflow:hidden;break-inside:avoid}.rp .stp img{display:block;width:100%;height:auto;background:#fff}
.rp .stp .h{display:flex;gap:8px;align-items:center;padding:8px 10px;font-weight:800}.rp .stp .n{width:28px;height:28px;border-radius:50%;color:#fff;display:grid;place-items:center;font-size:13px}.rp .stp p{margin:0;padding:0 10px 6px;font-size:12.5px}.rp .stp .pc{padding:0 10px 10px;font-size:12px;color:var(--mut)}
.rp .note{border-radius:14px;padding:10px 14px;background:#e8f1ff;border:2px solid #b7d2ff;font-size:13px;break-inside:avoid}.rp .note.pr{background:#fff0e0;border-color:#ffc58a}
.rp .end{margin-top:22px;border-radius:20px;padding:18px;text-align:center;color:#fff;background:linear-gradient(120deg,#1f6fe5,#8e44ad);break-inside:avoid}.rp .end b{display:block;font-size:20px;margin-top:6px}
.rp .ft{margin-top:12px;font-size:11px;color:var(--mut);text-align:center}
@media(max-width:640px){.rp .grid{grid-template-columns:repeat(2,1fr)}.rp .sg{grid-template-columns:1fr}.rp h1{font-size:24px}}
@media print{.rp{max-width:none;padding:0;border-radius:0}}`;
const stat=(i,t,v,c)=>`<div class="st" style="background:${c}">${ic(i,'#fff',24)}<span>${t}</span><b>${v}</b></div>`;
const head=(i,t,c)=>`<h2><span class="bd" style="background:${c}">${ic(i,'#fff',22)}</span>${t}</h2>`;
function partSvg(x){const u=12,W=x.l*u,H=x.w*u,top=Object.keys(x.cols).sort((a,b)=>x.cols[b]-x.cols[a])[0],c=COL[top][1];let s='';
 for(let i=0;i<x.w;i++)for(let j=0;j<x.l;j++)s+=`<circle cx="${j*u+u/2}" cy="${i*u+u/2}" r="${u*.3}" fill="#fff" fill-opacity=".45" stroke="#0003"/>`;
 return`<svg viewBox="0 0 ${W} ${H}" style="width:${Math.min(96,x.l*18+6)}px;height:auto;flex:none" aria-hidden="true"><rect width="${W}" height="${H}" rx="3" fill="${c}" stroke="#0003"/>${s}</svg>`}
function report(p,o={}){
 const bs=p.bricks||[],N=bs.length,pt=parts(p),topY=b=>b.y+(b.t==='b'?3:1);
 const mx=bs.reduce((m,b)=>[Math.max(m[0],(b.x+b.w)*8),Math.max(m[1],(b.z+b.l)*8),Math.max(m[2],topY(b)*3.2)],[0,0,0]);
 const used={};bs.forEach(b=>used[b.c]=(used[b.c]||0)+1);const cols=Object.keys(used).map(Number).sort((a,b)=>used[b]-used[a]);
 const layers=Math.max(1,Math.ceil(bs.reduce((m,b)=>Math.max(m,topY(b)),0)/3)),min=Math.max(1,Math.round(N*.5)),
  tm=min>=60?Math.floor(min/60)+' h'+(min%60?' '+min%60+' min':''):min+' min',lv=N<=25?1:N<=80?2:3,dn=['Fácil','Médio','Desafio'][lv-1],
  cust=pt.filter(x=>!x.cat),stars=[0,1,2].map(i=>ic('star',i<lv?'#f59e0b':'#cfd6e4',20,i<lv?'#ffc107':'none')).join(''),
  date=new Date().toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'}),text=o.text||((b)=>''),shots=o.shots||[];
 return`<div class="rp"><style>${CSS}</style>
 <div class="cover"><div class="top"><span class="tag">${ic('sparkles','#e3262b',16)} Relatório do projeto</span><span class="date">${esc(date)}</span></div>
  <div class="tt"><div class="emo">${esc(p.emo||'🧱')}</div><div><h1>${esc(p.name)}</h1>${p.desc?`<p class="ds">${esc(p.desc)}</p>`:''}</div></div>
  ${o.hero?`<div class="hero"><img alt="Projeto montado" src="${o.hero}"></div>`:''}</div>
 ${head('trophy','Resumo da construção','#e3262b')}
 <div class="grid">${stat('brick','Peças',N,'#e3262b')}${stat('cube','Tipos de peça',pt.length,'#1f6fe5')}${stat('palette','Cores',cols.length,'#ff8a1f')}${stat('layers','Camadas',layers,'#1fb25a')}${stat('ruler','Tamanho',`${Math.round(mx[0])}×${Math.round(mx[1])}×${Math.round(mx[2])} mm`,'#8e44ad')}${stat('clock','Montagem (estimada)','≈ '+tm,'#0fa3b1')}</div>
 <div class="pills"><span class="pill">${stars} ${dn} <i>nível de dificuldade</i></span><span class="pill pr">${ic('printer','#b35400',20)} ${cust.length?cust.length+' tipo(s) para imprimir':'Nada para imprimir'}</span></div>
 ${head('palette','Paleta de cores','#ff8a1f')}
 ${cols.map(c=>`<div class="row"><span class="sw"><u style="background:${COL[c][1]}"></u></span><div class="nm"><b>${esc(COL[c][0])}</b></div><div class="bar"><i style="width:${Math.max(4,Math.round(used[c]/N*100))}%;background:${COL[c][1]};box-shadow:inset 0 0 0 1px #0003"></i></div><span class="qty">${used[c]}</span></div>`).join('')}
 ${head('cube','Lista de peças','#1f6fe5')}
 ${pt.map(x=>`<div class="row">${partSvg(x)}<div class="nm"><b>${partName(x.key)}</b><small>${Object.keys(x.cols).sort((a,b)=>x.cols[b]-x.cols[a]).map(c=>`<span class="sw"><u style="background:${COL[c][1]}"></u>${esc(COL[c][0])} ×${x.cols[c]}</span>`).join('')}</small></div><span class="qty">×${x.n}</span>${x.cat?`<span class="ok">${ic('check','#127a3e',14)} Acervo</span>`:`<span class="pr2">${ic('printer','#b35400',14)} Imprimir</span>`}</div>`).join('')}
 ${head('printer','Impressão 3D','#8e44ad')}
 ${cust.length?`<div class="note pr"><b>${cust.length} tipo(s) de peça customizada:</b> ${cust.map(x=>`${partName(x.key)} (×${x.n})`).join(', ')}.<br>No BrickMaster, aba <b>Técnico → Baixar peças em STL</b> gera um .stl por tipo. Valide no fatiador e teste o encaixe: a folga ideal depende da sua impressora.</div>`:
  `<div class="note">${ic('trophy','#1f6fe5',18)} Todas as peças deste projeto são do acervo padrão. O BrickMaster pode gerar o STL de qualquer uma como Bloco Paramétrico Customizado.</div>`}
 ${shots.length?`${head('steps','Passo a passo','#1fb25a')}${o.stride>1?`<p class="note" style="margin:0 0 10px">Projeto grande: uma imagem a cada ${o.stride} passos. Todas as instruções estão no Manual.</p>`:''}
 <div class="sg">${shots.map(s=>{const b=bs[s.i];return`<div class="stp"><div class="h"><span class="n" style="background:${PAL[s.i%5]}">${s.i+1}</span>Passo ${s.i+1} de ${N}</div><img alt="Passo ${s.i+1}" src="${s.src}"><p>${text(b,s.i)}</p><div class="pc"><span class="sw"><u style="background:${COL[b.c][1]}"></u>${esc(COL[b.c][0])}</span> ${partName(b.t+Math.min(b.w,b.l)+'x'+Math.max(b.w,b.l))}</div></div>`}).join('')}</div>`:''}
 <div class="end">${ic('trophy','#fff',34)}<b>Parabéns, mestre construtor!</b>Que tal inventar o próximo projeto?</div>
 <div class="ft">Gerado pelo blinknbrick, ferramenta independente de engenharia paramétrica para blocos compatíveis com o Sistema de Encaixe Padrão 8mm, sem afiliação a fabricantes de brinquedos. Marcas citadas pertencem aos seus titulares.</div></div>`}
BM.report=report;
})();
