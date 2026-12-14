import {error} from './engine.mjs';
export const keyPattern=/^(HC|HE|WS):\d{2,9}:\d{3,12}$/;
const rosterId=/^[A-Za-z0-9:_-]{1,63}$/;
const labelText=/^[^\x00-\x1f\x7f<>]{1,140}$/u;
function cleanRoster(roster) {
  const clean={};
  if(!roster||typeof roster!=='object'||Array.isArray(roster)) return clean;
  for(const [key,value] of Object.entries(roster).slice(0,40)){
    if(rosterId.test(key) && !['__proto__','constructor','prototype'].includes(key) && typeof value==='string' && labelText.test(value))clean[key]=value;
  }
  return clean;
}
function list(env) {
  if(typeof env.REAL_FIXTURES_JSON!=='string')return [];
  let entries;try{entries=JSON.parse(env.REAL_FIXTURES_JSON);}catch(_){return [];}
  if(!Array.isArray(entries)||entries.length>24)return [];
  const counts=new Map();
  for(const e of entries) if(e&&typeof e==='object')counts.set(e.id,(counts.get(e.id)||0)+1);
  return entries.flatMap(e=>{
    if(!e||typeof e.id!=='string'||!keyPattern.test(e.id)||counts.get(e.id)!==1 ||
       typeof e.home!=='string'||!labelText.test(e.home)||typeof e.away!=='string'||!labelText.test(e.away))return [];
    const open=Date.parse(e.opens),close=Date.parse(e.closes);
    if(!(Number.isFinite(open)&&Number.isFinite(close)&&close>open&&close-open<=3*3600e3))return [];
    return [{id:e.id,home:e.home,away:e.away,open,close,
      enabled:e.enabled===true&&env.REAL_WRITES_ENABLED==='yes', rosters:{
        home:cleanRoster(e.rosters?.home),away:cleanRoster(e.rosters?.away)
      }}];
  });
}
export function fixture(id,env){
  if(id==='demo') return {id,rosters:{home:{'demo-home':'Jugador fictici A'},away:{'demo-away':'Jugador fictici B'}},
    enabled:env.WRITES_ENABLED==='yes',open:0,close:Date.parse(env.DEMO_EXPIRES_AT??'')};
  const real=keyPattern.test(id)&&list(env).find(e=>e.id===id);
  if(!real)throw error(404,'unknown_match');
  return real;
}
export function visible(env,now){
  // Publish only the configured fixture identifiers, not roster names, for card discovery.
  return list(env).filter(x=>x.enabled&&now>=x.open&&now<x.close).map(({id,home,away,open,close})=>({id,home,away,open,close}));
}
