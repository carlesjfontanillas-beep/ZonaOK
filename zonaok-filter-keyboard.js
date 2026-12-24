/* ZonaOK — focus dels filtres quan el teclat virtual redueix l’àrea visible. */
(function(){
 'use strict';
 const main=document.querySelector('main.app');if(!main)return;
 // Keep a text filter within the keyboard-visible part of the screen. A
 // hardware keyboard, desktop focus, toolbar resize and pinch zoom must NOT
 // cause the page to move. Only keyboard-size viewport reductions do.
 const textFilters='#jp-search-panel #jp-search,#jp-search-panel .zok-jp-filters input,#zok-equips-page .zok-eq-filters input,#standings-filters input,#zok-resultats-7dies .zok-recent-filters input,#zok-cir-tools #zok-cir-search,.zok-favorites-app .zok-favorite-category-search,#jugadors-favorits .zok-jp-search-line input[type="search"],.zok-favorites-app input[type="search"],.zok-favorites-app input[type="text"]';
 const style=document.createElement('style');style.textContent=`html.zok-filter-keyboard-active:has(body[data-zok-ui-tab="classificacions"]),html.zok-filter-keyboard-active:has(body[data-zok-ui-tab="classificacions"]) body{scroll-snap-type:none!important}main.app [data-zok-keyboard-menu]{max-height:var(--zok-keyboard-menu-max)!important;overflow-y:auto!important}@media(pointer:coarse){:is(${textFilters}){font-size:16px!important}}`;document.head.append(style);
 const vv=window.visualViewport;
 const favorites=main.matches('.zok-favorites-app')?main.querySelector('#favorites-groups'):null;
 const touchDevice=()=>navigator.maxTouchPoints>0||window.matchMedia('(pointer:coarse)').matches;
 const viewport=()=>({top:vv?.offsetTop||0,height:vv?.height||window.innerHeight,width:vv?.width||window.innerWidth,scale:vv?.scale||1});
 let fullHeight=Math.max(window.innerHeight,viewport().height),fullWidth=viewport().width;
 let focused=null,settleTimer=0,settleUntil=0,limitedMenu=null,menuHeight=0;
 function releaseMenu(){
  if(limitedMenu){limitedMenu.removeAttribute('data-zok-keyboard-menu');limitedMenu.style.removeProperty('--zok-keyboard-menu-max');}
  limitedMenu=null;menuHeight=0;
 }
 function isTextFilter(node){
  return node instanceof HTMLInputElement&&['search','text','tel','number','email','url'].includes(node.type)&&node.matches(textFilters)&&!node.disabled&&!node.readOnly;
 }
 function releaseFavoriteSpace(){favorites?.style.removeProperty('--zok-fav-keyboard-space');}
 function clearFocus(){
  focused=null;releaseFavoriteSpace();clearTimeout(settleTimer);settleTimer=0;settleUntil=0;releaseMenu();document.documentElement.classList.remove('zok-filter-keyboard-active');
 }
 function usableViewport(v){
  let top=v.top,bottom=v.top+v.height;
  // Fixed chrome can be outside the visual viewport on iOS while the
  // keyboard is visible. Reserve only the portions actually on screen.
  const mast=main.querySelector(':scope > .mast'),footer=document.querySelector('.zok-bottom-nav:not([hidden])');
  const h=mast?.getBoundingClientRect(),f=footer?.getBoundingClientRect();
  if(h&&h.top<bottom&&h.bottom>top&&h.height>0)top=Math.max(top,h.bottom);
  if(f&&f.top<bottom&&f.bottom>top&&f.height>0&&f.top>top)bottom=Math.min(bottom,f.top);
  return {top:top+7,bottom:bottom-7};
 }
 function clampSuggestions(input,bottom){
  const menu=input.closest('.zok-suggest-wrap')?.querySelector('.zok-suggestions')||input.closest('.zok-eq-field')?.querySelector('.zok-eq-options');
  if(!menu){releaseMenu();return;}
  if(menu!==limitedMenu){releaseMenu();limitedMenu=menu;menuHeight=parseFloat(getComputedStyle(menu).maxHeight)||220;}
  const space=Math.max(0,bottom-input.getBoundingClientRect().bottom-5);
  menu.setAttribute('data-zok-keyboard-menu','');
  menu.style.setProperty('--zok-keyboard-menu-max',Math.min(menuHeight,space)+'px');
 }
 function centerFilter(){
  settleTimer=0;
  const input=focused,v=viewport();
  if(!input||document.activeElement!==input||!input.isConnected||!input.getClientRects().length){clearFocus();return;}
  // Do not mistake zooming or closing/reopening a collapsed panel for a keyboard.
  if(!touchDevice()||Math.abs(v.scale-1)>.02||fullHeight-v.height<100){releaseFavoriteSpace();releaseMenu();document.documentElement.classList.remove('zok-filter-keyboard-active');return;}
  document.documentElement.classList.add('zok-filter-keyboard-active');
  const bounds=usableViewport(v);
  if(bounds.bottom-bounds.top<70){releaseMenu();return;}
  if(favorites){
   // A nested favorites accordion is an independent scrolling area. First
   // make the text field visible within each scrollable ancestor (including
   // the sticky group title), then center it in the keyboard-visible page.
   favorites.style.setProperty('--zok-fav-keyboard-space',Math.ceil(fullHeight-v.height)+'px');
   for(let p=input.parentElement;p&&p!==main;p=p.parentElement){
    if(!/(auto|scroll)/.test(getComputedStyle(p).overflowY)||p.scrollHeight<=p.clientHeight+1)continue;
    const box=p.getBoundingClientRect(),r=input.getBoundingClientRect();
    const sticky=p.matches('.zok-foldable')?p.querySelector(':scope > h2')?.getBoundingClientRect():null;
    const top=Math.max(box.top+7,sticky?sticky.bottom+7:box.top+7),bottom=box.bottom-7;
    if(r.top<top)p.scrollTop+=r.top-top;
    else if(r.bottom>bottom)p.scrollTop+=r.bottom-bottom;
   }
  }
  const r=input.getBoundingClientRect();
  const delta=r.top+r.height/2-(bounds.top+bounds.bottom)/2;
  // Let the browser settle first; one non-animated scroll only when needed.
  // Normal document bounds clamp the movement when a field is already at the top.
  if(Math.abs(delta)>10)window.scrollBy({top:Math.round(delta),behavior:'instant'});
  requestAnimationFrame(()=>{
   if(input!==focused||document.activeElement!==input)return;
   if(favorites){
    const b=usableViewport(viewport()),r=input.getBoundingClientRect();
    const left=r.top+r.height/2-(b.top+b.bottom)/2;
    const group=input.closest('.zok-foldable');
    // If document scroll hit its limit, use the group's own scroll range
    // as a fallback without disturbing focus or typed text.
    if(group&&Math.abs(left)>10&&group.scrollHeight>group.clientHeight+1){
     const old=group.scrollTop;group.scrollTop=Math.max(0,Math.min(group.scrollHeight-group.clientHeight,old+left));
    }
   }
   clampSuggestions(input,usableViewport(viewport()).bottom);
  });
 }
 function scheduleCenter(){
  clearTimeout(settleTimer);settleTimer=setTimeout(centerFilter,110);
 }
 function onViewportResize(){
  const v=viewport();
  if(Math.abs(v.width-fullWidth)>40&&Math.abs(v.scale-1)<.02){
   // Orientation/layout changes invalidate the old full-height baseline.
   fullWidth=v.width;fullHeight=Math.max(window.innerHeight,v.height);
  }else if(!focused||fullHeight-v.height<100)fullHeight=Math.max(fullHeight,window.innerHeight,v.height);
  if(focused){settleUntil=performance.now()+450;scheduleCenter();}
 }
 document.addEventListener('focusin',event=>{
  if(!isTextFilter(event.target)){clearFocus();return;}
  clearFocus();focused=event.target;
  const v=viewport();fullHeight=Math.max(fullHeight,window.innerHeight,v.height);
  settleUntil=performance.now()+650;scheduleCenter();
 },true);
 document.addEventListener('focusout',event=>{if(event.target===focused)clearFocus()},true);
 // Safari often pans its visual viewport during the first keyboard animation.
 // Listen only during that settling window, not to ordinary user scrolling.
 vv?.addEventListener('resize',onViewportResize);
 vv?.addEventListener('scroll',()=>{if(focused&&performance.now()<settleUntil)scheduleCenter()});
 window.addEventListener('resize',onViewportResize);
 window.addEventListener('pagehide',clearFocus);

})();
