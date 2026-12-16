/* Jugadors HE: mateix llenguatge visual que HC; dades parcials independents. */
(()=>{
'use strict';
const F=window.ZonaOKFederacions;if(!F)return;
const KEY='ZONAOK_HE_JUGADORS_FAVORITS_V1';
const clean=v=>String(v??'').trim().replace(/RFEP/gi,'HE');
const norm=v=>clean(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const validCount=v=>Number.isInteger(v)&&v>=0;
const byName=(a,b)=>a.name.localeCompare(b.name,'ca',{sensitivity:'base'});
const decimal=v=>v.toLocaleString('ca',{minimumFractionDigits:2,maximumFractionDigits:2});
function positionOf(matches){
 const roles=new Set(matches.map(a=>a.position).filter(p=>p==='field'||p==='goalkeeper'));
 return roles.size>1?'mixed':roles.values().next().value;
}
function keeperTotals(ms){
 const unique=new Map();
 for(const m of ms)for(const a of m.keeperMatches||[]){
  if(!unique.has(a.key))unique.set(a.key,a.gc);
  else if(unique.get(a.key)!==a.gc)unique.set(a.key,null);
 }
 const scores=[...unique.values()].filter(validCount),sum=scores.reduce((a,b)=>a+b,0);
 return {gc:scores.length?sum:null,n:scores.length,acts:unique.size,avgGC:scores.length?sum/scores.length:null};
}
function normalizePlayers(p,standings,results){
 const scoreIndex=new Map((results?.rows||[]).map(r=>[String(r.leagueId)+':'+String(r.matchId),r]));
 const leagues=new Map(Object.values(standings?.competitions||{}).map(g=>[String(g.leagueId||'').replace(/^HE:/,''),clean(g.name)]));
 const out=new Map();
 for(const r of p?.rows||[]){
  const id=clean(r.playerId),name=clean(r.name),team=clean(r.teamName),league=String(r.leagueId||p.leagueId||'');
  if(!id||!name||!team||F.hiddenCompetition(r))continue;
  const key='HE:'+id;
  const matches=Array.isArray(r.matches)?r.matches:[],position=positionOf(matches);
  const keeperMatches=matches.filter(a=>a.position==='goalkeeper'&&a.matchId).map(a=>{
   const key=league+':'+String(a.matchId),score=scoreIndex.get(key),side=a.side;
   const teamId=side==='home'?score?.homeTeamId:side==='away'?score?.awayTeamId:null;
   const gc=side==='home'?score?.awayScore:side==='away'?score?.homeScore:null;
   return {key,gc:teamId!=null&&String(teamId)===String(r.teamId)&&validCount(score?.homeScore)&&validCount(score?.awayScore)&&validCount(gc)?gc:null};
  });
  const membership={leagueId:league,teamId:String(r.teamId||''),matches,sports:r.sports||{},position,keeperMatches,team,club:clean(r.clubName)||team,competition:leagues.get(league)||clean(r.competition),goals:validCount(r.sports?.goals)?r.sports.goals:null,played:validCount(r.sports?.played)?r.sports.played:null};
  if(!out.has(key))out.set(key,{id:key,name,memberships:[]});
  const player=out.get(key);
  if(!player.memberships.some(m=>m.team===membership.team&&m.competition===membership.competition))player.memberships.push(membership);
 }
 return [...out.values()];
}
function filterPlayers(players,filters,query,favorites,scope,order){
 const q=norm(query).trim(),words=q.split(/\s+/);
 const rows=players.flatMap(p=>{
  const ms=p.memberships.filter(m=>['club','team','competition'].every(k=>!filters[k]||m[k]===filters[k]));
  if(!ms.length||(!q&&scope==='favorites'&&!favorites.has(p.id))||q&&!words.every(w=>norm(p.name+' '+ms.map(m=>m.team+' '+m.club).join(' ')).includes(w)))return [];
  // Never sum overlapping HE memberships from a partial snapshot.
  const stats=ms.length===1?ms[0]:{goals:null,played:null};
  return [{...p,ms,goals:stats.goals,played:stats.played}];
 });
 return rows.sort((a,b)=>order==='goals'?((b.goals??-1)-(a.goals??-1)||byName(a,b)):byName(a,b));
}
const PREF_KEY='zonaok.jugadors.preferences.v1';
function readFav(){try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');const p=JSON.parse(localStorage.getItem(PREF_KEY)||'{}');return new Set([...(Array.isArray(a)?a:[]),...(Array.isArray(p.favorites)?p.favorites:[])].filter(x=>typeof x==='string'&&x.startsWith('HE:')))}catch{return new Set()}}

let players=[],memberships=[],index=new Map(),loaded=false,failed=false,pending=null,slim=null,indexRead=null;
function installPlayers(rows){players=rows;memberships=players.flatMap(p=>p.memberships);index=new Map(players.map(p=>[p.playerId,p.memberships]));}
function loadIndex(){if(loaded||slim)return Promise.resolve(true);if(!indexRead)indexRead=Promise.resolve(window.ZonaOKJugadors?.readBlock?.('he-index.json')).then(p=>{if(p?.schema!=='zonaok-jugadors-federats-v1'||!p.players?.length)throw Error('Índex HE no disponible');slim=p.snapshot;if(!loaded)installPlayers(p.players);return true;}).catch(()=>load()).finally(()=>{indexRead=null;window.dispatchEvent(new Event('zonaok:he-jugadors-loaded'));});return indexRead;}
async function profileFor(id){if(slim){try{const key=String(Number(id.split(':')[1])%64).padStart(2,'0'),packet=await window.ZonaOKJugadors.readBlock('he-'+key+'.json');if(packet.snapshot===slim&&Array.isArray(packet.players?.[id]))return packet.players[id];}catch{}}return (await profiles()).filter(r=>'HE:'+r.playerId===id);}
function publish(p,c,r){
 players=normalizePlayers(p,c,r).map(p=>({...p,playerId:p.id,federation:'HE'}));
 memberships=players.flatMap(p=>p.memberships.map(m=>({...m,playerId:p.id,clubName:m.club,teamName:m.team,groupName:m.competition,leagueName:m.competition})));
 index=new Map();for(const m of memberships){if(!index.has(m.playerId))index.set(m.playerId,[]);index.get(m.playerId).push(m)}
 loaded=true;failed=false;
}
function toggle(id){
 id=String(id);if(!id.startsWith('HE:'))throw Error('Identificador HE incorrecte');
 const saved=readFav();if(saved.has(id))saved.delete(id);else saved.add(id);
 const p=JSON.parse(localStorage.getItem(PREF_KEY)||'{}');
 p.favorites=[...new Set([...(Array.isArray(p.favorites)?p.favorites.filter(x=>!String(x).startsWith('HE:')):[]),...saved])];
 localStorage.setItem(PREF_KEY,JSON.stringify(p));
 localStorage.setItem(KEY,JSON.stringify([...saved]));
 window.dispatchEvent(new Event('zonaok:jugadors-preferences'));
 return saved.has(id);
}
function load(force=false){
 if(force)profileCache=null;if(pending)return pending;if(loaded&&!force)return Promise.resolve(true);
 pending=Promise.all([F.load('jugadors-parcial',force),F.load('classificacions',force),F.load('resultats',force)]).then(([p,c,r])=>{if(!p){failed=true;return false}publish(p,c,r);return true}).catch(()=>{failed=true;return false}).finally(()=>{pending=null;window.dispatchEvent(new Event('zonaok:he-jugadors-loaded'))});return pending;
}
let profileCache=null;
async function profiles(force=false){if(!profileCache||force)profileCache=fetch('esp/fitxes-calculades.json',{cache:'no-cache'}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);const p=await r.json();if(!Array.isArray(p.rows)||!(p.source==='RFEP-actes-calculat'||(p.source==='RFEP'&&p.derivedBy==='ZonaOK'&&p.schema==='zonaok-he-reconstructed-v1')))throw Error('Format HE incorrecte');return p.rows.filter(r=>!F.hiddenCompetition(r))}).catch(e=>{profileCache=null;throw e});return profileCache;}
const api={normalizePlayers,keeperTotals,filterPlayers,profiles,profileFor,readFav,toggle,load,loadIndex,get indexReady(){return !!slim||loaded},get players(){return players},get memberships(){return memberships},get loaded(){return loaded},get failed(){return failed},list:id=>index.get(id)||[]};
window.ZonaOKHEJugadors=api;
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
function mount(){
 const params=new URLSearchParams(location.search);
 if(params.get('playerFrame')==='1'&&/^HE:\d+$/.test(params.get('playerId')||'')){loadIndex();return}
 if(!document.getElementById('jp-search-panel')||document.documentElement.classList.contains('zok-scorers-frame')||params.get('golejadors'))return;
 const sync=()=>{if(!window.ZonaOKPlayersLazy&&F.mode!=='cat')load()};
 window.addEventListener('zonaok:federacio-canvi',sync);
 window.addEventListener('storage',e=>{if(e.key===KEY)window.dispatchEvent(new Event('zonaok:he-jugadors-loaded'))});
 const refresh=window.ZonaOKRefreshPlayers;
 window.ZonaOKRefreshPlayers=async()=>{if(F.mode==='esp')return load(true);const out=await Promise.all([refresh?.(),F.mode==='all'?load(true):null]);return out[0]&&out[1]!==false};
 sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
