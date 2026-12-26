import {DurableObject} from 'cloudflare:workers';
import {change,empty,error,parse,ready,view} from './engine.mjs';
import {fixture,visible} from './fixtures.mjs';
import {automaticArchive,automaticFixtures,automaticPattern} from './automatic-fixtures.mjs';
import {keeperChange,keeperFixture,keeperIntent,keeperView,legacyState} from './keepers.mjs';
const origin='https://carlesjfontanillas-beep.github.io';
const identity = /^[a-f0-9]{64}$/;
function respond(body,status=200) {return Response.json(body,{status,headers:{
  'Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin','X-Content-Type-Options':'nosniff'
}});}
function reject(e) {return e.status?respond({error:e.message},e.status):respond({error:'unavailable'},503);}
const enc=new TextEncoder();
async function hmac(key,input) {
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(input))),
    byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function smallJson(req) {
  const reader=req.body?.getReader();
  if(!reader) throw error(400,'empty_body');
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let text='',length=0;
  try {
    for(;;) {
      const part=await reader.read();
      if(part.done) break;
      length+=part.value.byteLength;
      if(length>1024) {await reader.cancel(); throw error(413,'body_too_large');}
      text+=decoder.decode(part.value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  } catch(e) {throw e.status?e:error(400,'invalid_json');}
  finally {reader.releaseLock();}
}
const communityWorker = {async fetch(req,env) {
  try {
    const url=new URL(req.url);
    if(url.pathname==='/health' && req.method==='GET') return respond({service:'zonaok-community',publicMatchArchive:1});
    if(url.pathname==='/v1/matches' && req.method==='GET'){
      const now=Date.now(), manual=visible(env,now);
      let auto=[];
      try{auto=await automaticFixtures(env,now);}catch{/* Fall back to the existing manual list only. */}
      // Keep the existing feed for an explicitly registered fixture.
      const rows=auto.filter(a=>!manual.some(m=>m.home===a.home&&m.away===a.away&&m.open===a.open));
      return respond({matches:[...manual,...rows.map(({id,home,away,open,close,competition})=>({id,home,away,open,close,competition}))]});
    }
    if(url.pathname==='/v1/keepers'&&req.method==='GET'){
      const keys=[...new Set((url.searchParams.get('keys')??'').split(','))];
      if(!keys.length||keys.length>18||keys.some(id=>!(/^(HC|HE|WS)\|[0-9]{1,12}\|[0-9]{1,12}$/.test(id))))
        return respond({error:'invalid_keys'},400);
      const matches={};
      await Promise.all(keys.map(async id=>{
        let config;
        try{config=await keeperFixture(id,env);}catch(e){if(e.status===404)return;throw e;}
        matches[id]=await env.MATCH_EVENTS.getByName('keepers:'+id).readKeepers(id,config);
      }));
      return respond({matches});
    }
    if(url.pathname.startsWith('/v1/keepers/')){
      let id;try{id=decodeURIComponent(url.pathname.slice('/v1/keepers/'.length));}catch{throw error(404,'unknown_match');}
      const config=await keeperFixture(id,env),stub=env.MATCH_EVENTS.getByName('keepers:'+id);
      if(req.method==='GET')return respond(await stub.readKeepers(id,config));
      if(req.headers.get('Origin')!==origin && req.headers.get('Origin')!=='https://zonaok.github.io') return respond({error:'origin_not_allowed'},403);
      if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{
        'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers':'Content-Type,X-ZonaOK-Editor','Vary':'Origin'
      }});
      if(req.method!=='POST')return respond({error:'method'},405);
      if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')??''))return respond({error:'content_type'},415);
      const raw=req.headers.get('X-ZonaOK-Editor')??'',ip=req.headers.get('CF-Connecting-IP');
      if(!identity.test(raw))return respond({error:'editor_missing'},400);
      if(!ip||!env.EDITOR_HMAC||env.EDITOR_HMAC.length<32)return respond({error:'unavailable'},503);
      const data=await smallJson(req);keeperIntent(data,config);
      const key=await crypto.subtle.importKey('raw',enc.encode(env.EDITOR_HMAC),{name:'HMAC',hash:'SHA-256'},false,['sign']);
      const [actor,network]=await Promise.all([hmac(key,'keepers:'+id+':editor:'+raw),hmac(key,'keepers:'+id+':network:'+ip)]);
      const result=await stub.writeKeepers(id,config,data,actor,network);
      return result.error?respond({error:result.error},result.status):respond(result);
    }
    const match=url.pathname.match(/^\/v1\/matches\/([A-Za-z0-9:_%-]{1,90})$/);
    if(!match) return respond({error:'unknown_match'},404);
    let id; try{id=decodeURIComponent(match[1]);}catch(_){return respond({error:'unknown_match'},404);}
    const auto=automaticPattern.test(id);
    if(auto&&req.method==='GET'){
      if(env.COMMUNITY_ELIGIBLE_HC_WRITES!=='yes')throw error(404,'unknown_match');
      const stub=env.MATCH_EVENTS.getByName(id);
      // Resolve already-shared notes without re-opening write eligibility.
      const active=(await automaticFixtures(env).catch(()=>[])).find(m=>m.id===id);
      if(active)return respond(await stub.read(id,active));
      const saved=await stub.readArchived(id);
      if(saved)return respond(saved);
      const config=await automaticArchive(env,id).catch(()=>null);
      if(!config)throw error(404,'unknown_match');
      const prior=await stub.readArchived(id,config);
      if(prior)return respond(prior);
      throw error(404,'unknown_match');
    }
    const config=auto?(await automaticFixtures(env)).find(m=>m.id===id):fixture(id,env);
    if(!config)throw error(404,'unknown_match');
    if(id!=='demo' && Date.now()<config.open) return respond({error:'unknown_match'},404);
    const stub=env.MATCH_EVENTS.getByName(config.id);
    if(req.method==='GET') return respond(await stub.read(config.id,automaticPattern.test(id)?config:null));
    if(req.headers.get('Origin')!==origin && req.headers.get('Origin')!=='https://zonaok.github.io') return respond({error:'origin_not_allowed'},403);
    if(req.method==='OPTIONS') return new Response(null,{status:204,headers:{
      'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type,X-ZonaOK-Editor','Vary':'Origin'
    }});
    if(req.method!=='POST') return respond({error:'method'},405);
    if(!ready(config,Date.now())) return respond({error:'closed'},409);
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')??'')) return respond({error:'content_type'},415);
    const raw=req.headers.get('X-ZonaOK-Editor')??'',ip=req.headers.get('CF-Connecting-IP');
    if(!identity.test(raw)) return respond({error:'editor_missing'},400);
    if(!ip || !env.EDITOR_HMAC || env.EDITOR_HMAC.length<32) return respond({error:'unavailable'},503);
    const intent=parse(await smallJson(req),config);
    const key=await crypto.subtle.importKey('raw',enc.encode(env.EDITOR_HMAC),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const [actor,network]=await Promise.all([hmac(key,config.id+':editor:'+raw),hmac(key,config.id+':network:'+ip)]);
    const result=await stub.write(config.id,intent,actor,network,automaticPattern.test(id)?config:null);
    return result.error?respond({error:result.error},result.status):respond(result);
  } catch(e) {return reject(e);}
}};
export class MatchEvents extends DurableObject {
  readKeepers(id,fixture){return keeperView(legacyState(this.ctx.storage.kv.get('keepers'),id,fixture),fixture);}
  writeKeepers(id,fixture,data,actor,network){
    try{
      const intent=keeperIntent(data,fixture);
      return this.ctx.storage.transactionSync(()=>{
        const state=legacyState(this.ctx.storage.kv.get('keepers'),id,fixture);
        const next=keeperChange(state,intent,actor,network,Date.now(),fixture);
        if(next!==state)this.ctx.storage.kv.put('keepers',next);
        return keeperView(next,fixture);
      });
    }catch(e){return {error:e.status?e.message:'unavailable',status:e.status??503};}
  }
  read(id,automatic=null) {const config=automatic??fixture(id,this.env);return view(this.ctx.storage.kv.get('feed')??empty(),config,Date.now());}
  readArchived(id,catalogue=null) {
    const state=this.ctx.storage.kv.get('feed');
    const config=this.ctx.storage.kv.get('publicFixture')??catalogue;
    if(!state||!config||config.id!==id||!automaticPattern.test(id)||Date.now()<config.open)return null;
    return {...view(state,config,Date.now()),writable:false};
  }
  write(id,intent,actor,network,automatic=null) {
    try {
      const config=automatic??fixture(id,this.env),now=Date.now();
      return this.ctx.storage.transactionSync(()=>{
        const state=this.ctx.storage.kv.get('feed')??empty();
        const result=change(state,parse(intent,config),actor,network,config,now);
        if(result.state!==state) {
          this.ctx.storage.kv.put('feed',result.state);
          if(automatic&&!this.ctx.storage.kv.get('publicFixture'))this.ctx.storage.kv.put('publicFixture',automatic);
        }
        return {...view(result.state,config,now),eventId:result.eventId};
      });
    } catch(e) {return {error:e.status?e.message:'unavailable',status:e.status??503};}
  }
}

// Parallel deployment: only the two ZonaOK origins, preserving all handler checks and bindings.
const originalZonaOKFetch = communityWorker.fetch.bind(communityWorker);
communityWorker.fetch = async (request, env, ctx) => {
  const res = await originalZonaOKFetch(request, env, ctx);
  if (request.headers.get("Origin") !== "https://zonaok.github.io" || res.headers.get("Access-Control-Allow-Origin") !== origin) return res;
  const headers = new Headers(res.headers);
  headers.set("Access-Control-Allow-Origin", "https://zonaok.github.io");
  return new Response(res.body, {status:res.status,statusText:res.statusText,headers});
};
export default communityWorker;
