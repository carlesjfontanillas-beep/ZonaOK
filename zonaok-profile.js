(() => {
 'use strict';
 const profile=document.querySelector('.zok-profile'),mast=profile?.closest('.mast'),panel=profile?.querySelector('.zok-profile-panel'),summary=profile?.querySelector('summary');
 if(!profile||!mast||!panel||!summary)return;
 const root=document.documentElement,body=document.body;
 const isHome=()=>!!document.getElementById('home-cards');
 const make=(tag,cls,label)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(label!=null)el.textContent=label;return el};
 const svg=(path,viewBox='0 0 24 24')=>{const el=document.createElementNS('http://www.w3.org/2000/svg','svg');el.setAttribute('viewBox',viewBox);el.setAttribute('fill','none');el.setAttribute('stroke','currentColor');el.setAttribute('stroke-width','1.8');el.setAttribute('stroke-linecap','round');el.setAttribute('stroke-linejoin','round');el.setAttribute('aria-hidden','true');el.setAttribute('focusable','false');el.innerHTML=path;return el};
 const icons={
  inici:()=>svg('<path d="m3 10 9-7 9 7M5 10v11h14V10M10 21v-7h4v7"/>'),
  clubs:()=>svg('<path d="M3 4h8v7c0 3-2 5-4 6-2-1-4-3-4-6V4ZM13 7h8v7c0 3-2 5-4 6-2-1-4-3-4-6V7Z"/><path d="M5.5 8h3m8 3h2"/>'),
  lligues:()=>svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 8h16M8 12h8M8 16h8"/>'),
  equips:()=>svg('<path d="M7 7H41V24Q39 37 24 44Q9 37 7 24Z"/><path d="M15 14L29 32H35L37 28H31L19 12M33 14L19 32H13L11 28H17L29 12" stroke="#b6d2e5"/><circle cx="24" cy="36" r="2" fill="#fbc252" stroke="none"/>','0 0 48 48'),
  classificacions:()=>svg('<g fill="#fbc252" stroke="none" font-size="12" font-weight="bold" font-family="system-ui,sans-serif"><text x="8" y="13">1</text><text x="8" y="27">2</text><text x="8" y="41">3</text></g><path d="M20 9h20M20 23h20M20 37h20" stroke="#b6d2e5" stroke-width="4"/>','0 0 48 48'),
  partits:()=>svg('<rect x="8" y="6" width="48" height="52" rx="6" stroke="#fbc252" stroke-width="3"/><path d="M15 19l4 4 7-8M33 19h15" stroke="#9ab6cf" stroke-width="3"/><circle cx="20" cy="33" r="5" fill="#52cf85" stroke="none"/><path d="M33 33h15" stroke="#52cf85" stroke-width="3"/><circle cx="20" cy="47" r="5" stroke="#fbc252" stroke-width="2"/><path d="M20 43v4l3 2M33 47h15" stroke="#fbc252" stroke-width="2.5"/>','0 0 64 64'),
  jugadors:()=>svg('<circle cx="15" cy="12" r="7" stroke="#fbc252" stroke-width="2.5"/><path d="M3 36v-5q0-10 12-10t12 10v5" stroke="#fbc252" stroke-width="2.5"/><rect x="29" y="28" width="4" height="13" rx="1" fill="#9ab6cf" stroke="none"/><rect x="35" y="20" width="4" height="21" rx="1" fill="#9ab6cf" stroke="none"/><rect x="41" y="12" width="4" height="29" rx="1" fill="#fbc252" stroke="none"/>','0 0 48 48'),
  amistos:()=>svg('<path d="M12 5v14M5 12h14"/>'),
  entrenament:()=>svg('<path d="m6 15 3-10h2l3 10m-9 0h10l2 4H3l2-4zm1-3h7m5 7h3m-2-2v4"/>'),
  torneigs:()=>svg('<path d="M8 3h8v8a4 4 0 0 1-8 0V3ZM8 5H4v3a3 3 0 0 0 4 3m8-6h4v3a3 3 0 0 1-4 3m-4 4v5m-4 1h8"/>'),
  invitacio:()=>svg('<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'),
  itinerari:()=>svg('<path d="M8 19 3 21V5l6-3 6 3 6-3v11M9 2v12M15 5v4"/><circle cx="10" cy="17" r="2"/><circle cx="20" cy="19" r="2"/><path d="M12 17h3a2 2 0 0 1 2 2h1"/>'),
  preferencies:()=>svg('<circle cx="12" cy="12" r="3.1"/><path d="M9.6 3.5h4.8l.6 2.5 1.5.9 2.4-.7 2.4 4.1-1.8 1.8v1.8l1.8 1.8-2.4 4.1-2.4-.7-1.5.9-.6 2.5H9.6L9 20l-1.5-.9-2.4.7-2.4-4.1 1.8-1.8v-1.8l-1.8-1.8 2.4-4.1 2.4.7L9 6z" transform="translate(0 -1) scale(1 .96)"/>'),
  ajuda:()=>svg('<path d="M8.8 8a3.3 3.3 0 0 1 6.4 1c0 2.5-3.2 2.5-3.2 5M12 17.5h.01"/>'),
  alertes:()=>svg('<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5m0 3h.01"/>'),
  contacte:()=>svg('<path d="M3 4h18v13H9l-6 4V4Z"/><path d="M7 8h10M7 12h7"/>'),
  codisAdmin:()=>svg('<circle cx="8" cy="8" r="4"/><path d="m11 11 10 10m-5-5 3-3m0 7 3-3"/>')
 };
 // Resolve and activate the actual existing controls; no second editor or
 // parallel navigation implementation. From another page, enter Home first.
 const select={
  inici:'.zok-home-top',
  equips:'.zok-nav-fixed .zok-eq-nav',
  classificacions:'.zok-nav-fixed [data-tab="classificacions"]',
  partits:'.zok-nav-fixed #zok-nav-resultats-7dies,.zok-nav-fixed [data-tab="resultats"]',
  jugadors:'.zok-nav-fixed #zok-nav-jugadors,.zok-nav-fixed [data-tab="players"]',
  amistos:'.zok-friendly-menu-actions [aria-label="Afegir partit amistós"]',
  entrenament:null,
  itinerari:'#zok-planning-open',
  preferencies:'#zok-planning-prefs',
  ajuda:'#zok-help-gallery-open'
 };
 const target=key=>{
  if(key==='torneigs'||key==='invitacio')return [...document.querySelectorAll('.zok-friendly-menu-actions button')].find(x=>key==='torneigs'?x.textContent.trim()==='Torneigs':x.textContent.trim()==='Importa una invitació');
  return select[key]?document.querySelector(select[key]):null;
 };
 const route=key=>{const u=new URL('index.html',location.href);u.searchParams.set('tab','home');u.searchParams.set('zokProfileShortcut',key);return u.href};
 const activate=key=>{if(key==='alertes'){openAlerts();return true}if(key==='contacte'){if(!window.ZonaOKContact?.open)return false;window.ZonaOKContact.open();return true}if(key==='entrenament'){if(isHome()&&window.ZonaOKFriendlies?.openTrainingDirectory){window.ZonaOKFriendlies.openTrainingDirectory();return true}return false}const source=target(key);if(source&&!source.disabled){source.click();return true}return false};
 const pending=new URL(location.href).searchParams.get('zokProfileShortcut');
 if(isHome()&&Object.hasOwn(icons,pending||'')){
  const launch=()=>{let remaining=30;const attempt=()=>{if(activate(pending)){const u=new URL(location.href);u.searchParams.delete('zokProfileShortcut');history.replaceState(history.state,'',u.href)}else if(--remaining>0)setTimeout(attempt,100)};setTimeout(attempt,0)};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',launch,{once:true});else launch();
 }
 let built=false,active=false,restored=[],observer=null,navObserver=null,navFrame=0,clubGrid,teamGrid,leagueGrid,consultGrid,heading;
 panel.classList.add('zok-profile-dashboard');panel.setAttribute('role','region');panel.id=panel.id||'zok-profile-dashboard';panel.setAttribute('aria-labelledby','zok-profile-title');
 summary.setAttribute('aria-controls',panel.id);
 const labels=['Favorits','Notificacions','Circulars','Què és ZonaOK?','Guia ràpida','Preferències de planificació','Actualitzar'];
 function glyph(button,node){
  const g=make('span','zok-profile-glyph');g.setAttribute('aria-hidden','true');if(node)g.append(node);button.prepend(g);return g;
 }
 function original(button,label){
  if(!button)return null;
  const icon=Array.from(button.children).find(n=>!n.classList.contains('zok-circular-count'));
  const badges=Array.from(button.children).filter(n=>n.classList.contains('zok-circular-count'));
  const g=glyph(button,icon),l=make('span','zok-profile-label',label);
  if(label==='Notificacions')l.classList.add('zok-profile-long-label');
  button.replaceChildren(g,l,...badges);button.classList.add('zok-profile-tile');return button;
 }
 function cloneIcon(source,fallback){
  if(!source)return fallback?.();
  const leaf=source.querySelector('svg,img');
  if(leaf){const copy=leaf.cloneNode(true);copy.removeAttribute('id');copy.removeAttribute('style');copy.removeAttribute('width');copy.removeAttribute('height');if(copy.tagName.toLowerCase()==='img')copy.alt='';return copy}
  const text=source.querySelector('.nav-name,.nav-person,.club-icon')?.textContent?.trim()||'';
  return text?make('span','zok-profile-symbol',text):fallback?.();
 }
 function tile(label,icon,onClick,source){
  const b=make('button','zok-profile-action zok-profile-tile');b.type='button';b.title=label;b.setAttribute('aria-label',label);
  const g=glyph(b,icon||make('span','zok-profile-symbol','☆'));
  const initial=source?.querySelector('.nav-player-initial');
  if(initial)g.append(make('b','zok-profile-initial',initial.textContent));
  b.append(make('span','zok-profile-label'+(label==='Classificacions'?' zok-profile-long-label':label==='Entrenament'?' zok-profile-medium-label':''),label));
  b.onclick=onClick;return b;
 }
 function shortcut(key,label){
  const source=target(key),b=tile(label,cloneIcon(source,icons[key]),()=>{if(!activate(key))location.href=key==='inici'?new URL('index.html',location.href).href:route(key)},source);
  b.dataset.zokShortcut=key;return b;
 }
 function group(title,cls=''){
  const section=make('section','zok-profile-group '+cls),h=make('h2','zok-profile-group-title',title),grid=make('div','zok-profile-grid');
  grid.dataset.zokMenuGroup=cls||title;section.append(h,grid);return {section,grid};
 }
 function favoriteSources(){const nav=document.querySelector('.zok-bottom-nav,.zok-jp-bottom');return nav?[...nav.querySelectorAll('.zok-nav-scroll .navbtn[data-nav-order-id]')]:[]}
 function openLeague(label=''){
  if(window.ZonaOKLeagues?.open){window.ZonaOKLeagues.open(label?{favorite:label,mode:'all'}:{});return}
  const u=new URL('index.html',location.href);u.searchParams.set('tab','lligues');if(label)u.searchParams.set('zokLeagueFavorite',label);location.href=u.href;
 }
 function favoriteLeagues(){
  const p=readJSON('ZONAOK_FAVORITS_V1',{}),unique=new Map();
  for(const key of ['competitions','categories'])for(const v of (Array.isArray(p?.[key])?p[key]:[])){
   if(typeof v!=='string'||!v.trim())continue;const label=v.trim(),id=label.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,' ').trim().toUpperCase();
   if(id&&!unique.has(id))unique.set(id,label);
  }
  return [...unique].sort((a,b)=>a[1].localeCompare(b[1],'ca',{numeric:true,sensitivity:'base'}));
 }
 function rebuildNav(){
  if(!built)return;
  const leagues=tile('Lligues',icons.lligues(),()=>openLeague());
  leagues.dataset.zokShortcut='lligues';
  const clubsTile=tile('Clubs',icons.clubs(),()=>{location.href=new URL('clubs.html?v=20261226-clubs10',location.href).href});clubsTile.dataset.zokShortcut='clubs';
  consultGrid.replaceChildren(clubsTile,shortcut('equips','Equips'),shortcut('classificacions','Classificacions'),leagues,shortcut('partits','Partits'),shortcut('jugadors','Jugadors'));
  clubGrid.replaceChildren();teamGrid.replaceChildren();leagueGrid.replaceChildren();
  for(const source of favoriteSources()){
   const label=source.querySelector('strong')?.textContent?.trim()||source.title||source.getAttribute('aria-label');
   if(!label)continue;
   const orderId=source.dataset.navOrderId,tab=source.dataset.tab;
   // Named player shortcuts show just the given name; the full identity
   // remains available to assistive technology and the original action.
   const namedPlayer=!!source.querySelector('.nav-person')&&source.querySelector('small')?.textContent.trim()==='Temporada';
   const first=namedPlayer?label.trim().split(/\s+/)[0]:label;
   const displayed=namedPlayer&&first===first.toLocaleUpperCase('ca')?first.charAt(0).toLocaleUpperCase('ca')+first.slice(1).toLocaleLowerCase('ca'):first;
   const b=tile(displayed,cloneIcon(source,()=>make('span','zok-profile-symbol','☆')),()=>{
    const current=favoriteSources().find(x=>orderId?x.dataset.navOrderId===orderId:x.dataset.tab===tab);
    if(current)current.click();
   },source);
   b.title=label;b.setAttribute('aria-label',label);b.dataset.zokProfileFavorite='1';b.dataset.zokNavOrderId=orderId||tab;const kind=String(orderId||tab).startsWith('club:')||String(tab).startsWith('favclub')?'clubs':'teams';b.dataset.zokFavoriteKind=kind;(kind==='clubs'?clubGrid:teamGrid).append(b);
  }
  for(const [grid,kind,label] of [[clubGrid,'clubs','Club'],[teamGrid,'teams','Equip']]){
   const add=tile(label,icons.amistos(),()=>quickPick(kind));add.dataset.zokAddFavorite=kind;
   add.classList.add('zok-profile-add-favorite');grid.append(add);
  }
  for(const [id,label] of favoriteLeagues()){
   const caption=label.charAt(0).toLocaleUpperCase('ca')+label.slice(1).toLocaleLowerCase('ca');
   const b=tile(caption,icons.lligues(),()=>openLeague(label));b.title=label;b.setAttribute('aria-label',label);
   b.dataset.zokLeagueFavorite=id;leagueGrid.append(b);
  }
  const addLeague=tile('Lliga',icons.amistos(),()=>openLeague());addLeague.dataset.zokAddFavorite='leagues';addLeague.classList.add('zok-profile-add-favorite');leagueGrid.append(addLeague);
  applyAllOrders();
  window.ZonaOKMenuNews?.render?.(panel);
  window.dispatchEvent(new Event('zonaok:profile-menu-rebuilt'));
 }
 function quickPick(kind){
  try{const target=new URL(location.href);target.searchParams.delete('zokOpenMenu');target.searchParams.delete('zokQuickPick');sessionStorage.setItem('zok.profile.quickpick.return.v1',target.href)}catch{}
  const u=new URL('favorits.html',location.href);u.searchParams.set('zokQuickPick',kind);location.href=u.href;
 }
 let alertsModule=null;
 function loadAlerts(){if(!alertsModule)alertsModule=import('./zonaok-alerts.js?v=20261224-alert-seen1').catch(e=>{alertsModule=null;throw e});return alertsModule;}
 function openAlerts(){loadAlerts().then(()=>{if(!window.ZonaOKAlerts?.open)throw Error('Alertes no disponibles');window.ZonaOKAlerts.open();window.dispatchEvent(new Event('zonaok:alerts-opened'));}).catch(()=>alert('No s’han pogut obrir les alertes. Torna-ho a provar.'));}
 // Refresh personalized alert counts on Home and resume, without fetching on
 // every subpage or for people with no followed clubs, teams or players.
 function foregroundAlerts(){
  if(!isHome()||document.hidden)return;
  let p={},j={};try{p=JSON.parse(localStorage.getItem('ZONAOK_FAVORITS_V1')||'{}')||{};j=JSON.parse(localStorage.getItem('zonaok.jugadors.preferences.v1')||'{}')||{}}catch{}
  if(![p.clubs,p.teams,p.categories,p.competitions,p.players,j.favorites].some(v=>Array.isArray(v)&&v.length))return;
  const run=()=>loadAlerts().then(()=>window.ZonaOKAlerts?.refresh()).catch(()=>{});
  if('requestIdleCallback' in window)window.requestIdleCallback(run,{timeout:3500});else setTimeout(run,1500);
 }
 window.addEventListener('pageshow',foregroundAlerts);
 document.addEventListener('visibilitychange',foregroundAlerts);
 if(document.readyState==='complete')foregroundAlerts();

 function build(){
  if(built)return;
  // Circulars consolidation and badges were installed by the existing script.
  // Move the existing link/button nodes, retaining their event listeners and IDs.
  const all=[...panel.querySelectorAll('.zok-profile-action')],byHref=p=>all.find(b=>(b.getAttribute('href')||'').split('?')[0]===p);
  const favorite=byHref('favorits.html'),notifications=byHref('notificacions.html'),circ=byHref('circulars.html')||byHref('circulars-fecapa.html'),about=byHref('que-es-zonaok.html'),guide=byHref('ajuda.html');
  const pref=all.find(b=>b.id==='zok-planning-prefs'),refresh=all.find(b=>b.id==='refresh-home');
  const content=make('div','zok-profile-content');
  heading=make('h1','zok-profile-heading','Menú d’accessos directes');heading.id='zok-profile-title';heading.tabIndex=-1;
  content.append(heading);
  const main=group('Accessos principals','zok-profile-primary');
  const favLink=original(favorite,labels[0]);
  if(favLink)favLink.classList.add('zok-profile-favorites-main');
  const prefTile=pref?original(pref,labels[5]):shortcut('preferencies',labels[5]);
  prefTile.title=labels[5];prefTile.setAttribute('aria-label',labels[5]);prefTile.querySelector('.zok-profile-label').textContent='Preferències';
  const alertTile=tile('Alertes',icons.alertes(),openAlerts);alertTile.dataset.zokShortcut='alertes';
  for(const b of [favLink,original(notifications,labels[1]),alertTile,shortcut('itinerari','Itinerari'),shortcut('torneigs','Torneigs')])if(b)main.grid.append(b);
  content.append(main.section);
  const consult=group('Consultes','zok-profile-consults');consultGrid=consult.grid;content.append(consult.section);
  const fav=group('Clubs, equips i lligues favorites','zok-profile-favorites-row');
  clubGrid=fav.grid;clubGrid.dataset.zokMenuGroup='clubs';clubGrid.setAttribute('aria-label','Clubs favorits');
  teamGrid=make('div','zok-profile-grid zok-profile-team-grid');teamGrid.dataset.zokMenuGroup='teams';teamGrid.setAttribute('aria-label','Equips favorits');fav.section.append(teamGrid);leagueGrid=make('div','zok-profile-grid zok-profile-league-grid');leagueGrid.dataset.zokMenuGroup='leagues';leagueGrid.setAttribute('aria-label','Lligues favorites');fav.section.append(leagueGrid);content.append(fav.section);
  const agenda=group('Circulars i agenda','zok-profile-agenda');
  const friendly=shortcut('amistos','Partit amistós');
  for(const b of [original(circ,labels[2]),friendly,shortcut('entrenament','Entreno'),original(refresh,labels[6])])if(b)agenda.grid.append(b);
  content.append(agenda.section);
  const info=group('Informació i ajuda','zok-profile-info');
  const contact=tile('Contacte',icons.contacte(),()=>window.ZonaOKContact?.open());contact.dataset.zokShortcut='contacte';contact.classList.add('zok-profile-contact');
  for(const b of [original(about,labels[3]),original(guide,labels[4]),prefTile,shortcut('ajuda','Ajuda'),contact])if(b)info.grid.append(b);
  content.append(info.section);
  // Do not lose future menu actions. Preserve their current visibility rules.
  const used=new Set([favorite,notifications,circ,about,guide,pref,refresh]);
  const extra=all.filter(b=>!used.has(b)&&!/invitaci[oó]/i.test(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')));
  if(extra.length){const other=group('Altres');for(const b of extra)other.grid.append(original(b,b.title||b.textContent.trim()));content.append(other.section)}
  panel.replaceChildren(content);built=true;rebuildNav();window.dispatchEvent(new Event('zonaok:profile-menu-built'));
 }
 const MENU_ORDER='ZONAOK_PROFILE_ORDER_V1',NAV_ORDER='ZONAOK_NAV_ORDER_V1';
 let drag=null,dragTimer=0,dragFrame=0,suppressUntil=0,dirtyNav=false;
 const readJSON=(key,otherwise)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??otherwise}catch{return otherwise}};
 const orderedButtons=grid=>[...grid.children].filter(b=>b.dataset.zokMenuOrder&&!b.dataset.zokAddFavorite);
 const visibleButtons=grid=>orderedButtons(grid).filter(b=>b.getClientRects().length&&!b.disabled);
 const SLOT_COLS=5,slotKey=group=>'slots:'+group,ADD_SLOT='@add';
 const emptySlot=n=>n.classList.contains('zok-profile-empty-slot');
 const layoutVisible=n=>!n.hidden&&getComputedStyle(n).display!=='none';
 const dragSlots=grid=>[...grid.children].filter(n=>n.getClientRects().length&&(emptySlot(n)||(n.dataset.zokMenuOrder&&!n.disabled))&&!n.dataset.zokAddFavorite);
 function newEmptySlot(){const n=make('span','zok-profile-empty-slot');n.setAttribute('aria-hidden','true');return n}
 // Physical slots are stored separately from the legacy compact order. Nulls
 // are intentional blanks; the existing order remains compatible with the dock.
 function slotLayout(nodes,saved){
  const key=n=>n.dataset.zokAddFavorite?ADD_SLOT:n.dataset.zokMenuOrder;
  const byKey=new Map(nodes.map(n=>[key(n),n]));
  const slots=Array.isArray(saved)?saved.slice(0,120).map(k=>{const n=byKey.get(k)||null;if(n)byKey.delete(k);return n}):[];
  for(const n of nodes){if(!byKey.has(key(n)))continue;const hole=slots.indexOf(null);if(hole<0)slots.push(n);else slots[hole]=n;byKey.delete(key(n))}
  while(slots.length&&slots.at(-1)===null)slots.pop();
  while(slots.length%SLOT_COLS)slots.push(null);
  return slots;
 }
 function layoutGrid(grid,saved){
  for(const n of [...grid.children])if(emptySlot(n))n.remove();
  const nodes=[...grid.children].filter(n=>layoutVisible(n)&&(n.dataset.zokMenuOrder||n.dataset.zokAddFavorite));
  for(const n of slotLayout(nodes,saved))grid.append(n||newEmptySlot());
 }
 function readSlots(grid){return [...grid.children].filter(layoutVisible).filter(n=>emptySlot(n)||n.dataset.zokMenuOrder||n.dataset.zokAddFavorite).map(n=>emptySlot(n)?null:n.dataset.zokAddFavorite?ADD_SLOT:n.dataset.zokMenuOrder);}
 function moveSlot(order,from,to){
  if(from<0||to<0||from===to||to>=order.length)return;
  if(emptySlot(order[to]))[order[from],order[to]]=[order[to],order[from]];
  else{const [node]=order.splice(from,1);order.splice(to,0,node)}
 }
 function orderKey(b){
  if(b.dataset.zokNavOrderId)return 'favorite:'+b.dataset.zokNavOrderId;
  if(b.dataset.zokLeagueFavorite)return 'league:'+b.dataset.zokLeagueFavorite;
  if(b.dataset.zokShortcut)return 'shortcut:'+b.dataset.zokShortcut;
  if(b.id)return 'id:'+b.id;
  return 'link:'+(b.getAttribute('href')||b.getAttribute('aria-label')||b.title||'').split('?')[0];
 }
 function applyAllOrders(){
  const prefs=readJSON(MENU_ORDER,{}),nav=readJSON(NAV_ORDER,[]);
  // Apply the new default arrangement once to the three changed groups.
  // Never clear personal favourite slots or other menu customisations.
  if(prefs.menuLayout20261226!==true){
   for(const g of ['zok-profile-primary','zok-profile-consults','zok-profile-agenda']){
    delete prefs[g];delete prefs[slotKey(g)];
   }
   prefs.menuLayout20261226=true;
   try{localStorage.setItem(MENU_ORDER,JSON.stringify(prefs))}catch{}
  }
  for(const grid of panel.querySelectorAll('.zok-profile-grid')){
   for(const n of [...grid.children])if(emptySlot(n))n.remove();
   for(const b of grid.querySelectorAll(':scope > .zok-profile-tile:not([data-zok-add-favorite])')){
    b.dataset.zokMenuOrder=orderKey(b);b.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown');
   }
   const rows=orderedButtons(grid),group=grid.dataset.zokMenuGroup,actual=group==='clubs'||group==='teams';
   const rank=new Map((actual?(Array.isArray(nav)?nav:[]):Array.isArray(prefs[group])?prefs[group]:[]).map((id,i)=>[id,i]));
   const sorted=rows.slice().sort((x,y)=>(rank.get(actual?x.dataset.zokNavOrderId:x.dataset.zokMenuOrder)??Infinity)-(rank.get(actual?y.dataset.zokNavOrderId:y.dataset.zokMenuOrder)??Infinity));
   // Migration from the former consultation row: next to Itinerari unless the user has since reordered this row.
   if(group==='zok-profile-primary'&&!rank.has('shortcut:torneigs')){
    const tournament=sorted.find(b=>b.dataset.zokShortcut==='torneigs'),itinerary=sorted.find(b=>b.dataset.zokShortcut==='itinerari');
    if(tournament&&itinerary){sorted.splice(sorted.indexOf(tournament),1);sorted.splice(sorted.indexOf(itinerary)+1,0,tournament)}
   }
   // New actions inherit the established placement; user reordering thereafter wins.
   if(group==='zok-profile-agenda'&&!rank.has('id:refresh-home')){
    const update=sorted.find(b=>b.id==='refresh-home'),training=sorted.find(b=>b.dataset.zokShortcut==='entrenament');
    if(update&&training){sorted.splice(sorted.indexOf(update),1);sorted.splice(sorted.indexOf(training)+1,0,update);}
   }
   if(group==='zok-profile-info'&&!rank.has('shortcut:contacte')){
    const contact=sorted.find(b=>b.dataset.zokShortcut==='contacte'),help=sorted.find(b=>b.dataset.zokShortcut==='ajuda');
    if(contact&&help){sorted.splice(sorted.indexOf(contact),1);sorted.splice(sorted.indexOf(help)+1,0,contact);}
   }
   if(sorted.some((b,i)=>b!==rows[i])){const add=grid.querySelector('[data-zok-add-favorite]');for(const b of sorted)grid.insertBefore(b,add||null)}
   const defaultSlots=group==='zok-profile-consults'?['shortcut:clubs','shortcut:equips','shortcut:classificacions','shortcut:lligues',null,'shortcut:partits','shortcut:jugadors']:undefined;
   layoutGrid(grid,prefs[slotKey(group)]??defaultSlots);
  }
 }
 function replaceVisible(old,next){
  if(!Array.isArray(old))old=[];const keys=new Set(next);let i=0;
  const merged=old.map(id=>keys.has(id)?next[i++]:id).filter(Boolean);merged.push(...next.slice(i));return [...new Set(merged)];
 }
 function persistGrid(grid){
  const actual=['clubs','teams'].includes(grid.dataset.zokMenuGroup),rows=orderedButtons(grid);
  const next=rows.map(b=>actual?b.dataset.zokNavOrderId:b.dataset.zokMenuOrder).filter(Boolean);
  try{
   const prefs=readJSON(MENU_ORDER,{}),group=grid.dataset.zokMenuGroup;
   prefs[slotKey(group)]=readSlots(grid);
   if(!actual)prefs[group]=replaceVisible(prefs[group],next);
   localStorage.setItem(MENU_ORDER,JSON.stringify(prefs));
   if(actual){
    localStorage.setItem(NAV_ORDER,JSON.stringify(replaceVisible(readJSON(NAV_ORDER,[]),next)));
    const host=document.getElementById('zok-nav-favorites')||document.querySelector('.zok-bottom-nav .zok-nav-scroll,.zok-jp-bottom .zok-nav-scroll');
    if(host&&window.ZonaOKSharedNav?.render)window.ZonaOKSharedNav.render(host);
   }
  }catch{}
 }
 const status=make('span','zok-profile-order-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');profile.append(status);
 const targetTile=e=>e.target.closest?.('.zok-profile-tile[data-zok-menu-order]');
 function startDrag(b,x,y,kind,id){
  endDrag(false);suppressUntil=0;
  if(!active||!b||b.disabled)return;
  const grid=b.parentElement;if(!grid?.classList.contains('zok-profile-grid')||dragSlots(grid).length<2)return;
  drag={b,grid,x,y,sx:x,sy:y,kind,id,on:false,original:[...grid.children],ghost:null};
  // Touch waits for a deliberate press; a desktop mouse can start moving immediately.
  dragTimer=setTimeout(()=>beginDrag(),kind==='touch'?420:500);
 }
 function beginDrag(){
  const d=drag;if(!d||d.on||!d.b.isConnected)return;
  clearTimeout(dragTimer);
  const {b,grid}=d,r=b.getBoundingClientRect(),gr=grid.getBoundingClientRect();
  d.visible=dragSlots(grid);d.order=d.visible.slice();
  d.slots=d.visible.map(n=>{const q=n.getBoundingClientRect();return {x:q.left-gr.left+q.width/2,y:q.top-gr.top+q.height/2}});
  d.oldOrders=new Map(d.original.map(n=>[n,{value:n.style.getPropertyValue('order'),priority:n.style.getPropertyPriority('order')}]));
  d.offsetX=d.sx-r.left;d.offsetY=d.sy-r.top;d.on=true;
  const ghost=b.cloneNode(true);ghost.removeAttribute('id');ghost.removeAttribute('data-zok-menu-order');ghost.removeAttribute('href');ghost.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));
  ghost.classList.add('zok-profile-drag-ghost');ghost.inert=true;ghost.setAttribute('aria-hidden','true');ghost.tabIndex=-1;
  ghost.style.setProperty('width',r.width+'px','important');ghost.style.setProperty('height',r.height+'px','important');d.ghost=ghost;
  panel.classList.add('zok-profile-reordering');b.classList.add('zok-profile-drag-origin');
  panel.append(ghost);placeDrag(d.x,d.y);status.textContent='Arrossega '+b.title+' per canviar-ne la posició';dragFrame=requestAnimationFrame(dragEdge);
 }
 function arrangedNodes(d){
  const visible=new Set(d.visible);let i=0;
  return d.original.map(n=>visible.has(n)?d.order[i++]:n);
 }
 function placeDrag(x,y){
  if(!drag?.on)return;
  const d=drag,rect=panel.getBoundingClientRect();
  if(d.ghost){d.ghost.style.left=(x-rect.left+panel.scrollLeft-d.offsetX)+'px';d.ghost.style.top=(y-rect.top+panel.scrollTop-d.offsetY)+'px'}
  const gr=d.grid.getBoundingClientRect();
  // Use stable grid slots, not the element currently underneath the wiggling icon.
  // The actual dragged DOM node stays connected to the same parent until release,
  // so touch events keep reaching their original target.
  if(x<gr.left-12||x>gr.right+12||y<gr.top-12||y>gr.bottom+12)return;
  const px=x-gr.left,py=y-gr.top;let best=-1,dist=Infinity;
  for(let i=0;i<d.slots.length;i++){const slot=d.slots[i],v=(px-slot.x)**2+(py-slot.y)**2;if(v<dist){dist=v;best=i}}
  const j=d.order.indexOf(d.b);if(best<0||j===best)return;
  moveSlot(d.order,j,best);
  arrangedNodes(d).forEach((node,i)=>node.style.setProperty('order',String(i),'important'));
 }
 function dragEdge(){
  if(!drag?.on)return;const r=panel.getBoundingClientRect(),y=drag.y;
  if(y>=r.top&&y<r.top+38)panel.scrollTop-=Math.max(3,Math.round((r.top+38-y)/3));
  else if(y<=r.bottom&&y>r.bottom-38)panel.scrollTop+=Math.max(3,Math.round((y-r.bottom+38)/3));
  placeDrag(drag.x,drag.y);dragFrame=requestAnimationFrame(dragEdge);
 }
 function moveDrag(x,y,e){
  if(!drag)return;
  const d=drag;d.x=x;d.y=y;
  if(!d.on){
   const distance=Math.hypot(x-d.sx,y-d.sy);
   if(d.kind==='mouse'&&distance>5)beginDrag();
   else if(d.kind==='touch'&&distance>12){endDrag(false);return}
  }
  if(!drag?.on)return;
  if(e.cancelable)e.preventDefault();placeDrag(x,y);
 }
 function endDrag(commit){
  clearTimeout(dragTimer);cancelAnimationFrame(dragFrame);if(!drag)return;
  const d=drag;drag=null;if(!d.on)return;
  d.ghost?.remove();d.b.classList.remove('zok-profile-drag-origin');panel.classList.remove('zok-profile-reordering');
  // Restore normal style and commit DOM order only once at the end.
  if(commit&&d.original.every(n=>n.parentElement===d.grid)){
   for(const node of arrangedNodes(d))d.grid.append(node);
  }
  for(const [node,old] of d.oldOrders){if(old.value)node.style.setProperty('order',old.value,old.priority);else node.style.removeProperty('order')}
  if(commit){persistGrid(d.grid);status.textContent=d.b.title+', posició '+([...d.grid.children].filter(layoutVisible).indexOf(d.b)+1)}
  suppressUntil=Date.now()+850;
  if(dirtyNav&&active){dirtyNav=false;requestAnimationFrame(()=>{if(active&&!drag){rebuildNav();measure()}})}
 }
 panel.addEventListener('touchstart',e=>{if(e.touches.length!==1){endDrag(false);return}const t=e.changedTouches[0];startDrag(targetTile(e),t.clientX,t.clientY,'touch',t.identifier)},{passive:true});
 // Capture on the stable document so events are not lost when the target moves.
 document.addEventListener('touchmove',e=>{if(drag?.kind!=='touch')return;const t=[...e.touches].find(t=>t.identifier===drag.id);if(t)moveDrag(t.clientX,t.clientY,e)},{passive:false,capture:true});
 document.addEventListener('touchend',e=>{if(drag?.kind!=='touch'||![...e.changedTouches].some(t=>t.identifier===drag.id))return;if(drag.on&&e.cancelable)e.preventDefault();endDrag(true)},{passive:false,capture:true});
 document.addEventListener('touchcancel',()=>{if(drag?.kind==='touch')endDrag(false)},{capture:true});
 panel.addEventListener('mousedown',e=>{if(e.button===0&&!e.sourceCapabilities?.firesTouchEvents&&drag?.kind!=='touch')startDrag(targetTile(e),e.clientX,e.clientY,'mouse',0)});
 window.addEventListener('mousemove',e=>{if(drag?.kind==='mouse')moveDrag(e.clientX,e.clientY,e)});
 window.addEventListener('mouseup',()=>{if(drag?.kind==='mouse')endDrag(true)});
 window.addEventListener('blur',()=>endDrag(false));
 panel.addEventListener('contextmenu',e=>{if(targetTile(e))e.preventDefault()});
 panel.addEventListener('dragstart',e=>{if(targetTile(e))e.preventDefault()});
 panel.addEventListener('keydown',e=>{
  const b=targetTile(e);if(!b||!e.altKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();const grid=b.parentElement,original=[...grid.children],list=dragSlots(grid),i=list.indexOf(b);
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-SLOT_COLS,ArrowDown:SLOT_COLS}[e.key];
  const cells=original.filter(layoutVisible),target=cells[cells.indexOf(b)+step],j=list.indexOf(target);
  if(i<0||j<0||i===j)return;
  const visible=new Set(list);moveSlot(list,i,j);let at=0;
  for(const node of original.map(n=>visible.has(n)?list[at++]:n))grid.append(node);
  persistGrid(grid);b.focus({preventScroll:true});status.textContent=b.title+', posició '+(cells.indexOf(target)+1);
 });
 function fitLabels(){
  const short={'Classificacions':'Classif.','Partit amistós':'Amistós','Notificacions':'Notific.','Entrenament':'Entren.','Preferències':'Prefer.','Què és ZonaOK?':'Què és Z.','Guia ràpida':'Guia ràp.','Sant celoni':'Sant cel.'};
  for(const label of panel.querySelectorAll('.zok-profile-tile>.zok-profile-label')){
   if(!label.getClientRects().length)continue;
   const tile=label.parentElement;
   if(!label.dataset.fullLabel){
    const original=label.textContent.trim();
    const lower=original.toLocaleLowerCase('ca');
    const sentence=lower.charAt(0).toLocaleUpperCase('ca')+lower.slice(1);
    label.dataset.fullLabel=sentence.replace(/zonaok/gi,'ZonaOK');
    if(!tile.title)tile.title=original;
    if(!tile.hasAttribute('aria-label'))tile.setAttribute('aria-label',original);
   }
   const full=label.dataset.fullLabel;
   const overflow=()=>label.scrollWidth>label.clientWidth+1||label.scrollHeight>label.clientHeight+1;
   const preferred=Number(panel.dataset.zokLabelSize)||13;
   label.textContent=full;label.style.setProperty('--zok-profile-label-size',preferred+'px');
   for(let size=preferred-1;size>=12&&overflow();size--)label.style.setProperty('--zok-profile-label-size',size+'px');
   if(overflow()&&short[full])label.textContent=short[full];
   if(overflow()){
    let chars=Array.from(full);do{chars.pop();label.textContent=chars.join('').trimEnd()+'.'}while(chars.length>1&&overflow());
   }
  }
 }
 function measure(){
  if(!active||drag?.on)return;
  const vh=Math.min(innerHeight,window.visualViewport?.height||innerHeight);
  const top=Math.max(0,Math.ceil(mast.getBoundingClientRect().bottom));
  panel.style.setProperty('--zok-profile-top',top+'px');
  panel.style.setProperty('--zok-profile-height',Math.max(0,Math.floor(vh-top))+'px');
  // Keep the five-column buttons square. Use available height for the gaps
  // around the gold separators, not to stretch the cards or glyphs.
  panel.classList.remove('zok-profile-condensed','zok-profile-dense');
  const content=panel.querySelector('.zok-profile-content'),grids=[...panel.querySelectorAll('.zok-profile-grid')].filter(g=>g.getClientRects().length);
  const rows=grids.reduce((sum,g)=>sum+Math.ceil([...g.children].filter(b=>b.getClientRects().length).length/5),0);
  if(!content||!rows){fitLabels();return}
  const width=content.clientWidth,wide=Math.max(1,Math.floor((width-16)/5)),min=Math.min(wide,64),baseline=Math.min(wide,76);
  const setSize=size=>{
   const label=Math.max(12,Math.min(18,Math.round(size*.20)));
   const icon=Math.round(Math.max(18,Math.min(76,size*.48,size-Math.ceil(label*2.2)-13)));
   panel.style.setProperty('--zok-profile-tile-height',size+'px','important');
   panel.style.setProperty('--zok-profile-icon',icon+'px','important');
   panel.dataset.zokLabelSize=String(label);
  };
  panel.style.setProperty('--zok-profile-divider-gap','7px');
  setSize(baseline);
  const css=getComputedStyle(panel),avail=panel.clientHeight-(parseFloat(css.paddingTop)||0)-(parseFloat(css.paddingBottom)||0);
  const fixed=content.getBoundingClientRect().height-rows*baseline;
  const size=Math.max(min,Math.min(wide,Math.floor((avail-fixed)/rows)));
  setSize(size);
  const separators=[...content.querySelectorAll(':scope>.zok-profile-group')].filter(e=>e.getClientRects().length).length-1;
  if(separators>0){
   const extra=Math.max(0,Math.floor((avail-content.getBoundingClientRect().height)/(2*separators)));
   panel.style.setProperty('--zok-profile-divider-gap',(7+extra)+'px');
  }
  fitLabels();
 }
 // The local 'admin device' switch is not a permission. Every open checks
 // the real publishing authority, and unauthorized users have no admin tile.
 let codeMenuGeneration=0,adminCodeSection=null;
 function removeAdminCodes(){adminCodeSection?.remove();adminCodeSection=null;}
 async function refreshAdminCodes(){
  const generation=++codeMenuGeneration;removeAdminCodes();
  const origin=location.origin;
  const pages={'https://zonaok.github.io':'https://zonaok.github.io/activate-training-editor.html','https://carlesjfontanillas-beep.github.io':'https://carlesjfontanillas-beep.github.io/ZonaOK/activate-training-editor.html'};
  let key='';try{key=localStorage.getItem('zonaok.training.publisher.v1')||'';}catch{}
  if(!Object.hasOwn(pages,origin)||! /^[A-Za-z0-9_-]{43}$/.test(key))return;
  try{
   const response=await fetch('https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/trainings',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000),headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action:'verify'})});
   const data=response.ok?await response.json():null;
   if(generation!==codeMenuGeneration||!active||!profile.open||localStorage.getItem('zonaok.training.publisher.v1')!==key)return;
   if(!data?.confirmed||data.action!=='verify'||data.role!=='admin'||data.canLinkAdmin!==true)return;
   const grid=panel.querySelector('.zok-profile-agenda .zok-profile-grid');if(!grid)return;
   const b=tile('Codis admin',icons.codisAdmin(),()=>{location.href=pages[origin]});b.dataset.zokShortcut='codisAdmin';
   adminCodeSection=b;grid.append(b);applyAllOrders();measure();
  }catch{/* No verified capability, no tile. */}
 }
 function open(){
  if(active)return;build();rebuildNav();active=true;
  void loadAlerts().then(()=>window.ZonaOKAlerts?.refresh()).catch(()=>{});
  body.classList.add('zok-profile-hub-open');summary.setAttribute('aria-expanded','true');void refreshAdminCodes();
  panel.scrollTop=0;measure();
  const dock=document.querySelector('.zok-bottom-nav,.zok-jp-bottom');
  for(const n of mast.parentElement.children)if(n!==mast&&n!==dock&&!(dock&&n.contains(dock))&&!n.inert){n.inert=true;restored.push(n)}
  if(typeof ResizeObserver==='function'){observer=new ResizeObserver(measure);observer.observe(mast);const nav=document.querySelector('.zok-bottom-nav,.zok-jp-bottom');if(nav)observer.observe(nav)}
  const nav=document.querySelector('.zok-bottom-nav,.zok-jp-bottom');
  if(nav&&typeof MutationObserver==='function'){
   navObserver=new MutationObserver(()=>{if(!active||navFrame)return;if(drag){dirtyNav=true;return;}navFrame=requestAnimationFrame(()=>{navFrame=0;if(active&&!drag){rebuildNav();measure()}else if(drag)dirtyNav=true})});
   navObserver.observe(nav,{childList:true,subtree:true});
  }
  window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);
  panel.querySelector('.zok-profile-tile:not([hidden])')?.focus({preventScroll:true});
 }
 function close(restore=false){
  if(profile.open)profile.open=false;
  if(!active)return;
  active=false;codeMenuGeneration++;removeAdminCodes();endDrag(false);dirtyNav=false;body.classList.remove('zok-profile-hub-open');summary.setAttribute('aria-expanded','false');
  for(const n of restored)n.inert=false;restored=[];
  observer?.disconnect();navObserver?.disconnect();observer=null;navObserver=null;
  if(navFrame)cancelAnimationFrame(navFrame);navFrame=0;
  window.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('resize',measure);
  if(restore)summary.focus({preventScroll:true});
 }
 summary.setAttribute('aria-expanded','false');
 profile.addEventListener('toggle',()=>profile.open?open():close(false));
 // Release the dashboard before opening existing tools so their own focus,
 // dialogs, navigation, and inert state remain authoritative.
 panel.addEventListener('click',event=>{
  if(drag?.on||Date.now()<suppressUntil){event.preventDefault();event.stopImmediatePropagation();return}
  if(active&&event.target.closest('.zok-profile-action'))close(true)
 },true);
 document.addEventListener('click',event=>{if(active&&!profile.contains(event.target))close(false)},true);
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&profile.open){event.preventDefault();close(true)}});
 window.addEventListener('pageshow',()=>{
  const u=new URL(location.href);
  if(u.searchParams.get('zokOpenMenu')==='1'){u.searchParams.delete('zokOpenMenu');history.replaceState(history.state,'',u.href);setTimeout(()=>{profile.open=true},0)}
  else close(false)
 });
})();



