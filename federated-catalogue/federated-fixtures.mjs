// Inputs are already-published, allowlisted ZonaOK feeds, not federation endpoints.
export const SOURCE_FEEDS=Object.freeze({
 HE:Object.freeze({source:'RFEP',agenda:'esp/agenda.json',live:'esp/directe.json',results:'esp/resultats.json'}),
 WS:Object.freeze({source:'WSE',agenda:'ws/agenda.json',live:'ws/directe.json',results:'ws/resultats.json'})
});
export const FEDERATED_ID=/^(HE|WS):[1-9]\d{0,8}:[1-9]\d{0,11}$/;
const decimal=(s,max)=>typeof s==='string'&&new RegExp('^[1-9]\\d{0,'+(max-1)+'}$').test(s);
const val=s=>typeof s==='string'&&s.trim().length>0&&s.length<=140&&!/[\x00-\x1f<>]/.test(s);
const norm=s=>typeof s==='string'?s.trim().normalize('NFC').replace(/\s+/g,' ').toUpperCase():'';
const publicOnly=r=>r&&!r.friendly&&!r.isFriendly&&!/NACIONAL CATALANA|AMIST[ÓO]S|FRIENDLY/.test(norm(r.competition));
const block=/FINAL|ACABAT|TERMINAT|FINISHED|FULL.TIME|AJORN|APLAZ|POSTPON|SUSP|ANUL|CANCEL|ABANDON/;
const live=/^(?:EN JOC|EN JUEGO|EN DIRECTE|EN VIVO|EN CURS|LIVE|PLAYING|IN PROGRESS|DESCANSO?|HALF.TIME|PRIMER TIEMPO|SEGUNDO TIEMPO|PERIODO [12])(?:$|[ :\-·(])/;
const allFeeds=['agenda','live','results'];
const isoUTC=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;
const ts=s=>typeof s==='string'&&isoUTC.test(s)?Date.parse(s):NaN;
const day=/^\d{4}-\d\d-\d\d$/,time=/^\d\d:\d\d$/;
function packetConsistent(fed,p,type){
 const source=SOURCE_FEEDS[fed]?.source;
 return !!source&&p?.source===source&&(fed==='WS'?p.federation==='WS':!p.federation||p.federation==='HE')&&
   Array.isArray(p.rows)&&p.rows.length<= (type==='agenda'?3000:2000)&&Number.isFinite(ts(p.capturedAt));
}
function key(fed,r){
 return decimal(r?.leagueId,9)&&decimal(r?.matchId,12)?fed+':'+r.leagueId+':'+r.matchId:'';
}
function sameFixture(a,b){
 return !!a&&!!b&&['home','away','competition'].every(f=>norm(a[f])===norm(b[f]))&&a.iso===b.iso&&a.time===b.time&&
  ['homeTeamId','awayTeamId','round'].every(f=>!a[f]||!b[f]||String(a[f])===String(b[f]));
}
const fmt=zone=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function manifestKickoff(item,a,id){
 if(item?.id!==id||!sameFixture(item,a)||typeof item.timeZone!=='string'||item.timeZone.length>60)return NaN;
 const kick=ts(item.kickoffUTC);
 if(!Number.isFinite(kick))return NaN;
 try{if(fmt(item.timeZone).format(new Date(kick))!==a.iso+' '+a.time)return NaN;}
 catch{return NaN;}
 return kick;
}
function index(fed,p){
 const map=new Map();
 for(const r of p.rows){
  const k=key(fed,r);if(!k)continue;
  const siblings=map.get(k)||[];
  siblings.push(r);map.set(k,siblings);
 }
 return map;
}
const isClosed=(r,result=false)=>block.test(norm(r.status))||
 (Number.isInteger(r.homeScore)&&Number.isInteger(r.awayScore)&&(result||!live.test(norm(r.status))));
/**
 * Isolated, opt-in adapter. Item allowlist is from operator-reviewed public fixture rows.
 * The private registry excludes secrets/player details and never becomes a source of official scores.
 */
export function federatedFixtures(fed,packets,reviewed,now,enabled=false){
 const denied={}, rows=[];
 const refusal=reason=>{denied[reason]=(denied[reason]||0)+1;};
 if(enabled!==true||!SOURCE_FEEDS[fed])return {rows,denied:{disabled:1}};
 if(!Number.isFinite(now)||!Array.isArray(reviewed)||reviewed.length>200||
   !allFeeds.every(f=>packetConsistent(fed,packets?.[f],f)))return {rows,denied:{source_unavailable:1}};
 const agenda=index(fed,packets.agenda), recent=index(fed,packets.live), results=index(fed,packets.results);
 const reviewCount=new Map();
 for(const m of reviewed)reviewCount.set(m?.id,(reviewCount.get(m?.id)||0)+1);
 for(const m of reviewed){
  const id=m?.id;
  if(!FEDERATED_ID.test(id||'')||!id.startsWith(fed+':')||reviewCount.get(id)!==1){refusal('unverified_or_duplicate_id');continue;}
  const as=agenda.get(id)||[],ls=recent.get(id)||[],rs=results.get(id)||[];
  if(as.length!==1||ls.length!==1||rs.length>1){refusal('missing_or_ambiguous_official_match');continue;}
  const a=as[0],l=ls[0],r=rs[0];
  const anyUnsupported=[a,l,r].filter(Boolean).some(x=>!publicOnly(x)||(x.federation&&x.federation!==fed));
  if(anyUnsupported||![a.home,a.away,a.competition].every(val)||norm(a.home)===norm(a.away)||!sameFixture(a,l)||
    (r&&!sameFixture(a,r))){refusal('identity_or_scope_mismatch');continue;}
  if(a.scheduleConfirmed!==true||a.dateProvisional!==false||a.timeProvisional!==false||a.scheduleIssue||
    !day.test(a.iso)||!time.test(a.time)||a.officialDate!==a.iso||a.officialTime!==a.time){refusal('unconfirmed_calendar_slot');continue;}
  if(isClosed(a)||isClosed(l)||(r&&isClosed(r,true))){refusal('final_or_stopped');continue;}
  const open=manifestKickoff(m,a,id),close=open+2*3600e3;
  if(!Number.isFinite(open)){refusal('unverified_timezone');continue;}
  if(now<open||now>=close){refusal('outside_edit_window');continue;}
  const captured=ts(l.capturedAt??packets.live.capturedAt);
  const knownLeagueAt=ts(packets.results.leagueCapturedAt?.[a.leagueId]??packets.results.capturedByLeague?.[a.leagueId]??packets.results.capturedAt);
  if(!live.test(norm(l.status))||!Number.isFinite(captured)||captured<open||captured>now||now-captured>15*60e3||
      !Number.isFinite(knownLeagueAt)||knownLeagueAt>now||now-knownLeagueAt>35*60e3){refusal('no_fresh_in_play_confirmation');continue;}
  rows.push({id,home:a.home,away:a.away,competition:a.competition,open,close,enabled:true,rosters:{home:{},away:{}}});
 }
 return {rows,denied};
}
const origin='https://carlesjfontanillas-beep.github.io/ZonaOK/';
const maxBytes=2_000_000;
async function readPacket(fetchFn,path){
 const response=await fetchFn(origin+path,{method:'GET',redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(6000)});
 if(!response.ok||!response.body)throw Error('catalogue_unavailable');
 const stream=response.body.getReader(), d=new TextDecoder('utf-8',{fatal:true});
 let size=0,text='';
 try {
  for(;;){
   const {done,value}=await stream.read();if(done)break;
   size+=value.byteLength;if(size>maxBytes){await stream.cancel();throw Error('catalogue_oversized');}
   text+=d.decode(value,{stream:true});
  }
  return JSON.parse(text+d.decode());
 } finally {stream.releaseLock();}
}
/** Fixed-origin adapter; results are configs only. Does not read or write any event/state. */
export async function publishedFederatedFixtures(fed,env,reviewed,fetchFn=fetch,now=Date.now()){
 const config=SOURCE_FEEDS[fed];
 const enabled=config&&env?.['COMMUNITY_ELIGIBLE_'+fed+'_WRITES']==='yes';
 if(!enabled)return {rows:[],denied:{disabled:1}};
 if(!Array.isArray(reviewed)||reviewed.length>200)return {rows:[],denied:{invalid_review_registry:1}};
 if(reviewed.length===0)return {rows:[],denied:{}};
 try{
  const packets=Object.fromEntries(await Promise.all(allFeeds.map(async f=>[f,await readPacket(fetchFn,config[f])])));
  return federatedFixtures(fed,packets,reviewed,now,true);
 }catch{return {rows:[],denied:{source_unavailable:1}};}
}
