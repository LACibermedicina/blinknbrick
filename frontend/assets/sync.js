'use strict';
/* Sincronização com a nuvem: projetos do BrickMaster e notas da Agenda vão para /api/data/{kind} da conta.
   Cada sincronização lê a cópia da nuvem, junta com a do navegador item a item (vence a alteração mais recente,
   `upd`) respeitando as exclusões (lápides `del`), grava o resultado nos dois lados e avisa o desktop.
   Depende de app.js (api, LS, toast) e bm-core.js (BM). A função merge é pura e tem testes (tests/sync.test.js). */
const SYNC=(()=>{
const KEEP=90*864e5,ISO=/^\d{4}-\d{2}-\d{2}$/;

/* L e R: {items:[{id,upd,...}], del:{id:ms}} → {items, del}. Mantém a ordem local; itens novos da nuvem vão para o fim. */
function merge(L,R,now=Date.now()){const del={},by=new Map(),n=v=>Number.isFinite(+v)?+v:0;
 for(const d of [L&&L.del,R&&R.del])if(d&&typeof d==='object')for(const [k,v] of Object.entries(d))del[k]=Math.max(del[k]||0,n(v));
 for(const it of [...(L&&L.items||[]),...(R&&R.items||[])]){if(!it||typeof it!=='object'||it.id==null)continue;const k=String(it.id),c=by.get(k);
  if(!c||n(it.upd)>n(c.upd))by.set(k,it)}
 const items=[...by.values()].filter(it=>!(String(it.id) in del&&del[String(it.id)]>=n(it.upd)));
 for(const k of Object.keys(del))if(now-del[k]>KEEP)delete del[k];
 return{items,del}}

if(typeof window==='undefined')return{merge};

/* ---------- o que sincroniza ---------- */
const raw=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??d}catch{return d}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
const KINDS={
 projects:{key:'bm',del:'bm.del',clean:p=>{try{return{...BM.clean(p),id:String(p.id).slice(0,40),upd:+p.upd||0,...(p.imp?{imp:true,from:String(p.from||'').slice(0,80)}:{})}}catch{return null}}},
 agenda:{key:'bnb.agenda',del:'bnb.agenda.del',clean:x=>x&&x.id!=null&&typeof x.t==='string'&&Array.isArray(x.days)?
  {id:x.id,t:x.t.slice(0,500),days:x.days.filter(d=>typeof d==='string'&&ISO.test(d)).slice(0,60),upd:+x.upd||0}:null}};
const local=k=>{const K=KINDS[k],a=raw(K.key,[]),d=raw(K.del,{});return{items:Array.isArray(a)?a:[],del:d&&typeof d==='object'&&!Array.isArray(d)?d:{}}};
const fromCloud=(k,b)=>b&&typeof b==='object'&&Array.isArray(b.items)?{items:b.items.map(KINDS[k].clean).filter(Boolean),del:b.del&&typeof b.del==='object'?b.del:{}}:{items:[],del:{}};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

/* ---------- conta dona dos dados deste navegador ---------- */
const sub=t=>{try{return String(JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub)}catch{return null}};

const st={busy:false,again:false,last:0,err:'',on:true};let timer=null;
const emit=()=>dispatchEvent(new CustomEvent('bnb:sync',{detail:{...st}}));

async function once(k,first){const L=first==='replace'?{items:[],del:{}}:local(k),cloud=await api('/api/data/'+k),R=fromCloud(k,cloud),M=merge(L,R);
 if(!same(M.items,local(k).items)||!same(M.del,local(k).del)){if(!put(KINDS[k].key,M.items))throw new Error('Sem espaço no navegador para os dados da nuvem.');put(KINDS[k].del,M.del);return{M,cloud,changed:true}}
 return{M,cloud,changed:false}}

async function now(){const tk=LS.get('token');if(!tk||!st.on)return;if(st.busy){st.again=true;return}
 st.busy=true;st.err='';emit();
 try{const me=sub(tk),owner=LS.get('syncOwner',null);let first=null;
  if(owner&&owner!==me&&(local('projects').items.length||local('agenda').items.length))
   first=confirm('Este navegador tem projetos e notas de outra conta. Juntar com a conta que acabou de entrar?\n\nOK = juntar · Cancelar = trocar pelos dados desta conta')?'merge':'replace';
  let changed=false;
  for(const k of Object.keys(KINDS)){const r=await once(k,first);changed=changed||r.changed;
   const body={v:1,items:r.M.items,del:r.M.del};if(!same(body,r.cloud))await api('/api/data/'+k,{method:'PUT',body:JSON.stringify(body)})}
  LS.set('syncOwner',me);st.last=Date.now();
  if(changed){window.DESK&&DESK.changed(true);dispatchEvent(new Event('bnb:data'))}}
 catch(x){st.err=ERR.msg(x);if(/Sessão|Conta não/.test(ERR.msg(x)))st.on=false;else if(!/grande/.test(ERR.msg(x)))console.warn('sync',x)}
 finally{st.busy=false;emit();if(st.again){st.again=false;soon()}}}
function soon(ms=2500){clearTimeout(timer);timer=setTimeout(now,ms)}
function start(){st.on=true;st.err='';now()}

// alterações feitas em outra janela do mesmo site (a janela BrickMaster é um iframe) chegam pelo evento storage
addEventListener('storage',e=>{if(e.key==='bm'||e.key==='bm.del')soon()});
addEventListener('focus',()=>soon(300));
setInterval(()=>document.visibilityState==='visible'&&now(),60000);
setTimeout(now,1500);
return{merge,now,soon,start,state:()=>({...st})}})();
if(typeof module!=='undefined')module.exports=SYNC;else window.SYNC=SYNC;
