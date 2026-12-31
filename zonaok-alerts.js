import {alertCategory,alertCategoryOptions,mountAlertCategoryPicker} from './zonaok-alerts-categories.js?v=20261224-catpicker1';
/* ZonaOK · Alertes: official public acta evidence only; calculation stays on the device. */
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const str=v=>String(v||'');
const team=(m,s)=>s===0?m.home:m.away;
const club=(m,s)=>m.clubs?.[s]||team(m,s);
const teamKey=(m,s)=>m.teams?.[s]||m.category+'|'+norm(m.competition)+'|'+norm(team(m,s));
const dateKey=m=>m.date+' '+(m.time||'00:00');
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'});
function currentFederation(){let v=window.ZonaOKFederacions?.mode||document.documentElement.dataset.zokFederacio;try{v=v||localStorage.getItem('ZONAOK_FEDERACIO_V1')}catch{}return ({all:'all',cat:'HC',esp:'HE',ws:'WS',HC:'HC',HE:'HE',WS:'WS'})[v]||'all';}
const key=(...x)=>x.join('|');
const CARD_RULES={
 HC:{first:4,next:3,source:'https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Bases-de-competicio-2026-2027_.pdf',section:'FCP 2026/27 · 1.11–1.12'},
 HE:{first:5,next:4,source:'https://fep.es/administracio/upload/gestio_arxius/BASES-temporada-26-27-ok-1.pdf',section:'RFEP 2026/27 · art. 23'}
};
export function computeAlerts(packet,fed,day=today()){
 const rules=CARD_RULES[fed];if(!rules||packet?.schema!=='zonaok-cards-'+fed.toLowerCase()+'-v1'||!Array.isArray(packet.matches)||!packet.names)throw Error('Dades de targetes no disponibles');
 const matches=packet.matches.slice().sort((a,b)=>dateKey(a).localeCompare(dateKey(b))||str(a.id).localeCompare(str(b.id))),timeline=new Map(),progress=new Map(),general=new Map(),alerts=[],seen=new Set(),seenMatches=new Set(),fallbackTimeline=new Map();
 const group=(m,s)=>key(fed,teamKey(m,s));
 for(const m of matches)for(const s of [0,1]){const k=group(m,s);if(!timeline.has(k))timeline.set(k,[]);timeline.get(k).push(m);const f=key(m.phase||'regular',norm(m.competition),norm(team(m,s)));if(!fallbackTimeline.has(f))fallbackTimeline.set(f,[]);fallbackTimeline.get(f).push(m);}
 const after=(m,n)=>n.date>m.date||n.date===m.date&&m.time&&n.time&&n.time>m.time;
 function candidates(m,s){const same=timeline.get(group(m,s))||[],exact=fallbackTimeline.get(key(m.phase||'regular',norm(m.competition),norm(team(m,s))))||[];return [...new Set([...same,...exact.filter(n=>!n.id)])].filter(n=>n!==m);}
 function nextMatch(m,s){return candidates(m,s).filter(n=>after(m,n)).sort((a,b)=>dateKey(a).localeCompare(dateKey(b)))[0]||null;}
 // FCP: a missing time or two indistinguishable fixtures cannot establish
 // which match follows the sanction. No assertion from chronological guessing.
 function ambiguousNext(m,s,next){
  if(fed!=='HC')return false;
  const rows=candidates(m,s);
  if(rows.some(n=>n.date===m.date&&(!m.time||!n.time||n.time===m.time)))return true;
  return !!next&&rows.some(n=>n!==next&&after(m,n)&&n.date===next.date&&(!next.time||!n.time||n.time===next.time));
 }
 function event(pid,m,s,kind,count,history,cycle=0){
  const k=key(pid,m.id,s,kind,cycle);if(seen.has(k))return;seen.add(k);
  const next=nextMatch(m,s);
  const expired=m.phase==='short'&&m.phaseEnded&&!next&&!['red','red_review'].includes(kind);
  const old=kind!=='near'&&(expired||!!next&&next.final&&next.state!=='administrative');
  const uncertain=ambiguousNext(m,s,next);
  alerts.push({id:k,pid,name:packet.names[pid]||'',fed,kind,count,cycle,team:team(m,s),club:club(m,s),category:m.category,competition:m.competition,match:m,side:s,next:uncertain?null:next,old:uncertain?false:old,expired,history:history.slice(),...(uncertain?{pendingReason:'Calendari ambigu · partit pendent de confirmar'}:{})});
 }
 for(const m of matches){
  if(!m.final||m.date>day||!m.id||!Array.isArray(m.cards)||seenMatches.has(m.id)||m.phase==='unverified'||fed==='HC'&&m.state==='administrative')continue;
  seenMatches.add(m.id);
  const perMatch=new Set();
  for(const [pid,s,b,r,y] of m.cards){
   if(!packet.names[pid]||![0,1].includes(s)||!Number.isInteger(b)||b<0||b>3||!Number.isInteger(r)||r<0||r>3||perMatch.has(pid))continue;
   perMatch.add(pid);
   // Exact FCP team; the RFEP seasonal history instead follows the player.
   const short=fed==='HC'&&m.phase==='short',k=fed==='HC'?key(pid,group(m,s)):pid,st=progress.get(k)||{cycle:0,carry:0,history:[],last:null,side:s,phase:m.phase||'regular'};
   if(fed==='HE'&&m.phase==='playoff'&&st.phase!=='playoff'){st.carry=0;st.history=[];st.phase='playoff';}
   if(fed==='HC'&&b===3){
    event(pid,m,s,'triple',3,[{m,s,b,r,y}]);
    // The FCP 2026/27 excludes the three blues causing accumulated red.
   }else{
    if(r>0&&b<3)event(pid,m,s,y>=2||y===null?'red_review':'red',r,[{m,s,b,r,y}]);
    // RFEP: the three blues from a red for accumulation DO count, but
    // the accumulated red alone does not impose an extra later match.
    if(b>0){
     st.carry+=b;st.history.push({m,s,b,r,y});st.last=m;st.side=s;
     let threshold=short?3:st.cycle===0?rules.first:rules.next;
     if(st.carry>=threshold){
      st.cycle++;event(pid,m,s,'cycle',threshold,st.history,st.cycle);
      st.carry-=threshold;st.history=st.carry?[{m,s,b:st.carry,r:0,y}]:[];
     }
     if(fed==='HC'&&!short){
      const g=general.get(pid)||{carry:0,categories:new Set(),history:[],triggered:false};
      g.carry+=b;g.categories.add(m.category);g.history.push({m,s,b,r,y});
      if(g.carry>=10&&g.categories.size>1&&!g.triggered){
       event(pid,m,s,'general',10,g.history);g.triggered=true;
       // The next general cycle begins after a served full jornada; acts
       // alone cannot establish that, so do not assert further general cycles.
      }
      general.set(pid,g);
     }
    }
   }
   progress.set(k,st);
  }
 }
 for(const [k,st] of progress){
  if(!st.last||!st.history.length)continue;
  if(st.last.phase==='short'&&st.last.phaseEnded)continue;
  if(fed==='HE'&&st.phase!=='playoff'&&(nextMatch(st.last,st.side)?.phase==='playoff'||(timeline.get(group(st.last,st.side))||[]).some(f=>f.phase==='playoff'&&f.date<=day&&f.final)))continue;
  const threshold=st.last.phase==='short'?3:st.cycle===0?rules.first:rules.next;
  if(st.carry===threshold-1){
   const pid=fed==='HC'?k.split('|')[0]:k;
   event(pid,st.last,st.side,'near',st.carry,st.history,st.cycle+1);
  }
 }
 if(fed==='HC'){
  // FCP Bases 2026/27 art. 1.11.1(2)-(3), checked 31/12/2026:
  // the absolute 10-blue-card jornada comes FIRST. The team cycle follows
  // in a DIFFERENT consecutive jornada. The public compact packet has dates
  // and team rosters, not a verified cross-category jornada or all possible
  // memberships. One absent roster never proves the whole jornada served.
  const generals=alerts.filter(a=>a.kind==='general');
  for(const g of generals){
   g.pendingReason='Jornada completa · pendent de verificar totes les categories';
   for(const a of alerts){
    if(a.pid!==g.pid||a.kind!=='cycle'||a.expired||a.match.phase==='short')continue;
    // A prior team cycle with a match strictly before the general trigger
    // cannot overlap that subsequent jornada. Preserve that independent check.
    if(a.next&&a.next.date<g.match.date)continue;
    // A team cycle triggered strictly after the general candidate's date
    // is not a simultaneous trigger. Do not blanket-block later cycles.
    if(g.next&&a.match.date>g.next.date)continue;
    // For simultaneous/unresolved candidates do not choose a second match
    // by calendar order alone: different dates may still be one jornada.
    a.next=null;
    a.pendingReason='Després de la jornada completa · partit pendent de confirmar';
   }
  }
  // Even outside the 10-card case, a single roster must not appear
  // as proof of two independent sanctions. A red of uncertain origin is
  // left for review; otherwise the order requires independent evidence.
  const absentByAct=new Map();
  for(const a of alerts){
   if(!a.next?.id||nextActaPresence(a,day)?.state!=='absent')continue;
   const k=key(a.pid,a.next.id),list=absentByAct.get(k)||[];
   list.push(a);absentByAct.set(k,list);
  }
  for(const list of absentByAct.values())if(list.length>1){
   const unambiguous=list.filter(a=>a.kind!=='red_review');
   for(const a of list)if(unambiguous.length!==1||a.kind==='red_review'){
    a.pendingReason='Coincidència de possibles sancions · ordre pendent de verificar';
   }
  }
  for(const a of alerts){
   if(a.kind==='near')continue;
   if(a.expired){a.old=true;continue;}
   // Retain administrative outcomes in Històric, with a pending triangle:
   // no acta, no proof, and no indefinitely active administrative badge.
   if(a.next?.final&&a.next.state==='administrative'&&a.next.date<=day){a.old=true;continue;}
   const check=nextActaPresence(a,day);
   a.old=check?.state==='present'||check?.state==='absent';
  }
 }
 return alerts.sort((a,b)=>Number(a.old)-Number(b.old)||Number(a.kind==='near')-Number(b.kind==='near')||dateKey(b.match).localeCompare(dateKey(a.match))||a.name.localeCompare(b.name,'ca'));
}
// Check the exact next match and side, using the verified full-roster
// projection. The absence of a disciplinary card alone is NOT evidence.
export function nextActaPresence(a,day=today()){
 const n=a.next;if(a.kind==='near'||a.expired)return null;
 if(a.fed==='HC'&&(a.pendingReason||a.kind==='general'))return {state:'pending',label:a.pendingReason||'Jornada completa · pendent de verificar totes les categories'};
 if(!n||!n.final||n.date>day||n.state==='administrative')return {state:'pending',label:n?.state==='administrative'?'Resultat administratiu · acta no verificable':n&&n.date<day?'Acta o resultat pendent':'Partit pendent'};
 const roster=n.presence,identity=teamKey(a.match,a.side),sides=[0,1].filter(i=>teamKey(n,i)===identity);
 if(n.state!=='available'||!n.id||sides.length!==1||!Array.isArray(roster)||roster.length!==2||!roster.every(x=>Array.isArray(x)&&x.every(pid=>typeof pid==='string'&&/^(?:HE:)?[1-9]\d*$/.test(pid))))return {state:'pending',label:'Acta pendent de verificar'};
 const side=sides[0],pid=String(a.pid);
 if(roster[1-side].includes(pid))return {state:'pending',label:'Equip a l’acta pendent de verificar'};
 return roster[side].includes(pid)?{state:'present',label:'Consta a l’acta'}:{state:'absent',label:'No consta a l’acta'};
}
function readLocal(k,fallback){try{return JSON.parse(localStorage.getItem(k)||'null')??fallback}catch{return fallback}}
function clubEntryKey(fed,m,s){return JSON.stringify([fed,String(m.league||''),norm(team(m,s)),norm(club(m,s))])}
function clubRecords(packet,fed){
 return [...new Map(packet.matches.flatMap(m=>[0,1].map(side=>[clubEntryKey(fed,m,side),{fed,team:team(m,side),raw:club(m,side),leagueId:m.league}]))).entries()];
}
let clubCatalogPromise=null;
function readClubCatalog(){
 if(clubCatalogPromise)return clubCatalogPromise;
 clubCatalogPromise=(async()=>{
  const mod=await import('./zonaok-club-catalog.mjs?v=20261215-club-id1');
  let packet={season:'2026/2027',clubLogos:window.ZonaOKFullAgendaClubLogos||{},clubAliases:window.ZonaOKFullAgendaClubAliases||{}};
  if(!Object.keys(packet.clubLogos).length){
   try{const response=await fetch('zonaok-agenda-setmanes.json',{cache:'no-cache'});if(!response.ok)throw Error('HTTP '+response.status);const p=await response.json();if(p?.schema==='zonaok-partits-total-v1'&&p.season==='2026/2027')packet={season:p.season,clubLogos:p.clubLogos||{},clubAliases:p.clubAliases||{}};}catch{}
  }
  return {mod,packet};
 })().catch(e=>{clubCatalogPromise=null;throw e});
 return clubCatalogPromise;
}
// Use the exact same resolver (and public crest/alias catalogue) as Favorits.
// Only the filter is grouped: per-team discipline and roster identities stay intact.
export function groupAlertClubs(items,mod,packet){
 const entries=items.flatMap(x=>x.clubRecords||[]),uniqueTeams=[...new Map(entries.map(([,r])=>[norm(r.team),{team:r.team}])).values()];
 const resolve=mod?.makeClubResolver?.(uniqueTeams,packet?.clubLogos||{})||(r=>r.team);
 const official=mod?.makeHcClubResolver?.(packet)||(()=>null);
 const groups=new Map(),entryGroups=new Map();
 for(const [id,r] of entries){
  // FCP's league-scoped identity resolves otherwise ambiguous aliases.
  // RFEP is resolved using the shared Favorites club resolver, never FCP IDs.
  const verified=r.fed==='HC'?official(r.team,'','',r.leagueId):null;
  const fromTeam=resolve({team:r.team,leagueId:r.leagueId});
  const fromRaw=resolve({team:r.raw,leagueId:r.leagueId});
  const name=verified?.name||((!fromTeam||norm(fromTeam)===norm(r.team))&&r.raw&&norm(r.raw)!==norm(r.team)?fromRaw||fromTeam:fromTeam)||r.raw||r.team;
  if(!name||!norm(name))continue;
  const k=norm(name);let group=groups.get(k);
  if(!group){group={id:k,n:name,feds:new Set(),aliases:new Set()};groups.set(k,group)}
  group.feds.add(r.fed);for(const n of [name,r.team,r.raw])if(n&&norm(n))group.aliases.add(norm(n));
  entryGroups.set(id,k);
 }
 return {groups:[...groups.values()],key(a){return entryGroups.get(clubEntryKey(a.fed,a.match,a.side))||norm(a.club||a.team)}};
}
function favoriteScope(){
 const p=readLocal('ZONAOK_FAVORITS_V1',{}),j=readLocal('zonaok.jugadors.preferences.v1',{});
 const clubs=new Set((p.clubs||[]).map(norm)),teams=(p.teams||[]).filter(x=>typeof x==='string').map(x=>x.split('|')),leagues=(p.categories||[]).concat(p.competitions||[]).map(norm);
 const players=new Set([...(j.favorites||[]),...(p.players||[])].map(str));
 return {clubs,has:clubs.size>0||teams.length>0||leagues.length>0||players.size>0,match(a){
  if(players.has(a.pid)||clubs.has(norm(a.club))||clubs.has(norm(a.team)))return true;
  if(teams.some(([f,n,...c])=>f===a.fed&&norm(n)===norm(a.team)&&norm(c.join('|'))===norm(a.competition)))return true;
  const l=norm(a.competition);
  return leagues.some(x=>x&&(l===x||l.startsWith(x+' ')));
 }};
}
const fmt=d=>{if(!d)return '';const [y,m,a]=d.split('-');return a+'/'+m+'/'+y};
const make=(tag,label,cls)=>{const n=document.createElement(tag);if(label!=null)n.textContent=label;if(cls)n.className=cls;return n};
const button=(label,fn,cls)=>{const b=make('button',label,cls);b.type='button';b.onclick=fn;return b};
let data=null,pending=null,checked=0,count=0,dialog=null,body=null,tab='sanctions',info=null,playerLookup=null,sanctionFedChange=null,inlineCleanup=null,generation=0;
let filtersCollapsed=false,filterToggle=null,playerPanel=null;
let shirtIndex=null,shirtPending=null,shirtChecked=0,detailSerial=0;
export function typicalAlertShirt(rows){
 if(!Array.isArray(rows))return null;
 const valid=rows.filter(v=>Array.isArray(v)&&Number.isInteger(v[0])&&v[0]>=0&&v[0]<=999&&Number.isInteger(v[1])&&v[1]>0);
 return valid.slice().sort((a,b)=>b[1]-a[1]||String(b[2]||'').localeCompare(String(a[2]||''))||a[0]-b[0])[0]||null;
}
function paintShirt(el){
 const value=typicalAlertShirt(shirtIndex?.[el.dataset.pid]);
 el.textContent=value?String(value[0]):'—';el.title=value?'Dorsal habitual · '+value[1]+' '+(value[1]===1?'acta':'actes'):'Dorsal no verificat';
 el.setAttribute('aria-label',value?'Dorsal '+value[0]:'Dorsal no verificat');
}
function loadShirts(){
 if(shirtIndex&&Date.now()-shirtChecked<180000)return Promise.resolve();
 if(shirtPending)return shirtPending;
 const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),12000),url=new URL('jugadors-blocs/dorsals.json',import.meta.url);
 shirtPending=(async()=>{let p;
  if(typeof DecompressionStream==='function')try{const r=await fetch(url+'.gz',{cache:'no-cache',signal:ctrl.signal});if(r.ok)p=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()}catch{}
  if(!p){const r=await fetch(url,{cache:'no-cache',signal:ctrl.signal});if(!r.ok)throw Error('Dorsals no disponibles');p=await r.json();}
  if(p.schema!=='zonaok-dorsals-v1'||!p.players||typeof p.players!=='object'||Array.isArray(p.players))throw Error('Dades no vàlides');
  shirtIndex=p.players;shirtChecked=Date.now();
 })().catch(()=>{}).finally(()=>{clearTimeout(timeout);shirtPending=null;});
 return shirtPending;
}

