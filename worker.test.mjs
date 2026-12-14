import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {Miniflare}=createRequire(import.meta.url)(process.env.MINIFLARE_MODULE??'miniflare');
const origin='https://carlesjfontanillas-beep.github.io';
const url='https://worker.test/v1/matches/demo';
const secret='test-value-not-a-real-secret-0123456789';
function instance(bindings) {return new Miniflare({
  compatibilityDate:'2026-07-30', modules:true,
  scriptPath:fileURLToPath(new URL('./worker.mjs',import.meta.url)),
  modulesRoot:fileURLToPath(new URL('./',import.meta.url)),
  durableObjects:{MATCH_EVENTS:{className:'MatchEvents',useSQLite:true}},
  bindings:{EDITOR_HMAC:secret,DEMO_EXPIRES_AT:new Date(Date.now()+300000).toISOString(),...bindings},
});}
const action=(fields={})=>({requestId:randomUUID(),op:'add',kind:'goal',side:'home',playerId:'demo-home',...fields});
function write(mf,value,{actor='a',from=origin}={}){
  return mf.dispatchFetch(url,{method:'POST',headers:{Origin:from,'Content-Type':'application/json',
    'CF-Connecting-IP':'192.0.2.1','X-ZonaOK-Editor':actor.repeat(64)},body:JSON.stringify(value)});
}
test('real Worker runtime: shares state, keeps retries safe, supports deletion, rejects invalid players',async()=>{
  const mf=instance({WRITES_ENABLED:'yes'});
  try {
    assert.equal((await mf.dispatchFetch('https://worker.test/health')).status,200);
    assert.equal((await mf.dispatchFetch('https://worker.test/v1/matches/real')).status,404);
    assert.equal((await write(mf,action(),{from:'https://example.test'})).status,403);
    assert.equal((await write(mf,action({playerId:'demo-away'}))).status,400);
    const first=action(), r=await write(mf,first); assert.equal(r.status,200,await r.clone().text());
    assert.equal((await (await write(mf,first)).json()).revision,1);
    const second=await write(mf,action({kind:'red',side:'away',playerId:'demo-away'}),{actor:'b'});
    assert.equal(second.status,200);
    const view=await (await mf.dispatchFetch(url)).json();
    assert.equal(view.events.length,2);
    assert.equal(view.events[0].playerId,'demo-home');
    assert.ok(!JSON.stringify(view).includes('author'));
    const remove={requestId:randomUUID(),eventId:first.requestId,op:'remove'};
    assert.equal((await write(mf,remove,{actor:'b'})).status,403);
    assert.equal((await write(mf,remove)).status,200);
    const after=await (await mf.dispatchFetch(url)).json();
    assert.deepEqual(after.events.map(x=>x.kind),['red']);
    assert.equal(after.revision,3);
  } finally {await mf.dispose();}
});
test('default configuration fails closed',async()=>{
  const mf=instance({WRITES_ENABLED:'no'});
  try {
    const view=await (await mf.dispatchFetch(url)).json();
    assert.equal(view.writable,false);
    assert.equal((await write(mf,action())).status,409);
  } finally {await mf.dispose();}
});
test('a configured real fixture requires explicit opt-in and keeps the demo universe separate',async()=>{
  const now=Date.now();
  const id='HC:4776:123456';
  const registration={id,home:'Local fictici',away:'Visitant fictici',enabled:true,opens:new Date(now-3000).toISOString(),
    closes:new Date(now+5*60000).toISOString(),rosters:{home:{'fake-a':'Jugador A'},away:{'fake-b':'Jugador B'}}};
  const mf=instance({WRITES_ENABLED:'no',REAL_WRITES_ENABLED:'yes',REAL_FIXTURES_JSON:JSON.stringify([registration])});
  try {
    const index=await (await mf.dispatchFetch('https://worker.test/v1/matches')).json();
    assert.deepEqual(index.matches.map(x=>x.id),[id]);
    assert.ok(!JSON.stringify(index).includes('Jugador'));
    assert.equal((await (await mf.dispatchFetch(url)).json()).writable,false);
    const real=await mf.dispatchFetch('https://worker.test/v1/matches/'+encodeURIComponent(id));
    const v=await real.json();
    assert.equal(real.status,200);
    assert.equal(v.writable,true);
    assert.equal(v.matchId,id);
    assert.equal(v.rosters.home['fake-a'],'Jugador A');
  } finally {await mf.dispose();}
});
test('verified keeper annotations: anonymous browser edit, shared read, conflicts and singleton protection',async()=>{
 const mf=instance({WRITES_ENABLED:'no'});
 const path='https://worker.test/v1/keepers/HC%7C4789%7C152574';
 const post=(body,from=origin,editor='a')=>mf.dispatchFetch(path,{method:'POST',
  headers:{Origin:from,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1','X-ZonaOK-Editor':editor.repeat(64)},
  body:JSON.stringify(body)});
 try{
  const snapshot=await (await mf.dispatchFetch(path)).json();
  assert.deepEqual(snapshot,{scores:[4,2],sides:['home'],revision:0,notes:{}});
  const base={requestId:randomUUID(),revision:0,scores:[4,2]};
  assert.equal((await post({...base,sides:{away:{goals:['74912','74912','74912','74912'],played:['74912']}}})).status,400);
  assert.equal((await post({...base,sides:{home:{goals:['70071','74912'],played:['70071']}}})).status,400);
  const input={...base,sides:{home:{goals:['70071','66705'],played:['70071','66705']}}};
  assert.equal((await post(input,'https://unrelated.test')).status,403);
  assert.equal((await post(input)).status,200);
  assert.equal((await post(input)).status,200);
  assert.equal((await post({...input,requestId:randomUUID()},origin,'b')).status,409);
  const read=await (await mf.dispatchFetch(path)).json();assert.deepEqual(read.notes,input.sides);
  const next=await post({...input,requestId:randomUUID(),revision:1,sides:{home:{goals:['66705','66705'],played:['66705']}}},origin,'b');
  assert.equal(next.status,200);assert.equal((await next.json()).revision,2);
  assert.equal((await mf.dispatchFetch(path.replace('152574','152546'))).status,404);
 }finally{await mf.dispose();}
});
