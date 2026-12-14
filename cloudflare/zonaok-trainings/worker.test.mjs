import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './worker.mjs';
const credentials='A'.repeat(43), origin='https://carlesjfontanillas-beep.github.io';
const url='https://test.invalid/v1/trainings';
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const TRAININGS={prepare(q){const stmt=db.prepare(q);return {all:async()=>({results:stmt.all()}),bind(...a){return {first:async()=>stmt.get(...a),all:async()=>({results:stmt.all(...a)})}}}}};
 return {TRAINING_PUBLISH_KEY:credentials,TRAININGS};
}
const row={id:'training-test-01',type:'Selecció catalana',category:'Aleví',date:'2026-12-22',time:'18:00',venue:'Pista sintètica'};
function post(env,input,auth=credentials,from=origin){
 return worker.fetch(new Request(url,{method:'POST',headers:{origin:from,authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify(input)}),env);
}
const get=env=>worker.fetch(new Request(url),env);
test('anonymous read differs from authenticated public write; two clients share storage',async()=>{
 const env=setup();
 assert.equal((await post(env,{action:'upsert',training:row},'B'.repeat(43))).status,401);
 assert.equal((await post(env,{action:'upsert',training:row},credentials,'https://different.invalid')).status,403);
 assert.deepEqual((await (await get(env)).json()).rows,[]);
 const res=await post(env,{action:'upsert',training:row});
 assert.equal(res.status,200);assert.equal(res.headers.get('access-control-allow-origin'),origin);
 assert.deepEqual((await res.json()).training,row);
 assert.deepEqual((await (await get(env)).json()).rows,[row]);
 assert.equal((await post(env,{action:'upsert',training:row})).status,200);
 assert.equal((await post(env,{action:'upsert',training:{...row,id:'different-row-01'}})).status,409);
 assert.equal((await post(env,{action:'upsert',training:{...row,time:'19:00'}})).status,200);
 assert.deepEqual((await (await get(env)).json()).rows,[{...row,time:'19:00'}]);
});
test('private or malformed data is rejected and cannot enter the public list',async()=>{
 const env=setup();
 for(const bad of [{...row,visibility:'private'},{...row,date:'2026-02-29'},{...row,venue:'<script>'},{...row,allDay:'false'}])
   assert.equal((await post(env,{action:'upsert',training:bad})).status,422);
 assert.equal((await post(env,{action:'verify'},credentials)).status,200);
 assert.deepEqual((await (await get(env)).json()).rows,[]);
 assert.equal((await get({})).status,503);
});


test('friendlies and training are publicly readable and stay in separate lists',async()=>{
 const env=setup(), fmUrl='https://test.invalid/v1/friendlies';
 const match={id:'friendly-test-01',category:'Aleví',home:{name:'Local A',category:'Aleví',scope:'HC'},away:{name:'Visitant B',category:'Infantil',scope:'HC'},venue:'Pista sintètica',date:'2026-12-22',time:'18:00',homeScore:null,awayScore:null};
 const postMatch=(input,auth=credentials)=>worker.fetch(new Request(fmUrl,{method:'POST',headers:{origin,authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify({action:'upsert',match:input})}),env);
 const readMatches=()=>worker.fetch(new Request(fmUrl),env);
 assert.equal((await postMatch(match,'B'.repeat(43))).status,401);
 assert.equal((await postMatch({...match,playerStats:{}})).status,422);
 assert.equal((await postMatch({...match,homeScore:1,awayScore:null})).status,422);
 assert.equal((await post(env,{action:'upsert',training:row})).status,200);
 const res=await postMatch(match);
 assert.equal(res.status,200);assert.deepEqual((await res.json()).match,match);
 assert.deepEqual(await (await readMatches()).json(),{schema:'zonaok-amistosos-v1',rows:[match]});
 assert.deepEqual((await (await get(env)).json()).rows,[row]);
 assert.equal((await postMatch(match)).status,200);
 assert.equal((await postMatch({...match,id:'different-match-01'})).status,409);
});
