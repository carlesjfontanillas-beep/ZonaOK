/* ZonaOK · Novetats personals. Read-only official/public sources; state is local to this device. */
((root)=>{
'use strict';
const KEY='ZONAOK_MENU_NEWS_V1', FAV='ZONAOK_FAVORITS_V1', TTL=120000;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').replace(/\bFASE\s*(\d+)\b/g,'FASE $1').trim();
const numeric=v=>String(v||'').replace(/^(HC|HE|WS):/i,'').trim().match(/^\d{3,10}$/)?.[0]||'';
const stamp=v=>Number.isFinite(Date.parse(String(v||'')))?Date.parse(String(v)):0;
const day=v=>/^20\d\d-\d\d-\d\d$/.test(String(v||''))?String(v):'';
const score=v=>v!==null&&v!==undefined&&v!==''&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<200;
const WS_GROUPS={'339':'WSE CHAMPIONS LEAGUE MEN','342':'WSE CHAMPIONS LEAGUE WOMEN','351':'WSE CUP MEN','352':'WSE CUP WOMEN'};
const validId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{2,100}$/i.test(v);
const live=/EN JOC|EN DIRECTE|(?:^| )LIVE(?: |$)|IN PROGRESS|PLAYING|DESCANS|PRIMERA PART|SEGONA PART|EN JUEGO|EN CURSO|PRIMER TIEMPO|SEGUNDO TIEMPO/;
const cancelled=/AJORNAT|APLAZ|CANCEL|SUSPES|SUSPEND|ANUL|POSTPON|ABANDON/;
const final=/\b(?:FINAL|FINALITZAT|FINALIZADO|ACABAT|TERMINAT|TERMINADO|FINISHED|FULL TIME)\b/;
const PUBLIC_KEYS=['shortcut:amistos','shortcut:torneigs','shortcut:entrenament'];
// La importació inicial d'entrenaments pot ser molt gran: només limitem l'indicador visual.
const badgeCount=(key,n)=>key==='shortcut:entrenament'?Math.min(n,5):n;
function visibleTotal(engine){const n=engine.counts()['shortcut:entrenament']||0;return engine.total()-n+badgeCount('shortcut:entrenament',n);}
const validScope=k=>typeof k==='string'&&(PUBLIC_KEYS.includes(k)||/^(club|team):.{1,350}$/.test(k));
const empty=()=>({version:1,sources:{},scopes:{}});
function validState(s){return s&&s.version===1&&s.sources&&typeof s.sources==='object'&&s.scopes&&typeof s.scopes==='object'}
function createEngine({storage,key=KEY,now=()=>Date.now()}={}){
 let state=empty(),storageOK=false,volatile=false;
 function read(){
  if(volatile)return state;
  try{const x=storage?.getItem(key);if(x){const parsed=JSON.parse(x);if(validState(parsed)){state=parsed;storageOK=true}}else if(storageOK){state=empty()}}catch{}
  return state;
 }
 function save(){try{storage?.setItem(key,JSON.stringify(state));storageOK=!!storage;volatile=false}catch{volatile=true}}
 function scopes(keys){
  read();const wanted=new Set([...PUBLIC_KEYS,...keys].filter(validScope));
  let changed=false;
  for(const k of Object.keys(state.scopes))if(!wanted.has(k)){delete state.scopes[k];changed=true}
  for(const k of wanted)if(!own(state.scopes,k)){Object.defineProperty(state.scopes,k,{value:{ready:{},pending:{}},enumerable:true,writable:true,configurable:true});changed=true}
  if(changed)save();return changed;
 }
 function apply(source,entries,{at=0,start='',end='',complete=true,record=false}={}){
  if(!complete||typeof source!=='string'||!Array.isArray(entries))return false;
  read();const previous=state.sources[source]||{ready:false,known:{},at:0,start:'',end:''};
  if(at&&previous.at&&at<previous.at)return false; // old publication must never undo a correction
  const known=previous.known||{},aliases=new Set(record?Object.values(known).map(v=>v[3]).filter(Boolean):[]);
  const newById=new Map(),ambiguous=new Set();
  for(const e of entries){
   if(!e||typeof e.id!=='string'||e.id.length>160||typeof e.fp!=='string'||!Array.isArray(e.scopes))continue;
   const earlier=newById.get(e.id);
   if(earlier&&earlier.fp!==e.fp){
    if((e.at||0)===(earlier.at||0))ambiguous.add(e.id);
    else if((e.at||0)>(earlier.at||0))newById.set(e.id,e);
   }else if(!earlier)newById.set(e.id,e);
  }
  let changed=false,needsSave=!previous.ready;
  for(const [id,e] of newById){
   if(ambiguous.has(id))continue;
   const old=known[id],rowAt=e.at||0;
   if(old&&rowAt&&old[1]&&rowAt<old[1])continue;
   if(old&&old[0]!==e.fp&&at===previous.at&&rowAt&&old[1]&&rowAt<=old[1])continue;
   // A newly expanded historical window is not a new final. Late publication
   // of an old match is counted only if its official score timestamp advanced.
   const outsidePrior=!!previous.start&&!!e.date&&e.date<previous.start;
   const newRecord=!old&&(!record||!e.alias||!aliases.has(e.alias));
   const newFinal=!old&&(!outsidePrior||rowAt>previous.at);
   const novel=previous.ready&&(record?newRecord:(old?old[0]!==e.fp:newFinal));
   if(novel){
    for(const k of e.scopes){
     const scope=state.scopes[k];if(!scope?.ready?.[source])continue;
     const eventKey=source+'|'+id;
     if(scope.pending[eventKey]!==e.fp){scope.pending[eventKey]=e.fp;changed=true}
    }
   }
   const next=[e.fp,Math.max(rowAt,old?.[1]||0),e.date||old?.[2]||'',e.alias||old?.[3]||''];
   if(!old||next.some((v,i)=>v!==old[i])){known[id]=next;needsSave=true}
   if(e.alias)aliases.add(e.alias);
  }
  // Persist the successful baseline for each currently followed item. A newly
  // selected team never inherits an historical count from another favorite.
  for(const scope of Object.values(state.scopes))if(!scope.ready[source]){scope.ready[source]=true;needsSave=true}
  const keys=Object.keys(known),cap=record?2000:4500;
  if(keys.length>cap){
   keys.sort((a,b)=>(known[b][1]||0)-(known[a][1]||0)||String(known[b][2]).localeCompare(String(known[a][2])));
   for(const k of keys.slice(cap))delete known[k];needsSave=true;
  }
  const nextAt=Math.max(previous.at||0,at||0);
  if(nextAt!==previous.at||start!==previous.start||end!==previous.end)needsSave=true;
  state.sources[source]={ready:true,known,at:nextAt,start:start||previous.start||'',end:end||previous.end||''};
  if(changed||needsSave)save();
  return changed;
 }
 function markSeen(k,ids=null){
  if(!validScope(k))return false;read();
  const scope=state.scopes[k];if(!scope||!Object.keys(scope.pending||{}).length)return false;
  if(ids!==null){const wanted=new Set(ids);let changed=false;for(const id of Object.keys(scope.pending)){if(wanted.has(id)){delete scope.pending[id];changed=true}}if(!changed)return false;}else scope.pending={};save();return true;
 }
 function counts(){read();return Object.fromEntries(Object.entries(state.scopes).map(([k,v])=>[k,Object.keys(v.pending||{}).length]))}
 function total(){read();return new Set(Object.values(state.scopes).flatMap(x=>Object.keys(x.pending||{}))).size}
 return {apply,scopes,markSeen,counts,total,read};
}
function teamKey(v){let n=norm(v);if(/^(?:BAR|BARCA|FC BARCELONA|F C BARCELONA)$/.test(n))return 'BARCA';const c=n.match(/^(?:(?:CLUB PATI|CP|C P) )?SANT CELONI(?: ([A-Z]))?$/)||n.match(/^CPSC(?: ?([A-Z]))?$/);return c?'SANT CELONI'+(c[1]?' '+c[1]:''):n}
function clubKey(v){let n=norm(v);if(/^(?:BAR|BARCA|FC BARCELONA|F C BARCELONA|FCBETERANS|FCBETRANS|FCBV)(?: [A-Z])?$/.test(n))return 'BARCA';n=n.replace(/^(?:CLUB PATI|CLUB HOQUEI|HOQUEI CLUB|CP|C P|CH|HC)\s+/,'').replace(/(?: [A-Z]){1,2}$/,'');return n}
function favorites(s={}){
 const clubs=(Array.isArray(s.clubs)?s.clubs:[]).filter(x=>typeof x==='string'&&x.trim()).map(name=>({key:'club:'+name,name,logo:s.clubLogoUrls?.[name]||''}));
 const teams=(Array.isArray(s.teams)?s.teams:[]).filter(x=>typeof x==='string'&&x.split('|').length>=3).map(id=>{const [f,name,...category]=id.split('|');return {key:'team:'+id,id,f,name,category:norm(category.join('|')),league:s.teamLeagueIds?.[id]||''}});
 return {clubs,teams,keys:[...clubs,...teams].map(x=>x.key)};
}
function matchScopes(row,fed,selected,meta={}){
 const answer=[],names=[row.home,row.away].map(teamKey),comp=norm(row.competition||row.category),lid=numeric(row.leagueId||row.league);
 for(const t of selected.teams){
  if(t.f!==fed||!names.includes(teamKey(t.name)))continue;
  // Shared parent league ids must never bypass the exact group/category.
  if(comp&&comp===t.category||!comp&&lid&&numeric(t.league)===lid)answer.push(t.key);
 }
 const clubId=url=>String(url||'').match(/\/fecapa\/images\/logos_clubes\/(\d+)(?:_\d+)?\.(?:png|gif|jpe?g)(?:\?|$)/i)?.[1]||'';
 const aliases=meta.aliasIndex||new Map(),logos=meta.clubLogos||{};
 function identity(name,logo){
  const n=norm(name),a=aliases.get(n);
  return clubId(logo||logos[name])||(a?.size===1?[...a][0]:'');
 }
 for(const c of selected.clubs){
  const expected=clubKey(c.name);
  if(!expected)continue;
  const target=fed==='HC'?identity(c.name,c.logo):'';
  const match=[['home',row.home],['away',row.away]].some(([side,name])=>{
   const actual=fed==='HC'?identity(name,row[side+'Logo']):'';
   if(target&&actual)return target===actual;
   const key=clubKey(name);
   return key===expected||expected.length>=4&&key.startsWith(expected+' ');
  });
  if(match)answer.push(c.key);
 }
 return answer;
}
function aliasMeta(packet){
 const aliasIndex=new Map();
 for(const [id,names] of Object.entries(packet?.clubAliases||{}))if(/^\d+$/.test(id)&&Array.isArray(names))for(const name of names){const n=norm(name);if(!aliasIndex.has(n))aliasIndex.set(n,new Set());aliasIndex.get(n).add(id)}
 return {aliasIndex,clubLogos:packet?.clubLogos||{}};
}
function matchEvent(row,fed,selected,{authoritative=false,packetAt=0,meta={}}={}){
 if(!row||!row.home||!row.away||!score(row.homeScore)||!score(row.awayScore))return null;
 const state=norm(row.status),acta=norm(row.actaState);
 if(live.test(state)||cancelled.test(state))return null;
 if(!authoritative&&!final.test(state)&&!row.finalDetectedAt&&!final.test(acta))return null;
 const mid=numeric(row.officialMatchId||row.matchId||row.id),lid=numeric(row.leagueId||row.league);
 if(!mid||fed!=='HC'&&!lid)return null; // No guessed identities.
 const id=fed==='HC'?mid:lid+':'+mid;
 const exact=fed==='WS'&&WS_GROUPS[lid]?{...row,competition:WS_GROUPS[lid]}:row;
 return {id,fp:Number(row.homeScore)+':'+Number(row.awayScore),at:stamp(row.scoreUpdatedAt||row.scoreCapturedAt||row.finalDetectedAt||row.capturedAt)||packetAt,date:day(row.iso||row.date),scopes:matchScopes(exact,fed,selected,meta)};
}
const publicRecord=(row,kind)=>row&&validId(row.id)&&!['private','privat','draft'].includes(String(row.visibility||row.status||'').toLowerCase())&&row.draft!==true&&row.private!==true;
const friendlyAlias=r=>[day(r.date),r.time,norm(r.home?.name),norm(r.home?.category),norm(r.away?.name),norm(r.away?.category),norm(r.category)].join('|');
const trainingAlias=r=>[norm(r.type),day(r.date),r.time,norm(r.venue),norm(r.category)].join('|');
function publicEvents(worker,legacy,kind){
 const schema=kind==='amistos'?'zonaok-amistosos-v1':'zonaok-entrenaments-v1',alias=kind==='amistos'?friendlyAlias:trainingAlias;
 if(worker?.schema!==schema||legacy?.schema!==schema||!Array.isArray(worker.rows)||!Array.isArray(legacy.rows))throw Error('Registre públic no vàlid');
 const removed=new Set(Array.isArray(worker.removed)?worker.removed:[]),ids=new Set(),aliases=new Set(),out=[];
 for(const r of [...worker.rows,...legacy.rows]){
  if(!publicRecord(r,kind)||removed.has(r.id)||!day(r.date)||ids.has(r.id))continue;
  if(kind==='amistos'&&(!r.home?.name||!r.away?.name||r.tournament||/^(?:torneig-|amistos-horta-)/i.test(r.id)))continue;
  if(kind==='entrenament'&&(!r.type||!r.venue))continue;
  const a=alias(r);if(aliases.has(a))continue;
  ids.add(r.id);aliases.add(a);out.push({id:r.id,fp:'published',at:0,date:r.date,alias:a,scopes:kind==='entrenament'&&legacy.officialMetadata?.[r.id]?.historical===true?[]:['shortcut:'+kind]});
 }
 return out;
}
function tournamentEvents(packet){
 if(packet?.schema!=='zonaok-torneigs-publics-v1'||!Array.isArray(packet.tournaments))throw Error('Registre de torneigs no vàlid');
 return packet.tournaments.filter(r=>publicRecord(r,'torneigs')&&r.name&&Array.isArray(r.categories)).map(r=>({id:r.id,fp:'published',at:0,date:day(r.startDate),alias:'',scopes:['shortcut:torneigs']}));
}
function elementKey(node){
 if(!node?.dataset)return '';
 const d=node.dataset;
 const order=String(d.zokMenuOrder||'').replace(/^favorite:/,'');if(validScope(order))return order;
 for(const x of [d.zokNavOrderId,d.navOrderId,d.zokMenuOrder,d.zokMenuNewsKey])if(validScope(x))return x;
 const key=d.zokShortcut||d.zokMenuOrder;return ['amistos','torneigs','entrenament'].includes(key)?'shortcut:'+key:'';
}
if(typeof module!=='undefined'&&module.exports){module.exports={createEngine,matchEvent,favorites,matchScopes,aliasMeta,publicEvents,tournamentEvents,elementKey,badgeCount,visibleTotal};return}
if(!root?.document)return;
const doc=root.document;
let storage;try{storage=root.localStorage}catch{}
const engine=createEngine({storage}),readFavorites=()=>{try{return favorites(JSON.parse(storage?.getItem(FAV)||'{}'))}catch{return favorites()}};
let selected=readFavorites(),lastRefresh=0,lastHC=0,refreshRun=null,hcRun=null,baseCount=null,appliedBadge=null,badgeRun=null,badgeDesired=null,seq=0;
function configure(){selected=readFavorites();return engine.scopes(selected.keys)}
configure();
function updateBadge(){
 if(baseCount===null)return; // Wait for existing Circulars/intro/Favorites count.
 const nav=root.navigator,installed=nav?.standalone===true||root.matchMedia?.('(display-mode: standalone)').matches||root.matchMedia?.('(display-mode: window-controls-overlay)').matches;
 if(!installed||typeof nav?.setAppBadge!=='function')return;
 badgeDesired=baseCount+visibleTotal(engine);
 if(badgeRun||badgeDesired===appliedBadge)return;
 badgeRun=(async()=>{
  while(badgeDesired!==appliedBadge){
   const value=badgeDesired;
   try{if(value===0&&typeof nav.clearAppBadge==='function')await nav.clearAppBadge();else await nav.setAppBadge(value);appliedBadge=value}catch{break}
  }
 })().finally(()=>{badgeRun=null});
}
function setBaseCount(count){baseCount=Math.max(0,Number.isFinite(+count)?Math.floor(+count):0);updateBadge()}
function render(host=doc.querySelector('.zok-profile-panel')){
 if(!host)return;
 const counts=engine.counts();
 for(const tile of host.querySelectorAll('[data-zok-nav-order-id],[data-nav-order-id],[data-zok-shortcut],[data-zok-menu-order],[data-zok-menu-news-key]')){
  const key=elementKey(tile);if(!key)continue;
  const n=counts[key]||0;let b=tile.querySelector(':scope>.zok-menu-news-badge');
  if(!n){if(b){const ids=String(tile.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!==b.id);ids.length?tile.setAttribute('aria-describedby',ids.join(' ')):tile.removeAttribute('aria-describedby');b.remove()}continue}
  if(!b){b=doc.createElement('span');b.className='zok-menu-news-badge';b.id='zok-menu-news-'+(++seq);b.setAttribute('role','status');tile.append(b);const ids=new Set(String(tile.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));ids.add(b.id);tile.setAttribute('aria-describedby',[...ids].join(' '))}
  const visible=badgeCount(key,n),display=visible>99?'99+':String(visible);if(b.textContent!==display)b.textContent=display;b.setAttribute('aria-label',n+' novetats sense veure');b.title=n+' novetats';
 }
}
function notify(){render();updateBadge();root.dispatchEvent(new CustomEvent('zonaok:menu-news-updated',{detail:{counts:engine.counts(),total:engine.total()}}))}
function markSeen(key){if(typeof key!=='string')key=elementKey(key);if(engine.markSeen(key)){notify();return true}return false}
function apply(source,entries,options){configure();const changed=engine.apply(source,entries,options);if(changed)notify();return changed}
function isHC(row){const f=root.ZonaOKFederacions?.federationCode(row);if(f)return f==='HC';return !['HE','WS'].includes(row.federation)&&!norm(row.competition).startsWith('OK LIGA')&&!norm(row.competition).startsWith('WSE ')}
function ingestHC(packet){
 const rows=packet?.matches||packet?.rows;
 if(!Array.isArray(rows)||!['zonaok-partits-total-v1','zonaok-all-v1'].includes(packet?.schema))return false;
 const at=stamp(packet.updatedAt||packet.capturedAt||packet.publishedAt);
 if(!at)return false;
 const previous=engine.read().sources.hc||{},coverage=packet.coverage||{};
 // Home's recent-window packet is small; a full agenda snapshot is only
 // reused if already loaded by ZonaOK, never downloaded for this indicator.
 const fallback=new Date(Date.now()-21*86400000).toISOString().slice(0,10),start=day(coverage.start)||fallback,end=day(coverage.end)||'';
 const meta=aliasMeta(packet),entries=[];
 configure();
 for(const r of rows){
  if(!isHC(r))continue;
  if(day(r.iso)<start&&stamp(r.scoreUpdatedAt||r.finalDetectedAt)<=Number(previous.at||at))continue;
  const e=matchEvent(r,'HC',selected,{packetAt:at,meta});if(e)entries.push(e);
 }
 lastHC=Date.now();return apply('hc',entries,{at,start,end});
}
async function json(url){
 const c=new AbortController(),timer=root.setTimeout(()=>c.abort(),8000);
 try{const r=await root.fetch(url,{cache:'no-cache',credentials:'omit',signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}finally{root.clearTimeout(timer)}
}
async function hcRefresh(force=false){
 if(hcRun)return hcRun;if(!force&&Date.now()-lastHC<TTL)return;
 hcRun=json('zonaok-agenda-setmanes.json').then(ingestHC).catch(()=>{}).finally(()=>{hcRun=null});return hcRun;
}
const hiddenHE=r=>root.ZonaOKFederacions?.hiddenCompetition(r)||['3571','3572','3573'].includes(numeric(r.leagueId||r.league));
async function scoreRefresh(fed){
 const folder=fed==='HE'?'esp':'ws',source=fed==='HE'?'RFEP':'WSE';
 const f=root.ZonaOKFederacions;
 const get=kind=>fed==='HE'&&f?.load?f.load(kind,true):json(folder+'/'+kind+'.json');
 const [results,direct]=await Promise.allSettled([get('resultats'),get('directe')]);
 if(results.status!=='fulfilled'||!results.value||results.value.source!==source||!Array.isArray(results.value.rows))return;
 configure();const byId=new Map();
 function collect(p,authoritative){
  if(!p||p.source!==source||!Array.isArray(p.rows))return;
  const at=stamp(p.capturedAt||p.reconciledAt);
  for(const row of p.rows){
   if(fed==='HE'&&hiddenHE(row))continue;
   const e=matchEvent(row,fed,selected,{authoritative,packetAt:at});if(!e)continue;
   const old=byId.get(e.id);if(!old||e.at>old.at)byId.set(e.id,e);
  }
 }
 collect(results.value,true);if(direct.status==='fulfilled')collect(direct.value,false);
 const at=Math.max(stamp(results.value.capturedAt||results.value.reconciledAt),direct.status==='fulfilled'?stamp(direct.value?.capturedAt||direct.value?.reconciledAt):0);
 apply(fed.toLowerCase(),[...byId.values()],{at});
}
const worker='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/';
const bridge='https://zonaok-publicacio.pages.dev/v1/';
async function publicRefresh(kind){
 const isFriendly=kind==='amistos',path=isFriendly?'friendlies':'trainings';
 const readWorker=isFriendly?json(worker+path).catch(()=>json(bridge+path)):json(worker+path);
 const [remote,legacy]=await Promise.all([readWorker,json(isFriendly?'zonaok-amistosos-publics.json':'zonaok-entrenaments-publics.json')]);
 // Only explicit server tombstones, in a fully validated public read,
 // may clear an unviewable training novelty. Missing or failed feeds do not.
 const entries=publicEvents(remote,legacy,kind);
 apply(kind,entries,{record:true});
 if(kind==='entrenament'&&Array.isArray(remote.removed))seeTrainings(remote.removed.filter(validId));
}
async function tournamentsRefresh(){
 const reader=root.ZonaOKLoadPublicTournaments|| (await import('./zonaok-torneigs-publics.js?v=20261222-edicio-cataleg1')).ZonaOKLoadPublicTournaments;
 const packet=await reader();
 apply('torneigs',tournamentEvents(packet),{record:true});
}
async function refresh(force=false){
 if(refreshRun)return refreshRun;
 configure();render();
 if(!force&&Date.now()-lastRefresh<TTL)return;
 lastRefresh=Date.now();
 refreshRun=Promise.allSettled([hcRefresh(force),scoreRefresh('HE'),scoreRefresh('WS'),publicRefresh('amistos'),publicRefresh('entrenament'),tournamentsRefresh()]).finally(()=>{refreshRun=null;notify()});
 return refreshRun;
}
// The training badge is acknowledged by the actual rendered directory, not by navigation.
function pendingTrainingIds(){return Object.keys(engine.read().scopes['shortcut:entrenament']?.pending||{}).filter(k=>k.startsWith('entrenament|')).map(k=>k.slice('entrenament|'.length))}
function seeTrainings(ids){if(engine.markSeen('shortcut:entrenament',ids.map(id=>'entrenament|'+id)))notify()}
root.ZonaOKMenuNews={refresh,ingestHC,render,markSeen,counts:engine.counts,summaryCount:()=>visibleTotal(engine),setBaseCount,pendingTrainingIds,seeTrainings};
doc.addEventListener('click',e=>{
 const tile=e.target.closest?.('[data-zok-nav-order-id],[data-nav-order-id],[data-zok-shortcut],[data-zok-menu-order],[data-zok-menu-news-key]');
 if(tile&&!tile.disabled&&!e.defaultPrevented&&elementKey(tile)!=='shortcut:entrenament')markSeen(tile);
 const summary=e.target.closest?.('.zok-profile>summary');if(summary)root.setTimeout(()=>{render();void refresh()},0);
});
root.addEventListener('storage',e=>{if(e.key===KEY||e.key===FAV){configure();notify()}});
root.addEventListener('zonaok:favorites-updated',()=>{configure();notify();void refresh()});
root.addEventListener('zonaok:cataleg-torneigs-actualitzat',()=>void refresh(true));
root.addEventListener('zonaok:federacio-dades',()=>void refresh());
doc.addEventListener('visibilitychange',()=>{if(!doc.hidden){updateBadge();void refresh()}});
root.addEventListener('pageshow',()=>{configure();notify();void refresh()});
root.addEventListener('focus',()=>void refresh());
root.setInterval(()=>{if(!doc.hidden)void refresh()},TTL);
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>void refresh(),{once:true});else void refresh();
})(typeof window==='undefined'?null:window);
