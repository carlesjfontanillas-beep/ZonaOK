import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker from '../cloudflare/zonaok-trainings/worker.mjs';
let db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const D1={
 prepare(sql){const stmt=()=>db.prepare(sql);const methods=args=>({async run(){return {meta:{changes:Number(stmt().run(...args).changes)}}},async first(){return stmt().get(...args)},async all(){return {results:stmt().all(...args)}},rawRun(){return {meta:{changes:Number(stmt().run(...args).changes)}}}});return {...methods([]),bind(...args){return methods(args)}}},
 async batch(stmts){db.exec('BEGIN');try{const result=stmts.map(s=>s.rawRun());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
};
const admin='A'.repeat(43),env={CONTACT_ENABLED:'yes',TRAININGS:D1,TRAINING_PUBLISH_KEY:admin};
const origin='https://carlesjfontanillas-beep.github.io';
const call=async(p,{token,ip='fake-ip',source=origin,method='POST',off=false,path='/v1/contact'}={})=>{
 const r=await worker.fetch(new Request('https://test.example'+path,{method,headers:{origin:source,'Content-Type':'application/json','CF-Connecting-IP':ip,...(token?{Authorization:'Bearer '+token}:{})},...(method==='POST'?{body:JSON.stringify(p)}:{})}),off?{...env,CONTACT_ENABLED:'no'}:env);
 assert.equal(r.headers.get('Cache-Control'),'no-store');return {status:r.status,...await r.json()};};
const invite=await call({action:'invite'},{token:admin,path:'/v1/trainings'});assert.equal(invite.status,200);const creator=invite.token;
const makeReceipt=async()=>{const id=crypto.randomUUID(),secret=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');
 const receiptHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('ZonaOK contact receipt v1:'+id+':'+secret))).toString('hex');return {id,secret,receiptHash};};
