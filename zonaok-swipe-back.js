/* ZonaOK: swipe horizontal changes weeks in match lists, or returns from consultations.
   Keep intentional horizontal table/toolbar scrolling, pinch and unsaved editors intact. */
(()=>{
'use strict';
const q=(s,r=document)=>r.querySelector(s),visible=e=>!!e&&e.getClientRects().length>0&&!e.closest('[hidden]');
const all=(s,r=document)=>Array.from(r.querySelectorAll(s));
const topView=()=>document.body.classList.contains('zok-eq-mode')?'equips':document.body.classList.contains('zok-recent-mode')?'partits':document.body.dataset.zokUiTab||'home';
const history=[],tabs=new WeakMap();let current=topView(),returning=false,gesture=null,blockedUntil=0,point=null;
const navFor=t=>t==='home'?q('.zok-header-actions [data-tab="home"]'):t==='equips'?q('.zok-bottom-nav .zok-eq-nav'):t==='partits'?q('#zok-nav-resultats-7dies'):q('.zok-bottom-nav [data-tab="'+CSS.escape(t)+'"]');
function sync(){const next=topView();if(next===current)return;if(!returning){if(history.at(-1)!==current)history.push(current);if(history.length>30)history.shift();}current=next;returning=false;}
new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class','data-zok-ui-tab']});
const backTab=d=>{const stack=tabs.get(d)||[];while(stack.length){const b=stack.pop();if(b.isConnected&&b.getAttribute('aria-selected')!=='true')return b;}return null;};
let goingBack=false;
document.addEventListener('click',e=>{
 const b=e.target.closest?.('.zok-ranking-dialog [role="tab"]');if(!b||goingBack)return;
 const d=b.closest('.zok-ranking-dialog'),prev=q('[role="tab"][aria-selected="true"]',d);if(!prev||prev===b)return;
 const stack=tabs.get(d)||[];stack.push(prev);tabs.set(d,stack);
},true);
// Season favorites deliberately keep the entire list. Navigate to the nearest
// week WITH a match in the requested direction without hiding any fixtures.
let seasonAnchor=null;
function weekForCard(card){
 let iso=String(card.dataset.zokAgendaTime||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)){
  try{iso=String(JSON.parse(card.dataset.zokPlanning||'{}').date||'')}catch(_){return ''}
 }
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
 const day=new Date(iso+'T12:00:00Z');if(!Number.isFinite(+day))return '';
 day.setUTCDate(day.getUTCDate()-((day.getUTCDay()+6)%7));return day.toISOString().slice(0,10);
}
function seasonWeek(step){
 const list=q('#results-list');if(!list||!visible(list))return;
 const rows=all(':scope > .match,:scope > [data-zok-agenda-time]',list).filter(visible).map(card=>({card,week:weekForCard(card)})).filter(r=>r.week);
 if(!rows.length)return;
 const mast=q('main.app>.mast'),header=Math.max(0,mast?.getBoundingClientRect().bottom||0)+7;
 const bottom=q('.zok-bottom-nav')?.getBoundingClientRect().top||innerHeight;
 const first=rows.find(r=>r.card.getBoundingClientRect().bottom>header&&r.card.getBoundingClientRect().top<bottom)||rows[0];
 const last=seasonAnchor,position=window.scrollY;
 const base=last&&last.list===list&&last.tab===topView()&&last.card.isConnected&&Math.abs(position-last.y)<3?last.week:first.week;
 const weeks=[...new Set(rows.map(r=>r.week))].sort(),index=weeks.indexOf(base),next=weeks[index+step];
 if(!next)return;
 const target=rows.find(r=>r.week===next).card;
 const original=target.style.scrollMarginTop;target.style.scrollMarginTop=header+'px';
 target.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
 target.style.scrollMarginTop=original;
 seasonAnchor={list,tab:topView(),card:target,week:next,y:window.scrollY};
}
function backFor(target){
 const dialogs=all('dialog[open]').filter(visible),d=dialogs.at(-1);
 if(d){
  if(!d.contains(target))return null;
  // Only known consultation dialogs: never close an editable form by accident.
  if(!d.matches('.zok-ranking-dialog,.zok-eq-dialog,.zok-af-dialog,.zok-standing-history'))return null;
 }
 const pane=d||q('.zok-favorite-inline-host');
 if(pane){
  const phase=q('.zok-phase-drill-back',pane);if(visible(phase))return ()=>phase.click();
  const ranking=pane.matches('.zok-ranking-dialog')?pane:q('.zok-ranking-dialog',pane);
  if(ranking&&(tabs.get(ranking)||[]).some(b=>b.isConnected&&b.getAttribute('aria-selected')!=='true'))return ()=>{const b=backTab(ranking);if(b){goingBack=true;try{b.click()}finally{goingBack=false;}}};
  if(d){const b=q('.zok-eq-close,.zok-af-close,.zok-ranking-back,button[aria-label="Torna enrere"]',d);return visible(b)?()=>b.click():null;}
  if(typeof pane.zokClose==='function')return ()=>pane.zokClose();
 }
 const profile=q('#jp-profile .zok-jp-profile-back');
 if(visible(profile)){const b=all('button',profile).filter(visible).at(-1);if(b)return ()=>b.click();}
 sync();
 // The ordinary calendar takes priority over navigation history. The
 // favorites' whole-season list jumps between match weeks, not tabs.
 if(!d&&!pane&&window.ZonaOKWeekGesture?.enabled()&&!['equips','partits'].includes(current))return direction=>window.ZonaOKWeekGesture.change(direction);
 if(!d&&!pane&&(/^(?:favteam\d+|grupalevi|grupinfantil)$/.test(current))&&visible(q('#results-list')))return direction=>seasonWeek(direction);
 if(history.length&&current!=='home')return ()=>{while(history.length){const prior=history.pop(),b=navFor(prior);if(prior===current||!b)continue;returning=true;b.click();sync();returning=false;break;}};
 return null;
}
function horizontalOwner(target){
 if(target.closest('input,textarea,select,[contenteditable],.zok-nav-scroll,.zok-week-nav,[role="slider"],.zok-photo-editor,.zok-promo-carousel'))return true;
 const cell=target.closest('th,td');
 if(cell?.closest('.zok-ranking-table')&&cell.cellIndex>=2)return true;
 for(let n=target;n&&n!==document.body;n=n.parentElement){
  if(n.matches('.zok-ranking-scroll:not(.zok-pref-panel)')&&cell&&cell.cellIndex<2)continue;
  const c=getComputedStyle(n);if(/auto|scroll/.test(c.overflowX)&&n.scrollWidth>n.clientWidth+3)return true;
 }
 return false;
}
document.addEventListener('touchstart',e=>{
 gesture=null;if(e.touches.length!==1||horizontalOwner(e.target))return;
 const t=e.touches[0];if(t.clientX<10||t.clientX>innerWidth-10)return;
 const back=backFor(e.target);if(back)gesture={id:t.identifier,x:t.clientX,y:t.clientY,back,mode:''};
},{capture:true,passive:true});
document.addEventListener('touchmove',e=>{
 if(!gesture)return;if(e.touches.length!==1){gesture=null;return;}
 const t=e.touches[0],g=gesture;if(t.identifier!==g.id){gesture=null;return;}
 const dx=Math.abs(t.clientX-g.x),dy=Math.abs(t.clientY-g.y);
 if(!g.mode&&Math.max(dx,dy)>14){if(dx>dy*1.6)g.mode='back';else{gesture=null;return;}}
 if(g.mode==='back'){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();}
},{capture:true,passive:false});
document.addEventListener('touchend',e=>{
 const g=gesture;gesture=null;if(!g||e.touches.length)return;
 const t=Array.from(e.changedTouches).find(x=>x.identifier===g.id);if(!t)return;
 const dx=Math.abs(t.clientX-g.x),dy=Math.abs(t.clientY-g.y);
 if(g.mode!=='back')return;
 if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();if(dx<65||dx<dy*1.6)return;blockedUntil=performance.now()+400;point={x:t.clientX,y:t.clientY};g.back(t.clientX<g.x?1:-1);
},{capture:true,passive:false});
document.addEventListener('touchcancel',()=>{gesture=null},{capture:true,passive:true});
document.addEventListener('click',e=>{if(e.detail&&point&&performance.now()<blockedUntil&&Math.hypot(e.clientX-point.x,e.clientY-point.y)<35){e.preventDefault();e.stopImmediatePropagation();}},true);
})();
