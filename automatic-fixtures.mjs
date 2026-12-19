// Community fixtures derived only from ZonaOK's published HC calendar.
const catalogue='https://carlesjfontanillas-beep.github.io/ZonaOK/zonaok-agenda-setmanes.json';
export const automaticPattern=/^HC:A:\d{8}:[a-f0-9]{32}$/;
const format=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const normalize=s=>String(s??'').trim().normalize('NFC').replace(/\s+/g,' ').toUpperCase();
const str=s=>typeof s==='string'&&s.trim().length>0&&s.length<=140&&!/[\x00-\x1f<>]/.test(s);
const final=/FINAL|ACABAT|TERMINAT|FINISHED|AJORN|APLAZ|POSTPON|SUSP|ANUL|CANCEL|ABANDON/;
const live=/EN JOC|EN JUEGO|DIRECTE|EN CURS|LIVE|PLAYING|DESCANS|TIEMPO/;
const dayMs=86400000;
function kickoff(iso,time){
 const wanted=iso+' '+time;
 if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(wanted))return NaN;
 const guess=Date.parse(iso+'T'+time+':00Z');
 for(const delta of [1,2]){const u=guess-delta*3600000;if(Number.isFinite(u)&&format.format(new Date(u))===wanted)return u;}
 return NaN;
}
export async function activeFixtures(packet,now){
 if(packet?.schema!=='zonaok-partits-total-v1'||!Array.isArray(packet.matches)||packet.matches.length>15000)throw Error('catalogue');
 const earliest=format.format(new Date(now-2*3600000)),latest=format.format(new Date(now));
 if(!(packet.coverage?.start<=earliest.slice(0,10)&&packet.coverage?.end>=latest.slice(0,10)))throw Error('coverage');
 const enc=new TextEncoder(), candidates=new Map();
 for(const r of packet.matches){
  if(!r||(r.federation||'HC')!=='HC'||r.friendly||r.isFriendly||/NACIONAL CATALANA|AMIST[ÓO]S/.test(normalize(r.competition)))continue;
  const {iso,time,home,away,competition}=r, labels=[home,away,competition], k=iso+' '+time;
  if(k<earliest||k>latest||!labels.every(str)||normalize(home)===normalize(away))continue;
  const open=kickoff(iso,time),close=open+2*3600000;
  if(!Number.isFinite(open)||now<open||now>=close)continue;
  const status=normalize(r.status);
  const closed=final.test(status)||(Number.isInteger(r.homeScore)&&Number.isInteger(r.awayScore)&&!live.test(status));
  const canonical=JSON.stringify([iso,time,...labels.map(normalize)]);
  if(candidates.has(canonical)){candidates.set(canonical,null);continue;}
  candidates.set(canonical,closed?null:{home,away,competition,open,close,iso,enabled:true,rosters:{home:{},away:{}}});
 }
 const rows=await Promise.all([...candidates].filter(([,x])=>x).map(async ([seed,x])=>{
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(seed))).slice(0,16), b=>b.toString(16).padStart(2,'0')).join('');
  return {...x,id:'HC:A:'+x.iso.replace(/-/g,'')+':'+hash};
 }));
 return rows;
}
let memo=null;
export async function automaticFixtures(env,now=Date.now()){
 // Separate opt-in: this cannot enable manual, demo, HE, WS or Nacional fixtures.
 if(env.COMMUNITY_ELIGIBLE_HC_WRITES!=='yes')return [];
 if(!memo||now-memo.at>=15000){
  const at=now;let promise;
  promise=(async()=>{
   const r=await fetch(catalogue,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(6000)});
   if(!r.ok||!r.body)throw Error('catalogue unavailable');
   const rd=r.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});
   let n=0,s='';
   try{while(true){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>3_000_000){await rd.cancel();throw Error('catalogue oversized');}s+=dec.decode(value,{stream:true});}s+=dec.decode();}
   finally{rd.releaseLock();}
   return JSON.parse(s);
  })().catch(e=>{if(memo?.promise===promise)memo=null;throw e;});
  memo={at,promise};
 }
 const active=memo, minute=Math.floor(now/60000);
 if(active.minute!==minute){active.minute=minute;active.rows=active.promise.then(packet=>activeFixtures(packet,now));}
 return active.rows;
}
