'use strict';
/* 🦾 Editor das peças articuladas (Estúdio Paramétrico): mover cada articulação (arrastando a peça no 3D ou pelos
   controles), gravar movimentos ao vivo ou por quadros-chave, e vincular cada rotina ao grupo inteiro ou a peças
   escolhidas. As rotinas ficam em params.motions; a pose da miniatura em params.pose. Geometria em joint.js. */
const ARTED=(()=>{
const hexRGB=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const fmt=v=>Math.round(v)+'°';

/* ---------- visualizador com seleção e arraste de articulação ---------- */
function viewer(cv,o){const st={yaw:-.7,pitch:.32,zoom:1},dpr=Math.min(2,window.devicePixelRatio||1);let raf=0,S=null,order=[],seg=null,drag=null;
 function paint(){raf=0;const w=cv.clientWidth||400,h=cv.clientHeight||300;if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
  const g=cv.getContext('2d'),W=cv.width,H=cv.height,T=o.mesh(),R=o.rig(),c=R.center,r=R.radius,n=T.length,sel=o.sel();
  const cy=Math.cos(st.yaw),sy=Math.sin(st.yaw),cp=Math.cos(st.pitch),sp=Math.sin(st.pitch),s=Math.min(W,H)/(2.75*r)*st.zoom,L=[-.4,.6,-.7],ln=Math.hypot(...L);
  const tf=(x,y,z)=>{x-=c[0];y-=c[1];z-=c[2];const X=cy*x-sy*y,Y=sy*x+cy*y;return[X,sp*Y+cp*z,cp*Y-sp*z]};
  S=new Float32Array(n*6);const depth=new Float32Array(n),lit=new Float32Array(n);order=[];seg=T.seg;
  for(let i=0;i<n;i++){const [p,q,u]=T[i],a=tf(...p),b=tf(...q),d=tf(...u),e1=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],e2=[d[0]-a[0],d[1]-a[1],d[2]-a[2]],
    m=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]],ml=Math.hypot(...m)||1;
   if(m[2]/ml>0)continue;depth[i]=(a[2]+b[2]+d[2])/3;lit[i]=Math.max(0,(m[0]*L[0]+m[1]*L[1]+m[2]*L[2])/ml/ln);
   S.set([W/2+a[0]*s,H/2-a[1]*s,W/2+b[0]*s,H/2-b[1]*s,W/2+d[0]*s,H/2-d[1]*s],i*6);order.push(i)}
  order.sort((p,q)=>depth[q]-depth[p]);
  g.clearRect(0,0,W,H);const bg=g.createLinearGradient(0,0,0,H);bg.addColorStop(0,'#eef3fa');bg.addColorStop(1,'#d9e2ee');g.fillStyle=bg;g.fillRect(0,0,W,H);
  // sombra no chão
  g.fillStyle='rgba(20,40,70,.10)';g.beginPath();const fz=tf(c[0],c[1],0);g.ellipse(W/2+fz[0]*s,H/2-fz[1]*s,r*s*.75,r*s*.75*Math.max(.15,Math.abs(sp)),0,0,7);g.fill();
  for(const i of order){const k=.42+.58*lit[i],hl=seg[i]===sel&&sel>0,cc=hexRGB(T.hex[i]).map(v=>Math.round(hl?Math.min(255,v*k*.75+90):v*k)),f=`rgb(${cc})`;
   g.fillStyle=f;g.strokeStyle=f;g.lineWidth=.7;g.beginPath();g.moveTo(S[i*6],S[i*6+1]);g.lineTo(S[i*6+2],S[i*6+3]);g.lineTo(S[i*6+4],S[i*6+5]);g.closePath();g.fill();g.stroke()}
  if(o.overlay)o.overlay(g,W,H,dpr)}
 const req=()=>raf||(raf=requestAnimationFrame(paint));
 // peça sob o ponteiro: o triângulo visível mais à frente que contém o ponto
 function pick(e){if(!S)return-1;const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)*cv.width/r.width,y=(e.clientY-r.top)*cv.height/r.height;
  for(let k=order.length-1;k>=0;k--){const i=order[k],ax=S[i*6],ay=S[i*6+1],bx=S[i*6+2],by=S[i*6+3],qx=S[i*6+4],qy=S[i*6+5],
    d1=(x-bx)*(ay-by)-(ax-bx)*(y-by),d2=(x-qx)*(by-qy)-(bx-qx)*(y-qy),d3=(x-ax)*(qy-ay)-(qx-ax)*(y-ay);
   if(!((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0)))return seg[i]}
  return-1}
 cv.style.touchAction='none';
 cv.onpointerdown=e=>{const i=pick(e);cv.setPointerCapture(e.pointerId);o.pick(i);drag={x:e.clientX,y:e.clientY,seg:i>0&&!e.shiftKey?i:-1};cv.style.cursor=drag.seg>0?'ew-resize':'grabbing'};
 cv.onpointermove=e=>{if(!drag){const i=pick(e);cv.style.cursor=i>0?'pointer':'grab';return}const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
  if(drag.seg>0)o.turn(drag.seg,(dx-dy)*.8);else{st.yaw-=dx*.01;st.pitch=Math.min(1.5,Math.max(-.4,st.pitch+dy*.01));req()}};
 cv.onpointerup=cv.onpointercancel=()=>{drag=null;cv.style.cursor='grab';o.release&&o.release()};
 cv.onwheel=e=>{e.preventDefault();st.zoom=Math.min(6,Math.max(.4,st.zoom*(e.deltaY>0?.9:1.1)));req()};
 const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(req):null;ro&&ro.observe(cv);req();
 return{req,destroy(){ro&&ro.disconnect()}}}

