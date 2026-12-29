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
 assert.deepEqual(await (await readMatches()).json(),{schema:'zonaok-amistosos-v1',rows:[match],removed:[],capabilities:{cardDetails:true,publicMatchDetail:1}});
 assert.deepEqual((await (await get(env)).json()).rows,[row]);
 assert.equal((await postMatch(match)).status,200);
 assert.equal((await postMatch({...match,id:'different-match-01'})).status,409);
});
test('a creator can change and remove their own record only; admin can remove any public record',async()=>{
 const env=setup();
 const creator=(await (await post(env,{action:'invite'})).json()).token;
 const other=(await (await post(env,{action:'invite'})).json()).token;
 assert.ok(creator&&other&&creator!==other);
 assert.equal((await post(env,{action:'invite'},creator)).status,403);
 assert.equal((await post(env,{action:'upsert',training:row},creator)).status,200);
 assert.equal((await post(env,{action:'upsert',training:{...row,time:'19:01'}},other)).status,403);
 assert.equal((await post(env,{action:'remove',id:row.id},other)).status,403);
 assert.equal((await post(env,{action:'upsert',training:{...row,time:'18:30'}},creator)).status,200);
 const list=await (await get(env)).json();
 assert.deepEqual(list.rows,[{...row,time:'18:30'}]);assert.ok(!JSON.stringify(list).includes('owner'));
 assert.deepEqual((await (await post(env,{action:'mine'},creator)).json()).trainingIds,[row.id]);
 assert.deepEqual((await (await post(env,{action:'mine'},other)).json()).trainingIds,[]);
 assert.equal((await post(env,{action:'remove',id:row.id},credentials)).status,200);
 assert.deepEqual((await (await get(env)).json()).removed,[row.id]);
 assert.equal((await post(env,{action:'upsert',training:row},creator)).status,403);
});
test('public deletion uses the kind namespace and creator proof',async()=>{
 const env=setup(), creator=(await (await post(env,{action:'invite'})).json()).token;
 const path='https://test.invalid/v1/friendlies';
 const match={id:row.id,category:'Aleví',home:{name:'Local A',category:'Aleví',scope:'HC'},away:{name:'Visitant B',category:'Infantil',scope:'HC'},venue:'Pista sintètica',date:'2026-12-22',time:'18:00',homeScore:null,awayScore:null};
 const send=body=>worker.fetch(new Request(path,{method:'POST',headers:{origin,authorization:'Bearer '+creator,'content-type':'application/json'},body:JSON.stringify(body)}),env);
 assert.equal((await post(env,{action:'upsert',training:row})).status,200);
 assert.equal((await send({action:'upsert',match})).status,200);
 assert.equal((await send({action:'remove',id:row.id})).status,200);
 assert.deepEqual((await (await get(env)).json()).rows,[row]);
 assert.deepEqual((await (await worker.fetch(new Request(path),env)).json()).removed,[row.id]);
});

test('card options persist across public sessions and are not lost on older edits',async()=>{
 const env=setup();
 const detailed={...row,cardColor:'purple',durationMinutes:90};
 assert.equal((await post(env,{action:'upsert',training:detailed})).status,200);
 assert.deepEqual((await (await get(env)).json()).rows,[detailed]);
 assert.equal((await post(env,{action:'upsert',training:{...row,time:'18:30'}})).status,200);
 assert.deepEqual((await (await get(env)).json()).rows,[{...detailed,time:'18:30'}]);
 const reset={...row,cardColor:'default',durationMinutes:null};
 assert.equal((await post(env,{action:'upsert',training:reset})).status,200);
 assert.deepEqual((await (await get(env)).json()).rows,[reset]);
 for(const bad of [{...row,cardColor:'url(other)'},{...row,durationMinutes:45},{...row,time:'',allDay:true,durationMinutes:90}])
  assert.equal((await post(env,{action:'upsert',training:bad})).status,422);
});
test('friendlies preserve color and 30-minute options on the shared record',async()=>{
 const env=setup(), fmUrl='https://test.invalid/v1/friendlies';
 const match={id:'friendly-pref-01',category:'Aleví',home:{name:'Local A',category:'Aleví',scope:'HC'},away:{name:'Visitant B',category:'Infantil',scope:'HC'},venue:'Pista sintètica',date:'2026-12-22',time:'18:00',homeScore:null,awayScore:null,cardColor:'blue',durationMinutes:150};
 const request=new Request(fmUrl,{method:'POST',headers:{origin,authorization:'Bearer '+credentials,'content-type':'application/json'},body:JSON.stringify({action:'upsert',match})});
 assert.equal((await worker.fetch(request,env)).status,200);
 assert.deepEqual((await (await worker.fetch(new Request(fmUrl),env)).json()).rows,[match]);
});

test('Jornada 3x3 can be saved publicly without migrating selection types',async()=>{
 const env=setup();
 const three={...row,id:'training-three-01',type:'Jornada 3x3'};
 assert.equal((await post(env,{action:'upsert',training:row})).status,200);
 assert.equal((await post(env,{action:'upsert',training:three})).status,200);
 const data=await (await get(env)).json();
 assert.equal(data.capabilities.training3x3,true);
 assert.deepEqual(data.rows,[row,three]);
});

