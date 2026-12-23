(() => {
 'use strict';
 const profile=document.querySelector('.zok-profile');
 if(!profile)return;
 const summary=profile.querySelector('summary');
 document.addEventListener('click',event=>{
  if(profile.open&&(!profile.contains(event.target)||event.target.closest('.zok-profile-action'))){
   profile.open=false;
  }
 });
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&profile.open){
   event.preventDefault();
   profile.open=false;
   summary.focus();
  }
 });
 window.addEventListener('pageshow',()=>{profile.open=false});
})();

(() => {
 'use strict';
 const names={fecapa:'FECAPA',rfep:'RFEP',ws:'World Skate',arc:'ARC'};
 const files={fecapa:'zonaok-circulars.json',rfep:'zonaok-circulars-rfep.json',ws:'zonaok-circulars-ws.json'};
 const key='zok.circulars.seen.v1';
 const docId=(fed,url)=>'doc:'+fed+'|'+url;

 const path=location.pathname.split('/').pop();
 const docLink=s=>{try{const u=new URL(s);return u.protocol==='https:'?u.href:''}catch{return ''}};
 const load=async file=>{const r=await fetch(file,{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json()};
 const seen=new Set();try{const a=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(a))for(const id of a)seen.add(id)}catch{}
 const style=document.createElement('style');style.textContent='.zok-circular-count{display:inline-grid;place-items:center;min-width:1.28rem;height:1.28rem;padding:0 .25rem;border-radius:999px;background:#ffc75a;color:#10273b;font:800 .73rem system-ui;box-sizing:border-box;box-shadow:0 0 0 2px #10273b;pointer-events:none}.zok-circular-count[hidden]{display:none}.zok-profile>summary.zok-circular-trigger{position:relative;overflow:visible}.zok-circular-trigger>.zok-circular-count{position:absolute;top:-.26rem;right:-.26rem;z-index:1}.zok-circular-menu .zok-circular-count{margin-inline-start:auto}.zok-cir-list{display:grid;gap:12px}.zok-cir-list article{background:#173651;border:1px solid #40647d;border-inline-start:4px solid #91d6f1;border-radius:12px;padding:12px;color:#b6d2e5;overflow-wrap:anywhere}.zok-cir-list h2{color:#ffd47c;font-size:1.05rem;margin:.5rem 0}.zok-cir-list a{color:#a7e4ff;float:right;margin-left:.5rem}.zok-cir-tools{display:grid;gap:.45rem;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));margin-bottom:1rem}.zok-cir-tools label{min-width:0}.zok-cir-tools label[hidden]{display:none}.zok-cir-tools select,.zok-cir-tools input{width:100%;min-width:0;box-sizing:border-box}';
 document.head.append(style);
 const profile=document.querySelector('.zok-profile');
 const old=profile?[...profile.querySelectorAll('a.zok-profile-action')].filter(a=>/circulars-(?:fecapa|rfep|arc|ws)\.html/.test(a.getAttribute('href')||'')):[];
 let menu=old[0], summary=profile?.querySelector('summary'), notes=[];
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
 favBadge?.classList.add('zok-fav-news-badge');
 style.textContent += '.zok-profile-panel .zok-profile-action>.zok-circular-count{color:#10273b!important;font:800 12px/1 system-ui!important;width:auto!important;flex:0 0 auto!important;margin-inline-start:auto;min-width:20px;height:20px}.zok-fav-news-tip{font-size:13px;line-height:1.35;color:#edf6ff;margin:0 0 7px;padding:7px 10px;border:1px solid #fbc25277;border-radius:8px;background:#102e47}.zok-fav-news-tip strong{color:#fbc252}';
 function showBadge(el,b,n,label,detail){if(!b||!el)return;b.hidden=!n;b.textContent=n>99?'99+':String(n);el.setAttribute('aria-label',n?label+' · '+detail:label)}
 function paint(){
   const n=notes.filter(x=>!seen.has(x.id)&&!seen.has(docId(x.federation,docLink(x.url)))).length,f=favNew?2:0;
   const first=introductions.filter(item=>item.link&&!readIntro(item));
   for(const item of introductions)showBadge(item.link,item.badge,+first.includes(item),item.label,'1 pendent de llegir');
   showBadge(summary,summaryBadge,n+f+first.length,'Perfil d’usuari',[n?n+' circulars noves':'',f?f+' novetats a Favorits':'',...first.map(item=>item.label+' pendent de llegir')].filter(Boolean).join(' · '));
   showBadge(menu,circularBadge,n,'Circulars',n+' circulars noves');
   showBadge(fav,favBadge,f,'Favorits','2 novetats: Torneigs i Entrenaments');
 }
 paint();
 window.addEventListener('storage',e=>{if(e.key===newsKey){favNew=e.newValue!=='seen';paint()}});
 window.addEventListener('pageshow',()=>{try{favNew=localStorage.getItem(newsKey)!=='seen'}catch{}paint()});
 const isPage=path==='circulars.html';
 const isRead=(fed,url)=>seen.has(docId(fed,url));
 function setDocRead(z,read){
  const ids=[docId(z.f,z.url),...notes.filter(n=>docLink(n.url)===z.url&&n.federation===z.f).map(n=>n.id)];
  try{for(const id of JSON.parse(localStorage.getItem(key)||'[]'))seen.add(id)}catch{}
  for(const id of ids)read?seen.add(id):seen.delete(id);
  try{localStorage.setItem(key,JSON.stringify([...seen]))}catch{}
  paint();paintReadStates();
 }
 function paintReadStates(){
  if(!isPage)return;
  for(const item of document.querySelectorAll('[data-doc-url][data-doc-fed]')){
   const unread=!isRead(item.dataset.docFed,item.dataset.docUrl);
   item.toggleAttribute('data-unread',unread);
   const state=item.querySelector('.zok-cir-state');if(state)state.textContent=unread?'No llegida':'Llegida';
  }
 }
 let lastFetch=0;
 async function updates(){if(Date.now()-lastFetch<30000)return;lastFetch=Date.now();try{const d=await load('zonaok-circulars-noves.json');if(d.schema!=='zonaok-circulars-noves-v1'||!Array.isArray(d.items))return;notes=[...new Map(d.items.filter(x=>x&&typeof x.id==='string'&&x.id&&Object.hasOwn(names,x.federation)).map(x=>[x.id,x])).values()];paint();paintReadStates()}catch{}}
 window.addEventListener('pageshow',updates);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){updates()}});
 window.addEventListener('storage',e=>{if(e.key!==key)return;try{seen.clear();for(const id of JSON.parse(e.newValue||'[]'))seen.add(id);paint();paintReadStates()}catch{}});
 profile?.addEventListener('toggle',()=>{if(profile.open)updates()});
 if(menu||isPage)updates();
 if(!isPage)return;
 const root=document.querySelector('#zok-cir-results'), status=document.querySelector('#zok-cir-status');
 const fed=document.querySelector('#zok-cir-fed'), area=document.querySelector('#zok-cir-area'), search=document.querySelector('#zok-cir-search'), category=document.querySelector('#zok-cir-category');
 const filterToggle=document.querySelector('#zok-cir-filter-toggle'), filterPanel=document.querySelector('#zok-cir-tools');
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
 const tag=(n,t)=>{const e=document.createElement(n);if(t)e.textContent=t;return e};
 const detail=document.querySelector('#zok-cir-detail');
 const detailMeta=document.querySelector('#zok-cir-detail-meta'), detailTitle=document.querySelector('#zok-cir-detail-title');
 const detailSummary=document.querySelector('#zok-cir-detail-summary'), detailSource=document.querySelector('#zok-cir-detail-source');
 let activeDoc;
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
  if(typeof summary.intro==='string'&&summary.intro)detailSummary.append(tag('p',summary.intro));
  const facts=(Array.isArray(summary.facts)?summary.facts:[]).filter(f=>typeof f?.label==='string'&&typeof f?.value==='string'&&f.label&&f.value);
  if(facts.length){const dl=tag('dl');dl.className='zok-cir-facts';for(const f of facts){const cell=tag('div');cell.append(tag('dt',f.label),tag('dd',f.value));dl.append(cell)}detailSummary.append(dl)}
  const points=(Array.isArray(summary.points)?summary.points:[]).filter(p=>typeof p==='string'&&p);
  if(points.length){const box=tag('section');box.className='zok-cir-points';const ul=tag('ul');for(const point of points)ul.append(tag('li',point));box.append(tag('h3','Punts clau'),ul);detailSummary.append(box)}
 }
 load('zonaok-circulars-resums.json').then(d=>{
  if(d.schema!=='zonaok-circulars-resums-v1'||!Array.isArray(d.items))return;
  for(const z of d.items){const url=docLink(z?.url);if(url&&(z.intro||z.facts?.length||z.points?.length))summaries.set(url,z)}
  if(detail?.open)renderSummary();
  if(category.value!=='all'||search.value.trim())render();
 }).catch(()=>{});
 function showDetail(z,meta){
  if(!detail?.showModal){location.href=z.url;return}
  activeDoc=z;detailTitle.textContent=z.title||z.label||'Document oficial';detailMeta.textContent=meta;detailSource.href=z.url;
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
  rows.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''),'ca')||String(a.title).localeCompare(String(b.title),'ca'));
  const unique=new Set();
  for(const z of rows){
   const sig=z.f+'|'+z.url+'|'+(z.f==='arc'?z.date+'|'+z.label:'');if(unique.has(sig))continue;unique.add(sig);
   const item=tag('article');item.toggleAttribute('data-old',older(z.ageDate||z.date,z.f==='arc'));item.dataset.docFed=z.f;item.dataset.docUrl=z.url;
   const date=z.date&&/^\d{4}-\d{2}-\d{2}$/.test(z.date)?new Date(z.date+'T12:00:00Z').toLocaleDateString('ca-ES',{dateStyle:'long',timeZone:'UTC'}):'';
   const meta=[names[z.f],z.s,date].filter(Boolean).join(' · ');
   const title=tag('h2'),summary=tag('button',z.title||z.label||'Document oficial');
   summary.type='button';summary.className='zok-cir-open';summary.setAttribute('aria-haspopup','dialog');
   summary.addEventListener('click',()=>showDetail(z,meta));title.append(summary);
   item.dataset.circularSummary='';
   item.addEventListener('click',e=>{if(!e.target.closest('button'))showDetail(z,meta)});
   const metaRow=tag('div');metaRow.className='zok-cir-meta';const pill=tag('span',sourceShort[z.f]||names[z.f]);pill.className='zok-cir-source';
   const state=tag('span');state.className='zok-cir-state';metaRow.append(pill,tag('small',[z.s,date].filter(Boolean).join(' · ')),state);
   item.append(metaRow,title);
   if(z.label&&z.label!==z.title)item.append(tag('small',z.label));
   root.append(item)
  }
  const sources=specificArea?['fecapa']:family==='all'?Object.keys(files):[family==='arc'?'fecapa':family];
  const errors=sources.filter(f=>failed.has(f)).map(f=>names[f]);
  const pending=sources.some(f=>loading.has(f))||hasCategoryFilter&&indexLoading;
  status.textContent=[pending?'Carregant les circulars…':'',errors.length?'Ara mateix no es poden carregar: '+errors.join(', ')+'.':'',!unique.size&&!pending&&!errors.length?'No hi ha documents amb aquest filtre.':'',hasCategoryFilter&&!pending&&limited?'Alguns PDF només es poden cercar pel títol o el resum.':''].filter(Boolean).join(' ');
  paintReadStates();
 }
 for(const field of [fed,area,category,search])field.addEventListener(field===search?'input':'change',()=>{if(field===fed||field===category){const u=new URL(location.href);if(fed.value==='all')u.searchParams.delete('federacio');else u.searchParams.set('federacio',fed.value);if(category.value==='all')u.searchParams.delete('categoria');else u.searchParams.set('categoria',category.value);history.replaceState(null,'',u)}render()});
 for(const [f,file] of Object.entries(files))load(file).then(d=>all.set(f,d)).catch(()=>failed.add(f)).finally(()=>{loading.delete(f);render()});
 render();
})();
