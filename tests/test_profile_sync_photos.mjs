import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker from '../cloudflare/zonaok-trainings/worker.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const c=require('../zonaok-profile-sync.js');
const db=new DatabaseSync(':memory:');
const query=(sql,args=[])=>({async first(){return db.prepare(sql).get(...args)},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},async all(){return {results:db.prepare(sql).all(...args)}},_sql:sql,_args:args});
const D1={prepare(sql){return {...query(sql),bind(...args){return query(sql,args)}}},async batch(stmts){db.exec('BEGIN');try{const results=stmts.map(s=>({meta:{changes:Number(db.prepare(s._sql).run(...s._args).changes)}}));db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
const env={PROFILE_SYNC_ENABLED:'yes',TRAININGS:D1,TRAINING_PUBLISH_KEY:'TEST ONLY'};
const remoteURL=process.env.ZONAOK_PROFILE_SMOKE_URL;
if(remoteURL){
 const u=new URL(remoteURL);
 if(u.protocol!=='https:'||u.pathname!=='/v1/profile-sync'||u.search||u.hash||!/(^|\.)workers\.dev$/.test(u.hostname))throw Error('Use an exact HTTPS Workers preview/production profile-sync URL only.');
 if(process.env.ZONAOK_PROFILE_SMOKE_CONFIRM!=='SYNTHETIC_PROFILES_ONLY')throw Error('Explicit confirmation required: synthetic profiles only.');
}
const random=n=>Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('hex');
const a=p=>new Uint8Array(Buffer.from(p,'hex'));
const profile=random(16),raw=crypto.getRandomValues(new Uint8Array(32)),schema='zonaok-profile-document-v1',aad=(p,e)=>schema+':'+p+':'+e;
let counter=0;
if(remoteURL)console.log('SMOKE synthetic profile ID:',profile);
async function call(action,p,extra={},d){
 const req=new Request(remoteURL||'https://example.test/v1/profile-sync',{method:'POST',headers:{origin:'https://carlesjfontanillas-beep.github.io','Content-Type':'application/json',...(!remoteURL?{'CF-Connecting-IP':'test'+(++counter)}:{}),...(d?{Authorization:'Bearer '+d.id+'.'+d.secret}:{})},body:JSON.stringify({action,profile:p,chunked:true,...extra})});
 const res=remoteURL?await fetch(req):await worker.fetch(req,env);return {status:res.status,...await res.json()};
}
async function dev(p,k){const id=random(16),secret=random(32),keys=await c.rsaPair();return {id,secret,...keys,wire:{id,hash:await c.verifier(p,'device',id,secret),pub:keys.pub,wrap:await c.wrap(keys.pub,k)}}}
if(remoteURL){const available=await call('availability',profile);assert.equal(available.status,200,JSON.stringify(available));assert.equal(available.enabled,true);}
const d1=await dev(profile,raw),rec=await c.rsaPair(),rs=random(32),proof=await c.proof(profile,'recovery','',rs),rkey=await c.derive(profile,'recovery','',rs);
const data={schema,data:{'["events","trainings","test-event-1234"]':{v:{id:'test-event-1234',venue:'PRIVATE VENUE'}},'["photos","trainings","test-event-1234"]':{v:{value:'data:image/jpeg;base64,'+'A'.repeat(320000),state:{source:'data:image/png;base64,'+'B'.repeat(1900000),zoom:1.75}}},'["photos","trainings","test-event-5678"]':{v:{value:'data:image/jpeg;base64,'+'C'.repeat(320000),state:{source:'data:image/png;base64,'+'D'.repeat(1900000),zoom:1.25}}}}};
const recovery={hash:await c.verifier(profile,'recovery','',proof),pub:rec.pub,wrap:await c.wrap(rec.pub,raw),sealed:await c.seal(rkey,'recovery:'+profile,rec.priv)};
let r=await call('create',profile,{device:d1.wire,recovery,packet:await c.seal(raw,aad(profile,1),data)});assert.equal(r.status,200,JSON.stringify(r));
assert.equal((await call('read',profile)).status,401);
assert.equal((await call('read',profile,{}, {id:d1.id,secret:random(32)})).status,401);
r=await call('read',profile,{},d1);assert.equal(r.status,200);assert.deepEqual(await c.unseal(await c.unwrap(d1.priv,r.wrap),aad(profile,1),r.packet),data);
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM private_profiles_v1').all()).includes('PRIVATE VENUE'));
assert.ok(db.prepare('SELECT count(*) n FROM private_profile_chunks_v1').get().n>5);
assert.ok(db.prepare('SELECT max(bytes) n FROM private_profile_chunks_v1').get().n<=480000);
assert.equal((await call('read',profile,{chunked:false},d1)).error,'upgrade_required');
assert.equal((await call('write',profile,{chunked:false,rev:r.rev,epoch:r.epoch,packet:r.packet},d1)).error,'upgrade_required');
const unchanged=await call('read',profile,{ifRev:r.rev,ifEpoch:r.epoch},d1);assert.equal(unchanged.unchanged,true);assert.equal(unchanged.packet,undefined);
assert.equal((await call('read',profile,{ifRev:r.rev,ifEpoch:r.epoch+1},d1)).packet.ciphertext,r.packet.ciphertext);
const invite=random(16),is=random(32),ip=await c.proof(profile,'invite',invite,is),iKey=await c.derive(profile,'invite',invite,is);
assert.notEqual(ip,Buffer.from(iKey).toString('hex'));
r=await call('invite',profile,{rev:1,epoch:1,invite,hash:await c.verifier(profile,'invite',invite,ip),sealed:await c.seal(iKey,'invite:'+profile+':'+invite,Buffer.from(raw).toString('base64'))},d1);assert.equal(r.status,200);
assert.equal((await call('invite-read',profile,{invite,secret:is})).status,401);
r=await call('invite-read',profile,{invite,secret:ip});assert.equal(r.status,200);
const raw2=new Uint8Array(Buffer.from(await c.unseal(iKey,'invite:'+profile+':'+invite,r.sealed),'base64'));
assert.deepEqual(raw2,raw);
const d2=await dev(profile,raw2);
const join={invite,secret:ip,rev:r.rev,epoch:r.epoch,device:d2.wire};r=await call('join',profile,join);assert.equal(r.status,200);
assert.equal((await call('join',profile,join)).status,401);
r=await call('read',profile,{},d2);assert.equal(r.status,200);
assert.deepEqual(await c.unseal(await c.unwrap(d2.priv,r.wrap),aad(profile,1),r.packet),data);
const old=r;
const data2={schema,data:{...data.data,'["fav","clubs","BARÇA"]':{v:true}}};
r=await call('write',profile,{rev:r.rev,epoch:1,packet:await c.seal(raw,aad(profile,1),data2)},d2);assert.equal(r.status,200);
assert.equal((await call('write',profile,{rev:old.rev,epoch:1,packet:old.packet},d1)).status,409);
r=await call('read',profile,{},d1);const next=crypto.getRandomValues(new Uint8Array(32));
const revoke={rev:r.rev,epoch:r.epoch,target:d2.id,wraps:{[d1.id]:await c.wrap(d1.pub,next)},recoveryWrap:await c.wrap(rec.pub,next),packet:await c.seal(next,aad(profile,2),data2)};
assert.equal((await call('revoke',profile,revoke,d1)).status,200);
assert.equal((await call('read',profile,{},d2)).status,401);
r=await call('read',profile,{},d1);
await assert.rejects(c.unseal(raw,aad(profile,2),r.packet));assert.deepEqual(await c.unseal(await c.unwrap(d1.priv,r.wrap),aad(profile,2),r.packet),data2);
assert.equal((await call('recover-read',profile,{secret:rs})).status,401);
r=await call('recover-read',profile,{secret:proof});assert.equal(r.status,200);
const pk=await c.unseal(rkey,'recovery:'+profile,r.sealed),recovered=await c.unwrap(pk,r.wrap);
assert.deepEqual(recovered,next);
const d3=await dev(profile,recovered);
assert.equal((await call('recover',profile,{secret:proof,rev:r.rev,epoch:r.epoch,device:d3.wire})).status,200);
r=await call('read',profile,{},d3);assert.deepEqual(await c.unseal(await c.unwrap(d3.priv,r.wrap),aad(profile,2),r.packet),data2);
const p2=random(16);if(remoteURL)console.log('SMOKE synthetic profile ID:',p2);
const other=await dev(p2,raw),rec2=await c.rsaPair(),s2=random(32),proof2=await c.proof(p2,'recovery','',s2);
const secondRec={hash:await c.verifier(p2,'recovery','',proof2),pub:rec2.pub,wrap:await c.wrap(rec2.pub,raw),sealed:await c.seal(await c.derive(p2,'recovery','',s2),'recovery:'+p2,rec2.priv)};
assert.equal((await call('create',p2,{device:other.wire,recovery:secondRec,packet:await c.seal(raw,aad(p2,1),{schema,data:{}})})).status,200);
assert.equal((await call('read',profile,{},other)).status,401);
assert.equal((await call('read',p2,{},d1)).status,401);
assert.equal((await call('read',p2,{},other)).status,200);
// Change recovery code and rotate encryption, invalidating the old master secret.
r=await call('read',profile,{},d1);
const key3=crypto.getRandomValues(new Uint8Array(32)),np=await c.rsaPair(),ns=random(32),npf=await c.proof(profile,'recovery','',ns);
const nrec={hash:await c.verifier(profile,'recovery','',npf),pub:np.pub,wrap:await c.wrap(np.pub,key3),sealed:await c.seal(await c.derive(profile,'recovery','',ns),'recovery:'+profile,np.priv)};
assert.equal((await call('rotate-recovery',profile,{rev:r.rev,epoch:r.epoch,wraps:{[d1.id]:await c.wrap(d1.pub,key3),[d3.id]:await c.wrap(d3.pub,key3)},recovery:nrec,packet:await c.seal(key3,aad(profile,3),data2)},d1)).status,200);
assert.equal((await call('recover-read',profile,{secret:proof})).status,401);
assert.equal((await call('recover-read',profile,{secret:npf})).status,200);
r=await call('read',profile,{},d3);
assert.deepEqual(await c.unseal(await c.unwrap(d3.priv,r.wrap),aad(profile,3),r.packet),data2);
const key4=crypto.getRandomValues(new Uint8Array(32));
assert.equal((await call('revoke',profile,{rev:r.rev,epoch:r.epoch,target:d3.id,wraps:{[d1.id]:await c.wrap(d1.pub,key4)},recoveryWrap:await c.wrap(np.pub,key4),packet:await c.seal(key4,aad(profile,4),data2)},d3)).status,200);
assert.equal((await call('read',profile,{},d3)).status,401);

const key='["events","trainings","test-event-1234"]',B={[key]:{v:{id:'test-event-1234'}}};
let m=c.merge(B,{},B);assert.equal(m.merged[key].deleted,true);
m=c.merge(B,{}, {[key]:{v:{id:'test-event-1234',venue:'different'}}});assert.equal(m.conflicts.length,1);
m=c.merge(B,{}, {[key]:{v:{id:'test-event-1234',venue:'different'}}},{[key]:'remote'});assert.equal(m.merged[key].v.venue,'different');
// Shrink after deleting photos: old chunks disappear but transport v2 remains protected.
r=await call('read',profile,{},d1);
const small=await c.seal(key4,aad(profile,r.epoch),{schema,data:{}});
assert.equal((await call('write',profile,{packet:small,rev:r.rev,epoch:r.epoch},d1)).status,200);
assert.equal(db.prepare('SELECT count(*) n FROM private_profile_chunks_v1 WHERE id=?').get(profile).n,0);
assert.equal((await call('read',profile,{chunked:false},d1)).error,'upgrade_required');
assert.deepEqual((await call('read',profile,{},d1)).packet,small);
// Quota rejection must leave the small valid snapshot unchanged.
const before=await call('read',profile,{},d1);
const oversized=await c.seal(key4,aad(profile,before.epoch),data);
db.prepare('INSERT INTO private_profile_chunks_v1(id,ref,n,bytes,ciphertext) VALUES(?,?,?,?,?)').run(p2,'synthetic-quota-fixture',0,200000000,'ABCD');
assert.equal((await call('write',profile,{packet:oversized,rev:before.rev,epoch:before.epoch},d1)).status,409);
assert.deepEqual((await call('read',profile,{},d1)).packet,small);
db.prepare('DELETE FROM private_profile_chunks_v1 WHERE ref=?').run('synthetic-quota-fixture');
// An injected D1 transaction failure after update must roll back both state and chunks.
db.exec("CREATE TRIGGER reject_test_chunk BEFORE INSERT ON private_profile_chunks_v1 BEGIN SELECT RAISE(ABORT, 'test transaction failure'); END");
assert.equal((await call('write',profile,{packet:oversized,rev:before.rev,epoch:before.epoch},d1)).status,503);
assert.deepEqual((await call('read',profile,{},d1)).packet,small);
assert.equal(db.prepare('SELECT count(*) n FROM private_profile_chunks_v1 WHERE id=?').get(profile).n,0);
db.exec('DROP TRIGGER reject_test_chunk');
assert.equal((await call('write',profile,{packet:oversized,rev:before.rev,epoch:before.epoch},d1)).status,200);
// Simultaneous writers based on one rev: exactly one may succeed.
const concurrent=await call('read',profile,{},d1);
const aPacket=await c.seal(key4,aad(profile,concurrent.epoch),{...data,variant:'a'});
const bPacket=await c.seal(key4,aad(profile,concurrent.epoch),{...data,variant:'b'});
const writePacket=packet=>call('write',profile,{packet,rev:concurrent.rev,epoch:concurrent.epoch},d1);
const both=await Promise.all([writePacket(aPacket),writePacket(bPacket)]);
assert.deepEqual(both.map(x=>x.status).sort(),[200,409]);
assert.deepEqual((await call('read',profile,{},d1)).packet,both[0].status===200?aPacket:bPacket);
assert.equal(db.prepare('SELECT count(distinct ref) n FROM private_profile_chunks_v1 WHERE id=?').get(profile).n,1);
console.log('PASS profile quota, D1 transaction rollback, true concurrent CAS, unique current chunk generation');

console.log('PASS create/auth, E2E ciphertext, distinct proof, one-time invite, CAS concurrent write, revoke + rotate, recovery after rotation, two isolated actual profiles, recovery rotation, self revoke, tombstone and conflict');

if(remoteURL)console.log('Cleanup only these IDs: DELETE FROM private_profiles_v1 WHERE id IN (\''+profile+'\',\''+p2+'\');');