test('custom native favorite colors persist for trainings',async()=>{
 const env=setup();
 const detailed={...row,cardColor:'#1e90FF',durationMinutes:60};
 assert.equal((await post(env,{action:'upsert',training:detailed})).status,200);
 const data=await (await get(env)).json();
 assert.equal(data.capabilities.customCardColors,true);
 assert.deepEqual(data.rows,[{...detailed,cardColor:'#1e90ff'}]);
 assert.equal((await post(env,{action:'upsert',training:{...row,cardColor:'#33x055'}})).status,422);
});
test('public match detail round-trips anonymously, rejects private fields, and advances atomically', async()=>{
 const env=setup(), fmUrl='https://test.invalid/v1/friendlies', creator=(await (await post(env,{action:'invite'})).json()).token, stranger=(await (await post(env,{action:'invite'})).json()).token;
 const record={id:'synthetic-friendly-21',category:'Aleví',home:{name:'Equip sintètic A',category:'Aleví',scope:'HC'},away:{name:'Equip sintètic B',category:'Aleví',scope:'HC'},venue:'Pista sintètica',date:'2020-12-22',time:'18:00',homeScore:1,awayScore:1};
 const match=(row,key=creator)=>worker.fetch(new Request(fmUrl,{method:'POST',headers:{origin,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({action:'upsert',match:row})}),env);
 const read=async()=>await (await worker.fetch(new Request(fmUrl),env)).json();
 const events=[{team:'home',kind:'goal',minute:12,playerId:'1234'},{team:'away',kind:'foul',minute:13},{team:null,kind:'final',minute:50,at:1}];
 const detail={revision:1,events,stats:{homeScorers:[{playerId:'1234',goals:1}],homeKeepers:[{playerId:'4321',goals:1}]},winner:'home'};
 assert.equal((await match({...record,detail})).status,403, 'a creator cannot claim a legacy public match by publishing details');
 assert.equal((await match(record)).status,200);
 assert.equal((await match({...record,detail:{...detail,events:[{team:'home',kind:'goal',minute:12,player:'Un nom privat'}]}})).status,422);
 assert.equal((await match({...record,detail},stranger)).status,403);
 assert.equal((await match({...record,detail})).status,200);
 assert.deepEqual((await read()).rows[0],{...record,detail});
 assert.equal((await match({...record,detail})).status,409,'old revision must not overwrite');
 assert.equal((await match({...record,homeScore:7})).status,403,'old client must not remove shared details');
 assert.equal((await match({...record,venue:'Nova pista',detail:{...detail,revision:2}})).status,200);
 assert.deepEqual((await read()).rows[0].detail,{...detail,revision:2});
 assert.equal((await match({...record,detail:{...detail,revision:3,stats:{homeKeepers:[{playerId:'4321',goals:2}]}}})).status,422);
 assert.equal((await match({...record,time:'21:00',detail:{...detail,revision:3}})).status,409,'do not silently move a recorded fixture');
});
test('campus atomic create, edit, ownership, stale lease, deletion and old reader compatibility',async()=>{
 const env=setup(),creator=(await (await post(env,{action:'invite'})).json()).token,other=(await (await post(env,{action:'invite'})).json()).token;
 const campusId='campus-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 const rows=['2026-12-28','2026-12-29','2027-01-04'].map((date,i)=>({...row,id:'synthetic-campus-day-'+i,type:'Altres entrenaments',campusId,campusName:'Campus sintètic',date,time:'08:45',durationMinutes:540,cardColor:'default'}));
 const mutate=(previous,rows,key=creator)=>post(env,{action:'campus',campusId,previous,rows},key);
 const read=async()=>await (await get(env)).json();
 assert.equal((await mutate([],rows)).status,200);
 assert.equal((await read()).capabilities.campus,true);
 assert.deepEqual((await read()).rows,rows);
 assert.equal((await mutate(rows,rows,other)).status,403);
 assert.equal((await post(env,{action:'remove',id:rows[0].id},creator)).status,403);
 assert.equal((await post(env,{action:'upsert',training:{...row,id:rows[0].id}},creator)).status,403);
 assert.equal((await post(env,{action:'upsert',training:rows[0]},creator)).status,422);
 const next=[{...rows[0],time:'09:45'},rows[2]];
 assert.equal((await mutate(rows,next)).status,200);
 assert.deepEqual((await read()).rows,next);
 assert.deepEqual((await read()).removed,[rows[1].id]);
 assert.equal((await mutate(rows,rows)).status,409);
 assert.equal((await mutate(next,rows)).status,409);
 assert.equal((await mutate(next,[{...next[0],campusName:'Different'},next[1]])).status,422);
 assert.equal((await mutate(next,[])).status,200);
 assert.deepEqual((await read()).rows,[]);
 assert.equal((await mutate([],rows)).status,409,'removed campus cannot be claimed again');
});
