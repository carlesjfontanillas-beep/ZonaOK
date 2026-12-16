/* Public UI: no private GitHub URL, token, or automatic public export. */
(()=>{
'use strict';
const demo=window.ZonaOKJugadorsDemo,preview=document.getElementById('jp-search-panel')?false:['1','2'].includes(window.ZonaOKJugadorsMode);
const KEY='zonaok.jugadors.preferences.v1',players=[],memberships=[],appearances=[],norm=demo.norm;
let loaded=false;
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v),id=v=>typeof v==='string'&&/^[1-9]\d*$/.test(v),clean=v=>typeof v==='string'?v.trim():'',num=v=>Number.isInteger(v)&&v>=0;
const stats=v=>Object.fromEntries(['number','played','goals','assists','yellowCards','blueCards','redCards','penalties','directFreeHits','foulsCommitted','foulsReceived','penaltiesTaken','penaltiesScored','directFreeHitsTaken','directFreeHitsScored','saves','minutes'].filter(k=>num(v?.[k])).map(k=>[k,v[k]]));
function read(){if(preview)return demo.read();try{const v=JSON.parse(localStorage.getItem(KEY)||'{}');return {favorites:Array.isArray(v.favorites)?[...new Set(v.favorites.filter(id))]:[],teamPlayers:obj(v.teamPlayers)?v.teamPlayers:{}}}catch{return {favorites:[],teamPlayers:{}}}}
function write(v){if(preview)return demo.write(v);localStorage.setItem(KEY,JSON.stringify(v));window.dispatchEvent(new Event('zonaok:jugadors-preferences'))}
function fav(pid,on){const s=read();s.favorites=on?[...new Set([...s.favorites,pid])]:s.favorites.filter(x=>x!==pid);write(s)}
function assign(team,pid){const s=read();if(pid){s.teamPlayers[team]=pid;s.favorites=[...new Set([...s.favorites,pid])]}else delete s.teamPlayers[team];write(s);if(!preview)window.dispatchEvent(new CustomEvent('zonaok:jugador-equip',{detail:{teamId:team,playerId:pid,name:players.find(p=>p.playerId===pid)?.name||''}}))}
let membershipIndex=new Map(),appearanceIndex=new Map();let seasonFixtures=[];const list=pid=>membershipIndex.get(pid)||[],matchesFor=pid=>appearanceIndex.get(pid)||[];
function teamMatches(m,teamId){return demo.teamMatches(m,teamId)}
function officialUrl(v,league,match){try{const u=new URL(v);return u.origin==='https://www.hoqueipatins.fecapa.cat'&&u.searchParams.get('liga')===league&&(!match||u.searchParams.get('partido')===match)?u.href:''}catch{return ''}}
function ingest(master,catalog,birthYears={}){
 if(!obj(master)||master.schema!=='zonaok-jugadors-v1'||master.source!=='FECAPA'||!id(master.seasonId)||!obj(master.players)||!obj(master.memberships)||!obj(master.matchAppearances))throw Error('El JSON no correspon al contracte de jugadors ZonaOK.');
 const pmap=new Map(),ms=new Map(),as=new Map(),fixtures=new Map(),fixtureMeta=new Map();
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'});
 for(const f of (Array.isArray(catalog?.rows)?catalog.rows:Array.isArray(catalog?.matches)?catalog.matches:[])){const l=String(f.leagueId||''),m=String(f.matchId||'');if(!id(l)||!id(m))continue;const k=l+'|'+m;if(fixtures.has(k)){fixtures.set(k,null);continue}fixtures.set(k,f)}
 for(const [k,p] of Object.entries(master.players)){if(!obj(p)||k!==p.playerId||!id(k)||!clean(p.name))continue;pmap.set(k,{playerId:k,name:clean(p.name),birthYear:!p.birthYearConflict?(num(p.birthYear)&&p.birthYear>=1900&&p.birthYear<=new Date().getFullYear()?p.birthYear:num(birthYears[k])&&birthYears[k]>=1900&&birthYears[k]<=new Date().getFullYear()?birthYears[k]:undefined):undefined})}
 for(const m of Object.values(master.memberships)){if(!obj(m)||!pmap.has(m.playerId)||!id(m.leagueId)||!id(m.teamFilterId)||m.seasonId!==master.seasonId)continue;const k=m.playerId+'|'+m.leagueId+'|'+m.teamFilterId;if(ms.has(k))continue;ms.set(k,{playerId:m.playerId,leagueId:m.leagueId,teamFilterId:m.teamFilterId,seasonId:m.seasonId,teamName:clean(m.teamName)||'Equip desconegut',clubName:clean(m.clubName)||'Club desconegut',leagueName:clean(m.leagueName),groupName:clean(m.groupName)||clean(m.leagueName)||'Competició '+m.leagueId,seasonName:clean(m.seasonName)||'Temporada '+m.seasonId,position:['goalkeeper','field'].includes(m.position)?m.position:undefined,sports:{...stats(m.sports),...stats(m.profileStats)},profileUrl:officialUrl(m.profileUrl,m.leagueId),clubCrestId:/^\d+(?:_\d+)?$/.test(m.clubCrestId||'')?m.clubCrestId:undefined})}
 const isState=window.ZonaOKFederacions?.isState||(()=>false),stateLeagues=new Set();
 // Resolve state competitions by league ID as well as membership labels (which may only say SÈNIOR).
 const leagueTypes=new Map();
 for(const f of (catalog?.matches||catalog?.rows||[])){
  const l=String(f.leagueId||''),label=clean(f.competition)||clean(f.leagueName);
  if(!id(l)||!label)continue;
  if(!leagueTypes.has(l))leagueTypes.set(l,new Set());
  leagueTypes.get(l).add(isState(label));
 }
 for(const [l,types] of leagueTypes)if(types.size===1&&types.has(true))stateLeagues.add(l);
 const memberTypes=new Map();
 for(const m of ms.values()){
  if(!memberTypes.has(m.leagueId))memberTypes.set(m.leagueId,new Set());
  memberTypes.get(m.leagueId).add(isState(m.groupName)||isState(m.leagueName));
 }
 for(const [l,types] of memberTypes)if(types.size===1&&types.has(true))stateLeagues.add(l);
 for(const [k,m] of ms)if(stateLeagues.has(m.leagueId)||isState(m.groupName)||isState(m.leagueName))ms.delete(k);
 const byPlayerLeague=new Map();for(const m of ms.values()){const k=m.playerId+'|'+m.leagueId;if(!byPlayerLeague.has(k))byPlayerLeague.set(k,[]);byPlayerLeague.get(k).push(m)}
 const teamsByLeague=new Map(), teamNamesById=new Map();
 function addTeam(m){
  const k=m.leagueId+'|'+norm(m.teamName),ik=m.leagueId+'|'+m.teamFilterId;
  if(!teamsByLeague.has(k))teamsByLeague.set(k,new Map());
  teamsByLeague.get(k).set(m.teamFilterId,m);
  if(!teamNamesById.has(ik))teamNamesById.set(ik,new Set());
  teamNamesById.get(ik).add(norm(m.teamName));
 }
 for(const m of ms.values())addTeam(m);
 const positionsByMember=new Map();
 for(const a of Object.values(master.matchAppearances)){if(!obj(a)||stateLeagues.has(a.leagueId)||!pmap.has(a.playerId)||a.seasonId!==master.seasonId||!id(a.leagueId)||!id(a.matchId)||!['home','away'].includes(a.side)||!['listed','played'].includes(a.participation))continue;const k=a.seasonId+'|'+a.leagueId+'|'+a.matchId+'|'+a.playerId; if(as.has(k))continue;
 const fk=a.leagueId+'|'+a.matchId;
 if(!fixtureMeta.has(fk)){
  const f=fixtures.get(fk),status=norm(f?.status);
  const closed=f&&num(f.homeScore)&&num(f.awayScore)&&!/\b(?:EN JOC|EN DIRECTE|LIVE|PLAYING|IN PROGRESS|AJORNAT|SUSPES|CANCELADO)\b/.test(status)&&(/^(?:FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)$/.test(status)||(/^\d{4}-\d{2}-\d{2}$/.test(clean(f.iso))&&clean(f.iso)<today&&(f.actaState==='available'||(['Agenda','En directe'].includes(f.scoreSource)&&clean(f.scoreUpdatedAt)))));
  fixtureMeta.set(fk,{f,closed});
 }
 const {f,closed}=fixtureMeta.get(fk);
 // The federated report ID remains the acta/keeper identity. The standings
 // catalogue names this verified Màster 50 group under 5046, not its report alias.
 const verified=closed&&f.actaState==='available'&&['FECAPA:acta_oficial','FECAPA:acta_resum'].includes(a.source)&&
  !!officialUrl(a.actaUrl,a.leagueId,a.matchId)&&!!officialUrl(f.actaUrl,a.leagueId,a.matchId)&&
  !!norm(a.teamName)&&norm(a.teamName)===norm(f[a.side]);
 const statsLeagueId=verified&&a.leagueId==='5086'&&norm(f.competition)===norm('LCV MÀSTER 50')?'5046':a.leagueId;
 if(stateLeagues.has(statsLeagueId))continue;
 const playerLeague=a.playerId+'|'+statsLeagueId, sameTeam=m=>norm(m.teamName)===norm(a.teamName);
 const exact=id(a.teamFilterId)?ms.get(playerLeague+'|'+a.teamFilterId):null;
 const candidates=(byPlayerLeague.get(playerLeague)||[]).filter(sameTeam);
 let membership=exact&&sameTeam(exact)?exact:(candidates.length===1?candidates[0]:null);
 if(!membership&&verified&&candidates.length===0){
  const teamKey=statsLeagueId+'|'+norm(a.teamName),options=teamsByLeague.get(teamKey)||new Map();
  const tid=options.size===1?[...options.keys()][0]:null;
  const explicit=id(a.teamFilterId)&&a.source==='FECAPA:acta_oficial'?a.teamFilterId:null;
  const ref=explicit||tid, knownNames=teamNamesById.get(statsLeagueId+'|'+ref);
  if(ref&&(!explicit||!options.size||options.has(explicit))&&(!knownNames||(knownNames.size===1&&knownNames.has(norm(a.teamName))))&&
    !ms.has(playerLeague+'|'+ref)){
   const template=options.get(ref);
   membership={playerId:a.playerId,leagueId:statsLeagueId,teamFilterId:ref,seasonId:a.seasonId,
    teamName:clean(a.teamName),clubName:template?.clubName||clean(a.teamName),
    leagueName:template?.leagueName||clean(f.competition),groupName:clean(f.competition),
    seasonName:template?.seasonName||'Temporada '+a.seasonId,sports:{},profileUrl:'',
    clubCrestId:template?.clubCrestId,fromOfficialActa:true};
   ms.set(playerLeague+'|'+ref,membership);
   if(!byPlayerLeague.has(playerLeague))byPlayerLeague.set(playerLeague,[]);
   byPlayerLeague.get(playerLeague).push(membership);
  }
 }
 if(!membership&&!byPlayerLeague.has(playerLeague))continue;
 if(membership&&['goalkeeper','field'].includes(a.position)){const mk=membership.playerId+'|'+membership.leagueId+'|'+membership.teamFilterId;if(!positionsByMember.has(mk))positionsByMember.set(mk,new Set());positionsByMember.get(mk).add(a.position)}
 as.set(k,{playerId:a.playerId,leagueId:a.leagueId,statsLeagueId,matchId:a.matchId,teamFilterId:membership?.teamFilterId,seasonId:a.seasonId,side:a.side,teamName:clean(a.teamName)||membership?.teamName||'',shirtNumber:num(a.shirtNumber)?a.shirtNumber:undefined,position:['goalkeeper','field'].includes(a.position)?a.position:undefined,captain:typeof a.captain==='boolean'?a.captain:undefined,startingFive:typeof a.startingFive==='boolean'?a.startingFive:undefined,playerCategory:clean(a.playerCategory)||undefined,fecapaFields:obj(a.fecapaFields)?a.fecapaFields:undefined,participation:a.participation,stats:stats(a.stats),actaUrl:officialUrl(a.actaUrl,a.leagueId,a.matchId),fixture:{date:clean(f?.iso)||'Data no disponible',rival:clean(f?.[a.side==='home'?'away':'home'])||'Rival no disponible',result:closed?f.homeScore+' : '+f.awayScore:'— : —',...(closed?{homeScore:f.homeScore,awayScore:f.awayScore}:{})}});
 }
 // Derive position only when the appearances in that exact membership agree.
 for(const m of ms.values()){if(m.position)continue;const positions=positionsByMember.get(m.playerId+'|'+m.leagueId+'|'+m.teamFilterId)||new Set();if(positions.size===1)m.position=[...positions][0]}
 const memberIds=new Set([...ms.values()].map(m=>m.playerId));players.splice(0,players.length,...[...pmap.values()].filter(p=>memberIds.has(p.playerId)));memberships.splice(0,memberships.length,...ms.values());membershipIndex=new Map();for(const m of memberships){if(!membershipIndex.has(m.playerId))membershipIndex.set(m.playerId,[]);membershipIndex.get(m.playerId).push(m)}appearances.length=0;appearanceIndex=new Map();for(const a of as.values()){appearances.push(a);if(!appearanceIndex.has(a.playerId))appearanceIndex.set(a.playerId,[]);appearanceIndex.get(a.playerId).push(a)}seasonFixtures=Array.isArray(catalog?.matches)?catalog.matches:(Array.isArray(catalog?.rows)?catalog.rows:[]);loaded=true;window.dispatchEvent(new Event('zonaok:jugadors-loaded'));return {players:players.length,memberships:memberships.length,appearances:appearances.length,coverageVerified:master.coverageVerified===true};
}
let slim=null,slimPending=null;
const details=new Set(),seasonBlocks=new Map(),blockReads=new Map();
function readPlayerBlock(file,revision){
 const request=file+'?v='+encodeURIComponent(revision||'current');
 if(blockReads.has(request))return blockReads.get(request);
 const get=(url,gzip=false)=>fetch('jugadors-blocs/'+url,{cache:'no-cache'}).then(r=>{
  if(!r.ok)throw Error('HTTP '+r.status);
  return gzip?new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json():r.json();
 });
 const read=(typeof DecompressionStream!=='undefined'
  ?get(request.replace('.json?','.json.gz?'),true).catch(()=>get(request)):get(request)).then(data=>{if(revision&&data.revision!==revision)throw Error('Versió de jugadors incoherent');return data;}).catch(e=>{blockReads.delete(request);throw e});
 blockReads.set(request,read);return read;
}
function loadIndex(){
 if(loaded||slim)return Promise.resolve(true);
 if(slimPending)return slimPending;
 slimPending=readPlayerBlock('index.json').then(packet=>{
  if(packet.schema!=='zonaok-jugadors-blocs-v1'||!Array.isArray(packet.players)||!packet.players.length||!Array.isArray(packet.teams)||!Array.isArray(packet.leagues)||!packet.revision)throw Error('Índex de jugadors no vàlid');
  if(loaded)return true;
  const nextPlayers=[],nextMembers=[],nextIndex=new Map();
  for(const [pid,name,birthYear,refs] of packet.players){
   if(!id(pid)||!name||!Array.isArray(refs))continue;
   const ms=refs.flatMap(i=>{const t=packet.teams[i];if(!Array.isArray(t))return [];
    const [leagueId,teamFilterId,teamName,clubName,leagueName,groupName,seasonName,position]=t;
    return [{playerId:pid,leagueId,teamFilterId,teamName,clubName,leagueName,groupName,seasonName,position:position||undefined,seasonId:packet.seasonId,sports:{}}];});
   if(!ms.length)continue;
   nextPlayers.push({playerId:pid,name,birthYear});nextMembers.push(...ms);nextIndex.set(pid,ms);
  }
  if(!nextPlayers.length)throw Error('Índex buit');
  for(const p of nextPlayers)players.push(p);
  for(const m of nextMembers)memberships.push(m);
  membershipIndex=nextIndex;
  slim={revision:packet.revision,leagues:new Set(packet.leagues)};
  window.dispatchEvent(new Event('zonaok:jugadors-index'));return true;
 }).catch(()=>false).finally(()=>{slimPending=null});
 return slimPending;
}
async function loadPlayer(pid){
 if(loaded||details.has(pid))return list(pid).length>0;
 if(!id(pid)||!await loadIndex()||!list(pid).length)return false;
 if(loaded)return list(pid).length>0;
 const revision=slim.revision,idBlock=String(Number(pid)%256).padStart(3,'0');
 try{
  const bundle=await readPlayerBlock('p-'+idBlock+'.json',revision);
  const [person,ms,apps]=bundle.players?.[pid]||[];
  if(person?.playerId!==pid||!Array.isArray(ms)||!ms.length||!Array.isArray(apps))return false;
  const leagues=[...new Set(ms.map(m=>m.leagueId))].filter(l=>slim.leagues.has(l));
  const datasets=await Promise.all(leagues.map(l=>readPlayerBlock('l-'+l+'.json',revision)));
  if(loaded)return list(pid).length>0;
  if(details.has(pid))return true;
  for(let i=0;i<leagues.length;i++)if(Array.isArray(datasets[i].matches))seasonBlocks.set(leagues[i],datasets[i].matches);
  const unique=new Set();
  seasonFixtures=[...seasonBlocks.values()].flat().filter(f=>{
   const k=[f.leagueId||f.league,f.officialMatchId||f.matchId,f.iso,f.time,f.home,f.away,f.homeScore,f.awayScore].join('|');
   if(unique.has(k))return false;unique.add(k);return true;
  });
  const personAt=players.findIndex(p=>p.playerId===pid);if(personAt>=0)players[personAt]=person;
  const msAt=new Map(ms.map(m=>[m.leagueId+'|'+m.teamFilterId,m]));
  for(let i=0;i<memberships.length;i++)if(memberships[i].playerId===pid){const m=memberships[i];memberships[i]=msAt.get(m.leagueId+'|'+m.teamFilterId)||m;}
  membershipIndex.set(pid,ms);appearanceIndex.set(pid,apps);
  details.add(pid);return true;
 }catch{return false;}
}

const api=preview?{...demo,preview:true,get loaded(){return true}}:{players,memberships,appearances,norm,read,write,fav,assign,list,matchesFor,teamMatches,ingest,loadIndex,loadPlayer,readBlock:readPlayerBlock,detailReady:pid=>loaded||details.has(pid),get indexReady(){return !!slim||loaded},get seasonFixtures(){return seasonFixtures},preview:false,get loaded(){return loaded}};
window.ZonaOKJugadors=api;
function mount(){
 const host=document.getElementById('jp-data-status');if(!host)return;
 host.replaceChildren();host.hidden=true;
 const status=document.createElement('p');status.className='zok-jp-import-status zok-jp-note';status.setAttribute('role','status');status.hidden=true;
 host.closest('.zok-jp-search-line')?.after(status);
 const params=new URLSearchParams(location.search);
 const fastCategory=params.get('fastScorers')==='1'?params.get('golejadors'):'';
 let pending=null,fullLoaded=false,masterSnapshot=null;
 function loadMaster(options){
  if(masterSnapshot)return Promise.resolve(masterSnapshot);
  try{if(fastCategory&&window.parent!==window&&typeof window.parent.ZonaOKGetScorersMaster==='function')return window.parent.ZonaOKGetScorersMaster()}catch{}
  return fetch('imports/jugadors-master.json.gz',options).then(async response=>{
   if(!response.ok)throw Error('HTTP '+response.status);
   if(typeof DecompressionStream==='undefined')throw Error('Navegador sense suport gzip.');
   return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
  });
 }
 function categoryMaster(master){
  const category=window.ZonaOKPlayerTotals.category;
  const wanted=category({groupName:fastCategory}).key.split('|')[1];
  const ids=new Set();
  for(const m of Object.values(master.memberships))if(m&&m.seasonId===master.seasonId&&category(m).key.split('|')[1]===wanted)ids.add(m.playerId);
  // Preserve all memberships and appearances for each selected player:
  // the existing official/provisional totals must remain identical.
  const only=(entries,player)=>Object.fromEntries(Object.entries(entries).filter(([k,v])=>ids.has(player(k,v))));
  return {...master,players:only(master.players,k=>k),memberships:only(master.memberships,(_k,v)=>v?.playerId),matchAppearances:only(master.matchAppearances,(_k,v)=>v?.playerId)};
 }
 async function loadPublished(full=!fastCategory){
  status.hidden=false;status.classList.remove('zok-jp-error');status.textContent='Carregant dades reals de jugadors…';
  try{
   const options={cache:'no-cache',credentials:'same-origin'};
   // Les dues lectures independents comencen alhora. El navegador revalida
   // els fitxers i pot reutilitzar la resposta HTTP si no ha canviat.
   const masterPromise=loadMaster(options);
   if(!full){
    const master=await masterPromise;masterSnapshot=master;
    ingest(categoryMaster(master),null);
    status.hidden=true;
    return true;
   }
   const catalogPromise=fetch('zonaok-tots-partits.json',options).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(c=>{if(!Array.isArray(c?.matches)||!c.matches.length)throw Error('Catàleg de partits no vàlid');return c});
   const yearsPromise=fetch('imports/jugadors-anys.json',options).then(r=>r.ok?r.json():null).then(y=>y?.schema==='zonaok-jugadors-anys-v1'&&y.source==='FECAPA'&&obj(y.years)?y.years:{}).catch(()=>({}));
   const [master,catalog,birthYears]=await Promise.all([masterPromise,catalogPromise,yearsPromise]);
   const n=ingest(master,catalog,birthYears);fullLoaded=true;masterSnapshot=null;
   status.textContent=n.players+' jugadors disponibles'+(n.coverageVerified?'':' · Cobertura parcial');
   return true;
  }catch(e){status.textContent=loaded?'Error de lectura · Dades anteriors conservades':'No s’han pogut carregar les dades reals. Comprova la connexió i torna a provar.';status.classList.add('zok-jp-error');return false}
 }
 window.ZonaOKRefreshPlayers=()=>{if(!pending)pending=loadPublished(!fastCategory||fullLoaded).finally(()=>{pending=null});return pending};
 window.ZonaOKEnsureFullPlayers=()=>{
  if(fullLoaded)return Promise.resolve(true);
  if(pending)return pending.then(ok=>ok?window.ZonaOKEnsureFullPlayers():false);
  pending=loadPublished(true).finally(()=>{pending=null});return pending;
 };
 if(!window.ZonaOKPlayersLazy||params.get('golejadors'))window.ZonaOKRefreshPlayers();
}
if(document.readyState==='complete')mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
})();
