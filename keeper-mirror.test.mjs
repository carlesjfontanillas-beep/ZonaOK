import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keeperFixture} from './keepers.mjs';
test('uses fresh verified mirror on Pages failure; rejects expired mirror and snapshot',async()=>{
 const fetch=globalThis.fetch, now=Date.now;
 const config={scores:[2,1],roster:{away:['11','12']}}, k='HC|4789|150960';
 const calls=[];
 let expired=false;
 globalThis.fetch=async (url,options)=>{
   assert.equal(options.redirect,'manual');
   calls.push(url);
   if(url.includes('github.io'))return new Response(null,{status:302,headers:{Location:'https://example.com/'}});
   return Response.json({schema:'zonaok-editable-keepers-v1',verifiedAt:Date.now()-(expired?86400001:2000),matches:{[k]:config}});
 };
 try{
  assert.deepEqual(await keeperFixture(k,{KEEPER_CATALOG_ENABLED:'yes'}),config);
  assert.equal(calls.length,2);
  assert.match(calls[1],/raw\.githubusercontent\.com/);
  expired=true;
  const future=now()+2*86400000;
  Date.now=()=>future;
  await assert.rejects(keeperFixture(k,{KEEPER_CATALOG_ENABLED:'yes'}),{status:503,message:'catalog_unavailable'});
 }finally{globalThis.fetch=fetch;Date.now=now;}
});
