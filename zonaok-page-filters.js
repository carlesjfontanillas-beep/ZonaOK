/* ZonaOK: one compact, accessible filter disclosure for the four query pages.
   Keep the existing selection, favorites and period controls in place. */
(function(){
 'use strict';
 const main=document.querySelector('main.app');if(!main)return;
 const key='zonaok.query.filters.v1.';
 const state=new Map(),buttons=new Map();
 const pages=[
  {id:'zok-equips-page',key:'equips',header:'.zok-eq-pageheading',targets:'.zok-eq-filters,.zok-eq-body > .zok-eq-tabs'},
  {id:'results-section',key:'classificacions',header:'.section-head',targets:'#standings-filters > :not(.zok-standing-scope)'},
  {id:'zok-resultats-7dies',key:'partits',header:'.section-head',targets:'.zok-recent-filters'},
  {id:'jp-search-panel',key:'jugadors',header:'.section-head',targets:'.zok-jp-segment,.zok-jp-search-line,.zok-jp-filters,#jp-suggestions'}
 ];
 const style=document.createElement('style');style.id='zok-query-filters-style';style.textContent=`
 /* A secondary Inici/close button is redundant in Classificacions: the global
    home icon still works, and the original element remains for app handlers. */
 html body[data-zok-ui-tab="classificacions"] main.app #results-section>.section-head>#close-results{display:none!important}
 html body:not([data-zok-ui-tab="classificacions"]) main.app #results-section .zok-filter-toggle{display:none!important}
 html body main.app :is(#zok-equips-page>.zok-eq-pageheading,#zok-resultats-7dies>.section-head,#jp-search-panel>.section-head,#results-section>.section-head)>.zok-filter-toggle{
  display:inline-grid!important;place-items:center;flex:0 0 30px!important;
  width:30px!important;height:30px!important;min-width:30px!important;
  min-height:30px!important;max-height:30px!important;box-sizing:border-box!important;
  margin:0 0 0 auto!important;padding:0!important;border:1px solid #fbc25288!important;
  border-radius:8px!important;background:transparent!important;color:#fbc252!important;
  cursor:pointer;line-height:1!important;transition:background-color .15s ease;
 }
 .zok-filter-toggle svg{width:18px;height:18px;display:block;transition:transform .15s ease;flex:none}
 .zok-filter-toggle[aria-expanded="false"] svg{transform:rotate(180deg)}
 .zok-filter-toggle:focus-visible{outline:2px solid #fbc252;outline-offset:2px}
 .zok-filter-toggle:hover{background:#fbc25214!important}
 html body main.app #zok-equips-page>.zok-eq-pageheading>small{flex:1;min-width:0}
 html body main.app #zok-resultats-7dies>.section-head>.section-tag{margin-left:auto!important}
 html body main.app #zok-resultats-7dies>.section-head>.zok-filter-toggle{margin-left:0!important}
 html body main.app #zok-equips-page.zok-filters-collapsed :is(.zok-eq-filters,.zok-eq-body > .zok-eq-tabs),
 html body[data-zok-ui-tab="classificacions"] main.app #results-section.zok-filters-collapsed #standings-filters > :not(.zok-standing-scope),
 html body main.app #zok-resultats-7dies.zok-filters-collapsed .zok-recent-filters,
 html body main.app #jp-search-panel.zok-filters-collapsed :is(.zok-jp-segment,.zok-jp-search-line,.zok-jp-filters,#jp-suggestions){display:none!important}
 html body[data-zok-ui-tab="classificacions"] main.app #results-section.zok-filters-collapsed #standings-filters{row-gap:0!important}
 @media(max-width:350px){
  html body main.app :is(#zok-equips-page>.zok-eq-pageheading,#zok-resultats-7dies>.section-head,#jp-search-panel>.section-head,#results-section>.section-head)>.zok-filter-toggle{flex:0 0 30px!important}
  html body main.app #zok-resultats-7dies>.section-head>.section-tag{padding-inline:4px!important;font-size:10px!important}
 }
 @media(prefers-reduced-motion:reduce){.zok-filter-toggle svg{transition:none}}
 `;document.head.append(style);
 function saved(k){try{return sessionStorage.getItem(key+k)==='1'}catch{return false}}
 function update(p,collapsed,persist=true){
  state.set(p.key,collapsed);const panel=document.getElementById(p.id),button=buttons.get(p.key);if(!panel||!button)return;
  if(collapsed&&panel.querySelector(p.targets)?.contains(document.activeElement))button.focus({preventScroll:true});
  if(collapsed&&[...panel.querySelectorAll(p.targets)].some(n=>n.contains(document.activeElement)))button.focus({preventScroll:true});
  panel.classList.toggle('zok-filters-collapsed',collapsed);
  button.setAttribute('aria-expanded',String(!collapsed));
  button.title=button.getAttribute('aria-expanded')==='true'?'Amaga els filtres':'Mostra els filtres';
  button.setAttribute('aria-label',button.title);
  if(persist)try{sessionStorage.setItem(key+p.key,collapsed?'1':'0')}catch{}
 }
 function mount(p){
  const panel=document.getElementById(p.id),header=panel?.querySelector(':scope > '+p.header);
  if(!panel||!header)return;
  let btn=header.querySelector(':scope > .zok-filter-toggle');
  if(!btn){
   btn=document.createElement('button');btn.type='button';btn.className='zok-filter-toggle';
   btn.id='zok-filters-toggle-'+p.key;
   // Up when expanded, down when collapsed; the glyph is a compact gold chevron.
   btn.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 15 6-6 6 6"/></svg>';
   header.append(btn);
   btn.addEventListener('click',()=>update(p,!state.get(p.key)));
   if(p.key==='equips'){
    // An empty favorite slot explicitly opens the finder; expose it before
    // the existing handler focuses the Club input.
    panel.addEventListener('click',e=>{if(e.target.closest('.zok-eq-quick .empty')&&state.get(p.key))update(p,false)},true);
   }
  }
  buttons.set(p.key,btn);
  const controls=[...panel.querySelectorAll(p.targets)].map((node,i)=>{
   if(!node.id)node.id='zok-query-filter-'+p.key+'-'+i;
   return node.id;
  });
  if(controls.length)btn.setAttribute('aria-controls',controls.join(' '));
  update(p,state.has(p.key)?state.get(p.key):saved(p.key),false);
 }
 function sync(){for(const p of pages)mount(p)}
 let pending=false;
 function queue(){if(pending)return;pending=true;queueMicrotask(()=>{pending=false;sync()})}
 // P and E are created later than the initial page, while E replaces its own
 // list on each filter selection. Watch only added top-level panels/list roots.
 const observer=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'&&([...r.addedNodes].some(n=>n.nodeType===1&&!n.classList.contains('zok-filter-toggle')))))queue()});
 observer.observe(main,{childList:true});
 let eqObserved=null;
 function syncEq(){const eq=document.querySelector('#zok-equips-page>.zok-eq-body');if(eq&&eq!==eqObserved){eqObserved=eq;observer.observe(eq,{childList:true})}}
 const boot=()=>{sync();syncEq();};
 new MutationObserver(boot).observe(main,{childList:true});
 const standings=document.getElementById('standings-filters');if(standings)observer.observe(standings,{childList:true});
 boot();if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
})();
