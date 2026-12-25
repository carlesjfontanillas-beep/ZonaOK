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
const getScope=()=>MODES[window.ZonaOKFederacions?.mode||document.documentElement.dataset.zokFederacio]||'';
let clubs=[],selected=null,view='grid',mapFed=getScope()||'HC',map=null,markers=null,libraryPromise=null,mapVersion=0,gridScroll=0,openedFromList=false,loadError=false,fitSignature='',lastMapRows=[];
function scopeRows(fed=getScope()){
 const query=normalize(search.value);
 const tokens=query.split(' ').filter(Boolean);
 return clubs.filter(c=>(!fed||c.federation===fed)&&tokens.every(token=>normalize([c.name,c.location,c.address,c.venue,...(Array.isArray(c.aliases)?c.aliases:[])].join(' ')).includes(token)));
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
function makeCard(c){
 const b=make('button','clubs-card');b.type='button';b.dataset.clubId=c.id;b.dataset.fed=c.federation;b.setAttribute('aria-label',c.name+' · '+c.federation);
 b.append(logo(c),make('strong','clubs-name',c.name),fedBadge(c.federation));
 if(str(c.location))b.append(make('span','clubs-place',c.location));
 b.addEventListener('click',()=>openClub(c));return b
}
function countText(n){return n===1?'1 club':n+' clubs'}
function renderGrid(){
 const rows=scopeRows();status.textContent=loadError?'No s’ha pogut carregar el directori. Torna-ho a provar.':(getScope()?countText(rows.length):(rows.length===1?'1 fitxa de club':rows.length+' fitxes de clubs'));
 grid.replaceChildren(...rows.map(makeCard));if(!rows.length&&!loadError)grid.append(make('p','clubs-muted','No s’ha trobat cap club.'));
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
function renderDetail(c){
 detail.replaceChildren();
 const top=make('div','clubs-detail-top'),identity=make('div'),h2=make('h2','',c.name);
 identity.append(h2,fedBadge(c.federation));top.append(logo(c,false),identity);
 detail.append(top);
 const dl=make('dl','clubs-detail-info');
 addField(dl,c.registeredLocation?'Municipi del club':'Municipi / localitat',c.registeredLocation||c.location);
 const isVenue=Boolean(str(c.venue)||str(c.locationType)&&/pista|pavell|estadi|arena|venue|camp|home|hall|partit/i.test(c.locationType));
 const alternative=/alternativa/i.test(str(c.locationType));
 addField(dl,isVenue?'Pista habitual':'Ubicació',alternative?c.venue:(c.venueLabel||c.venue));
 if(alternative)addField(dl,'Pista alternativa al mapa',c.venueLabel);
 if(c.venueLocation&&normalize(c.venueLocation)!==normalize(c.registeredLocation||c.location))addField(dl,'Municipi de la pista al mapa',c.venueLocation);
 addField(dl,isVenue?(alternative?'Adreça de la pista alternativa':'Adreça de la pista'):'Adreça',c.venueAddress||c.address);
 addField(dl,'Adreça de contacte del club',c.contactAddress);
 addField(dl,'Nom inscrit del club',c.registeredName&&normalize(c.registeredName)!==normalize(c.name)?c.registeredName:'');
 if(str(c.phone)&&/^[+\d\s().-]{5,30}$/.test(c.phone))addField(dl,'Telèfon del club',c.phone,'tel:'+c.phone.replace(/[^+\d]/g,''));
 else addField(dl,'Telèfon del club',c.phone);
 if(str(c.email)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email))addField(dl,'Correu del club',c.email,'mailto:'+c.email);
 const website=httpURL(c.website);
 if(website)addField(dl,'Web del club',c.website,website);
 if(Array.isArray(c.venues)){
  const unique=new Set([c.venue,c.address,c.locationType].filter(Boolean).map(normalize));
  for(const v of c.venues){if(!v||typeof v!=='object')continue;const name=str(v.name||v.venue),place=[name,str(v.address)].filter(Boolean).join(' · ');
   if(!place||unique.has(normalize(name)))continue;unique.add(normalize(name));addField(dl,'Altres instal·lacions',place,coordinateLink(v));}
 }
 if(dl.children.length)detail.append(dl);
 if(!str(c.phone)&&!str(c.email)&&!website)detail.append(make('p','clubs-muted','Dades de contacte encara no verificades.'));
 if(!hasCoords(c))detail.append(make('p','clubs-muted','Ubicació exacta pendent de confirmar.'));
 const actions=make('div','clubs-actions');
 makeAction(actions,'Google Maps',coordinateLink(c));
 if(website)makeAction(actions,'Web del club',website,true);
 const source=httpURL(c.contactSource||c.source);
 const pinSource=httpURL(c.pinSource||c.coordinateSource||c.locationSource);
 if(source)makeAction(actions,c.contactSource?'Font del contacte':'Font de les dades',source,true);
 for(const [label,url] of [['Font del telèfon',c.phoneSource],['Font del correu',c.emailSource],['Font del web',c.websiteSource]]){const safe=httpURL(url);if(safe&&safe!==source&&safe!==website)makeAction(actions,label,safe,true);}
 if(pinSource&&pinSource!==source)makeAction(actions,'Font de la ubicació',pinSource,true);
 if(c.locationSource&&c.locationSource!==c.contactSource&&c.locationSource!==pinSource)makeAction(actions,'Registre del club',c.locationSource,true);
 if(c.federation==='HC')makeAction(actions,'Directori oficial FECAPA','https://www.fcpatinatge.cat/oac/directori-de-clubs/',true);
 if(actions.children.length)detail.append(actions);
 const credit=[];
 if(c.contactSourceDate)credit.push('Contacte: '+(String(c.contactSource).includes('transparenciacatalunya.cat')?'Generalitat de Catalunya · Registre d’Entitats Esportives · ':'')+c.contactSourceDate);
 if(c.locationSourceDate&&String(c.locationSource).includes('transparenciacatalunya.cat'))credit.push('Registre d’Entitats Esportives · Generalitat de Catalunya · '+c.locationSourceDate);
 if(c.pinSourceDate)credit.push('Ubicació: '+(String(c.pinSource).includes('transparenciacatalunya.cat')?'Generalitat de Catalunya · Equipaments de Catalunya · ':'')+c.pinSourceDate);
 if([c.contactSource,c.locationSource,c.pinSource].some(v=>String(v).includes('transparenciacatalunya.cat'))){const license=externalLink('Llicència de dades obertes','https://web.gencat.cat/ca/generalitat/dades-indicadors/dades-obertes/llicencies','clubs-muted');if(license)detail.append(license)}
 if(credit.length)detail.append(make('p','clubs-muted',credit.join(' · ')));
}
function setQueryClub(c,replace=false){
 const u=new URL(location.href);
 if(c){u.searchParams.set('club',c.id);u.searchParams.set('fed',c.federation)}else{u.searchParams.delete('club');u.searchParams.delete('fed')}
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
 selected=null;openedFromList=false;detail.hidden=true;overview.hidden=false;back.hidden=true;title.textContent='CLUBS';
 setView(view);requestAnimationFrame(()=>window.scrollTo({top:gridScroll,behavior:'auto'}));
}
function closeClub(){
 if(!selected)return;
 if(openedFromList&&history.state?.zokClubDetail===selected.id){history.back();return}
 setQueryClub(null,true);showOverview();
}
function routeDetail(){
 const params=new URL(location.href).searchParams,id=params.get('club'),fed=params.get('fed');
 const c=clubs.find(x=>x.id===id&&(!fed||x.federation===fed));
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
 const pairs=rows.filter(hasCoords).map(c=>[c.lat,c.lon]);
 if(pairs.length===1){map.setView(pairs[0],13);return}
 if(pairs.length){map.fitBounds(pairs,{padding:[22,22],maxZoom:13,animate:false});return}
 map.setView(...CENTERS[mapFed])
}
function mapRowsList(rows){
 const elements=rows.map(c=>{
  const b=make('button','clubs-map-row');b.type='button';b.append(logo(c),make('strong','clubs-name',c.name),make('span','clubs-place',hasCoords(c)?(c.location||'✓'):'Sense ubicació'));
  b.addEventListener('click',()=>openClub(c));return b});
 mapList.replaceChildren(...elements);
}
function markerPopup(entries){
 const pop=make('div','clubs-popup');
 for(const c of entries){const b=make('button','',c.name);b.type='button';const label=(c.venueLabel||c.venue||c.location);if(label){const p=make('span','clubs-popup-location',(/alternativa/i.test(str(c.locationType))?'Pista alternativa · ':'')+label);b.append(p)}b.addEventListener('click',()=>openClub(c));pop.append(b);}
 return pop
}
async function renderMap(forceFit=false){
 const selectedFed=getScope();if(selectedFed)mapFed=selectedFed;
 byId('clubs-map-tabs').hidden=Boolean(selectedFed);
 for(const b of root.querySelectorAll('[data-map-fed]')){
  b.setAttribute('aria-pressed',String(b.dataset.mapFed===mapFed));
  b.hidden=Boolean(selectedFed&&b.dataset.mapFed!==selectedFed);
 }
 const rows=scopeRows(mapFed);lastMapRows=rows;
 const points=rows.filter(hasCoords);mapRowsList(rows);
 mapStatus.textContent=countText(rows.length)+' · '+points.length+' al mapa'+(rows.length!==points.length?' · '+(rows.length-points.length)+' sense ubicació verificada':'');
 const signature=mapFed+'|'+normalize(search.value);
 const token=++mapVersion;
 try{
  const L=await loadLeaflet();if(token!==mapVersion||selected||view!=='map')return;
  if(!map){
   map=L.map('clubs-map',{zoomControl:true,scrollWheelZoom:true,touchZoom:true,dragging:true,preferCanvas:true,minZoom:2,maxZoom:19,attributionControl:true});
   const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',updateWhenIdle:true,updateWhenZooming:false,keepBuffer:1,referrerPolicy:'strict-origin-when-cross-origin'});
   let tileFailure=false;tiles.on('tileerror',()=>{if(!tileFailure&&map){tileFailure=true;mapStatus.textContent=countText(lastMapRows.length)+' · el mapa base no està disponible. Les xinxetes i fitxes continuen actives.';}});
   tiles.on('tileload',()=>{if(tileFailure){tileFailure=false;const n=lastMapRows.filter(hasCoords).length;mapStatus.textContent=countText(lastMapRows.length)+' · '+n+' al mapa';}});
   map.setView(...CENTERS[mapFed]);tiles.addTo(map);markers=L.layerGroup().addTo(map);
  }
  markers.clearLayers();
  // Same verified venue coordinates: one clickable pin containing ALL clubs.
  const groups=new Map();
  for(const c of points){const key=c.lat.toFixed(5)+','+c.lon.toFixed(5);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(c)}
  for(const entries of groups.values()){
   const c=entries[0],pin=make('div','clubs-pin-body');pin.dataset.fed=mapFed;pin.append(make('span','',entries.length===1?'•':String(entries.length)));
   const icon=L.divIcon({className:'clubs-pin',html:pin,iconSize:[32,36],iconAnchor:[16,33],popupAnchor:[0,-30]});
   const marker=L.marker([c.lat,c.lon],{icon,title:entries.map(x=>x.name).join(' / '),alt:entries.map(x=>x.name).join(' / '),keyboard:true});
   marker.bindPopup(markerPopup(entries),{maxWidth:250,autoPanPadding:[15,15]});markers.addLayer(marker);const iconElement=marker.getElement?.();if(iconElement)iconElement.setAttribute('aria-label',entries.map(x=>x.name).join(' / '));
  }
  map.invalidateSize({pan:false,animate:false});
  if(forceFit||fitSignature!==signature){fitMap(rows);fitSignature=signature}
 }catch(e){if(token===mapVersion)mapStatus.textContent='No s’ha pogut carregar el mapa. Pots consultar les fitxes de clubs a sota.';}
}
byId('clubs-fit').addEventListener('click',()=>fitMap());
root.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
root.querySelectorAll('[data-map-fed]').forEach(b=>b.addEventListener('click',()=>{mapFed=b.dataset.mapFed;renderMap(true)}));
let inputTimer=0;
search.addEventListener('input',()=>{clearTimeout(inputTimer);if(view==='grid')renderGrid();else inputTimer=setTimeout(()=>renderMap(true),180)});
window.addEventListener('zonaok:federacio-canvi',()=>{const fed=getScope();if(fed)mapFed=fed;if(selected&&fed&&selected.federation!==fed){setQueryClub(null,true);showOverview();}else if(!selected)setView(view);});
window.addEventListener('resize',()=>{if(map&&view==='map'&&!selected)map.invalidateSize({pan:false,animate:false})});
async function load(){
 try{
  const r=await fetch('zonaok-clubs.json?v=20261225-clubs1');if(!r.ok)throw new Error('HTTP '+r.status);
  const packet=await r.json();if(packet.schema!=='zonaok-clubs-v1')throw new Error('Invalid club catalog');
  clubs=validRows(packet.clubs).sort((a,b)=>collator.compare(a.name,b.name)||a.federation.localeCompare(b.federation));
  const keys=new Set();clubs=clubs.filter(c=>{const key=c.federation+':'+c.id;if(keys.has(key))return false;keys.add(key);return true});
  renderGrid();routeDetail();
 }catch(e){loadError=true;renderGrid()}
}
load();
})();
