import {error,uuid} from './engine.mjs';
import {snapshot,snapshotAt} from './keeper-snapshot.mjs';
// Verified FECAPA acta 4789/152574. Community notes never change federation data.
export const keeperFixtures=Object.freeze({
  'HC|4789|152574':{scores:[4,2],roster:{home:['70071','66705']}}
});
const matchKey=/^(HC|HE|WS)\|[0-9]{1,12}\|[0-9]{1,12}$/;
const playerId=/^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/;
let cache;
function valid(config){
  if(!config||!Array.isArray(config.scores)||config.scores.length!==2||
     !config.scores.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99)||
     !config.roster||Array.isArray(config.roster))return false;
  const keys=Object.keys(config.roster);
  return keys.length>0&&keys.every(side=>['home','away'].includes(side)&&
    Array.isArray(config.roster[side])&&config.roster[side].length>=2&&config.roster[side].length<=8&&
    config.roster[side].every(id=>typeof id==='string'&&playerId.test(id))&&
    new Set(config.roster[side]).size===config.roster[side].length)&&
    !(config.roster.home??[]).some(id=>(config.roster.away??[]).includes(id));
}
const pagesURL='https://carlesjfontanillas-beep.github.io/ZonaOK/zonaok-porters-editables.json';
const mirrorURL='https://raw.githubusercontent.com/carlesjfontanillas-beep/ZonaOK/zonaok-community-staging/keeper-catalogue-mirror.json';
async function readCatalogue(url,mirror=false){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),3500);
  try{
    const r=await fetch(url,{redirect:'manual',signal:controller.signal});
    if(r.status>=300&&r.status<400)throw error(503,'catalog_redirect');
    if(!r.ok)throw error(503,'catalog_http_'+r.status);
    const body=await r.text();
    if(body.length>2000000)throw error(503,'catalog_oversize');
    const data=JSON.parse(body);
    if(data?.schema!=='zonaok-editable-keepers-v1'||!data.matches||
       typeof data.matches!=='object'||Array.isArray(data.matches))
      throw error(503,'catalog_invalid');
    if(mirror&&(!Number.isSafeInteger(data.verifiedAt)||Date.now()-data.verifiedAt>=86400000||data.verifiedAt>Date.now()+60000))
      throw error(503,'catalog_stale_mirror');
    return data.matches;
  }finally{clearTimeout(timeout);}
}
async function catalogue(env){
  if(env.KEEPER_CATALOG_ENABLED!=='yes')return keeperFixtures;
  if(cache&&Date.now()-cache.at<60000)return cache.matches;
  try {
    const matches=await readCatalogue(pagesURL);
    cache={at:Date.now(),matches};
    console.info('Keeper catalogue loaded from Pages:',Object.keys(matches).length);
    return matches;
  }catch(e){
    console.warn('Pages keeper catalogue failed:',e?.message||'fetch_error');
  }
  try{
    // Do not renew an old mirror by caching it past its verification time.
    return await readCatalogue(mirrorURL,true);
  }catch(e){
    console.warn('Mirror keeper catalogue failed:',e?.message||'fetch_error');
  }
  if(cache&&Date.now()-cache.at<3600000)return cache.matches;
  if(Date.now()-snapshotAt<86400000)return snapshot;
  throw error(503,'catalog_unavailable');
}
export async function keeperFixture(id,env){
  if(!matchKey.test(id))throw error(404,'unknown_match');
  const matches=await catalogue(env), config=Object.hasOwn(matches,id)?matches[id]:null;
  if(!valid(config))throw error(404,'unknown_match');
  return config;
}
export function legacyState(state,id,config){
  // Preserve the pilot's existing notes. Newly written notes always carry a roster signature.
  if(!state||state.signature)return state;
  if(id==='HC|4789|152574'&&keeperSignature(config)===keeperSignature(keeperFixtures[id]))return state;
  return {...state,notes:{},signature:'legacy-invalid'};
}
export function keeperSignature(match){
  return JSON.stringify([match.scores,...['home','away'].map(side=>[...(match.roster[side]??[])].sort())]);
}
const sides=['home','away'];
const has=(x,k)=>x&&typeof x==='object'&&Object.hasOwn(x,k);
export function keeperIntent(data,match) {
  if(typeof data?.requestId!=='string'||!uuid.test(data.requestId)||
     !Number.isSafeInteger(data.revision)||data.revision<0||
     !Array.isArray(data.scores)||data.scores.length!==2||
     !match.scores.every((n,i)=>n===data.scores[i])||
     !data.sides||Array.isArray(data.sides)||typeof data.sides!=='object')
    throw error(400,'invalid_assignment');
  const notes={};
  for(const [side,note] of Object.entries(data.sides)){
    const allowed=has(match.roster,side)?match.roster[side]:[];
    const sideIndex=sides.indexOf(side);
    if(sideIndex<0||allowed.length<2)throw error(400,'invalid_side');
    if(note===null){notes[side]=null;continue;}
    if(!Array.isArray(note?.goals)||note.goals.length!==match.scores[1-sideIndex]||
       note.goals.some(x=>x!==''&&x!=='@empty'&&!allowed.includes(x))||
       !Array.isArray(note.played)||note.played.length>allowed.length||note.played.some(x=>!allowed.includes(x)))
      throw error(400,'invalid_assignment');
    const played=[...new Set([...note.played,...note.goals.filter(x=>allowed.includes(x))])];
    notes[side]=played.length||note.goals.some(Boolean)?{goals:note.goals,played}:null;
  }
  if(!Object.keys(notes).length)throw error(400,'invalid_assignment');
  return {requestId:data.requestId,revision:data.revision,sides:notes};
}
export function keeperView(state,match){
  return {scores:match.scores,sides:Object.keys(match.roster),revision:state?.revision??0,notes:(!state?.signature||state.signature===keeperSignature(match))?(state?.notes??{}):{}};
}
export function keeperChange(state,intent,actor,network,now,config) {
  const writes=(state?.writes??[]).filter(x=>x.at>now-86400000);
  const old=writes.find(x=>x.id===intent.requestId);
  if(old){
    if(old.actor!==actor||old.payload!==JSON.stringify(intent))throw error(409,'id_conflict');
    return state;
  }
  if(intent.revision!==(state?.revision??0))throw error(409,'stale_revision');
  if(writes.length>=180||writes.filter(x=>x.at>now-60000).length>=12||
     writes.filter(x=>x.net===network&&x.at>now-60000).length>=5)
    throw error(429,'limit');
  const signature=keeperSignature(config);
  const previous=!state?.signature||state.signature===signature?state?.notes:{};
  return {revision:intent.revision+1,signature,notes:{...previous,...intent.sides},
    writes:[...writes,{id:intent.requestId,actor,net:network,at:now,payload:JSON.stringify(intent)}]};
}
