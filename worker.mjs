import {DurableObject} from 'cloudflare:workers';
import {change,empty,error,parse,ready,view} from './engine.mjs';
import {fixture,visible} from './fixtures.mjs';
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
export default {async fetch(req,env) {
  try {
    const url=new URL(req.url);
    if(url.pathname==='/health' && req.method==='GET') return respond({service:'zonaok-community'});
    if(url.pathname==='/v1/matches' && req.method==='GET') return respond({matches:visible(env,Date.now())});
    const match=url.pathname.match(/^\/v1\/matches\/([A-Za-z0-9:_%-]{1,90})$/);
    if(!match) return respond({error:'unknown_match'},404);
    let id; try{id=decodeURIComponent(match[1]);}catch(_){return respond({error:'unknown_match'},404);}
    const config=fixture(id,env);
    if(id!=='demo' && Date.now()<config.open) return respond({error:'unknown_match'},404);
    const stub=env.MATCH_EVENTS.getByName(config.id);
    if(req.method==='GET') return respond(await stub.read(config.id));
    if(req.headers.get('Origin')!==origin) return respond({error:'origin_not_allowed'},403);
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
    const result=await stub.write(config.id,intent,actor,network);
    return result.error?respond({error:result.error},result.status):respond(result);
  } catch(e) {return reject(e);}
}};
export class MatchEvents extends DurableObject {
  read(id) {const config=fixture(id,this.env);return view(this.ctx.storage.kv.get('feed')??empty(),config,Date.now());}
  write(id,intent,actor,network) {
    try {
      const config=fixture(id,this.env),now=Date.now();
      return this.ctx.storage.transactionSync(()=>{
        const state=this.ctx.storage.kv.get('feed')??empty();
        const result=change(state,parse(intent,config),actor,network,config,now);
        if(result.state!==state) this.ctx.storage.kv.put('feed',result.state);
        return {...view(result.state,config,now),eventId:result.eventId};
      });
    } catch(e) {return {error:e.status?e.message:'unavailable',status:e.status??503};}
  }
}
