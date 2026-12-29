(()=>{
'use strict';
const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/gi,' ').replace(/\s+/g,' ').trim().toUpperCase();
const state=()=>{try{return JSON.parse(localStorage.getItem('ZONAOK_FAVORITS_V1')||'{}')||{}}catch{return {}}};
function teamFromId(id,s){if(typeof id!=='string'||!id)return null;const p=id.split('|');return p.length>=3?{id,team:norm(p[1]),category:norm(p.slice(2).join('|')),name:String(s.teamNames?.[id]||'').trim()}:null}
function safe(url){return /^https:\/\/sidgad\.cloud\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(String(url||''))?url:''}
let logos={},rows=[];
function logoFor(name){
 if(typeof window.ZonaOKFavoriteLogoFor==='function'){const url=safe(window.ZonaOKFavoriteLogoFor(name));if(url)return url}
 const n=norm(name);
 if(/^(?:BAR|BARCA|FC BARCELONA|FCBETRANS|FCBETERANS)(?: |$)/.test(n))return 'https://sidgad.cloud/fecapa/images/logos_clubes/234.png';
 if(/^(?:CPSC|CP SANT CELONI|SANT CELONI)(?: |$)/.test(n))return 'https://sidgad.cloud/fecapa/images/logos_clubes/281.png';
 const s=state(),key=x=>norm(x).replace(/\s+[A-Z]$/,'').trim(),target=key(name);
 const match=x=>{const k=key(x);return k&&target&&(target===k||target.startsWith(k+' ')||k.startsWith(target+' '))};
 for(const [k,url] of Object.entries({...s.clubLogoUrls,...s.teamLogoUrls,...logos}))if(match(k)&&safe(url))return url;
 for(const r of rows)for(const side of ['home','away'])if(match(r?.[side])&&safe(r?.[side+'Logo']))return r[side+'Logo'];
 return '';
}

const ORDER_KEY='ZONAOK_NAV_ORDER_V1', bindings=new WeakMap();
function orderRead(){try{const a=JSON.parse(localStorage.getItem(ORDER_KEY)||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'):[]}catch{return []}}
function buttons(host){return Array.from(host.children).filter(b=>b.dataset.navOrderId)}
function visibleButtons(host){return buttons(host).filter(b=>!b.classList.contains('zok-nav-group-member'))}
function applyOrder(host){
 const list=buttons(host), rank=new Map(orderRead().map((id,i)=>[id,i]));
 const ordered=list.slice().sort((a,b)=>(rank.get(a.dataset.navOrderId)??Infinity)-(rank.get(b.dataset.navOrderId)??Infinity));
 if(ordered.some((b,i)=>b!==list[i]))ordered.forEach(b=>host.append(b));
}
function saveOrder(host){try{const visible=buttons(host).map(b=>b.dataset.navOrderId),set=new Set(visible),old=orderRead();let i=0;const merged=old.map(id=>set.has(id)?visible[i++]:id);merged.push(...visible.slice(i));localStorage.setItem(ORDER_KEY,JSON.stringify(merged))}catch{}}
function bindOrder(host){
 if(bindings.has(host))return bindings.get(host);
 if(!document.getElementById('zok-nav-order-style')){
  const css=document.createElement('style');css.id='zok-nav-order-style';css.textContent=
  '[data-nav-order-id]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none} [data-nav-order-id] img{-webkit-user-drag:none} [data-nav-order-id].zok-nav-moving{outline:2px solid #ffc76f!important;outline-offset:-3px;opacity:.72;cursor:grabbing!important} .zok-nav-reordering{cursor:grabbing!important}';
  document.head.append(css);
 }
 let drag=null, timer=0, frame=0, suppressUntil=0;
 const scroll=host.closest('.zok-nav-scroll')||host.parentElement;
 const status=document.createElement('span');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.style.cssText='position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none';host.parentElement.append(status);
 const announce=b=>{status.textContent=b.title+', posició '+(visibleButtons(host).indexOf(b)+1)+' de '+visibleButtons(host).length};
 function finish(commit){
  clearTimeout(timer);cancelAnimationFrame(frame);
  if(!drag)return;
  const {b,active,original}=drag;drag=null;
  if(!active)return;
  b.classList.remove('zok-nav-moving');host.classList.remove('zok-nav-reordering');
  if(commit){saveOrder(host);announce(b)}else if(original.every(x=>x.parentElement===host))original.forEach(x=>host.append(x));
  suppressUntil=Date.now()+850;
 }
 function place(x){
  if(!drag?.active)return;
  const list=visibleButtons(host).filter(b=>b!==drag.b);
  const target=list.find(b=>x<b.getBoundingClientRect().left+b.getBoundingClientRect().width/2);
  if(target){if(drag.b.nextElementSibling!==target)host.insertBefore(drag.b,target)}
  else if(host.lastElementChild!==drag.b)host.append(drag.b);
 }
 function edge(){
  if(!drag?.active)return;
  const r=scroll.getBoundingClientRect(), x=drag.x;
  if(x>=r.left-24&&x<r.left+26)scroll.scrollLeft-=5;
  else if(x<=r.right+24&&x>r.right-26)scroll.scrollLeft+=5;
  place(x);frame=requestAnimationFrame(edge);
 }
 function start(b,x,y,kind,id){
  finish(false);suppressUntil=0;
  if(!b||visibleButtons(host).length<2)return;
  drag={b,x,y,startX:x,startY:y,kind,id,active:false,original:buttons(host)};
  timer=setTimeout(()=>{
   if(!drag||!host.contains(b))return;
   drag.active=true;b.classList.add('zok-nav-moving');host.classList.add('zok-nav-reordering');
   status.textContent='Reordena '+b.title+' arrossegant a esquerra o dreta';
   frame=requestAnimationFrame(edge);
  },500);
 }
 function move(x,y,e){
  if(!drag)return;
  if(!drag.active){if(Math.hypot(x-drag.startX,y-drag.startY)>9)finish(false);return}
  if(e.cancelable)e.preventDefault();drag.x=x;drag.y=y;place(x);
 }
 const target=e=>e.target.closest?.('button[data-nav-order-id]');
 host.addEventListener('touchstart',e=>{if(e.touches.length!==1){finish(false);return}const t=e.changedTouches[0];start(target(e),t.clientX,t.clientY,'touch',t.identifier)},{passive:true});
 host.addEventListener('touchmove',e=>{if(drag?.kind!=='touch')return;const t=Array.from(e.touches).find(t=>t.identifier===drag.id);if(t)move(t.clientX,t.clientY,e)},{passive:false});
 host.addEventListener('touchend',e=>{if(drag?.kind!=='touch'||!Array.from(e.changedTouches).some(t=>t.identifier===drag.id))return;if(drag.active&&e.cancelable)e.preventDefault();finish(true)},{passive:false});
 host.addEventListener('touchcancel',()=>finish(false));
 host.addEventListener('mousedown',e=>{if(e.button!==0||e.sourceCapabilities?.firesTouchEvents)return;start(target(e),e.clientX,e.clientY,'mouse',0)});
 window.addEventListener('mousemove',e=>{if(drag?.kind==='mouse')move(e.clientX,e.clientY,e)});
 window.addEventListener('mouseup',()=>{if(drag?.kind==='mouse')finish(true)});
 window.addEventListener('blur',()=>finish(false));
 host.addEventListener('contextmenu',e=>{if(target(e))e.preventDefault()});
 host.addEventListener('dragstart',e=>{if(target(e))e.preventDefault()});
 host.addEventListener('click',e=>{if(target(e)&&(drag?.active||Date.now()<suppressUntil)){e.preventDefault();e.stopImmediatePropagation()}},true);
 host.addEventListener('keydown',e=>{
  const b=target(e);if(!b||!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();const list=visibleButtons(host),i=list.indexOf(b),other=list[i+(e.key==='ArrowLeft'?-1:1)];
  if(!other)return;if(e.key==='ArrowLeft')host.insertBefore(b,other);else host.insertBefore(b,other.nextElementSibling);
  saveOrder(host);b.focus({preventScroll:true});b.scrollIntoView({block:'nearest',inline:'nearest'});announce(b);
 });
 window.addEventListener('storage',e=>{if(e.key===ORDER_KEY&&!drag)applyOrder(host)});
 const binding={cancel:()=>finish(false)};bindings.set(host,binding);return binding;
}

// Each kind has its own saved-favorite threshold. Native club/team routes
// remain in the DOM for the menu and picker, even when grouped.
const GROUP_LIMITS={clubs:3,teams:6,leagues:6};
let picker=null;
const groupTitles={clubs:'Clubs',teams:'Equips',leagues:'Lligues'};
const trainingTypes=['Club o equip','Selecció catalana','Selecció espanyola','Selecció territorial','Tecnificació','Jornada 3x3','Campus','Altres entrenaments'];
const trainingLabels={'Selecció catalana':'FECAPA - Selecció Catalana','Selecció espanyola':'RFEP - Selecció Espanyola','Selecció territorial':'FECAPA - Selecció territorial'};
const trainingChoice=type=>type==='all'?'Entrenaments':trainingTypes.includes(type)?trainingLabels[type]||type:'';
function leagueEntries(s){
 const m=new Map();for(const key of ['competitions','categories'])for(const label of (Array.isArray(s[key])?s[key]:[])){
  if(typeof label!=='string'||!label.trim())continue;const id=norm(label);if(id&&!m.has(id))m.set(id,label.trim());
 }
 return [...m].map(([id,label])=>({id,label})).sort((a,b)=>a.label.localeCompare(b.label,'ca',{numeric:true,sensitivity:'base'}));
}
function openLeagueFavorite(label){
 if(window.ZonaOKLeagues?.open){window.ZonaOKLeagues.open({favorite:label,mode:'all'});return;}
 const u=new URL('index.html',location.href);u.searchParams.set('tab','lligues');u.searchParams.set('zokLeagueFavorite',label);location.href=u.href;
}
function savedCounts(s){
 const club=new Set((Array.isArray(s.clubs)?s.clubs:[]).filter(n=>typeof n==='string'&&n.trim()));
 const team=new Set((Array.isArray(s.teams)?s.teams:[]).filter(id=>teamFromId(id,s)));
 return {clubs:club.size,teams:team.size,leagues:leagueEntries(s).length};
}
const el=(tag,cls,label)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(label!=null)n.textContent=label;return n};
function groupIcon(kind){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 48 48');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 svg.setAttribute('fill','none');svg.setAttribute('stroke','#fbc252');svg.setAttribute('stroke-width','2.7');
 svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
 if(kind==='clubs')svg.innerHTML='<path d="M8 9h32v15q-2 12-16 20Q10 36 8 24Z"/><path d="M17 16l7 8 9-9M16 31h16" stroke="#b6d2e5"/><path d="M5 8v16q0 8 7 15M43 8v16q0 8-7 15" stroke="#fbc252" stroke-width="1.8"/>';
 else if(kind==='leagues')svg.innerHTML='<rect x="10" y="5" width="28" height="38" rx="4"/><path d="M10 15h28M17 23h3m5 0h6M17 30h3m5 0h6M17 37h3m5 0h6" stroke="#b6d2e5"/>';
 else if(kind==='trainings')svg.innerHTML='<path d="M12 30 18 10h4l6 20M10 30h20l4 8H6l4-8zm6-6h10m10 14h8m-4-4v8"/>';
 else svg.innerHTML='<circle cx="24" cy="12" r="6"/><path d="M12 38v-4q0-11 12-11t12 11v4Z" fill="#b6d2e533"/><circle cx="9" cy="17" r="4.5"/><path d="M2 36v-4q0-8 9-9M37 23q9 1 9 9v4"/><circle cx="39" cy="17" r="4.5"/>';
 return svg;
}
function ensureGroupStyle(){
 if(document.getElementById('zok-nav-favorite-groups-style'))return;
 const style=el('style');style.id='zok-nav-favorite-groups-style';style.textContent="/* Individual buttons remain in the DOM for menu shortcuts, deep links,\n   active state and native routing; only their dock presentation changes. */\nhtml body nav.zok-bottom-nav .zok-nav-scroll button.zok-nav-group-member{display:none!important}\n.zok-nav-grouped{justify-content:flex-start!important;align-items:stretch!important;gap:4px!important;overflow:visible}\n.zok-nav-grouped>.zok-nav-favorite-group{\n display:flex!important;position:relative;align-items:center!important;justify-content:center!important;flex-direction:column;gap:1px;\n --zok-favorite-group-size:var(--zok-nav-group-size,44px);\n flex:0 0 var(--zok-favorite-group-size)!important;width:var(--zok-favorite-group-size)!important;min-width:0!important;\n height:var(--zok-favorite-group-size)!important;min-height:0;box-sizing:border-box;padding:2px!important;margin:0!important;border-radius:9px;scroll-snap-align:start;\n border:1px solid #6b95b6;background:#173d59;color:#fbc252;cursor:pointer;line-height:1;\n}\n.zok-nav-favorite-group svg{display:block;width:27px;height:27px;max-width:100%;flex:none}\n.zok-nav-favorite-group>span{display:block;color:#fbc252;font-size:10px;font-weight:800;line-height:1;text-align:center;white-space:nowrap;max-width:100%}\n.zok-nav-grouped>.zok-nav-favorite-group[aria-expanded=true],\n.zok-nav-grouped:has(>[data-nav-order-id^=\"club:\"].active)>[data-zok-fav-group=\"clubs\"],\n.zok-nav-grouped:has(>[data-nav-order-id^=\"team:\"].active)>[data-zok-fav-group=\"teams\"]{border-color:#fbc252;background:#244f6b}\n.zok-nav-favorite-group[data-empty=true]{opacity:.64}\n.zok-nav-favorite-group:focus-visible,.zok-fav-picker-option:focus-visible,.zok-fav-picker-close:focus-visible{outline:2px solid #fbc252!important;outline-offset:1px}\n.zok-fav-picker{position:fixed;z-index:14000;display:flex;flex-direction:column;min-width:0;overflow:hidden;box-sizing:border-box;background:#102e47;color:#edf6ff;border:1px solid #fbc25299;border-radius:13px;box-shadow:0 7px 28px #021220ad;padding:7px;overscroll-behavior:contain}\n.zok-fav-picker-header{display:flex;align-items:center;justify-content:space-between;gap:7px;flex:none;padding:0 0 7px;border-bottom:1px solid #fbc25260;min-height:40px}\n.zok-fav-picker-title{margin:0!important;padding:0 3px;color:#fbc252!important;font:800 16px/1.2 system-ui,sans-serif;min-width:0}\n.zok-fav-picker-close{display:grid!important;place-items:center;flex:none;width:36px!important;height:36px!important;min-height:36px!important;padding:0!important;margin:0!important;border:1px solid #fbc25270!important;border-radius:8px!important;background:#173d59!important;color:#fbc252!important;cursor:pointer}\n.zok-fav-picker-list{display:flex;flex-direction:column;gap:7px;margin:7px 0 0;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y}\nhtml body .zok-fav-picker-option{display:grid!important;grid-template-columns:42px minmax(0,1fr) 18px;align-items:center;gap:7px;width:100%!important;min-width:0;min-height:52px!important;box-sizing:border-box;text-align:left!important;padding:6px!important;margin:0!important;border:1px solid #527b9b!important;border-radius:9px!important;background:#173d59!important;color:#edf6ff!important;cursor:pointer}\n.zok-fav-picker-option[aria-current=page]{border-color:#fbc252!important}\n.zok-fav-picker-icon{display:grid;place-items:center;position:relative;width:38px;height:38px;color:#fbc252;font-size:26px}\n.zok-fav-picker-icon img,.zok-fav-picker-icon svg{display:block;width:34px!important;height:34px!important;max-width:100%;object-fit:contain}\n.zok-fav-picker-icon>.zok-fav-picker-initial{position:absolute;bottom:2px;left:50%;transform:translateX(-50%);font:800 13px/1 system-ui,sans-serif;color:#ffc17c;text-shadow:0 1px 2px #071e30}\n.zok-fav-picker-text{display:flex;flex-direction:column;min-width:0;gap:3px}\n.zok-fav-picker-text strong{font:750 14px/1.2 system-ui,sans-serif;color:#edf6ff;overflow-wrap:normal;word-break:normal;white-space:normal}\n.zok-fav-picker-text small{display:block!important;font:500 12px/1.3 system-ui,sans-serif;color:#b9d1e4;overflow-wrap:normal;white-space:normal}\n.zok-fav-picker-chevron{color:#fbc252;font-size:19px;line-height:1;text-align:right}\n.zok-fav-picker-empty{font:500 14px/1.4 system-ui,sans-serif;color:#c7dce9;margin:6px;padding:7px}\n";
 style.textContent+=`
.zok-nav-grouped{align-items:center!important}
.zok-nav-favorite-group svg{width:min(27px,calc(var(--zok-favorite-group-size) - 13px));height:min(27px,calc(var(--zok-favorite-group-size) - 13px))}
.zok-nav-grouped[data-compact=true] .zok-nav-favorite-group>span{font-size:clamp(7px,calc(var(--zok-favorite-group-size)*.22),10px)}
.zok-nav-grouped .zok-nav-favorite-group>span{overflow:hidden;text-overflow:clip}
.zok-nav-grouped>.zok-nav-league-shortcut{gap:0!important}
.zok-nav-league-shortcut svg{width:min(23px,calc(var(--zok-favorite-group-size) - 19px));height:min(23px,calc(var(--zok-favorite-group-size) - 19px))}
.zok-nav-grouped>.zok-nav-league-shortcut>span{font-size:clamp(7px,calc(var(--zok-favorite-group-size)*.20),10px);white-space:normal;line-height:1;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;text-overflow:ellipsis;word-break:normal;overflow-wrap:normal;max-width:100%}
/* Same square footprint on both sides, with the favorite side gently tinted. */
/* One compact dock anchored to the viewport, never to the page content.
   Apply the system home-indicator inset once, inside the bar. */
html body nav.bottom.zok-bottom-nav.zok-dock-uniform{
 position:fixed!important;inset:auto 0 var(--zok-dock-bottom,0px)!important;
 width:min(100%,1024px)!important;max-width:1024px!important;
 height:auto!important;min-height:0!important;max-height:none!important;
 margin:0 auto!important;transform:none!important;align-items:center!important;
 padding:3px max(6px,env(safe-area-inset-right,0px)) max(4px,env(safe-area-inset-bottom,0px)) max(6px,env(safe-area-inset-left,0px))!important;
 box-sizing:border-box!important;
}
html body nav.zok-bottom-nav.zok-dock-uniform .zok-nav-scroll .navgrid{height:auto!important;min-height:0!important}
html body nav.zok-bottom-nav.zok-dock-uniform .zok-nav-fixed{align-items:center!important}
html body nav.zok-bottom-nav.zok-dock-uniform :is(.zok-nav-fixed,.zok-nav-scroll) button.navbtn{
 flex:0 0 var(--zok-dock-square)!important;width:var(--zok-dock-square)!important;
 min-width:var(--zok-dock-square)!important;max-width:var(--zok-dock-square)!important;
 height:var(--zok-dock-square)!important;min-height:var(--zok-dock-square)!important;max-height:var(--zok-dock-square)!important;
 box-sizing:border-box!important;margin-block:0!important;
}
html body nav.zok-bottom-nav.zok-dock-uniform[data-zok-dock-small=true] .navbtn>span :is(svg,img){width:min(28px,calc(var(--zok-dock-square) - 7px))!important;height:min(28px,calc(var(--zok-dock-square) - 7px))!important}
html body nav.zok-bottom-nav.zok-dock-uniform .zok-nav-scroll button:is(.navbtn,.zok-nav-favorite-group){
 background:linear-gradient(145deg,#2c3d42,#182e3c)!important;border:1px solid #cfa750b3!important;
 border-radius:10px!important;
}
html body nav.zok-bottom-nav.zok-dock-uniform .zok-nav-scroll button:is(.navbtn.active,.zok-nav-favorite-group[aria-expanded=true]){background:linear-gradient(145deg,#3d4947,#253d48)!important;border-color:#ffc254!important}
html body nav.zok-bottom-nav.zok-dock-uniform .zok-nav-divider{background:#e2af5488!important}
.zok-fav-picker-backdrop{position:fixed;inset:0;z-index:13999;background:rgba(1,9,18,.84);touch-action:none;overscroll-behavior:contain}
html body.zok-fav-picker-open nav.zok-bottom-nav{z-index:14001!important}

`;document.head.append(style);
}
function pickerButtons(host,kind){
 if(kind==='leagues')return [];
 const prefix=kind==='clubs'?'club:':'team:';
 return buttons(host).filter(b=>b.dataset.navOrderId?.startsWith(prefix));
}
function closePicker(restore=false){
 if(!picker)return;
 const p=picker;picker=null;
 p.trigger?.setAttribute('aria-expanded','false');
 p.panel.remove();p.backdrop?.remove();document.body.classList.remove('zok-fav-picker-open');
 if(restore&&p.trigger?.isConnected)p.trigger.focus({preventScroll:true});
}
function pickerPosition(){
 if(!picker)return;
 const {host,trigger,panel}=picker;
 if(!host.isConnected||!trigger.isConnected){closePicker();return}
 const nav=host.closest('.zok-bottom-nav,.zok-jp-bottom')||host.parentElement;
 const r=nav.getBoundingClientRect(),t=trigger.getBoundingClientRect();
 const mast=document.querySelector('main.app>.mast,.mast'),m=mast?.getBoundingClientRect();
 const width=Math.min(380,Math.floor(r.width-14),Math.max(1,innerWidth-14));
 const left=Math.max(r.left+7,Math.min(t.left,r.right-width-7));
 const topLimit=Math.max(7,(m?.bottom||0)+7,window.visualViewport?.offsetTop||0);
 const maxHeight=Math.max(80,Math.floor(r.top-topLimit-7));
 panel.style.width=width+'px';panel.style.left=left+'px';
 panel.style.bottom=Math.max(0,innerHeight-r.top+7)+'px';panel.style.maxHeight=maxHeight+'px';
}
function pickerOption(source,host){
 const key=source.dataset.navOrderId,b=el('button','zok-fav-picker-option');b.type='button';b.dataset.zokPickerOrderId=key;
 const name=source.querySelector('strong')?.textContent?.trim()||source.title||key;
 b.title=name;b.setAttribute('aria-label',name);
 if(source.classList.contains('active')||source.getAttribute('aria-current')==='page')b.setAttribute('aria-current','page');
 const icon=el('span','zok-fav-picker-icon');icon.setAttribute('aria-hidden','true');
 const leaf=source.querySelector('img,svg');
 if(leaf){const clone=leaf.cloneNode(true);clone.removeAttribute('id');clone.removeAttribute('style');clone.removeAttribute('width');clone.removeAttribute('height');clone.setAttribute('aria-hidden','true');if(clone.tagName.toLowerCase()==='img')clone.alt='';icon.append(clone)}
 else icon.append(groupIcon('clubs'));
 const initial=source.querySelector('.nav-player-initial');
 if(initial)icon.append(el('b','zok-fav-picker-initial',initial.textContent));
 const display=el('span','zok-fav-picker-text');display.append(el('strong','',name));
 let detail;
 if(key.startsWith('team:')){
  const [scope,team,...cat]=key.slice(5).split('|'),category=cat.join('|');
  detail=[team,category,scope].filter(Boolean).join(' · ');
 }else detail=source.querySelector('small')?.textContent||'Setmana';
 if(detail){display.append(el('small','',detail));b.setAttribute('aria-label',name+' · '+detail)}
 b.append(icon,display,el('span','zok-fav-picker-chevron','›'));
 b.onclick=()=>{
  // Always re-resolve by immutable saved favorite ID; never use the
  // position in the filtered/sorted picker as the route identity.
  const actual=buttons(host).find(x=>x.dataset.navOrderId===key);
  closePicker(false);if(actual&&!actual.disabled)actual.click();
 };
 return b;
}
function additionalOptions(kind,s){
 if(kind==='leagues')return leagueEntries(s);
 return [];
}
function extraPickerOption(kind,item){
 const b=el('button','zok-fav-picker-option');b.type='button';b.dataset.zokPickerOrderId=kind+':'+item.id;
 b.title=item.label;b.setAttribute('aria-label',item.label);
 const icon=el('span','zok-fav-picker-icon');icon.append(groupIcon(kind));
 const label=el('span','zok-fav-picker-text');label.append(el('strong','',item.label));
 b.append(icon,label,el('span','zok-fav-picker-chevron','›'));
 b.onclick=()=>{closePicker();openLeagueFavorite(item.label);};
 return b;
}
function paintPicker({restoreFocus=false}={}){
 if(!picker)return;
 const {host,kind,panel,list,heading}=picker,focused=document.activeElement?.dataset?.zokPickerOrderId;
 const scroll=list.scrollTop,items=pickerButtons(host,kind),extras=additionalOptions(kind,state());
 const count=items.length+extras.length;
 heading.textContent=groupTitles[kind]+' favorits · '+count;
 if(items.length||extras.length)list.replaceChildren(...items.map(b=>pickerOption(b,host)),...extras.map(x=>extraPickerOption(kind,x)));
 else list.replaceChildren(el('p','zok-fav-picker-empty',kind==='leagues'?'Encara no has seleccionat cap lliga favorita.':'No hi ha '+groupTitles[kind].toLocaleLowerCase('ca')+' favorits per a la federació seleccionada.'));
 list.scrollTop=scroll;pickerPosition();
 if(restoreFocus){const option=[...list.querySelectorAll('.zok-fav-picker-option')].find(x=>x.dataset.zokPickerOrderId===focused)||list.querySelector('.zok-fav-picker-option');(option||panel.querySelector('.zok-fav-picker-close'))?.focus({preventScroll:true})}
}
function openPicker(host,kind,trigger){
 if(picker?.host===host&&picker.kind===kind){closePicker(true);return}
 closePicker();ensureGroupStyle();
 const backdrop=el('div','zok-fav-picker-backdrop');backdrop.setAttribute('aria-hidden','true');backdrop.onclick=()=>closePicker(true);document.body.append(backdrop);document.body.classList.add('zok-fav-picker-open');
 const panel=el('section','zok-fav-picker');panel.id='zok-fav-picker';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','false');panel.setAttribute('aria-labelledby','zok-fav-picker-title');
 const header=el('header','zok-fav-picker-header'),heading=el('h2','zok-fav-picker-title');heading.id='zok-fav-picker-title';
 const close=el('button','zok-fav-picker-close');close.type='button';close.title='Tanca';close.setAttribute('aria-label','Tanca');close.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';close.onclick=()=>closePicker(true);
 const list=el('div','zok-fav-picker-list');header.append(heading,close);panel.append(header,list);document.body.append(panel);
 picker={host,kind,trigger,panel,list,heading,backdrop};trigger.setAttribute('aria-expanded','true');paintPicker({restoreFocus:true});
}
let dockFrame=0,dockProbe=null,dockObserved=null,dockObserver=null,lastDockGeometry='';
function dockLayout(){
 dockFrame=0;
 const nav=document.querySelector('nav.zok-bottom-nav.zok-dock-uniform');
 if(!nav||!document.body)return;
 if(!dockProbe){dockProbe=el('span');dockProbe.setAttribute('aria-hidden','true');dockProbe.style.cssText='position:fixed;bottom:0;left:0;width:0;height:0;pointer-events:none;visibility:hidden';document.body.append(dockProbe)}
 const vv=window.visualViewport;
 const editing=document.activeElement?.matches?.('input,textarea,[contenteditable=true]');
 // The visual viewport may change when Safari's chrome collapses.
 // Do not chase the on-screen keyboard or a pinch-zoomed viewport.
 if(!editing&&(!vv||Math.abs(vv.scale-1)<.01)){
  const anchor=dockProbe.getBoundingClientRect().bottom;
  const edge=vv?vv.offsetTop+vv.height:innerHeight;
  const diff=Math.round(anchor-edge);
  const inset=Math.abs(diff)<=120?diff:0;
  if(nav.style.getPropertyValue('--zok-dock-bottom')!==inset+'px')nav.style.setProperty('--zok-dock-bottom',inset+'px');
 }
 if(dockObserved!==nav&&typeof ResizeObserver==='function'){
  dockObserver?.disconnect();dockObserver=new ResizeObserver(scheduleDock);dockObserver.observe(nav);dockObserved=nav;
 }
 const r=nav.getBoundingClientRect();
 const geometry=[Math.round(r.top),Math.round(r.bottom),Math.round(r.height)].join(':');
 if(geometry!==lastDockGeometry){lastDockGeometry=geometry;window.dispatchEvent(new Event('zonaok:dock-layout'))}
 pickerPosition();
}
function scheduleDock(){if(!dockFrame)dockFrame=requestAnimationFrame(dockLayout)}
for(const ev of ['resize','orientationchange','pageshow','scroll'])window.addEventListener(ev,scheduleDock,{passive:true});
window.visualViewport?.addEventListener('resize',scheduleDock);
window.visualViewport?.addEventListener('scroll',scheduleDock);
document.addEventListener('focusout',scheduleDock);
function resizeGroupHost(host){
 const nav=host?.closest('nav.zok-bottom-nav'),fixed=nav?.querySelector('.zok-nav-fixed'),scroll=host?.parentElement;
 if(!nav||!fixed||!scroll)return;
 const w=nav.getBoundingClientRect().width,sty=getComputedStyle(nav),spacing=x=>parseFloat(x)||0;
 if(w<=0)return;
 const n=Math.max(4,fixed.querySelectorAll('button.navbtn').length),divide=nav.querySelector('.zok-nav-divider');
 const remainder=spacing(sty.paddingLeft)+spacing(sty.paddingRight)+2*spacing(sty.columnGap)+(divide?.getBoundingClientRect().width||0)+
  3*spacing(getComputedStyle(host).columnGap)+(n-1)*spacing(getComputedStyle(fixed).columnGap)+2;
 const size=Math.max(28,Math.min(54,Math.floor((w-remainder)/(4+n)),innerHeight<=450?42:54));
 nav.classList.add('zok-dock-uniform');nav.style.setProperty('--zok-dock-square',size+'px');nav.dataset.zokDockSmall=String(size<42);
 host.style.setProperty('--zok-nav-group-size',size+'px');host.dataset.compact=String(size<45);scheduleDock();
}
function resizeGroupHosts(){for(const h of document.querySelectorAll('#zok-nav-favorites'))resizeGroupHost(h)}
function mountGroups(host,s){
 const counts=savedCounts(s);
 ensureGroupStyle();host.classList.add('zok-nav-grouped');
 const activeKinds=new Set();
 const group=(kind,items,extras)=>{
  if(counts[kind]<=GROUP_LIMITS[kind]||(!items.length&&!extras.length))return;
  activeKinds.add(kind);
  const label=groupTitles[kind],b=el('button','zok-nav-favorite-group');b.type='button';b.dataset.zokFavGroup=kind;b.dataset.navOrderId='group:'+kind;
  const count=items.length+extras.length;
  b.title=label+' favorits · '+count;b.setAttribute('aria-label',b.title);b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls','zok-fav-picker');
  b.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
  const current=picker?.host===host&&picker.kind===kind;b.setAttribute('aria-expanded',String(current));
  b.append(groupIcon(kind),el('span','',label));b.onclick=()=>openPicker(host,kind,b);
  if(items.length)items[0].before(b);else host.append(b);
  for(const item of items)item.classList.add('zok-nav-group-member');
  if(current)picker.trigger=b;
 };
 group('clubs',pickerButtons(host,'clubs'),[]);
 group('teams',pickerButtons(host,'teams'),[]);
 const leagues=leagueEntries(s);
 if(counts.leagues>GROUP_LIMITS.leagues)group('leagues',[],leagues);
 else for(const item of leagues){
  const b=el('button','zok-nav-favorite-group zok-nav-league-shortcut');b.type='button';b.dataset.navOrderId='league:'+item.id;b.dataset.zokLeagueShortcut=item.id;
  b.title=item.label;b.setAttribute('aria-label',item.label);b.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
  b.append(groupIcon('leagues'),el('span','',item.label));b.onclick=()=>{closePicker();openLeagueFavorite(item.label);};
  host.append(b);
 }
 applyOrder(host);
 // Inici occupies a spare slot only; it is not a sortable favorite.
 // Count actual visible shortcuts after grouping, including leagues.
 if(visibleButtons(host).length<4){
  const b=el('button','zok-nav-favorite-group zok-nav-home-shortcut');b.type='button';
  b.title='Inici';b.setAttribute('aria-label','Inici');b.dataset.zokDockHome='true';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
  svg.innerHTML='<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v12h14V9M9 21v-7h6v7"/>';
  b.append(svg,el('span','','Inici'));
  b.onclick=()=>{
   closePicker();
   const native=document.querySelector('.zok-header-actions .zok-home-top');
   if(window.ZonaOKSelectSection&&native){native.click();return;}
   location.href=new URL('index.html',location.href).href;
  };
  host.prepend(b);
 }
 resizeGroupHost(host);requestAnimationFrame(()=>resizeGroupHost(host));
 if(picker?.host===host){if(activeKinds.has(picker.kind))paintPicker({restoreFocus:true});else closePicker()}
}
document.addEventListener('pointerdown',e=>{
 if(picker&&e.target!==picker.backdrop&&!picker.panel.contains(e.target)&&!e.target.closest?.('[data-zok-fav-group]'))closePicker();
},true);
document.addEventListener('click',e=>{
 if(picker&&e.target!==picker.backdrop&&!picker.panel.contains(e.target)&&!e.target.closest?.('[data-zok-fav-group]'))closePicker();
},true);
document.addEventListener('keydown',e=>{if(picker&&e.key==='Escape'){e.preventDefault();e.stopPropagation();closePicker(true)}},true);
window.addEventListener('resize',()=>{resizeGroupHosts();pickerPosition()});
window.visualViewport?.addEventListener('resize',()=>{resizeGroupHosts();pickerPosition()});
window.visualViewport?.addEventListener('scroll',pickerPosition);
window.addEventListener('pagehide',()=>closePicker());
window.addEventListener('storage',e=>{if(e.key==='ZONAOK_NAV_ORDER_V1'&&picker)requestAnimationFrame(()=>paintPicker())});

function render(host,s=state()){
 if(!host)return;
 bindOrder(host).cancel();
 host.replaceChildren();
 const used=new Set();
 const add=(tab,label,sub,logo,player=false,initial='',color='',orderId='')=>{
  if(used.has(orderId))return;used.add(orderId);
  const b=document.createElement('button');b.type='button';b.className='navbtn';b.dataset.tab=tab;b.dataset.navOrderId=orderId;b.title=label;b.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');b.setAttribute('aria-label',label);
  const icon=document.createElement('span');
  if(logo){icon.className='club-icon';const img=document.createElement('img');img.src=logo;img.alt='';img.loading='lazy';img.decoding='async';icon.append(img)}
  else if(player){icon.className='nav-person';icon.style.cssText='display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1;position:relative';const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.style.cssText='display:block;width:28px;height:28px;flex:none';const silhouette=document.createElementNS(svg.namespaceURI,'path');silhouette.setAttribute('d','M12 2a5 5 0 0 1 5 5v2a5 5 0 0 1-2.5 4.33v1.5c.2.85 1.5 1.4 3.6 2.35C20.7 18.35 23 20 23 23H1c0-3 2.3-4.65 4.9-5.82 2.1-.95 3.4-1.5 3.6-2.35v-1.5A5 5 0 0 1 7 9V7a5 5 0 0 1 5-5Z');silhouette.setAttribute('fill',/^#[0-9a-f]{6}$/i.test(color)?color:'#8bb5ce');svg.append(silhouette);icon.append(svg);if(initial){const letter=document.createElement('b');letter.className='nav-player-initial';letter.textContent=initial;letter.style.cssText='display:block;position:absolute;left:50%;bottom:4px;transform:translateX(-50%);z-index:2;color:#ffb66f;font-size:12px;line-height:13px;font-weight:900;text-shadow:0 1px 2px #071e30;pointer-events:none';b.style.setProperty('position','relative','important');b.append(letter)}}
  else {icon.className='nav-name';icon.textContent='☆'}
  const strong=document.createElement('strong');strong.textContent=label;
  const small=document.createElement('small');small.textContent=sub;
  b.append(icon,strong,small);host.append(b);
 };
 const F=window.ZonaOKFederacions,scope=F?.mode||'all',raw=window.ZonaOKClubScopeRows||window.ZonaOKFullAgendaRows||rows;
 (Array.isArray(s.clubs)?s.clubs:[]).forEach((name,i)=>{if(typeof name!=='string'||!name.trim()||F?.clubAllowed(name,scope,raw)===false)return;add('favclub'+(i+1),name,'Setmana',logoFor(name)||'',false,'','','club:'+name)});
 (Array.isArray(s.teams)?s.teams:[]).forEach((id,i)=>{const f=teamFromId(id,s);if(!f||F?.teamAllowed(id,scope)===false)return;const child=String(s.teamNames?.[id]||'').trim(),playerName=child||String(f.name||f.team).trim(),initial=Array.from(playerName)[0]?.toLocaleUpperCase('ca')||'';add('favteam'+(i+1),playerName||((f.name||f.team)+' · '+f.category),child?'Temporada':f.category,'',true,initial,s.teamColors?.[id]||'','team:'+id)});
 applyOrder(host);
 mountGroups(host,s);

}
async function loadLogos(light=false){try{const r=await fetch(light?'zonaok-agenda-setmanes.json':'zonaok-tots-partits.json',{cache:light?'default':'no-store'});if(!r.ok)return;const d=await r.json();if(d?.schema!=='zonaok-partits-total-v1'||!Array.isArray(d.matches))return;logos=d.clubLogos||{};rows=d.matches}catch{}}
window.ZonaOKSharedNav={render,state,loadLogos,trainingChoice};
})();
