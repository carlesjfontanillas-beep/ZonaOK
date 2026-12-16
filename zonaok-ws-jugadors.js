/* ZonaOK · catàleg WS independent, dades oficials WSE. */
(()=>{'use strict';
const names={'339':'WSE CHAMPIONS LEAGUE MEN','342':'WSE CHAMPIONS LEAGUE WOMEN','351':'WSE CUP MEN','352':'WSE CUP WOMEN'};
const KEY='ZONAOK_WS_JUGADORS_FAVORITS_V1';let players=[],memberships=[],stats=[],loaded=false,failed=false,pending=null,slim=null,indexRead=null;
const readFav=()=>{try{return new Set(JSON.parse(localStorage.getItem(KEY)||'[]').filter(v=>/^WS:\d+$/.test(v)))}catch{return new Set()}};
function toggle(id){if(!/^WS:\d+$/.test(id))throw Error('Identificador WS incorrecte');const a=readFav();if(a.has(id))a.delete(id);else a.add(id);localStorage.setItem(KEY,JSON.stringify([...a]));return a.has(id)}
async function get(k){const r=await fetch('ws/'+k+'.json',{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);const p=await r.json();if(p.source!=='WSE'||p.federation!=='WS'||!Array.isArray(p.rows))throw Error('Format WS incorrecte');return p.rows}
function normalize(roster,statistics,profiles){
 const key=r=>[r.leagueId,r.teamId,r.playerId].join('|'),st=new Map(statistics.map(r=>[key(r),r])),pr=new Map(profiles.map(r=>[key(r),r])),out=new Map(),seen=new Set();
 for(const r of roster){if(!names[r.leagueId]||!r.playerId||!r.teamId||!r.teamName||!r.name||seen.has(key(r)))continue;seen.add(key(r));const id='WS:'+r.playerId,t=st.get(key(r))||{},p=pr.get(key(r))||{},sports={...r.sports};for(const k of ['played','goals','assists','blueCards','redCards'])if(Number.isInteger(t[k]))sports[k]=t[k];
 const m={playerId:id,leagueId:String(r.leagueId),teamId:String(r.teamId),teamFilterId:String(r.teamId),teamName:r.teamName,clubName:r.teamName,groupName:names[r.leagueId],leagueName:names[r.leagueId],competition:names[r.leagueId],federation:'WS',sports,goals:sports.goals??null,played:sports.played??null,photo:p.photo||'',url:p.url||'',position:r.position||''};
 if(!out.has(id))out.set(id,{playerId:id,id,name:p.name||r.name,federation:'WS',memberships:[]});out.get(id).memberships.push(m);
 }
 return [...out.values()];
}
function load(force=false){if(pending)return pending;if(loaded&&!force)return Promise.resolve(true);pending=Promise.all([get('jugadors-parcial'),get('estadistiques').catch(()=>[]),get('fitxes').catch(()=>[])]).then(([r,s,p])=>{players=normalize(r,s,p);memberships=players.flatMap(x=>x.memberships);stats=s;loaded=true;failed=false;return true}).catch(()=>{failed=true;return false}).finally(()=>{pending=null;window.dispatchEvent(new Event('zonaok:ws-jugadors-loaded'))});return pending}
function loadIndex(){
 if(loaded||slim)return Promise.resolve(true);
 if(!indexRead)indexRead=Promise.resolve(window.ZonaOKJugadors?.readBlock?.('ws-index.json')).then(p=>{
  if(p?.schema!=='zonaok-jugadors-federats-v1'||!p.players?.length)throw Error('Índex WS no disponible');
  slim=p.snapshot;if(!loaded){players=p.players;memberships=players.flatMap(x=>x.memberships);}return true;
 }).catch(()=>load()).finally(()=>{indexRead=null;window.dispatchEvent(new Event('zonaok:ws-jugadors-loaded'));});
 return indexRead;
}
async function profileFor(id){
 if(!slim)return null;
 try{const key=String(Number(id.split(':')[1])%64).padStart(2,'0'),p=await window.ZonaOKJugadors.readBlock('ws-'+key+'.json'),row=p.players?.[id];
 return p.snapshot===slim&&Array.isArray(row?.matches)&&Array.isArray(row.fixtures)?row:null;
 }catch{return null;}
}
const api={normalize,load,loadIndex,profileFor,get indexReady(){return !!slim||loaded},readFav,toggle,list:id=>memberships.filter(m=>m.playerId===id),names,get players(){return players},get memberships(){return memberships},get stats(){return stats},get loaded(){return loaded},get failed(){return failed}};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}window.ZonaOKWSJugadors=api;
function mount(){const q=new URLSearchParams(location.search),sync=()=>{const m=window.ZonaOKFederacions?.mode;if((!window.ZonaOKPlayersLazy&&(m==='all'||m==='ws'))||/^WSE /i.test(q.get('golejadors')||''))load();else if(/^WS:/.test(q.get('playerId')||''))loadIndex()};window.addEventListener('zonaok:federacio-canvi',sync);sync()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