/* ---------- editor ---------- */
// host: {cv, panel, C (C.params = params da peça), info(texto), msg(texto), changed()}
function mount(host){const {cv,panel,C}=host,P=()=>C.params;let R=null,key='',sel=-1,rec=null,kf=null,play=null,spd=1,video=null,vw=null;
 const ang={...ART.clean(P()).pose};
 const model=()=>ART.clean(P()).model,J=()=>ART.JOINTS[model()];
 function rig(){const k=ART.geoKey(P());if(k!==key){key=k;R=ART.rig(P())}return R}
 const mesh=()=>ART.posed(rig(),ang);
 const motions=()=>P().motions||(P().motions=[]);
 function setAng(id,v,from){const j=J()[id];if(!j)return;v=Math.round(Math.min(j[2],Math.max(j[1],v))*10)/10;if(ang[id]===v)return;ang[id]=v;
  if(rec&&from!=='play'){const t=(performance.now()-rec.t0)/1000,last=rec.last[id]||-1;rec.moved.add(id);
   if(t-last>=.08){rec.keys.push({t:+t.toFixed(3),a:{[id]:v}});rec.last[id]=t;if(rec.keys.length>=ART.MAXK-2){stopRec();host.msg('Gravação encerrada: chegou ao limite de quadros de uma rotina.')}}}
  const r=panel.querySelector(`input[data-aj="${id}"]`);if(r&&from!=='slider')r.value=v;const sv=panel.querySelector(`[data-av="${id}"]`);if(sv)sv.textContent=fmt(v);v3.req()}
 const v3=viewer(cv,{mesh,rig,sel:()=>sel,
  pick(i){if(i>0){sel=i;const id=rig().segs[i].id;panel.querySelectorAll('[data-jrow]').forEach(x=>x.classList.toggle('on',x.dataset.jrow===id));host.msg(`Arraste para mover: ${rig().segs[i].name}. Arraste o fundo para girar a vista.`)}
   else{sel=-1;panel.querySelectorAll('[data-jrow]').forEach(x=>x.classList.remove('on'))}v3.req()},
  turn(i,d){if(play)stop();const g=rig().segs[i];setAng(g.id,(ang[g.id]||0)+d)},
  overlay(g,W,H,dpr){if((!rec&&!play)||video)return;g.font=`700 ${13*dpr}px Inter,sans-serif`;g.fillStyle=rec?'#e74c3c':'#2d7ff9';
   const t=rec?((performance.now()-rec.t0)/1000).toFixed(1)+' s':play?((performance.now()-play.t0)/1000*spd).toFixed(1)+' s':'';
   g.beginPath();g.arc(16*dpr,16*dpr,6*dpr,0,7);g.fill();g.fillText((rec?'GRAVANDO ':video?'VÍDEO ':'TOCANDO ')+t,28*dpr,21*dpr)}});
 function info(){const T=mesh(),b=MESH.bounds(T);host.info(`📏 ${b.size.map(v=>v.toFixed(1)).join(' × ')} mm · ${rig().joints.length} articulações · ${rig().pins.length} pinos · ${motions().length} rotina(s)`)}

 /* ----- painel ----- */
 const esc2=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 function targetLabel(m){return m.target==='all'?'🧩 Grupo inteiro':'🔩 '+m.target.map(j=>J()[j]?.[0]||j).join(', ')}
 function render(){const js=J(),ms=motions();
  panel.innerHTML=`<h4 style="margin:8px 0 4px">🎛️ Articulações <span class="hint">(arraste a peça no 3D ou use os controles)</span></h4>
   <div class="ajs">${Object.entries(js).map(([id,[nm,mn,mx]])=>`<label class="ajr" data-jrow="${id}"><span>${nm}</span><input type="range" min="${mn}" max="${mx}" step="1" value="${ang[id]||0}" data-aj="${id}" aria-label="${nm}"><b data-av="${id}" class="no-tr">${fmt(ang[id]||0)}</b></label>`).join('')}</div>
   <div class="bar"><button class="b g" data-ae="zero">↺ Posição neutra</button><button class="b g" data-ae="thumb" title="A miniatura, a Mesa de Montagem e os projetos mostram a peça nesta pose">📸 Usar esta pose na prévia</button></div>
   <h4 style="margin:10px 0 4px">🎬 Rotinas de movimento</h4>
   <div class="bar"><button class="b ${rec?'':'k'}" data-ae="rec" style="${rec?'background:#e74c3c':''}">${rec?'⏹ Parar gravação':'⏺ Gravar movimento'}</button>
    <button class="b g" data-ae="kf"${rec?' disabled':''}>📌 Quadro-chave${kf?` (${kf.n})`:''}</button>${kf?'<button class="b g" data-ae="kfok">✔ Concluir quadros</button>':''}
    <label class="hint">a cada <input type="number" id="aekf" min=".2" max="10" step=".1" value="${kf?kf.dt:1}" style="width:52px"> s</label></div>
   <div class="bar"><button class="b k" data-ae="playon"${rec||!ms.some(m=>m.on)?' disabled':''}>▶ Tocar vinculadas</button><button class="b g" data-ae="stop"${play?'':' disabled'}>⏹ Parar</button>
    <label class="hint">velocidade <select id="aesp">${[.5,1,2].map(v=>`<option value="${v}"${v===spd?' selected':''}>${String(v).replace('.',',')}×</option>`).join('')}</select></label>
    <button class="b g" data-ae="video"${rec||play||!ms.some(m=>m.on)?' disabled':''}>🎞️ Vídeo (.webm)</button></div>
   <p class="hint">⏺ Gravar: mova as peças e pare; o movimento vira uma rotina das peças que você mexeu. 📌 Quadro-chave: posicione, marque, mude a pose e marque de novo; a rotina passa suavemente por cada quadro. Depois, vincule cada rotina ao <b>grupo inteiro</b> ou a <b>peças individuais</b>: só as peças vinculadas obedecem à rotina, e várias rotinas vinculadas tocam juntas.</p>
   <div class="amlist">${ms.length?ms.map((m,i)=>`<div class="amr${m.on?' on':''}"><div class="bar"><input class="no-tr" data-mn="${i}" value="${esc2(m.name)}" maxlength="40" aria-label="Nome da rotina">
     <span class="hint no-tr">⏱ ${ART.dur(m).toFixed(1).replace('.',',')} s · ${m.keys.length} quadros</span>
     <button class="b g" data-mp="${i}" title="Tocar só esta rotina">▶</button><button class="b" style="background:#c0392b" data-md="${i}" aria-label="Excluir rotina">🗑</button></div>
     <div class="bar amt"><label class="ck"><input type="checkbox" data-mo="${i}"${m.on?' checked':''}> 🔗 Vinculada</label><label class="ck"><input type="checkbox" data-ml="${i}"${m.loop?' checked':''}> 🔁 Repetir</label>
      <span class="hint">Move:</span><label class="chip"><input type="checkbox" data-mall="${i}"${m.target==='all'?' checked':''}> 🧩 Grupo inteiro</label>
      ${Object.entries(js).map(([id,[nm]])=>`<label class="chip"><input type="checkbox" data-mj="${i}:${id}"${m.target!=='all'&&m.target.includes(id)?' checked':''}${m.target==='all'?' disabled':''}> ${nm}</label>`).join('')}</div>
     <div class="hint amtl">${targetLabel(m)}</div></div>`).join(''):'<p class="hint">Nenhuma rotina ainda.</p>'}</div>
   <div class="bar"><button class="b g" data-ae="presets">➕ Rotinas de exemplo</button></div>`;
  typeof applyLang==='function'&&applyLang(panel);info()}
 function addMotion(m){const ms=motions();if(ms.length>=ART.MAXM){host.msg(`Limite de ${ART.MAXM} rotinas por peça.`);return false}const c=ART.cleanMotion(model(),m);if(!c)return false;ms.push(c);host.changed();return true}
 function startRec(){if(play)stop();rec={t0:performance.now(),keys:[{t:0,a:{...ang}}],last:{},moved:new Set()};tick();render();host.msg('Gravando: mova as peças (no 3D ou nos controles). Clique em ⏹ para terminar.')}
 function stopRec(){if(!rec)return;const t=(performance.now()-rec.t0)/1000,r=rec;rec=null;
  if(!r.moved.size){render();return host.msg('Nada foi movido durante a gravação.')}
  const fin={};for(const id of r.moved)fin[id]=ang[id];r.keys.push({t:+t.toFixed(3),a:fin});
  const n=motions().filter(m=>/^Gravação \d+$/.test(m.name)).length+1;
  if(addMotion({name:'Gravação '+n,target:[...r.moved],loop:false,on:true,keys:r.keys}))host.msg(`Rotina «Gravação ${n}» criada e vinculada a: ${[...r.moved].map(j=>J()[j][0]).join(', ')}.`);render()}
 function keyframe(){const dt=Math.min(10,Math.max(.2,+(panel.querySelector('#aekf')||{}).value||1));
  if(!kf){const n=motions().filter(m=>/^Quadros \d+$/.test(m.name)).length+1;kf={name:'Quadros '+n,keys:[{t:0,a:{...ang}}],n:1,dt}}
  else{kf.dt=dt;kf.keys.push({t:+(kf.keys[kf.keys.length-1].t+dt).toFixed(3),a:{...ang}});kf.n++}
  render();host.msg(`Quadro ${kf.n} marcado. Mude a pose e marque o próximo, ou clique em ✔ Concluir quadros.`)}
 function kfDone(){if(!kf)return;const k=kf;kf=null;if(k.keys.length<2){render();return host.msg('Marque pelo menos dois quadros.')}
  // alvo: as juntas que mudam entre os quadros
  const mv=Object.keys(J()).filter(id=>k.keys.some(q=>Math.abs((q.a[id]||0)-(k.keys[0].a[id]||0))>.5));
  if(addMotion({name:k.name,target:mv.length?mv:'all',loop:false,on:true,keys:k.keys}))host.msg(`Rotina «${k.name}» criada com ${k.keys.length} quadros.`);render()}
 function start(list,o={}){if(!list.length)return;if(rec)stopRec();play={t0:performance.now(),list,...o};render();tick()}
 function stop(){if(!play)return;const p=play;play=null;p.onEnd&&p.onEnd();render();v3.req()}
 function tick(){if(!rec&&!play)return v3.req();
  if(play){const t=(performance.now()-play.t0)/1000*spd,a=ART.mix(play.list,t,ang);for(const [id,v] of Object.entries(a))setAng(id,v,'play');
   if(ART.done(play.list,t)||(play.max&&t>=play.max))return stop()}
  v3.req();requestAnimationFrame(tick)}
 // vídeo da rotina: grava o próprio canvas enquanto as rotinas vinculadas tocam
 async function makeVideo(){const list=motions().filter(m=>m.on);if(!list.length)return;
  if(typeof MediaRecorder==='undefined'||!cv.captureStream)return host.msg('Este navegador não grava vídeo do canvas. Use Chrome, Edge ou Firefox.');
  if(typeof UGC!=='undefined'&&!await UGC.ok('exportar'))return;
  const loopOnly=list.every(m=>m.loop),max=loopOnly?Math.min(20,Math.max(4,...list.map(m=>ART.dur(m)*2))):Math.min(60,Math.max(...list.map(m=>m.loop?0:ART.dur(m)))+.6);
  const type=['video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'video/webm',st=cv.captureStream(30),mr=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:4e6}),parts=[];
  mr.ondataavailable=e=>e.data.size&&parts.push(e.data);
  mr.onstop=()=>{video=null;const b=new Blob(parts,{type:'video/webm'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=(typeof P3!=='undefined'?P3.slug(C.name||'peca-articulada'):'peca-articulada')+'-rotina.webm';
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);host.msg('Vídeo da rotina baixado (.webm).');render()};
  video=mr;mr.start(200);start(list,{max:max/spd,onEnd:()=>setTimeout(()=>mr.state!=='inactive'&&mr.stop(),300)});host.msg('Gravando o vídeo das rotinas vinculadas…')}

 panel.oninput=e=>{const t=e.target,d=t.dataset;
  if(d.aj){if(play)stop();setAng(d.aj,+t.value,'slider');return}
  if(d.mn!=null){motions()[+d.mn].name=t.value.slice(0,40);host.changed();return}
  if(t.id==='aesp'){spd=+t.value;return}};
 panel.onchange=e=>{const t=e.target,d=t.dataset,ms=motions();
  if(d.mo!=null){ms[+d.mo].on=t.checked;host.changed();return render()}
  if(d.ml!=null){ms[+d.ml].loop=t.checked;host.changed();return render()}
  if(d.mall!=null){const m=ms[+d.mall];m.target=t.checked?'all':Object.keys(J());host.changed();return render()}
  if(d.mj){const [i,id]=d.mj.split(':'),m=ms[+i];let L=m.target==='all'?Object.keys(J()):[...m.target];L=t.checked?[...new Set([...L,id])]:L.filter(x=>x!==id);
   if(!L.length){t.checked=true;return host.msg('A rotina precisa mover pelo menos uma peça.')}m.target=L;host.changed();return render()}};
 panel.onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset,ms=motions();
  if(d.ae==='rec')return rec?stopRec():startRec();
  if(d.ae==='kf'){if(play)stop();return keyframe()}if(d.ae==='kfok')return kfDone();
  if(d.ae==='playon')return start(ms.filter(m=>m.on));
  if(d.ae==='stop'){if(video&&video.state!=='inactive')return stop();return stop()}
  if(d.ae==='video')return makeVideo().catch(x=>host.msg('⚠ '+ERR.msg(x)));
  if(d.ae==='zero'){if(play)stop();for(const id of Object.keys(J()))setAng(id,0);return}
  if(d.ae==='thumb'){P().pose={...ang};host.changed(true);return host.msg('Pose salva para a miniatura e as montagens (salve a peça para guardar).')}
  if(d.ae==='presets'){const have=new Set(ms.map(m=>m.name));let n=0;for(const m of ART.presets(model()))if(!have.has(m.name)&&addMotion(m))n++;
   render();return host.msg(n?`${n} rotina(s) de exemplo adicionada(s). Toque em ▶ Tocar vinculadas.`:'As rotinas de exemplo já estão na lista.')}
  if(d.mp!=null){const m=ms[+d.mp];return start([{...m,target:m.target}])}
  if(d.md!=null){if(play)stop();ms.splice(+d.md,1);host.changed();return render()}};
 render();
 return{mesh,pose:()=>({...ang}),refresh(){if(ART.clean(P()).model!==R?.p.model){for(const k of Object.keys(ang))delete ang[k];Object.assign(ang,ART.clean(P()).pose);render()}info();v3.req()},
  destroy(){rec=null;if(play)play=null;v3.destroy()}}}
return{mount,viewer}})();
window.ARTED=ARTED;
