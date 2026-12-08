'use strict';
/* 🔔 Erros do sistema (só administrador): sino na barra superior com a contagem de erros abertos, atualizada a cada minuto,
   e janela com o histórico (filtros, detalhe técnico, marcar como resolvido). Depende de app.js (api, LS, esc, $, openWin, applyLang). */
(()=>{
const bar=$('#bar');if(!bar)return;
const bell=document.createElement('button');bell.id='bell';bell.className='no-tr';bell.hidden=true;bell.title='Erros do sistema';bell.setAttribute('aria-label','Erros do sistema');
bar.insertBefore(bell,$('#me'));
let timer=null,admin=false;
const fmt=d=>d?new Date(d).toLocaleString(LS.get('lang','pt-BR'),{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
async function poll(){if(!admin)return;try{const s=await api('/api/admin/errors/summary');bell.textContent=s.open?`🔔 ${s.open}`:'🔔';
  bell.classList.toggle('hot',s.open>0);bell.title=s.open?`${s.open} erro(s) aberto(s) · ${s.last24h} nas últimas 24 h`:'Nenhum erro aberto'}catch{}}
async function check(){admin=false;if(LS.get('token'))try{admin=(await api('/api/me')).role==='admin'}catch{}
 bell.hidden=!admin;clearInterval(timer);if(admin){poll();timer=setInterval(poll,60000)}}
const MOD={id:'errors',icon:'🚨',title:'Erros do sistema',color:'#c0392b',w:820,h:600,render:errMod};
bell.onclick=()=>openWin(MOD);

function errMod(el){const F={status:'open',source:'',q:''};
 const list=async()=>{el.innerHTML=`<div class="bar"><select data-f="status"><option value="open">Abertos</option><option value="resolved">Resolvidos</option><option value="all">Todos</option></select>
   <select data-f="source"><option value="">Todas as origens</option>${['api','ai','front','chat','catalog','pagamento'].map(s=>`<option>${s}</option>`).join('')}</select>
   <input data-f="q" placeholder="Código (E-123) ou texto" class="no-tr" value="${esc(F.q)}" style="flex:1"><button class="b" data-a="go">🔎</button><button class="b" data-a="all" style="background:#27ae60">✓ Resolver todos</button></div><div class="errl"><p class="hint">Carregando…</p></div>`;
  $('[data-f=status]',el).value=F.status;$('[data-f=source]',el).value=F.source;applyLang(el);
  try{const rows=await api(`/api/admin/errors?status=${F.status}&source=${encodeURIComponent(F.source)}&q=${encodeURIComponent(F.q)}`);
   $('.errl',el).innerHTML=rows.length?`<table class="errt"><tr><th>Código</th><th>Última vez</th><th>Origem</th><th>Onde</th><th>Mensagem</th><th>×</th></tr>`+
    rows.map(r=>`<tr data-id="${r.id}" class="${r.resolved?'ok':''}"><td class="no-tr"><b>${esc(r.code)}</b></td><td class="no-tr">${fmt(r.last_at)}</td><td class="no-tr">${esc(r.source)}${r.status?' · '+r.status:''}</td>
     <td class="no-tr">${esc((r.method?r.method+' ':'')+(r.path||''))}</td><td class="no-tr msg">${esc(r.message)}</td><td class="no-tr">${r.hits}</td></tr>`).join('')+'</table>':'<p>✅ Nenhum erro com esses filtros.</p>';applyLang($('.errl',el))}
  catch(x){$('.errl',el).textContent='⚠ '+ERR.msg(x)}};
 const item=async id=>{try{const r=await api('/api/admin/errors/'+id);
   el.innerHTML=`<div class="bar"><button class="b" data-a="back">◀ Voltar</button><button class="b" data-a="res" data-v="${r.resolved?0:1}" style="background:${r.resolved?'#6b7c8c':'#27ae60'}">${r.resolved?'↺ Reabrir':'✓ Marcar como resolvido'}</button><button class="b g" data-a="copy">📋 Copiar</button></div>
   <h3 class="no-tr" style="margin:6px 0">${esc(r.code)} · ${esc(r.source)}${r.status?' · HTTP '+r.status:''}</h3>
   <p class="hint no-tr">Primeira vez ${fmt(r.at)} · última ${fmt(r.last_at)} · ${r.hits} ocorrência(s)${r.user_email?' · usuário '+esc(r.user_email):''}${r.resolved?' · resolvido '+fmt(r.resolved_at):''}</p>
   <p class="no-tr"><b>${esc((r.method?r.method+' ':'')+(r.path||''))}</b></p><pre class="errpre no-tr">${esc(r.message)}\n\n${esc(r.detail||'')}</pre>
   ${r.ua?`<p class="hint no-tr">${esc(r.ua)}</p>`:''}<p class="hint">Chaves, tokens e senhas são removidos antes de gravar.</p>`;el.__cur=r;applyLang(el)}
  catch(x){el.innerHTML=`<p>⚠ ${esc(ERR.msg(x))}</p>`}};
 el.onchange=e=>{const f=e.target.dataset.f;if(f&&f!=='q'){F[f]=e.target.value;list()}};
 el.onkeydown=e=>{if(e.target.dataset.f==='q'&&e.key==='Enter'){F.q=e.target.value.trim();list()}};
 el.onclick=async e=>{const t=e.target.closest('[data-a],tr[data-id]');if(!t)return;
  try{if(t.dataset.id)return item(+t.dataset.id);const a=t.dataset.a;
   if(a==='go'){F.q=$('[data-f=q]',el).value.trim();return list()}
   if(a==='back')return list();
   if(a==='all'&&confirm('Marcar todos os erros abertos como resolvidos?')){await api('/api/admin/errors/resolve-all',{method:'POST'});poll();return list()}
   if(a==='res'){await api(`/api/admin/errors/${el.__cur.id}/resolve`,{method:'POST',body:JSON.stringify({resolved:t.dataset.v==='1'})});poll();return item(el.__cur.id)}
   if(a==='copy'){const r=el.__cur;await navigator.clipboard.writeText(`${r.code} ${r.source} ${r.method||''} ${r.path||''}\n${r.message}\n\n${r.detail||''}`);toast('Copiado.')}}
  catch(x){toast('⚠ '+ERR.msg(x))}};
 list()}

window.ADMIN={check,poll};check();
addEventListener('storage',e=>{if(e.key==='bnb.token')check()});
})();
