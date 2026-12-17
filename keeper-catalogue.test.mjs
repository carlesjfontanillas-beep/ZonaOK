import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {keeperFixture,keeperIntent,keeperView,keeperChange,legacyState} from './keepers.mjs';
test('historic verified match edits only the multi-keeper side; score corrections invalidate old notes',async()=>{
 const originalFetch=globalThis.fetch;
 const id='HC|4789|150960',config={scores:[2,1],roster:{away:['11','12']}};
 globalThis.fetch=async(url,options)=>{
  assert.equal(url,'https://carlesjfontanillas-beep.github.io/ZonaOK/zonaok-porters-editables.json');
  assert.equal(options.redirect,'manual');
  assert.ok(options.signal instanceof AbortSignal);
  return Response.json({schema:'zonaok-editable-keepers-v1',matches:{[id]:config}});
 };
 try{
  const c=await keeperFixture(id,{KEEPER_CATALOG_ENABLED:'yes'});
  assert.deepEqual(c,config);
  await assert.rejects(keeperFixture('HC|4789|bad',{KEEPER_CATALOG_ENABLED:'yes'}),{status:404});
  const base={requestId:randomUUID(),revision:0,scores:[2,1]};
  assert.throws(()=>keeperIntent({...base,sides:{home:null}},c),{status:400});
  const input=keeperIntent({...base,sides:{away:{goals:['11','12'],played:['11','12']}}},c);
  const state=keeperChange(null,input,'author','network',1000000,c);
  assert.deepEqual(keeperView(state,c).notes,input.sides);
  assert.deepEqual(keeperView(state,{...c,scores:[3,1]}).notes,{});
  assert.deepEqual(keeperView(state,{...c,roster:{away:['11','13']}}).notes,{});
  assert.deepEqual(keeperView(state,{...c,roster:{away:['12','11']}}).notes,input.sides);
  const pilot=await keeperFixture('HC|4789|152574',{});
  assert.deepEqual(legacyState({revision:3,notes:{home:{goals:['70071','66705']}}},'HC|4789|152574',pilot).notes.home.goals,['70071','66705']);
 }finally{globalThis.fetch=originalFetch;}
});
