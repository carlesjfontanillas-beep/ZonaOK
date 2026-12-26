/* ZonaOK · URL llegibles sense canviar les pantalles ni els seus enllaços antics.
   Les rutes són entrades estàtiques de Pages; el fitxer original segueix sent l'única plantilla. */
((root,doc)=>{
 'use strict';
 const pages={
  'index.html':'inici','favorits.html':'favorits','clubs.html':'clubs','jugadors.html':'jugadors',
  'notificacions.html':'notificacions','circulars.html':'circulars','circulars-fecapa.html':'circulars-fecapa',
  'circulars-rfep.html':'circulars-rfep','circulars-arc.html':'circulars-arc',
  'que-es-zonaok.html':'que-es-zonaok','ajuda.html':'guia-rapida','torneigs.html':'torneigs',
  'privacitat-estadistiques.html':'privacitat'
 };
 const targets={
  inici:['index.html'],menu:['index.html','zokOpenMenu','1'],
  favorits:['favorits.html'],clubs:['clubs.html'],jugadors:['jugadors.html'],notificacions:['notificacions.html'],
  circulars:['circulars.html'],'circulars-fecapa':['circulars-fecapa.html'],'circulars-rfep':['circulars-rfep.html'],'circulars-arc':['circulars-arc.html'],
  'que-es-zonaok':['que-es-zonaok.html'],'guia-rapida':['ajuda.html'],privacitat:['privacitat-estadistiques.html'],
  equips:['index.html','tab','equips'],lligues:['index.html','tab','lligues'],
  classificacions:['index.html','zokProfileShortcut','classificacions'],partits:['index.html','zokProfileShortcut','partits'],
  torneigs:['index.html','zokProfileShortcut','torneigs'],entreno:['index.html','zokProfileShortcut','entrenament'],
  amistos:['index.html','zokProfileShortcut','amistos'],alertes:['index.html','zokProfileShortcut','alertes'],
  itinerari:['index.html','zokProfileShortcut','itinerari'],preferencies:['index.html','zokProfileShortcut','preferencies'],
  ajuda:['index.html','zokProfileShortcut','ajuda'],contacte:['index.html','zokProfileShortcut','contacte']
 };
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 function targetURL(route,source,base){
  if(!own(targets,route))return null;
  let [file,key,value]=targets[route];const params=new URL(source).searchParams;
  // Preserve tournament deep links and the official notification routing.
  if(route==='torneigs'&&(params.has('torneig')||params.get('app')==='1')){file='torneigs.html';key=null}
  if(route==='partits'&&(params.has('match')||params.has('matchId')||params.has('push')||params.has('notification'))){key='tab';value='resultats'}
  const u=new URL(file,base);u.search=new URL(source).search;u.hash=new URL(source).hash;
  if(key)u.searchParams.set(key,value);
  return u;
 }
 function cleanURL(route,source,base){
  if(!own(targets,route))return null;
  const u=new URL(route,base),old=new URL(source);
  u.search=old.search;u.hash=old.hash;u.searchParams.delete('v');u.searchParams.delete('zok-app');
  const tab=u.searchParams.get('tab');
  // Do not discard notification parameters used to load a specific match.
  if(!['match','matchId','push','notification','idp'].some(k=>u.searchParams.has(k))&&
     ((tab===route&&route!=='inici')||(route==='partits'&&tab==='resultats')||(route==='inici'&&tab==='home')))u.searchParams.delete('tab');
  return u;
 }
 if(typeof module!=='undefined'&&module.exports){module.exports={targets,pages,targetURL,cleanURL};return}
 if(!root||!doc||root.top!==root)return;
 const script=doc.currentScript;
 if(!script)return;
 const base=new URL('./',script.src);
 const slug=script.dataset.zokRoute;
 if(slug){
  const u=targetURL(slug,root.location.href,base);
  if(u)root.location.replace(u.href);
  return;
 }
 // Memorize the physical page before the address bar is updated.
 const tail=root.location.pathname.split('/').pop()||'index.html';
 // Pages may serve foo.html directly at /foo before considering foo/index.html.
 const page=own(pages,tail)?tail:own(pages,tail+'.html')?tail+'.html':'';
 if(!page)return;
 const directSlug=tail!==page?tail:'';
 if(directSlug==='ajuda'||(directSlug==='torneigs'&&!new URL(root.location.href).searchParams.has('torneig')&&new URL(root.location.href).searchParams.get('app')!=='1')){
  const entry=targetURL(directSlug,root.location.href,base);
  if(entry&&entry.href!==root.location.href){root.location.replace(entry.href);return}
 }
 root.ZonaOKRoutes=Object.freeze({page,cleanURL:(route)=>cleanURL(route,root.location.href,base)?.href});
 const openDialog=s=>doc.querySelector(s+'[open]');
 function current(){
  const b=doc.body;if(!b)return pages[page];
  if(doc.querySelector('.zok-profile[open]')&&b.classList.contains('zok-profile-hub-open'))return 'menu';
  if(openDialog('#zok-alerts-dialog'))return 'alertes';
  if(openDialog('#zok-contact-dialog'))return 'contacte';
  const planning=openDialog('dialog.zpl-dialog:not(.zpl-day-dialog)');
  if(planning)return planning.querySelector('#zpl-title')?.textContent.trim()==='Preferències'?'preferencies':'itinerari';
  if(doc.querySelector('#zok-promo-dialog[open] .zp-gallery-toolbar'))return 'ajuda';
  if(openDialog('dialog.zok-friendly-dialog[aria-label="Partit amistós"]'))return 'amistos';
  if(openDialog('dialog.zok-training-directory')||openDialog('dialog.zok-friendly-dialog[aria-label="Entrenament"]'))return 'entreno';
  if(openDialog('dialog.zok-app-tournament-panel[aria-label="Torneigs de ZonaOK"]'))return 'torneigs';
  if(page!=='index.html')return pages[page];
  if(b.classList.contains('zok-lligues-mode'))return 'lligues';
  if(b.classList.contains('zok-eq-mode'))return 'equips';
  if(b.classList.contains('zok-recent-mode'))return 'partits';
  if(b.dataset.zokUiTab==='classificacions')return 'classificacions';
  return 'inici';
 }
 let frame=0,ready=false;
 function sync(){
  if(!ready)return;
  // Leave navigation parameters alone until their original opener consumes them.
  const u=new URL(root.location.href),route=current(),pending=u.searchParams.get('zokProfileShortcut');
  if(u.searchParams.has('zokOpenMenu')&&route!=='menu'||pending)return;
  const explicit=u.searchParams.get('tab');
  if(['equips','lligues','classificacions','resultats'].includes(explicit)&&route==='inici'&&page==='index.html')return;
  const dest=cleanURL(route,u,base);
  if(dest&&dest.href!==u.href)try{root.history.replaceState(root.history.state,'',dest.href)}catch{}
 }
 function queue(){if(frame)return;frame=root.requestAnimationFrame(()=>{frame=0;sync()})}
 const monitored=new WeakSet();
 function watchDialogs(){
  for(const d of doc.querySelectorAll('dialog')){
   if(monitored.has(d))continue;monitored.add(d);
   const watcher=new MutationObserver(queue);watcher.observe(d,{attributes:true,attributeFilter:['open','aria-label','class'],childList:true});
  }
 }
 function start(){
  if(ready)return;ready=true;
  const bodyObserver=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'))watchDialogs();queue()});
  bodyObserver.observe(doc.body,{attributes:true,attributeFilter:['class','data-zok-ui-tab'],childList:true});
  watchDialogs();
  doc.querySelector('.zok-profile')?.addEventListener('toggle',queue);
  doc.addEventListener('click',queue,true);doc.addEventListener('close',queue,true);
  root.addEventListener('pageshow',queue);root.addEventListener('popstate',queue);
  queue();
 }
 // All existing scripts first read their original paths and deep links.
 if(doc.readyState==='complete')start();else root.addEventListener('load',start,{once:true});
})(typeof window==='undefined'?null:window,typeof document==='undefined'?null:document);
