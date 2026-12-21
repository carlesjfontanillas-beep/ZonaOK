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
 const badges=[[summary,badge(summary),'Perfil d’usuari'],[menu,badge(menu),'Circulars']];
 function paint(){const n=notes.filter(x=>!seen.has(x.id)).length;for(const [el,b,label] of badges){if(!b)continue;b.hidden=!n;b.textContent=n>99?'99+':String(n);el.setAttribute('aria-label',n?label+' · '+n+' circulars noves':label)}}
 function mark(ids){let changed=false;for(const id of ids)if(!seen.has(id)){seen.add(id);changed=true}if(!changed)return;try{localStorage.setItem(key,JSON.stringify([...seen]))}catch{}paint()}
 const isPage=path==='circulars.html';
 let observer;
 function watch(){
   observer?.disconnect();
   if(!isPage||!('IntersectionObserver' in window))return;
   observer=new IntersectionObserver(entries=>{if(document.visibilityState!=='visible')return;for(const e of entries){if(e.isIntersecting&&e.intersectionRatio>=.4){const ids=notes.filter(n=>docLink(n.url)===e.target.dataset.docUrl&&n.federation===e.target.dataset.docFed).map(n=>n.id);mark(ids);observer.unobserve(e.target)}}},{threshold:.4});
   for(const a of document.querySelectorAll('[data-doc-url]'))observer.observe(a);
 }
 let lastFetch=0;
 async function updates(){if(Date.now()-lastFetch<30000)return;lastFetch=Date.now();try{const d=await load('zonaok-circulars-noves.json');if(d.schema!=='zonaok-circulars-noves-v1'||!Array.isArray(d.items))return;notes=[...new Map(d.items.filter(x=>x&&typeof x.id==='string'&&x.id&&Object.hasOwn(names,x.federation)).map(x=>[x.id,x])).values()];paint();watch()}catch{}}
 window.addEventListener('pageshow',updates);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){updates();watch()}});
 window.addEventListener('storage',e=>{if(e.key!==key)return;try{for(const id of JSON.parse(e.newValue||'[]'))seen.add(id);paint()}catch{}});
 profile?.addEventListener('toggle',()=>{if(profile.open)updates()});
 if(menu||isPage)updates();
 if(!isPage)return;
 const root=document.querySelector('#zok-cir-results'), status=document.querySelector('#zok-cir-status');
 const fed=document.querySelector('#zok-cir-fed'), area=document.querySelector('#zok-cir-area'), search=document.querySelector('#zok-cir-search');
 const all=new Map();const loading=new Set(Object.keys(files));const failed=new Set();
 const modeToPicker={all:'all',cat:'fecapa',esp:'rfep',ws:'ws'};
 const param=new URL(location.href).searchParams.get('federacio');
 fed.value=Object.hasOwn(names,param)?param:modeToPicker[window.ZonaOKFederacions?.mode]||'all';
 const footer=document.querySelector('#zok-nav-favorites'), nav=document.querySelector('.zok-bottom-nav');
 const prefs=()=>{if(footer)window.ZonaOKSharedNav?.render(footer)};
 prefs();window.ZonaOKSharedNav?.loadLogos(true)?.then(prefs,()=>{});
 for(const event of ['pageshow','zonaok:favorites-updated','zonaok:federacio-dades'])window.addEventListener(event,prefs);
 window.addEventListener('storage',e=>{if(!e.key||e.key==='ZONAOK_FAVORITS_V1')prefs()});
 nav?.addEventListener('click',e=>{if(e.defaultPrevented)return;const b=e.target.closest('button[data-tab],button[data-destination]');if(!b)return;const dest=b.dataset.destination||b.dataset.tab;if(dest)location.href='index.html?tab='+encodeURIComponent(dest)});
 window.addEventListener('zonaok:federacio-canvi',e=>{fed.value=modeToPicker[e.detail]||'all';fed.dispatchEvent(new Event('change'))});
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const tag=(n,t)=>{const e=document.createElement(n);if(t)e.textContent=t;return e};
 function render(){
  const family=fed.value, scope=area.value, query=norm(search.value).trim();
  area.parentElement.hidden=family!=='fecapa';
  root.replaceChildren();
  let rows=[];
  for(const [f,d] of all){
   if(family==='arc'&&f==='fecapa'||family==='all'&&f==='fecapa'){
    const arcDocs=Array.isArray(d.sections?.calendari?.docs)?d.sections.calendari.docs:[]; const arcUrls=new Set(); for(const z of arcDocs){const url=docLink(z.url);if(!url)continue;arcUrls.add(url);rows.push({...z,f:'arc',url,s:z.category||'Convocatòries'})}
    for(const z of Array.isArray(d.sessions)?d.sessions:[]){const url=docLink(z.url);if(url&&!arcUrls.has(url))rows.push({f:'arc',url,title:[z.title,z.category].filter(Boolean).join(' · '),date:z.date,s:z.area||'Catalunya',label:[z.start,z.end,z.place].filter(Boolean).join(' · ')})}
   }
   if(family!=='all'&&family!==f)continue;
   for(const [id,sec] of Object.entries(d.sections||{})){
    if(f==='fecapa'&&(id==='calendari'||family===f&&scope!=='all'&&scope!==id))continue;
    for(const z of Array.isArray(sec.docs)?sec.docs:[]){const url=docLink(z.url);if(url)rows.push({...z,f,url,s:sec.title||''})}
   }
  }
  rows=rows.filter(z=>!query||norm([z.title,z.label,z.s,names[z.f]].join(' ')).includes(query)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''),'ca')||String(a.title).localeCompare(String(b.title),'ca'));
  const unique=new Set();
  for(const z of rows){
   const sig=z.f+'|'+z.url+'|'+(z.f==='arc'?z.date+'|'+z.label:'');if(unique.has(sig))continue;unique.add(sig);
   const item=tag('article');item.dataset.docFed=z.f;item.dataset.docUrl=z.url;
   const link=tag('a','Obrir ↗');link.href=z.url;link.target='_blank';link.rel='noopener noreferrer';
   const date=z.date&&/^\d{4}-\d{2}-\d{2}$/.test(z.date)?new Date(z.date+'T12:00:00Z').toLocaleDateString('ca-ES',{dateStyle:'long',timeZone:'UTC'}):'';
   item.append(link,tag('small',[names[z.f],z.s,date].filter(Boolean).join(' · ')),tag('h2',z.title||z.label||'Document oficial'));
   if(z.label&&z.label!==z.title)item.append(tag('small',z.label));root.append(item)
  }
  const sources=family==='all'?Object.keys(files):[family==='arc'?'fecapa':family];
  const errors=sources.filter(f=>failed.has(f)).map(f=>names[f]);
  status.textContent=[sources.some(f=>loading.has(f))?'Carregant les circulars…':'',errors.length?'Ara mateix no es poden carregar: '+errors.join(', ')+'.':'',!unique.size&&!sources.some(f=>loading.has(f))&&!errors.length?'No hi ha documents amb aquest filtre.':''].filter(Boolean).join(' ');
  watch();
 }
 for(const field of [fed,area,search])field.addEventListener(field===search?'input':'change',()=>{if(field===fed){const u=new URL(location.href);if(fed.value==='all')u.searchParams.delete('federacio');else u.searchParams.set('federacio',fed.value);history.replaceState(null,'',u)}render()});
 for(const [f,file] of Object.entries(files))load(file).then(d=>all.set(f,d)).catch(()=>failed.add(f)).finally(()=>{loading.delete(f);render()});
 render();
})();
