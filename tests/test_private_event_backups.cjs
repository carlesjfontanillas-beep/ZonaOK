const test=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
function quotaDB(){const db=new DatabaseSync(':memory:');return {prepare(sql){const stmt=db.prepare(sql);let params=[];return {bind(...v){params=v;return this;},async run(){return {meta:{changes:Number(stmt.run(...params).changes)}};},async first(){return stmt.get(...params)||null;}};}};}
const {privateDeviceRecord,privateBackupKeys,encryptPrivateBackup,decryptPrivateBackup,privateBackupSync,privateLocalSnapshot,privateEditedSnapshot,samePrivateSnapshot,syncPrivateSnapshot}=require('../zonaok-amistosos.js');
const secret='a'.repeat(64),other='b'.repeat(64),kind='friendlies',storageKey='local';
const row={id:'private-example',venue:'PRIVATE VENUE',date:'2026-12-20'};
const encodeRows=rows=>JSON.stringify({rows}),decodeRows=raw=>JSON.parse(raw).rows;
function device(){
 const entries=new Map(),storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
 return {storage,client:{localStorage:storage,crypto:webcrypto}};
}
function server(){
 const files=new Map();let writes=0,fail=false;
 return {files,get writes(){return writes;},set fail(x){fail=x;},async fetch(url,options){
   if(fail)return new Response('error',{status:503});
   const key=options.headers.Authorization+url,old=files.get(key);
   if(options.method==='GET')return old?Response.json(old):new Response('missing',{status:404});
   const {sha,packet}=JSON.parse(options.body);
   if(sha!==(old?.sha||null))return new Response('conflict',{status:409});
   files.set(key,{sha:(++writes).toString(16).padStart(40,'0'),packet});return Response.json({confirmed:true});
 }};
}
const sync=(dev,srv,key=secret)=>privateBackupSync({...dev.client,fetch:srv.fetch.bind(srv)},{kind,storageKey,secret:key,api:'https://example.test/backup',decodeRows,encodeRows,restore(){}});
test('private ciphertext cannot be decrypted with another device key or event type',async()=>{
 const a=await privateBackupKeys(webcrypto,secret),b=await privateBackupKeys(webcrypto,other);
 assert.notEqual(a.access,b.access);
 const raw=encodeRows([row]),p=await encryptPrivateBackup(webcrypto,a.key,kind,raw);
 assert.equal(JSON.stringify(p).includes(row.venue),false);
 assert.equal(await decryptPrivateBackup(webcrypto,a.key,kind,p),raw);
 await assert.rejects(decryptPrivateBackup(webcrypto,b.key,kind,p));
 await assert.rejects(decryptPrivateBackup(webcrypto,a.key,'trainings',p));
});
test('migration, restore, update, delete, no redundant GitHub writes and device isolation',async()=>{
 const a=device(),b=device(),srv=server();
 a.storage.setItem(storageKey,encodeRows([row]));
 assert.equal(await sync(a,srv),'saved');assert.equal(srv.writes,1);
 assert.equal(await sync(a,srv),'saved');assert.equal(srv.writes,1);
 assert.equal(await sync(b,srv,other),'empty');assert.equal(b.storage.getItem(storageKey),null);
 a.storage.removeItem(storageKey);await sync(a,srv);assert.deepEqual(decodeRows(a.storage.getItem(storageKey)),[row]);
 a.storage.setItem(storageKey,encodeRows([{...row,venue:'edited'}]));await sync(a,srv);assert.equal(srv.writes,2);
 a.storage.setItem(storageKey,encodeRows([]));await sync(a,srv);assert.equal(srv.writes,3);
 a.storage.removeItem(storageKey);await sync(a,srv);assert.deepEqual(decodeRows(a.storage.getItem(storageKey)),[]);
});
test('failed remote write leaves local records intact and retries',async()=>{
 const a=device(),srv=server();a.storage.setItem(storageKey,encodeRows([row]));srv.fail=true;
 await assert.rejects(sync(a,srv));assert.deepEqual(decodeRows(a.storage.getItem(storageKey)),[row]);assert.equal(srv.writes,0);
 srv.fail=false;await sync(a,srv);assert.equal(srv.writes,1);
});
test('worker routes device backups to separate private GitHub paths; no public records or credentials exposed',async()=>{
 const {default:worker}=await import('../cloudflare/zonaok-trainings/worker.mjs');
 const original=global.fetch,files=new Map(),calls=[];
 global.fetch=async(url,options)=>{
   calls.push({url,method:options.method});
   assert.equal(options.headers.Authorization,'Bearer github_pat_server_test_token');
   if(options.method==='GET')return files.has(url)?Response.json(files.get(url)):new Response('',{status:404});
   const p=JSON.parse(options.body);
   files.set(url,{sha:'c'.repeat(40),content:p.content,encoding:'base64'});
   return new Response('',{status:201});
 };
 try{
   const env={PRIVATE_BACKUP_GITHUB_TOKEN:'github_pat_server_test_token',TRAININGS:quotaDB()},origin='https://carlesjfontanillas-beep.github.io';
   const accessA=(await privateBackupKeys(webcrypto,secret)).access,accessB=(await privateBackupKeys(webcrypto,other)).access;
   const packet=await encryptPrivateBackup(webcrypto,(await privateBackupKeys(webcrypto,secret)).key,kind,encodeRows([row]));
   const call=(access,method,body,site=origin)=>worker.fetch(new Request('https://worker.test/v1/private-backups/friendlies',{method,headers:{origin:site,Authorization:'Bearer '+access,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
   assert.equal((await call(accessA,'POST',{sha:null,packet})).status,200);
   assert.equal((await call(accessB,'GET')).status,404);
   const response=await call(accessA,'GET');assert.equal(response.status,200);assert.deepEqual((await response.json()).packet,packet);
   assert.equal((await call(accessA,'POST',{sha:null,packet})).status,409);
   assert.equal((await call(accessA,'GET',null,'https://evil.test')).status,403);
   assert.ok(calls.every(c=>c.url.startsWith('https://api.github.com/repos/carlesjfontanillas-beep/ZonaOK-Dades/contents/private-event-backups/v1/')));
   assert.equal(JSON.stringify([...files.values()]).includes(row.venue),false);
   for(let i=0;i<26;i++)await call(accessA,'GET');
   assert.equal((await call(accessA,'GET')).status,429);
 }finally{global.fetch=original;}
});

const spec={kind,storageKey,decodeRows,encodeRows};
const syncRecord=(record,srv)=>syncPrivateSnapshot({crypto:webcrypto,fetch:srv.fetch.bind(srv)},spec,record,secret,'https://example.test/backup');
test('an empty or corrupt legacy localStorage must not replace a populated cloud copy',async()=>{
 const srv=server(),dev=device();
 dev.storage.setItem(storageKey,encodeRows([row]));await sync(dev,srv);
 for(const local of [null,encodeRows([]),'invalid JSON']){
   // The actual migration uses an unacknowledged snapshot even if a stale
   // acknowledgement exists in the old localStorage.
   const initial=privateLocalSnapshot(local,decodeRows),restored=await syncRecord(initial,srv);
   assert.equal(restored.error,null);
   assert.deepEqual(decodeRows(restored.snapshot.raw),[row]);
 }
 assert.equal(srv.writes,1);
});
test('durable offline edits survive a localStorage reset and only real deletion empties the cloud',async()=>{
 const srv=server();
 let local=privateLocalSnapshot(null,decodeRows);
 local=privateEditedSnapshot(local,null,encodeRows([row]),decodeRows);
 srv.fail=true;
 let offline=await syncRecord(local,srv);
 assert(offline.error);assert.deepEqual(decodeRows(offline.snapshot.raw),[row]);
 // The record is retrieved from the independent store on a new app instance.
 let reloaded=JSON.parse(JSON.stringify(offline.snapshot));
 assert(samePrivateSnapshot(reloaded,offline.snapshot));
 srv.fail=false;
 let online=await syncRecord(reloaded,srv);assert.equal(online.error,null);assert.equal(srv.writes,1);
 assert.deepEqual(decodeRows(online.snapshot.raw),[row]);
 let deletion=privateEditedSnapshot(online.snapshot,online.snapshot.raw,encodeRows([]),decodeRows);
 let deleted=await syncRecord(deletion,srv);assert.equal(deleted.error,null);assert.equal(srv.writes,2);
 let recovered=await syncRecord(privateLocalSnapshot(null,decodeRows),srv);
 assert.deepEqual(decodeRows(recovered.snapshot.raw),[]);
});
test('concurrent stale edits cannot overwrite a newer durable snapshot; migrated deletions stay deleted',async()=>{
 const srv=server(),dev=device(),second={...row,id:'other-local'};
 dev.storage.setItem(storageKey,encodeRows([row,second]));await sync(dev,srv);
 const legacy=privateLocalSnapshot(encodeRows([row]),decodeRows);
 const deleted=privateEditedSnapshot(legacy,legacy.raw,encodeRows([]),decodeRows);
 assert.throws(()=>privateEditedSnapshot(deleted,legacy.raw,encodeRows([second]),decodeRows));
 const result=await syncRecord(deleted,srv);assert.equal(result.error,null);
 assert.deepEqual(decodeRows(result.snapshot.raw),[second]);
});

test('the per-installation store retains complete snapshots and keys after localStorage is cleared',async()=>{
 const entries=new Map();
 // Small asynchronous IndexedDB test double exercising the actual transaction helper.
 const indexedDB={open(){const req={};queueMicrotask(()=>{
   req.result={close(){},transaction(){
     const tx={abort(){queueMicrotask(()=>tx.onabort?.());},objectStore(){return {
       get(field){const r={};queueMicrotask(()=>{r.result=entries.has(field)?structuredClone(entries.get(field)):undefined;r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return r;},
       put(value,field){entries.set(field,structuredClone(value));return {};}
     };}};
     return tx;
   }};req.onsuccess?.();
 });return req;}};
 const specKey='events:friendlies';
 await privateDeviceRecord(indexedDB,'key',()=>secret);
 const raw=encodeRows([row]);
 await privateDeviceRecord(indexedDB,specKey,()=>privateLocalSnapshot(raw,decodeRows));
 const dev=device();dev.storage.setItem(storageKey,raw);dev.storage.removeItem(storageKey);
 assert.equal(dev.storage.getItem(storageKey),null);
 assert.equal(await privateDeviceRecord(indexedDB,'key'),secret);
 const persisted=await privateDeviceRecord(indexedDB,specKey);
 assert.deepEqual(decodeRows(persisted.raw),[row]);
 const updated=await privateDeviceRecord(indexedDB,specKey,current=>privateEditedSnapshot(current,current.raw,encodeRows([]),decodeRows));
 assert.deepEqual(updated.deleted,[row.id]);
 assert.deepEqual(decodeRows((await privateDeviceRecord(indexedDB,specKey)).raw),[]);
});