(() => {
 'use strict';
 const names={fecapa:'FECAPA',rfep:'RFEP',ws:'World Skate',arc:'ARC'};
 const files={fecapa:'zonaok-circulars.json',rfep:'zonaok-circulars-rfep.json',ws:'zonaok-circulars-ws.json'};
 const key='zok.circulars.seen.v1';
 const preferredKey='zok.circulars.preferred.v1';
 const preferred=new Set();
 const archiveKey='zok.circulars.archived.v1', archived=new Set();
 function reloadArchive(raw){try{const data=JSON.parse(raw||'[]');if(!Array.isArray(data))return;archived.clear();for(const id of data)if(typeof id==='string'&&id.startsWith('doc:'))archived.add(id)}catch{}}
 try{reloadArchive(localStorage.getItem(archiveKey))}catch{}
 // The archive is a local organization preference, not a document deletion.
 const isArchived=(fed,url)=>archived.has(docId(fed,url));
 function reloadPreferred(raw){try{const data=JSON.parse(raw||'[]');if(!Array.isArray(data))return;preferred.clear();for(const id of data)if(typeof id==='string'&&id.startsWith('doc:'))preferred.add(id)}catch{}}
 try{reloadPreferred(localStorage.getItem(preferredKey))}catch{}
 const docId=(fed,url)=>'doc:'+fed+'|'+url;
 // Snapshot of the public default listing as of the initial read-state rollout.
 // New URLs never join the historical baseline. Manual overrides are per device.
 const newestBaseline=["arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/17.12.26-Convocatoria-pre-seleccio-Fem15-1.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/17.12.26-Convocatoria-pre-seleccio-Infantil-1.pdf"];
 const historical=new Set(["fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/Circular08_XVII_Copa-Generalitat-1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.53.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.54.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/10.12.26-Convocatoria-pre-seleccio-Fem15-1.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/10.12.26-Convocatoria-pre-seleccio-Infantil-1.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/3.12.26-Convocatoria-pre-seleccio-Infantil-2.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/3.12.26-Convocatoria-pre-seleccio-Fem15-1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.52.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.52_1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/Circular07_-MercatHivernHP-2026-27.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.50.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.51.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Convocatoria-pre-seleccio-26-de-novembre-FEM-15.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Convocatoria-pre-seleccio-Infantil-26-de-Novembre.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.47_1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.48.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.49.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.46_1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.43.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.44.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.45.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Preseleccio-infantil-19-novembre.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Preseleccio-Fem15-19-novembre.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Preseleccio-Fem15-12-novembre-1.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Preseleccio-infantil-12-novembre-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Comunicat-03_-Copa-Ok-3x3-1.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Calendari-i-Grups-Tarragona-26-27.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Circular_ARC_BCN_2015.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Circular06_-LLIGA-CATALANA-DE-VETERANS-2025-26-1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.42.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.41_1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.40.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/09/CONVOCATORIA-SELECCIO-CATALANA-HP-SUB13.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/08/Circular05_Supercopa.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/08/Comunicat-02_FCP_Implementacio-de-lus-del-casc_Proposta-de-comunicat-normatiu_Temporada-26-27.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.39_1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Circular04_lligacatfemenina2026.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Circular03_lligacatplata2026-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Circular02_hoqueilligacat2026-1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.38.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Comunicat-01-HP_Ampliacio-2CAT.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Cir.37.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Circular01_edatsinscricpcionssorteig-_.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Circular17_ConfirmacioAscDesc-MAS.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Circular18_ConfirmacioAscDesc-FEM.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/PROGRAMA-HORARI-COPA-BARCELONA-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/PROGRAMA-HORARI-COPA-FCP.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Circular15_-Eliminatories-dAscens-de-1CAT-a-NCAT-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Circular16_-Eliminatories-dAscens-Femenines-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/Circular13-_-Campionat-Catalunya-Benjami-3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/Circular14_Finals-Lliga-Catalana-Veterans.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/Comunicat-04_Encreuaments-Copa-Catalana-i-Federacio-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/PROTOCOL-1-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/ANNEX-I_NORMATIVA-DESEMPATS-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/Circular12_-Aclariment-Ascensos-i-Descensos-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PROGRAMA-HORARI-.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/SEUS-.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/03/FORMULARI-SEU-ORGANITZADORA.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/03/SEUS-CAMPIONATS-DATES.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/12/Categoria-PREBENJAMI-i-PB-INICIACIO-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/10/Categoria-BENJAMI.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/10/Categoria-PREBENJAMI.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/10/Categoria-PB-INICIACIO.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/ESPECIFICACIONS-BASES-25-26-v28-8-25.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/06/PROGRAMA-HORARI-COPA-BARCELONA.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/06/PROGRAMA-HORARI-COPA-BCN.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/06/PROGRAMA-HORARI-COPA-FCP.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/Circular-TBCN-05_TERCERA-FASE-BENJAMI-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/05/PROGRAMA-HORARI.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/05/PROTOCOL-TBCN-2025.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/05/ANNEX-I_NORMATIVA-DESEMPATS-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/CONFIRMACIO-SEUS.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/Formulari-Seu-Organitzadora-.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/Seus-Campionats-Dates.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/Sistema-de-Competicio-2024-2025.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/ESPECIFICACIONS-BASES-24-25-v16-8-23_df2_2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/circulartbcn01sistemacompeticio2024-25.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/circularpbdefinitiva.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/basesdecompeticio2024-2025v2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/programa_0.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/programadefinitiu.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocoltbcn2024.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1desempats.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/especificacionsbases23-24v1505.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/basescompeticio2023-24.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/21-22especificacionsbases22-23v3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/basescompeticio2022-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/actualitzacioprotocolscovid-19fcp180122.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/21-22especificacionsbasesfinal2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/basesgralscompeticiohp.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/2020-21especificacionsbaseshp.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/basesgralscompeticiohp1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/baseshpdesembre2019.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/novesnormeshoqueipatins2018.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annexidesempatsarticle234rgc.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/baseshpannex2nou.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/baseshpannex3nou.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annexivtarifesarbitratge.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annexvquotesinscripcions.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annexviformulariseuorganitzadora.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annexviiiusdelcasc.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annexviifullcontrolalineacions.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/BASES-temporada-26-27-ok-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Bases-de-competicio-2026-2027_.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/annex1desempats.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/annex2eliminatoriesdoblepartit.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/annex3eliminatoriespartitunic.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/09/Bases-de-competicio-2025-26.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/09/annex1desempats.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/09/annex2eliminatoriesdoblepartit.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/09/annex3eliminatoriespartitunic.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1desempats-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2eliminatoriesdoblepartit.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3eliminatoriespartitunic.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1desempats-3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2eliminatoriesdoblepartit-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3eliminatoriespartitunic-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1desempats-4.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2eliminatoriesdoblepartit-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3eliminatoriespartitunic-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1desempats-5.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2eliminatoriesdoblepartit-3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3eliminatoriespartitunic-3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1desempats-6.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2eliminatoriesdoblepartit-4.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3eliminatoriespartitunic-4.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex4tarifesarbitratges.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex5quotesinscripcions.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex6formulariseuorganitzadora.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex7fullcontrolalineacions.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/disposiciotransitoria2020-2021usdelcasc.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/BASES-Liga-Nacional-Alevi%CC%81n-FEMENINA-2027.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/BASES-Liga-Nacional-Alevi%CC%81n-MASCULINA-2027.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/CALENDARI_GIRONA_P.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Calendari_Lleida.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Calendari_Catalunya-Nord.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Normativa-ST-Infantils-i-Fem15-2026-1.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/PAUTA-HORARIA-ST-INFANTIL-2026.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/PAUTA-HORARIA-ST-FEM15-2026-1.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/Barcelona-Sud.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Barcelona-Nord.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Seleccio-Territorial-Lleida.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/Seleccio-Territorial-Girona.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/06/Seleccio-Territorial-Girona-fem15.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/Seleccio-Territorial-Tarragona.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/2026-27-FRANGES-HORARIES.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/2026-27-QUOTES-INSCRIPCIONS.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/Programa-horari-fem11-fem17-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PAUTA-HORARIA-CAMPIONATS-CATALUNYA_OLOT_-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PROGRAMA-HORARI-CCAT-I-CE_BLANES-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PAUTA-HORARIA-CAMPIONATS-CATALUNYA_BLANES-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PAUTA-HORARIA-COPA-ELIT_ALEVI-_JUVENIL.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PROGRAMA-HORARI-CCAT-I-CE-_REUS-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PAUTA-HORARIA-CAMPIONATS-CATALUNYA_REUS_.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PAUTA-HORARIA-COPA-ELIT_REUS_.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/CIRCULAR-INFORMATIVA.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/Presentacio_Copa_OK_3x3_2027.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/05/FINALS-COPA-CATALANA-I-COPA-FEDERACIO.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Convocatoria-Preseleccio-FEM15-novembre-FCP.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Convocatoria-Preseleccio-INFANTIL-novembre-FCP.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/09/CONVOCATORIA-SELECCIO-CATALANA-HP-FEMENINA.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/09/CONVOCATORIA-SELECCIO-CATALANA-HP-MASCULINA-2.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/09/CONVOCATORIA-SELECCIO-CATALANA-HP-SUB13-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/Bases_Competicio_Copa_OK_3x3.pdf","ws|https://europe.worldskate.org/wp-content/uploads/RHTC-Disiplinary-Regulation.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/tarifaarbitratge2021-22-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1usdelcascreglamenttecnic.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/tarifaarbitratge2022-23v2-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/09/ESPECIFICACIONS-BASES-26-27-2.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Calendari_ARC_BCN_NiS.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Informacio-Programa-ARC-BCN-Nord-i-Sud-26-27.pdf","ws|https://europe.worldskate.org/wp-content/uploads/Mens_Rankings_Quotas_202627_Season.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/WS%20RHTC%20ArtiIculo%2012.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/CATEGORIA-BENJAMI.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/CATEGORIA-PREBENJAMI.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/11/CATEGORIA-PB-INICIACIO.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/09/CONVOCATORIA-SELECCIO-CATALANA-HP-FEMENINA-Partit-St-Cugat-2.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Seleccio-Catalana-Tordera.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolccathp2018.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1formulariseuorganitzadora-7.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2fullinscripcionsequips.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3protocolcomunicacio-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex4cloendaientregatrofeus-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex5desempatsfaseclassificatoria-5.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolccathp2019.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1formulariseuorganitzadora-6.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2fullinscripcionsnou-3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3protocolcomunicacio.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex4cloendaientregatrofeus-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex5desempatsfaseclassificatoria-4.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolcampionatsifasesfinalshp2020-21.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolcloendacampionatscatalunya2021.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolccathp2022v22.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1formulariseuorganitzadora-5.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2fullinscripcionsnou-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex3protocolcomunicaciocampionatscatalunyahoqueipatins.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex4cloendaientregatrofeus.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex5desempatsfaseclassificatoria-3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolccathp2023v2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1formulariseuorganitzadora-3.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2fullinscripcionsnou.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex5desempatsfaseclassificatoria-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolccathp2023v2-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex1formulariseuorganitzadora-4.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex2fullinscripcionsnou-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex5desempatsfaseclassificatoria-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolccathp2024.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/annex5desempatsfaseclassificatoria.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/PROTOCOL-CCAT-HP-2025-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/04/annex5desempatsfaseclassificatoria.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/PROTOCOL-CCAT-HP-2026-2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/04/annex5desempatsfaseclassificatoria.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolcopeshp2020-21.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolcopeshp2020-21-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/protocolcovid.pdf","arc|https://www.fcpatinatge.cat/wp-content/uploads/2026/10/Proves-BCN-Grups-i-horaris_V2.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/07/RGC_NORMES-HP.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/rgcpublicatel230922.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/reglamentooficialhpworldskateespanol2020-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/rinkhockeyreglamentooficial20212-1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/ws-rhtcreglamentomodificacionesrevfinal.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/reglament23-24fcpcat1.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2025/10/Reglament_25-26_FCP_CAT_WS-1.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/Reglamento-Sistema-Revision-de-Video-HP.pdf","rfep|https://fep.es/administracio/upload/gestio_arxius/RINK-HOCKEY-REGLAMENTO-DE-JUEGO-2027.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/reglasdejuegofirsagost2017.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/adaptacionsreglesdejocfirs201718.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/07/AFILIACIONS-2026_27.pdf","ws|https://europe.worldskate.org/wp-content/uploads/RINK-HOCKEY-OFFICIAL-REGULATION-2021.pdf","fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2024/11/trobadaescolesterritorialgirona2019-2020.pdf","ws|https://europe.worldskate.org/wp-content/uploads/Womens_Mens_Clubs_Competitions_Points_2026.pdf","ws|https://europe.worldskate.org/wp-content/uploads/Womens_Rankings_Quotas_202627_Season.pdf","ws|https://europe.worldskate.org/wp-content/uploads/WSE.000.012026_Mens_WSE_Champions_League.pdf","ws|https://europe.worldskate.org/wp-content/uploads/WSE00012026_Womens_WSE_Champions_League.pdf","ws|https://europe.worldskate.org/wp-content/uploads/20260701_WSE000012026_WSE_Cup-Men_Rulebook.pdf","ws|https://europe.worldskate.org/wp-content/uploads/WSE00012026_WSE_Cup-Women_Rulebook.pdf","ws|https://europe.worldskate.org/wp-content/uploads/WSE.0001.2026_WSE_Trophy_Rulebook.pdf"]);
 const override=id=>'unread:'+id;
 function readId(id){return !seen.has(override(id))&&(seen.has(id)||historical.has(id.slice(4)));}


 const path=window.ZonaOKRoutes?.page||location.pathname.split('/').pop();
 const docLink=s=>{try{const u=new URL(s);return u.protocol==='https:'?u.href:''}catch{return ''}};
 const load=async file=>{const r=await fetch(file,{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json()};
 const seen=new Set();try{const a=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(a))for(const id of a)seen.add(id)}catch{}
 const style=document.createElement('style');style.textContent='.zok-circular-count{display:inline-grid;place-items:center;min-width:1.28rem;height:1.28rem;padding:0 .25rem;border-radius:999px;background:#ffc75a;color:#10273b;font:800 .73rem system-ui;box-sizing:border-box;box-shadow:0 0 0 2px #10273b;pointer-events:none}.zok-circular-count[hidden]{display:none}.zok-profile>summary.zok-circular-trigger{position:relative;overflow:visible}.zok-circular-trigger>.zok-circular-count{position:absolute;top:-.26rem;right:-.26rem;z-index:1}.zok-circular-menu .zok-circular-count{margin-inline-start:auto}.zok-cir-list{display:grid;gap:12px}.zok-cir-list article{background:#173651;border:1px solid #40647d;border-inline-start:4px solid #91d6f1;border-radius:12px;padding:12px;color:#b6d2e5;overflow-wrap:anywhere}.zok-cir-list h2{color:#ffd47c;font-size:1.05rem;margin:.5rem 0}.zok-cir-list a{color:#a7e4ff;float:right;margin-left:.5rem}.zok-cir-tools{display:grid;gap:.45rem;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));margin-bottom:1rem}.zok-cir-tools label{min-width:0}.zok-cir-tools label[hidden]{display:none}.zok-cir-tools select,.zok-cir-tools input{width:100%;min-width:0;box-sizing:border-box}';
 style.textContent+=`#zok-cir-results{gap:7px}
#zok-cir-results .zok-cir-meta{flex-wrap:nowrap}
#zok-cir-results .zok-cir-meta>small{min-width:0;flex:1;overflow-wrap:anywhere}
#zok-cir-results .zok-cir-meta>.zok-cir-source{flex:none}
#zok-cir-results article[data-doc-url]:not([data-unread]){filter:grayscale(.96);opacity:.64;transition:opacity .15s,filter .15s}
#zok-cir-results article[data-doc-url]:not([data-unread]):active{filter:none;opacity:1}
#zok-cir-results article[data-doc-url][data-unread]{filter:none;opacity:1;background:#173651;border-block-color:#40647d;border-inline-end-color:#40647d}
#zok-cir-results article[data-doc-url][data-unread] .zok-cir-open{color:#ffd47c}
#zok-cir-results article[data-doc-url][data-unread] small{color:#b6d2e5}
@media (prefers-reduced-motion:reduce){#zok-cir-results article[data-doc-url]{transition:none!important}}
#zok-cir-results article h2,#zok-cir-results article h2>.zok-cir-open,#zok-cir-detail h2{font-size:16px!important;text-transform:uppercase!important;line-height:1.28!important}
#zok-cir-results article :is(small,.zok-cir-source),#zok-cir-detail :is(header,small,h3,p,dt,dd,li,button,a){font-size:14px!important;text-transform:none!important;line-height:1.25!important}
#zok-cir-results article h2{min-width:0;margin:3px 0 0!important}
#zok-cir-results article h2>.zok-cir-open{white-space:normal!important;overflow-wrap:normal;word-break:normal}
#zok-cir-results .zok-cir-title-row{display:flex;align-items:flex-start;gap:6px;min-width:0}
#zok-cir-results .zok-cir-title-row>h2{flex:1;min-width:0}
#zok-cir-results :is(.zok-cir-state,.zok-cir-star,.zok-cir-archive){position:relative;z-index:2;display:grid;place-items:center;flex:0 0 30px;width:30px;height:30px;min-width:30px;padding:0;border:1px solid transparent;border-radius:7px;background:transparent;color:#75e4a6;cursor:pointer;line-height:1!important;appearance:none}
#zok-cir-results .zok-cir-state{margin-inline-start:auto}
#zok-cir-results [data-unread] .zok-cir-state{color:#fbc252}
#zok-cir-results .zok-cir-star{color:#b6d2e5;font:400 23px/1 system-ui!important}
#zok-cir-results .zok-cir-star[aria-pressed=true]{color:#ffcb6b;border-color:#d6a65270;background:#6c4a1722}
#zok-cir-results :is(.zok-cir-state,.zok-cir-star,.zok-cir-archive):focus-visible,#zok-cir-view-tabs button:focus-visible{outline:2px solid #ffcf73;outline-offset:1px}
#zok-cir-results article[data-preferred]{border-block-color:#b9914d;border-inline-end-color:#b9914d}
#zok-cir-results article[data-preferred]:not([data-unread]){filter:none;opacity:1;background:#273b4a}
#zok-cir-results article[data-preferred]:not([data-unread]) :is(h2,.zok-cir-meta>small,.zok-cir-meta>.zok-cir-source),#zok-cir-results article[data-preferred]:not([data-unread])>small{filter:grayscale(.96);opacity:.64}
#zok-cir-results article[data-preferred]:not([data-unread]):active :is(h2,.zok-cir-meta>small,.zok-cir-meta>.zok-cir-source),#zok-cir-results article[data-preferred]:not([data-unread]):active>small{filter:none;opacity:1}
#zok-cir-view-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:0 0 7px;min-width:0}
#zok-cir-view-tabs button{display:inline-flex;align-items:center;justify-content:center;gap:5px;width:100%;min-width:0;min-height:36px;padding:8px;margin:0;font:inherit;font-size:14px;line-height:1.2;color:#ecf5ff;border:1px solid #52738a;border-radius:9px;background:#173b55;cursor:pointer;white-space:nowrap;box-sizing:border-box}
#zok-cir-view-tabs button[aria-pressed=true]{background:#fbc252;color:#10283c;border-color:#7597b0}
#zok-cir-view-tabs button svg{width:18px;height:18px;flex:none;pointer-events:none}
#zok-cir-detail .zok-cir-detail-actions{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
#zok-cir-detail #zok-cir-detail-preferred[aria-pressed=true]{color:#ffcf73;border-color:#e8bc71;background:#254765}
#zok-cir-results .zok-cir-archive{color:#b6d2e5}
#zok-cir-results article[data-archived] .zok-cir-archive{color:#ffcf73}
#zok-cir-results .zok-cir-archive svg,#zok-cir-detail-archive svg{width:19px;height:19px;flex:none;pointer-events:none}
#zok-cir-detail-archive{gap:6px}


`;
 document.head.append(style);
 const profile=document.querySelector('.zok-profile');
 const old=profile?[...profile.querySelectorAll('a.zok-profile-action')].filter(a=>/circulars-(?:fecapa|rfep|arc|ws)\.html/.test(a.getAttribute('href')||'')):[];
 let menu=old[0], summary=profile?.querySelector('summary'), notes=[];
 // The importer publishes new entries in its own ledger. Acknowledging an
 // import notification is independent of reading, starring or archiving a PDF.
 const importKey='zok.circulars.imports.seen.v1';
 // Ledger snapshot at rollout: these two imports are already historical.
 const importBaseline=new Set([
  'doc:fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/Circular08_XVII_Copa-Generalitat-1.pdf',
  'doc:fecapa|https://www.fcpatinatge.cat/wp-content/uploads/2026/12/Bases_Competicio_Copa_OK_3x3.pdf'
 ]);
 const importSeen=new Set();
 function readImportSeen(raw){try{const ids=JSON.parse(raw||'[]');if(Array.isArray(ids))for(const id of ids)if(typeof id==='string'&&id.startsWith('doc:'))importSeen.add(id)}catch{}}
 try{readImportSeen(localStorage.getItem(importKey))}catch{}
 function currentImportIds(){return new Set(notes.map(n=>{const url=docLink(n.url);return url?docId(n.federation,url):''}).filter(Boolean))}
 function newImportCount(){return [...currentImportIds()].filter(id=>!importBaseline.has(id)&&!importSeen.has(id)).length}
 function acknowledgeImports(){
  if(path!=='circulars.html'||document.visibilityState==='hidden')return;
  try{readImportSeen(localStorage.getItem(importKey))}catch{}
  let changed=false;
  for(const id of currentImportIds())if(!importBaseline.has(id)&&!importSeen.has(id)){importSeen.add(id);changed=true}
  if(changed)try{localStorage.setItem(importKey,JSON.stringify([...importSeen]))}catch{}
 }
 window.addEventListener('storage',e=>{if(e.key===importKey){readImportSeen(e.newValue);paint()}});

 if(menu){const svg=menu.querySelector('svg');menu.replaceChildren(...(svg?[svg]:[]),document.createTextNode('Circulars'));menu.href='circulars.html';menu.title='Circulars';menu.removeAttribute('aria-current');menu.classList.add('zok-circular-menu');for(const a of old.slice(1))a.remove();if(path==='circulars.html')menu.setAttribute('aria-current','page')}
 const badge=owner=>{if(!owner)return null;const el=document.createElement('span');el.className='zok-circular-count';el.hidden=true;el.setAttribute('aria-hidden','true');owner.append(el);return el};
 summary?.classList.add('zok-circular-trigger');
 const fav=profile?.querySelector('a.zok-profile-action[href^="favorits.html"]');
 const newsKey='zok.favorites.new.tournaments-training.v1';
 let favNew=true;try{favNew=localStorage.getItem(newsKey)!=='seen'}catch{}
 const favPage=path==='favorits.html';
 if(favPage&&favNew){
   const groups=document.querySelector('.zok-favorite-group')?.parentElement;
   if(groups){const tip=document.createElement('p');tip.className='zok-fav-news-tip';const strong=document.createElement('strong');strong.textContent='Novetat · ';tip.append(strong,document.createTextNode('Ara també pots seguir torneigs i entrenaments.'));groups.before(tip);favNew=false;try{localStorage.setItem(newsKey,'seen')}catch{}}
 }
 const displayMode=window.matchMedia?.('(display-mode: standalone)');
 const context=()=>navigator.standalone===true||displayMode?.matches?'pwa':'browser';
 const introductions=[['que-es-zonaok.html','Què és ZonaOK?'],['ajuda.html','Guia ràpida']].map(([page,label])=>{
  const link=[...profile?.querySelectorAll('a.zok-profile-action')||[]].find(a=>new URL(a.href,location.href).pathname.split('/').pop()===page);
  return {page,label,link,badge:badge(link)};
 });
 const introSeen=new Set();
 const introKey=item=>'zok.intro.visited.v1.'+context()+'.'+item.page;
 function readIntro(item){const k=introKey(item);if(introSeen.has(k))return true;try{return localStorage.getItem(k)==='seen'}catch{return false}}
 function markIntro(item){const k=introKey(item);introSeen.add(k);try{localStorage.setItem(k,'seen')}catch{}}
 function visitIntro(){const item=introductions.find(item=>item.page===path);if(item)markIntro(item);}
 visitIntro();
 for(const item of introductions)item.link?.addEventListener('click',e=>{if(!e.defaultPrevented){markIntro(item);paint()}});
 displayMode?.addEventListener?.('change',()=>{visitIntro();paint()});
 window.addEventListener('storage',e=>{if(e.key?.startsWith('zok.intro.visited.v1.')){if(e.newValue!=='seen')introSeen.delete(e.key);paint()}});
 window.addEventListener('pageshow',()=>{visitIntro();paint()});
 const summaryBadge=badge(summary),circularBadge=badge(menu),favBadge=badge(fav);
 const clubsNewsKey='zok.clubs.new.directory.v1';
 let clubsSeen=false;try{clubsSeen=localStorage.getItem(clubsNewsKey)==='seen'}catch{}
 function visitClubs(){if(path!=='clubs.html')return;clubsSeen=true;try{localStorage.setItem(clubsNewsKey,'seen')}catch{}}
 function clubDirectoryBadge(){
  const tile=profile?.querySelector('[data-zok-shortcut="clubs"]');
  if(!tile)return;
  let b=tile.querySelector(':scope>.zok-clubs-news-badge');
  if(!b){b=badge(tile);b.classList.add('zok-clubs-news-badge')}
  showBadge(tile,b,+!clubsSeen,'Clubs','1 novetat: directori i mapa de clubs');
 }
 visitClubs();
 window.addEventListener('storage',e=>{if(e.key===clubsNewsKey||e.key===null){try{clubsSeen=localStorage.getItem(clubsNewsKey)==='seen'}catch{}visitClubs();paint()}});
 window.addEventListener('pageshow',()=>{try{clubsSeen=localStorage.getItem(clubsNewsKey)==='seen'}catch{}visitClubs();paint()});
 const alertNewsKey='zok.alerts.new.feature.v1';
 let alertsSeen=false;try{alertsSeen=localStorage.getItem(alertNewsKey)==='seen'}catch{}
 window.addEventListener('zonaok:alerts-opened',()=>{alertsSeen=true;try{localStorage.setItem(alertNewsKey,'seen')}catch{}paint()});
 window.addEventListener('storage',e=>{if(e.key===alertNewsKey||e.key===null){try{alertsSeen=localStorage.getItem(alertNewsKey)==='seen'}catch{}paint()}});
 window.addEventListener('pageshow',()=>{try{alertsSeen=localStorage.getItem(alertNewsKey)==='seen'}catch{}paint()});
 const prefsNewsKey='zok.preferences.new.private-profile.v1';
 let prefsSeen=false;try{prefsSeen=localStorage.getItem(prefsNewsKey)==='seen'}catch{}
 function preferenceBadge(){
  const tile=profile?.querySelector('#zok-planning-prefs,[data-zok-shortcut="preferencies"]');
  if(!tile)return;
  let b=tile.querySelector(':scope>.zok-prefs-news-badge');
  if(!b){b=badge(tile);b.classList.add('zok-prefs-news-badge')}
  showBadge(tile,b,+!prefsSeen,'Preferències','1 novetat: Connectar dispositius');
 }
 window.addEventListener('zonaok:profile-menu-built',()=>{paint()});
 window.addEventListener('zonaok:profile-menu-rebuilt',()=>{paint()});
 window.addEventListener('zonaok:contact-count',paint);
 window.addEventListener('zonaok:alerts-count',paint);
 window.addEventListener('zonaok:preferences-opened',()=>{if(prefsSeen)return;prefsSeen=true;try{localStorage.setItem(prefsNewsKey,'seen')}catch{}paint()});
 window.addEventListener('storage',e=>{if(e.key===prefsNewsKey){prefsSeen=e.newValue==='seen';paint()}});
 window.addEventListener('pageshow',()=>{try{prefsSeen=localStorage.getItem(prefsNewsKey)==='seen'}catch{}paint()});
 favBadge?.classList.add('zok-fav-news-badge');
 style.textContent += '.zok-profile-panel .zok-profile-action>.zok-circular-count{color:#10273b!important;font:800 12px/1 system-ui!important;width:auto!important;flex:0 0 auto!important;margin-inline-start:auto;min-width:20px;height:20px}.zok-fav-news-tip{font-size:13px;line-height:1.35;color:#edf6ff;margin:0 0 7px;padding:7px 10px;border:1px solid #fbc25277;border-radius:8px;background:#102e47}.zok-fav-news-tip strong{color:#fbc252}';
 function showBadge(el,b,n,label,detail){if(!b||!el)return;b.hidden=!n;b.textContent=n>99?'99+':String(n);el.setAttribute('aria-label',n?label+' · '+detail:label)}
 function paint(){
   const n=newImportCount(),f=favNew?2:0;
   const first=introductions.filter(item=>item.link&&!readIntro(item));
   for(const item of introductions)showBadge(item.link,item.badge,+first.includes(item),item.label,'1 pendent de llegir');
   preferenceBadge();clubDirectoryBadge();const contactCount=window.ZonaOKContact?.count?.()||0,contact=profile?.querySelector('[data-zok-shortcut="contacte"]');
   if(contact){let b=contact.querySelector('.zok-contact-count');if(!b){b=badge(contact);b.classList.add('zok-contact-count')}showBadge(contact,b,contactCount,'Contacte',contactCount+' missatges o respostes privades pendents');}
   const alertCount=window.ZonaOKAlerts?.count?.()||0,alertTile=profile?.querySelector('[data-zok-shortcut="alertes"]'),alertBadgeCount=Number(!alertsSeen||alertCount>0);
   const alertDetail=alertCount?alertCount+' alertes noves dels teus favorits':'1 novetat: Alertes';
   if(alertTile){let b=alertTile.querySelector('.zok-alert-count');if(!b){b=badge(alertTile);b.classList.add('zok-alert-count')}showBadge(alertTile,b,alertBadgeCount,'Alertes',alertDetail);}
   const personal=window.ZonaOKMenuNews?.summaryCount?.()||0,base=n+f+first.length+Number(!prefsSeen)+Number(!clubsSeen)+contactCount+alertBadgeCount;
   showBadge(summary,summaryBadge,base+personal,'Menú',[n?n+' circulars noves':'',f?f+' novetats a Favorits':'',personal?personal+' novetats dels teus accessos':'',contactCount?contactCount+' missatges o respostes privades pendents':'',alertBadgeCount?alertDetail:'',!prefsSeen?'1 novetat a Preferències':'',!clubsSeen?'1 novetat a Clubs':'',...first.map(item=>item.label+' pendent de llegir')].filter(Boolean).join(' · '));
   window.ZonaOKMenuNews?.setBaseCount?.(base);
   showBadge(menu,circularBadge,n,'Circulars',n+' circulars noves');
   showBadge(fav,favBadge,f,'Favorits','2 novetats: Torneigs i Entrenaments');
 }
 paint();
 window.addEventListener('zonaok:menu-news-updated',paint);
 window.addEventListener('storage',e=>{if(e.key===newsKey){favNew=e.newValue!=='seen';paint()}});
 window.addEventListener('pageshow',()=>{try{favNew=localStorage.getItem(newsKey)!=='seen';reloadArchive(localStorage.getItem(archiveKey))}catch{}paint()});
 window.addEventListener('storage',e=>{if(e.key===archiveKey||e.key===null){reloadArchive(e.key===null?null:e.newValue);paint()}});
 const isPage=path==='circulars.html';
 const isRead=(fed,url)=>readId(docId(fed,url));
 function setDocRead(z,read){
  const ids=[docId(z.f,z.url),...notes.filter(n=>docLink(n.url)===z.url&&n.federation===z.f).map(n=>n.id)];
  try{for(const id of JSON.parse(localStorage.getItem(key)||'[]'))seen.add(id)}catch{}
  for(const id of ids)read?seen.add(id):seen.delete(id);
  const manual=override(ids[0]);read?seen.delete(manual):seen.add(manual);
  try{localStorage.setItem(key,JSON.stringify([...seen]))}catch{}
  paint();paintReadStates();
 }
 function paintReadStates(){
  if(!isPage)return;
  for(const item of document.querySelectorAll('[data-doc-url][data-doc-fed]')){
   const unread=!isRead(item.dataset.docFed,item.dataset.docUrl);
   item.toggleAttribute('data-unread',unread);
   const state=item.querySelector('.zok-cir-state');if(state){const label=unread?'Marca com a llegida':'Marca com a no llegida';state.setAttribute('aria-label',label);state.title=(unread?'No llegida':'Llegida')+' · '+label.toLocaleLowerCase('ca');}
   const starred=preferred.has(docId(item.dataset.docFed,item.dataset.docUrl));item.toggleAttribute('data-preferred',starred);
   const star=item.querySelector('.zok-cir-star');if(star){star.textContent=starred?'★':'☆';star.setAttribute('aria-pressed',String(starred));const label=starred?'Treu de destacats':'Marca com a destacada';star.setAttribute('aria-label',label);star.title=label;}
  }
 }
 let lastFetch=0;
 async function updates(){if(Date.now()-lastFetch<30000)return;lastFetch=Date.now();try{const d=await load('zonaok-circulars-noves.json');if(d.schema!=='zonaok-circulars-noves-v1'||!Array.isArray(d.items))return;notes=[...new Map(d.items.filter(x=>x&&typeof x.id==='string'&&x.id&&Object.hasOwn(names,x.federation)).map(x=>[x.id,x])).values()];acknowledgeImports();paint();paintReadStates()}catch{}}
 window.addEventListener('pageshow',()=>{acknowledgeImports();paint();updates()});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){acknowledgeImports();paint();updates()}});
 window.addEventListener('storage',e=>{if(e.key!==key)return;try{seen.clear();for(const id of JSON.parse(e.newValue||'[]'))seen.add(id);paint();paintReadStates()}catch{}});
 profile?.addEventListener('toggle',()=>{if(profile.open)updates()});
 if(menu||isPage)updates();
 if(!isPage)return;
 const root=document.querySelector('#zok-cir-results'), status=document.querySelector('#zok-cir-status');
 const fed=document.querySelector('#zok-cir-fed'), area=document.querySelector('#zok-cir-area'), search=document.querySelector('#zok-cir-search'), category=document.querySelector('#zok-cir-category');
 const filterToggle=document.querySelector('#zok-cir-filter-toggle'), filterPanel=document.querySelector('#zok-cir-tools');
 const preferredToggle=document.querySelector('#zok-cir-preferred')||document.createElement('button');
 if(!preferredToggle.id){preferredToggle.id='zok-cir-preferred';preferredToggle.type='button';status.before(preferredToggle);}
 let viewTabs=document.querySelector('#zok-cir-view-tabs');
 if(!viewTabs){viewTabs=document.createElement('div');viewTabs.id='zok-cir-view-tabs';viewTabs.setAttribute('role','group');viewTabs.setAttribute('aria-label','Vistes de circulars');preferredToggle.before(viewTabs);viewTabs.append(preferredToggle);}
 const archivedToggle=document.querySelector('#zok-cir-archived')||document.createElement('button');
 if(!archivedToggle.id){archivedToggle.id='zok-cir-archived';archivedToggle.type='button';viewTabs.append(archivedToggle);}
 let onlyPreferred=false,onlyArchived=false;preferredToggle.setAttribute('aria-pressed','false');archivedToggle.setAttribute('aria-pressed','false');
 const archiveIcon=restore=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v10h16V10M2 5h20v5H2z"/><path d="'+(restore?'M12 17v-6m-3 3 3-3 3 3':'M12 11v6m-3-3 3 3 3-3')+'"/></svg>';
 function paintArchiveButton(button,z,withText=false){
  const restore=isArchived(z.f,z.url), label=restore?'Recupera la circular':'Arxiva la circular';
  button.innerHTML=archiveIcon(restore);if(withText)button.append(document.createTextNode(label));button.title=label;button.setAttribute('aria-label',label);
 }
 function toggleArchive(z){
  try{const saved=localStorage.getItem(archiveKey);if(saved!==null)reloadArchive(saved)}catch{}
  const id=docId(z.f,z.url),restore=archived.has(id);if(restore)archived.delete(id);else archived.add(id);
  try{localStorage.setItem(archiveKey,JSON.stringify([...archived]))}catch{}
  if(detail?.open)detail.close();
  paint();paintPreferred();render();
  if(restore&&onlyArchived)archivedToggle.focus({preventScroll:true});
 }
 window.addEventListener('storage',e=>{if(e.key===archiveKey||e.key===null){paintPreferred();render()}});
 window.addEventListener('pageshow',()=>{paintPreferred();render()});
 function paintPreferred(){
  const activePreferred=[...preferred].filter(id=>!archived.has(id)).length;
  preferredToggle.textContent='★ Destacats'+(activePreferred?' · '+activePreferred:'');
  preferredToggle.setAttribute('aria-pressed',String(onlyPreferred));
  preferredToggle.title=onlyPreferred?'Veure totes les circulars actives':'Mostra només les circulars destacades';
  archivedToggle.innerHTML=archiveIcon(false);archivedToggle.append(document.createTextNode('Arxivats'+(archived.size?' · '+archived.size:'')));
  archivedToggle.setAttribute('aria-pressed',String(onlyArchived));
  archivedToggle.title=onlyArchived?'Veure totes les circulars actives':'Mostra només les circulars arxivades';
  paintReadStates();
  if(activeDoc&&detailPreferred){const selected=preferred.has(docId(activeDoc.f,activeDoc.url));detailPreferred.setAttribute('aria-pressed',String(selected));const label=selected?'Treu de destacades':'Marca com a destacada';detailPreferred.title=label;detailPreferred.setAttribute('aria-label',label);detailPreferred.innerHTML='<svg viewBox="0 0 24 24" fill="'+(selected?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/></svg>';paintArchiveButton(detailArchive,activeDoc);}
 }
 preferredToggle.addEventListener('click',()=>{onlyPreferred=!onlyPreferred;onlyArchived=false;paintPreferred();render()});
 archivedToggle.addEventListener('click',()=>{onlyArchived=!onlyArchived;onlyPreferred=false;paintPreferred();render()});
 function togglePreferred(z){
  try{const saved=localStorage.getItem(preferredKey);if(saved!==null)reloadPreferred(saved)}catch{}
  const id=docId(z.f,z.url),was=preferred.has(id);if(was)preferred.delete(id);else preferred.add(id);
  try{localStorage.setItem(preferredKey,JSON.stringify([...preferred]))}catch{}
  paintPreferred();if(onlyPreferred&&was){render();if(!detail?.open)preferredToggle.focus()}
 }
 window.addEventListener('storage',e=>{if(e.key===preferredKey){reloadPreferred(e.newValue);paintPreferred();if(onlyPreferred)render()}});
 window.addEventListener('pageshow',()=>{try{reloadPreferred(localStorage.getItem(preferredKey))}catch{}paintPreferred();if(onlyPreferred)render()});
 if(filterToggle&&filterPanel){
  filterToggle.hidden=false;
  filterToggle.addEventListener('click',()=>{filterPanel.hidden=!filterPanel.hidden;filterToggle.setAttribute('aria-expanded',String(!filterPanel.hidden));});
 }
 const all=new Map();const loading=new Set(Object.keys(files));const failed=new Set();
 const modeToPicker={all:'all',cat:'fecapa',esp:'rfep',ws:'ws'};
 let pdfCategories={},indexLoading=true;
 load('zonaok-circulars-categories.json').then(d=>{if(d.schema==='zonaok-circulars-categories-v1'&&d.items&&typeof d.items==='object'&&!Array.isArray(d.items))pdfCategories=Object.fromEntries(Object.entries(d.items).map(([url,value])=>[docLink(url),value]).filter(([url])=>url))}).catch(()=>{}).finally(()=>{indexLoading=false;render()});
 const params=new URL(location.href).searchParams, param=params.get('federacio');
 const requestedCategory=params.get('categoria');
 if([...category.options].some(o=>o.value===requestedCategory))category.value=requestedCategory;
 fed.value=Object.hasOwn(names,param)?param:modeToPicker[window.ZonaOKFederacions?.mode]||'all';
 const footer=document.querySelector('#zok-nav-favorites'), nav=document.querySelector('.zok-bottom-nav');
 const prefs=()=>{if(footer)window.ZonaOKSharedNav?.render(footer)};
 prefs();window.ZonaOKSharedNav?.loadLogos(true)?.then(prefs,()=>{});
 for(const event of ['pageshow','zonaok:favorites-updated','zonaok:federacio-dades'])window.addEventListener(event,prefs);
 window.addEventListener('storage',e=>{if(!e.key||e.key==='ZONAOK_FAVORITS_V1')prefs()});
 nav?.addEventListener('click',e=>{if(e.defaultPrevented)return;const b=e.target.closest('button[data-tab],button[data-destination]');if(!b)return;const dest=b.dataset.destination||b.dataset.tab;if(dest)location.href='index.html?tab='+encodeURIComponent(dest)});
 window.addEventListener('zonaok:federacio-canvi',e=>{fed.value=modeToPicker[e.detail]||'all';fed.dispatchEvent(new Event('change'))});
 let arcExtra=new Map();
 load('zonaok-arc-sessions.json').then(data=>{
  if(!Array.isArray(data))return;
  for(const z of data){
   const url=docLink(z?.url);if(!url)continue;
   if(!arcExtra.has(url))arcExtra.set(url,{cats:new Set(),areas:new Set()});
   const x=arcExtra.get(url);if(z.category)x.cats.add(z.category);if(z.area)x.areas.add(z.area);if(/^\d{4}-\d{2}-\d{2}$/.test(z.date||'')&&z.date>(x.lastDate||''))x.lastDate=z.date;
  }
  render();
 }).catch(()=>{});
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const sentenceText=value=>String(value||'').split(' · ').map(part=>{
  const letters=part.match(/\p{L}/gu)||[];if(letters.length<2||part!==part.toLocaleUpperCase('ca'))return part;
  const acronyms=/\b(?:ARC|FECAPA|RFEP|WSE|WS|HC|HE|HP|SEK|OK|PDF|FCP|CCAT|CE|CP|BCN|FEM\d+|U\d+|[IVXLCDM]{2,})\b/g;
  const saved=[...part.matchAll(acronyms)].map(m=>[m.index,m[0]]);let result=part.toLocaleLowerCase('ca');
  for(const [index,word] of saved)result=result.slice(0,index)+word+result.slice(index+word.length);
  result=result.replace(/\b(catalunya|barcelona|girona|lleida|tarragona|torrelavit|reus|blanes|olot)\b/gi,m=>m[0].toLocaleUpperCase('ca')+m.slice(1).toLocaleLowerCase('ca'));
  return result.replace(/\p{L}/u,c=>c.toLocaleUpperCase('ca'));
 }).join(' · ');
 const tag=(n,t)=>{const e=document.createElement(n);if(t)e.textContent=t;return e};
 const detail=document.querySelector('#zok-cir-detail');
 const detailMeta=document.querySelector('#zok-cir-detail-meta'), detailTitle=document.querySelector('#zok-cir-detail-title');
 const detailSummary=document.querySelector('#zok-cir-detail-summary'), detailSource=document.querySelector('#zok-cir-detail-source');
 let activeDoc;
 const detailPreferred=document.querySelector('#zok-cir-detail-preferred')||document.createElement('button');
 if(!detailPreferred.id){detailPreferred.id='zok-cir-detail-preferred';detailPreferred.type='button';document.querySelector('#zok-cir-unread')?.after(detailPreferred)}
 detailPreferred.addEventListener('click',()=>{if(activeDoc)togglePreferred(activeDoc)});
 const detailArchive=document.querySelector('#zok-cir-detail-archive')||document.createElement('button');
 if(!detailArchive.id){detailArchive.id='zok-cir-detail-archive';detailArchive.type='button';detailPreferred.after(detailArchive)}
 detailArchive.addEventListener('click',()=>{if(activeDoc)toggleArchive(activeDoc)});
 paintPreferred();
 document.querySelector('#zok-cir-unread')?.addEventListener('click',()=>{if(activeDoc){setDocRead(activeDoc,false);detail.close();}});
 const older=(date,arc)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return false;
  if(arc)return date<new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const stamp=Date.parse(date+'T12:00:00Z');return Number.isFinite(stamp)&&Date.now()-stamp>30*86400000;
 };

 const summaries=new Map();
 function renderSummary(){
  if(!activeDoc)return;
  const summary=summaries.get(activeDoc.url);
  detailSummary.replaceChildren();
  if(!summary){detailSummary.append(tag('p','Encara no hi ha cap resum verificat. Pots consultar el document oficial.'));return;}
  if(typeof summary.intro==='string'&&summary.intro)detailSummary.append(tag('p',sentenceText(summary.intro)));
  const facts=(Array.isArray(summary.facts)?summary.facts:[]).filter(f=>typeof f?.label==='string'&&typeof f?.value==='string'&&f.label&&f.value);
  if(facts.length){const dl=tag('dl');dl.className='zok-cir-facts';for(const f of facts){const cell=tag('div');cell.append(tag('dt',sentenceText(f.label)),tag('dd',sentenceText(f.value)));dl.append(cell)}detailSummary.append(dl)}
  const points=(Array.isArray(summary.points)?summary.points:[]).filter(p=>typeof p==='string'&&p);
  if(points.length){const box=tag('section');box.className='zok-cir-points';const ul=tag('ul');for(const point of points)ul.append(tag('li',sentenceText(point)));box.append(tag('h3','Punts clau'),ul);detailSummary.append(box)}
 }
 load('zonaok-circulars-resums.json').then(d=>{
  if(d.schema!=='zonaok-circulars-resums-v1'||!Array.isArray(d.items))return;
  for(const z of d.items){const url=docLink(z?.url);if(url&&(z.intro||z.facts?.length||z.points?.length))summaries.set(url,z)}
  if(detail?.open)renderSummary();
  if(category.value!=='all'||search.value.trim())render();
 }).catch(()=>{});
 function showDetail(z,meta){
  if(!detail?.showModal){location.href=z.url;return}
  activeDoc=z;detailTitle.textContent=z.title||z.label||'Document oficial';detailMeta.textContent=sentenceText(meta);detailSource.href=z.url;paintPreferred();
  renderSummary();if(!detail.open)detail.showModal();setDocRead(z,true);
 }
 const categoryPatterns=[
  ['escoleta',/\b(?:escoletes?|escuelitas?|iniciacio(?:n)?)\b/],
  ['prebenjami',/\bpre[\s-]*benjami(?:n|ns|nes|s)?\b/],
  ['benjami',/\bbenjamin(?:es|s)?\b|\bbenjami(?:ns|s)?\b/],
  ['alevi',/\balevi(?:n|ns|nes|s)?\b/],
  ['infantil',/\binfantil(?:s|es)?\b/],['juvenil',/\bjuvenil(?:s|es)?\b/],
  ['junior',/\bjunior(?:s|es)?\b/],['minifem',/\bmini[\s-]*fem(?:eni|enino)?\b/],
  ['senior',/\bsenior(?:s|es)?\b/],['veterans',/\bveteran(?:s|os|as|es)?\b/]
 ];
 for(const age of [11,13,15,17])categoryPatterns.push(['fem'+age,new RegExp('\\b(?:fem(?:eni|enina)?\\s*\\.?\\s*[-–]?\\s*(?:u|sub\\s*[-–]?)?\\s*'+age+'|'+age+'\\s*fem(?:eni|enina)?)\\b')]);
 for(const age of [11,13,15,17,19,20,23])categoryPatterns.push(['u'+age,new RegExp('\\b(?:under|sub|u|s)\\s*[-–]?\\s*'+age+'\\b')]);
 const selectedCategoryNames=Object.fromEntries([...category.options].map(o=>[o.value,o.textContent]));
 const cleanCategoryText=s=>norm(s).replace(/[_\s]+/g,' ').replace(/\u00ad/g,'').trim();
 function textCategories(text){
  const evidence=cleanCategoryText(text);
  const hits=new Set(categoryPatterns.filter(([,pattern])=>pattern.test(evidence)).map(([k])=>k));
  // A spaced or hyphenated Prebenjamí is not a Benjamí mention.
  if(hits.has('prebenjami')&&!categoryPatterns[2][1].test(evidence.replace(/\bpre[\s-]*benjami(?:n|ns|nes|s)?\b/g,'')))hits.delete('benjami');
  return hits;
 }
 function metadata(z,includeHeading=true){
  const summary=summaries.get(z.url);
  const own=Array.isArray(z.categories)?z.categories:[z.category];
  return [...own,includeHeading?z.title:'',z.label,z.description,summary?.title,summary?.intro,
   ...(Array.isArray(summary?.points)?summary.points:[]),
   ...(Array.isArray(summary?.facts)?summary.facts.map(f=>f?.value):[])].filter(Boolean).join(' ');
 }
 function tagsFor(z,text){
  const specific=z.f==='arc'?metadata(z,false):text;
  const tags=textCategories(specific);
  const indexed=pdfCategories[z.url]?.categories;
  if(Array.isArray(indexed))for(const code of indexed)if(Object.hasOwn(selectedCategoryNames,code))tags.add(code);
  if(z.f==='arc'&&!tags.size)for(const tag of textCategories(text))tags.add(tag);
  if(z.appliesToAllCategories===true||/\b(?:totes les categories|todas las categorias|all age categories|all categories)\b/.test(cleanCategoryText(specific)))tags.add('all');
  return tags;
 }
 function categoryQuery(query){
  const candidate=query.replace(/^(?:categoria|categories|categorias)(?:\s+de)?\s+/,'');
  for(const [code,pattern] of categoryPatterns){
   const match=candidate.match(pattern);
   if(match?.[0]===candidate)return code;
  }
  return '';
 }
 const sourceShort={fecapa:'HC · FECAPA',rfep:'HE · RFEP',ws:'WS · World Skate',arc:'ARC'};
 function topDates(){
  const rows=[];
  for(const [f,d] of all)for(const [id,sec] of Object.entries(d.sections||{})){
   for(const z of Array.isArray(sec.docs)?sec.docs:[]){const url=docLink(z.url);if(url)rows.push({...z,url,f:f==='fecapa'&&id==='calendari'?'arc':f});}
  }
  rows.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''),'ca')||String(a.title).localeCompare(String(b.title),'ca'));
  return new Set([...new Set(rows.map(z=>z.f+'|'+z.url))].slice(0,2));
 }
 function cardCopy(z,date){
  const title=String(z.title||z.label||'Document oficial');
  const label=String(z.label||'');
  const dropDate=t=>t.replace(/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s*[-–·:]\s*/,'').trim();
  const dropPrefix=t=>t.replace(/^(?:CIRCULAR|CIR\.|COMUNICAT|NOTA INFORMATIVA)\s*\d+(?:\/\d+)?\s*[.:–-]\s*/i,'').trim();
  if(z.f==='arc'&&/pre\s*selecci[oó]/i.test(title)&&z.category){
   const category=String(z.category).replace(/^FEM\s*(\d+)/i,'Fem$1');
   const hours=label.match(/\b\d{1,2}:\d{2}\s*h?\s*(?:a|–|-)\s*\d{1,2}:\d{2}\s*h?/i)?.[0];
   const place=label.match(/SEK CATALUNYA|PLA DEL PENED[EÈ]S|SANT JORDI DESVALLS|VILA[- ]SANA|TORRELAVIT/i)?.[0];
   return {title:'Preselecció '+category,sub:[hours,place].filter(Boolean).join(' · ')};
  }
  const compact=dropPrefix(dropDate(title))||title;
  let sub=label;
  // Suppress reference-only captions; keep informative category, location and document variants.
  if(norm(label)===norm(title)||norm(label)===norm(compact)||/^(?:CIRCULAR|CIR\.|COMUNICAT|NOTA INFORMATIVA)\s*\d+(?:\/\d+)?(?:\s*\(?\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\)?)?$/i.test(label.trim()))sub='';
  if(date)sub=sub.replace(/\s*\(?\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\)?\s*/g,' ').trim();
  return {title:compact,sub};
 }
 function render(){
  const family=fed.value, query=cleanCategoryText(search.value), queryCategory=categoryQuery(query);
  area.disabled=family!=='fecapa'&&family!=='all';
  const scope=area.disabled?'all':area.value;
  const specificArea=scope!=='all';
  fed.closest('.zok-cir-tools').dataset.selectedFed=family;
  root.replaceChildren();
  let rows=[];
  for(const [f,d] of all){
   if(!specificArea&&f==='fecapa'&&(family==='arc'||family==='all')){
    const arcDocs=Array.isArray(d.sections?.calendari?.docs)?d.sections.calendari.docs:[],arcUrls=new Set();
    for(const z of arcDocs){
     const url=docLink(z.url);if(!url)continue;arcUrls.add(url);
     rows.push({...z,f:'arc',url,ageDate:arcExtra.get(url)?.lastDate||z.date,categories:[...(Array.isArray(z.categories)?z.categories:[z.category]),...(arcExtra.get(url)?.cats||[])],s:z.territorial?'Territorials':'Convocatòries'});
    }
    for(const [url,{cats,areas,lastDate}] of arcExtra)if(!arcUrls.has(url)){
     arcUrls.add(url);
     rows.push({f:'arc',url,title:'Tecnificació ARC · '+[...areas].join(' i '),s:[...areas].join(' · '),categories:[...cats],ageDate:lastDate,label:[...cats].join(' · ')});
    }
    for(const z of Array.isArray(d.sessions)?d.sessions:[]){const url=docLink(z.url);if(url&&!arcUrls.has(url)){arcUrls.add(url);rows.push({f:'arc',url,title:[z.title,z.category].filter(Boolean).join(' · '),category:z.category,date:z.date,s:z.area||'Catalunya',label:[z.start,z.end,z.place].filter(Boolean).join(' · ')})}}

   }
   if(family!=='all'&&family!==f||specificArea&&f!=='fecapa')continue;
   for(const [id,sec] of Object.entries(d.sections||{})){
    if(f==='fecapa'&&(id==='calendari'||specificArea&&scope!==id))continue;
    for(const z of Array.isArray(sec.docs)?sec.docs:[]){const url=docLink(z.url);if(url)rows.push({...z,f,url,s:sec.title||''})}
   }
  }
  const hasCategoryFilter=category.value!=='all'||!!queryCategory;
  const limited=hasCategoryFilter?new Set(rows.filter(z=>!['text','ocr'].includes(pdfCategories[z.url]?.coverage)).map(z=>z.url)).size:0;
  if(hasCategoryFilter||query)rows=rows.filter(z=>{
   const text=metadata(z),codes=tagsFor(z,text);
   const matches=code=>codes.has(code)||codes.has('all');
   if(category.value!=='all'&&!matches(category.value))return false;
   if(queryCategory)return matches(queryCategory);
   const searchable=cleanCategoryText([text,z.s,names[z.f],...[...codes].map(k=>selectedCategoryNames[k])].join(' '));
   return !query||query.split(/\s+/).every(word=>searchable.includes(word));
  });
  rows=rows.filter(z=>onlyArchived?isArchived(z.f,z.url):!isArchived(z.f,z.url));
  if(onlyPreferred)rows=rows.filter(z=>preferred.has(docId(z.f,z.url)));
  rows.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''),'ca')||String(a.title).localeCompare(String(b.title),'ca'));
  const unique=new Set(),top=loading.size?new Set(newestBaseline):topDates();
  let activeCount=0;
  for(const z of rows){
   const sig=z.f+'|'+z.url+'|'+(z.f==='arc'?z.date+'|'+z.label:'');if(unique.has(sig))continue;unique.add(sig);
   const item=tag('article');const identity=z.f+'|'+z.url;item.toggleAttribute('data-old',historical.has(identity)||newestBaseline.includes(identity)&&!top.has(identity));item.dataset.docFed=z.f;item.dataset.docUrl=z.url;
   const date=z.date&&/^\d{4}-\d{2}-\d{2}$/.test(z.date)?new Date(z.date+'T12:00:00Z').toLocaleDateString('ca-ES',{dateStyle:'long',timeZone:'UTC'}):'';
   const meta=[names[z.f],z.s,date].filter(Boolean).join(' · ');
   const copy=cardCopy(z,date);const title=tag('h2'),summary=tag('button',copy.title);
   summary.type='button';summary.className='zok-cir-open';summary.setAttribute('aria-haspopup','dialog');
   summary.addEventListener('click',()=>showDetail(z,meta));title.append(summary);
   item.dataset.circularSummary='';
   item.addEventListener('click',e=>{if(!e.target.closest('button'))showDetail(z,meta)});
   const metaRow=tag('div');metaRow.className='zok-cir-meta';const pill=tag('span',sourceShort[z.f]||names[z.f]);pill.className='zok-cir-source';
   const state=tag('button');state.type='button';state.className='zok-cir-state';state.addEventListener('click',e=>{e.stopPropagation();setDocRead(z,!isRead(z.f,z.url))});metaRow.append(pill,tag('small',sentenceText([z.s,date].filter(Boolean).join(' · '))),state);
   const titleRow=tag('div');titleRow.className='zok-cir-title-row';
   const star=tag('button');star.type='button';star.className='zok-cir-star';star.addEventListener('click',e=>{e.stopPropagation();togglePreferred(z)});
   const archiveButton=tag('button');archiveButton.type='button';archiveButton.className='zok-cir-archive';paintArchiveButton(archiveButton,z);archiveButton.addEventListener('click',e=>{e.stopPropagation();toggleArchive(z)});
   titleRow.append(title,star,archiveButton);item.append(metaRow,titleRow);
   if(copy.sub)item.append(tag('small',sentenceText(copy.sub)));
   if(isArchived(z.f,z.url))item.dataset.archived='';
   root.append(item);activeCount++;
  }
  const sources=specificArea?['fecapa']:family==='all'?Object.keys(files):[family==='arc'?'fecapa':family];
  const errors=sources.filter(f=>failed.has(f)).map(f=>names[f]);
  const pending=sources.some(f=>loading.has(f))||hasCategoryFilter&&indexLoading;
  status.textContent=[pending?'Carregant les circulars…':'',errors.length?'Ara mateix no es poden carregar: '+errors.join(', ')+'.':'',!activeCount&&!pending&&!errors.length?(onlyArchived?'No hi ha circulars arxivades amb aquests filtres.':onlyPreferred?'No hi ha circulars destacades actives amb aquests filtres.':'No hi ha circulars actives amb aquests filtres.'):'',hasCategoryFilter&&!pending&&limited?'Alguns PDF només es poden cercar pel títol o el resum.':''].filter(Boolean).join(' ');
  paintReadStates();
 }
 for(const field of [fed,area,category,search])field.addEventListener(field===search?'input':'change',()=>{if(field===fed||field===category){const u=new URL(location.href);if(fed.value==='all')u.searchParams.delete('federacio');else u.searchParams.set('federacio',fed.value);if(category.value==='all')u.searchParams.delete('categoria');else u.searchParams.set('categoria',category.value);history.replaceState(null,'',u)}render()});
 for(const [f,file] of Object.entries(files))load(file).then(d=>{all.set(f,d);for(const [id,sec] of Object.entries(d.sections||{}))for(const z of Array.isArray(sec.docs)?sec.docs:[]){const url=docLink(z.url);if(url&&z.historical===true)historical.add((f==='fecapa'&&id==='calendari'?'arc':f)+'|'+url)}}).catch(()=>failed.add(f)).finally(()=>{loading.delete(f);render()});
 render();
})();
