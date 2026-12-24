import {alertCategory,alertCategoryOptions,mountAlertCategoryPicker} from './zonaok-alerts-categories.js?v=20261224-catpicker1';
/* ZonaOK · Alertes informatives. Consults only the published federation calendars.
 * An absent fixture is not a confirmation of availability or an official bye.
 * No contact, roster, result or preference data is written by this module.
 */
const FEEDS={
 HC:{path:'zonaok-tots-partits.json',name:'FECAPA',list:'matches'},
 HE:{path:'esp/agenda.json',name:'RFEP',list:'rows'},
 WS:{path:'ws/agenda.json',name:'WSE',list:'rows'}
};
const WS_NAMES={'339':'WSE CHAMPIONS LEAGUE MEN','342':'WSE CHAMPIONS LEAGUE WOMEN','351':'WSE CUP MEN','352':'WSE CUP WOMEN'};
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').replace(/\bFASE\s*(\d+)\b/g,'FASE $1').trim();
const clean=v=>String(v??'').trim().replace(/\s+/g,' ');
const cmp=(a,b)=>a.localeCompare(b,'ca',{numeric:true,sensitivity:'base'});
const federationLeagueId=r=>String(r.leagueId||r.league||'').replace(/^(HC|HE|WS):/,'').split(':')[0];
const DAY=86400000;
function validIso(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return '';
 const d=new Date(v+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?v:'';
}
function addDays(d,n){return new Date(+new Date(d+'T12:00:00Z')+n*DAY).toISOString().slice(0,10)}
function currentDate(){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const get=k=>p.find(x=>x.type===k)?.value;
 return get('year')+'-'+get('month')+'-'+get('day');
}
export function weekendFor(date=currentDate()){
 const iso=validIso(date)||currentDate(),dow=(new Date(iso+'T12:00:00Z').getUTCDay()+6)%7;
 const start=addDays(iso,-dow);return {start,end:addDays(start,6)};
}
export function categoryOf(competition){
 const n=norm(competition),f=n.match(/\bFEM\s*(11|13|15|17|19)\b/),u=n.match(/\b(?:U|SUB)\s*(11|13|15|17|19|23)\b/);
 if(/\b(?:ESCOLETA|INICIACIO|PB INICIACIO)\b/.test(n))return ['Iniciació',0];
 if(/\bPREBENJAMI\b/.test(n))return ['Prebenjamí',1];
 if(/\bMINIFEM\b/.test(n))return ['Minifem',2];
 if(/\bBENJAMI\b/.test(n))return ['Benjamí',3];
 if(/\bALEVI\b/.test(n))return ['Aleví',4];
 if(f)return ['Fem '+f[1],5+Number(f[1])-11];
 if(/\bINFANTIL\b/.test(n))return ['Infantil',6];
 if(/\bJUVENIL\b/.test(n))return ['Juvenil',8];
 if(/\bJUNIOR\b/.test(n))return ['Júnior',12];
 if(u)return ['Sub '+u[1],6+Number(u[1])-11];
 if(/\b(VETERANS?|LCV|MASTERS?|MASTER)\b/.test(n))return ['Veterans',22];
 if(/\b(?:YOUTH|GOLDEN CAT|FASE DE GRUPS|FASES FINALS|COPA|SUPERCOPA)\b/.test(n)&&!/^WSE/.test(n))return ['Altres competicions',21];
 return ['Sènior',20];
}
const isState=v=>/^(?:OK\s*LIGA|IBERDROLA|COPA (?:DEL REY|DE LA REINA|DEL REI)|SUPER\s*COPA (?:DE ESPANA|D ESPANYA)|CAMPEONATO DE ESPANA|CAMPIONAT D ESPANYA|LIGA ESTATAL|LLIGA ESTATAL)(?: |$)/.test(norm(v));
const unofficial=r=>r.private===true||r.isPrivate===true||r.public===false||/\b(?:AMISTOS|AMISTOSO|AMISTOSOS|FRIENDLY|ENTRENAMENT|ENTRENAMIENTO|TORNEIG|TORNEO|OK ?3X3|OK ?4X4)\b/.test(norm(r.competition||r.category))||/^(?:AMISTOS|FRIENDLY|TRAINING|PRIVATE|TORNEIG|TOURNAMENT)$/i.test(String(r.kind||''));
// Honour the app's intentional exclusions of unavailable RFEP leagues.
const appHidden=(fed,r)=>fed==='HE'&&(['3571','3572','3573'].includes(federationLeagueId(r))||/\bOK LIGA (?:PLATA FEMENINA|BRONCE MASCULINA (?:NORTE|SUR))\b/.test(norm(r.competition)));
const byeName=v=>/^(?:DESCANS|DESCANSA|DESCANSO|LIBRE|BYE|JORNADA DE DESCANS|JORNADA DE DESCANSO)$/.test(norm(v));
const teamName=v=>{const s=clean(v);return s&&!/^(?:TBD|PENDENT|PENDIENTE|PER DETERMINAR|A DETERMINAR|NO DISPONIBLE|SIN EQUIPO|EQUIP PENDENT|EQUIPO PENDIENTE|RETIRAT|RETIRADO)$/.test(norm(s))?s:''};
function dateOf(fed,r){
 if(r.agendaScheduleHold||r.dateProvisional===true||/\b(?:AJORNAT|AJORNADA|APLAZADO|APLAZADA|POSTPONED|SUSPES|SUSPENDIDO|SUSPENDIDA|PENDENT|PENDIENTE|CANCELLED|CANCELADO|ANUL LAT|ANULADO)\b/.test(norm(r.status)))return '';
 // A known date with pending time still occupies the day. Do not use a
 // fallback/provisional date if the federation flags it as unsuitable.
 if(fed!=='HC'&&r.scheduleConfirmed===false)return validIso(r.officialDate);
 return validIso(r.officialDate)||validIso(r.iso);
}
function getTeamId(fed,r,side){const v=String(r[side+'TeamId']??'');return fed==='HC'?'':(/^\d{1,12}$/.test(v)&&v!=='0'?v:'')}
function sourceUrl(fed,id){
 if(!/^\d+$/.test(id))return '';
 if(fed==='HC')return 'https://www.hoqueipatins.fecapa.cat/?liga='+id+'&vista=calendar';
 if(fed==='HE')return 'https://hockeypatines.fep.es/?liga='+id+'&vista=calendar';
 // WS uses changing, competition-specific public endpoints; never guess one.
 return '';
}
function checkedPacket(fed,p){
 if(!p||!Array.isArray(p[FEEDS[fed].list])||!p[FEEDS[fed].list].length)throw Error('Calendari no disponible');
 if(fed==='HC'&&(!String(p.schema||'').startsWith('zonaok')||!/^\d{4}\/\d{4}$/.test(p.season||'')))throw Error('Format HC incorrecte');
 if(fed==='HE'&&p.source!=='RFEP'||fed==='WS'&&(p.source!=='WSE'||p.federation!=='WS'))throw Error('Font incorrecta');
 return p;
}
// Index a group by the full published competition, not only leagueId (FECAPA's
// shared parent IDs span groups). RFEP/WSE use official team IDs when supplied;
// no fuzzy sponsor-name or cross-category matching. Missing-ID rows merge
// only into a single exact name with a unique ID.
export function makeInformativeIndex(packets){
 const groups=new Map(),unavailable=[],stamps={},coverage={},dates=[];
 for(const fed of Object.keys(FEEDS)){
  let p;try{p=checkedPacket(fed,packets[fed])}catch{unavailable.push(fed);continue}
  stamps[fed]=String(fed==='HC'?p.sources?.agenda?.capturedAt||p.updatedAt||'':p.capturedAt||'');
  coverage[fed]=fed==='HC'&&p.sources?.agenda?.fullCompleted===false?'revisió incompleta':'';
  for(const r of p[FEEDS[fed].list]){
   if(!r||unofficial(r)||appHidden(fed,r))continue;
   const lid=federationLeagueId(r),comp=clean(fed==='WS'?WS_NAMES[lid]:r.competition);
   if(!comp||fed==='HC'&&isState(comp))continue;
   const home=teamName(r.home),away=teamName(r.away);if(!home||!away||norm(home)===norm(away))continue;
   const category=categoryOf(comp),key=fed+'|'+norm(comp)+(fed==='HC'?'':'|'+lid);
   let g=groups.get(key);if(!g){g={fed,comp,key,category:category[0],order:category[1],ids:new Map(),rows:[],teams:new Map(),aliases:new Map()};groups.set(key,g)}
   if(lid)g.ids.set(lid,(g.ids.get(lid)||0)+1);
   const date=dateOf(fed,r);
   if(date)dates.push(date);
   // Exact official byes, if explicitly named; no inference from uneven groups.
   g.rows.push({home,away,homeId:getTeamId(fed,r,'home'),awayId:getTeamId(fed,r,'away'),date,homeBye:byeName(home),awayBye:byeName(away)});
  }
 }
 for(const g of groups.values()){
  g.league=[...g.ids].sort((a,b)=>b[1]-a[1]||cmp(a[0],b[0]))[0]?.[0]||'';
  g.url=sourceUrl(g.fed,g.league);
  // Build identity aliases before assigning records to IDs.
  for(const r of g.rows)for(const side of ['home','away']){
   if(r[side+'Bye'])continue;
   const key=norm(r[side]),id=r[side+'Id'];if(!g.aliases.has(key))g.aliases.set(key,new Set());
   if(id)g.aliases.get(key).add(id);
  }
  for(const r of g.rows)for(const side of ['home','away']){
   if(r[side+'Bye'])continue;
   const n=norm(r[side]),ids=g.aliases.get(n),id=r[side+'Id']||(ids?.size===1?[...ids][0]:'');
   const key=id?'id:'+id:'name:'+n;let t=g.teams.get(key);
   if(!t){t={key,group:g.key,fed:g.fed,category:g.category,order:g.order,competition:g.comp,name:r[side],names:new Set(),dates:new Set(),byes:new Set(),unknown:false,url:g.url,league:g.league,teamId:id||''};g.teams.set(key,t)}
   t.names.add(n);
   if(ids?.size>1)t.unknown=true; // ambiguous even when one occurrence has ID
   if(r.date){
    if(r[(side==='home'?'away':'home')+'Bye'])t.byes.add(r.date);
    else t.dates.add(r.date);
   }else t.unknown=true;
  }
 }
 const categories=[...new Map([...groups.values()].map(g=>[g.category,g.order])).entries()].sort((a,b)=>a[1]-b[1]||cmp(a[0],b[0])).map(x=>x[0]);
 return {groups:[...groups.values()],unavailable,stamps,coverage,categories,first:dates.length?dates.sort()[0]:'',last:dates.length?dates.at(-1):''};
}
const sortTeam=(a,b)=>a.order-b.order||cmp(a.category,b.category)||cmp(a.fed,b.fed)||cmp(a.competition,b.competition)||cmp(a.name,b.name);
const inRange=(d,w)=>d>=w.start&&d<=w.end;
export function queryInformativeIndex(index,options={}){
 const window=weekendFor(options.date),fed=options.federation||'all',cat=options.category||'all',needle=norm(options.search||'');
 const source=index.groups.flatMap(g=>[...g.teams.values()]),busyNames=new Set(),unknownNames=new Set(),busyIds=new Set(),unknownIds=new Set();
 const identity=(t,n)=>t.category+'|'+n; // exact names across same age; avoid same-label team in another age
 const idKey=t=>t.fed+'|'+t.category+'|'+t.key;
 for(const t of source){
  if([...t.dates].some(d=>inRange(d,window))){for(const n of t.names)busyNames.add(identity(t,n));if(t.key.startsWith('id:'))busyIds.add(idKey(t))}
  if(t.unknown){for(const n of t.names)unknownNames.add(identity(t,n));if(t.key.startsWith('id:'))unknownIds.add(idKey(t))}
 }
 const available=[],pending=[],confirmed=[],excluded=[];
 for(const t of source){
  if(fed!=='all'&&t.fed!==fed||cat!=='all'&&t.category!==cat||options.categoryFilter&&options.categoryFilter!=='all'&&alertCategory(t.fed,t.category,t.competition).label!==options.categoryFilter||needle&&!norm(t.name+' '+t.competition).includes(needle))continue;
  const dates=[...t.dates].sort(),bye=[...t.byes].some(d=>inRange(d,window));
  // A dated appearance anywhere under the same identifiable age/team
  // disqualifies a suggestion, including another federation with exact name.
  if([...t.names].some(n=>busyNames.has(identity(t,n)))||t.key.startsWith('id:')&&busyIds.has(idKey(t))){excluded.push(t);continue}
  // Active calendar coverage on both sides, or explicit bye dated this
  // weekend. Teams past last known fixture or before their first official
  // fixture must NOT be presented as free.
  const before=dates.some(d=>d<window.start),after=dates.some(d=>d>window.end);
  const unclear=t.unknown||[...t.names].some(n=>unknownNames.has(identity(t,n)))||t.key.startsWith('id:')&&unknownIds.has(idKey(t));
  const result={fed:t.fed,category:t.category,order:t.order,competition:t.competition,name:t.name,url:t.url,league:t.league,teamId:t.teamId,previous:dates.filter(d=>d<window.start).at(-1)||'',next:dates.find(d=>d>window.end)||'',reason:''};
  if(unclear){result.reason='Data de partit pendent o ajornada';pending.push(result)}
  else if(bye){result.reason='Descans indicat al calendari';confirmed.push(result)}
  else if(before&&after){result.reason='Sense partit registrat';available.push(result)}
  else {result.reason='Calendari sense cobertura abans o després';pending.push(result)}
 }
 return {window,available:available.sort(sortTeam),confirmed:confirmed.sort(sortTeam),pending:pending.sort(sortTeam),busy:excluded.length,unavailable:index.unavailable};
}
const css=`
.zok-informative{font-size:14px;min-width:0;color:#eaf4fb;display:flex;flex-direction:column;gap:7px;line-height:1.35}
.zok-informative *{box-sizing:border-box}
.zok-informative [hidden]{display:none!important}
.zok-informative .zok-ia-toolbar,.zok-informative .zok-ia-filterrow,.zok-informative .zok-ia-datebar{display:flex;align-items:center;gap:7px;min-width:0}
.zok-informative .zok-ia-toolbar{flex-wrap:wrap}
.zok-informative button,.zok-informative select,.zok-informative input,.zok-informative .zok-ia-link{font:inherit;color:#eaf4fb;min-height:44px;background:#183c55;border:1px solid #587b96;border-radius:10px;padding:8px 10px}
.zok-informative button{cursor:pointer;font-weight:650}
.zok-informative button[aria-pressed=true]{background:#ffc95f;color:#10273a;border-color:#ffc95f}
.zok-informative .zok-ia-datebar button{width:44px;min-width:44px;color:#ffc95f;font-size:20px;padding:5px}
.zok-informative .zok-ia-datebar label{flex:1;min-width:0;text-align:center;display:grid;gap:3px;justify-items:stretch}
.zok-informative .zok-ia-datebar input{width:100%;min-width:0;color-scheme:dark;font-size:16px;text-align:center}
.zok-informative .zok-ia-datebar strong{font-size:16px;color:#ffc95f}
.zok-informative .zok-ia-datebar .zok-ia-week-picker{position:relative;display:grid;place-items:center;min-height:44px;background:#183c55;border:1px solid #587b96;border-radius:10px;padding:4px;overflow:hidden;cursor:pointer}
html body .zok-alerts-dialog .zok-informative .zok-ia-week-picker input[type=date]{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-height:44px!important;opacity:0!important;cursor:pointer;padding:0!important}
.zok-informative .zok-ia-week-picker strong{white-space:nowrap;font-size:clamp(13px,3.8vw,16px)}
.zok-informative .zok-ia-datebar .zok-ia-info{width:36px;min-width:36px;font:800 16px system-ui;color:#ffc95f}
html body .zok-alerts-dialog .zok-informative .zok-ia-filterrow :is(select,input){width:100%!important;max-width:none!important;background:#183c55!important;color:#edf6fb!important;font:400 16px system-ui!important;color-scheme:dark}
html body .zok-alerts-dialog .zok-informative .zok-ia-filterrow select{appearance:none!important;-webkit-appearance:none!important;background-image:linear-gradient(45deg,transparent 50%,#fbc252 50%),linear-gradient(135deg,#fbc252 50%,transparent 50%)!important;background-position:calc(100% - 13px) 50%,calc(100% - 8px) 50%!important;background-size:5px 5px!important;background-repeat:no-repeat!important;padding-right:24px!important}
.zok-informative .zok-ia-toolbar button{flex:1;padding:7px 4px;min-width:52px}
.zok-informative .zok-ia-filterrow{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.zok-informative .zok-ia-filterrow label{min-width:0;display:grid;gap:3px;color:#c7dce7;font-weight:600}
.zok-informative select,.zok-informative input[type=search]{width:100%;min-width:0;font-size:16px}
.zok-informative input[type=search]::placeholder{color:#c7dce7}
.zok-informative .zok-ia-notice,.zok-informative .zok-ia-summary{padding:9px 10px;border:1px solid #4d7794;border-radius:10px;background:#12344b;overflow-wrap:anywhere}
.zok-informative .zok-ia-summary{font-size:18px;color:#ffc95f;font-weight:800}
.zok-informative .zok-ia-details{background:#102e43;border:1px solid #4d7794;border-radius:10px;padding:7px 10px}
.zok-informative .zok-ia-details summary{cursor:pointer;color:#ffc95f;font-weight:700;min-height:38px;display:flex;align-items:center;gap:7px}
.zok-informative .zok-ia-details summary::before{content:'›';font-size:22px;line-height:1}
.zok-informative .zok-ia-details[open] summary::before{transform:rotate(90deg)}
.zok-informative .zok-ia-list{display:grid;gap:7px}
.zok-informative .zok-ia-group{margin:7px 0 0;color:#ffc95f;font-size:16px;font-weight:800}
.zok-informative .zok-ia-team{padding:8px 10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px;align-items:center;border:1px solid #486c87;border-radius:10px;background:#17394f;min-width:0}
.zok-informative .zok-ia-name{font-size:16px;font-weight:750;display:block;overflow-wrap:anywhere}
.zok-informative .zok-ia-competition,.zok-informative .zok-ia-reason{font-size:14px;color:#c7dce7;display:block;overflow-wrap:anywhere}
.zok-informative .zok-ia-itembody{min-width:0}
.zok-informative .zok-ia-team{cursor:pointer}
.zok-informative .zok-ia-itembody[role=button]{cursor:pointer;align-self:stretch;display:flex;flex-direction:column;justify-content:center;text-align:left;outline-offset:3px}
.zok-informative .zok-ia-itembody:focus-visible,.zok-informative .zok-ia-link:focus-visible{outline:2px solid #ffc95f;outline-offset:2px}
html body .zok-alerts-dialog .zok-informative .zok-ia-link{box-sizing:border-box;min-width:44px;width:44px;height:44px;padding:0;display:grid;place-items:center;line-height:1;text-decoration:none;color:#ffc95f;flex:none}
.zok-informative .zok-ia-link svg{width:26px;height:26px;display:block;fill:none;stroke:currentColor;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}

.zok-informative .zok-ia-link{min-width:44px;width:44px;height:44px;display:grid;place-items:center;text-decoration:none;color:#ffc95f;font-size:18px}
.zok-informative .zok-ia-confirmed{border-color:#5d956b}
.zok-informative .zok-ia-more{width:100%}
.zok-informative .zok-ia-reload{font-size:14px}
.zok-informative .zok-ia-source{font-size:14px;color:#c7dce7;overflow-wrap:anywhere}
/* Same exact type scale as the rest of ZonaOK, without iOS auto-enlargement. */
html body .zok-alerts-dialog .zok-informative{-webkit-text-size-adjust:100%;text-size-adjust:100%}
html body .zok-alerts-dialog .zok-informative :is(.zok-ia-group,.zok-ia-summary){font-size:18px!important;line-height:1.25}
html body .zok-alerts-dialog .zok-informative .zok-ia-name{font-size:16px!important;line-height:1.25}
html body .zok-alerts-dialog .zok-informative :is(.zok-ia-competition,.zok-ia-reason,.zok-ia-source){font-size:14px!important;line-height:1.35}

@media(min-width:700px){.zok-informative .zok-ia-filterrow{grid-template-columns:minmax(0,1fr) minmax(0,2fr)}}
`;
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const button=(text,action,cls)=>{const b=make('button',cls,text);b.type='button';b.onclick=action;return b};
const fetchPacket=async(fed)=>{
 const spec=FEEDS[fed],ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),22000);
 try{const r=await fetch(new URL(spec.path,import.meta.url),{cache:'no-cache',signal:ctrl.signal});if(!r.ok)throw Error(spec.name+' '+r.status);return checkedPacket(fed,await r.json())}
 finally{clearTimeout(timeout)}
};
let cached=null,requested=null;
async function loadCalendars(force=false){
 if(!force&&cached&&Date.now()-cached.at<300000)return cached.index;
 if(requested)return requested;
 requested=(async()=>{
  const keys=Object.keys(FEEDS),responses=await Promise.allSettled(keys.map(fetchPacket)),packets={};
  responses.forEach((v,i)=>{if(v.status==='fulfilled')packets[keys[i]]=v.value});
  const index=makeInformativeIndex(packets);
  if(index.unavailable.length===keys.length)throw Error('No s’han pogut carregar els calendaris.');
  cached={index,at:Date.now()};return index;
 })().finally(()=>requested=null);
 return requested;
}
function humanDate(iso){return iso?new Date(iso+'T12:00:00Z').toLocaleDateString('ca-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):'—'}
function conciseWeek(w){const a=new Date(w.start+'T12:00:00Z'),b=new Date(w.end+'T12:00:00Z'),month=d=>new Intl.DateTimeFormat('ca-ES',{month:'short',timeZone:'UTC'}).format(d);return a.getUTCMonth()===b.getUTCMonth()?'Del '+a.getUTCDate()+'–'+b.getUTCDate()+' '+month(b):'Del '+a.getUTCDate()+' '+month(a)+' – '+b.getUTCDate()+' '+month(b)}
function humanStamp(stamp){const d=new Date(stamp);return Number.isFinite(+d)?d.toLocaleDateString('ca-ES',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Madrid'}):'data desconeguda'}
function teamCard(t,kind){
 const card=make('div','zok-ia-team'+(kind==='confirmed'?' zok-ia-confirmed':'')),body=make('div','zok-ia-itembody'),name=make('strong','zok-ia-name',t.name),meta=make('span','zok-ia-competition',t.fed+' · '+t.competition);
 body.append(name,meta);
 if(kind!=='available'&&!(kind==='published-gap'&&t.reason==='Sense partit registrat'))body.append(make('span','zok-ia-reason',t.reason));
 else if(t.next)body.append(make('span','zok-ia-reason','Següent registrat: '+humanDate(t.next)));
 card.append(body);
 // Separate the native team action from the external federation link.
 // No nested button/anchor and no external page on a card click.
 const aUrl=sourceUrl(t.fed,t.league);
 if(aUrl){
  const a=make('a','zok-ia-link');a.href=aUrl;a.target='_blank';a.rel='noopener noreferrer';
  const label=t.fed==='HC'?'FECAPA':'RFEP';a.title='Calendari '+label;a.setAttribute('aria-label','Obrir calendari '+label+' · '+t.competition);
  // Same golden FCP symbol already used by the standings.
  a.innerHTML=t.fed==='HC'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"/><path d="M5 5.5h14M3 8.5h15.4M2.4 11.5h9.2M3 14.5h8.6M5 17.5h6.6a5.9 5.9 0 0 0 5.9-5.9c0-1.1-.3-2.1-.8-3.1"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 20V4h5a4 4 0 0 1 0 8H3m5 0 4 8M15 20V4h7m-7 8h6"/></svg>';
  a.addEventListener('click',e=>e.stopPropagation());card.append(a);
 }else card.style.gridTemplateColumns='minmax(0,1fr)';
 const row={home:t.name,homeTeamId:t.teamId||'',competition:t.competition,leagueId:t.league||'',federation:t.fed};
 const label='Obrir partits de '+t.name+' · '+t.competition;
 body.tabIndex=0;body.setAttribute('role','button');body.setAttribute('aria-haspopup','dialog');body.setAttribute('aria-label',label);
 const bind=()=>{if(!window.ZonaOKTeamLink?.bind)return false;window.ZonaOKTeamLink.bind(body,row,'home',t.name);body.setAttribute('aria-label',label);return true;};
 if(!bind()){
  let busy=false;
  const lazy=async e=>{e.preventDefault();e.stopPropagation();if(busy)return;busy=true;body.setAttribute('aria-busy','true');
   try{await import('./zonaok-equips.js?v=20261224-quick6');if(!bind())throw Error('Fitxa no disponible');body.removeEventListener('click',lazy);body.removeEventListener('keydown',keyAction);body.removeAttribute('aria-busy');body.click();}
   catch{busy=false;body.removeAttribute('aria-busy');const msg=card.querySelector('.zok-ia-link-failed')||make('p','zok-ia-reason zok-ia-link-failed');msg.textContent='Fitxa de l’equip no disponible';if(!msg.isConnected)body.append(msg);}
  };
  const keyAction=e=>{if((e.key==='Enter'||e.key===' ')&&!e.repeat)void lazy(e);};
  body.addEventListener('click',lazy);body.addEventListener('keydown',keyAction);
 }
 card.addEventListener('click',e=>{if(!e.target.closest('.zok-ia-itembody,.zok-ia-link'))body.click();});
 return card;
}
function fillList(host,items,kind){
 host.replaceChildren();
 if(!items.length)return;
 let offset=0,last='',more=null;
 const append=()=>{
  more?.remove();const shown=items.slice(offset,offset+60);
  for(const t of shown){
   const key=t.category+'|'+t.fed;
   if(key!==last){host.append(make('h3','zok-ia-group',t.category.toLocaleUpperCase('ca')+' · '+t.fed));last=key}
   host.append(teamCard(t,kind));
  }
  offset+=shown.length;
  if(offset<items.length){more=button('Mostra’n més ('+(items.length-offset)+')',append,'zok-ia-more');host.append(more)}
 };
 append();
}
// Mount only when the user enters the Informatives tab. Call again when the
// tab is reopened; the module will reuse a short-lived source cache.
export function mountInformativeAlerts(host,{initialFederation,date,load=loadCalendars}={}){
 if(!host?.replaceChildren)throw TypeError('Host informatives no vàlid');
 if(!document.getElementById('zok-alerts-informatives-css')){const style=make('style');style.id='zok-alerts-informatives-css';style.textContent=css;document.head.append(style)}
 const root=make('section','zok-informative');host.replaceChildren(root);
 let index=null,selected=weekendFor(date).start,mode=initialFederation||({all:'all',cat:'HC',esp:'HE',ws:'WS'})[window.ZonaOKFederacions?.mode]||'all',revision=0;
 if(!['all','HC','HE','WS'].includes(mode))mode='all';
 const datebar=make('div','zok-ia-datebar'),dateLabel=make('label','zok-ia-week-picker'),dateText=make('strong'),picker=make('input');picker.type='date';picker.value=selected;picker.setAttribute('aria-label','Tria la setmana');dateText.setAttribute('aria-hidden','true');dateLabel.append(dateText,picker);
 const step=n=>{selected=addDays(selected,n*7);picker.value=selected;render()};
 const prev=button('‹',()=>step(-1)),next=button('›',()=>step(1));prev.setAttribute('aria-label','Setmana anterior');next.setAttribute('aria-label','Setmana següent');datebar.append(prev,dateLabel,next);
 picker.onchange=()=>{if(validIso(picker.value)){selected=weekendFor(picker.value).start;picker.value=selected;render()}};
 const filters=make('div','zok-ia-filterrow'),catLabel=make('div'),cat=make('select'),searchLabel=make('label'),search=make('input');search.type='search';search.placeholder='Cerca un equip';cat.setAttribute('aria-label','Categoria');search.setAttribute('aria-label','Cerca un equip');catLabel.append(cat);searchLabel.append(search);filters.append(catLabel,searchLabel);const categoryPicker=mountAlertCategoryPicker(cat);
 cat.onchange=render;search.oninput=render;
 const notice=make('div','zok-ia-notice','Sense partit oficial registrat no vol dir disponibilitat confirmada. Consulta el club i el calendari federatiu abans de concertar un amistós.');
 const summary=make('div','zok-ia-summary','Carregant calendaris…');summary.setAttribute('aria-live','polite');
 const list=make('div','zok-ia-list');
 const sources=make('p','zok-ia-source'),reload=button('Actualitza els calendaris',()=>refresh(true),'zok-ia-reload');
 const criteria=make('div','zok-ia-details');criteria.hidden=true;criteria.append(notice,sources);const infoButton=button('i',()=>{criteria.hidden=!criteria.hidden;infoButton.setAttribute('aria-expanded',String(!criteria.hidden))},'zok-ia-info');infoButton.setAttribute('aria-label','Informació del calendari');infoButton.setAttribute('aria-expanded','false');datebar.append(infoButton);root.append(datebar,filters,criteria,summary,list,reload);
 function categories(){
  const old=cat.value||'all';cat.replaceChildren(new Option('Categoria: totes','all'));
  const opts=index?alertCategoryOptions(index.groups.filter(g=>mode==='all'||mode===g.fed).map(g=>alertCategory(g.fed,g.category,g.comp))):[];
  for(const c of opts)cat.append(new Option(c,c));
  cat.value=opts.includes(old)?old:'all';categoryPicker.sync();
 }
 function render(){
  const w=weekendFor(selected);dateText.textContent=conciseWeek(w);picker.title=humanDate(w.start)+' – '+humanDate(w.end);picker.setAttribute('aria-label','Tria la setmana: '+picker.title);
  if(!index)return;
  const r=queryInformativeIndex(index,{date:selected,federation:mode,categoryFilter:cat.value,search:search.value});
  // No dated fixture in the selected week is the shared convention. Distinguish
  // a published bye from no published match, and flag unresolved match dates.
  const unpublished=r.pending.filter(t=>t.reason==='Calendari sense cobertura abans o després').map(t=>({...t,reason:t.previous&&!t.next?'Calendari futur pendent de publicar':'Calendari incomplet'}));
  const undated=r.pending.filter(t=>t.reason!=='Calendari sense cobertura abans o després');
  const total=r.available.length+r.confirmed.length+unpublished.length+undated.length;
  summary.hidden=total>0;summary.textContent=total?'':'Cap equip sense partit publicat aquesta setmana';
  list.replaceChildren();
  if(r.confirmed.length){list.append(make('h3','zok-ia-group','DESCANS INDICAT'));const x=make('div','zok-ia-list');list.append(x);fillList(x,r.confirmed,'confirmed')}
  if(r.available.length||unpublished.length){list.append(make('h3','zok-ia-group','SENSE PARTIT PUBLICAT'));const x=make('div','zok-ia-list');list.append(x);fillList(x,[...r.available,...unpublished].sort(sortTeam),'published-gap')}
  if(undated.length){list.append(make('h3','zok-ia-group','DATA PENDENT DE CONFIRMAR'));const x=make('div','zok-ia-list');list.append(x);fillList(x,undated,'pending')}
  const stamps=Object.entries(index.stamps).filter(([f])=>mode==='all'||mode===f).map(([f,d])=>f+': '+humanStamp(d)+(index.coverage?.[f]?' ('+index.coverage[f]+')':''));
  const unavailable=r.unavailable.filter(f=>mode==='all'||mode===f);
  if(unavailable.length){summary.hidden=false;summary.textContent+=(summary.textContent?' · ':'')+'Font pendent: '+unavailable.join(', ')}
  sources.textContent=(stamps.length?'Calendaris publicats: '+stamps.join(' · ')+'. ':'')+(unavailable.length?'Fonts no disponibles: '+unavailable.join(', ')+'. ':'')+'Dilluns a diumenge. No inclou amistosos ni entrenaments.';
 }
 async function refresh(force=false){
  const token=++revision;reload.disabled=true;summary.hidden=false;summary.textContent='Carregant calendaris…';list.replaceChildren();
  try{const data=await load(force);if(token!==revision||!root.isConnected)return;index=data;categories();render()}
  catch{if(token===revision&&root.isConnected){index=null;categories();summary.textContent='No s’han pogut consultar els calendaris. Torna-ho a provar.';sources.textContent='No es pot confirmar quins equips tenen partit.'}}
  finally{if(token===revision)reload.disabled=false}
 }
 categories();render();void refresh();
 return {element:root,setFederation(v){if(['all','HC','HE','WS'].includes(v)&&v!==mode){mode=v;categories();render()}},refresh:()=>refresh(true),destroy(){revision++;root.remove()}};
}
