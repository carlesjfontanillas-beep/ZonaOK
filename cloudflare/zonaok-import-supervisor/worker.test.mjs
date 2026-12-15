import assert from "node:assert/strict";
import test from "node:test";
import worker from "./worker.mjs";

const LIVE=443023735, HC=446564275, HE=446564297, WS=451026495;
async function tick(instant, { offset=0, histories={}, fail }={}) {
  const now=Date.parse(instant), calls=[], posts=[];
  const oldFetch=globalThis.fetch, oldNow=Date.now;
  Date.now=()=>now;
  globalThis.fetch=async (url, opts)=>{
    const target=Number(new URL(url).pathname.split("/")[6]);
    assert.ok(opts.headers.Authorization.startsWith("Bearer "));
    calls.push(target);
    if (target===fail) return new Response("",{status:503});
    if (opts.method==="POST") {
      posts.push([target,JSON.parse(opts.body)]);
      return new Response(null,{status:204});
    }
    return Response.json({workflow_runs:histories[target]||[]});
  };
  try { await worker.scheduled({scheduledTime:now-offset},{ZONAOK_ACTIONS_TOKEN:"test-only"}); }
  catch(e) { if(!fail)throw e;assert.match(e.message,/returned GitHub HTTP 503/); }
  finally { globalThis.fetch=oldFetch;Date.now=oldNow; }
  return {calls,posts};
}
const ids=r=>r.posts.map(([id])=>id).sort((a,b)=>a-b);

test("WS joins HC and HE only in the Madrid night window",async()=>{
  for (const [instant,night] of [
    ["2026-12-16T00:59:00Z",false],["2026-12-16T01:00:00Z",true],
    ["2026-12-16T04:59:00Z",true],["2026-12-16T05:00:00Z",false],
    ["2027-07-12T00:00:00Z",true],["2027-07-12T04:00:00Z",false],
  ]) {
    const result=await tick(instant);
    assert.deepEqual(ids(result),night?[LIVE,HC,HE,WS]:[LIVE]);
    if (night) assert.deepEqual(result.posts.find(([id])=>id===WS)[1],{ref:"main",inputs:{}});
  }
});

test("An active, queued, or recent WS run prevents a duplicate",async()=>{
  const now="2026-12-16T01:10:00Z";
  for(const record of [
    {status:"in_progress"},{status:"queued"},
    {status:"completed",conclusion:"success",created_at:"2026-12-16T01:08:00Z"},
    {status:"completed",conclusion:"action_required",created_at:"2026-12-15T01:00:00Z"},
  ]){
    assert.deepEqual(ids(await tick(now,{histories:{[WS]:[record]}})),[LIVE,HC,HE]);
  }
});

test("A WS API failure does not stop HC, HE, or Live",async()=>{
  assert.deepEqual(ids(await tick("2026-12-16T01:10:00Z",{fail:WS})),[LIVE,HC,HE]);
});

test("An obsolete tick does nothing",async()=>{
  assert.deepEqual((await tick("2026-12-16T01:10:00Z",{offset:300000})).calls,[]);
});
