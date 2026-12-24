(() => {
 'use strict';
 const doc=document,body=doc.body,F=()=>window.ZonaOKFederacions;
 const make=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const btn=(text,action,cls)=>{const b=make('button',cls,text);b.type='button';b.onclick=action;return b};
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').replace(/\bFASE\s*(\d+)\b/g,'FASE $1').trim();
 const shortId=id=>String(id||'').replace(/^(HC|HE|WS):/,'').split(':')[0];
 const fedCode=r=>F()?.federationCode(r)||r.federation||'HC';
 const modes={Totes:'all',HC:'cat',HE:'esp',WS:'ws'},codes={all:'Totes',cat:'HC',esp:'HE',ws:'WS'},labels={HC:'HOQUEI CATALÀ',HE:'HOQUEI ESTATAL',WS:'WORLD SKATE EUROPE'};
 const dateOrder=r=>String(r.iso||'9999')+'T'+String(r.time||'99:99');
 const roundText=r=>String(r.round||'').trim();
 const roundNumber=r=>{const x=roundText(r).match(/^(?:(?:JORNADA|ROUND|FASE)\s*)?(\d+)$/i);return x?Number(x[1]):Infinity};
 const roundKey=r=>roundNumber(r)!==Infinity?'n:'+roundNumber(r):roundText(r)?'s:'+norm(roundText(r)):'unknown';
 const roundLabel=r=>roundNumber(r)!==Infinity?'JORNADA '+roundNumber(r):roundText(r)?roundText(r).toLocaleUpperCase('ca'):'JORNADA NO INFORMADA';
 const weekendStart=iso=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso||'')))return '';
  const d=new Date(iso+'T12:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==iso)return '';
  const day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()+5-day);return d.toISOString().slice(0,10);
 };
 const weekendTitle=key=>{
  if(!key)return 'DATA PENDENT';
  const sat=new Date(key+'T12:00:00Z'),sun=new Date(sat);sun.setUTCDate(sun.getUTCDate()+1);
  const fmt=d=>d.toLocaleDateString('ca-ES',{day:'numeric',month:'long',timeZone:'UTC'});
  const dates=sat.getUTCMonth()===sun.getUTCMonth()?sat.getUTCDate()+'–'+fmt(sun):fmt(sat)+' – '+fmt(sun);
  return 'JORNADA · '+dates.toLocaleUpperCase('ca');
 };
 const age=s=>{const n=norm(s);
  if(/\b(ESCOLETA|INICIACIO|PB INICIACIO|PREBENJAMI|MINIFEM)\b/.test(n))return 0;
  if(/\bBENJAMI\b/.test(n))return 1;
  if(/\b(ALEVI|FEM 11|U 11|U11|SUB 11)\b/.test(n))return 2;
  if(/\b(INFANTIL|FEM 13|U 13|U13|SUB 13)\b/.test(n))return 3;
  if(/\b(JUVENIL|FEM 15|U 15|U15|SUB 15|FEM 17|U 17|U17|SUB 17)\b/.test(n))return 4;
  if(/\b(JUNIOR|FEM 19|U 19|U19|SUB 19|U 23|U23|SUB 23)\b/.test(n))return 5;
  if(/\b(VETERANS?|LCV|MASTERS?|MASTER)\b/.test(n))return 8;
  return 7;
 };
 const compare=(a,b)=>age(a.name)-age(b.name)||a.name.localeCompare(b.name,'ca',{numeric:true,sensitivity:'base'})||a.id.localeCompare(b.id,'ca',{numeric:true});
 // Match Favorits' own categoryFamily/categoryKey exactly. The stored
 // preferences are the existing categories (exact group) / competitions
 // (whole family) fields, with no second preference database.
 const FAVORITES='ZONAOK_FAVORITS_V1';
 const clean=v=>String(v??'').trim().replace(/\s+/g,' ');
 const familyName=value=>clean(value)
   .replace(/\s+(?:GRUP|GRUPO)\s+[A-Z0-9]+$/i,'')
   .replace(/\b(OR|PLATA|BRONZE|BRONCE)\s+\d+$/i,'$1')
   .replace(/\b(PB[- ]INICIACI[ÓO]|PREBENJAM[IÍ]|BENJAM[IÍ])\s+\d+$/i,'$1')
   .replace(/\bFASE\s*(\d+)\b/gi,'FASE $1').trim();
 const selectedPrefs=()=>{
  try{const x=JSON.parse(localStorage.getItem(FAVORITES)||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}catch{return null}
 };
 const values=(p,k)=>Array.isArray(p?.[k])?p[k]:[];
 const markedKeys=p=>new Set([...values(p,'categories'),...values(p,'competitions')].map(norm));
 function groupFamilies(items){
  const families=new Map();
  for(const g of items){
   const label=familyName(g.name),key=norm(label),id=g.fed+'|'+key;
   if(!families.has(id))families.set(id,{id,fed:g.fed,key,label,groups:[]});
   families.get(id).groups.push(g);
  }
  return [...families.values()].sort((a,b)=>age(a.label)-age(b.label)||a.label.localeCompare(b.label,'ca',{numeric:true,sensitivity:'base'}));
 }
 // Visual age and level groups do not create or alter any league IDs or favorite keys.
 function ageBucket(value){
  const n=norm(value),f=n.match(/\bFEM\s*(11|13|15|17|19)\b/),u=n.match(/\b(?:U|SUB)\s*(11|13|15|17|19|23)\b/);
  if(/\b(?:ESCOLETA|INICIACIO|PB INICIACIO)\b/.test(n))return ['Iniciació',0];
  if(/\bPREBENJAMI\b/.test(n))return ['Prebenjamí',1];
  if(/\bMINIFEM\b/.test(n))return ['Minifem',2];
  if(/\bBENJAMI\b/.test(n))return ['Benjamí',3];
  if(/\bALEVI\b/.test(n))return ['Aleví',4];
  if(f)return ['Fem '+f[1],4+(Number(f[1])-11)+1];
  if(/\bINFANTIL\b/.test(n))return ['Infantil',6];
  if(/\bJUVENIL\b/.test(n))return ['Juvenil',8];
  if(/\bJUNIOR\b/.test(n))return ['Júnior',12];
  if(u)return ['Sub '+u[1],4+(Number(u[1])-11)+2];
  if(/\b(VETERANS?|LCV|MASTERS?|MASTER)\b/.test(n))return ['Veterans',22];
  if(/\b(?:YOUTH|GOLDEN CAT|FASE DE GRUPS|FASES FINALS|COPA|SUPERCOPA)\b/.test(n))return ['Altres competicions',21];
  return ['Sènior',20];
 }
 function tierBucket(label,value){
  if(['Sènior','Veterans','Altres competicions','Iniciació','Minifem'].includes(label))return null;
  const n=norm(value);
  let tier='',order=0;
  if(/\bPLATA BRONZE\b|\bPLATA BRONCE\b/.test(n)){tier='Plata-bronze';order=2}
  else if(/\bOR\b/.test(n)){tier='Or';order=0}
  else if(/\bPLATA\b/.test(n)){tier='Plata';order=1}
  else if(/\b(?:BRONZE|BRONCE)\b/.test(n)){tier='Bronze';order=3}
  return tier?[label+' '+tier,order]:null;
 }
 function snapCategory(section){
  if(!section?.isConnected||!list||!active()||state!=='list')return;
  list.querySelector('.zok-lligues-snap-space')?.remove();
  const top=Math.max(0,Math.round(list.scrollTop+section.getBoundingClientRect().top-list.getBoundingClientRect().top));
  const missing=top-(list.scrollHeight-list.clientHeight);
  if(missing>0){const spacer=make('div','zok-lligues-snap-space');spacer.style.height=Math.ceil(missing+1)+'px';spacer.setAttribute('aria-hidden','true');list.append(spacer)}
  list.scrollTo({top,behavior:'instant'});
 }
 function visualFold(label,id,kind,children){
  const section=make('section','zok-lligues-visual-fold zok-lligues-'+kind);section.dataset.visualKind=kind;section.dataset.visualKey=norm(label);
  const title=make('span','zok-lligues-visual-label',label.toLocaleUpperCase('ca')),arrow=make('span','zok-lligues-fold-arrow','⌄');
  arrow.setAttribute('aria-hidden','true');
  const toggle=btn('',()=>{},'zok-lligues-visual-toggle');toggle.append(title,arrow);
  const content=make('div','zok-lligues-visual-content');content.append(...children);section.append(toggle,content);
  const paint=()=>{const opened=expandedFamilies.has(id);content.hidden=!opened;toggle.setAttribute('aria-expanded',String(opened));toggle.setAttribute('aria-label',(opened?'Tanca ':'Obre ')+label);arrow.textContent=opened?'⌃':'⌄';section.classList.toggle('zok-lligues-visual-expanded',opened)};
  toggle.onclick=()=>{const opening=!expandedFamilies.has(id);if(opening)expandedFamilies.add(id);else expandedFamilies.delete(id);paint();if(opening)snapCategory(section);else{list.querySelector('.zok-lligues-snap-space')?.remove()}};
  paint();return section;
 }
 function groupedAge(families,keys,fed){
  const buckets=new Map();
  for(const [family,items] of families){const [label,rank]=ageBucket(family.label);if(!buckets.has(label))buckets.set(label,{label,rank,families:[]});buckets.get(label).families.push([family,items])}
  const out=[];
  for(const box of [...buckets.values()].sort((a,b)=>a.rank-b.rank||a.label.localeCompare(b.label,'ca'))){
   const parts=new Map(),plain=[];
   for(const [family,items] of box.families){const tier=tierBucket(box.label,family.label);if(!tier){plain.push(familySection(family,items,keys,false));continue}
    const [label,rank]=tier;if(!parts.has(label))parts.set(label,{label,rank,entries:[]});parts.get(label).entries.push([family,items]);
   }
   const children=[];
   for(const tier of [...parts.values()].sort((a,b)=>a.rank-b.rank)){
    const nodes=tier.entries.map(([family,items])=>familySection(family,items,keys,false));
    if(nodes.length===1&&norm(tier.entries[0][0].label)===norm(tier.label))children.push(nodes[0]);
    else children.push(visualFold(tier.label,'tier|'+fed+'|'+norm(tier.label),'tier',nodes));
   }
   children.push(...plain);
   out.push(visualFold(box.label,'age|'+fed+'|'+norm(box.label),'age',children));
  }
  return out;
 }
 function exactFavoriteRows(family,items,keys){
  if(keys.has(family.key))return [familySection(family,items,keys,true)];
  return items.map(g=>{
   const section=make('section','zok-lligues-family zok-lligues-favorite-exact');section.dataset.familyKey=family.key;section.dataset.fed=family.fed;section.append(leagueRow(family,g,keys,false));return section;
  });
 }
 function toggleFavorite(family,g=null){
  const p=selectedPrefs();if(!p){list.prepend(make('p','zok-lligues-notice','No s’han pogut llegir els Favorits.'));return}
  const keys=markedKeys(p),key=g?norm(g.name):family.key,whole=keys.has(family.key);
  let cats=values(p,'categories').slice(),comps=values(p,'competitions').slice();
  const remove=key=>{cats=cats.filter(v=>norm(v)!==key);comps=comps.filter(v=>norm(v)!==key)};
  if(!g){remove(key);if(!whole)comps.push(family.label)}
  else if(whole&&!family.groups.some(x=>norm(x.name)===family.key)){
   // A parent implies its subgroups; removing one child must not unfollow
   // the others. Convert the family to exact sibling group selections.
   remove(family.key);remove(key);
   for(const sibling of family.groups)if(sibling.id!==g.id&&!cats.some(v=>norm(v)===norm(sibling.name))&&!comps.some(v=>norm(v)===norm(sibling.name)))cats.push(sibling.name);
  }else{
   // Native independent marks for an exact group. A catalog sometimes
   // contains both a same-name actual league and its groups; retain that
   // family mark rather than accidentally deleting the real parent league.
   const was=keys.has(key);remove(key);if(!was)cats.push(g.name);
  }
  try{
   const next=JSON.stringify({...p,categories:cats,competitions:comps});
   localStorage.setItem(FAVORITES,next);if(localStorage.getItem(FAVORITES)!==next)throw Error('Favorits');
   const position=list.scrollTop;
   window.dispatchEvent(new CustomEvent('zonaok:favorites-updated'));
   // The listener rebuilds from the shared state: keep focus on the same
   // record even if it moved between Favorits and the regular list.
   requestAnimationFrame(()=>{
    const target=[...list.querySelectorAll('.zok-lligues-star')].find(x=>x.dataset.favoriteKey===key&&x.dataset.favoriteFed===family.fed);
    if(target){
     const ancestors=[];for(let el=target.parentElement;el&&el!==list;el=el.parentElement)if(el.classList.contains('zok-lligues-visual-fold'))ancestors.unshift(el);
     for(const el of ancestors)el.querySelector(':scope > .zok-lligues-visual-toggle[aria-expanded=false]')?.click();
     if(g)target.closest('.zok-lligues-family')?.querySelector('.zok-lligues-fold[aria-expanded=false]')?.click();
     target.focus({preventScroll:true});
     // When a new family moves to the top, show its FAVORITS header rather
     // than scrolling past the separator to the selected star.
     if(target.closest('[data-league-section="favorites"]'))list.scrollTop=0;
     else target.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    else list.scrollTop=position;
   });
  }catch{list.prepend(make('p','zok-lligues-notice','No s’han pogut desar els Favorits.'))}
 }
 function star(family,g,keys){
  const key=g?norm(g.name):family.key,whole=keys.has(family.key),exact=keys.has(key);
  const partial=!g&&!whole&&family.groups.some(x=>keys.has(norm(x.name)));
  const mixedParent=family.groups.some(x=>norm(x.name)===family.key);
  const inherited=!!g&&whole&&!exact;
  const effective=exact||inherited;
  const name=g?g.name:family.label;
  const button=btn('☆',()=>toggleFavorite(family,g),'zok-lligues-star');
  button.dataset.favoriteKey=key;button.dataset.favoriteFed=family.fed;button.dataset.favoriteKind=g?'group':'family';
  button.dataset.favoriteState=partial?'partial':inherited?'inherited':exact?'selected':'unselected';
  button.textContent=effective?'★':'☆';button.setAttribute('aria-pressed',partial?'mixed':String(effective));
  const title=partial?'Alguns grups favorits · '+name:inherited&&mixedParent?'Grup inclòs a la categoria favorita · '+name:effective?'Treu de Favorits · '+name:'Afegeix a Favorits · '+name;
  button.title=title;button.setAttribute('aria-label',title);
  return button;
 }
 const ACTION_ICONS={
  partits:['.zok-nav-fixed #zok-nav-resultats-7dies svg,.zok-nav-fixed [data-tab="resultats"] svg','0 0 64 64','<rect x="8" y="6" width="48" height="52" rx="6" stroke="#fbc252" stroke-width="3"/><path d="M15 19l4 4 7-8M33 19h15" stroke="#9ab6cf" stroke-width="3"/><circle cx="20" cy="33" r="5" fill="#52cf85" stroke="none"/><path d="M33 33h15" stroke="#52cf85" stroke-width="3"/><circle cx="20" cy="47" r="5" stroke="#fbc252" stroke-width="2"/><path d="M20 43v4l3 2M33 47h15" stroke="#fbc252" stroke-width="2.5"/>'],
  classificacio:['.zok-nav-fixed [data-tab="classificacions"] svg','0 0 48 48','<g fill="#fbc252" stroke="none" font-size="12" font-weight="bold" font-family="system-ui,sans-serif"><text x="8" y="13">1</text><text x="8" y="27">2</text><text x="8" y="41">3</text></g><path d="M20 9h20M20 23h20M20 37h20" stroke="#b6d2e5" stroke-width="4"/>']
 };
 function actionIcon(b,kind){
  const [selector,viewBox,paths]=ACTION_ICONS[kind],source=doc.querySelector(selector);
  const icon=source?source.cloneNode(true):doc.createElementNS('http://www.w3.org/2000/svg','svg');
  if(!source){icon.setAttribute('viewBox',viewBox);icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-linecap','round');icon.setAttribute('stroke-linejoin','round');icon.innerHTML=paths}
  icon.removeAttribute('id');icon.removeAttribute('style');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');b.replaceChildren(icon);return b;
 }
 function groupActions(g){
  const actions=make('div','zok-lligues-actions');
  const matches=actionIcon(btn('',()=>openMatches(g),'zok-lligues-action'),'partits'),standing=actionIcon(btn('',()=>openStanding(g),'zok-lligues-action'),'classificacio');
  matches.title=matches.getAttribute('aria-label')||'Partits · '+g.name;standing.title='Classificació · '+g.name;
  matches.setAttribute('aria-label',matches.title);standing.setAttribute('aria-label',standing.title);
  actions.append(matches,standing);return actions;
 }
 function leagueRow(family,g,keys,parent){
  const row=make('article','zok-lligues-group '+(parent?'zok-lligues-category':'zok-lligues-subcategory'));row.dataset.groupId=g.id;row.dataset.fed=g.fed;
  const text=make(parent?'h4':'span','zok-lligues-league-name',g.name);
  row.append(star(family,parent?null:g,keys),text,groupActions(g));return row;
 }
 const expandedFamilies=new Set();
 function familySection(family,items,keys,picked){
  const section=make('section','zok-lligues-family');section.dataset.familyKey=family.key;section.dataset.fed=family.fed;
  const parent=items.find(g=>norm(g.name)===family.key);
  let header;
  if(parent)header=leagueRow(family,parent,keys,true);
  else{
   header=make('div','zok-lligues-category zok-lligues-family-heading');
   header.append(star(family,null,keys),make('h4','zok-lligues-league-name',family.label));
  }
  section.append(header);
  const children=items.filter(g=>g!==parent).map(g=>leagueRow(family,g,keys,false));
  if(children.length){
   const label=header.querySelector('.zok-lligues-league-name');
   const toggle=btn('',()=>{},'zok-lligues-fold');
   const title=make('span','zok-lligues-league-name',label.textContent),arrow=make('span','zok-lligues-fold-arrow','⌄');arrow.setAttribute('aria-hidden','true');
   toggle.append(title,arrow);label.replaceWith(toggle);
   const id=family.id+'|'+(picked?'favorites':'regular');
   const paint=()=>{
    const opened=expandedFamilies.has(id);toggle.setAttribute('aria-expanded',String(opened));toggle.setAttribute('aria-label',(opened?'Tanca ':'Obre ')+title.textContent);arrow.textContent=opened?'⌃':'⌄';
    for(const child of children)child.hidden=!opened;
    section.classList.toggle('zok-lligues-expanded',opened);
   };
   toggle.onclick=()=>{const opening=!expandedFamilies.has(id);if(opening)expandedFamilies.add(id);else expandedFamilies.delete(id);paint();if(opening)snapCategory(section);else list.querySelector('.zok-lligues-snap-space')?.remove()};
   section.append(...children);paint();
  }
  return section;
 }
 const active=()=>body.classList.contains('zok-lligues-mode');
 let page,heading,back,filters,list,groups=[],rowsById=new Map(),loaded=false,pending,failures=[],mode='all',focusFavorite='',state='list',selected=null,listScroll=0,standingReturn=null,request=0,groupCacheAt=0,internalNav=false;
 function arrow(b){b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';b.title='Torna enrere';b.setAttribute('aria-label','Torna enrere');return b}
 function top(){list?.scrollTo({top:0,behavior:'instant'});window.scrollTo({top:0,behavior:'instant'})}
 function measure(){
  if(!active()||!page)return;
  const mast=doc.querySelector('main.app>.mast'),nav=doc.querySelector('.zok-bottom-nav'),main=doc.querySelector('main.app');
  const r=mast?.getBoundingClientRect(),dock=nav?.getBoundingClientRect(),style=getComputedStyle(main);
  const height=innerHeight;
  const width=Math.max(0,Math.floor(main.clientWidth-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0)));
  page.style.setProperty('--zok-lligues-top',Math.max(0,r?.bottom||64)+'px');
  page.style.setProperty('--zok-lligues-bottom',Math.max(0,dock?.height?dock.height+(parseFloat(getComputedStyle(nav).bottom)||0):0)+'px');
  page.style.setProperty('--zok-lligues-width',width+'px');
 }
 function ensurePage(){
  if(page)return;
  page=make('section','zok-lligues-page');page.id='zok-lligues-page';page.hidden=true;
  const header=make('header','zok-secondary-heading zok-lligues-header');heading=make('h2','','LLIGUES');heading.tabIndex=-1;
  back=arrow(btn('',backAction,'zok-lligues-back'));header.append(heading,back);
  filters=make('div','zok-lligues-filters');filters.setAttribute('role','group');filters.setAttribute('aria-label','Federació');
  for(const [label,value] of Object.entries(modes)){const b=btn(label,()=>setMode(value),'zok-lligues-filter');b.dataset.mode=value;filters.append(b)}
  list=make('div','zok-lligues-list');list.setAttribute('aria-live','polite');page.append(header,filters,list);doc.querySelector('main.app').append(page);
 }
 function setMode(value){
  if(mode===value&&!focusFavorite)return;focusFavorite='';expandedFamilies.clear();mode=value;
  const f=doc.querySelector('.zok-fed-switch [data-federation="'+value+'"]');
  if(f&&F()?.mode!==value)f.click();
  state='list';selected=null;listScroll=0;renderList();top();
 }
 function updateFilters(){for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode))}
 function backAction(){
  if(state!=='list'){state='list';selected=null;renderList();requestAnimationFrame(()=>list.scrollTo({top:listScroll,behavior:'instant'}));return}
  leave();doc.querySelector('.zok-profile>summary')?.click();
 }
 function mountBack(){
  const h=doc.querySelector('#results-section>.section-head');
  if(!h)return;
  if(!standingReturn){h.querySelector('.zok-lligues-standing-back')?.remove();body.classList.remove('zok-lligues-standing');return}
  body.classList.add('zok-lligues-standing');
  if(!h.querySelector('.zok-lligues-standing-back')){
   const b=arrow(btn('',()=>{const info=standingReturn;clearReturn();open({restore:true,mode:info.mode,scroll:info.scroll,favorite:info.favorite})},'zok-lligues-back zok-lligues-standing-back'));h.append(b);
  }
 }
 function clearReturn(){standingReturn=null;mountBack()}
 function leave(){body.classList.remove('zok-lligues-mode');if(page)page.hidden=true;request++;state='list';selected=null}
 function open({restore=false,mode:keepMode,scroll=0,favorite=''}={}){
  if(!doc.getElementById('home-cards')){const u=new URL('index.html',location.href);u.searchParams.set('tab','lligues');if(favorite)u.searchParams.set('zokLeagueFavorite',favorite);location.href=u.href;return}
  clearReturn();ensurePage();body.classList.remove('zok-eq-mode','zok-recent-mode');body.classList.add('zok-lligues-mode');page.hidden=false;
  measure();
  doc.querySelectorAll('.navbtn.active').forEach(x=>x.classList.remove('active'));
  if(!restore)expandedFamilies.clear();focusFavorite=clean(favorite);mode=keepMode||F()?.mode||'all';state='list';selected=null;listScroll=scroll;
  updateFilters();if(loaded){renderList();if(restore)requestAnimationFrame(()=>list.scrollTo({top:scroll,behavior:'instant'}));else top()}
  else{heading.textContent='LLIGUES';filters.hidden=false;list.replaceChildren(make('p','zok-lligues-notice','Carregant les competicions oficials…'));top()}
  if(!loaded||Date.now()-groupCacheAt>300000){const token=++request;load().then(()=>{if(active()&&request===token&&state==='list'){renderList();if(restore)requestAnimationFrame(()=>list.scrollTo({top:scroll,behavior:'instant'}))}}).catch(()=>{if(active()&&request===token)list.replaceChildren(make('p','zok-lligues-notice','No s’han pogut carregar les competicions. Torna-ho a provar.'),btn('Torna-ho a provar',()=>open(),'zok-lligues-action'))})}
 }
 function matchKey(r){
  const fed=fedCode(r),lid=shortId(r.leagueId||r.league),id=shortId(r.officialMatchId||r.matchId||r.id);
  return id&&/^\d+$/.test(id)?fed+'|'+id:[fed,lid,norm(r.competition),roundKey(r),r.iso,r.time,norm(r.home),norm(r.away)].join('|');
 }
 function catalogize(standings,fixtures){
  const all=[],names=new Map(),byId=new Map(),buckets=new Map();
  function add(g){all.push(g);byId.set(g.id,g);const k=g.fed+'|'+norm(g.name);if(!names.has(k))names.set(k,[]);names.get(k).push(g);buckets.set(g.id,new Map());return g}
  const catalog=Object.entries(standings||{}).filter(([id,g])=>g&&String(g.name||g.competition||'').trim()&&!F()?.hiddenCompetition(g));
  const general=g=>/^CLASSIFICACIO GENERAL$|^CLASIFICACION GENERAL$|^OVERALL STANDINGS$/.test(norm(g.name||g.competition));
  const knownNamed=new Set(catalog.filter(([,g])=>!general(g)).map(([id,g])=>fedCode({...g,id})+'|'+shortId(g.leagueId||id)));
  for(const [id,g] of catalog){
   const fed=fedCode({...g,id}),league=shortId(g.leagueId||id);
   let name=String(g.name||g.competition||'').trim();
   if(general(g)){
    // FECAPA duplicates an overall table beside its named group(s); the
    // named group is the real selectable competition, not the generic alias.
    if(knownNamed.has(fed+'|'+league))continue;
    const names=[...new Set(fixtures.filter(r=>fedCode(r)===fed&&shortId(r.leagueId||r.league)===league).map(r=>String(r.competition||'').trim()).filter(Boolean))];
    name=names.length===1?names[0]:name+' · '+league;
   }
   add({id:String(id),standingId:String(id),fed,name,league,hasStanding:Array.isArray(g.standings)&&g.standings.length>0});
  }
  for(const row of fixtures){
   if(!row?.home||!row?.away||!row.competition||F()?.hiddenCompetition(row))continue;
   const fed=fedCode(row),name=String(row.competition).trim(),league=shortId(row.leagueId||row.league),k=fed+'|'+norm(name),peers=names.get(k)||[];
   const exact=league?peers.filter(g=>g.league===league):peers;
   // For HC, the agenda can use a group-specific FECAPA ID instead of the
   // shared parent ID in standings (e.g. INFANTIL OR 1: 4917 vs 4786).
   // An exact full published group label is sufficient only when unique
   // within this federation; keep each fixture's original source ID.
   let group=exact.length===1?exact[0]:peers.length===1?peers[0]:null;
   if(!group){
    const uniqueLabel=peers.length===0;
    const id='fixtures:'+k+(uniqueLabel?'':'|'+league);
    group=byId.get(id)||add({id,standingId:'',fed,name:uniqueLabel?name:name+' · '+(league||'grup pendent'),league,hasStanding:false});
   }
   const key=matchKey(row),bucket=buckets.get(group.id);
   if(!bucket.has(key))bucket.set(key,row);
  }
  for(const g of all)g.count=buckets.get(g.id).size;
  rowsById=new Map([...buckets].map(([id,value])=>[id,[...value.values()]]));
  return all.sort((a,b)=>a.fed.localeCompare(b.fed)||compare(a,b));
 }
 // A canonical agenda excludes unconfirmed schedules by design. Lligues is
 // a season-level fixture reader, so retain those real pairings in their
 // official rounds without ever presenting provisional dates or scores.
 async function pendingPacket(path,source){
  const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error(path);
  const p=await r.json();if(p?.source!==source||!Array.isArray(p.rows))throw Error(path);
  return p.rows.filter(r=>r?.scheduleConfirmed===false&&r.home&&r.away&&r.leagueId&&!F()?.hiddenCompetition(r));
 }
 function appendPending(fixtures,packets,catalog){
  const key=r=>[fedCode(r),shortId(r.leagueId||r.league),roundKey(r),norm(r.home),norm(r.away)].join('|');
  const existing=new Set(fixtures.filter(r=>roundText(r)).map(key));
  const pending=[];
  for(const [fed,packet] of packets)for(const r of packet||[]){
   const lid=shortId(r.leagueId),id=shortId(r.matchId);
   const name=fed==='HE'?r.competition:Object.values(catalog).find(g=>fedCode(g)==='WS'&&shortId(g.leagueId)===lid)?.name||fixtures.find(g=>fedCode(g)==='WS'&&shortId(g.leagueId)===lid)?.competition;
   if(!name)continue;
   const candidate={...r,competition:name,federation:fed,leagueId:fed+':'+lid,league:fed+':'+lid,officialMatchId:id,matchId:id?fed+':'+id:'',id:id?fed+':'+id:'',iso:r.dateProvisional!==true&&/^\d{4}-\d{2}-\d{2}$/.test(r.officialDate||'')?r.officialDate:'',time:r.timeProvisional!==true&&/^\d{2}:\d{2}$/.test(r.officialTime||'')?r.officialTime:'',homeScore:null,awayScore:null,status:'Horari pendent',actaUrl:'',scheduleConfirmed:false};
   if(existing.has(key(candidate)))continue;
   existing.add(key(candidate));pending.push(candidate);
  }
  return [...fixtures,...pending];
 }
 async function load(){
  if(pending)return pending;
  pending=(async()=>{
   const f=F();if(!f)throw Error('Federacions no disponibles');
   const jobs=[['HC agenda',window.ZonaOKReadAgendaPacket?.()],['HC classificacions',window.ZonaOKReloadClassificacions?.()],...['agenda','classificacions','resultats','directe','actes-parcials'].map(x=>['HE '+x,f.load(x)]),...['agenda','classificacions','resultats','directe','clubs','actes-parcials','actes'].map(x=>['WS '+x,f.loadWS(x)]),['HE horaris pendents',pendingPacket('esp/agenda.json','RFEP')],['WS horaris pendents',pendingPacket('ws/agenda.json','WSE')]];
   const p=await Promise.allSettled(jobs.map(x=>x[1]));failures=p.flatMap((x,i)=>x.status==='rejected'?[jobs[i][0]]:[]);
   const raw=p[0].status==='fulfilled'?p[0].value?.rows||[]:[];if(!raw.length&&!f.heRows().length&&!f.wsRows().length)throw Error('Agenda no disponible');
   const catalog=window.ZonaOKLeagueStandings?.()||{};
   const confirmed=f.agendaRows(raw,'all');const pendingHE=p.at(-2).status==='fulfilled'?p.at(-2).value:[],pendingWS=p.at(-1).status==='fulfilled'?p.at(-1).value:[];
   groups=catalogize(catalog,appendPending(confirmed,[['HE',pendingHE],['WS',pendingWS]],catalog));loaded=true;groupCacheAt=Date.now();
  })().finally(()=>pending=null);
  return pending;
 }
 function renderList(){
  if(!active()||!loaded)return;
  heading.textContent=focusFavorite?focusFavorite.toLocaleUpperCase('ca'):'LLIGUES';state='list';filters.hidden=false;updateFilters();list.replaceChildren();
  const wanted=codes[mode],key=norm(focusFavorite),available=groups.filter(g=>(mode==='all'||g.fed===wanted)&&(!key||norm(g.name)===key||norm(familyName(g.name))===key||norm(g.name).startsWith(key+' '))),keys=markedKeys(selectedPrefs());
  const allFamilies=groupFamilies(available);
  if(focusFavorite&&!expandedFamilies.size)for(const family of allFamilies)for(const section of ['favorites','regular'])expandedFamilies.add(family.id+'|'+section);
  const favorite=(family,g)=>keys.has(family.key)||keys.has(norm(g.name));
  const favoriteCount=allFamilies.reduce((n,f)=>n+f.groups.filter(g=>favorite(f,g)).length,0);
  for(const picked of [true,false]){
   if(picked&&!favoriteCount)continue;
   const block=make('section',picked?'zok-lligues-favorites':'zok-lligues-regular');
   block.dataset.leagueSection=picked?'favorites':'regular';
   if(picked)block.setAttribute('aria-label','Lligues favorites');
   for(const fed of ['HC','HE','WS']){
    const families=allFamilies.filter(f=>f.fed===fed).map(f=>[f,f.groups.filter(g=>favorite(f,g)===picked)]).filter(([,items])=>items.length);
    if(!families.length)continue;
    const group=make('div','zok-lligues-federation');group.setAttribute('aria-label',labels[fed]);
    if(!picked)group.append(make('h3','zok-lligues-federation-title',labels[fed]));
    if(picked){for(const [family,items] of families)group.append(...exactFavoriteRows(family,items,keys))}
    else if(focusFavorite){for(const [family,items] of families)group.append(familySection(family,items,keys,false))}
    else group.append(...groupedAge(families,keys,fed));
    block.append(group);
   }
   list.append(block);
  }
  if(!available.length)list.append(make('p','zok-lligues-notice','No hi ha competicions importades per a aquesta federació.'));
  if(failures.length)list.append(make('p','zok-lligues-notice','Cobertura parcial de les fonts. Es mostren les dades disponibles.'));
 }
 function openMatches(g){
  if(!active())return;listScroll=list.scrollTop;state='matches';selected=g;heading.textContent=g.name;filters.hidden=true;list.replaceChildren();
  const rows=[...(rowsById.get(g.id)||[])].sort((a,b)=>dateOrder(a).localeCompare(dateOrder(b))||String(a.home||'').localeCompare(String(b.home||''),'ca'));
  // Monday–Sunday week: display the Saturday and Sunday dates, never an inferred round number.
  let previous=null,previousDay='',container=null;
  for(const row of rows){
   const key=weekendStart(row.iso);
   if(key!==previous){container=make('section','zok-lligues-round');container.dataset.weekend=key||'pending';container.append(make('h3','zok-lligues-round-title',weekendTitle(key)));list.append(container);previous=key;previousDay=''}
   const day=key?String(row.iso):'pending';
   if(day!==previousDay){if(key){const text=new Date(day+'T12:00:00Z').toLocaleDateString('ca-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});container.append(make('h4','zok-lligues-day',text))}previousDay=day}
   const card=window.ZonaOKCreateLeagueMatchCard?.(row);if(card){card.dataset.leagueMatchId=String(row.officialMatchId||row.matchId||row.id||'');card.dataset.matchDate=key?row.iso:'';if(row.scheduleConfirmed===false)card.dataset.schedulePending='1';container.append(card)}
  }
  if(!rows.length)list.append(make('p','zok-lligues-notice','No hi ha partits importats per a aquest grup.'));
  top();heading.focus({preventScroll:true});
 }
 function openStanding(g){
  if(!active())return;listScroll=list.scrollTop;
  if(!g.hasStanding||!g.standingId){
   state='standing-pending';selected=g;heading.textContent=g.name;filters.hidden=true;list.replaceChildren(make('p','zok-lligues-notice','Classificació oficial pendent d’importar.'));top();return;
  }
  standingReturn={mode,scroll:listScroll,favorite:focusFavorite};internalNav=true;leave();
  let ok=false;try{ok=window.ZonaOKOpenExactLeagueStanding?.(g.standingId,g.fed)===true}finally{internalNav=false}
  if(!ok){clearReturn();open({restore:true,mode,scroll:listScroll,favorite:focusFavorite});return}
  mountBack();
 }
 doc.addEventListener('click',e=>{
  if(internalNav)return;
  const nav=e.target.closest?.('.navbtn,.zok-home-top,.zok-brand-home,#refresh-home,.zok-header-actions [data-tab="home"]');
  if(nav){if(active())leave();if(standingReturn)clearReturn()}
 },true);
 window.addEventListener('zonaok:federacio-canvi',()=>{if(!active())return;focusFavorite='';expandedFamilies.clear();mode=F()?.mode||'all';state='list';selected=null;renderList();top()});
 function syncFavorites(){
  if(!active()||state!=='list'||!loaded)return;
  const position=list.scrollTop;renderList();list.scrollTop=position;
 }
 window.addEventListener('zonaok:favorites-updated',syncFavorites);
 window.addEventListener('storage',e=>{if(e.key===FAVORITES||e.key===null)syncFavorites()});
 window.addEventListener('pageshow',syncFavorites);
 window.addEventListener('zonaok:dock-layout',measure);window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);
 window.ZonaOKLeagues={open,close:leave};
 if(new URLSearchParams(location.search).get('tab')==='lligues'){
  const launch=()=>{const u=new URL(location.href);const favorite=u.searchParams.get('zokLeagueFavorite')||'';u.searchParams.delete('zokLeagueFavorite');u.searchParams.delete('tab');history.replaceState(history.state,'',u.href);open(favorite?{favorite,mode:'all'}:{})};
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',launch,{once:true});else launch();
 }
})();
