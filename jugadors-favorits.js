(()=>{
'use strict';
const D=window.ZonaOKJugadors,host=document.getElementById('jugadors-favorits');if(!host)return;
host.hidden=false;
const el=(t,c,s)=>{const n=document.createElement(t);if(c)n.className=c;if(s!==undefined)n.textContent=s;return n};
const btn=(s,f)=>{const b=el('button','zok-jp-btn',s);b.type='button';b.onclick=f;return b};
const byName=(a,b)=>a.name.localeCompare(b.name,'ca',{sensitivity:'base'});
const HE=()=>window.ZonaOKHEJugadors,F=()=>window.ZonaOKFederacions,mode=()=>F()?.mode||'all',isHE=id=>String(id).startsWith('HE:');
const WS=()=>window.ZonaOKWSJugadors,isWS=id=>String(id).startsWith('WS:');
const getSaved=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}};
const saveKeys={cat:'zonaok.jugadors.preferences.v1',esp:'ZONAOK_HE_JUGADORS_FAVORITS_V1',ws:'ZONAOK_WS_JUGADORS_FAVORITS_V1'};
function storedPlayerIds(){
 const unified=getSaved(saveKeys.cat,{}),ids=(Array.isArray(unified.favorites)?unified.favorites:[]).filter(x=>typeof x==='string');
 const readKey=key=>{const x=getSaved(key,[]);return Array.isArray(x)?x.filter(id=>typeof id==='string'):[];};
 const pick=mode();
 return new Set([...(['all','cat'].includes(pick)?ids.filter(x=>!isHE(x)&&!isWS(x)):[]),
  ...(['all','esp'].includes(pick)?[...ids,...readKey(saveKeys.esp)].filter(isHE):[]),
  ...(['all','ws'].includes(pick)?[...ids,...readKey(saveKeys.ws)].filter(isWS):[])]);
}
function absentPlayerRows(ids,available,query=''){
 const index=getSaved('zonaok.jugadors.targetes-favorits.v1',{}),saved=getSaved('ZONAOK_FAVORITS_V1',{});
 const names=new Map(Object.entries(saved.playerIds||{}).map(([k,id])=>[id,saved.teamNames?.[k]]));
 const rows=[];
 for(const id of ids){
  if(available.has(id))continue;
  const entry=index[id],known=typeof entry?.name==='string'?entry.name:typeof names.get(id)==='string'?names.get(id):'';
  if(query&&(!known||!D?.norm(known).includes(query)))continue;
  const row=el('label','zok-jp-row'),box=el('input');box.type='checkbox';box.checked=true;box.disabled=true;
  const title=known||'Jugador desat ('+id+')';box.setAttribute('aria-label',title);
  const caption=el('span','zok-jp-choice-text');caption.append(el('strong','',title),el('small','','Desat · pendent de dades'));
  row.append(box,caption);rows.push(row);
 }
 return rows;
}
if(!D){
 const listing=el('div','zok-jp-selected-list');
 const paintCached=()=>listing.replaceChildren(...absentPlayerRows(storedPlayerIds(),new Set()));
 host.append(el('p','zok-jp-note','Catàleg temporalment no disponible. Les seleccions desades es conserven.'),listing);
 paintCached();window.addEventListener('zonaok:federacio-canvi',paintCached);window.addEventListener('storage',paintCached);return;
}
const visiblePlayers=()=>[...(['all','cat'].includes(mode())?D.players:[]),...(['all','esp'].includes(mode())?HE()?.players||[]:[]),...(['all','ws'].includes(mode())?WS()?.players||[]:[])];
const visibleSelected=()=>new Set([...storedPlayerIds(),...(['all','cat'].includes(mode())?D.read().favorites:[]),...(['all','esp'].includes(mode())?HE()?.readFav()||[]:[]),...(['all','ws'].includes(mode())?WS()?.readFav()||[]:[])]);
const listFor=id=>isWS(id)?WS()?.list(id)||[]:isHE(id)?HE()?.list(id)||[]:D.list(id);
const leagueKey=v=>String(v||'').replace(/^HE:/,'').split(':')[0];
function heTeamMatches(m,id,leagueId){
 const [,team,...groupParts]=String(id).split('|'),group=groupParts.join('|'),league=leagueKey(leagueId);
 if(!team||!group)return false;
 const sameLeague=league?leagueKey(m.leagueId)===league:D.norm(m.groupName)===D.norm(group);
 if(!sameLeague)return false;
 const groups=Object.values(F()?.get('classificacions')?.competitions||{}).filter(g=>league?leagueKey(g.leagueId)===league:D.norm(g.name)===D.norm(group));
 const ids=new Set(groups.flatMap(g=>(g.standings||[]).filter(r=>D.norm(r.team)===D.norm(team)).map(r=>String(r.teamId||'')).filter(Boolean)));
 return ids.size===1?ids.has(String(m.teamId)):D.norm(m.teamName)===D.norm(team);
}
function wsTeamMatches(m,id,leagueId){const [,team,...parts]=String(id).split('|'),lid=String(leagueId||'').replace(/^WS:/,'');return !!team&&(lid?String(m.leagueId)===lid:D.norm(m.groupName)===D.norm(parts.join('|')))&&D.norm(m.teamName)===D.norm(team);}
function cacheFavoriteCards(selected,pool){
 try{
  const k='zonaok.jugadors.targetes-favorits.v1',saved=JSON.parse(localStorage.getItem(k)||'{}');
  let changed=false;
  for(const p of pool){if(!selected.has(p.playerId))continue;
   const card={name:p.name,subtitle:[...new Set(listFor(p.playerId).map(m=>[m.clubName,m.groupName].filter(Boolean).join(' · ')).filter(Boolean))].slice(0,2).join(' / ').slice(0,320)};
   if(saved[p.playerId]?.name!==card.name||saved[p.playerId]?.subtitle!==card.subtitle){saved[p.playerId]=card;changed=true;}
  }
  if(changed)localStorage.setItem(k,JSON.stringify(saved));
 }catch{}
}
function setFavorite(id,on){if(isWS(id)){const api=WS();if(!api)throw Error('WS no disponible');if(api.readFav().has(id)!==on)api.toggle(id)}else if(isHE(id)){const api=HE();if(!api)throw Error('HE no disponible');if(api.readFav().has(id)!==on)api.toggle(id)}else D.fav(id,on)}
function assignTeam(id,p,state){
 if(!state){D.assign(id,p?.playerId||'');return}
 if(p)setFavorite(p.playerId,true);
 const prefs=D.read();if(p)prefs.teamPlayers[id]=p.playerId;else delete prefs.teamPlayers[id];D.write(prefs);
 window.dispatchEvent(new CustomEvent('zonaok:jugador-equip',{detail:{teamId:id,playerId:p?.playerId||'',name:p?.name||''}}));
}
const matches=(p,q)=>{const words=q.split(/\s+/),name=D.norm(p.name);return words.length===1?name.includes(q):words.every(w=>name.split(/\s+/).some(n=>n.startsWith(w)))};
function playerText(p,teamId,leagueId){const txt=el('span','zok-jp-choice-text'),name=el('strong','',p.name);const ms=listFor(p.playerId).filter(m=>!teamId||(isWS(p.playerId)?wsTeamMatches(m,teamId,leagueId):isHE(p.playerId)?heTeamMatches(m,teamId,leagueId):D.teamMatches(m,teamId)));if(isWS(p.playerId)||isHE(p.playerId))F()?.markFederation(name,isWS(p.playerId)?'WS':'HE',name);if(ms.some(m=>m.position==='goalkeeper'))name.append(el('span','zok-jp-keeper','🥅 Porter'));txt.append(name,el('small','',[...new Set(ms.map(m=>m.clubName+' · '+m.groupName))].join(' / ')));return txt}
const heading=host.querySelector(':scope > h2')||el('h2','','Jugadors'),amount=el('small','','0 / —'),note=el('p','zok-jp-note','Escriu el nom del jugador per afegir-lo a Favorits.'),input=el('input');
input.type='search';input.placeholder='Escriu nom o cognoms…';input.setAttribute('aria-label','Cerca jugadors favorits');input.autocomplete='off';
const results=el('div','zok-jp-fav-results'),searchLine=el('div','zok-jp-search-line'),importHost=document.getElementById('jp-data-status');
heading.removeAttribute('data-zok-player-placeholder');
const foldButton=heading.querySelector('.zok-fold-toggle');if(foldButton)foldButton.insertBefore(amount,foldButton.querySelector('.zok-fold-arrow'));else heading.append(amount);
if(!heading.parentElement)host.prepend(heading);
searchLine.append(input);if(importHost)searchLine.append(importHost);host.append(note,searchLine,results);
let limit=40,lastQuery='';
function render(){
 const selected=visibleSelected(),pool=visiblePlayers(),ready=mode()==='ws'?WS()?.loaded:mode()==='esp'?HE()?.loaded:mode()==='cat'?D.loaded:D.loaded&&HE()?.loaded&&WS()?.loaded;
 cacheFavoriteCards(selected,pool);
 amount.textContent=`${selected.size} / ${ready?pool.length:'—'}`;
 const q=D.norm(input.value);if(q!==lastQuery){limit=40;lastQuery=q}results.replaceChildren();
 const unavailable=absentPlayerRows(selected,new Set(pool.map(p=>p.playerId)),q);
 if(!pool.length&&!ready)results.append(el('p','zok-jp-note',HE()?.failed?'Catàleg de jugadors no disponible. Les seleccions desades es conserven.':'Carregant catàleg de jugadors…'));
 const found=pool.filter(p=>q?(matches(p,q)||(isHE(p.playerId)||isWS(p.playerId))&&listFor(p.playerId).some(m=>D.norm([m.teamName,m.groupName,m.clubName].join(' ')).includes(q))):selected.has(p.playerId)).sort((a,b)=>Number(selected.has(b.playerId))-Number(selected.has(a.playerId))||byName(a,b));
 if(!found.length&&!unavailable.length){if(pool.length||ready)results.append(el('p','zok-jp-note',q?'Cap coincidència.':'Cap jugador seleccionat.'));return}
 const list=el('div',q?'zok-jp-suggestions':'zok-jp-selected-list');list.setAttribute('aria-label',q?'Coincidències de jugadors':'Jugadors seleccionats');
 for(const p of (q?found.slice(0,limit):found)){
  const row=el('label','zok-jp-row'),c=el('input');c.type='checkbox';c.checked=selected.has(p.playerId);c.setAttribute('aria-label',p.name);
  c.onchange=()=>{try{setFavorite(p.playerId,c.checked);if(c.checked){input.value='';input.blur();window.dispatchEvent(new Event('zonaok:favorites-selection-added'));}render()}catch{note.textContent='No s’ha pogut desar la selecció.';render()}};
  row.append(c,playerText(p));list.append(row)
 }
 list.append(...unavailable);
 if(q){list.prepend(el('p','zok-jp-note',(found.length+unavailable.length)+' coincidències de tot el catàleg'));if(found.length>limit){const more=btn('Mostra més jugadors ('+(found.length-limit)+' restants)',()=>{const old=list.scrollTop;limit+=40;render();const next=results.querySelector('.zok-jp-suggestions');if(next)next.scrollTop=old});list.append(more)}}results.append(list);
}
function mount(){
 document.querySelectorAll('.zok-jp-team-picker:not([data-mounted])').forEach(box=>{
  box.dataset.mounted='1';
  const id=box.dataset.teamId,existing=box.dataset.originalName,league=box.dataset.leagueId,europe=String(league||'').startsWith('WS:')||F()?.isWSName(id.split('|').slice(2).join(' ')),state=europe||String(league||'').startsWith('HE:')||F()?.isState(id.split('|').slice(2).join(' ')),api=europe?WS():state?HE():D;
  if(!api?.loaded){box.append(el('p','zok-jp-note',state&&api?.failed?'No s’ha pogut carregar el catàleg HE.':'Carregant jugadors de l’equip…'));return;}
  if(!state&&D.preview&&D.ensureTeam?.(id)){render();const marker=document.querySelector('#jugadors-favorits .zok-jp-mode-row .zok-jp-note');if(marker)marker.textContent='Catàleg de prova · '+D.players.length+' jugadors ficticis'}
  const eligible=api.players.filter(p=>api.list(p.playerId).some(m=>europe?wsTeamMatches(m,id,league):state?heTeamMatches(m,id,league):D.teamMatches(m,id))).sort(byName);
  const q=el('input');q.type='search';q.placeholder='Cerca jugador de l’equip…';q.setAttribute('aria-label','Cerca jugador de '+box.dataset.teamLabel);q.autocomplete='off';
  const picked=el('div','zok-jp-picked'),opts=el('div','zok-jp-picker-options zok-jp-suggestions');
  box.append(q,picked,opts);box.addEventListener('click',e=>e.stopPropagation());
  function show(){
   const selected=D.read().teamPlayers[id],p=api.players.find(p=>p.playerId===selected);
   picked.replaceChildren();
   q.hidden=!!p;picked.classList.toggle('zok-jp-picked-infield',!!p);
   if(p){picked.append(el('span','zok-jp-picked-name',p.name),btn('×',()=>{assignTeam(id,null,state);q.value='';show();render()}));picked.lastChild.setAttribute('aria-label','Treure selecció');picked.lastChild.title='Treure selecció'}
   else if(existing)picked.append(el('span','zok-jp-note','Nom actual: '+existing+' · es conserva'));
   picked.hidden=!picked.childNodes.length;
   opts.replaceChildren();const query=D.norm(q.value);opts.hidden=!query;if(!query)return;
   const found=eligible.filter(p=>matches(p,query));
   for(const p of found.slice(0,8)){const b=btn('',()=>{q.value='';q.blur();assignTeam(id,p,state);window.dispatchEvent(new Event('zonaok:favorites-selection-added'));show();render()});b.append(playerText(p,id,league));opts.append(b)}
   if(!found.length)opts.append(el('p','zok-jp-note','Cap jugador coincideix.'));
   else if(found.length>8)opts.append(el('p','zok-jp-note','Escriu més lletres.'));
  }
  q.oninput=show;q.addEventListener('keydown',e=>{if(e.key==='Escape'){q.value='';show()}});show()
 })
}
function reloadPickers(){document.querySelectorAll('.zok-jp-team-picker').forEach(b=>{b.replaceChildren();delete b.dataset.mounted});render();mount()}
window.addEventListener('zonaok:jugadors-loaded',reloadPickers);
window.addEventListener('zonaok:he-jugadors-loaded',reloadPickers);
window.addEventListener('zonaok:ws-jugadors-loaded',reloadPickers);
function loadHE(){if(['all','esp'].includes(mode()))HE()?.load();if(['all','ws'].includes(mode()))WS()?.load();}
let extraPlayersStarted=!window.ZonaOKDeferFavoritesPlayers;
window.addEventListener('zonaok:favorites-load-player-catalog',()=>{extraPlayersStarted=true;loadHE()});
window.addEventListener('zonaok:federacio-canvi',()=>{if(extraPlayersStarted)loadHE()});
if(extraPlayersStarted)loadHE();
input.oninput=render;input.addEventListener('keydown',e=>{if(e.key==='Escape'){input.value='';render()}});
window.addEventListener('pageshow',e=>{if(e.persisted)render()});
window.addEventListener('storage',e=>{if(e.key==='zonaok.jugadors.preferences.v1'||e.key==='ZONAOK_HE_JUGADORS_FAVORITS_V1'||e.key==='ZONAOK_WS_JUGADORS_FAVORITS_V1'||e.key===null)render()});
window.addEventListener('zonaok:federacio-canvi',render);window.addEventListener('zonaok:team-pickers-rendered',mount);window.addEventListener('zonaok:jugadors-preferences',render);render();mount();
})();
