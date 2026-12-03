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
function normalizePlayers(p,standings){
 const leagues=new Map(Object.values(standings?.competitions||{}).map(g=>[String(g.leagueId||'').replace(/^HE:/,''),clean(g.name)]));
 const out=new Map();
 for(const r of p?.rows||[]){
  const id=clean(r.playerId),name=clean(r.name),team=clean(r.teamName),league=String(r.leagueId||p.leagueId||'');
  if(!id||!name||!team)continue;
  const key='HE:'+id;
  const membership={team,club:clean(r.clubName)||team,competition:leagues.get(league)||clean(r.competition),goals:validCount(r.sports?.goals)?r.sports.goals:null,played:validCount(r.sports?.played)?r.sports.played:null};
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
function readFav(){try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return new Set(Array.isArray(a)?a.filter(x=>typeof x==='string'&&x.startsWith('HE:')):[])}catch{return new Set()}}
let panel,query,list,count,status,allButton,favButton,azButton,goalsButton,filters={},packet=null,players=[],token=0,scope='all',order='az',limit=100,loading=false;
const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=clean(value);return n};
function button(label,fn,cls){const b=el('button',cls||'zok-jp-btn',label);b.type='button';b.addEventListener('click',fn);return b}
function selectedValues(){return Object.fromEntries(Object.entries(filters).map(([k,v])=>[k,v.value]))}
function fill(select,values,placeholder){
 const chosen=select.value,opts=[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ca',{sensitivity:'base',numeric:true}));
 const first=el('option','',placeholder);first.value='';select.replaceChildren(first);
 for(const value of opts){const option=el('option','',value);option.value=value;select.append(option)}
 select.value=opts.includes(chosen)?chosen:'';
}
function updateFilters(){
 const memberships=players.flatMap(p=>p.memberships);
 fill(filters.club,memberships.map(m=>m.club),'Tots els clubs');
 const clubs=memberships.filter(m=>!filters.club.value||m.club===filters.club.value);
 fill(filters.team,clubs.map(m=>m.team),'Tots els equips');
 const teams=clubs.filter(m=>!filters.team.value||m.team===filters.team.value);
 fill(filters.competition,teams.map(m=>m.competition),'Totes les competicions');
}
function card(p,favorites){
 const row=el('article','zok-jp-row'),avatar=el('div','zok-jp-avatar','♙'),info=el('div','zok-jp-row-main zok-jp-list-info');
 avatar.setAttribute('aria-hidden','true');
 info.append(el('strong','zok-jp-list-name',p.name),el('small','zok-jp-list-subtitle',[...new Set(p.ms.map(m=>m.club+(m.competition?' · '+m.competition:'')))].join(' / ')));
 const line=el('span','zok-jp-list-statline');
 // Position isn't validated: do not claim field/goalkeeper or keeper GC.
 line.append(el('span','zok-jp-list-position','Posició no verificada'));
 if(p.goals!==null){
  const avg=p.played>0?decimal(p.goals/p.played)+'*/PJ':'—/PJ';
  const badge=el('span','zok-jp-keeper zok-jp-goal-total',p.goals+' gols* · '+avg);
  badge.title='Gols registrats en les dades parcials; posició no verificada';line.append(badge);
 }
 info.append(line);
 const on=favorites.has(p.id),star=button(on?'★':'☆',()=>{
  try{const saved=readFav();if(saved.has(p.id))saved.delete(p.id);else saved.add(p.id);localStorage.setItem(KEY,JSON.stringify([...saved]));render()}catch{status.textContent='No s’ha pogut desar el favorit.'}
 },'zok-jp-star');
 star.setAttribute('aria-label',(on?'Treure de favorits: ':'Afegir a favorits: ')+p.name);star.setAttribute('aria-pressed',String(on));
 window.ZonaOKFederacions?.markFederation(row,'HE',info.querySelector('.zok-jp-list-name'));row.append(avatar,info,star);return row;
}
function render(){
 if(!panel||panel.hidden)return;
 list.replaceChildren();favButton.setAttribute('aria-pressed',String(scope==='favorites'));allButton.setAttribute('aria-pressed',String(scope==='all'));azButton.setAttribute('aria-pressed',String(order==='az'));goalsButton.setAttribute('aria-pressed',String(order==='goals'));
 if(!packet){status.textContent=loading?'Carregant el catàleg…':'No s’han pogut llegir els jugadors HE.';count.textContent='';return}
 status.textContent=players.length+' jugadors disponibles · Cobertura parcial';
 const favorites=readFav(),rows=filterPlayers(players,selectedValues(),query.value,favorites,scope,order);
 count.textContent=rows.length+(query.value.trim()?' coincidències':' jugadors'+(scope==='favorites'?' favorits':''));
 if(!rows.length){list.append(el('p','zok-jp-note',scope==='favorites'&&!query.value.trim()&&!favorites.size?'Encara no tens jugadors HE favorits. Cerca un nom i marca una estrella.':'Cap jugador coincideix amb els filtres.'));return}
 for(const p of rows.slice(0,limit))list.append(card(p,favorites));
 if(rows.length>limit){const more=button('Mostra '+Math.min(100,rows.length-limit)+' jugadors més',()=>{limit+=100;render()});more.style.cssText='display:block;width:100%;margin:12px 0';list.append(more)}
}
async function sync(force=false){
 if(!panel)return;
 const mode=F.mode,n=++token;
 panel.hidden=mode==='cat';document.body.classList.toggle('zok-he-players-only',mode==='esp');
 if(mode==='cat')return;
 loading=true;render();
 const [p,c]=await Promise.all([F.load('jugadors-parcial',force===true),F.load('classificacions',force===true)]);
 if(n!==token||F.mode==='cat')return;
 loading=false;packet=p;players=normalizePlayers(p,c);updateFilters();render();
}
function mount(){
 const root=document.querySelector('main.zok-jp-app');if(!root||document.documentElement.classList.contains('zok-scorers-frame'))return;
 panel=el('section','section zok-he-player-section');panel.id='he-jp-search-panel';panel.hidden=true;
 const heading=el('div','section-head'),headingText=el('div');headingText.append(el('span','overline','CONSULTA · HE'),el('h2','','Jugadors'));heading.append(headingText);
 const segment=el('div','zok-jp-segment zok-scope-switch');segment.setAttribute('role','group');segment.setAttribute('aria-label','Àmbit jugadors HE');
 favButton=button('★ Favorits',()=>{scope='favorites';query.value='';limit=100;render()});allButton=button('Tots els jugadors',()=>{scope='all';query.value='';limit=100;render()});segment.append(favButton,allButton);
 const searchLabel=el('label','','Cercador');searchLabel.htmlFor='he-jp-search';
 const searchLine=el('div','zok-jp-search-line');query=el('input');query.type='search';query.id='he-jp-search';query.placeholder='Nom o cognoms…';query.autocomplete='off';query.addEventListener('input',()=>{limit=100;render()});searchLine.append(query);
 status=el('p','zok-jp-note zok-he-player-status');status.setAttribute('role','status');
 const filterGrid=el('div','zok-jp-filters');
 for(const [k,label,placeholder] of [['club','Club','Tots els clubs'],['team','Equip','Tots els equips'],['competition','Competició/Categoria','Totes les competicions'],['position','Posició','Totes'],['year','Any','Tots']]){
  const lab=el('label','',label),select=el('select');select.id='he-jp-'+k;select.setAttribute('aria-label',label);
  const option=el('option','',placeholder);option.value='';select.append(option);
  if(k==='position'||k==='year'){select.disabled=true;select.title='Dada encara no verificada';select.setAttribute('aria-label',label+' · dades no disponibles')}
  else{filters[k]=select;select.addEventListener('change',()=>{limit=100;updateFilters();render()})}
  lab.append(select);filterGrid.append(lab);
 }
 const bar=el('div','zok-jp-order-bar'),controls=el('div','zok-jp-order-controls');
 count=el('p','zok-jp-note zok-he-player-count');count.setAttribute('aria-live','polite');
 azButton=button('A–Z',()=>{order='az';limit=100;render()},'zok-jp-order-btn');goalsButton=button('Gols',()=>{order='goals';limit=100;render()},'zok-jp-order-btn');
 controls.append(azButton,goalsButton);bar.append(count,controls);list=el('div','zok-he-player-list');
 panel.append(heading,segment,searchLabel,searchLine,status,filterGrid,bar,list);
 const footer=root.querySelector(':scope > .footer');if(footer)footer.before(panel);else root.append(panel);
 window.addEventListener('zonaok:federacio-canvi',()=>sync());
 window.addEventListener('storage',e=>{if(e.key===KEY)render()});
 const refresh=window.ZonaOKRefreshPlayers;window.ZonaOKRefreshPlayers=async()=>{if(F.mode==='esp'){await sync(true);return !!packet}const out=await Promise.all([refresh?.(),F.mode==='all'?sync(true):null]);return out[0]};sync();
}
if(typeof module!=='undefined'&&module.exports){module.exports={normalizePlayers,filterPlayers};return}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
