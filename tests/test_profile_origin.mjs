import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../cloudflare/zonaok-trainings/worker.mjs';
const source=fs.readFileSync(new URL('../zonaok-profile-sync.js',import.meta.url),'utf8');
const db=new DatabaseSync(':memory:');
const query=(sql,args=[])=>({async first(){return db.prepare(sql).get(...args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},async all(){return {results:db.prepare(sql).all(...args)}},_sql:sql,_args:args});
const D1={prepare(sql){return {...query(sql),bind(...args){return query(sql,args)}}},async batch(stmts){db.exec('BEGIN');try{const results=stmts.map(s=>({meta:{changes:Number(db.prepare(s._sql).run(...s._args).changes)}}));db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
const env={PROFILE_SYNC_ENABLED:'yes',TRAININGS:D1,TRAINING_PUBLISH_KEY:'TEST ONLY'};
const clone=structuredClone,plain=v=>JSON.parse(JSON.stringify(v));
let i=0;
function device(name,id,photo,legacy=false,campus=false){
 const storage=new Map([['ZONAOK_FAVORITS_V1',JSON.stringify({clubs:[name]})],['ZONAOK_NAV_ORDER_V1',JSON.stringify([name])]]);
 const metadata=new Map(),history=[],reads=[],fault={failRead:0,conditionalOnly:false,rate:false};
 const campusId='campus-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 const rows=campus?['2027-01-03','2027-01-08'].map((date,n)=>({id:id+'-'+n,type:'Campus',campusId,campusName:'Campus sintètic',date,time:'08:45',venue:name,category:'Aleví',durationMinutes:540,cardColor:'#ddddff'})):[{id,type:'Tecnificació',date:'2027-01-03',time:'10:00',venue:name,category:'Aleví'}];
 let events={friendlies:{raw:'[]',rows:[]},trainings:{raw:JSON.stringify(rows),rows,notes:{[rows[0].id]:'nota '+name}},invites:{raw:'[]',rows:[]},photos:{[campus?campusId:id]:photo}};
 const readEvents=({includePhotos=true}={})=>({...clone(events),photos:includePhotos?clone(events.photos):null});
 const fakeDB={open(){let req={};queueMicrotask(()=>{req.result={close(){},transaction(){const tx={};const write=(k,v,del)=>{if(del)metadata.delete(k);else metadata.set(k,clone(v));const r={};queueMicrotask(()=>tx.oncomplete?.());return r};tx.objectStore=()=>({get(k){const r={result:clone(metadata.get(k))};queueMicrotask(()=>tx.oncomplete?.());return r},put(v,k){return write(k,v,false)},delete(k){return write(k,null,true)}});return tx}};req.onsuccess?.()});return req}};
 const context={indexedDB:fakeDB,crypto,TextEncoder,TextDecoder,AbortController,Event,CustomEvent,Date,JSON,Uint8Array,btoa,atob,console,structuredClone,navigator:{},setTimeout,clearTimeout,setInterval:()=>0,addEventListener(){},dispatchEvent(){},document:{hidden:false,querySelector(){return null},addEventListener(){}},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
  ZonaOKProfileEvents:{async snapshot(o){return readEvents(o)},async apply(expected,r,notes,invites,photos){assert.deepEqual(plain(expected),plain(readEvents({includePhotos:expected.photos!==null})));events={friendlies:{raw:JSON.stringify(r.friendlies),rows:clone(r.friendlies)},trainings:{raw:JSON.stringify(r.trainings),rows:clone(r.trainings),notes:clone(notes)},invites:{raw:JSON.stringify(invites),rows:clone(invites)},photos:photos===null?events.photos:clone(photos)}}},
  fetch:async(url,opt)=>{const body=JSON.parse(opt.body);history.push(body.action);if(body.action==='read'){reads.push({conditional:!!body.ifRev});if(fault.rate)return new Response(JSON.stringify({error:'rate'}),{status:429});if(fault.failRead-->0||fault.conditionalOnly&&!body.ifRev)return new Response(JSON.stringify({error:'storage_unavailable'}),{status:503});}const req=new Request(url,{...opt,headers:{...opt.headers,Origin:'https://carlesjfontanillas-beep.github.io','CF-Connecting-IP':'test'+(++i)}});const res=await worker.fetch(req,env);if(legacy&&body.action==='availability')return new Response(JSON.stringify({schema:'zonaok-profile-sync-v1',enabled:true}),{status:200});return res;}
 };
 vm.createContext(context);vm.runInContext(source,context);return {api:context.ZonaOKProfileSync,storage,event:()=>plain(events),history,reads,fault};
}
const p1={value:'data:image/jpeg;base64,'+'A'.repeat(200000),state:{source:'data:image/png;base64,'+'B'.repeat(1200000),zoom:1.75}};
const p2={value:'data:image/jpeg;base64,CCCC',state:{source:'data:image/png;base64,DDDD',zoom:1.25}};
const one=device('ORIGEN','event-origin-1234',p1,false,true),two=device('ANTIC','event-old-456789',p2);
await one.api.create();const code=await one.api.invite();const before=two.history.length;await two.api.link(code);
assert.equal(two.history.slice(before).includes('write'),false,'receiving device never uploads previous local data');
assert.deepEqual(two.event().trainings.rows,one.event().trainings.rows);
assert.equal(two.event().trainings.rows.length,2);assert.equal(two.event().trainings.rows[0].type,'Campus');assert.equal(two.event().trainings.rows[0].campusId,two.event().trainings.rows[1].campusId);assert.equal(two.event().trainings.rows[0].durationMinutes,540);
assert.deepEqual(two.event().photos,one.event().photos);
assert.deepEqual(JSON.parse(two.storage.get('ZONAOK_FAVORITS_V1')).clubs,['ORIGEN']);
assert.deepEqual(JSON.parse(two.storage.get('ZONAOK_NAV_ORDER_V1')),['ORIGEN']);
two.storage.set('ZONAOK_FAVORITS_V1',JSON.stringify({clubs:['ANTIC']}));
await one.api.publishOrigin();await two.api.sync();
assert.deepEqual(JSON.parse(two.storage.get('ZONAOK_FAVORITS_V1')).clubs,['ORIGEN'],'existing linked device adopts new source generation');
assert.deepEqual(two.event().photos,one.event().photos);
// Replicate a tournament favourite that was removed, then reselected on
// the same linked device. The old server tombstone is not a new edit.
const favKey='ZONAOK_FAVORITS_V1';
const pick={programId:'patins-de-gel-4x4-caldes-2026',categoryId:'alevi',teamName:'La Picadinha'};
const pickOn=(d,programs)=>d.storage.set(favKey,JSON.stringify({...JSON.parse(d.storage.get(favKey)),programs}));
const picks=d=>JSON.parse(d.storage.get(favKey)).programs||[];
pickOn(one,[pick]);await one.api.sync();await two.api.sync();assert.deepEqual(picks(two),[pick]);
pickOn(one,[]);await one.api.sync();await two.api.sync();assert.deepEqual(picks(two),[]);
pickOn(two,[pick]);await two.api.sync();assert.deepEqual(picks(two),[pick],'reselecting a previously removed team must not resurrect its old deletion');
await one.api.sync();assert.deepEqual(picks(one),[pick]);
for(let i=0;i<2;i++){await two.api.sync();await one.api.sync();assert.deepEqual(picks(two),[pick]);assert.deepEqual(picks(one),[pick]);}
// Deliberate removal from either device still propagates normally.
pickOn(two,[]);await two.api.sync();await one.api.sync();assert.deepEqual(picks(one),[]);
// Listing and issuing an invite on an already-confirmed revision should
// not download the full encrypted photo archive again, even over mobile.
one.fault.conditionalOnly=true;one.fault.failRead=1;
const seenBefore=one.reads.length;
const list=await one.api.devices();assert.ok(list.length>=2);
assert.equal(one.reads.length-seenBefore,2,'a single temporary read fault is retried once');
const recoveredCode=await one.api.invite();assert.match(recoveredCode,/^ZOK-I1\./);
assert.ok(one.reads.slice(seenBefore).every(r=>r.conditional));
one.fault.conditionalOnly=false;
one.fault.rate=true;const rateBefore=one.reads.length;
await assert.rejects(one.api.devices(),/Massa intents/);assert.equal(one.reads.length-rateBefore,1,'rate limit must not be retried');
one.fault.rate=false;
// A previous backend without the extended capability does not delete recipient photos.
const old1=device('PRIMER','event-legacy-1234',p1,true),old2=device('SEGON','event-legacy-5678',p2,true);
await old1.api.create();await old2.api.link(await old1.api.invite());
assert.deepEqual(old2.event().trainings.rows,old1.event().trainings.rows);
assert.deepEqual(old2.event().photos,{'event-legacy-5678':p2});
assert.match(old2.api.status(),/Fotos pendents/);
console.log('PASS actual create, invite, link, origin replacement, automatic resync, identical encrypted photo and legacy-safe pending');
