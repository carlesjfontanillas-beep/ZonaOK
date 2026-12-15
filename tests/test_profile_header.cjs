const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');

for(const page of ['index.html','favorits.html','notificacions.html','jugadors.html']){
 const html=read(page), mast=html.match(/<div class="zok-header-actions">[\s\S]*?<\/details>\s*<\/div>/)?.[0];
 assert.ok(mast,page);
 const profile=mast.slice(mast.indexOf('<details'));
 assert.match(mast,/class="zok-home-top"[\s\S]*<details class="zok-profile">/);
 assert.match(profile,/aria-label="Perfil d’usuari"/);
 assert.match(profile,/href="favorits\.html[^"]*"[^>]*>.*Favorits<\/a>/);
 assert.match(profile,/href="notificacions\.html[^"]*"[^>]*>.*Notificacions<\/a>/);
 assert.match(profile,/id="refresh-home"[^>]*>.*Actualitzar<\/(?:button|a)>/);
 assert.equal((html.match(/id="refresh-home"/g)||[]).length,1);
 assert.match(html,/zonaok-profile\.css/);
 assert.match(html,/zonaok-profile\.js/);
 assert.match(html,/zonaok-admin-device\.js/);
}
const listeners={};let focused=false;
const summary={focus(){focused=true}};
const profile={open:true,querySelector:()=>summary,contains:target=>target.inside};
const doc={querySelector:()=>profile,addEventListener:(k,fn)=>{listeners[k]=fn}};
vm.runInNewContext(read('zonaok-profile.js'),{document:doc,window:doc});
const click=(inside,action=false)=>listeners.click({target:{inside,closest:()=>action}});
click(true);assert.equal(profile.open,true);
click(false);assert.equal(profile.open,false);
profile.open=true;
listeners.keydown({key:'Escape',preventDefault(){}});
assert.equal(profile.open,false);assert.equal(focused,true);
profile.open=true;click(true,true);assert.equal(profile.open,false);
profile.open=true;listeners.pageshow();assert.equal(profile.open,false);
const css=read('zonaok-profile.css');
assert.match(css,/\.zok-profile-panel \[hidden\]\{display:none!important\}/);
console.log('Perfil: quatre capçaleres, accessos originals i tancament verificats.');