function setCount(n){if(count===n)return;count=n;window.dispatchEvent(new Event('zonaok:alerts-count'))}
async function packet(fed){
 const url='jugadors-blocs/cards-'+fed.toLowerCase()+'.json';
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
 try{
  if(typeof DecompressionStream!=='undefined'){
   try{const r=await fetch(url+'.gz',{cache:'no-cache',signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);return await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()}catch(e){if(controller.signal.aborted)throw e;}
  }
  const r=await fetch(url,{cache:'no-cache',signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);return r.json();
 }finally{clearTimeout(timeout)}
}
async function refresh(force=false){
 if(pending)return pending;
 if(!force&&data&&Date.now()-checked<180000){
  updateCount();return data;
 }
 pending=Promise.allSettled(['HC','HE'].map(async fed=>{
  const p=await packet(fed),rows=computeAlerts(p,fed);
  return {fed,rows,categories:[...new Map(p.matches.map(m=>{const c=alertCategory(fed,m.category,m.competition);return [c.label,c]})).values()],clubRecords:clubRecords(p,fed),season:p.season,asOf:p.asOf,agendaAsOf:p.agendaAsOf,final:p.matches.filter(m=>m.final).length,complete:p.matches.filter(m=>m.covered).length};
 })).then(rs=>{
  const items=rs.filter(r=>r.status==='fulfilled').map(r=>r.value);
  data={items,failed:['HC','HE'].filter(f=>!items.some(x=>x.fed===f))};checked=Date.now();updateCount();return data;
 }).finally(()=>{pending=null});
 return pending;
}
// A badge is an unread notification, not the number of active sanctions.
// The underlying cards remain available in Sancions and Històric.
const ALERT_SEEN_KEY='ZONAOK_ALERTS_SEEN_V1',seenInMemory=new Set(),MAX_SEEN=6000;
function seenAlertIds(){
 const stored=readLocal(ALERT_SEEN_KEY,[]);
 if(Array.isArray(stored))for(const id of stored)if(typeof id==='string'&&id.length<=200)seenInMemory.add(id);
 return seenInMemory;
}
export function activeAlertNotificationIds(snapshot,fav){
 const ids=new Set();if(!snapshot||!fav.has)return ids;
 for(const x of snapshot.items)for(const a of x.rows)if(!a.old&&a.kind!=='near'&&fav.match(a))ids.add(key(x.season||'2026/2027',a.fed,a.pid,a.match.id,a.side));
 return ids;
}
function markAlertsSeen(snapshot=data){
 const seen=seenAlertIds();let changed=false;
 for(const id of activeAlertNotificationIds(snapshot,favoriteScope()))if(!seen.has(id)){seen.add(id);changed=true}
 if(changed){
  while(seen.size>MAX_SEEN)seen.delete(seen.values().next().value);
  try{localStorage.setItem(ALERT_SEEN_KEY,JSON.stringify([...seen]))}catch{}
 }
 updateCount();
}
function updateCount(){
 const seen=seenAlertIds(),ids=activeAlertNotificationIds(data,favoriteScope());
 setCount([...ids].filter(id=>!seen.has(id)).length);
}
function css(){
 if(document.getElementById('zok-alerts-css'))return;
 const s=make('style');s.id='zok-alerts-css';s.textContent=`
body dialog.zok-alerts-dialog{box-sizing:border-box;position:fixed;inset:60px 0 45px;margin:auto;width:min(100%,1024px);max-width:100%;height:auto;max-height:calc(100dvh - 105px);border:1px solid #6b92ad;border-radius:12px;padding:7px;background:#102e48;color:#edf6ff;font:400 14px/1.35 system-ui,sans-serif;overflow:auto;overscroll-behavior:contain}
body dialog.zok-alerts-dialog.za-inline{inset:var(--za-top) 0 var(--za-bottom);margin:0 auto;width:min(100%,1024px);height:auto;max-height:none;z-index:1000;border:0;border-radius:0}
body.za-inline-open{overflow:hidden!important}
body dialog.zok-alerts-dialog:not([open]){display:none!important}.zok-alerts-dialog::backdrop{background:rgba(1,9,18,.84)}
.zok-alerts-dialog .za-head{display:flex;align-items:center;justify-content:space-between;gap:7px;min-height:50px;border-bottom:1px solid #fbc25277;margin-bottom:7px}.za-head h2{color:#fbc252;font-size:18px;font-weight:800;margin:0;text-transform:uppercase}
.zok-alerts-dialog button{font:700 14px/1.2 system-ui,sans-serif;padding:7px 10px;min-height:40px;border-radius:9px;border:1px solid #7098b5;background:#214969;color:#edf6ff;cursor:pointer}.zok-alerts-dialog .za-back{width:40px;height:40px;font-size:22px;color:#fbc252;flex:none}
.za-tabs{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:7px 0}.za-tabs button[aria-pressed=true],.za-mode-tabs button[aria-pressed=true]{background:#fbc252;color:#10273b;border-color:#ffc75a}
.zok-alerts-dialog .za-head-actions{display:flex;align-items:center;gap:7px;flex:none;margin-inline-start:auto}
.zok-alerts-dialog .za-filter-toggle{display:grid;place-items:center;flex:none;width:40px;height:40px;min-height:40px;padding:0;border:1px solid #7098b5;border-radius:9px;background:#214969;color:#fbc252}
.zok-alerts-dialog .za-filter-toggle span{width:12px;height:12px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);margin-right:4px}
.zok-alerts-dialog .za-filter-toggle[aria-expanded=true] span{transform:rotate(45deg);margin-top:-5px;margin-right:0}
html body .zok-alerts-dialog.za-filters-collapsed :is(.za-rules,.za-filters,.zok-ia-filterrow,.zok-ia-info,div.zok-ia-details){display:none!important}

.za-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:7px 0}
.za-mode-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin:7px 0}
html body .zok-alerts-dialog .za-mode-tabs button{min-width:0;width:100%;height:auto;min-height:40px;padding:5px 2px;font-size:14px;white-space:nowrap}
html body .zok-alerts-dialog .za-filters>.za-player-slot{display:contents!important}
html body .zok-alerts-dialog .za-filters>.za-player-slot>.zok-player-lookup{display:contents!important}
html body .zok-alerts-dialog .za-filters .zok-player-inputrow{grid-column:1/-1;min-width:0;gap:4px}
html body .zok-alerts-dialog .za-filters :is(.zok-player-options,.zok-player-result,.zok-player-inputrow + .zok-player-note){grid-column:1/-1;min-width:0}
html body .zok-alerts-dialog .za-filters .zok-player-inputrow + .zok-player-note:empty{display:none!important}
html body .zok-alerts-dialog .za-filters .zok-player-clear{flex:0 0 30px;width:30px;min-width:30px;height:40px;padding:0}
html body .zok-alerts-dialog .za-filters .zok-player-inputrow input{padding:7px;font-size:16px}
/* Club search stays in the two-column row; choices use full width below it. */
html body .zok-alerts-dialog .za-club-row{display:flex;align-items:center;min-width:0;gap:4px}
html body .zok-alerts-dialog .za-club-row input{flex:1;min-width:0;padding:7px!important}
html body .zok-alerts-dialog .za-club-clear{flex:0 0 30px;width:30px;min-width:30px;height:44px;padding:0;color:#fbc252;font-size:20px}
html body .zok-alerts-dialog .za-club-results{grid-column:1/-1;min-width:0;display:grid;grid-auto-rows:max-content;align-content:start;gap:0;max-height:min(230px,35dvh);overflow-y:auto;overscroll-behavior:contain;background:transparent;border:0;border-radius:0;padding:0}
html body .zok-alerts-dialog .za-club-results[hidden],html body .zok-alerts-dialog .za-club-clear[hidden]{display:none!important}
html body .zok-alerts-dialog .za-club-results button{box-sizing:border-box;width:100%;height:auto!important;min-height:40px;padding:8px 7px!important;text-align:left;white-space:normal;overflow-wrap:anywhere;font-size:14px!important;font-weight:400;background:transparent!important;border:0!important;border-bottom:1px solid #7194ad40!important;border-radius:0!important;box-shadow:none!important}
html body .zok-alerts-dialog .za-club-results button[aria-selected=true]{color:#fbc252;background:#293f4c!important}
html body .zok-alerts-dialog .za-club-results .za-club-favorite{color:#fbc252;font-weight:700}
.za-filters select,.za-filters input{min-width:0;box-sizing:border-box;width:100%;height:44px;background:#173d59;border:1px solid #7194ad;border-radius:9px;padding:7px;color:#edf6ff;font:400 16px system-ui}.za-filters input{grid-column:1/-1}.za-filters label{display:grid;gap:3px;font-size:14px;color:#fbc252}.za-full{grid-column:1/-1}
html body .zok-alerts-dialog .za-filters :is(select,input){display:block!important;box-sizing:border-box!important;width:100%!important;max-width:none!important;min-width:0!important;background-color:#173d59!important;color:#edf6ff!important;border:1px solid #7194ad!important;border-radius:9px!important;font-size:16px!important;color-scheme:dark}
html body .zok-alerts-dialog .za-filters select{-webkit-appearance:none!important;appearance:none!important;padding:7px 26px 7px 9px!important;background-image:linear-gradient(45deg,transparent 50%,#fbc252 50%),linear-gradient(135deg,#fbc252 50%,transparent 50%);background-position:calc(100% - 13px) 50%,calc(100% - 8px) 50%;background-size:5px 5px;background-repeat:no-repeat}
html body .zok-alerts-dialog .za-filters>.za-full{grid-column:1/-1!important;display:block!important;width:100%!important;min-width:0!important;max-width:none!important}
html body .zok-alerts-dialog .za-filters .za-full input[type=search]{display:block!important;width:100%!important;max-width:none!important}
.za-rules summary,.za-card summary{list-style:none}.za-rules summary::-webkit-details-marker,.za-card summary::-webkit-details-marker{display:none}.za-rules summary::before,.za-card summary::before{content:'›';display:inline-block;margin-inline-end:7px;color:#fbc252}.za-rules[open] summary::before,.za-card details[open] summary::before{transform:rotate(90deg)}
.za-note,.za-coverage{margin:7px 0;font-size:14px;color:#c5dbe8;line-height:1.35}.za-rules{margin:7px 0;border:1px solid #60829d;border-radius:9px;padding:7px}.za-rules summary{cursor:pointer;color:#fbc252;font-weight:700;font-size:14px}.za-rules p{margin:7px 0}.za-rules a,.za-card a{color:#fbc252;font-weight:700;text-decoration:none}
.za-list{display:grid;gap:7px}.za-card{background:#173d59;border:1px solid #527b9b;border-left:4px solid #e6ad58;border-radius:9px;padding:10px;min-width:0;overflow-wrap:anywhere}.za-card[data-kind=near]{border-left-color:#439cf2}.za-card[data-kind=red],.za-card[data-kind=triple],.za-card[data-kind=red_review]{border-left-color:#f27979}.za-card[data-old=true]{background:#122c41;opacity:.85}
.za-card header{display:flex;align-items:flex-start;justify-content:space-between;gap:7px}.za-card strong{font-size:16px;color:#edf6ff}.za-card .za-pill{display:inline-flex;align-items:center;gap:4px;font-size:14px;font-weight:700;white-space:nowrap;color:#fbc252}.za-card .za-icon{display:inline-block;width:15px;height:20px;border-radius:3px;background:#438cf5;box-shadow:0 0 0 1px #ffffff42;flex:none}.za-card[data-kind=red] .za-icon,.za-card[data-kind=triple] .za-icon,.za-card[data-kind=red_review] .za-icon{background:#f26464}.za-card p{margin:5px 0;font-size:14px}.za-title{font-size:15px;font-weight:800;color:#fbc252}.za-card details{margin-top:7px}.za-card summary{color:#b6d2e5;font-size:14px;cursor:pointer}.za-more{margin-top:7px;width:100%}.za-error{color:#ffc7a6}.za-next{color:#ebf3fa;font-weight:700}
.za-presence{display:flex;align-items:center;gap:7px;min-width:0;margin:7px 0;color:#dcebf7;font-size:14px;font-weight:700}
.za-presence-icon{box-sizing:border-box;display:grid;place-items:center;flex:0 0 40px;width:40px;height:40px;border-radius:8px;color:#fbc252;background:#3c3928;border:1px solid currentColor}
.za-presence[data-state=absent] .za-presence-icon{color:#77da9c;background:#173e35}
.za-presence[data-state=present] .za-presence-icon{color:#ff8585;background:#46252e}
.za-presence-icon svg{width:28px;height:28px;display:block;fill:none;stroke:currentColor;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
.za-card[data-old=true] .za-presence{opacity:1}
.za-presence-link{margin-inline-start:auto;white-space:nowrap;color:#fbc252}
.za-match{font-weight:600}.za-category{color:#c5dbe8}
/* Three compact rows. Full names, date, evidence and links remain in +. */
html body .zok-alerts-dialog .za-card{padding:7px;display:grid;gap:4px;box-sizing:border-box}
.za-card .za-compact-head,.za-card .za-compact-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
.za-card .za-player-name{display:flex;align-items:center;gap:5px;flex:1;min-width:0;line-height:1.2}
body dialog.zok-alerts-dialog.za-player-open{display:flex;flex-direction:column;overflow:hidden;height:calc(100dvh - 105px)}
body dialog.zok-alerts-dialog.za-inline.za-player-open{height:auto}
.zok-alerts-dialog.za-player-open>:not(.za-player-panel){display:none!important}
.za-player-panel{display:flex;flex:1;flex-direction:column;min-height:0;min-width:0}
.za-player-panel>.za-head{flex:none}
.za-player-frame{display:block;width:100%;border:0;flex:1;min-height:0;background:#102e48}
html body .zok-alerts-dialog .za-card button.za-player-name{padding:0;border:0;border-radius:4px;background:none;color:inherit;min-height:24px;text-align:left;justify-content:flex-start;cursor:pointer}
.za-card .za-player-name:focus-visible{outline:2px solid #fbc252;outline-offset:2px}
.za-card .za-player-name-text{font-size:16px;font-weight:800;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.za-dorsal{box-sizing:border-box;display:grid;place-items:center;min-width:24px;width:auto;height:24px;padding:0 3px;border:1px solid #7998ac;border-radius:99px;color:#edf6ff;background:#102e48;font-weight:800;font-size:14px;flex:none}
.za-card .za-pill{flex:none;gap:4px;font-size:14px}.za-card .za-card-count{display:inline-flex;align-items:center;gap:3px}
.za-card .za-card-count[data-color=blue] .za-icon{background:#438cf5}
.za-card .za-card-count[data-color=red] .za-icon{background:#f26464}
.za-card .za-compact-match{display:flex;align-items:center;min-width:0;gap:5px;font-size:14px;line-height:1.25;color:#edf6ff}
.za-compact-date{font-weight:750;white-space:nowrap;flex:none;color:#fbc252}
.za-compact-teams{display:flex;align-items:center;justify-content:flex-start;gap:4px;flex:1;min-width:0;white-space:nowrap;text-align:left;overflow:hidden}
.za-compact-teams>span:not(.za-team-divider){flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;text-align:left}
.za-compact-teams>.za-team-divider{flex:none}
html body .zok-alerts-dialog .za-card .za-player-team{color:#fbc252!important}
.za-compact-pending{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.za-compact-category{flex:1;min-width:0;font-size:14px;line-height:1.25;color:#c5dbe8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.za-compact-actions{display:flex;align-items:center;gap:6px;flex:none}
.za-card .za-compact-presence{display:inline-flex;margin:0;flex:none}
html body .zok-alerts-dialog .za-card .za-expand{display:grid;place-items:center;box-sizing:border-box;width:32px;height:32px;min-width:32px;min-height:32px;background:#214969;border:1px solid #7098b5;padding:0;color:#fbc252;font-size:23px;line-height:1;font-weight:700;flex:none}
.za-card .za-card-detail{border-top:1px solid #527b9b;padding-top:6px;margin-top:3px;min-width:0}
html body .zok-alerts-dialog .za-card-detail[hidden]{display:none!important}
.za-card[data-expanded=true] .za-player-name-text{white-space:normal;overflow-wrap:anywhere}
.za-card .za-card-detail h4{font-size:14px;color:#fbc252;margin:8px 0 3px}
.za-card .za-card-detail p{margin:4px 0;font-size:14px}
/* Explicit type scale for the compact sanctions card, including iOS Safari. */
html body .zok-alerts-dialog .za-card{-webkit-text-size-adjust:100%;text-size-adjust:100%}
html body .zok-alerts-dialog .za-card .za-player-name-text{font-size:16px!important}
html body .zok-alerts-dialog .za-card :is(.za-compact-match,.za-compact-match span,.za-compact-category,.za-card-detail .za-match,.za-card-detail .za-category,.za-card-detail .za-next){font-size:14px!important}
html body .zok-alerts-dialog .za-card-detail :is(p,span,a,h4,div){font-size:14px!important;line-height:1.35}
.za-card[data-expanded=true] .za-compact-category,.za-card[data-expanded=true] .za-compact-pending{white-space:normal;overflow-wrap:anywhere;overflow:visible}
.za-card .za-detail-presence{display:flex;flex-wrap:wrap;gap:4px 7px;align-items:center;margin:3px 0}
.za-history-row{display:flex;align-items:baseline;gap:7px;min-width:0;margin:3px 0}
.za-history-row span{min-width:0;flex:1;overflow-wrap:anywhere}
.za-history-row a{flex:none}


.za-card .za-detail-presence{display:flex;align-items:center;gap:7px;min-width:0}
.za-card .za-detail-presence span{flex:1}

`;document.head.append(s);
}
function renderFilterVisibility(){
 dialog.classList.toggle('za-filters-collapsed',filtersCollapsed);
 const label=filtersCollapsed?'Mostra filtres i normativa':'Amaga filtres i normativa';
 filterToggle.setAttribute('aria-expanded',String(!filtersCollapsed));filterToggle.setAttribute('aria-label',label);filterToggle.title=label;
}
function closePlayerPanel(restore=true){
 if(!playerPanel)return;const {panel,opener,scroll}=playerPanel;playerPanel=null;panel.remove();dialog.classList.remove('za-player-open');dialog.setAttribute('aria-labelledby','zok-alerts-title');
 if(restore&&dialog.open){dialog.scrollTop=scroll;if(opener.isConnected)opener.focus({preventScroll:true});}
}
function openPlayerPanel(a,opener){
 const pid=String(a.pid);
 if(!(/^[1-9]\d*$/.test(pid)&&a.fed==='HC'||/^HE:[1-9]\d*$/.test(pid)&&a.fed==='HE'))return;
 closePlayerPanel(false);
 const panel=make('section',null,'za-player-panel'),head=make('header',null,'za-head'),title=make('h2','Fitxa del jugador');title.id='za-player-title';
 const back=button('←',()=>closePlayerPanel(),'za-back');back.setAttribute('aria-label','Torna a Alertes');head.append(title,back);
 const frame=make('iframe',null,'za-player-frame');frame.title='Fitxa de '+a.name;const url=new URL('jugadors.html',document.baseURI);url.searchParams.set('v','20261224-alert-player1');url.searchParams.set('playerId',pid);url.searchParams.set('playerFrame','1');frame.src=url.href;
 panel.append(head,frame);playerPanel={panel,opener,scroll:dialog.scrollTop};dialog.append(panel);dialog.classList.add('za-player-open');dialog.setAttribute('aria-labelledby',title.id);dialog.scrollTop=0;back.focus();
}
function header(){closePlayerPanel(false);
 dialog.replaceChildren();const h=make('header',null,'za-head'),title=make('h2','Alertes');title.id='zok-alerts-title';const back=button('←',()=>dialog.close(),'za-back');back.setAttribute('aria-label','Torna enrere');
 const actions=make('div',null,'za-head-actions');filterToggle=button('',()=>{filtersCollapsed=!filtersCollapsed;renderFilterVisibility();if(filtersCollapsed){const focused=document.activeElement;if(focused&&focused.closest('.za-rules,.za-filters,.zok-ia-filterrow,div.zok-ia-details'))filterToggle.focus();}},'za-filter-toggle');
 const arrow=make('span');arrow.setAttribute('aria-hidden','true');filterToggle.append(arrow);actions.append(filterToggle,back);h.append(title,actions);dialog.append(h);renderFilterVisibility();
 const tabs=make('div',null,'za-tabs');for(const [v,l] of [['sanctions','Sancions'],['info','Buscar amistós']]){
 const b=button(l,()=>switchTab(v));b.dataset.zaTab=v;b.setAttribute('aria-pressed',String(tab===v));tabs.append(b);
 }dialog.append(tabs);body=make('div',null,'za-content');dialog.append(body);
}
function switchTab(v){
 tab=v;generation++;info?.destroy?.();info=null;playerLookup?.destroy?.();playerLookup=null;sanctionFedChange=null;header();
 if(tab==='sanctions')void showSanctions();
 else{
  const gen=generation;body.textContent='Carregant calendaris…';
  import('./zonaok-alerts-informatives.js?v=20261224-catpicker1').then(m=>{if(gen!==generation||!dialog.open)return;body.replaceChildren();info=m.mountInformativeAlerts(body,{initialFederation:currentFederation()})}).catch(()=>{if(gen===generation)body.textContent='No s’han pogut carregar els calendaris. Torna-ho a provar.'});
 }
}
function select(label,values,selected,onchange){
 const wrap=make('label',label),sel=make('select');for(const [v,l] of values){const o=make('option',l);o.value=v;sel.append(o)}sel.value=selected;sel.onchange=onchange;wrap.append(sel);return [wrap,sel];
}
function regulation(datasets){
 const d=make('details',null,'za-rules');d.append(make('summary','Normativa i criteris'));d.append(make('p','Alertes orientatives de les actes disponibles. No són resolucions oficials de sanció. Verd: no consta a l’acta verificada del partit següent; vermell: hi consta (no implica que hagi jugat ni que hi hagi una infracció); groc: partit o acta pendent de verificar.'));
 const coverage=make('div',null,'za-rules-coverage');d.append(coverage);
 d.setCoverage=fed=>{coverage.replaceChildren();for(const x of datasets.items.filter(x=>fed==='all'||x.fed===fed))coverage.append(make('p',x.fed+' · '+x.complete+'/'+x.final+' actes amb cobertura de targetes · '+(x.asOf?'dades '+fmt(x.asOf.slice(0,10)):'data no verificada'),'za-coverage'));};
 d.append(make('p','HC: 4 blaves del mateix equip, després 3 per cicle. Tres blaves en un mateix partit comporten una suspensió i no sumen al cicle de l’equip. El cicle de 10 en diverses categories és addicional. La vermella directa és cautelar i queda subjecta al CCDE.'));
 d.append(make('p','HE: 5 blaves, després 4. Les tres blaves del mateix partit sumen al cicle; la vermella per acumulació no comporta una altra sanció per si sola. En acabar la lliga regular, el saldo es reinicia, mantenint el cicle.'));
 d.append(make('p','El càlcul es basa en actes importades i només abasta jugadors. No certifica el compliment de la sanció, ni les resolucions disciplinàries o possibles canvis de calendari. — = sense dada verificada. Fases finals HC amb format curt identificat: cicle separat de 3 i prescripció en acabar la fase; eliminatòries d’ascens/descens segueixen dins la mateixa competició. HE reinicia el saldo de blaves en passar de lliga regular a eliminatòries però manté el número de cicle. WS i fases amb format no identificat no es calculen.'));
 for(const f of ['HC','HE']){const a=make('a',CARD_RULES[f].section);a.href=CARD_RULES[f].source;a.target='_blank';a.rel='noopener noreferrer';const p=make('p');p.append(a);d.append(p)}
 return d;
}
function actLink(m,fed){
 if(!/^\d+$/.test(m.league)||!/^\d+$/.test(m.match))return '';
 return fed==='HC'?'https://www.hoqueipatins.fecapa.cat/?liga='+m.league+'&partido='+m.match:'https://www.hockeypatines.fep.es/?liga='+m.league+'&partido='+m.match;
}
function presenceBadge(a){
 const check=nextActaPresence(a);if(!check)return null;
 const badge=make('span',null,'za-presence za-compact-presence');badge.dataset.state=check.state;badge.title=check.label;badge.setAttribute('role','img');badge.setAttribute('aria-label',check.label);
 const icon=make('span',null,'za-presence-icon');icon.setAttribute('aria-hidden','true');
 const paths={absent:'<path d="m5 12 4 4L19 6"/>',present:'<path d="M6 6l12 12M18 6 6 18"/>',pending:'<path d="M12 3 22 21H2L12 3Z"/><path d="M12 9v5m0 3v.1"/>'};
 icon.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[check.state]+'</svg>';badge.append(icon);return badge;
}
// Highlight the team attached to the sanction, not the home side or club guess.
export function alertTeamSide(a,shown){
 if(!shown||![0,1].includes(a.side))return null;
 if(shown===a.match)return a.side;
 const candidates=[0,1].filter(s=>teamKey(shown,s)===teamKey(a.match,a.side));
 if(candidates.length===1)return candidates[0];
 if(candidates.length||shown.id||norm(shown.competition)!==norm(a.match.competition)||(shown.phase||'regular')!==(a.match.phase||'regular'))return null;
 const names=[0,1].filter(s=>norm(team(shown,s))===norm(team(a.match,a.side)));
 return names.length===1?names[0]:null;
}
function compactTeamName(value){
 const full=String(value||'').trim();
 // Only abbreviate generic club prefixes, never use fuzzy team identities.
 return full.replace(/^(?:CLUB PAT[IÍ]|CLUB HOQUEI|HOQUEI CLUB|CLUB HOCKEY|HOCKEY CLUB|HOQUEI PATINS|CLUB PATIN|CPI|CHP|HCP|CP|CH|HC)\s+/i,'')||full;
}
function reasonText(a){return a.kind==='near'?'A 1 blava de sanció':a.kind==='cycle'||a.kind==='general'||a.kind==='triple'?'Possible sanció · '+a.count+' blaves':a.kind==='red_review'?'Vermella · pendent de confirmar':'Possible sanció · vermella';}
function countBadge(color,count){
 const b=make('span',null,'za-card-count');b.dataset.color=color;b.append(make('span',null,'za-icon'),document.createTextNode(String(count)));return b;
}
function card(a){
 const c=make('article',null,'za-card');c.dataset.kind=a.kind;c.dataset.old=String(a.old);c.dataset.expanded='false';
 const h=make('header',null,'za-compact-head'),left=button('',()=>openPlayerPanel(a,left),'za-player-name'),dorsal=make('span',null,'za-dorsal'),name=make('strong',a.name,'za-player-name-text'),right=make('span',null,'za-pill');
 dorsal.dataset.pid=String(a.pid);paintShirt(dorsal);name.title=a.name;left.setAttribute('aria-label','Fitxa de '+a.name);left.append(dorsal,name);const reason=reasonText(a);right.title=reason;right.setAttribute('aria-label',reason);
 if(a.kind.startsWith('red'))right.append(countBadge('red',a.count));
 else{right.append(countBadge('blue',a.count));if(a.kind==='triple'){const red=a.history.at(-1)?.r;if(red>0)right.append(countBadge('red',red));}}
 h.append(left,right);
 const n=!a.expired?a.next:null,shown=n||(a.kind==='near'||a.expired?a.match:null),match=make('div',null,'za-compact-match');
 if(shown){
  const date=make('span',fmt(shown.date).slice(0,5),'za-compact-date');date.title=fmt(shown.date);
  const teams=make('span',null,'za-compact-teams'),home=make('span',compactTeamName(shown.home)),away=make('span',compactTeamName(shown.away));
  home.title=shown.home;away.title=shown.away;teams.title=shown.home+' – '+shown.away;const side=alertTeamSide(a,shown);if(side!==null){const own=[home,away][side];own.classList.add('za-player-team');own.title='Equip del jugador: '+team(shown,side);own.setAttribute('aria-label',own.title);}teams.append(home,make('span','–','za-team-divider'),away);match.append(date,teams);
 }else match.append(make('span','Pendent','za-compact-date'),make('span',compactTeamName(a.team),'za-compact-pending za-player-team'));
 const foot=make('div',null,'za-compact-foot'),category=make('span',(shown?.competition||a.competition)+' · '+a.fed,'za-compact-category');category.title=category.textContent;
 const actions=make('div',null,'za-compact-actions'),badge=presenceBadge(a);
 const detail=make('div',null,'za-card-detail');detail.id='za-card-detail-'+(++detailSerial);detail.hidden=true;
 const expand=button('+',()=>{detail.hidden=!detail.hidden;const open=!detail.hidden;c.dataset.expanded=String(open);expand.setAttribute('aria-expanded',String(open));expand.setAttribute('aria-label',open?'Amaga el detall':'Mostra el detall');expand.textContent=open?'−':'+';},'za-expand');expand.setAttribute('aria-label','Mostra el detall');expand.setAttribute('aria-expanded','false');expand.setAttribute('aria-controls',detail.id);actions.append(expand);if(badge)actions.append(badge);foot.append(category,actions);
 c.append(h,match,foot,detail);
 const extraReason=a.kind==='near'?'A 1 blava de sanció':a.kind==='triple'?'Possible sanció per acumulació en un partit':a.kind==='red_review'?'Vermella · pendent de confirmar':a.kind==='red'?'Possible sanció per vermella':'Possible sanció per acumulació';
 detail.append(make('p',extraReason,'za-title'));
 if(a.expired)detail.append(make('p','Fase final tancada · no es trasllada a la lliga'));
 const check=nextActaPresence(a),href=n?.final?actLink(n,a.fed):'',actLinks=new Set();
 if(check||href){const line=make('div',null,'za-detail-presence');
  if(check)line.append(make('span',check.label));
  if(href){actLinks.add(href);const label=a.kind==='general'?'Acta candidata':'Acta següent',title=a.kind==='general'?'Acta candidata · jornada completa no acreditada':'Acta del partit següent';const l=make('a',label);l.href=href;l.title=title;l.setAttribute('aria-label',title);l.target='_blank';l.rel='noopener noreferrer';line.append(l)}detail.append(line);}
 if(a.kind==='general')detail.append(make('p','Cal contrastar tota la jornada. La sanció d’equip coincident va després, en una altra jornada.'));
 if(a.fed==='HC'&&a.kind==='red')detail.append(make('p','Jornada actual i següent · CCDE.'));
 if(a.match.phase==='short')detail.append(make('p','Fase final curta · protocol específic.'));
 const historyTeams=new Set(a.history.map(e=>team(e.m,e.s)+'|'+e.m.competition)),multiple=historyTeams.size>1;
 detail.append(make('h4','Actes i recompte'));
 for(const e of a.history){
  const row=make('div',null,'za-history-row'),cards=[e.b?e.b+' '+(e.b===1?'blava':'blaves'):'',e.r?e.r+' '+(e.r===1?'vermella':'vermelles'):''].filter(Boolean).join(' · ');
  const info=fmt(e.m.date)+(multiple?' · '+compactTeamName(team(e.m,e.s))+' · '+e.m.competition:'')+(cards?' · '+cards:'');row.append(make('span',info));
  const link=actLink(e.m,a.fed);if(link&&!actLinks.has(link)){actLinks.add(link);const l=make('a','Acta');l.href=link;l.setAttribute('aria-label','Acta del '+fmt(e.m.date));l.target='_blank';l.rel='noopener noreferrer';row.append(l)}detail.append(row);
 }
 return c;
}
async function showSanctions(force=false){
 playerLookup?.destroy?.();playerLookup=null;sanctionFedChange=null;const gen=++generation;body.replaceChildren(make('p','Carregant actes i targetes…','za-note'));
 const shirts=loadShirts();
 const d=await refresh(force);const catalog=await readClubCatalog().catch(()=>({mod:null,packet:null}));const clubGroups=groupAlertClubs(d.items,catalog.mod,catalog.packet);if(gen!==generation||tab!=='sanctions'||!dialog.open)return;
 body.replaceChildren();const fav=favoriteScope(),controls=make('div',null,'za-filters'),all=d.items.flatMap(x=>x.rows);
 const state={fed:currentFederation(),category:'',club:'',mode:'active',selected:null};let limit=50;
 const filters=()=>{
  const results=all.filter(a=>(state.fed==='all'||a.fed===state.fed)&&(!state.category||alertCategory(a.fed,a.category,a.competition).label===state.category)&&(!state.club||clubGroups.key(a)===state.club)&&(state.selected===null||a.pid===state.selected.pid&&a.fed===state.selected.fed));
  return results.sort((a,b)=>Number(fav.match(b)||fav.clubs.has(clubGroups.key(b)))-Number(fav.match(a)||fav.clubs.has(clubGroups.key(a))));
 };
 const [catWrap,cat]=select('Categoria',[['','Categoria: totes']],'',()=>{state.category=cat.value;paint()});
 const modes=make('div',null,'za-mode-tabs');modes.setAttribute('role','group');modes.setAttribute('aria-label','Mostra avisos');
 const modeValues=[['active','Sancions','Mostra sancions'],['near','A 1 blava','A una blava'],['history','Històric','Històric'],['all','Tots','Tots els avisos']];
 for(const [v,l,aria] of modeValues){const b=button(l,()=>{state.mode=v;for(const x of modes.children)x.setAttribute('aria-pressed',String(x.dataset.mode===v));paint()});b.dataset.mode=v;b.setAttribute('aria-label',aria);b.setAttribute('aria-pressed',String(v===state.mode));modes.append(b);}
 cat.setAttribute('aria-label','Categoria');
 const clubRow=make('div',null,'za-club-row'),clubInput=make('input'),clubResults=make('div',null,'za-club-results');
 clubInput.type='text';if(!catalog.mod){clubInput.disabled=true;clubInput.placeholder='Clubs no disponibles';}clubInput.inputMode='search';clubInput.autocomplete='off';clubInput.placeholder=catalog.mod?'Cerca club':'Clubs no disponibles';clubInput.setAttribute('aria-label','Club');clubInput.setAttribute('role','combobox');clubInput.setAttribute('aria-autocomplete','list');clubInput.setAttribute('aria-expanded','false');
 clubResults.id='za-club-results';clubResults.setAttribute('role','listbox');clubResults.setAttribute('aria-label','Clubs');clubResults.hidden=true;clubInput.setAttribute('aria-controls',clubResults.id);
 let clubOptions=[],visibleClubs=[],clubActive=-1;
 const clearClub=button('×',()=>chooseClub(''),'za-club-clear');clearClub.setAttribute('aria-label','Esborra el club');clearClub.hidden=true;
 clubRow.append(clubInput,clearClub);controls.append(cat,clubRow,clubResults);const categoryPicker=mountAlertCategoryPicker(cat);
 function closeClub(){clubResults.hidden=true;clubInput.setAttribute('aria-expanded','false');clubInput.removeAttribute('aria-activedescendant');clubActive=-1}
 function syncClub(){clubInput.value=clubOptions.find(x=>x.id===state.club)?.label||'';clearClub.hidden=!state.club;closeClub()}
 function chooseClub(id){state.club=id;syncClub();clubInput.blur();paint()}
 function showClubOptions(){
  const q=norm(clubInput.value),selectedLabel=clubOptions.find(x=>x.id===state.club)?.label;
  const words=clubInput.value===selectedLabel?[]:q.split(' ').filter(Boolean);
  visibleClubs=[{id:'',label:'Tots els clubs'},...clubOptions.filter(x=>words.every(w=>[norm(x.label),...x.aliases].some(n=>n.includes(w))))];
  clubResults.replaceChildren();clubActive=-1;clubInput.removeAttribute('aria-activedescendant');
  for(const [i,x] of visibleClubs.entries()){
   const opt=button((x.favorite?'★ ':'')+x.label,()=>chooseClub(x.id),x.favorite?'za-club-favorite':'');
   opt.id='za-club-option-'+i;opt.setAttribute('role','option');opt.setAttribute('aria-selected','false');opt.tabIndex=-1;
   opt.addEventListener('pointerdown',e=>e.preventDefault());clubResults.append(opt);
  }
  if(visibleClubs.length===1&&words.length)clubResults.append(make('p','Cap club trobat','za-note'));
  clubResults.hidden=false;clubInput.setAttribute('aria-expanded','true');
 }
 clubInput.addEventListener('focus',()=>{clubInput.select();showClubOptions()});
 clubInput.addEventListener('input',showClubOptions);
 clubInput.addEventListener('blur',()=>syncClub());
 clubInput.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();syncClub();clubInput.blur();return}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();if(clubResults.hidden)showClubOptions();
   const n=visibleClubs.length;clubActive=clubActive<0?(e.key==='ArrowDown'?0:n-1):(clubActive+(e.key==='ArrowDown'?1:-1)+n)%n;
   for(const [i,opt] of Array.from(clubResults.querySelectorAll('[role=option]')).entries())opt.setAttribute('aria-selected',String(i===clubActive));
   const opt=clubResults.querySelector('#za-club-option-'+clubActive);if(opt){clubInput.setAttribute('aria-activedescendant',opt.id);opt.scrollIntoView({block:'nearest',inline:'nearest'})}return
  }
  if(e.key==='Enter'&&!clubResults.hidden){e.preventDefault();const choice=visibleClubs[clubActive]||(visibleClubs.length===2?visibleClubs[1]:null);if(choice)chooseClub(choice.id)}
 });
 const searchWrap=make('div',null,'za-player-slot');controls.append(searchWrap);
 const status=make('p',null,'za-note'),list=make('div',null,'za-list'),more=button('Més avisos',()=>{limit+=50;render()},'za-more');more.hidden=true;
 const rules=regulation(d),failure=make('div',null,'za-failure');body.append(rules,modes,controls,failure,status,list,more);
 function updateCoverage(){rules.setCoverage(state.fed);failure.replaceChildren();const failed=d.failed.filter(f=>state.fed==='all'||state.fed===f);if(failed.length)failure.append(make('p','Sense dades actuals de '+failed.join(' i ')+'. No es poden descartar sancions.','za-note za-error'),button('Torna-ho a provar',()=>showSanctions(true)));}
 function updateCategories(){
  const categories=alertCategoryOptions(d.items.filter(a=>state.fed==='all'||a.fed===state.fed).flatMap(a=>a.categories));
  cat.replaceChildren();if(!categories.includes(state.category))state.category='';for(const v of ['',...categories]){const o=make('option',v||'Categoria: totes');o.value=v;cat.append(o)}cat.value=state.category;categoryPicker.sync();
 }
 function updateClubs(){
  const opts=clubGroups.groups.filter(x=>state.fed==='all'||x.feds.has(state.fed));
  const isFavorite=x=>fav.clubs.has(x.id)||[...x.aliases].some(n=>fav.clubs.has(n));
  opts.sort((a,b)=>Number(isFavorite(b))-Number(isFavorite(a))||a.n.localeCompare(b.n,'ca'));
  if(!opts.some(x=>x.id===state.club))state.club='';
  clubOptions=opts.map(x=>({...x,label:x.n,favorite:isFavorite(x)}));
  syncClub();
 }
 function render(){
  const rows=filters().filter(a=>state.mode==='all'||state.mode==='near'&&a.kind==='near'||state.mode==='history'&&a.old||state.mode==='active'&&!a.old&&a.kind!=='near');
  list.replaceChildren();more.hidden=true;
  if(state.fed==='WS'){status.textContent='WS: règim específic de competició pendent de verificació. No es calcula cap sanció.';return;}
  status.textContent=rows.length?rows.length+(rows.length===1?' avís':' avisos'):'No hi ha avisos amb aquests filtres. No equival a estar lliure de sancions.';
  for(const a of rows.slice(0,limit))list.append(card(a));more.hidden=rows.length<=limit;
 }
 function paint(){limit=50;render()}
 sanctionFedChange=()=>{if(gen!==generation)return;state.fed=currentFederation();if(state.selected&&state.fed!=='all'&&state.selected.fed!==state.fed)state.selected=null;playerLookup?.setFederation?.(state.fed);updateCategories();updateClubs();updateCoverage();paint()};
 updateCategories();updateClubs();updateCoverage();render();markAlertsSeen(d);
 void shirts.then(()=>{if(gen===generation&&dialog.open&&tab==='sanctions')for(const el of list.querySelectorAll('.za-dorsal'))paintShirt(el);});
 import('./zonaok-alerts-player.js?v=20261224-alerts-cards2').then(m=>{if(gen!==generation||!dialog.open||tab!=='sanctions')return;playerLookup=m.mountAlertPlayerLookup(searchWrap,{federation:state.fed,alerts:all,onSelectionChange:selected=>{state.selected=selected;if(selected){state.category='';state.club='';updateCategories();updateClubs();}paint();}});}).catch(()=>{if(gen===generation)searchWrap.textContent='Selector de jugadors no disponible.'});
}
function ensure(){
 if(dialog)return;css();dialog=make('dialog',null,'zok-alerts-dialog');dialog.setAttribute('aria-labelledby','zok-alerts-title');dialog.addEventListener('cancel',e=>{if(playerPanel){e.preventDefault();closePlayerPanel()}});dialog.addEventListener('close',()=>{closePlayerPanel(false);generation++;info?.destroy?.();info=null;playerLookup?.destroy?.();playerLookup=null;sanctionFedChange=null;inlineCleanup?.();inlineCleanup=null;dialog.replaceChildren()});document.body.append(dialog);
}
function showInlineFallback(){
 const mast=document.querySelector('main.app>.mast'),nav=document.querySelector('.zok-bottom-nav,.zok-jp-bottom');
 if(!mast||!nav){dialog.showModal();return;}
 const release=[];for(const node of mast.parentElement.children){if(node!==mast&&node!==nav&&!node.contains(nav)&&!node.inert){node.inert=true;release.push(node);}}
 const measure=()=>{dialog.style.setProperty('--za-top',Math.ceil(mast.getBoundingClientRect().bottom)+'px');dialog.style.setProperty('--za-bottom',Math.max(0,Math.ceil(window.innerHeight-nav.getBoundingClientRect().top))+'px')};
 const closeNav=e=>{if(e.target.closest('.zok-fed-switch'))return;if(dialog.open)dialog.close()};
 dialog.classList.add('za-inline');document.body.classList.add('za-inline-open');measure();
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;observer?.observe(mast);observer?.observe(nav);
 window.addEventListener('resize',measure);mast.addEventListener('click',closeNav,true);nav.addEventListener('click',closeNav,true);
 inlineCleanup=()=>{observer?.disconnect();window.removeEventListener('resize',measure);mast.removeEventListener('click',closeNav,true);nav.removeEventListener('click',closeNav,true);for(const n of release)n.inert=false;dialog.classList.remove('za-inline');document.body.classList.remove('za-inline-open')};
 dialog.show();
}
function open(){
 ensure();tab='sanctions';filtersCollapsed=false;header();if(!dialog.open&&!window.ZonaOKAppDialogs?.open(dialog))showInlineFallback();markAlertsSeen();void showSanctions();
}
// Lazy module: no heavy player master, no background push or server writes.
if(typeof window!=='undefined'){
 window.ZonaOKAlerts={open,refresh,count:()=>count};
 window.addEventListener('zonaok:jugadors-preferences',updateCount);
 window.addEventListener('zonaok:federacio-canvi',()=>{if(!dialog?.open)return;if(tab==='sanctions')sanctionFedChange?.();else info?.setFederation?.(currentFederation())});
 window.addEventListener('storage',e=>{if(!e.key||e.key==='ZONAOK_FAVORITS_V1'||e.key==='zonaok.jugadors.preferences.v1'||e.key===ALERT_SEEN_KEY)updateCount()});
}
