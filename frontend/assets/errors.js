'use strict';
/* Erros no navegador: nenhuma mensagem técnica chega ao usuário.
   - Mensagens escritas pelo próprio app (new Error('texto') e as da API com status < 500) aparecem como estão.
   - Qualquer outra falha (TypeError, erro de SDK, câmera, etc.) é relatada em POST /api/errors e o usuário vê só o código
     (E-<id do registro>), que o administrador encontra em 🔔 Erros do sistema.
   Carregado antes dos demais scripts, também dentro do BrickMaster (iframe). */
const ERR=(()=>{
 const GENERIC='Ocorreu um erro inesperado.',seen=new Map();let sent=0;
 const token=()=>{try{return JSON.parse(localStorage.getItem('bnb.token'))}catch{return null}};
 const isUser=x=>x&&(x.user===true||(x.constructor===Error&&typeof x.message==='string'&&x.message&&!x.tech));
 function notice(code){const d=document.createElement('div');d.className='errnote no-tr';d.setAttribute('role','alert');
  d.textContent=`⚠ ${GENERIC} Código do erro: ${code}. Se precisar de ajuda, informe este código.`;
  d.style.cssText='position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:120;background:#2c3e50;color:#fff;padding:10px 14px;border-radius:12px;font:600 13px system-ui,sans-serif;max-width:92vw;box-shadow:0 6px 20px #0006;cursor:pointer';
  d.onclick=()=>d.remove();document.body.append(d);setTimeout(()=>d.remove(),12000)}
 async function report(x,where){
  const message=String(x&&x.name?`${x.name}: ${x.message}`:(x&&x.message)||x||'erro').slice(0,2000);
  if(seen.has(message))return seen.get(message);if(++sent>8)return null;
  const p=(async()=>{try{const t=token(),r=await fetch('/api/errors',{method:'POST',headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},
    body:JSON.stringify({message,stack:String(x&&x.stack||'').slice(0,8000),where:String(where||location.pathname).slice(0,300)})});
    const c=r.ok?(await r.json()).code:null;if(c)notice(c);return c}catch{return null}})();
  seen.set(message,p);return p}
 // texto que pode ser mostrado ao usuário; falhas técnicas são relatadas e viram um aviso com o código
 function msg(x){if(isUser(x))return x.message;report(x);return GENERIC+' O código do erro aparece em seguida.'}
 // erro com mensagem para o usuário (usado por api())
 function user(text,extra){const e=new Error(text);e.user=true;Object.assign(e,extra||{});return e}
 const ignore=m=>/ResizeObserver loop|^Script error\.?$/i.test(m||'');
 addEventListener('error',e=>{if(ignore(e.message)||(e.filename&&!e.filename.startsWith(location.origin)))return;report(e.error||e.message,e.filename&&e.filename.replace(location.origin,'')+':'+e.lineno);e.preventDefault()});
 addEventListener('unhandledrejection',e=>{const x=e.reason;e.preventDefault();
  if(x&&x.user){typeof toast==='function'&&toast('⚠ '+x.message);return}report(x,'promise')});
 return {msg,report,user,GENERIC}})();
