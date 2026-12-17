import assert from "node:assert/strict";
import test from "node:test";
import worker from "./worker.mjs";

const LIVE=443023735, HC=446564275, HE=446564297, WS=451026495;
async function tick(instant, { offset=0, histories={}, fail, fixtures={}, coverage, broken }={}) {
  const now=Date.parse(instant), calls=[], posts=[];
  const oldFetch=globalThis.fetch, oldNow=Date.now;
  Date.now=()=>now;
  globalThis.fetch=async (url, opts)=>{
    const parsed=new URL(url);
    if (parsed.hostname==="carlesjfontanillas-beep.github.io") {
      assert.equal(opts.headers,undefined);
      const sport=parsed.pathname.includes("/esp/")?"HE":parsed.pathname.includes("/ws/")?"WS":"HC";
      if (sport===broken) return new Response("",{status:503});
      const rows=fixtures[sport]||[{iso:"2026-01-01",time:"16:00"}];
      return Response.json(sport==="HC"?{schema:"zonaok-partits-total-v1",coverage:coverage||{start:"2026-01-01",end:"2028-01-01"},matches:rows}:{source:sport==="HE"?"RFEP":"WSE",rows});
    }
    const target=Number(parsed.pathname.split("/")[6]);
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
    assert.deepEqual(ids(result),night?[LIVE,HC,HE,WS]:new Date(instant).getUTCMinutes()<10?[LIVE]:[]);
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

test("Idle Madrid afternoons skip five of six ticks while preserving hourly rescue",async()=>{
  for (const minute of ["05","15","25","35","45","55"]){
    const r=await tick("2026-12-17T16:"+minute+":00Z");
    assert.deepEqual(ids(r),minute==="05"?[LIVE]:[]);
    if(minute!=="05") assert.deepEqual(r.calls,[]);
  }
});

test("Live rescue remains for each federation and across midnight",async()=>{
  const base={iso:"2026-12-17",time:"18:50"};
  for(const sport of ["HC","HE","WS"]){
    const fixture={...base,leagueId:"342",federation:"WS",scheduleConfirmed:true};
    assert.deepEqual(ids(await tick("2026-12-17T17:15:00Z",{fixtures:{[sport]:[fixture]}})),[LIVE]);
    assert.deepEqual(ids(await tick("2026-12-17T16:55:00Z",{fixtures:{[sport]:[fixture]}})),[LIVE]);
    assert.deepEqual(ids(await tick("2026-12-17T16:45:00Z",{fixtures:{[sport]:[fixture]}})),[]);
  }
  assert.deepEqual(ids(await tick("2026-12-17T23:15:00Z",{fixtures:{HC:[{...base,time:"22:00"}]}})),[LIVE]);
});

test("Unavailable or out-of-coverage agenda never silences rescue",async()=>{
  const now="2026-12-17T16:15:00Z";
  assert.deepEqual(ids(await tick(now,{broken:"HE"})),[LIVE]);
  assert.deepEqual(ids(await tick(now,{coverage:{start:"2026-12-01",end:"2026-12-17"}})),[LIVE]);
});

test("Provisional and cancelled fixtures do not wake GitHub",async()=>{
  const now="2026-12-17T17:15:00Z", base={iso:"2026-12-17",time:"18:50"};
  assert.deepEqual(ids(await tick(now,{fixtures:{HC:[{...base,dateProvisional:true},{...base,status:"AJORNAT"}]}})),[]);
});