const a=await makeReceipt(),b=await makeReceipt(),legacy=crypto.randomUUID(),replyId=crypto.randomUUID();
const message=(id,hash)=>({action:'send',id,name:'Persona de prova',phone:'+34 600 000 000',message:'Prova sintètica',website:'',...(hash?{receiptHash:hash}:{})});
assert.equal((await call(message(legacy))).status,200); // existing inbox unchanged
assert.equal((await call(message(legacy,a.receiptHash))).status,409); // legacy ID cannot be claimed
assert.equal((await call(message(a.id,'garbage'))).status,422);
assert.deepEqual(await call(message(a.id,a.receiptHash)),{status:200,schema:'zonaok-contact-v1',id:a.id,confirmed:true,receipt:true});
assert.equal((await call(message(a.id,a.receiptHash))).status,200); // exact retry
assert.equal((await call(message(a.id,b.receiptHash))).status,409); // no hash replacement
assert.equal((await call(message(a.id))).status,409); // no downgrade
assert.equal((await call(message(b.id,b.receiptHash))).status,200);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM private_contact_receipts_v1').get().n,2);
assert.equal(db.prepare('SELECT receipt_hash FROM private_contact_receipts_v1 WHERE id=?').get(a.id).receipt_hash,a.receiptHash);
assert.notEqual(db.prepare('SELECT receipt_hash FROM private_contact_receipts_v1 WHERE id=?').get(a.id).receipt_hash,a.secret);
const own=()=>({action:'my-replies',receipts:[{id:a.id,secret:a.secret}]});
let r=await call(own());assert.equal(r.rows.length,1);assert.deepEqual(r.rows[0],{id:a.id,replyId:null,message:null,repliedAt:null,read:0});
assert.equal((await call({action:'my-replies',receipts:[{id:a.id,secret:b.secret}]})).rows.length,0);
assert.equal((await call({action:'my-replies',receipts:[{id:b.id,secret:a.secret}]})).rows.length,0);
assert.equal((await call({action:'my-replies',receipts:[{id:a.id,secret:a.receiptHash}]})).rows.length,0); // hash alone not a capability
assert.equal((await call({action:'my-replies',receipts:[{id:a.id,secret:'bad'}]})).status,422);
assert.equal((await call({action:'my-replies',receipts:[{id:a.id,secret:a.secret},{id:a.id,secret:a.secret}]})).status,422);
assert.equal((await call({action:'my-replies',receipts:Array.from({length:41},()=>({id:crypto.randomUUID(),secret:a.secret}))})).status,422);
assert.equal((await call(own(),{method:'GET'})).status,405);
assert.equal((await call(own(),{source:'https://evil.example'})).status,403);
const reply={action:'reply',id:a.id,replyId,message:'Resposta sintètica privada'};
for(const token of [undefined,creator,'C'.repeat(43)]){
 assert.equal((await call(reply,{token})).status,403);
 assert.equal((await call({action:'list',offset:0},{token})).status,403);
}
assert.equal((await call({...reply,id:legacy},{token:admin})).status,404);
assert.equal((await call({...reply,message:'x'.repeat(2001)},{token:admin})).status,422);
let sent=await call(reply,{token:admin});assert.equal(sent.status,200);assert.equal(sent.id,a.id);assert.equal(sent.replyId,replyId);
assert.deepEqual(await call(reply,{token:admin}),sent); // no duplicate reply
assert.equal((await call({...reply,message:'Una altra resposta'},{token:admin})).status,409);
assert.equal((await call({...reply,replyId:crypto.randomUUID()},{token:admin})).status,409);
r=await call(own());assert.deepEqual(r.rows[0],{id:a.id,replyId,message:reply.message,repliedAt:sent.repliedAt,read:0});
const forbidden=['name','phone','receipt_hash','secret','receiptHash'];for(const k of forbidden)assert.equal(Object.hasOwn(r.rows[0],k),false);
assert.equal((await call({action:'my-replies',receipts:[{id:b.id,secret:b.secret}]})).rows[0].replyId,null);
r=await call({action:'list',offset:0},{token:admin});const row=r.rows.find(x=>x.id===a.id);assert.equal(row.canReply,1);assert.equal(row.reply,reply.message);assert.equal(row.replyId,replyId);
assert.equal(r.rows.find(x=>x.id===legacy).canReply,0);assert.equal(JSON.stringify(r).includes(a.receiptHash),false);
assert.equal((await call({action:'reply-read',id:a.id,secret:b.secret,replyId})).status,403);
assert.equal((await call({action:'reply-read',id:a.id,secret:a.secret,replyId:crypto.randomUUID()})).status,403);
const mark={action:'reply-read',id:a.id,secret:a.secret,replyId};
assert.equal((await call(mark)).status,200);assert.equal((await call(mark)).status,200);assert.equal((await call(own())).rows[0].read,1);
assert.equal((await call({action:'delete',id:a.id},{token:admin})).status,200);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM private_contact_receipts_v1 WHERE id=?').get(a.id).n,0);
assert.deepEqual((await call(own())).rows,[]);
assert.equal((await call(mark)).status,403);
assert.equal((await call(message(crypto.randomUUID()),{ip:'fake-ip'})).status,429);
const quotaIP='capability-quota-test-only';
for(let i=0;i<120;i++)assert.equal((await call(own(),{ip:quotaIP})).status,200);
assert.equal((await call(own(),{ip:quotaIP})).status,429);
assert.equal((await call(mark,{ip:quotaIP})).status,429);
assert.equal((await call(message(crypto.randomUUID()),{ip:quotaIP})).status,200); // read quota does not block legitimate send
assert.equal((await call(own(),{ip:'different-safe-ip'})).status,200);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM private_contact_quota_v1 WHERE bucket LIKE '%capability-quota-test-only%'").get().n,0);
const global=db.prepare("SELECT bucket FROM private_contact_quota_v1 WHERE bucket LIKE 'receipt-global:%' ORDER BY expires DESC LIMIT 1").get().bucket;
db.prepare('UPDATE private_contact_quota_v1 SET hits=2000 WHERE bucket=?').run(global);
assert.equal((await call(own(),{ip:'another-safe-ip'})).status,429);

console.log('PASS legacy contact, receipt atomic insertion, capability hash, cross-receipt isolation, no public GET, admin-only single immutable reply, idempotent retry/read, delete cascade, quotas/origin, no private contact details or hash in sender read');
