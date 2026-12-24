import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import worker from '../cloudflare/zonaok-trainings/worker.mjs';
let db=new DatabaseSync(':memory:');
const D1={prepare(sql){const stmt=()=>db.prepare(sql);const methods=args=>({async run(){return {meta:{changes:Number(stmt().run(...args).changes)}}},async first(){return stmt().get(...args)},async all(){return {results:stmt().all(...args)}}});return {...methods([]),bind(...args){return methods(args)}}}};
const admin='A'.repeat(43),env={CONTACT_ENABLED:'yes',TRAININGS:D1,TRAINING_PUBLISH_KEY:admin};
const origin='https://carlesjfontanillas-beep.github.io';
// Use a separately constructed valid creator credential, confirmed below through the existing invite route.
const invite=await worker.fetch(new Request('https://test.example/v1/trainings',{method:'POST',headers:{origin,'Content-Type':'application/json',Authorization:'Bearer '+admin},body:JSON.stringify({action:'invite'})}),env);
assert.equal(invite.status,200);const creator=(await invite.json()).token;
const call=async(p,{token,ip='fake-ip',source=origin,method='POST',off=false,path='/v1/contact'}={})=>{
 const r=await worker.fetch(new Request('https://test.example'+path,{method,headers:{origin:source,'Content-Type':'application/json','CF-Connecting-IP':ip,...(token?{Authorization:'Bearer '+token}:{})},...(method==='POST'?{body:JSON.stringify(p)}:{})}),off?{...env,CONTACT_ENABLED:'no'}:env);
 return {status:r.status,...await r.json()};};
const id=crypto.randomUUID(),msg={action:'send',id,name:'Persona de prova',phone:'+34 600 000 000',message:'Prova sintètica <script>alert(1)</script>',website:''};
assert.equal((await call(msg,{off:true})).status,503);
assert.equal((await call(msg,{source:'https://evil.example'})).status,403);
assert.equal((await call({action:'list',offset:0},{method:'GET'})).status,405);
assert.equal((await call({...msg,phone:'123'})).status,422);
assert.equal((await call({...msg,website:'bot'})).status,422);
assert.deepEqual(await call(msg),{status:200,schema:'zonaok-contact-v1',id,confirmed:true});
assert.equal((await call(msg)).status,200);assert.equal((await call({...msg,message:'Canvi'})).status,409);
for(const token of [undefined,creator,'C'.repeat(43)]){
 for(const p of [{action:'list',offset:0},{action:'count'},{action:'read',id},{action:'delete',id}]){
  const res=await call(p,{token});assert.equal(res.status,403);assert.equal(res.rows,undefined);assert.equal(res.total,undefined);
 }
}
assert.deepEqual(await call({action:'count'},{token:admin}),{status:200,schema:'zonaok-contact-v1',total:1,unread:1});
let r=await call({action:'list',offset:0},{token:admin});assert.equal(r.rows.length,1);assert.equal(r.rows[0].name,msg.name);assert.equal(r.rows[0].message,msg.message);assert.equal(r.rows[0].phone,msg.phone);
r=await call({action:'read',id},{token:admin});assert.equal(r.unread,0);
r=await call({action:'delete',id},{token:admin});assert.equal(r.total,0);
for(let i=0;i<2;i++)assert.equal((await call({...msg,id:crypto.randomUUID()})).status,200);
assert.equal((await call({...msg,id:crypto.randomUUID()})).status,429);
assert.equal((await call({...msg,id:crypto.randomUUID()},{ip:'second-ip'})).status,200);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM private_contact_v1').get().n,3);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM private_contact_quota_v1 WHERE bucket LIKE '%fake-ip%'").get().n,0);
console.log('PASS private submission, exact retry, field validation, admin only/creator denied, read/delete, rate limit, origin, no raw IP');
