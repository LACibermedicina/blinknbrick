// node --test: tratadores "on…" não podem devolver false sem querer (isso cancela a tecla/clique).
// Ex.: onkeydown=e=>e.key==='Enter'&&enviar() bloqueava a digitação no chat da Comunidade.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
test('sem on…=e=>cond&&ação em teclado, clique ou entrada',()=>{const dir=path.join(__dirname,'../frontend/assets'),bad=[];
 for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.js'))){fs.readFileSync(path.join(dir,f),'utf8').split('\n').forEach((l,i)=>{
  if(/\.on(keydown|keypress|keyup|click|mousedown|pointerdown|input|submit|beforeinput)=\(?\w*\)?=>\s*(?!\{)[^;]*&&/.test(l))bad.push(`${f}:${i+1}`)})}
 assert.deepEqual(bad,[],'use chaves: e=>{if(cond)ação()}')});
