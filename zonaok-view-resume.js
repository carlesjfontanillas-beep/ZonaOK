/* ZonaOK — recuperació de consulta dins la mateixa pestanya.
   No es desen actes, perfils, tokens, fotos, noms de jugadors cercats ni editors. */
((root,doc)=>{
 'use strict';
 if(root.top!==root)return; // Els iframes de fitxes/torneigs no poden substituir la vista principal.
 const page=root.ZonaOKRoutes?.page||root.location.pathname.split('/').pop()||'index.html';
 if(!['index.html','jugadors.html'].includes(page))return;
 const path=page==='jugadors.html'?'players':'index',key='zonaok.view-resume.v1';
 const maxAge=6*60*60*1000;
 const read=()=>{try{const v=JSON.parse(sessionStorage.getItem(key)||'null');return v?.version===1&&v.path===path&&Number.isFinite(v.at)&&Date.now()-v.at<maxAge?v:null}catch{return null}};
 const saved=read(),legacyType=root.performance?.navigation?.type,navigation=root.performance?.getEntriesByType?.('navigation')?.[0]?.type||(legacyType===1?'reload':legacyType===2?'back_forward':'navigate');
 const params=new URLSearchParams(root.location.search);
 const direct=Boolean(root.location.hash)||['push','playerId','playerFrame','golejadors','fastScorers','promo','match','matchId','notification','idp','shared','invitation','demo','zokOpenMenu','zokProfileShortcut','tab'].some(k=>params.has(k));
 const standalone=()=>Boolean(root.navigator.standalone||root.matchMedia?.('(display-mode: standalone)').matches);
 // Reload is unambiguous. A standalone WebKit eviction can instead appear as
 // a fresh navigate; restore only a recently hidden page in this same session,
 // never a specific link (tab, player, notification or invitation).
 const resume=Boolean(saved&&!direct&&(navigation==='reload'||(navigation==='navigate'&&standalone()&&saved.hidden===true&&!doc.referrer&&!params.has('tab')&&!params.has('v'))));
 let restoring=resume,cancelled=false,timer=0;
 const q=s=>doc.querySelector(s),text=v=>typeof v==='string'?v.slice(0,120):'';
 const allowedTab=t=>/^(home|equips|classificacions|partits|barca|celoni|grupalevi|grupinfantil|favclub[1-9]\d*|favteam[1-9]\d*)$/.test(t||'');
 function view(){
  if(path==='players')return 'jugadors';
  const b=doc.body;
  if(b.classList.contains('zok-eq-mode'))return 'equips';
  if(b.classList.contains('zok-recent-mode'))return 'partits';
  const tab=b.dataset.zokUiTab;
  return allowedTab(tab)?tab:'home';
 }
 function context(tab){
  if(tab==='equips')return root.ZonaOKEquipsViewState?.read()||null;
  if(tab==='partits')return root.ZonaOKRecentViewState?.read()||null;
  if(tab==='jugadors')return root.ZonaOKPlayersViewState?.read()||null;
  if(tab==='classificacions')return {scope:q('#standing-all')?.getAttribute('aria-pressed')==='true'?'all':'favorites',club:text(q('#standing-club-filter')?.value),category:text(q('#standing-category-filter')?.value)};
  if(/^favteam\d+$/.test(tab)){const pane=root.ZonaOKFavoriteQuickRead?.();return ['standings','goals','player','forecast'].includes(pane)?{pane}:null;}
  if(tab==='home'||tab==='barca'||tab==='celoni'||/^favclub\d+$/.test(tab))return {week:text(root.ZonaOKCurrentWeek?.())};
  return null;
 }
 const innerScroller=tab=>tab==='home'?q('#home-cards.zok-home-paged'):tab==='classificacions'?q('#results-list.zok-standing-paged'):null;
 const cappedScroll=v=>Math.max(0,Math.min(1000000,Math.round(Number.isFinite(v)?v:0)));
 function save(hidden=false){
  if(restoring||direct)return;
  try{
   const tab=view(),v={version:1,path,tab,filters:context(tab),scroll:cappedScroll(root.scrollY),innerScroll:cappedScroll(innerScroller(tab)?.scrollTop),at:Date.now(),hidden:Boolean(hidden)};
   sessionStorage.setItem(key,JSON.stringify(v));
  }catch{}
 }
 root.ZonaOKViewResume={get restoring(){return restoring},save:()=>save(false)};
 function queue(){
  if(restoring||direct)return;
  clearTimeout(timer);timer=setTimeout(()=>save(doc.hidden),200);
 }
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 async function until(fn,ms=5000){
  const limit=Date.now()+ms;
  while(Date.now()<limit&&!cancelled){const v=fn();if(v)return v;await wait(60);}
  return null;
 }
 function opener(tab){
  if(tab==='home')return q('.zok-header-actions [data-tab="home"],.zok-home-top[data-tab="home"]');
  if(tab==='equips')return q('.zok-bottom-nav .zok-eq-nav');
  if(tab==='partits')return q('.zok-bottom-nav #zok-nav-resultats-7dies');
  return allowedTab(tab)?q('.zok-bottom-nav .navbtn[data-tab="'+tab+'"]'):null;
 }
 function inputValue(s,value){
  const el=q(s);
  if(!el)return;
  el.value=text(value);el.dispatchEvent(new Event('input',{bubbles:true}));
 }
 async function restore(){
  if(!resume){save(false);return;}
  try{
   if(path==='index'){
    const tab=allowedTab(saved.tab)?saved.tab:'home';
    const button=await until(()=>opener(tab));
    if(cancelled)return;
    if(button&&view()!==tab)button.click();
    if(view()!==tab)return;
    const valid=()=>!cancelled&&view()===tab;
    if(tab==='equips'){const api=await until(()=>root.ZonaOKEquipsViewState);if(valid()&&api)await api.restore(saved.filters,valid);}
    else if(tab==='partits'){const api=await until(()=>root.ZonaOKRecentViewState);if(valid()&&api)await api.restore(saved.filters,valid);}
    else if(tab==='classificacions'&&saved.filters){
     const scope=saved.filters.scope==='all'?'#standing-all':'#standing-favorites';
     q(scope)?.click();
     inputValue('#standing-club-filter',saved.filters.club);inputValue('#standing-category-filter',saved.filters.category);
    }else if(/^favteam\d+$/.test(tab)&&['standings','goals','player','forecast'].includes(saved.filters?.pane)){
     await until(()=>valid()&&root.ZonaOKFavoriteQuickRestore?.(saved.filters.pane),2500);
    }else if(saved.filters?.week&&/^20\d\d-\d\d-\d\d$/.test(saved.filters.week)){
     const current=root.ZonaOKCurrentWeek?.(),weeks=(Date.parse(saved.filters.week)-Date.parse(current))/(7*86400000);
     if(Number.isInteger(weeks)&&Math.abs(weeks)<=52&&weeks!==0&&root.ZonaOKWeekGesture?.enabled())root.ZonaOKWeekGesture.change(weeks);
    }
   }else{
    const api=await until(()=>root.ZonaOKPlayersViewState);
    if(!cancelled&&api)await until(()=>api.restore(saved.filters),2500);
   }
   if(cancelled)return;
   // Let asynchronous catalogue/filter rendering settle. Stop as soon as the
   // document is tall enough, but never block navigation waiting for data.
   const y=Number.isFinite(saved.scroll)?Math.max(0,Math.min(1000000,saved.scroll)):0;
   if(y>0){
    await until(()=>doc.documentElement.scrollHeight-root.innerHeight>=y-2,2500);
    if(!cancelled)requestAnimationFrame(()=>{if(!cancelled)root.scrollTo({top:y,behavior:'instant'})});
   }
   const inside=cappedScroll(saved.innerScroll);
   if(inside>0){
    const scroller=await until(()=>{const e=innerScroller(view());return e&&e.scrollHeight-e.clientHeight>=inside-2?e:null},2500);
    if(scroller&&!cancelled)scroller.scrollTo({top:inside,behavior:'instant'});
   }
  }catch{/* A stale query or unavailable catalogue must fall back to the ordinary view. */}
  finally{restoring=false;if(!cancelled)queue();}
 }
 // A deliberate touch or keypress always wins over a delayed restore.
 const cancel=e=>{if(restoring&&e.isTrusted){cancelled=true;restoring=false;queue()}};
 doc.addEventListener('pointerdown',cancel,true);doc.addEventListener('keydown',cancel,true);
 doc.addEventListener('click',queue,true);doc.addEventListener('input',queue,true);doc.addEventListener('change',queue,true);
 root.addEventListener('scroll',queue,{passive:true});
 doc.addEventListener('scroll',queue,{capture:true,passive:true});
 const observer=new MutationObserver(queue);observer.observe(doc.body,{attributes:true,attributeFilter:['class','data-zok-ui-tab']});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)save(true);else if(!restoring)queue()});
 root.addEventListener('pagehide',()=>save(true));
 root.addEventListener('pageshow',e=>{if(e.persisted&&!restoring)queue()});
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>setTimeout(restore,0),{once:true});
 else setTimeout(restore,0);
})(window,document);
