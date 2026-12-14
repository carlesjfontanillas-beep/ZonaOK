/* Navegació compartida de les dues pàgines de configuració.
   No toca imports, estat de notificacions ni dades esportives. */
(()=>{'use strict';
const version='20261126-disseny1';
function go(tab){if(tab==='players'){location.href='jugadors.html?v=20261201-classificacions-verificades2';return}const u=new URL('index.html',location.href);u.searchParams.set('v',version);if(tab!=='home')u.searchParams.set('tab',tab);location.href=u.href}
function installClearFilters(){
 const style=document.createElement('style');style.textContent=`
 .zok-clear-field{position:relative;display:block;min-width:0;width:100%;flex:1}
 .zok-suggest-wrap.zok-clear-field{position:relative}
 .zok-clear-field>input[type=search]{padding-right:30px!important;box-sizing:border-box}
 .zok-clear-field>input[type=search]::-webkit-search-cancel-button{display:none;-webkit-appearance:none}
 .zok-clear-field>input[type=search]::-webkit-search-decoration{-webkit-appearance:none}
 .zok-clear-field>button.zok-clear-filter{position:absolute!important;right:5px!important;top:21px!important;transform:translateY(-50%);display:grid;place-items:center;width:25px!important;height:25px!important;min-height:0!important;min-width:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:50%!important;background:#7597b044!important;color:#eaf5ff!important;font-size:19px!important;line-height:1!important;z-index:2;cursor:pointer;box-shadow:none!important}
 .zok-clear-field>input:placeholder-shown~button.zok-clear-filter,.zok-clear-field>input:disabled~button.zok-clear-filter{display:none!important}
 .zok-clear-field>input.zok-favorite-category-search{width:100%!important;margin:0!important}
 .zok-clear-field.zok-clear-favorite{width:calc(100% - 24px);margin:10px 12px}
 .zok-clear-field>input.zok-push-search{width:100%}
 `;document.head.append(style);
 const selector='input[type="search"]';
 function attach(input){
  if(input.dataset.zokClearReady)return;
  input.dataset.zokClearReady='1';
  let wrap=input.parentElement;
  if(!wrap.classList.contains('zok-suggest-wrap')){
   wrap=document.createElement('div');input.before(wrap);wrap.append(input);
   if(input.classList.contains('zok-favorite-category-search'))wrap.classList.add('zok-clear-favorite');
  }
  wrap.classList.add('zok-clear-field');
  const b=document.createElement('button');b.type='button';b.className='zok-clear-filter';b.textContent='×';b.title='Esborrar filtre';b.setAttribute('aria-label','Esborrar '+(input.getAttribute('aria-label')||input.placeholder||'filtre'));
  b.addEventListener('pointerdown',e=>e.preventDefault());
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));input.blur();});
  input.after(b);
  const position=()=>{if(input.isConnected&&b.isConnected)b.style.setProperty('top',(input.offsetTop+input.offsetHeight/2)+'px','important')};
  if(typeof ResizeObserver!=='undefined'){const ro=new ResizeObserver(()=>{if(!input.isConnected){ro.disconnect();return}position()});ro.observe(input)}
  position();
 }
 const scan=()=>document.querySelectorAll(selector).forEach(attach);
 scan();new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1){if(n.matches(selector))attach(n);n.querySelectorAll(selector).forEach(attach)}}).observe(document.body,{childList:true,subtree:true});
}
const fixedNavIcons=Object.freeze({
 "resultats": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"32\" height=\"32\" style=\"display:block;margin:auto\" fill=\"none\" aria-hidden=\"true\"><rect x=\"8\" y=\"6\" width=\"48\" height=\"52\" rx=\"6\" stroke=\"#fbc252\" stroke-width=\"3\"/><path d=\"M15 19l4 4 7-8M33 19h15\" stroke=\"#9ab6cf\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"20\" cy=\"33\" r=\"5\" fill=\"#52cf85\"/><path d=\"M33 33h15\" stroke=\"#52cf85\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"20\" cy=\"47\" r=\"5\" stroke=\"#fbc252\" stroke-width=\"2\"/><path d=\"M20 43v4l3 2M33 47h15\" stroke=\"#fbc252\" stroke-width=\"2.5\" stroke-linecap=\"round\"/></svg>",
 "classificacions": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"32\" height=\"32\" style=\"display:block;margin:auto\" aria-hidden=\"true\"><g fill=\"#fbc252\" font-size=\"12\" font-weight=\"bold\" font-family=\"system-ui,sans-serif\"><text x=\"8\" y=\"13\">1</text><text x=\"8\" y=\"27\">2</text><text x=\"8\" y=\"41\">3</text></g><path d=\"M20 9h20M20 23h20M20 37h20\" stroke=\"#b6d2e5\" stroke-width=\"4\" stroke-linecap=\"round\" fill=\"none\"/></svg>",
 "players": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"32\" height=\"32\" style=\"display:block;margin:auto\" aria-hidden=\"true\"><circle cx=\"15\" cy=\"12\" r=\"7\" stroke=\"#fbc252\" stroke-width=\"2.5\" fill=\"none\"/><path d=\"M3 36v-5q0-10 12-10t12 10v5\" stroke=\"#fbc252\" stroke-width=\"2.5\" fill=\"none\" stroke-linecap=\"round\"/><rect x=\"29\" y=\"28\" width=\"4\" height=\"13\" rx=\"1\" fill=\"#9ab6cf\"/><rect x=\"35\" y=\"20\" width=\"4\" height=\"21\" rx=\"1\" fill=\"#9ab6cf\"/><rect x=\"41\" y=\"12\" width=\"4\" height=\"29\" rx=\"1\" fill=\"#fbc252\"/></svg>"
});
function installResultsIcon(){
 const selector='.zok-bottom-nav button[data-tab="resultats"], .zok-bottom-nav #zok-nav-resultats-7dies, .zok-jp-bottom #zok-nav-resultats-7dies';
 const scan=()=>document.querySelectorAll(selector).forEach(b=>{
  const span=b.querySelector('span');if(!span||b.dataset.zokMatchesIcon&&span.querySelector('svg'))return;
  b.dataset.zokMatchesIcon='1';span.setAttribute('aria-hidden','true');
  span.innerHTML=fixedNavIcons.resultats;
 });
 scan();new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});
 window.addEventListener('pageshow',scan);
}
function installStandingsIcon(){
 const selector='button[data-tab="classificacions"]';
 const scan=()=>document.querySelectorAll(selector).forEach(b=>{
  if(!b.closest('.zok-bottom-nav,.zok-jp-bottom'))return;
  const span=b.querySelector('span');if(!span||b.dataset.zokStandingsIcon&&span.querySelector('svg'))return;
  b.dataset.zokStandingsIcon='1';span.setAttribute('aria-hidden','true');
  span.innerHTML=fixedNavIcons.classificacions;
 });
 scan();new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});
 window.addEventListener('pageshow',scan);
}
function installPlayersIcon(){
 const selector='button[data-tab="players"],button#zok-nav-jugadors';
 const scan=()=>document.querySelectorAll(selector).forEach(b=>{
  if(!b.closest('.zok-bottom-nav,.zok-jp-bottom'))return;
  const span=b.querySelector('span');if(!span||b.dataset.zokPlayersIcon&&span.querySelector('svg'))return;
  b.dataset.zokPlayersIcon='1';span.setAttribute('aria-hidden','true');
  span.innerHTML=fixedNavIcons.players;
 });
 scan();new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});
 window.addEventListener('pageshow',scan);
}
function installNavLetters(){
 const style=document.createElement('style');style.textContent=`
 .zok-nav-fixed .navbtn[data-zok-nav-letter]{position:relative!important}
 .zok-nav-fixed .navbtn[data-zok-nav-letter]::after{content:attr(data-zok-nav-letter);position:absolute;bottom:4px;left:50%;transform:translateX(-50%);min-width:12px;padding:0 2px;text-align:center;color:#fbc252;background:#173a57;border-radius:4px;font-size:12px;font-weight:900;line-height:13px;pointer-events:none;z-index:2;text-shadow:0 1px 2px #071e30}
 .zok-nav-fixed .navbtn[data-zok-nav-letter]>strong{display:none!important}
 `;document.head.append(style);
 const selectors=[['.zok-eq-nav','E'],['button[data-tab="classificacions"]','C'],['button[data-tab="resultats"],#zok-nav-resultats-7dies','P'],['button[data-tab="players"],#zok-nav-jugadors','J']];
 const scan=()=>{for(const [selector,letter] of selectors)document.querySelectorAll(selector).forEach(b=>{if(b.closest('.zok-nav-fixed')&&b.dataset.zokNavLetter!==letter)b.dataset.zokNavLetter=letter;});};
 scan();new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});
 window.addEventListener('pageshow',scan);
}
function mount(){
 installClearFilters();installResultsIcon();installStandingsIcon();installPlayersIcon();installNavLetters();
 const mast=document.querySelector('main.app > .mast');
 if(!mast)return;
 // En Resultats, els accessos de capçalera han de sortir del mode de resultats.
 if(document.getElementById('home-cards'))mast.addEventListener('click',e=>{
  if(!document.body.classList.contains('zok-recent-mode')||!e.target.closest('.zok-home-top,#refresh-home'))return;
  // El refresc públic ha de mantenir Resultats i recarregar els seus JSON.
  if(e.target.closest('#refresh-home')&&!window.ZonaOKAdminDevice?.allowed())return;
  document.body.classList.remove('zok-recent-mode');const panel=document.getElementById('zok-resultats-7dies');if(panel)panel.hidden=true;
 },true);
 if(!document.querySelector('main.zok-favorites-app')||document.querySelector('.zok-bottom-nav'))return;
 const nav=document.createElement('nav');nav.className='bottom zok-bottom-nav';nav.setAttribute('aria-label','Consultes ràpides');
 const scroll=document.createElement('div');scroll.className='zok-nav-scroll';scroll.setAttribute('aria-label','Clubs i equips favorits');
 const host=document.createElement('div');host.className='navgrid';scroll.append(host);
 const divider=document.createElement('span');divider.className='zok-nav-divider';divider.setAttribute('aria-hidden','true');
 const fixed=document.createElement('div');fixed.className='zok-nav-fixed';
 for(const [tab,label,letter] of [['classificacions','Classificacions','C'],['resultats','Resultats','P'],['players','Jugadors','J']]){
  const b=document.createElement('button');b.type='button';b.className='navbtn';b.dataset.tab=tab;b.title=label;b.setAttribute('aria-label',label);
  b.dataset.zokNavLetter=letter;const span=document.createElement('span');span.innerHTML=fixedNavIcons[tab];span.setAttribute('aria-hidden','true');b.append(span);fixed.append(b)
 }
 nav.append(scroll,divider,fixed);document.body.append(nav);
 const render=()=>window.ZonaOKSharedNav?.render(host);
 render();void window.ZonaOKSharedNav?.loadLogos().then(render);window.addEventListener('zonaok:federacio-dades',render);window.addEventListener('zonaok:favorites-updated',render);window.addEventListener('storage',render);window.addEventListener('pageshow',render);
 document.addEventListener('change',e=>{if(e.target.matches('input[type="checkbox"],input[type="color"],input.zok-favorite-child-name'))requestAnimationFrame(render)});
 nav.addEventListener('click',e=>{const b=e.target.closest('button[data-tab]');if(b)go(b.dataset.tab)});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();