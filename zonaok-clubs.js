/* ZonaOK — directori de clubs; només coordenades validades. */
(()=>{
'use strict';
const byId=id=>document.getElementById(id);
const root=document.querySelector('.zok-clubs');
if(!root)return;
const grid=byId('clubs-grid'), overview=byId('clubs-overview'), detail=byId('clubs-detail'), title=byId('clubs-title'), back=byId('clubs-back'), search=byId('clubs-search'), status=byId('clubs-status'), panel=byId('clubs-map-panel'), mapStatus=byId('clubs-map-status'), mapList=byId('clubs-map-results');
const FEDS=['HC','HE','WS'], MODES={cat:'HC',esp:'HE',ws:'WS'}, CENTERS={HC:[[41.72,1.90],8],HE:[[40.40,-3.70],5],WS:[[47,10],4]};
const collator=new Intl.Collator('ca',{sensitivity:'base',numeric:true});
const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const make=(tag,cls,label)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(label!=null)el.textContent=label;return el};
const str=(v)=>typeof v==='string'?v.trim():'';
function httpURL(v,relative=false){
 if(!str(v))return null;
 try{const u=new URL(v,location.href);if(u.protocol!=='https:'&&u.protocol!=='http:')return null;if(!relative&&!/^https?:\/\//i.test(v))return null;if(u.username||u.password)return null;return u.href}catch{return null}
}
function crestURL(v){
 if(!str(v))return null;
 // Legacy catalog assets beginning with /rfep or /ws belong to this site's repo.
 const path=v.replace(/^\/(?=(?:rfep|ws|img|images|assets)\/)/,'');
 return httpURL(path,true);
}
const hasCoords=c=>Number.isFinite(c?.lat)&&Number.isFinite(c?.lon)&&Math.abs(c.lat)<=90&&Math.abs(c.lon)<=180&&!(c.lat===0&&c.lon===0);
const validRows=rows=>Array.isArray(rows)?rows.filter(c=>c&&str(c.id)&&str(c.name)&&FEDS.includes(c.federation)):[];
function venueList(records){
 const unique=new Map();
 for(const r of records)for(const v of (Array.isArray(r.venues)?r.venues:[])){
  if(!v||!str(v.name||v.venue))continue;
  const name=str(v.name||v.venue);
  // Only piste entries from the reviewed venue list. Never use club seat coordinates.
  if(/seu social|oficina|oficina administrativa|sede social/i.test(str(v.locationType||v.kind)))continue;
  const key=hasCoords(v)?'geo:'+v.lat.toFixed(5)+','+v.lon.toFixed(5):(str(v.id||v.venueId)||normalize(name)+'|'+normalize(v.location||v.venueLocation||v.address));
  const old=unique.get(key),v2={...v,name};
  const verified=Array.isArray(v.federations)?v.federations.filter(f=>FEDS.includes(f)):[];
  const federations=FEDS.filter(f=>verified.includes(f)||old?.federations?.includes(f));
  unique.set(key,{...(!old||(!hasCoords(old)&&hasCoords(v2))?v2:old),federations});
 }
 return [...unique.values()].sort((a,b)=>Number(hasCoords(b))-Number(hasCoords(a))||collator.compare(a.name,b.name))
}
function aggregate(raw){
 const groups=new Map();
 for(const c of raw){const key=str(c.canonicalId)||c.federation+':'+c.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(c)}
 return [...groups].map(([id,records])=>{
  records.sort((a,b)=>FEDS.indexOf(a.federation)-FEDS.indexOf(b.federation));
  const first=records[0],name=str(records.find(r=>str(r.canonicalName))?.canonicalName)||first.name;
  return {...first,id,name,records,federations:[...new Set(records.map(r=>r.federation))],
    aliases:[...new Set(records.flatMap(r=>[r.name,r.registeredName,...(Array.isArray(r.aliases)?r.aliases:[])].filter(Boolean)))],
    venues:venueList(records)};
 }).sort((a,b)=>collator.compare(a.name,b.name))
}
const mapVenues=(club,fed)=>club.venues.filter(v=>hasCoords(v)&&v.federations?.includes(fed));
const activePoints=(rows,fed)=>rows.flatMap(club=>mapVenues(club,fed).map(venue=>({club,venue,lat:venue.lat,lon:venue.lon})));

const getScope=()=>MODES[window.ZonaOKFederacions?.mode||document.documentElement.dataset.zokFederacio]||'';
let clubs=[],selected=null,view='grid',mapFed=getScope()||'HC',map=null,markers=null,libraryPromise=null,mapVersion=0,gridScroll=0,openedFromList=false,loadError=false,fitSignature='',lastMapRows=[];
function scopeRows(fed=getScope()){
 const query=normalize(search.value);
 const tokens=query.split(' ').filter(Boolean);
 return clubs.filter(c=>(!fed||c.federations.includes(fed))&&tokens.every(token=>normalize([c.name,c.location,c.registeredLocation,...c.venues.flatMap(v=>[v.name,v.location,v.address]),...c.aliases].join(' ')).includes(token)));
}
function shield(){
 const wrap=make('span','clubs-crest');
 const fallback=document.createElementNS('http://www.w3.org/2000/svg','svg');
 fallback.setAttribute('viewBox','0 0 48 48');fallback.setAttribute('fill','none');fallback.setAttribute('stroke','currentColor');fallback.setAttribute('stroke-width','2.3');fallback.setAttribute('aria-hidden','true');
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M7 6H41V23Q40 35 24 43Q8 35 7 23Z M15 14L32 32 M33 14L16 32');fallback.append(path);wrap.append(fallback);return wrap;
}
function logo(c,lazy=true){
 const wrap=shield(),url=crestURL(c.crest);
 if(url){const img=make('img');img.alt='';img.decoding='async';if(lazy)img.loading='lazy';const fallback=wrap.firstChild;fallback.style.display='none';img.addEventListener('error',()=>{img.remove();fallback.style.display=''},{once:true});img.src=url;wrap.append(img);}
 return wrap;
}
function fedBadge(fed){const e=make('span','clubs-fed',fed);e.dataset.fed=fed;return e}
function favoriteCrestKey(value){
 try{const u=new URL(String(value),location.href);return u.hostname.toLowerCase()+u.pathname.replace(/_\d+(?=\.(?:png|gif|jpg|webp)$)/i,'').toLowerCase()}catch{return ''}
}
function favoriteClubIds(rows,prefs){
 const out=new Set();
 for(const name of Array.isArray(prefs?.clubs)?prefs.clubs:[]){
  const n=normalize(name);if(!n)continue;
  const logo=prefs.clubLogoUrls?.[name],key=logo?favoriteCrestKey(logo):'';
  const byLogo=key?rows.filter(c=>c.records.some(r=>r.crest&&favoriteCrestKey(r.crest)===key)):[];
  if(byLogo.length===1){out.add(byLogo[0].id);continue}
  const byName=rows.filter(c=>[c.name,c.canonicalName,c.registeredName,...c.aliases,...c.records.flatMap(r=>[r.name,r.canonicalName,r.registeredName])].some(x=>normalize(x)===n));
  if(byName.length===1)out.add(byName[0].id);
 }
 return out;
}
function currentClubFavorites(){let prefs={};try{prefs=JSON.parse(localStorage.getItem('ZONAOK_FAVORITS_V1')||'{}')}catch{}return favoriteClubIds(clubs,prefs)}
function makeCard(c,favorite=false){
 const b=make('button','clubs-card');b.type='button';b.dataset.clubId=c.id;b.title=c.name;b.setAttribute('aria-label',c.name+(favorite?' · Favorit':''));
 b.append(logo(c),make('strong','clubs-name',c.name));
 if(favorite){b.classList.add('clubs-card-favorite');const badge=make('span','clubs-favorite-star','★');badge.setAttribute('aria-hidden','true');badge.title='Club favorit';b.append(badge)}
 b.addEventListener('click',()=>openClub(c));return b
}
function countText(n){return n===1?'1 club':n+' clubs'}
function renderGrid(){
 const rows=scopeRows();status.textContent=loadError?'No s’ha pogut carregar el directori. Torna-ho a provar.':countText(rows.length);
 const favorites=currentClubFavorites();grid.replaceChildren(...rows.map(c=>makeCard(c,favorites.has(c.id))));if(!rows.length&&!loadError)grid.append(make('p','clubs-muted','No s’ha trobat cap club.'));
}
function setView(next){
 if(next!=='grid'&&next!=='map')return;
 view=next;
 for(const b of root.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===view));
 grid.hidden=view!=='grid';panel.hidden=view!=='map';status.hidden=view!=='grid';
 if(view==='grid'){destroyMap();renderGrid();}else renderMap(true);
}
function externalLink(label,url,cls='clubs-action'){
 const safe=httpURL(url);if(!safe)return null;
 const a=make('a',cls,label);a.href=safe;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function makeAction(container,label,url,secondary=false){const a=externalLink(label,url,'clubs-action'+(secondary?' secondary':''));if(a)container.append(a);}
function coordinateLink(c){return hasCoords(c)?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(c.lat+','+c.lon):null}
function addField(dl,label,value,href){
 if(!str(value))return false;
 const d=make('div'),dt=make('dt','',label),dd=make('dd');
 if(href){const a=make('a','',value);a.href=href;if(/^https?:\/\//i.test(href)){a.target='_blank';a.rel='noopener noreferrer'}dd.append(a)}else dd.textContent=value;
 d.append(dt,dd);dl.append(d);return true;
}
const CLUB_ICONS={
 map:'<path d="M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13z M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6"/>',
 web:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
 registry:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="2"/><path d="M5 16v-1a3 3 0 0 1 6 0v1M14 9h4M14 13h4"/>',
 federation:'<circle cx="12" cy="12" r="9"/><path d="M7 16 15 6M16 16 8 6M6.5 18h4m3 0h4"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>'
};
function iconGraphic(kind){
 const e=document.createElementNS('http://www.w3.org/2000/svg','svg');
 e.setAttribute('viewBox','0 0 24 24');e.setAttribute('fill','none');e.setAttribute('stroke','currentColor');e.setAttribute('stroke-width','1.8');e.setAttribute('stroke-linecap','round');e.setAttribute('stroke-linejoin','round');e.setAttribute('aria-hidden','true');
 e.innerHTML=CLUB_ICONS[kind];return e;
}
function iconAction(kind,label,href,onClick){
 const safe=httpURL(href),e=make(safe?'a':'button','clubs-icon-action'+(kind==='map'?' gold':''));
 if(safe){e.href=safe;e.target='_blank';e.rel='noopener noreferrer'}else if(onClick){e.type='button';e.addEventListener('click',onClick)}else return null;
 e.title=label;e.setAttribute('aria-label',label);e.append(iconGraphic(kind));return e
}
function appendIcon(parent,kind,label,href,action){const e=iconAction(kind,label,href,action);if(e)parent.append(e);return e}
// Official marks as used by the federations' own web sites. The HC/HE
// images are also used by the existing ZonaOK training editor.
const CLUB_FED_LINKS={
 HC:{label:'Directori oficial FECAPA',short:'FCP',url:'https://www.fcpatinatge.cat/oac/directori-de-clubs/',logo:'https://www.fcpatinatge.cat/wp-content/uploads/2024/10/cropped-logo-footer-192x192.png'},
 HE:{label:'Hoquei patins · RFEP',short:'RFEP',url:'https://www.hockeypatines.fep.es/',logo:'https://fep.es/img/logo-rfep.png'},
 WS:{label:'World Skate Europe · Rink Hockey',short:'WSE',url:'https://europe.worldskate.org/rink-hockey/',logo:'https://europe.worldskate.org/wp-content/uploads/WSE_Brand_Logo_240-150x150.png'}
};
function appendFederationLogo(parent,fed){
 const conf=CLUB_FED_LINKS[fed];if(!conf)return;
 const e=make('a','clubs-icon-action clubs-federation-logo'),im=make('img');e.href=conf.url;e.target='_blank';e.rel='noopener noreferrer';e.title=conf.label;e.setAttribute('aria-label',conf.label);im.src=conf.logo;im.alt='';im.decoding='async';im.addEventListener('error',()=>{e.replaceChildren(make('span','clubs-federation-fallback',conf.short))},{once:true});e.append(im);parent.append(e)
}

function renderClubTeamBox(c){
 const box=make('details','zok-club-teams'),summary=make('summary','zok-club-teams-head','EQUIPS DEL CLUB'),host=make('div','zok-club-teams-list');
 box.append(summary,host);
 let loaded=false;
 const loadTeams=async()=>{
  if(loaded)return;loaded=true;host.textContent='Carregant equips…';
  try{await import('./zonaok-equips.js?v=20261226-clubteams4');if(!window.ZonaOKClubTeams?.render)throw Error('catalog unavailable');if(host.isConnected&&!await window.ZonaOKClubTeams.render(host,c))loaded=false}
  catch(e){loaded=false;if(host.isConnected)host.textContent='No s’han pogut carregar els equips. Tanca i torna a obrir l’apartat.'}
 };
 box.addEventListener('toggle',()=>{
  if(!box.isConnected||selected!==c)return;
  const u=new URL(location.href);
  if(box.open){u.searchParams.set('teams','1');void loadTeams()}else u.searchParams.delete('teams');
  history.replaceState(history.state,'',u);
 });
 detail.append(box);
 if(new URL(location.href).searchParams.get('teams')==='1'){box.open=true;void loadTeams();requestAnimationFrame(()=>box.scrollIntoView({block:'start',behavior:'auto'}))}
}
function renderDetail(c){
 detail.replaceChildren();
 const top=make('div','clubs-detail-top'),identity=make('div'),h2=make('h2','',c.name);
 identity.className='clubs-detail-identity';identity.append(h2);top.append(logo(c,false),identity);detail.append(top);
 const icons=make('div','clubs-top-actions');identity.append(icons);
 const dl=make('dl','clubs-detail-info');
 addField(dl,'Municipi del club',c.registeredLocation||c.location);
 addField(dl,'Nom inscrit del club',c.registeredName&&normalize(c.registeredName)!==normalize(c.name)?c.registeredName:'');
 const values=new Map();
 for(const r of c.records)for(const [field,label] of [['phone','Telèfon del club'],['email','Correu del club'],['website','Web del club']]){
  const value=str(r[field]);if(!value)continue;
  const key=field+'|'+normalize(value);if(values.has(key))continue;
  const href=field==='phone'&&/^[+\d\s().-]{5,30}$/.test(value)?'tel:'+value.replace(/[^+\d]/g,''):field==='email'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)?'mailto:'+value:field==='website'?httpURL(value):null;
  addField(dl,label,field==='website'&&href?new URL(href).hostname.replace(/^www\./,''):value,href);values.set(key,{field,r});
 }
 if(dl.children.length)detail.append(dl);
 if(!values.size)detail.append(make('p','clubs-muted','Dades de contacte encara no verificades.'));
 const venues=make('section','clubs-venues'),count=c.venues.length;venues.id='clubs-pistes';
 venues.append(make('h3','',count===1?'PISTA':count?'PISTES ('+count+')':'PISTES'));
 for(const v of c.venues){
  const card=make('article','clubs-venue'),heading=make('div','clubs-venue-title'),actions=make('div','clubs-venue-actions');
  heading.append(make('h4','',v.name));appendIcon(actions,'map','Obre la pista a Google Maps',coordinateLink(v));
  const feds=FEDS.filter(f=>v.federations?.includes(f));
  if(feds.length){
   const badges=make('div','clubs-venue-feds');badges.setAttribute('aria-label','Competicions de la pista: '+feds.join(', '));
   for(const f of feds.length===FEDS.length?['Tots']:feds){
    const badge=make('span','clubs-venue-fed',f);badge.dataset.fed=f;badge.title=f==='Tots'?'HC, HE i WS':f;badges.append(badge);
   }
   actions.append(badges);
  }
  card.append(heading,actions);
  const address=str(v.venueAddress||v.address),town=str(v.venueLocation||v.location);
  const place=[address,town&&(!address||!normalize(address).includes(normalize(town)))?town:''].filter(Boolean);
  if(place.length)card.append(make('p','',place.join(' · ')));
  if(/altra població|alternativa/i.test(str(v.locationType)))card.append(make('p','',v.locationType));
  if(!hasCoords(v))card.append(make('p','','Ubicació exacta pendent de confirmar.'));
  venues.append(card);
 }
 if(!count)venues.append(make('p','clubs-muted','Encara no tenim cap pista identificada.'));
 detail.append(venues);
 const firstWeb=c.records.find(r=>httpURL(r.website))?.website;
 appendIcon(icons,'web','Web del club',firstWeb);
 for(const fed of FEDS.filter(f=>c.federations.includes(f)))appendFederationLogo(icons,fed);
 const hasGencat=c.records.some(r=>[r.contactSource,r.locationSource,r.pinSource,r.coordinateSource].some(v=>String(v).includes('transparenciacatalunya.cat')))||c.venues.some(v=>[v.pinSource,v.coordinateSource,v.source].some(x=>String(x).includes('transparenciacatalunya.cat')));
 const osm=c.venues.some(v=>String(v.coordinateSource||v.pinSource||v.source).includes('openstreetmap.org'));
 // Keep legally required attribution as a plain inline credit, never a button or panel.
 if(hasGencat||osm){
  const credit=make('p','clubs-data-credit',hasGencat?'Generalitat de Catalunya: ':'');
  if(hasGencat){
   const links=[['Registre','https://analisi.transparenciacatalunya.cat/Esport/Registre-d-Entitats-Esportives/qrgc-u7pk'],['Equipaments','https://analisi.transparenciacatalunya.cat/d/8gmd-gz7i'],['Llicència','https://web.gencat.cat/ca/generalitat/dades-indicadors/dades-obertes/llicencies']];
   for(const [label,url] of links){if(credit.children.length)credit.append(document.createTextNode(' · '));const a=externalLink(label,url,'clubs-credit-link');if(a)credit.append(a)}
  }
  if(osm){if(credit.children.length)credit.append(document.createTextNode(' · '));const a=externalLink('© OpenStreetMap contributors','https://www.openstreetmap.org/copyright','clubs-credit-link');if(a)credit.append(a)}
  detail.append(credit);
 }
 renderClubTeamBox(c);

}
function setQueryClub(c,replace=false){
 const u=new URL(location.href);
 if(c){u.searchParams.set('club',c.id);u.searchParams.delete('fed');u.searchParams.delete('teams')}else{u.searchParams.delete('club');u.searchParams.delete('fed');u.searchParams.delete('teams')}
 history[replace?'replaceState':'pushState']({...history.state,zokClubDetail:c?.id||null},'',u);
}
function openClub(c,fromHistory=false){
 if(!selected)gridScroll=window.scrollY||0;
 selected=c;openedFromList=!fromHistory;
 if(!fromHistory)setQueryClub(c);
 destroyMap();overview.hidden=true;detail.hidden=false;back.hidden=false;
 title.textContent='FITXA DEL CLUB';renderDetail(c);
 window.scrollTo({top:0,behavior:'auto'});back.focus({preventScroll:true});
}
function showOverview(){
 selected=null;openedFromList=false;detail.hidden=true;overview.hidden=false;back.hidden=false;title.textContent='CLUBS';
 setView(view);requestAnimationFrame(()=>window.scrollTo({top:gridScroll,behavior:'auto'}));
}
function closeClub(){
 if(!selected){
  // Return to the app page that opened the directory; a direct link has a
  // safe Home fallback instead of leaving ZonaOK.
  try{const from=new URL(document.referrer);const here=new URL(location.href);if(history.length>1&&from.origin===here.origin&&from.pathname.startsWith(here.pathname.slice(0,here.pathname.lastIndexOf('/')+1))&&!/\/clubs(?:\.html)?\/?$/.test(from.pathname)){history.back();return}}catch{}
  location.href=new URL('index.html',location.href).href;return;
 }
 const returnTeam=new URL(location.href).searchParams.get('returnTeam');
 if(returnTeam&&returnTeam.length<=250&&/^(HC|HE|WS)\|[^|]+\|[^|]+$/.test(returnTeam)){
  const u=new URL('index.html',location.href);u.searchParams.set('tab','equips');u.searchParams.set('zokTeamKey',returnTeam);location.href=u.href;return;
 }
 if(openedFromList&&history.state?.zokClubDetail===selected.id){history.back();return}
 setQueryClub(null,true);showOverview();
}
function routeDetail(){
 const params=new URL(location.href).searchParams,id=params.get('club'),fed=params.get('fed');
 const c=clubs.find(x=>x.id===id||x.records.some(r=>r.id===id&&(!fed||r.federation===fed)));
 if(c){openClub(c,true);return;}
 if(selected)showOverview();
}
back.addEventListener('click',closeClub);
window.addEventListener('popstate',routeDetail);
function loadLeaflet(){
 if(window.L?.map)return Promise.resolve(window.L);
 if(libraryPromise)return libraryPromise;
 libraryPromise=new Promise((resolve,reject)=>{
  const css=document.createElement('link');css.rel='stylesheet';css.href='vendor/leaflet/leaflet.css?v=1.9.4';css.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';css.crossOrigin='anonymous';
  const script=document.createElement('script');script.src='vendor/leaflet/leaflet.js?v=1.9.4';script.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';script.crossOrigin='anonymous';
  let loaded=0;let timer=setTimeout(()=>fail(new Error('timeout')),13000);
  const fail=e=>{clearTimeout(timer);css.remove();script.remove();reject(e)};
  const done=()=>{if(++loaded===2){clearTimeout(timer);window.L?.map?resolve(window.L):fail(new Error('Leaflet unavailable'))}};
  css.addEventListener('load',done,{once:true});script.addEventListener('load',done,{once:true});css.addEventListener('error',fail,{once:true});script.addEventListener('error',fail,{once:true});document.head.append(css,script);
 }).catch(e=>{libraryPromise=null;throw e});return libraryPromise
}
function destroyMap(){++mapVersion;if(map){map.remove();map=null;markers=null;}fitSignature='';}
function fitMap(rows=lastMapRows){
 if(!map)return;
 const pairs=activePoints(rows,mapFed).map(c=>[c.lat,c.lon]);
 if(pairs.length===1){map.setView(pairs[0],13);return}
 if(pairs.length){map.fitBounds(pairs,{padding:[22,22],maxZoom:13,animate:false});return}
 map.setView(...CENTERS[mapFed])
}
function mapRowsList(rows){
 const elements=rows.map(c=>{
  const n=mapVenues(c,mapFed).length;
  const b=make('button','clubs-map-row');b.type='button';b.append(logo(c),make('strong','clubs-name',c.name),make('span','clubs-place',n?n+' '+(n===1?'pista':'pistes'):'Sense pista al mapa'));
  b.addEventListener('click',()=>openClub(c));return b});
 mapList.replaceChildren(...elements);
}
function markerPopup(entries){
 const pop=make('div','clubs-popup');
 for(const {club,venue} of entries){const b=make('button','',club.name);b.type='button';b.append(make('span','clubs-popup-location',venue.name));b.addEventListener('click',()=>openClub(club));pop.append(b);}
 return pop
}
function mapSummary(rows,fed){
 const points=activePoints(rows,fed),located=rows.filter(c=>mapVenues(c,fed).length).length;
 return countText(rows.length)+' · '+points.length+' pistes al mapa'+(rows.length!==located?' · '+(rows.length-located)+' clubs sense ubicació verificada':'');
}
async function renderMap(forceFit=false){
 const selectedFed=getScope();if(selectedFed)mapFed=selectedFed;
 byId('clubs-map-tabs').hidden=Boolean(selectedFed);
 for(const b of root.querySelectorAll('[data-map-fed]')){
  b.setAttribute('aria-pressed',String(b.dataset.mapFed===mapFed));
  b.hidden=Boolean(selectedFed&&b.dataset.mapFed!==selectedFed);
 }
 const rows=scopeRows(mapFed);lastMapRows=rows;
 const points=activePoints(rows,mapFed);mapRowsList(rows);
 mapStatus.textContent=mapSummary(rows,mapFed);
 const signature=mapFed+'|'+normalize(search.value);
 const token=++mapVersion;
 try{
  const L=await loadLeaflet();if(token!==mapVersion||selected||view!=='map')return;
  if(!map){
   map=L.map('clubs-map',{zoomControl:true,scrollWheelZoom:true,touchZoom:true,dragging:true,preferCanvas:true,minZoom:2,maxZoom:19,attributionControl:true});
   const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',updateWhenIdle:true,updateWhenZooming:false,keepBuffer:1,referrerPolicy:'strict-origin-when-cross-origin'});
   let tileFailure=false;tiles.on('tileerror',()=>{if(!tileFailure&&map){tileFailure=true;mapStatus.textContent=countText(lastMapRows.length)+' · el mapa base no està disponible. Les xinxetes i fitxes continuen actives.';}});
   tiles.on('tileload',()=>{if(tileFailure){tileFailure=false;mapStatus.textContent=mapSummary(lastMapRows,mapFed);}});
   map.setView(...CENTERS[mapFed]);tiles.addTo(map);markers=L.layerGroup().addTo(map);
  }
  markers.clearLayers();
  // Same verified venue coordinates: one clickable pin containing ALL clubs.
  const groups=new Map();
  for(const c of points){const key=c.lat.toFixed(5)+','+c.lon.toFixed(5);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(c)}
  for(const entries of groups.values()){
   const c=entries[0],pin=make('div','clubs-pin-body');pin.dataset.fed=mapFed;pin.append(make('span','',entries.length===1?'•':String(entries.length)));
   const icon=L.divIcon({className:'clubs-pin',html:pin,iconSize:[32,36],iconAnchor:[16,33],popupAnchor:[0,-30]});
   const label=[...new Set(entries.map(x=>x.club.name))].join(' / ');const marker=L.marker([c.lat,c.lon],{icon,title:label,alt:label,keyboard:true});
   marker.bindPopup(markerPopup(entries),{maxWidth:250,autoPanPadding:[15,15]});markers.addLayer(marker);const iconElement=marker.getElement?.();if(iconElement)iconElement.setAttribute('aria-label',label);
  }
  map.invalidateSize({pan:false,animate:false});
  if(forceFit||fitSignature!==signature){fitMap(rows);fitSignature=signature}
 }catch(e){if(token===mapVersion)mapStatus.textContent='No s’ha pogut carregar el mapa. Pots consultar les fitxes de clubs a sota.';}
}
byId('clubs-fit').addEventListener('click',()=>fitMap());
root.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
root.querySelectorAll('[data-map-fed]').forEach(b=>b.addEventListener('click',()=>{mapFed=b.dataset.mapFed;renderMap(true)}));
let inputTimer=0;
const clearSearch=byId('clubs-clear');
function onSearch(instant=false){clearSearch.hidden=!search.value;clearTimeout(inputTimer);if(view==='grid')renderGrid();else if(instant)renderMap(true);else inputTimer=setTimeout(()=>renderMap(true),180)}
search.addEventListener('input',()=>onSearch());
clearSearch.addEventListener('click',()=>{search.value='';onSearch(true);search.focus({preventScroll:true})});
clearSearch.hidden=!search.value;
window.addEventListener('zonaok:federacio-canvi',()=>{const fed=getScope();if(fed)mapFed=fed;if(selected&&fed&&!selected.federations.includes(fed)){setQueryClub(null,true);showOverview();}else if(!selected)setView(view);});
window.addEventListener('resize',()=>{if(map&&view==='map'&&!selected)map.invalidateSize({pan:false,animate:false})});
async function load(){
 try{
  const r=await fetch('zonaok-clubs.json?v=20261226-map13');if(!r.ok)throw new Error('HTTP '+r.status);
  const packet=await r.json();if(packet.schema!=='zonaok-clubs-v1')throw new Error('Invalid club catalog');
  const keys=new Set();const raw=validRows(packet.clubs).filter(c=>{const key=c.federation+':'+c.id;if(keys.has(key))return false;keys.add(key);return true});clubs=aggregate(raw);
  renderGrid();routeDetail();
 }catch(e){loadError=true;renderGrid()}
}

// The same native shared dock renderer as the other information pages.
function mountClubNav(){
 const nav=document.querySelector('.zok-bottom-nav'),host=document.getElementById('zok-nav-favorites'),shared=window.ZonaOKSharedNav;
 if(!nav||!host||!shared)return;
 const render=()=>shared.render(host);
 render();void shared.loadLogos(true).then(render).catch(()=>{});
 window.addEventListener('zonaok:federacio-dades',render);
 window.addEventListener('zonaok:favorites-updated',()=>{render();if(!selected&&view==='grid')renderGrid()});
 window.addEventListener('pageshow',()=>{render();if(!selected&&view==='grid')renderGrid()});
 window.addEventListener('storage',e=>{if(!e.key||e.key==='ZONAOK_FAVORITS_V1'||e.key==='ZONAOK_NAV_ORDER_V1'){render();if(!selected&&view==='grid')renderGrid()}});
 nav.addEventListener('click',e=>{
  const b=e.target.closest?.('button[data-tab],button[data-destination]');
  if(!b||e.defaultPrevented)return;
  const tab=b.dataset.destination||b.dataset.tab;
  const u=new URL('index.html',location.href);if(tab&&tab!=='home')u.searchParams.set('tab',tab);location.href=u.href;
 });
}
mountClubNav();

load();
})();
