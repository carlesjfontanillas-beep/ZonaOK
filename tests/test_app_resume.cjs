'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const script=readFileSync(require.resolve('../zonaok-app-resume.js'),'utf8');
function harness(opts={}){
 const changes=[],calls=[],events={},docEvents={};let now=1000;
 const source=new URL(opts.url||'https://example.test/ZonaOK/?tab=home');
 const location={href:source.href,hash:source.hash,pathname:source.pathname,replace:x=>changes.push(x)};
 const document={hidden:false,busy:false,querySelector:s=>s.startsWith('meta')?{content:'old'}:document.busy,addEventListener:(k,v)=>docEvents[k]=v};
 const window={location,navigator:{onLine:!opts.offline,standalone:true},
   setTimeout,clearTimeout,addEventListener:(k,v)=>events[k]=v,
   get localStorage(){throw Error('no storage access');},
   async fetch(url,options){calls.push([url,options]);if(opts.error)throw Error('network');
     return {ok:true,headers:{get:()=> 'text/html'},text:async()=>opts.body??'<meta name="zonaok-app-shell" content="new">'};}};
 runInNewContext(script,{window,document,URL,AbortController,Date:{now:()=>now}});
 return {changes,calls,events,docEvents,document,advance:ms=>{now+=ms;}};
}
const tick=()=>new Promise(setImmediate);
test('tornar d’una pàgina restaurada comprova la versió i reemplaça només la vista antiga',async()=>{
 const h=harness();h.events.pageshow({persisted:false});assert.equal(h.calls.length,0);
 h.events.pageshow({persisted:true});h.events.pageshow({persisted:true});await tick();
 assert.equal(h.calls.length,1);assert.equal(h.calls[0][1].cache,'no-store');
 assert.equal(h.calls[0][0],'https://example.test/ZonaOK/index.html?shell-check=1000');
 assert.deepEqual(h.changes,['https://example.test/ZonaOK/?tab=home&zok-app=new']);
});
test('reprendre la PWA després de deu minuts activa un únic control',async()=>{
 const h=harness();h.document.hidden=true;h.docEvents.visibilitychange();h.advance(600001);
 h.document.hidden=false;h.docEvents.visibilitychange();await tick();assert.equal(h.changes.length,1);
});
test('mateixa versió, respostes sense marca, desconnexió, formularis i enllaços amb dades no recarreguen',async()=>{
 for(const opts of [{body:'<meta name="zonaok-app-shell" content="old">'},{body:'antics'},{error:true},{offline:true},{url:'https://example.test/ZonaOK/#draft'},{url:'https://example.test/ZonaOK/?zok-app=new'}]){
   const h=harness(opts);h.events.pageshow({persisted:true});await tick();assert.equal(h.changes.length,0);
 }
 const h=harness();h.events.pageshow({persisted:true});h.document.busy=true;await tick();assert.equal(h.changes.length,0);
});
