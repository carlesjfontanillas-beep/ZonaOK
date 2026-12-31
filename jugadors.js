(()=>{
'use strict';
const D=window.ZonaOKJugadors,$=id=>document.getElementById(id),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const search=$('jp-search-panel'),profile=$('jp-profile-panel'),root=$('jp-profile');let scope='favorites',active=null,tab='Resum',membershipKey='',rankingCategory='',photoDb,rankHistory=[];
const HE=()=>window.ZonaOKHEJugadors,mode=()=>window.ZonaOKFederacions?.mode||'all',isHE=id=>String(id).startsWith('HE:');
const WS=()=>window.ZonaOKWSJugadors,isWS=id=>String(id).startsWith('WS:'),fed=id=>isWS(id)?'WS':isHE(id)?'HE':'HC';
const visiblePlayers=()=>[...(['all','cat'].includes(mode())?D.players:[]),...(['all','esp'].includes(mode())?HE()?.players||[]:[]),...(['all','ws'].includes(mode())?WS()?.players||[]:[])];
const visibleMemberships=()=>[...(['all','cat'].includes(mode())?D.memberships:[]),...(['all','esp'].includes(mode())?HE()?.memberships||[]:[]),...(['all','ws'].includes(mode())?WS()?.memberships||[]:[])];
const listMemberships=id=>isWS(id)?WS()?.list(id)||[]:isHE(id)?HE()?.list(id)||[]:D.list(id);
// Link unique full-name matches across federations; keep both sporting records intact.
let identityPairs=new Map(),unifiedAll=true,combinedHERankingCategory='',combinedHCLoading=null;
function rebuildIdentityPairs(){
 const nameKey=p=>D.norm(p.name).replace(/[^A-Z0-9 ]/gi,' ').trim().split(/\s+/).sort().join(' ');
 const index=rows=>{const out=new Map();for(const p of rows){const k=nameKey(p);if(k.split(' ').length<3)continue;if(!out.has(k))out.set(k,[]);out.get(k).push(p)}return out};
 const hc=index(D.players),he=index(HE()?.players||[]);identityPairs=new Map();
 for(const [k,cs] of hc){const es=he.get(k);if(cs.length!==1||es?.length!==1)continue;
 const c=cs[0],e=es[0];if(c.birthYear&&e.birthYear&&String(c.birthYear)!==String(e.birthYear))continue;
 const clubTokens=ms=>new Set(ms.flatMap(m=>D.norm(m.clubName||m.teamName||'').replace(/[^A-Z0-9 ]/gi,' ').split(/\s+/).filter(w=>w.length>=4&&!['CLUB','HOQUEI','HOCKEY','PATINS','PATINES','PATIN','PATINAJE','SPORT','EQUIP'].includes(w))));
 const ct=clubTokens(D.list(c.playerId)),et=clubTokens(HE().list(e.playerId));
 if(![...ct].some(w=>et.has(w)))continue;
 identityPairs.set(c.playerId,e.playerId);identityPairs.set(e.playerId,c.playerId);
 }
}
function savedFederatedFavorites(prefix){
 const ids=[];
 for(const key of [`ZONAOK_${prefix}_JUGADORS_FAVORITS_V1`,...(prefix==='HE'?['zonaok.jugadors.preferences.v1']:[])]){
  try{const raw=JSON.parse(window.localStorage.getItem(key)||'[]'),list=Array.isArray(raw)?raw:raw?.favorites;
  if(Array.isArray(list))ids.push(...list.filter(v=>typeof v==='string'&&v.startsWith(prefix+':')&&/^[1-9]\d*$/.test(v.split(':')[1])));}catch{}
 }
 return ids;
}
const visibleFavorites=()=>{const f=new Set([...D.read().favorites,...(HE()?.readFav()??savedFederatedFavorites('HE')),...(WS()?.readFav()??savedFederatedFavorites('WS'))]);for(const id of [...f])if(identityPairs.has(id))f.add(identityPairs.get(id));return f};

const FAVORITE_CARDS='zonaok.jugadors.targetes-favorits.v1';
function readFavoriteCards(storage){
 try{const json=JSON.parse(storage.getItem(FAVORITE_CARDS)||'{}');return new Map(Object.entries(json).filter(([id,p])=>/^(?:(?:HE|WS):)?[1-9]\d*$/.test(id)&&typeof p?.name==='string'&&p.name.trim()&&p.name.length<=160));}
 catch{return new Map();}
}
function favoriteTeamHints(storage){
 try{
  const {playerIds={},teamNames={}}=JSON.parse(storage.getItem('ZONAOK_FAVORITS_V1')||'{}');
  return new Map(Object.entries(playerIds).flatMap(([team,id])=>typeof teamNames?.[team]==='string'&&teamNames[team].trim()?[[String(id),{name:teamNames[team].trim().slice(0,160)}]]:[]));
 }catch{return new Map();}
}
const favoriteStorage={getItem:k=>window.localStorage.getItem(k),setItem:(k,v)=>window.localStorage.setItem(k,v)};
const favoriteCards=readFavoriteCards(favoriteStorage);
function favoriteVisible(id,scope){return scope==='all'||scope===(isWS(id)?'ws':isHE(id)?'esp':'cat')}
function saveFavoriteCards(ids=visibleFavorites()){
 const next={};
 for(const id of ids){
  const p=byId(id),m=listMemberships(id);
  const old=favoriteCards.get(id);
  const card=p&&m.length?{name:p.name,subtitle:[...new Set(m.map(x=>[x.clubName,x.groupName].filter(Boolean).join(' · ')).filter(Boolean))].slice(0,2).join(' / ').slice(0,320)}:old;
  if(card)next[id]=card;
 }
 try{const raw=JSON.stringify(next);if(favoriteStorage.getItem(FAVORITE_CARDS)!==raw)favoriteStorage.setItem(FAVORITE_CARDS,raw);}catch{}
 for(const id of favoriteCards.keys())if(!ids.has(id))favoriteCards.delete(id);
 for(const [id,p] of Object.entries(next))favoriteCards.set(id,p);
}
const favoriteCatalogStarts=new Set();
function needsCatalog(codes){
 return Promise.allSettled([...new Set(codes)].map(code=>{
  favoriteCatalogStarts.add(code);
  if(code==='HE')return HE()?.loadIndex?.()||HE()?.load();
  if(code==='WS')return WS()?.loadIndex?.()||WS()?.load();
  return D.indexReady||D.loaded?true:Promise.resolve(D.loadIndex?.()).then(ok=>ok||window.ZonaOKEnsureFullPlayers?.());
 }));
}
function catalogForMode(){const m=mode();return m==='all'?['HC','HE','WS']:[m==='ws'?'WS':m==='esp'?'HE':'HC']}
function warmCatalog(codes){
 const next=[...new Set(codes)].filter(code=>!favoriteCatalogStarts.has(code));
 if(!next.length)return;
 next.forEach(code=>favoriteCatalogStarts.add(code));
 const run=()=>needsCatalog(next).then(()=>{if(!active&&!pendingFavorite&&!embeddedCategory)renderList()});
 // Give the browser a frame to show saved favorites before any large reads.
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(run,0),{once:true});
 else setTimeout(run,0);
}
let pendingFavorite='';
async function openSavedFavorite(id,hint){
 if(canOpenPlayer(id)){open(id);return;}
 pendingFavorite=id;
 const status=$('jp-unified-status');if(status)status.textContent='Carregant la fitxa de '+(hint?.name||'jugador')+'…';
 if(!isHE(id)&&!isWS(id)&&D.loadPlayer){
  await D.loadPlayer(id);
  if(!D.detailReady(id)&&(!D.indexReady||D.list(id).length))await window.ZonaOKEnsureFullPlayers?.();
  const person=D.players.find(p=>p.playerId===id);if(person)playerIndex.set(id,person);
 }else await needsCatalog([fed(id)]);
 if(pendingFavorite!==id)return;
 pendingFavorite='';
 if(canOpenPlayer(id)){open(id);return;}
 if(status)status.textContent='No s’ha pogut obrir aquesta fitxa. Torna a provar-ho.';
}
function drawSavedFavorites(favs,modeKey,list,count,status){
 saveFavoriteCards(favs);
 const ids=[...favs].filter(id=>favoriteVisible(id,modeKey));
 const hints=favoriteTeamHints(favoriteStorage);
 const rows=uniqueIdentityRows(ids.map(playerId=>({playerId,...(favoriteCards.get(playerId)||hints.get(playerId))})))
   .sort((a,b)=>(a.name||'').localeCompare(b.name||'','ca'));
 const unknown=rows.filter(p=>!p.name);
 for(const p of rows){
  if(!p.name)continue;
  const row=el('article','zok-jp-row'),b=btn('',()=>openSavedFavorite(p.playerId,p),'zok-jp-row-main'),ms=listMemberships(p.playerId);
  if(ms.length&&canOpenPlayer(p.playerId))appendListPlayerInfo(row,b,p,ms);
  else{
   b.classList.add('zok-jp-list-info');
   const name=listName(row,p);
   b.append(name);const subtitle=combinedIdentity(p.playerId)?combinedSubtitle(p.playerId):p.subtitle;if(subtitle)b.append(el('small','zok-jp-list-subtitle',subtitle));
  }
  const placeholder=el('div','zok-jp-avatar','♙');placeholder.setAttribute('aria-hidden','true');
  row.append(placeholder,b,star(p.playerId,renderList));list.append(row);
  avatar(p.playerId).then(a=>{if(placeholder.isConnected)placeholder.replaceWith(a)});
 }
 count.textContent='';
 if(!pendingFavorite&&status)status.textContent=unknown.length?'Carregant els favorits que encara no són al dispositiu…':'';
 if(!rows.length)list.append(el('p','zok-jp-note',favs.size?'No tens jugadors favorits d’aquesta federació.':'Encara no tens jugadors favorits. Cerca un nom i marca una estrella.'));
 if(unknown.length){
  const missing=[...new Set(unknown.map(p=>fed(p.playerId)))];
  warmCatalog(missing);
  list.append(btn('Carrega els favorits pendents',()=>needsCatalog(missing).then(renderList),'zok-jp-btn'));
 }
}

function pairedIds(id){const other=identityPairs.get(id);return other?[id,other].sort((a,b)=>Number(isHE(a))-Number(isHE(b))):[id]}
function combinedIdentity(id){return mode()==='all'&&identityPairs.has(id)}
function preferredIdentity(id){return pairedIds(id)[0]}
function profileDisplayName(id,fallback){return combinedIdentity(id)?byId(preferredIdentity(id))?.name||fallback:fallback}
function uniqueIdentityRows(rows){
 if(mode()!=='all')return rows;
 const found=new Map(rows.map(p=>[p.playerId,p]));
 return rows.filter(p=>!(isHE(p.playerId)&&found.get(identityPairs.get(p.playerId))?.name))
}
// The compact index is regenerated from the official acts on every Pages
// publication. No full player profiles or unrelated team requests needed.
let shirtIndex=null;
function typicalShirt(id){
 const tally=new Map();
 for(const pid of combinedIdentity(id)?pairedIds(id):[id])for(const entry of shirtIndex?.[pid]||[]){
  if(!Array.isArray(entry))continue;
  const [number,count,date]=entry;if(!Number.isInteger(number)||number<0||number>999||!Number.isInteger(count)||count<=0)continue;
  const old=tally.get(number)||[number,0,''];old[1]+=count;if(typeof date==='string'&&date>old[2])old[2]=date;tally.set(number,old);
 }
 return [...tally.values()].sort((a,b)=>b[1]-a[1]||b[2].localeCompare(a[2])||a[0]-b[0])[0];
}
function paintListShirt(host,id){
 const old=host.querySelector(':scope > .zok-jp-shirt-number');
 const item=typicalShirt(id);
 if(!item){old?.remove();return;}
 const [number,count]=item,badge=old||el('span','zok-jp-shirt-number');
 badge.textContent=String(number);badge.title='Dorsal habitual · '+count+' '+(count===1?'acta':'actes');badge.setAttribute('aria-label','Dorsal '+number);if(!old)host.prepend(badge);
}
function listName(row,p){
 const name=el('strong','zok-jp-list-name',profileDisplayName(p.playerId,p.name));name.dataset.shirtPlayer=p.playerId;markProfileIdentity(row,p.playerId,name);paintListShirt(name,p.playerId);return name;
}
function loadShirtIndex(){
 return Promise.resolve(D.readBlock?.('dorsals.json')).then(packet=>{
  if(packet?.schema!=='zonaok-dorsals-v1'||!packet.players||typeof packet.players!=='object'||Array.isArray(packet.players))return;
  shirtIndex=packet.players;
  for(const node of search.querySelectorAll('.zok-jp-list-name[data-shirt-player]'))paintListShirt(node,node.dataset.shirtPlayer);
 }).catch(()=>{});
}
function markProfileIdentity(node,id,host){
 window.ZonaOKFederacions?.markFederation(node,combinedIdentity(id)?'HC':fed(id),host);
 if(combinedIdentity(id)){
  const badge=el('span','zok-fed-label','HE');badge.dataset.zokFederation='HE';badge.title='Hoquei estatal';badge.setAttribute('aria-label',badge.title);badge.style.marginInlineStart='4px';host.append(badge);
 }
}
function combinedSubtitle(id){
 return pairedIds(id).map(pid=>{
  const ms=filteredMemberships(pid);if(!ms.length)return '';
  return fed(pid)+': '+[...new Set(ms.map(m=>[m.teamName||m.clubName,m.groupName||m.leagueName].filter(Boolean).join(' · ')))].join(' / ');
 }).filter(Boolean).join('  ·  ');
}
function unifiedPicker(sel,id){
 if(!combinedIdentity(id))return;
 const ids=pairedIds(id),all=el('option','','Tots els equips · HC + HE');all.value='unified-all';sel.replaceChildren(all);
 for(const pid of ids){const group=el('optgroup');group.label=fed(pid);const own=el('option','','Tots els equips · '+fed(pid));own.value=pid+'::'+ALL;group.append(own);
  for(const m of listMemberships(pid)){const o=el('option','',(m.teamName||m.clubName)+' · '+(m.groupName||m.leagueName));o.value=pid+'::'+(isHE(pid)?heKey(m):key(m));group.append(o)}
  sel.append(group);
 }
 sel.value=unifiedAll?'unified-all':id+'::'+membershipKey;
 if(!sel.value)sel.value=id+'::'+ALL;
 sel.onchange=()=>{
  rankingCategory='';combinedHERankingCategory='';
  if(sel.value==='unified-all'){unifiedAll=true;membershipKey=ALL;active=preferredIdentity(id);}
  else{const [pid,k]=sel.value.split('::');unifiedAll=false;active=pid;membershipKey=k;}
  renderProfile();
 };
}


const read=D.read;let playerIndex=new Map(D.players.map(p=>[p.playerId,p]));const byId=id=>isWS(id)?WS()?.players.find(p=>p.playerId===id):isHE(id)?HE()?.players.find(p=>p.playerId===id):playerIndex.get(id);
function db(){if(!photoDb)photoDb=new Promise((ok,no)=>{const r=indexedDB.open(D.preview?'zonaok-jugadors-preview-photos':'zonaok-jugadors-photos',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});return photoDb}
async function photo(id,method='get',value){const d=await db();return new Promise((ok,no)=>{const t=d.transaction('photos',method==='get'?'readonly':'readwrite'),s=t.objectStore('photos');const r=method==='put'?s.put(value,id):method==='delete'?s.delete(id):s.get(id);t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error)})}
function openPhoto(blob,name){
 const dialog=el('dialog','zok-jp-photo-dialog'),url=URL.createObjectURL(blob);
 dialog.setAttribute('aria-label','Foto de '+name);
 const close=btn('✕',()=>dialog.close(),'zok-jp-photo-close');close.setAttribute('aria-label','Tancar foto');
 const img=el('img','zok-jp-photo-full');img.alt='Foto de '+name;img.src=url;
 dialog.append(close,img);document.body.append(dialog);
 dialog.addEventListener('close',()=>{URL.revokeObjectURL(url);dialog.remove()},{once:true});
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
 try{dialog.showModal();close.focus()}catch{URL.revokeObjectURL(url);dialog.remove()}
}
async function avatar(id,big=false){
 const n=el('div','zok-jp-avatar'+(big?' big':''),'♙');n.setAttribute('aria-hidden','true');
 try{let blob=await photo(id);const other=identityPairs.get(id);if(!(blob instanceof Blob)&&other)blob=await photo(other);if(blob instanceof Blob){
  const url=URL.createObjectURL(blob),img=el('img');img.alt='';img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;
  if(big){const name=byId(id)?.name||'jugador',button=btn('',()=>openPhoto(blob,name),'zok-jp-avatar big zok-jp-avatar-open');button.setAttribute('aria-label','Ampliar foto de '+name);button.append(img);return button}
  n.replaceChildren(img)
 }}catch{}
 // Foto oficial HE a la fitxa i al llistat; la foto privada local té prioritat.
 if(isWS(id)&&!n.querySelector('img')){const u=WS()?.list(id).find(m=>/^https:\/\/sidgad\.cloud\/worldskate\/images\/fichas\/[\w.-]+\.(?:png|jpe?g|webp)$/i.test(m.photo))?.photo;if(u){const img=el('img');img.alt='';img.onerror=()=>{n.textContent='♙'};img.src=u;n.replaceChildren(img)}}
 const officialId=String(isHE(id)?id:identityPairs.get(id)||id).match(/^HE:([1-9]\d*)$/);
 if(officialId&&!n.querySelector('img')){
  const img=el('img');img.alt='';img.decoding='async';img.loading=big?'eager':'lazy';img.referrerPolicy='no-referrer';
  img.onerror=()=>{n.textContent='♙'};
  n.replaceChildren(img);
  img.src='https://sidgad.cloud/rfep/images/fichas/'+officialId[1]+'.png';
 }
 return n
}
async function editProfilePhoto(id){
 const dialog=el('dialog'),status=el('p','zok-jp-note','Foto privada en aquest dispositiu. No s’envia al servidor.');
 dialog.style.cssText='max-width:min(420px,calc(100vw - 32px));max-height:85dvh;overflow:auto';
 dialog.setAttribute('aria-label','Ajusta la foto');
 const save=btn('Desa la foto',async()=>{
   if(!editor||editor.pending)return;
   save.disabled=true;
   try{
    const blob=editor.value?new Blob([Uint8Array.from(atob(editor.value.split(',')[1]),x=>x.charCodeAt(0))],{type:'image/jpeg'}):null;
    const d=await db();
    await new Promise((ok,no)=>{
     const t=d.transaction('photos','readwrite'),store=t.objectStore('photos'),key='crop:'+id;
     if(blob){store.put(blob,id);if(editor.state)store.put(editor.state,key);else store.delete(key);}
     else {store.delete(id);store.delete(key);}
     t.oncomplete=ok;t.onerror=()=>no(t.error);t.onabort=()=>no(t.error);
    });
    dialog.close();if(active===id)renderProfile();
   }catch{status.textContent='No s’ha pogut desar la foto.';save.disabled=false;}
 },'zok-jp-btn');
 const close=btn('Cancel·la',()=>dialog.close(),'zok-jp-btn');
 save.disabled=true;let editor;
 dialog.append(status,save,close);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
 try{
  const owner=await photo(id);let blob=owner;
  if(!(blob instanceof Blob)&&identityPairs.get(id))blob=await photo(identityPairs.get(id));
  const state=owner instanceof Blob?await photo('crop:'+id):null;
  const value=blob instanceof Blob?await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(blob);}):'';
  if(!dialog.open)return;
  editor=window.ZonaOKPhotoEditor.create({value,state,onChange:()=>{save.disabled=editor?.pending??true;}});
  dialog.insertBefore(editor.element,save);save.disabled=false;
 }catch{status.textContent='No s’ha pogut obrir l’editor de fotos.';}
}
// Cada obertura de fitxa mostra les dades; plegar només afecta la fitxa actual.
let profileDetailsCollapsed=false;
const profileChevron='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 15 6-6 6 6"/></svg>';
const profileBackIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M19 12H5m7-7-7 7 7 7"/></svg>';
const profileSearchIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/></svg>';
function compactProfileHeader(host,head,hero,controls,message,label,nav){
 const title=hero.querySelector('h2'),backGroup=head.querySelector('.zok-jp-profile-back'),favorite=head.querySelector('.zok-jp-star');
 if(!title||!backGroup)return;
 head.classList.add('zok-jp-compact-profile-head');title.classList.add('zok-jp-compact-profile-name');
 // Retain federation badges, but keep the name itself independently wrapping.
 const text=el('span','zok-jp-profile-name-text');for(const n of [...title.childNodes])if(n.nodeType===3)text.append(n);
 title.prepend(text);title.title=text.textContent.trim();
 const backBtns=[...backGroup.querySelectorAll('button')];
 backBtns.forEach((b,i)=>{const label=b.textContent.replace(/^←\s*/,'').trim();b.setAttribute('aria-label','Torna a '+label.toLowerCase());b.title=label;b.innerHTML=backBtns.length>1&&i===0?profileSearchIcon:profileBackIcon;});
 const details=el('div','zok-jp-profile-details');details.id='jp-profile-details';
 // Keep the membership selector and all event listeners intact; no second copy.
 label.className='zok-jp-profile-membership';for(const n of [...label.childNodes])if(n.nodeType===3)n.remove();
 label.querySelector('select')?.setAttribute('aria-label','Equip i competició');
 const info=hero.children[1];
 if(info){info.classList.add('zok-jp-profile-info');const official=controls.querySelector(':scope > .zok-jp-fecapa,:scope > .zok-jp-fecapa-picker');if(official)controls.prepend(official);controls.classList.add('zok-jp-profile-side-controls');info.append(controls);details.append(hero,label);}
 else details.append(hero,controls,label);
 message.remove();host.insertBefore(details,nav);
 const disclosure=btn('',()=>{profileDetailsCollapsed=!profileDetailsCollapsed;apply();},'zok-jp-profile-disclosure');
 disclosure.innerHTML=profileChevron;disclosure.setAttribute('aria-controls',details.id);
 function apply(){details.hidden=profileDetailsCollapsed;disclosure.setAttribute('aria-expanded',String(!profileDetailsCollapsed));disclosure.title=profileDetailsCollapsed?'Mostra les dades i els filtres':'Amaga les dades i els filtres';disclosure.setAttribute('aria-label',disclosure.title);}
 const actions=el('div','zok-jp-profile-head-actions');if(favorite)actions.append(favorite);actions.append(disclosure,backGroup);head.replaceChildren(title,actions);apply();
}
function profilePhotoControls(id){
 const controls=el('div','zok-jp-photo-controls'),message=el('p','zok-jp-note','Foto privada en aquest dispositiu. No s’envia al servidor.');
 const photoButton=btn('',()=>editProfilePhoto(id),'zok-jp-btn zok-jp-photo-upload');
 photoButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 5 5 3-3 5 5M18 10V2m-4 4 4-4 4 4"/></svg>';
 photoButton.setAttribute('aria-label','Puja o ajusta la foto');photoButton.title='Puja o ajusta la foto · Foto privada en aquest dispositiu';controls.append(photoButton);
 return {controls,message};
}
function btn(label,fn,cls='zok-jp-btn'){const n=el('button',cls,label);n.type='button';n.onclick=fn;return n}
function star(id,callback){const on=visibleFavorites().has(id),b=btn(on?'★':'☆',()=>{try{const next=!visibleFavorites().has(id);for(const pid of [id,identityPairs.get(id)].filter(Boolean)){if(isWS(pid)){if(WS().readFav().has(pid)!==next)WS().toggle(pid)}else if(isHE(pid)){if(HE().readFav().has(pid)!==next)HE().toggle(pid)}else D.fav(pid,next)}saveFavoriteCards();callback()}catch{alert('No s’ha pogut desar el favorit.')}},'zok-jp-star');b.setAttribute('aria-label',on?'Treure de favorits':'Afegir a favorits');b.setAttribute('aria-pressed',String(on));return b}
const FILTERS=[
 ['jp-club','clubName','Filtre per club…'],
 ['jp-team','teamName','Filtre per equip…'],
 ['jp-category','competition','Filtre per categoria…'],
 ['jp-position','position','Posició…'],
 ['jp-year','birthYear','Any…']
];
const filterUI=new Map();
const positionOptions=[{value:'field',label:'Pista'},{value:'goalkeeper',label:'Porter'},{value:'mixed',label:'Posició a revisar'}];
/* Filtre jeràrquic: família seleccionable i grup exacte. */
function zokCategoryLabel(value){return String(value||'Categoria no informada').trim().replace(/\s+/g,' ');}
function zokCategoryKey(value){return zokCategoryLabel(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,' ').trim().toUpperCase().replace(/\bFASE\s*(\d+)\b/g,'FASE $1');}
function zokCategoryFamily(value){return zokCategoryLabel(value).replace(/\s+(?:GRUP|GRUPO)\s+[A-Z0-9]+$/i,'').replace(/\b(OR|PLATA|BRONZE|BRONCE)\s+\d+$/i,'$1').replace(/\b(PB[- ]INICIACI[ÓO]|PREBENJAM[IÍ]|BENJAM[IÍ])\s+\d+$/i,'$1').replace(/\bFASE\s*(\d+)\b/gi,'FASE $1').trim();}
function zokCategoryChoices(values){
 const families=new Map(),sort=(a,b)=>a.localeCompare(b,'ca',{numeric:true,sensitivity:'base'});
 for(const raw of values){const label=zokCategoryLabel(raw),family=zokCategoryFamily(label),fk=zokCategoryKey(family),key=zokCategoryKey(label);
  if(!families.has(fk))families.set(fk,{label:family,key:fk,children:new Map()});
  if(key!==fk&&!families.get(fk).children.has(key))families.get(fk).children.set(key,label);
 }
 return [...families.values()].sort((a,b)=>sort(a.label,b.label)).flatMap(f=>[
  {label:f.label,value:f.label,key:f.key,family:f.key,kind:'family'},
  ...[...f.children.entries()].sort((a,b)=>sort(a[1],b[1])).map(([key,label])=>({label,value:label,key,family:f.key,kind:'group'}))
 ]);
}
function zokCategoryMatches(value,query,choices){
 if(!String(query||'').trim())return true;
 const q=zokCategoryKey(query),group=zokCategoryKey(value),family=zokCategoryKey(zokCategoryFamily(value)),exact=choices.find(x=>x.key===q);
 if(exact)return exact.kind==='group'?group===q:family===q;
 if(group===q||family===q)return true;
 if(/(?:\b(?:OR|PLATA|BRONZE|BRONCE)\s+\d+|\b(?:GRUP|GRUPO)\s+[A-Z0-9]+|\bPB INICIACIO\s+\d+)$/i.test(q))return false;
 return group.includes(q)||family.includes(q);
}
function zokCategorySearch(choices,query){
 if(!String(query||'').trim())return choices;
 const q=zokCategoryKey(query),families=new Set(choices.filter(x=>x.key.includes(q)).map(x=>x.family));
 return choices.filter(x=>families.has(x.family)&&(x.kind==='family'||x.key.includes(q)||x.family.includes(q)));
}
/* La categoria pròpia no depèn del filtre de l'equip on reforça. */
function playerAgeCategory(value){
 const q=zokCategoryKey(value);
 if(/^(?:INFU|INF|INFANTIL)$/.test(q))return {rank:4,label:'INFANTIL'};
 if(/^(?:ALEVI|ALEV|ALV|ALEU)$/.test(q))return {rank:3,label:'ALEVÍ'};
 if(/^(?:JUVU|JUV|JUVENIL)$/.test(q))return {rank:5,label:'JUVENIL'};
 if(/\b(?:FEM(?:ENI|ENINA)?\s*(?:11|13|15|17|19)|SUB\s*(?:11|13|15|17|19))\b/.test(q)){
  const n=Number(q.match(/\b(?:FEM(?:ENI|ENINA)?|SUB)\s*(11|13|15|17|19)\b/)[1]);
  return {rank:({11:2,13:3,15:4,17:5,19:6})[n],label:'FEM '+n};
 }
 for(const [re,rank,label] of [
  [/\b(?:PB INICIACIO|INICIACIO)\b/,0,'INICIACIÓ'],
  [/\bPREBENJAMI\b/,1,'PREBENJAMÍ'],
  [/\bBENJAMI\b/,2,'BENJAMÍ'],
  [/\bALEVI\b/,3,'ALEVÍ'],
  [/\bINFANTIL\b/,4,'INFANTIL'],
  [/\bJUVENIL\b/,5,'JUVENIL'],
  [/\bJUNIOR\b/,6,'JÚNIOR'],
  [/\b(?:SENIOR|SENYOR|OK LIGA|NACIONAL CATALANA|[123]A? CATALANA)\b/,7,'SÈNIOR'],
  [/\b(?:VETERANS|MASTER|LCV)\b/,8,'VETERANS']
 ])if(re.test(q))return {rank,label};
 return null;
}
function ownCategoryFrom(memberships,appearances){
 const known=memberships.map(m=>playerAgeCategory(m.groupName)||playerAgeCategory(m.leagueName)).filter(Boolean);
 const explicit=appearances.map(a=>playerAgeCategory(a.playerCategory)).filter(Boolean);
 // An explicit player category is better than a higher team category;
 // the lowest known membership remains the safe fallback if sources differ.
 const candidates=[...explicit,...known];
 if(!candidates.length)return '';
 return candidates.reduce((a,b)=>a.rank<=b.rank?a:b).label;
}
function ownCategory(id){
 if(!ownCategoryCache.has(id))ownCategoryCache.set(id,ownCategoryFrom(D.list(id),typeof D.matchesFor==='function'?D.matchesFor(id):[]));
 return ownCategoryCache.get(id);
}
function playerSubtitle(id,ms,withPosition=false){
 const m=ms[0];if(!m)return '';
 const clubs=[...new Set(ms.map(x=>x.clubName).filter(Boolean))].join(' / ');
 const label=ownCategory(id)||zokCategoryFamily(m.groupName||m.leagueName||'Categoria no informada');
 const position=ms.some(x=>x.position==='goalkeeper')?'Porter':ms.some(x=>x.position==='field')?'Pista':'Posició no verificada';
 return [clubs,label,withPosition?position:''].filter(Boolean).join(' · ');
}
function competitionLabel(m){return zokCategoryLabel(m.groupName||m.leagueName||'Competició '+m.leagueId);}
let birthYearsByPlayer=new Map(),catalogFilterReady=false;
const ownCategoryCache=new Map(),normalizedPlayerNames=new Map();
function birthYearLabel(value){const year=String(value??'');return /^\d{4}$/.test(year)&&Number(year)>=1900&&Number(year)<=new Date().getFullYear()?year:'';}
function filterValue(m,key){return key==='competition'?competitionLabel(m):key==='birthYear'?(birthYearsByPlayer.get(m.playerId)||''):m[key]}
function competitionChoices(rows){return zokCategoryChoices(rows.map(competitionLabel));}
// Cada filtre memoïtza les decisions per valor mentre la selecció és la mateixa.
let allCategoryOptions=[],filterMemo=new Map();
function matchesFilter(id,value){
 const state=filterUI.get(id),raw=state.input.value||'',selected=state.selected;
 let memo=filterMemo.get(id);
 if(!memo||memo.raw!==raw||memo.selected!==selected||(id==='jp-category'&&memo.choices!==allCategoryOptions)){
  const q=D.norm(raw);memo={raw,selected,q,words:q.split(/\s+/),choices:allCategoryOptions,values:new Map()};filterMemo.set(id,memo);
 }
 const q=memo.q;if(!q)return true;
 const val=String(value??'');
 if(memo.values.has(val))return memo.values.get(val);
 let yes;
 if(id==='jp-category')yes=zokCategoryMatches(value,selected??raw,allCategoryOptions);
 else if(id==='jp-year')yes=!!val&&(selected!==null?val===selected:q.length===4?val===q:val.includes(q));
 else if(selected!==null)yes=val===selected;
 else{const label=id==='jp-position'?(positionOptions.find(x=>x.value===value)?.label||''):val,normalized=D.norm(label);yes=memo.words.every(w=>normalized.includes(w))}
 memo.values.set(val,yes);return yes;
}
function choiceList(values){
 return [...new Set(values.filter(v=>typeof v==='string'&&v.trim()))].sort((a,b)=>a.localeCompare(b,'ca',{sensitivity:'base'})).map(value=>({value,label:value}));
}
function closeFilter(state){
 state.menu.classList.remove('open');state.input.setAttribute('aria-expanded','false');
 state.input.removeAttribute('aria-activedescendant');state.index=-1;
}
function drawFilter(state,showAll=false){
 const q=showAll?'':D.norm(state.input.value||'');
 const matches=state.id==='jp-category'?zokCategorySearch(state.options,showAll?'':state.input.value):state.options.filter(o=>!q||q.split(/\s+/).every(w=>D.norm(o.label).includes(w)));
 const shown=state.id==='jp-category'?matches:matches.slice(0,40);
 const choices=[{value:'',label:state.placeholder},...shown];
 state.menu.replaceChildren();state.index=-1;state.input.removeAttribute('aria-activedescendant');
 choices.forEach((o,i)=>{
  const b=el('button',o.kind?'zok-category-'+o.kind:'',o.label);b.type='button';b.id=state.id+'-option-'+i;b.setAttribute('role','option');
  b.setAttribute('aria-selected',String(state.selected===o.value||(!state.input.value&&!o.value)));
  b.addEventListener('pointerdown',e=>e.preventDefault());
  b.addEventListener('mousedown',e=>e.preventDefault());
  b.addEventListener('click',()=>chooseFilter(state,o));
  state.menu.append(b);
 });
 if(!matches.length&&q)state.menu.append(el('p','zok-jp-filter-hint','Cap opció coincideix.'));
 if(matches.length>40&&state.id!=='jp-category')state.menu.append(el('p','zok-jp-filter-hint','Escriu més lletres per afinar la cerca.'));
 const open=document.activeElement===state.input;
 state.menu.classList.toggle('open',open);state.input.setAttribute('aria-expanded',String(open));
}
function clearFilter(state){state.input.value='';state.selected=null}
let listInputTimer=null;
function cancelListInput(){if(listInputTimer!==null){clearTimeout(listInputTimer);listInputTimer=null}}
function scheduleListInput(filters=false){cancelListInput();listInputTimer=setTimeout(()=>{listInputTimer=null;if(filters)filterOptions();renderList()},110)}
function chooseFilter(state,o){
 cancelListInput();
 state.input.value=o.value?o.label:'';state.selected=o.value||null;
 filterOptions(true);renderList();closeFilter(state);state.input.blur();
}
function mountFilters(){
 for(const [id,key,placeholder] of FILTERS){
  const previous=$(id),label=previous.parentElement,wrap=el('div','zok-suggest-wrap'),input=el('input'),menu=el('div','zok-suggestions');
  input.type='search';input.id=id;input.placeholder=placeholder;input.autocomplete='off';input.setAttribute('aria-label',label.firstChild.textContent.trim());input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-expanded','false');input.setAttribute('aria-controls',id+'-options');
  menu.id=id+'-options';menu.setAttribute('role','listbox');
  const state={id,key,placeholder,input,menu,options:[],selected:null,index:-1};
  filterUI.set(id,state);previous.replaceWith(wrap);wrap.append(input,menu);
  input.addEventListener('focus',()=>drawFilter(state,state.selected!==null));
  input.addEventListener('click',()=>{if(!menu.classList.contains('open'))drawFilter(state,state.selected!==null)});
  input.addEventListener('input',()=>{state.selected=null;scheduleListInput(true)});
  input.addEventListener('blur',()=>closeFilter(state));
  input.addEventListener('keydown',e=>{
   if(e.key==='Escape'){closeFilter(state);return}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();if(!menu.classList.contains('open'))drawFilter(state,state.selected!==null);
    const buttons=[...menu.querySelectorAll('button')];if(!buttons.length)return;
    state.index=state.index<0?(e.key==='ArrowDown'?(input.value?Math.min(1,buttons.length-1):0):buttons.length-1):Math.max(0,Math.min(buttons.length-1,state.index+(e.key==='ArrowDown'?1:-1)));
    buttons.forEach((b,i)=>b.classList.toggle('zok-filter-active',i===state.index));const b=buttons[state.index];input.setAttribute('aria-activedescendant',b.id);b.scrollIntoView({block:'nearest'});return
   }
   if(e.key==='Enter'&&menu.classList.contains('open')){
    const buttons=[...menu.querySelectorAll('button')],b=buttons[state.index>=0?state.index:(input.value?1:0)];
    if(b){e.preventDefault();b.click()}
   }
  });
 }
}
function filterOptions(resetInvalid=false){
 const memberships=visibleMemberships();
 const [club,team,category,position,year]=FILTERS.map(([id])=>filterUI.get(id));
 if(!catalogFilterReady){
  birthYearsByPlayer=new Map(visiblePlayers().map(p=>[p.playerId,birthYearLabel(p.birthYear)]));
  club.options=choiceList(memberships.map(m=>m.clubName));
  allCategoryOptions=competitionChoices(memberships);catalogFilterReady=true;
 }
 const clubRows=memberships.filter(m=>matchesFilter(club.id,m.clubName));
 team.options=choiceList(clubRows.map(m=>m.teamName));
 if(resetInvalid&&team.input.value&&!clubRows.some(m=>matchesFilter(team.id,m.teamName)))clearFilter(team);
 const teamRows=clubRows.filter(m=>matchesFilter(team.id,m.teamName));
 category.options=teamRows.length===memberships.length?allCategoryOptions:competitionChoices(teamRows);
 if(resetInvalid&&category.input.value&&!teamRows.some(m=>matchesFilter(category.id,competitionLabel(m))))clearFilter(category);
 position.options=mode()==='cat'?positionOptions.filter(x=>x.value!=='mixed'):positionOptions;position.input.disabled=false;year.input.disabled=mode()==='esp';
 const yearRows=teamRows.filter(m=>matchesFilter(category.id,competitionLabel(m))&&matchesFilter(position.id,m.position));
 year.options=[...new Set(yearRows.map(m=>filterValue(m,'birthYear')).filter(Boolean))].sort((a,b)=>Number(b)-Number(a)).map(value=>({value,label:value}));
 if(resetInvalid&&year.input.value&&!yearRows.some(m=>matchesFilter(year.id,filterValue(m,'birthYear'))))clearFilter(year);
 for(const state of filterUI.values())if(document.activeElement===state.input)drawFilter(state);
}
let filteredMembershipCache=new Map();
function filteredMemberships(id){if(!filteredMembershipCache.has(id))filteredMembershipCache.set(id,listMemberships(id).filter(m=>FILTERS.every(([f,k])=>matchesFilter(f,filterValue(m,k)))));return filteredMembershipCache.get(id)}
const searchInput=$('jp-search');
let renderToken=0,listLimit=100,listSignature='',listOrder='az';
let listSummaryCache=new Map();
function fieldGoalAverage(goals,played,partial){
 const average=Number.isInteger(goals)&&goals>=0&&Number.isInteger(played)&&played>0?goals/played:null;
 return {average,averagePartial:partial.includes('goals')||partial.includes('played')};
}
function listGoalSummary(id,visible){
 if(isWS(id)){const m=visible.length===1?visible[0]:{},g=m.goals??null,p=m.played??null;return [{kind:'field',value:g,...fieldGoalAverage(g,p,[]),label:(g??'—')+' gols',description:'Estadístiques oficials WSE de la competició'}]}
 if(isHE(id)){
  const roles=new Set(visible.map(m=>m.position).filter(Boolean));
  if(roles.has('mixed')||roles.size>1)return [{kind:'unknown',value:null,label:'—',description:'Les actes registren posicions contradictòries; no es classifica en cap rànquing.'}];
  if(roles.has('goalkeeper')){
   const k=HE().keeperTotals(visible.filter(m=>m.position==='goalkeeper'));
   return [{kind:'keeper',value:k.avgGC,label:(k.gc??'—')+' GC equip'+(k.gc==null?'':'*'),description:'Gols encaixats de l’equip, no individuals: '+k.n+' de '+k.acts+' actes de porter amb resultat verificat. Cobertura parcial.'}];
  }
  const m=visible.length===1?visible[0]:{},goals=m.goals??null,played=m.played??null;
  if(!roles.has('field'))return [{kind:'unknown',value:null,label:'—',description:'Posició no verificada; exclòs de l’ordenació esportiva.'}];
  return [{kind:'field',value:goals,...fieldGoalAverage(goals,played,['goals','played']),label:(goals??'—')+' gols'+(goals==null?'':'*'),description:'Gols registrats en les dades parcials HE'}];
 }
 const keeper=visible.some(m=>m.position==='goalkeeper'),field=!keeper,cacheKey=id+'|'+(keeper?'keeper':'field');
 if(listSummaryCache.has(cacheKey))return listSummaryCache.get(cacheKey);
 const all=D.list(id),acts=D.matchesFor?.(id)||D.appearances.filter(a=>a.playerId===id);
 const out=[];
 if(field){
  const selected=all.filter(m=>m.position!=='goalkeeper');
  const t=window.ZonaOKPlayerTotals.totals(selected,all,acts),v=t.sp.goals,partial=t.partial.includes('goals');
  const rate=fieldGoalAverage(v,t.sp.played,t.partial);
  out.push({kind:'field',value:Number.isInteger(v)?v:null,...rate,label:(v??'—')+' gols'+(Number.isInteger(v)&&partial?'*':''),description:'Gols marcats totals de la temporada i mitjana de gols per partit del mateix conjunt de categories'+(rate.averagePartial?' · dades parcials o no disponibles':'')});
 }
 if(keeper){
  const k=keeperStats(acts);
  out.push({kind:'keeper',value:k.avgGC,label:(k.gc??'—')+' GC equip',description:'Gols encaixats per l’equip als partits on consta com a porter: '+k.n+' de '+k.acts+' actes amb resultat. No són gols individuals del porter.'});
 }
 listSummaryCache.set(cacheKey,out);return out;
}
function compareListPlayers(a,b,mode,summary){
 const alpha=()=>a.name.localeCompare(b.name,'ca',{sensitivity:'base'})||String(a.playerId).localeCompare(String(b.playerId));
 if(mode!=='stats')return alpha();
 const x=summary(a),y=summary(b);
 if(x.kind!==y.kind){const rank={field:0,keeper:1,unknown:2};return rank[x.kind]-rank[y.kind]}
 if(x.value==null||y.value==null)return x.value==null&&y.value==null?alpha():x.value==null?1:-1;
 return (x.kind==='keeper'?x.value-y.value:y.value-x.value)||alpha();
}
function sortListPlayers(rows){
 rows=uniqueIdentityRows(rows);
 const summaries=new Map();
 if(listOrder==='stats')for(const p of rows)summaries.set(p.playerId,listGoalSummary(p.playerId,filteredMemberships(p.playerId))[0]);
 return rows.sort((a,b)=>compareListPlayers(a,b,listOrder,p=>summaries.get(p.playerId)));
}
function listOrderBar(count,list,q){
 let bar=$('jp-order-bar');
 if(!bar){
  bar=el('div','zok-jp-order-bar');bar.id='jp-order-bar';count.before(bar);
  const controls=el('div','zok-jp-order-controls');controls.setAttribute('role','group');controls.setAttribute('aria-label','Ordenació de jugadors');
  const az=btn('A–Z',()=>{listOrder='az';renderList()},'zok-jp-order-btn'),stats=btn('Gols',()=>{listOrder='stats';renderList()},'zok-jp-order-btn');
  az.id='jp-order-az';stats.id='jp-order-stats';az.title='Ordre alfabètic';az.setAttribute('aria-label','Ordenar alfabèticament');
  controls.append(az,stats);bar.append(count,controls);
 }
 list.before(bar);
 const az=$('jp-order-az'),stats=$('jp-order-stats'),keeperOnly=matchesFilter('jp-position','goalkeeper')&&!matchesFilter('jp-position','field');
 az.setAttribute('aria-pressed',String(listOrder==='az'));stats.setAttribute('aria-pressed',String(listOrder==='stats'));
 stats.textContent=keeperOnly?'GC/PJ':'Gols';
 const description=keeperOnly?'Ordenar de menys a més gols encaixats per partit de l’equip':'Ordenar jugadors de pista per gols marcats i porters per menys gols encaixats per partit de l’equip';
 stats.title=description;stats.setAttribute('aria-label',description);
 return bar;
}
function appendListPlayerInfo(row,b,p,ms){
 const displayMembers=combinedIdentity(p.playerId)?pairedIds(p.playerId).flatMap(pid=>filteredMemberships(pid)):ms;
 const mixed=displayMembers.some(x=>x.position==='mixed')||(displayMembers.some(x=>x.position==='goalkeeper')&&displayMembers.some(x=>x.position==='field'));
 const keeper=!mixed&&displayMembers.some(x=>x.position==='goalkeeper');
 if(keeper)row.classList.add('zok-jp-row-keeper');
 b.classList.add('zok-jp-list-info');
 const name=listName(row,p);
 const subtitle=el('small','zok-jp-list-subtitle',combinedIdentity(p.playerId)?combinedSubtitle(p.playerId):(isHE(p.playerId)||isWS(p.playerId))?[...new Set(ms.map(m=>[m.clubName,m.groupName].filter(Boolean).join(' · ')))].join(' / '):playerSubtitle(p.playerId,ms));
 const line=el('span','zok-jp-list-statline');
 const position=el('span','zok-jp-list-position',mixed?'Posició a revisar':keeper?'🥅 Porter':displayMembers.some(x=>x.position==='field')?'Pista':'Posició no verificada');
 line.append(position);
 for(const pid of combinedIdentity(p.playerId)?pairedIds(p.playerId).filter(id=>filteredMemberships(id).length):[p.playerId])for(const item of (isHE(pid)||isWS(pid)||D.preview||D.loaded||D.detailReady?.(pid)?listGoalSummary(pid,pid===p.playerId?ms:filteredMemberships(pid)):[])){
  const label=item.kind==='field'?item.label+' · '+(item.average==null?'—':decimal(item.average)+(item.averagePartial?'*':''))+'/PJ':item.kind==='keeper'&&(isHE(p.playerId)||listOrder==='stats')?item.label+' · '+(item.value==null?'—':decimal(item.value))+'/PJ':item.label;
  const badge=el('span','zok-jp-keeper zok-jp-goal-total',(combinedIdentity(p.playerId)?fed(pid)+' · ':'')+label);
  badge.title=item.description;badge.setAttribute('aria-label',label+' · '+item.description);line.append(badge);
 }
 b.append(name,subtitle,line);
}
let failedStatsLoad=false;
async function renderList(){
 const token=++renderToken,q=D.norm(searchInput.value),favs=visibleFavorites(),list=$('jp-list'),count=$('jp-count'),pool=visiblePlayers();
 cancelListInput();filteredMembershipCache=new Map();
 const signature=JSON.stringify([mode(),scope,q,listOrder,...[...filterUI.values()].map(s=>[s.input.value,s.selected])]);if(signature!==listSignature){listSignature=signature;listLimit=100;}
 $('jp-favs').setAttribute('aria-pressed',String(scope==='favorites'));$('jp-all').setAttribute('aria-pressed',String(scope==='all'));
 list.replaceChildren();count.hidden=false;list.hidden=false;
 const orderBar=listOrderBar(count,list,q);
 const noFilters=[...filterUI.values()].every(s=>!s.input.value&&!s.selected);
 const statusBox=$('jp-unified-status');
 if(scope==='favorites'&&!q&&noFilters&&listOrder==='az'&&!D.preview){
  orderBar.hidden=false;
  drawSavedFavorites(favs,mode(),list,count,statusBox);
  return;
 }
 warmCatalog(catalogForMode());
 const ready=mode()==='ws'?WS()?.indexReady:mode()==='esp'?HE()?.indexReady:mode()==='cat'?(D.indexReady||D.loaded):D.indexReady||D.loaded||HE()?.indexReady||WS()?.indexReady;orderBar.hidden=!ready;
 const status=$('jp-unified-status');if(status){const loading=(['all','cat'].includes(mode())&&!D.indexReady&&!D.loaded)||(['all','esp'].includes(mode())&&!HE()?.indexReady&&!HE()?.failed)||(['all','ws'].includes(mode())&&!WS()?.indexReady&&!WS()?.failed);status.textContent=uniqueIdentityRows(pool).length+' jugadors disponibles · Cobertura parcial'+(loading?' · Carregant dades…':mode()!=='cat'&&HE()?.failed?' · Error de lectura HE':'');}
 if(!ready){count.textContent='';list.append(el('p','zok-jp-note',mode()==='esp'&&HE()?.failed?'No s’han pogut llegir els jugadors HE.':'Carregant el catàleg…'));return}
 const detailTasks=listOrder==='stats'&&!failedStatsLoad?catalogForMode().flatMap(c=>c==='HC'&&!D.loaded&&window.ZonaOKEnsureFullPlayers?[window.ZonaOKEnsureFullPlayers()]:c==='HE'&&HE()&&!HE().loaded?[HE().load()]:c==='WS'&&WS()&&!WS().loaded?[WS().load()]:[]):[];
 if(detailTasks.length){
  count.textContent='';list.append(el('p','zok-jp-note','Carregant les estadístiques per ordenar…'));
  Promise.all(detailTasks).then(results=>{if(results.some(ok=>!ok))failedStatsLoad=true;if(token===renderToken)renderList();});return;
 }
 // Name searches use the normal page list rather than a nested, limited
 // suggestions box. The query stays active when the filter controls collapse.
 const words=q.split(/\s+/);
 const rows=sortListPlayers(pool.filter(p=>{
  if(q){let name=normalizedPlayerNames.get(p.playerId);if(name===undefined){name=D.norm(p.name);normalizedPlayerNames.set(p.playerId,name)}
   if(!(words.length===1?name.includes(q):words.every(w=>name.split(/\s+/).some(n=>n.startsWith(w)))))return false;
  }else if(scope!=='all'&&!favs.has(p.playerId))return false;
  return !!filteredMemberships(p.playerId).length;
 }));
 count.textContent=q?rows.length+' coincidències'+(rows.length>listLimit?' · mostrant '+listLimit+' de '+rows.length:''):scope==='favorites'?'':rows.length+' jugadors'+(rows.length>listLimit?' · mostrant '+listLimit+' de '+rows.length:'')+(D.preview?' de mostra':'');
 if(!rows.length){list.append(el('p','zok-jp-note',q?'Cap jugador coincideix amb la cerca i els filtres.':scope==='favorites'&&!favs.size?'Encara no tens jugadors favorits. Cerca un nom i marca una estrella.':'Cap jugador coincideix amb els filtres.'));return}
 for(const p of rows.slice(0,listLimit)){const row=el('article','zok-jp-row'),ms=filteredMemberships(p.playerId),b=btn('',()=>open(p.playerId),'zok-jp-row-main');appendListPlayerInfo(row,b,p,ms);const placeholder=el('div','zok-jp-avatar','♙');placeholder.setAttribute('aria-hidden','true');if(token!==renderToken)return;row.append(placeholder,b,star(p.playerId,renderList));list.append(row);avatar(p.playerId).then(a=>{if(token===renderToken&&placeholder.isConnected)placeholder.replaceWith(a)})}
 if(rows.length>listLimit){const more=btn('Mostra '+Math.min(100,rows.length-listLimit)+' jugadors més',()=>{listLimit+=100;renderList()});more.style.cssText='display:block;width:100%;margin:12px 0';list.append(more)}
}
const CARD_COLORS={Grogues:'yellow',Blaves:'blue',Vermelles:'red'};
function cardSymbol(color){const n=el('span','zok-jp-card-symbol '+color);n.setAttribute('aria-hidden','true');return n}
function stat(label,v){const n=el('div','zok-jp-stat'),shown=v===undefined||v===null?'—':String(v);n.append(el('b','',shown));
 if(CARD_COLORS[label]){const small=el('small','zok-jp-stat-card-icon');small.append(cardSymbol(CARD_COLORS[label]));n.append(small);n.setAttribute('aria-label',label+': '+shown);n.title=label+': '+shown}
 else n.append(el('small','',label));return n
}
function cardCount(label,color,value,partial=false){const item=el('span','zok-jp-team-card-count'),shown=(value??'—')+(partial?'*':'');item.setAttribute('aria-label',label+': '+shown);item.title=label+': '+shown;item.append(cardSymbol(color),el('span','zok-jp-team-card-value',shown));return item}
function card(...nodes){const n=el('article','zok-jp-card');n.append(...nodes);return n}
function canOpenPlayer(id){return !!(byId(id)&&listMemberships(id).length&&(isHE(id)||isWS(id)||D.preview||D.loaded||D.detailReady?.(id)));}
function open(id,fromRanking=false){unifiedAll=true;combinedHERankingCategory='';if(!canOpenPlayer(id)){if(byId(id)&&pendingFavorite!==id)void openSavedFavorite(id,byId(id));return;}pendingFavorite='';if(!fromRanking)rankHistory=[];profileDetailsCollapsed=false;active=id;tab='Resum';membershipKey=ALL;rankingCategory='';search.hidden=true;profile.hidden=false;renderProfile();window.scrollTo(0,0)}
let openingRankPlayer=false;
async function openRankPlayer(id){
 if(!byId(id)||openingRankPlayer)return;
 if(embeddedCategory&&embeddedParams.get('fastScorers')==='1'&&window.ZonaOKEnsureFullPlayers){
  openingRankPlayer=true;root.setAttribute('aria-busy','true');
  const note=el('p','zok-jp-note','Carregant la fitxa del jugador…');note.setAttribute('role','status');root.prepend(note);
  let ok=false;try{ok=await window.ZonaOKEnsureFullPlayers()}catch{}finally{openingRankPlayer=false;root.removeAttribute('aria-busy');note.remove()}
  if(!ok){const error=el('p','zok-jp-note','No s’ha pogut carregar la fitxa. Torna a provar-ho.');error.setAttribute('role','status');root.prepend(error);return}
 }
 if(id!==active&&active)rankHistory.push({id:active,tab,membershipKey,rankingCategory,unifiedAll,combinedHERankingCategory,scroll:window.scrollY});open(id,true)
}
function backToRanking(){const prev=rankHistory.pop();if(!prev||!byId(prev.id))return;profileDetailsCollapsed=false;active=prev.id;tab=prev.tab;membershipKey=prev.membershipKey;rankingCategory=prev.rankingCategory;unifiedAll=prev.unifiedAll??true;combinedHERankingCategory=prev.combinedHERankingCategory||'';renderProfile();requestAnimationFrame(()=>window.scrollTo(0,prev.scroll))}
function back(){pendingFavorite='';if(embeddedCategory){renderEmbeddedScorers();return}rankHistory=[];active=null;profile.hidden=true;search.hidden=false;renderList();window.scrollTo(0,0)}
const key=m=>(m.statsLeagueId||m.leagueId)+'|'+m.teamFilterId;
const ALL='all';
const Totals=window.ZonaOKPlayerTotals;
function profileTotals(rows,matches,universe,allMatches){
 const all=universe||D.list(rows[0]?.playerId);
 return Totals.totals(rows,all.length?all:rows,allMatches||uniqueMatches(all.length?all:rows,rows[0]?.playerId));
}
function profileNumbers(rows,matches){
 const numbers=new Set();
 for(const m of rows){
  const n=m.sports?.number;
  if(Number.isInteger(n)&&n>=0)numbers.add(n);
 }
 for(const a of matches){if(Number.isInteger(a.shirtNumber)&&a.shirtNumber>=0)numbers.add(a.shirtNumber)}
 return [...numbers].sort((a,b)=>a-b).join(' / ')||'—';
}
function uniqueMatches(rows,id){const allowed=new Set(rows.map(key)),seen=new Map();for(const a of (D.matchesFor?.(id)||D.appearances)){if(a.playerId===id&&(allowed.has(key(a))||(rows.length===D.list(id).length&&rows.some(m=>m.leagueId===a.leagueId)&&!a.teamFilterId))){const k=a.seasonId+'|'+a.leagueId+'|'+a.matchId;if(!seen.has(k))seen.set(k,a)}}return [...seen.values()].sort((a,b)=>String(b.fixture.date).localeCompare(String(a.fixture.date)))}
// Categoria sencera: conserva el nivell i l'edat, treu únicament el sufix de grup.
const category=Totals.category;
const embeddedParams=new URLSearchParams(location.search),embeddedCategory=embeddedParams.get('golejadors')||'';
const embeddedPlayer=embeddedParams.get('playerFrame')==='1';
function embeddedSelectedPlayer(peers){
 const ids=new Set(peers.map(m=>m.playerId)),requested=embeddedParams.get('selectedPlayer')||'';
 if(requested&&ids.has(requested))return requested;
 const teamId=embeddedParams.get('favoriteTeam')||'',assigned=read().teamPlayers?.[teamId];
 if(assigned&&ids.has(assigned))return assigned;
 const name=D.norm(embeddedParams.get('selectedName')||'');
 if(!name)return null;
 const matches=D.players.filter(p=>ids.has(p.playerId)&&D.norm(p.name)===name);
 return matches.length===1?matches[0].playerId:null;
}
function goalRecords(peers){
  const ranked=rankGroups(peers.filter(m=>m.position==='field'||(!m.position&&Number.isInteger(m.sports?.goals)))).map(x=>({
   ...x,rate:fieldGoalAverage(x.goals,x.played,[...(x.partialPlayed?['played']:[]),...(x.partialGoals?['goals']:[])])
  }));
  ranked.sort((a,b)=>(b.goals??-1)-(a.goals??-1)||(b.rate.average??-1)-(a.rate.average??-1)||byId(a.playerId).name.localeCompare(byId(b.playerId).name,'ca'));
  let rank=0,lastGoals,lastAverage;return ranked.map((x,i)=>{
   const rate=x.rate;
   if(x.goals!==lastGoals||rate.average!==lastAverage)rank=i+1;
   lastGoals=x.goals;lastAverage=rate.average;
   const average=rate.average==null?'—':decimal(rate.average)+(rate.averagePartial?'*':'');
   return {playerId:x.playerId,cells:[Number.isInteger(x.goals)?rank:'—',byId(x.playerId).name,x.club,x.goals,x.partialPlayed&&Number.isInteger(x.played)?x.played+'*':x.played,average]};
  });
}
let heScorerRequest=0;
async function renderEmbeddedHEScorers(){
 const token=++heScorerRequest;root.append(el('h2','zok-jp-gold',embeddedCategory),el('p','zok-jp-note','Carregant estadístiques RFEP…'));
 try{
 const get=async path=>{const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);return r.json()};
 const [groups,stats]=await Promise.all([get('esp/classificacions.json'),get('esp/estadistiques.json')]);
 const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
 const group=Object.values(groups.competitions||{}).find(g=>normalize(g.name)===normalize(embeddedCategory));
 if(token!==heScorerRequest||active)return;
 root.replaceChildren(el('h2','zok-jp-gold',embeddedCategory));
 if(!group||['3571','3572','3573'].includes(String(group.leagueId))){root.append(el('p','zok-jp-note','Competició no disponible.'));return}
 const records=(stats.rows||[]).filter(r=>String(r.leagueId)===String(group.leagueId)&&Number.isFinite(r.goals)).sort((a,b)=>b.goals-a.goals||Number(a.rank)-Number(b.rank)||a.name.localeCompare(b.name,'ca'));
 if(!records.length){root.append(el('p','zok-jp-note','No hi ha estadístiques RFEP importades per a aquesta competició.'));return}
 const selected=embeddedParams.get('selectedPlayer')||'';
 const table=el('table','zok-jp-rank-table zok-jp-player-rank-table'),wrap=el('div','zok-jp-rank-wrap'),head=el('thead'),hr=el('tr'),body=el('tbody');
 for(const label of ['Pos.','Jugador / Club','Gols','PJ','Gols/PJ','Assist.','FD','Pen.','Blaves','Verm.'])hr.append(el('th','',label));head.append(hr);table.append(head,body);
 const fmt=v=>v==null?'—':String(v).replace('.',','),attempts=v=>v&&v.attempts!=null?fmt(v.scored)+'/'+fmt(v.attempts):'—';
 let last=-1,rank=0;records.forEach((p,i)=>{if(p.goals!==last){rank=i+1;last=p.goals}const id='HE:'+p.playerId,tr=el('tr',selected===id||selected===String(p.playerId)?'zok-jp-rank-current':''),name=el('td','zok-jp-rank-name'),link=el('a','zok-jp-rank-player',p.name);link.href='jugadors.html?playerId='+encodeURIComponent(id);name.append(link,el('span','zok-jp-rank-club',p.shortTeam||''));tr.append(el('td','',String(rank)),name);for(const v of [p.goals,p.played,p.goalsPerGame,p.assists,attempts(p.directFreeHits),attempts(p.penalties),p.blueCards,p.redCards])tr.append(el('td','',fmt(v)));body.append(tr)});
 wrap.append(table);root.append(wrap,el('p','zok-jp-note','Font: RFEP · Estadístiques oficials importades. — = dada no disponible.'));const link=el('a','zok-jp-note','Consultar estadístiques RFEP');link.href='https://www.hockeypatines.fep.es/?liga='+encodeURIComponent(group.leagueId)+'&vista=estadisticas';link.target='_blank';link.rel='noopener';root.append(link);
 }catch(e){if(token===heScorerRequest&&!active)root.replaceChildren(el('h2','zok-jp-gold',embeddedCategory),el('p','zok-jp-note','No s’han pogut carregar les estadístiques RFEP.'))}
}
let inlineScorerObserver;
function fitInlineScorerNames(table){
 if(!table)return;
 const header=table.tHead?.rows[0]?.cells[4];if(header?.textContent==='Gols/PJ'){header.textContent='G/PJ';header.title='Gols per partit';header.setAttribute('aria-label','Gols per partit');}
 const nodes=[...table.querySelectorAll('.zok-jp-rank-player,.zok-jp-rank-player-name')];
 if(!nodes.length)return;
 for(const n of nodes)n.title=n.textContent;
 for(const n of table.querySelectorAll('.zok-jp-rank-club'))n.title=n.textContent;
 const ctx=document.createElement('canvas').getContext('2d');if(!ctx)return;
 let lastWidth=0;
 const fit=()=>{
  if(!table.isConnected){inlineScorerObserver?.disconnect();return}
  const width=nodes[0].clientWidth;if(width<1||width===lastWidth)return;
  lastWidth=width;const style=getComputedStyle(nodes[0]),weight=style.fontWeight,family=style.fontFamily;
  ctx.font=weight+' 17px '+family;
  // Scale only the names that require it, never below 14px. The full
  // name remains in the link and title if the available width is too small.
  const sizes=nodes.map(n=>Math.max(14,Math.min(17,Math.floor(10*17*(width-1)/Math.max(1,ctx.measureText(n.textContent).width))/10)));
  nodes.forEach((n,i)=>n.style.setProperty('--zok-scorer-name-size',sizes[i]+'px'));
 };
 requestAnimationFrame(fit);
 if(typeof ResizeObserver==='function'){inlineScorerObserver?.disconnect();inlineScorerObserver=new ResizeObserver(fit);inlineScorerObserver.observe(table);}
}
function renderEmbeddedScorers(){
 inlineScorerObserver?.disconnect();
 active=null;rankHistory=[];search.hidden=true;profile.hidden=false;root.replaceChildren();root.classList.add('zok-jp-embedded-scorers');
 if(/^WSE /i.test(embeddedCategory)){renderWSScorers(root,embeddedCategory);return}
 if(window.ZonaOKFederacions?.isState(embeddedCategory)||/^OK LIGA/i.test(embeddedCategory)){renderEmbeddedHEScorers();return}
 const wanted=category({groupName:embeddedCategory}).key.split('|')[1];
 const candidates=D.memberships.filter(m=>category(m).key.split('|')[1]===wanted);
 const season=candidates.map(m=>String(m.seasonId||'')).sort((a,b)=>b.localeCompare(a,'ca',{numeric:true}))[0];
 const peers=candidates.filter(m=>String(m.seasonId||'')===season);
 const label=peers.length?category(peers[0]).label:category({groupName:embeddedCategory}).label;
 const heading=el('h2','zok-jp-gold',label),inline=embeddedParams.get('inlineFavorite')==='1';
 const headingRow=inline?el('div','zok-jp-scorer-inline-heading'):null;
 if(headingRow){headingRow.append(heading);root.append(headingRow);}else root.append(heading);
 if(!D.loaded){root.append(el('p','zok-jp-note','Carregant golejadors…'));return;}
 const records=goalRecords(peers);
 const selected=embeddedSelectedPlayer(peers);
 if(records.length){
  const record=records.find(r=>r.playerId===selected);
  if(record){
   const jump=btn('★ '+record.cells[1]+' · '+record.cells[0]+'è',()=>root.querySelector('.zok-jp-rank-current')?.scrollIntoView({block:'center',behavior:'smooth'}),'zok-jp-scorer-jump');
   if(headingRow){
    const place=Number.isInteger(record.cells[0])?record.cells[0]+'è':String(record.cells[0]??'—'),star=el('span','zok-jp-scorer-star','★');
    star.setAttribute('aria-hidden','true');
    jump.replaceChildren(star,el('span','zok-jp-scorer-name',record.cells[1]),el('span','zok-jp-scorer-place',place));
    jump.title='Ves a '+record.cells[1]+' · '+place;jump.setAttribute('aria-label',jump.title);headingRow.append(jump);
   }else root.append(jump);
  }
  rankTable(['Pos.','Jugador','Club','Gols','PJ','Gols/PJ'],records,selected);
  if(headingRow){const table=root.querySelector('.zok-jp-rank-table');table?.classList.add('zok-jp-inline-scorer-table');fitInlineScorerNames(table);}
 }
 else root.append(el('p','zok-jp-note','No hi ha golejadors disponibles per a aquesta categoria.'));
 root.append(el('p','zok-jp-note','* PJ o mitjana provisionals quan les dades de gols o partits són parcials.'));
 window.scrollTo(0,0);
}
function rankGroups(rows){
 const groups=new Map();for(const x of rows){if(!byId(x.playerId))continue;if(!groups.has(x.playerId))groups.set(x.playerId,[]);groups.get(x.playerId).push(x)}
 const acts=new Map();if(!D.matchesFor)for(const a of D.appearances){if(!groups.has(a.playerId))continue;if(!acts.has(a.playerId))acts.set(a.playerId,[]);acts.get(a.playerId).push(a)}
 return [...groups].map(([playerId,ms])=>{const t=Totals.totals(ms,D.list(playerId),D.matchesFor?.(playerId)||acts.get(playerId)||[]);return {playerId,ms,club:[...new Set(ms.map(m=>m.clubName).filter(Boolean))].join(' / ')||'—',...t.sp,partialPlayed:t.partial.includes('played'),partialGoals:t.partial.includes('goals')}});
}
function rankTable(headers,rows,id,host=root){
 const wrap=el('div','zok-jp-rank-wrap'),table=el('table','zok-jp-rank-table zok-jp-player-rank-table'),thead=el('thead'),hr=el('tr'),body=el('tbody');
 const combined=headers[2]==='Club';
 const columns=headers.map((label,i)=>({label,i})).filter(c=>!combined||c.i!==2);
 columns.forEach(({label,i})=>{const th=el('th','',combined&&i===1?label+' / Club':label);th.scope='col';hr.append(th)});thead.append(hr);table.append(thead,body);
 for(const row of rows){
  const tr=el('tr',row.playerId===id?'zok-jp-rank-current':'');tr.dataset.playerId=row.playerId;window.ZonaOKFederacions?.markFederation(tr,fed(row.playerId),null,false);
  for(const {i} of columns){
   const label=row.cells[i]==null?'—':String(row.cells[i]),td=el('td',i===1?'zok-jp-rank-name':'');
   if(i===1){
    const name=byId(row.playerId)?btn(label,()=>openRankPlayer(row.playerId),'zok-jp-rank-player'):el('span','zok-jp-rank-player-name',label);
    if(byId(row.playerId))name.setAttribute('aria-label','Obrir la fitxa de '+label);
    td.append(name);
    if(combined)td.append(el('span','zok-jp-rank-club',String(row.cells[2]??'—')));
   }else{td.textContent=label;if(headers[i]==='GC porter'&&row.keeperTitle)td.title=row.keeperTitle;}
   tr.append(td);
  }
  body.append(tr);
 }
 wrap.append(table);host.append(wrap);
}
function rankingPosition(selected,universe,appearances){
 const keeperMembers=universe.filter(m=>m.position==='goalkeeper'||Totals.groupActs([m],appearances,universe).some(a=>a.position==='goalkeeper'));
 const keeperKeys=new Set(keeperMembers.map(key));
 const own=selected.filter(m=>keeperKeys.has(key(m)));
 // A missing position in a roster is not evidence that a goalkeeper plays on the field.
 const isKeeper=own.length>0||(keeperMembers.length>0&&!selected.some(m=>m.position==='field'||Totals.groupActs([m],appearances,universe).some(a=>a.position==='field')));
 const eligible=isKeeper?own:selected;
 return {isKeeper,eligible};
}
function renderCategoryRanking(selected,id,host=root){
 const universe=D.list(id),appearances=D.matchesFor?.(id)||D.appearances.filter(a=>a.playerId===id);
 const {isKeeper,eligible}=rankingPosition(selected,universe,appearances);
 const categories=new Map();
 for(const m of [...eligible].sort((a,b)=>{const ar=playerStandingAge(a),br=playerStandingAge(b);return (ar===br?0:ar-br)||a.groupName.localeCompare(b.groupName,'ca',{numeric:true})})){const c=category(m);categories.set(c.key,c)}
 if(!categories.size){host.append(el('p','zok-jp-note',isKeeper?'No hi ha categories de porter verificades per a aquesta selecció.':'No hi ha categories disponibles.'));return}
 if(!categories.has(rankingCategory))rankingCategory=categories.keys().next().value;
 const label=el('label','zok-jp-ranking-filter'),select=el('select');select.id='jp-ranking-category';select.setAttribute('aria-label',isKeeper?'Categoria del rànquing de porters':'Categoria dels golejadors');
 for(const c of categories.values()){const opt=el('option','',c.label);opt.value=c.key;select.append(opt)}
 select.value=rankingCategory;select.onchange=()=>{rankingCategory=select.value;renderProfile()};label.append(select);host.append(label);
 const c=categories.get(rankingCategory),peers=D.memberships.filter(m=>category(m).key===c.key);
 select.title=c.label+' · Tots els grups de la categoria'+(D.preview?' · Dades de mostra':' · Dades disponibles');
 if(isKeeper)keeperRanking(peers,id,host);
 else{
  const records=goalRecords(peers);
  if(records.length)rankTable(['Pos.','Jugador','Club','Gols','PJ','Gols/PJ'],records,id,host);else host.append(el('p','zok-jp-note','No hi ha golejadors disponibles.'));
 }
 if(!isKeeper){const table=host.querySelector('table:last-of-type');if(table)table.title='* PJ o mitjana provisionals quan les dades de gols o partits són parcials.';}
}

function teamScore(a){
  const f=a.fixture;
  if(!f||!['home','away'].includes(a.side)||![f.homeScore,f.awayScore].every(v=>Number.isInteger(v)&&v>=0))return null;
  return a.side==='home'?[f.homeScore,f.awayScore]:[f.awayScore,f.homeScore];
}
function matchOutcome(a){const f=a.fixture;if(!f||!['home','away'].includes(a.side)||![f.homeScore,f.awayScore].every(v=>Number.isInteger(v)&&v>=0))return 'unknown';const [gf,gc]=a.side==='home'?[f.homeScore,f.awayScore]:[f.awayScore,f.homeScore];return gf>gc?'win':gf<gc?'loss':'draw'}
function keeperStats(matches){
  const acts=matches.filter(a=>a.position==='goalkeeper'), scores=acts.map(teamScore).filter(Boolean),n=scores.length;
  const gf=n?scores.reduce((s,r)=>s+r[0],0):null,gc=n?scores.reduce((s,r)=>s+r[1],0):null;
  return {acts:acts.length,confirmed:acts.filter(a=>a.participation==='played').length,n,gf,gc,diff:n?gf-gc:null,
    wins:n?scores.filter(([f,c])=>f>c).length:null,draws:n?scores.filter(([f,c])=>f===c).length:null,losses:n?scores.filter(([f,c])=>f<c).length:null,
    clean:n?scores.filter(([,c])=>c===0).length:null,
    avgGF:n?gf/n:null,avgGC:n?gc/n:null,winPct:n?scores.filter(([f,c])=>f>c).length/n*100:null};
}
function keeperTeamSeason(scope,members,fixtures,today=new Date().toISOString().slice(0,10)){
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
 const league=v=>String(v??'').replace(/^(HC|HE|WS):/,'').split(':')[0];
 const number=v=>String(v??'').replace(/^(HC|HE|WS):/,'');
 const groups=new Map(), finals=new Map();
 for(const m of members){
   const lid=league(m.leagueId), group=norm(m.groupName), name=norm(m.teamName), id=number(scope==='HC'?m.teamFilterId:m.teamId);
   if(!lid||!name||scope==='HC'&&!group)continue;
   if(!groups.has(lid))groups.set(lid,[]);
   groups.get(lid).push({group,name,id});
 }
 for(const r of fixtures||[]){
   const group=norm(r.competition||r.groupName), raw=league(r.leagueId||r.league);
   const lid=scope==='HC'&&raw==='5086'&&group==='LCV MASTER 50'?'5046':raw;
   const teams=groups.get(lid);
   if(!teams||!r.home||!r.away||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(r.iso||'')||r.iso>today)continue;
   if(r.friendly||r.isFriendly||/\b(?:AMISTOS|AMISTOSO|FRIENDLY|ENTRENAMENT)\b/.test(group))continue;
   const state=norm(r.status), legacy=!state&&r.iso<today&&(r.actaState==='available'||(['Agenda','En directe'].includes(r.scoreSource)&&r.scoreUpdatedAt));
   if(!/^(?:FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)$/.test(state)&&!legacy)continue;
   const sides=['home','away'].filter(side=>teams.some(t=>{
     if(scope==='HC'&&group!==t.group)return false;
     const rid=number(r[side+'TeamId']??r[side+'FilterId']);
     return rid&&t.id?rid===t.id:norm(r[side])===t.name;
   }));
   if(sides.length!==1)continue;
   const pair=teamScore({side:sides[0],fixture:r});if(!pair)continue;
   const id=number(r.officialMatchId||r.matchId);
   const key=lid+'|'+(/^\d+$/.test(id)?id:[group,r.iso,r.time||'',norm(r.home),norm(r.away)].join('|'));
   if(!finals.has(key))finals.set(key,pair);
   else if(finals.get(key)?.some((v,i)=>v!==pair[i]))finals.set(key,null);
 }
 return keeperStats([...finals.values()].filter(Boolean).map(([homeScore,awayScore])=>({position:'goalkeeper',side:'home',fixture:{homeScore,awayScore}})));
}
function playerTeamGoalLabel(member,acts,totals){
 if(member.position==='goalkeeper'){
  const k=keeperStats(acts);
  const partial=k.n>0&&(k.n<k.acts||(Number.isInteger(totals.sp.played)&&k.n<totals.sp.played));
  return {label:(k.gc??'—')+' GC equip'+(partial?'*':''),description:'Gols encaixats per l’equip als partits en què consta com a porter · '+k.n+' de '+k.acts+' actes de porter amb resultat. No són gols individuals.'};
 }
 return {label:(totals.sp.goals??'—')+' gols'+(totals.partial.includes('goals')&&Number.isInteger(totals.sp.goals)?'*':''),description:''};
}
const decimal=n=>n==null?null:n.toLocaleString('ca',{minimumFractionDigits:2,maximumFractionDigits:2});
function loadKeeperCounts(scope,matches){
 return Promise.allSettled([matches?window.ZonaOKKeepers?.loadForMatches(scope,matches):window.ZonaOKKeepers?.loadPublic(),window.ZonaOKActaFitxa?.loadKeeperDefaults(scope)]);
}
function personalCleanSheets(K,scope,id,matches){
 const noted=new Set(),verified=new Set();let clean=0;
 const db=K?.stored?.();
 for(const a of matches){
  if(a.position!=='goalkeeper')continue;
  const f=a.fixture||{};
  const key=K?.recordKey(scope,a.leagueId||f.leagueId,a.officialMatchId||a.matchId||f.officialMatchId||f.matchId);
  noted.add(key||a);
  if(!key||verified.has(key))continue;
  const n=K.matchNote(scope,id,a,db);
  if(!n||n.unassigned!==0||!Number.isInteger(n.goals)||n.goals<0)continue;
  verified.add(key);if(n.goals===0)clean++;
 }
 return {clean,expected:noted.size,verified:verified.size};
}
function keeperSummary(host,id,name,scope,members,matches,appearanceTeam,season,personalFields,cards,teamFields){
 const section=el('section','zok-jp-keeper-summary');
 const personal=el('section','zok-jp-keeper-personal'),team=el('section','zok-jp-keeper-team');
 const grid=el('div','zok-jp-grid'),teamGrid=el('div','zok-jp-grid');
 const tile=stat('GC porter / equip (actes)',null),value=tile.querySelector('b');
 const avgTile=stat('GC porter / partit',null),avgValue=avgTile.querySelector('b');
 personal.append(el('h3','zok-jp-gold','Estadístiques personals'));
 grid.append(tile,avgTile,...personalFields.map(x=>stat(...x)));personal.append(grid);
 const cardRow=el('div','zok-jp-grid zok-jp-keeper-cards');cardRow.setAttribute('role','group');cardRow.setAttribute('aria-label','Targetes del porter');
 cardRow.append(...cards.map(x=>stat(...x)));personal.append(cardRow);
 const cleanTile=stat('Porteries a zero del porter',null),cleanValue=cleanTile.querySelector('b');
 cleanTile.classList.add('zok-jp-keeper-wide','zok-jp-personal-clean');cleanValue.setAttribute('aria-live','polite');personal.append(cleanTile);
 team.append(el('h3','','Estadístiques de l’equip'));
 for(const [label,amount,wide] of teamFields){
  const cell=stat(label,amount);
  if(wide)cell.classList.add('zok-jp-keeper-wide');
  teamGrid.append(cell);
 }
 const rates=el('div','zok-jp-grid zok-jp-keeper-rates');
 rates.setAttribute('role','group');rates.setAttribute('aria-label','Percentatges de victòries, empats i derrotes');
 rates.append(...keeperTeamRates(season).map(x=>stat(...x)));team.append(teamGrid,rates);
 const friendlies=el('div','zok-jp-grid zok-jp-keeper-friendlies');friendlies.hidden=true;
 section.append(personal,team,friendlies);host.append(section);
 const K=window.ZonaOKKeepers,teamGoals=appearanceTeam.gc;
 const expected=new Set(matches.filter(a=>a.position==='goalkeeper').map(a=>{
   const f=a.fixture||{};return K?.recordKey(scope,a.leagueId||f.leagueId,a.officialMatchId||a.matchId||f.officialMatchId||f.matchId)||a;
 })).size;
 value.setAttribute('aria-live','polite');
 const update=()=>{
   const t=K?.summary(scope,id,matches),complete=expected>0&&t?.complete===expected,partial=expected>0&&!complete;
   // Unknown individual attribution is not a clean sheet.
   value.textContent=complete||t?.goals>0?t.goals+'/'+(teamGoals??'—')+(partial?'*':''):(teamGoals==null?'—':'—/'+teamGoals+(partial?'*':''));
   avgValue.textContent=complete?decimal(t.goals/expected):'—';
   const explanation=complete?'Porter/equip en els partits de les seves actes. Atribució completa en '+expected+' actes.'
     :expected?'Atribució completa en '+(t?.complete??0)+' de '+expected+' actes.':'Sense actes oficials d’aquest porter.';
   tile.title=avgTile.title=explanation;
   const shutouts=personalCleanSheets(K,scope,id,matches);
   const all=shutouts.expected>0&&shutouts.verified===shutouts.expected;
   cleanValue.textContent=all?String(shutouts.clean):shutouts.clean>0?shutouts.clean+'*':'—';
   cleanTile.title='Porteries a zero amb participació i gols encaixats atribuïts. '+shutouts.verified+' de '+shutouts.expected+' actes verificades.';
 };
 update();loadKeeperCounts(scope,matches).then(update);
 const read=()=>Promise.resolve(window.ZonaOKFriendlies?.keeperLog(members,scope,id,name)).then(rows=>{
   if(!section.isConnected)return;
   friendlies.replaceChildren();friendlies.hidden=!rows?.length;
   if(friendlies.hidden)return;
   const sum=rows.reduce((n,x)=>n+x.goals,0),partial=rows.some(x=>x.partial),box=stat('GC en amistosos',String(sum)+(partial?'*':''));
   box.title='Gols anotats en '+rows.length+' amistosos. No compten a les estadístiques oficials.';
   friendlies.append(box);
 }).catch(()=>{});
 read();
 const sync=()=>{if(!section.isConnected){window.removeEventListener('zonaok:porters-canvi',sync);return;}update();read();};window.addEventListener('zonaok:porters-canvi',sync);
}
function keeperTeamFields(season){
 return [
  ['GF / partit',decimal(season.avgGF)],['GC / partit',decimal(season.avgGC)],['Partits amb resultat',season.n||null],
  ['Victòries equip',season.wins],['Empats equip',season.draws],['Derrotes equip',season.losses],
  ['GF equip',season.gf],['GC equip',season.gc],['Diferència',season.diff],
  ['Porteria a zero equip',season.clean,true]
 ];
}
function keeperTeamRates(season){
 return [['% victòries',season.wins],['% empats',season.draws],['% derrotes',season.losses]]
  .map(([label,count])=>[label,season.n&&Number.isInteger(count)?decimal(100*count/season.n)+'%':null]);
}

function fieldSummary(host,fields,cards,season){
 const shell=el('section','zok-jp-keeper-summary zok-jp-field-summary');
 const personal=el('section','zok-jp-keeper-personal'),team=el('section','zok-jp-keeper-team');
 const grid=el('div','zok-jp-grid'),cardRow=el('div','zok-jp-grid zok-jp-keeper-cards');
 cardRow.setAttribute('role','group');cardRow.setAttribute('aria-label','Targetes del jugador');
 for(const [label,value,partial] of fields){
  const cell=stat(label+(partial&&value!=null?'*':''),value);
  if(partial&&value!=null)cell.title='Dada parcial segons les actes disponibles.';
  grid.append(cell);
 }
 for(const [label,value,partial] of cards){
  const cell=stat(label,value);
  if(partial&&value!=null){cell.querySelector('b').textContent=String(value)+'*';cell.title='Recompte parcial de '+label.toLowerCase()+'.';}
  cardRow.append(cell);
 }
 personal.append(el('h3','zok-jp-gold','Estadístiques personals'),grid,cardRow);
 const teamGrid=el('div','zok-jp-grid'),rates=el('div','zok-jp-grid zok-jp-keeper-rates');
 rates.setAttribute('role','group');rates.setAttribute('aria-label','Percentatges de victòries, empats i derrotes');
 for(const [label,amount,wide] of keeperTeamFields(season)){
  const cell=stat(label,amount);if(wide)cell.classList.add('zok-jp-keeper-wide');teamGrid.append(cell);
 }
 rates.append(...keeperTeamRates(season).map(x=>stat(...x)));
 team.append(el('h3','','Estadístiques de l’equip'),teamGrid,rates);
 shell.append(personal,team);host.append(shell);
}

function individualMatchNote(scope,id,match){
 const k=window.ZonaOKKeepers;if(!k||match.position!=='goalkeeper')return null;
 const n=el('span','zok-jp-gold');n.hidden=true;
 const update=()=>{const v=k.matchNote(scope,id,match);n.hidden=!v;if(v)n.textContent=v.goals+' GC porter'+(v.automatic?(v.goals===0?' · zero gols encaixats':' · porter únic'):v.unassigned?' · anotació parcial':' · anotació ZonaOK');};
 update();loadKeeperCounts(scope,[match]).then(update);return n;
}

function keeperRankingMetric(scope,id,matches,K,db,season){
 const seen=new Set();let goals=0,personal=0,n=0,fallback=0,teamGoals=0;
 for(const a of matches){
  if(a.position!=='goalkeeper')continue;
  const f=a.fixture||a,pair=teamScore({side:a.side,fixture:f});
  if(!pair)continue;
  const key=K?.recordKey(scope,a.leagueId||f.leagueId,a.officialMatchId||a.matchId||f.officialMatchId||f.matchId)
   ||[a.leagueId||f.leagueId,f.date||f.iso,f.time,f.home,f.away,f.rival,a.side].join('|');
  if(seen.has(key))continue;seen.add(key);n++;
  const note=K?.matchNote(scope,id,a,db);
  if(note&&!note.unassigned){personal++;goals+=note.goals;}
  else{fallback++;teamGoals+=pair[1];}
 }
 if(!n&&season.n){n=season.n;fallback=n;teamGoals=season.gc;}
 return {avg:n?(goals+teamGoals)/n:null,goals,personal,n,fallback,teamGoals};
}
function renderKeeperRank(host,scope,candidates,fixtures,id){
 const panel=el('section','zok-jp-keeper-ranking'),table=el('div'),K=window.ZonaOKKeepers;
 const explanation='Mitjana de gols encaixats per partit. Si falta l’atribució, es fa servir el marcador de l’equip per a aquell partit. GF i GC equip: totals dels partits oficials de l’equip. * Gols de l’equip sense atribució completa. — Sense dades.';
 panel.title=explanation;panel.setAttribute('aria-label',explanation);panel.append(table);
 host.append(panel);
 if(!candidates.length){table.append(el('p','zok-jp-note','No hi ha porters amb dades disponibles.'));return;}
 const byLeague=new Map(),cache=new Map();
 const league=v=>String(v||'').replace(/^(HC|HE|WS):/,'').split(':')[0];
 for(const row of fixtures||[]){
  const k=league(row.leagueId||row.league)==='5086'&&scope==='HC'?'5046':league(row.leagueId||row.league);
  if(!byLeague.has(k))byLeague.set(k,[]);byLeague.get(k).push(row);
 }
 const entries=candidates.map(x=>{
  const k=[...new Set(x.members.map(m=>[m.leagueId,m.groupName,m.teamId,m.teamFilterId,m.teamName].join('|')))].sort().join(';');
  if(!cache.has(k)){
   const relevant=[...new Set(x.members.map(m=>league(m.leagueId)))].flatMap(l=>byLeague.get(l)||[]);
   cache.set(k,keeperTeamSeason(scope,x.members,relevant));
  }
  return {...x,season:cache.get(k)};
 });
 const draw=()=>{
  const db=K?.stored();
  const ranked=entries.map(x=>({...x,metric:keeperRankingMetric(scope,x.playerId,x.matches,K,db,x.season)}))
   .sort((a,b)=>(a.metric.avg??Infinity)-(b.metric.avg??Infinity)||b.metric.n-a.metric.n||a.name.localeCompare(b.name,'ca'));
  let rank=0,last;
  const rows=ranked.map((x,i)=>{
   const m=x.metric;
   if(m.avg!==last)rank=i+1;last=m.avg;
   const total=m.avg==null?'—':m.fallback?(m.personal?m.goals+' + ':'')+m.teamGoals+'*':String(m.goals);
   return {playerId:x.playerId,cells:[m.avg==null?'—':rank,x.name,x.club,x.season.gf,x.season.gc,total],
    keeperTitle:m.avg==null?'Sense dades':decimal(m.avg)+' GC per partit · '+m.personal+' amb atribució completa'+(m.fallback?' · '+m.fallback+' amb marcador de l’equip':'')};
  });
  table.replaceChildren();rankTable(['Pos.','Porter','Club','GF equip','GC equip','GC porter'],rows,id,table);
 };
 draw();loadKeeperCounts(scope,candidates.flatMap(x=>x.matches)).then(()=>{if(panel.isConnected)draw();});
 const sync=()=>{if(panel.isConnected)draw();else window.removeEventListener('zonaok:porters-canvi',sync);};
 window.addEventListener('zonaok:porters-canvi',sync);
}
function keeperRanking(peers,id,host=root){
 host.append(window.ZonaOKSetRankingLabel(el('h3','zok-jp-gold'),'Rànquing de porters',20));
 renderKeeperRank(host,'HC',rankGroups(peers.filter(m=>m.position==='goalkeeper')).map(x=>({
  playerId:x.playerId,name:byId(x.playerId).name,club:x.club,members:x.ms,matches:uniqueMatches(x.ms,x.playerId)
 })),D.seasonFixtures,id);
}

const ZONAOK_STANDINGS_DISPLAY_NAMES = Object.freeze({
  '4789': Object.freeze({
    'HSCA':'VICIO PHC SANT CUGAT A',
    'BAR':'BARÇA',
    'CPCA':'CLUB PATI CALAFELL A',
    'OIAA':'CE NOIA FREIXENET A',
    'CPVE':'CLUB PATÍ VOLTREGÀ E',
    'CPCC':'CLUB PATI CALAFELL C',
    'PSRB':'JOIERIA MONER SANT RAMON B',
    'EHBA':'UEH BARBERÀ A'
  }),
  '4786': Object.freeze({
    'CPSC':'CP SANT CELONI B',
    'LEAA':'PONS LLEIDA A',
    'BIRA':'ROTOTANK BIGUES I RIELLS A',
    'CLAA':'HOQUEI CLARET A',
    'PCAA':'CP CONGRÉS A',
    'CCAA':'HOQUEI CLUB CASTELLAR A A',
    'MHCA':'MOLLET HC A'
  }),
  '4784': Object.freeze({
    'IHCA':'IGUALADA HC A',
    'HVSA':'CLUB HOQUEI VILA-SECA A',
    'GEGA':'GEIEG A',
    'VICB':'AUTO VIGATANA PATÍ VIC B',
    'AHC':'AHC ANDORRA',
    'JUV':'CAPELLADES',
    'CPSC':'CP SANT CELONI B'
  })
});
function zonaokStandingCode(value){
  return String(value==null?'':value).normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toUpperCase().replace(/[^A-Z0-9]/g,'');
}
function zonaokStandingDisplayName(league,value){
  const raw=String(value==null?'':value).trim();
  return ZONAOK_STANDINGS_DISPLAY_NAMES[String(league).split(':')[0]]?.[zonaokStandingCode(raw)]||raw;
}

// Classificacions del jugador: el mateix JSON de GitHub que la pantalla general.
let playerStandingsCache=null;
function loadPlayerStandings(){
 if(playerStandingsCache&&(playerStandingsCache.pending||Date.now()-playerStandingsCache.at<60000))return playerStandingsCache.promise;
 const slot={pending:true,at:0,promise:null};playerStandingsCache=slot;
 slot.promise=fetch(new URL('zonaok-classificacions.json',document.baseURI),{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(data=>{
  const catalog=data.competitions||data.leagues;if(!catalog||typeof catalog!=='object')throw Error('Catàleg no vàlid');
  slot.pending=false;slot.at=Date.now();return {catalog,capturedAt:data.capturedAt};
 }).catch(error=>{if(playerStandingsCache===slot)playerStandingsCache=null;throw error});
 return slot.promise;
}
function playerStandingsMemberships(selected,universe,appearances){
 // Només vinculacions acreditades per una acta; una plantilla sola no compta.
 // Si manca el filtre d'equip, la lliga només identifica l'equip quan és únic.
 return selected.filter(m=>Totals.groupActs([m],appearances,universe).length>0);
}
function playedTeamEntries(selected,universe,appearances){
 return selected.map(member=>({member,acts:Totals.groupActs([member],appearances,universe)})).filter(x=>x.acts.length>0).sort((a,b)=>{
  const ar=playerStandingAge(a.member),br=playerStandingAge(b.member);
  return (ar===br?0:ar-br)||String(a.member.groupName||'').localeCompare(String(b.member.groupName||''),'ca',{numeric:true,sensitivity:'base'})||String(a.member.teamName||'').localeCompare(String(b.member.teamName||''),'ca',{numeric:true,sensitivity:'base'});
 });
}
function comparePlayerMembershipAge(a,b){
 const ar=playerStandingAge(a),br=playerStandingAge(b);
 return (ar===br?0:ar-br)||String(a.groupName||'').localeCompare(String(b.groupName||''),'ca',{numeric:true,sensitivity:'base'})||String(a.teamName||'').localeCompare(String(b.teamName||''),'ca',{numeric:true,sensitivity:'base'});
}
function playerStandingAge(m){
 return (playerAgeCategory(m.groupName)||playerAgeCategory(m.leagueName))?.rank??Infinity;
}
// A FECAPA league may contain multiple groups, while a player's membership
// sometimes only names the parent category (e.g. "3ª CATALANA").
// Scope all candidates to the same league and resolve by the official team ID.
function playerStandingRowId(row){
 return String(row.teamFilterId||row.filterId||row.filtro||row.teamId||'').trim();
}
function playerStandingMemberMatches(row,groupId,member){
 const rowId=playerStandingRowId(row),memberId=String(member.teamFilterId||'').trim();
 if(rowId&&memberId)return rowId===memberId;
 const raw=String(row.team||''),display=zonaokStandingDisplayName(groupId,raw);
 return !!member.teamName&&[raw,display].some(v=>v&&zokCategoryKey(v)===zokCategoryKey(member.teamName));
}
function playerStandingGroups(catalog,selected){
 const result=new Map();
 for(const m of selected){
  const wanted=zokCategoryKey(m.groupName||m.leagueName);
  const candidates=Object.entries(catalog).filter(([id,g])=>String(g?.leagueId||id.split(':')[0])===String(m.leagueId)&&Array.isArray(g.standings)&&g.standings.length);
  const exact=entries=>entries.filter(([,g])=>zokCategoryKey(g.name)===wanted);
  const memberId=String(m.teamFilterId||'').trim();
  const byId=memberId?candidates.filter(([,g])=>g.standings.some(r=>playerStandingRowId(r)===memberId)):[];
  const byTeam=byId.length?byId:candidates.filter(([id,g])=>g.standings.some(r=>playerStandingMemberMatches(r,id,m)));
  // A unique team match is sufficient even with a generic category name.
  // If a team belongs to multiple published groups, require an exact group
  // label; never pick an arbitrary group from the same league.
  const scoped=byTeam.length?byTeam:exact(candidates);
  const named=exact(scoped);
  const match=scoped.length===1?scoped[0]:named.length===1?named[0]:null;
  const id=match?match[0]:m.leagueId+'|'+wanted+'|'+(memberId||zokCategoryKey(m.teamName));
  if(!result.has(id))result.set(id,{id,group:match?.[1],name:match?.[1]?.name||m.groupName||m.leagueName,members:[]});
  result.get(id).members.push(m);
 }
 return [...result.values()].sort((a,b)=>{
  const ar=Math.min(...a.members.map(playerStandingAge)),br=Math.min(...b.members.map(playerStandingAge));
  return (ar===br?0:ar-br)||a.name.localeCompare(b.name,'ca',{numeric:true,sensitivity:'base'})||String(a.id).localeCompare(String(b.id),'ca',{numeric:true});
 });
}
function playerStandingTeamMatches(r,group){
 return group.members.some(m=>playerStandingMemberMatches(r,group.id,m));
}
async function renderPlayerStandings(selected,id,parent=root){
 const host=el('section','zok-jp-standings-panel');parent.append(host);
 const universe=D.list(id),appearances=D.matchesFor?.(id)||D.appearances.filter(a=>a.playerId===id);
 const eligible=playerStandingsMemberships(selected,universe,appearances);
 if(!eligible.length){host.append(el('p','zok-jp-note','No hi ha cap acta disponible del jugador en els equips seleccionats.'));return}
 host.append(el('p','zok-jp-note','Carregant classificacions…'));
 try{
  const {catalog,capturedAt}=await loadPlayerStandings();if(!host.isConnected)return;host.replaceChildren();
  const groups=playerStandingGroups(catalog,eligible);
  const preferent=window.ZonaOKPreferentStandings?.(catalog);

  for(const entry of groups){
   const section=el('section','zok-jp-standing-group');section.append(el('h3','zok-jp-gold',entry.name));host.append(section);
   if(!entry.group){section.append(el('p','zok-jp-note','Classificació no disponible per a aquest grup.'));continue}
   const group=entry.group,stamp=new Date(group.standingsAt||group.capturedAt||capturedAt||'');
   const reading=el('div','zok-jp-standing-reading');
   reading.append(el('p','zok-jp-note','Lectura: '+(Number.isNaN(stamp.getTime())?'—':stamp.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}))));
   const ownRows=group.standings.filter(r=>playerStandingTeamMatches(r,entry));
   const rank=btn('Pronòstic',()=>window.ZonaOKOpenCompetitionRanking({id:entry.id,leagueId:group.leagueId,name:entry.name,team:ownRows.length===1?ownRows[0].team:''},{competitions:catalog,capturedAt}),'zok-jp-standing-rank-btn');
   window.ZonaOKSetRankingLabel(rank,'Pronòstic',16);
   rank.title='Obrir el pronòstic de la competició de '+entry.name;rank.setAttribute('aria-label',rank.title);
   reading.append(rank);section.append(reading);
   const rows=group.standings,labels={PTS:'Pts',PJ:'PJ',PG:'PG',PE:'PE',PP:'PP',GF:'GF',GC:'GC',DIF:'DIF',SAN:'SAN'};
   const statKeys=[...new Set(rows.flatMap(r=>Object.keys(r.stats||{})))].filter(k=>rows.some(r=>r.stats?.[k]!==null&&r.stats?.[k]!==undefined&&r.stats?.[k]!==''));
   const fields=statKeys.length?statKeys.map(k=>[labels[k]||k,r=>r.stats?.[k]]):[['Pts',r=>r.points],['PJ',r=>r.played],['GF',r=>r.gf],['GC',r=>r.ga],['DIF',r=>r.difference]];
   const columns=[['Pos.',r=>r.pos??r.position],['Equip',r=>zonaokStandingDisplayName(entry.id,r.team)],...fields];
   const wrap=el('div','zok-jp-rank-wrap'),table=el('table','zok-jp-rank-table zok-jp-standing-table'),thead=el('thead'),hr=el('tr'),body=el('tbody');
   for(const [label] of columns){const th=el('th','',label);th.scope='col';hr.append(th)}thead.append(hr);
   let highlighted=0;
   const bands=preferent?.get(entry.id);
   for(const r of rows){const own=playerStandingTeamMatches(r,entry),tr=el('tr',own?'zok-jp-rank-current':'');window.ZonaOKFederacions?.markFederation(tr,'HC',null,false);if(own)highlighted++;for(const [label,get] of columns){const td=el('td','',String(get(r)??'—'));if(label==='Pos.')window.ZonaOKMarkPreferentStanding?.(td,bands?.get(r.team));tr.append(td)}body.append(tr)}
   table.append(thead,body);wrap.append(table);section.append(wrap);
   if(!highlighted)section.append(el('p','zok-jp-note','No s’ha pogut identificar exactament l’equip del jugador a la taula.'));
  }
 }catch(e){if(host.isConnected)host.replaceChildren(el('p','zok-jp-note','No s’han pogut carregar les classificacions. Torna a provar-ho.'))}
}


const heKey=m=>String(m.leagueId)+'|'+String(m.teamId);
const heRole=s=>s.has('mixed')||s.size>1?'Posició a revisar':s.has('goalkeeper')?'🥅 Porter':s.has('field')?'Jugador de pista':'Posició no verificada';
function heMatches(rows){
 const F=window.ZonaOKFederacions,seen=new Map(),fixtures=new Map();
 const leagueKey=v=>String(v||'').replace(/^HE:/,'');
 const matchKey=(l,m)=>leagueKey(l)+'|'+leagueKey(m);
 for(const kind of ['agenda','resultats'])for(const f of F?.get(kind)?.rows||[]){
  const key=matchKey(f.leagueId||f.league,f.officialMatchId||f.matchId);
  const old=fixtures.get(key)||{};
  fixtures.set(key,{...old,...Object.fromEntries(Object.entries(f).filter(([,v])=>v!==null&&v!==undefined&&v!==''))});
 }
 const valid=v=>Number.isInteger(v)&&v>=0;
 for(const r of rows)for(const a of r.matches||[]){
  if(!a.matchId)continue;
  const k=matchKey(r.leagueId,a.matchId);if(seen.has(k))continue;
  const candidate=fixtures.get(k),teamId=String(r.teamId||''),side=a.side;
  const expected=side==='home'?candidate?.homeTeamId:side==='away'?candidate?.awayTeamId:null;
  const f=candidate&&teamId&&expected!=null&&String(expected)===teamId?candidate:{};
  const team=r.teamName||r.team||'',opponent=a.opponent||(side==='home'?a.away||f.away:side==='away'?a.home||f.home:'');
  const home=a.home||f.home||(side==='home'?team:side==='away'?opponent:'');
  const away=a.away||f.away||(side==='away'?team:side==='home'?opponent:'');
  const ownHome=side==='home'?a.teamScore:side==='away'?a.opponentScore:null;
  const ownAway=side==='away'?a.teamScore:side==='home'?a.opponentScore:null;
  const score=(...values)=>values.find(valid)??null;
  seen.set(k,{...a,leagueId:leagueKey(r.leagueId),competition:r.competition||r.groupName||f.competition,date:a.date||a.iso||f.iso||'',time:a.time||f.time||'',home,away,opponent,homeScore:score(a.homeScore,ownHome,f.homeScore),awayScore:score(a.awayScore,ownAway,f.awayScore),homeLogo:f.homeLogo,awayLogo:f.awayLogo,venue:f.venue});
 }
 return [...seen.values()].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(b.time||'').localeCompare(String(a.time||'')));
}
function heSum(a,k){const v=a.map(x=>x.stats?.[k]).filter(x=>Number.isInteger(x)&&x>=0);return v.length?v.reduce((s,n)=>s+n,0):null}
function heKeeper(a){const acts=a.filter(x=>x.position==='goalkeeper'),m=acts.filter(x=>['home','away'].includes(x.side)&&Number.isInteger(x.homeScore)&&Number.isInteger(x.awayScore)),gc=m.reduce((s,x)=>s+(x.side==='home'?x.awayScore:x.homeScore),0),gf=m.reduce((s,x)=>s+(x.side==='home'?x.homeScore:x.awayScore),0);return {acts:acts.length,n:m.length,gc:m.length?gc:null,gf:m.length?gf:null,avg:m.length?gc/m.length:null}}
function appendPlayerUpcoming(host,members,federation,playerId){
 const details=el('details','zok-jp-upcoming'),summary=el('summary','zok-jp-btn','↑ Pròxims partits'),list=el('div','');details.style.cssText='margin:10px 0';summary.style.cssText='cursor:pointer;display:block;text-align:center;width:100%;box-sizing:border-box;padding:12px;font-weight:800';details.append(summary,list);host.append(details);
 const note=el('p','zok-jp-note','Partits programats dels equips seleccionats. La convocatòria del jugador no està confirmada.');
 const status=el('p','zok-jp-note'),cards=el('div','zok-jp-upcoming-cards');
 status.hidden=true;list.append(note,status,cards);
 let nonLeague=[],official=[],loading=false,loaded=false,error=false;
 function paintUpcoming(){
  if(!details.isConnected)return;
  const rows=[...official,...nonLeague].sort((a,b)=>a.dataset.zokPlayerTime.localeCompare(b.dataset.zokPlayerTime));
  summary.textContent='↑ Pròxims partits'+(loaded||rows.length?' ('+rows.length+')':'');
  status.textContent=loading?'Carregant el calendari oficial…':error?'No s’ha pogut carregar el calendari oficial. Tanca i torna a obrir per reintentar.':loaded&&!rows.length?'No hi ha pròxims partits programats per als equips seleccionats.':'';
  status.hidden=!status.textContent;
  cards.replaceChildren(...rows);
 }
 window.ZonaOKFriendlies?.playerMatches(host,members,federation,details,rows=>{nonLeague=rows;paintUpcoming()},playerId);
 details.addEventListener('toggle',async()=>{if(!details.open||loaded||loading)return;loading=true;error=false;paintUpcoming();
 try{
 const ws=federation==='WS',he=federation==='HE',path=ws?'ws/agenda.json':he?'esp/agenda.json':'zonaok-tots-partits.json';
 const packet=!ws&&!he&&D.seasonFixtures?.length?{matches:D.seasonFixtures}:await fetch(new URL(path,document.baseURI),{cache:'no-cache'}).then(response=>{if(!response.ok)throw Error('HTTP '+response.status);return response.json()});if((he&&packet.source!=='RFEP')||(ws&&packet.source!=='WSE'))throw Error('Font incorrecta');const data=packet.matches||packet.rows;if(!Array.isArray(data))throw Error('Agenda no disponible');
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim(),lid=v=>String(v||'').replace(/^(HE|WS):/,'').split(':')[0],now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()),seen=new Set();
 const fixtures=data.filter(r=>{if(!r.home||!r.away||!/^\d{4}-\d{2}-\d{2}$/.test(r.iso||'')||String(r.iso)+' '+String(r.time||'23:59')<now||/cancel|anul|final|acab|susp[eè]s/i.test(String(r.status||''))||[r.homeScore,r.awayScore].every(v=>v!==null&&v!==undefined&&v!==''&&Number.isInteger(Number(v)))||window.ZonaOKFederacions?.hiddenCompetition(r))return false;
 if(!members.some(m=>{if(!lid(m.leagueId)||lid(m.leagueId)!==lid(r.leagueId||r.league))return false;const id=String(he||ws?m.teamId:m.teamFilterId||''),name=norm(m.teamName);return ['home','away'].some(side=>{const rid=String(r[side+'TeamId']||r[side+'FilterId']||'');if(id&&rid&&id===rid)return true;if(he&&id&&rid)return false;return !!name&&name===norm(r[side]);});}))return false;
 const k=lid(r.leagueId||r.league)+'|'+String(r.officialMatchId||r.matchId||[r.iso,r.time,r.home,r.away].join('|'));if(seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>(a.iso+' '+(a.time||'')).localeCompare(b.iso+' '+(b.time||'')));
 if(!details.isConnected)return;
 official=fixtures.map(r=>{const main=el('div','zok-jp-match-content'),side=el('div','zok-jp-match-side'),title=el('strong','',r.iso.split('-').reverse().join('/')+' · '+(r.time||'Hora pendent'));main.append(title,el('p','',''+r.home+' – '+r.away),el('p','zok-jp-note',(r.competition||'')+(r.round?' · J '+r.round:'')+(r.venue?' · '+r.venue:'')));side.append(el('strong','zok-jp-match-score','— : —'));const c=card();c.classList.add('zok-jp-match-card');c.dataset.zokPlayerTime=r.iso+'T'+(r.time||'23:59');window.ZonaOKFederacions?.markFederation(c,federation,title);c.append(main,side);return c});
 loaded=true;
 }catch(e){error=true}
 finally{loading=false;paintUpcoming()}
 });
}
let heToken=0;
async function renderHEProfile(context=null){
 const root=context?.host||$('jp-profile'),token=++heToken,id=context?.id||active,p=byId(id),members=HE()?.list(id)||[];let selectedKey=context?ALL:membershipKey;if(!p||!members.length)return;
 root.replaceChildren();
 const head=el('div','zok-jp-profile-title'),backButtons=el('div','zok-jp-profile-back');backButtons.append(btn('← Cercador',back));if(rankHistory.length)backButtons.append(btn('← Rànquing',backToRanking));head.append(backButtons,star(id,renderProfile));root.append(head);
 const hero=el('div','zok-jp-hero'),avatarHost=el('div'),info=el('div');hero.append(avatarHost,info);info.append(el('h2','',profileDisplayName(id,p.name)));markProfileIdentity(hero,id,info.querySelector('h2'));root.append(hero);avatar(id,true).then(a=>{if(avatarHost.isConnected)avatarHost.replaceChildren(a)});
 const label=el('label','','Equip i competició'),sel=el('select');sel.id='jp-membership';const total=el('option','','Tots els equips');total.value=ALL;sel.append(total);
 for(const m of members){const o=el('option','',m.teamName+' · '+m.groupName);o.value=heKey(m);sel.append(o)}
 if(!members.some(m=>heKey(m)===selectedKey))selectedKey=ALL;if(!context)membershipKey=selectedKey;sel.value=selectedKey;sel.onchange=()=>{membershipKey=sel.value;rankingCategory='';renderProfile()};if(!context)unifiedPicker(sel,id);label.append(sel);
 const selected=selectedKey===ALL?members:members.filter(m=>heKey(m)===selectedKey),roles=new Set(selected.map(m=>m.position).filter(Boolean)),keeper=roles.size===1&&roles.has('goalkeeper'),field=roles.size===1&&roles.has('field');
 info.append(el('p','zok-jp-gold',heRole(roles)),el('p','zok-jp-note',(p.birthYear??'—')+' · 2026/2027'),el('p','zok-jp-note','Categoria: '+[...new Set(selected.map(m=>m.groupName).filter(Boolean))].join(' / ')),el('p','zok-jp-note',[...new Set(selected.map(m=>m.teamName).filter(Boolean))].join(' / ')));
 const {controls,message}=profilePhotoControls(id);const officialLinks=[...new Map(selected.flatMap(m=>{
  const league=String(m.leagueId||'').replace(/^HE:/,''),team=String(m.teamId||''),player=String(id).replace(/^HE:/,'');
  if(![league,team,player].every(v=>/^[1-9]\d*$/.test(v)))return [];
  const u=new URL('https://www.hockeypatines.fep.es/');
  u.search=new URLSearchParams({liga:league,vista:'plantillas',filtro:team,jugador:player,s:'41'}).toString();
  return [[u.href,{url:u.href,label:[m.teamName,m.groupName].filter(Boolean).join(' · ')}]];
 })).values()];
 if(officialLinks.length===1){const l=el('a','zok-jp-btn zok-jp-fecapa','RFEP');l.href=officialLinks[0].url;l.target='_blank';l.rel='noopener noreferrer';controls.append(l)}
 else if(officialLinks.length>1){const picker=el('details','zok-jp-fecapa-picker'),summary=el('summary','zok-jp-btn zok-jp-fecapa','RFEP'),menu=el('div','zok-jp-fecapa-menu');for(const x of officialLinks){const l=el('a','zok-jp-btn',x.label);l.href=x.url;l.target='_blank';l.rel='noopener noreferrer';menu.append(l)}picker.append(summary,menu);controls.append(picker)}
 root.append(controls,message,label);
 const nav=el('div','zok-jp-segment zok-jp-profile-tabs');for(const t of ['Resum','Partits','Equips','Classificacions','Rànquings']){const b=btn(t==='Rànquings'?(keeper?'Porters':field?'Golejadors':'Rànquings'):t,()=>{tab=t;renderProfile()});b.setAttribute('aria-pressed',String(tab===t));nav.append(b)}root.append(nav);if(!context)compactProfileHeader(root,head,hero,controls,message,label,nav);
 const body=el('div','zok-jp-federated-content');root.append(body);if(context){root.replaceChildren(el('h3','zok-jp-gold','HE · Competicions estatals'),el('p','zok-jp-note',[...new Set(selected.map(m=>[m.teamName,m.groupName].filter(Boolean).join(' · ')))].join(' / ')),body);}body.append(el('p','zok-jp-note','Carregant les dades HE…'));
 let all=[];const f=window.ZonaOKFederacions;
 const view=tab;
 try{await Promise.all([
  view==='Classificacions'?f.load('classificacions'):view==='Rànquings'?HE().profiles().then(r=>{all=r}):HE().profileFor(id).then(r=>{all=r}),
  (view==='Resum'||view==='Partits'||view==='Equips'||(view==='Rànquings'&&keeper))?Promise.allSettled([f.load('agenda'),f.load('resultats')]):null
 ]);}catch{}
 if((context?(!combinedIdentity(active)||identityPairs.get(active)!==id||!unifiedAll):active!==id)||token!==heToken||!body.isConnected)return;
 const records=selected.map(m=>all.find(r=>'HE:'+String(r.playerId)===id&&heKey(r)===heKey(m))||m),matches=heMatches(records),dorsals=[...new Set(matches.map(a=>a.shirtNumber).filter(Number.isInteger))].sort((a,b)=>a-b);
 if(dorsals.length)info.querySelector('.zok-jp-gold').textContent='Dorsal '+dorsals.join(' / ')+' · '+heRole(roles);
 body.replaceChildren();if(view!=='Classificacions'&&!selected.every(m=>all.some(r=>'HE:'+String(r.playerId)===id&&heKey(r)===heKey(m))))body.append(el('p','zok-jp-note','Algunes estadístiques individuals no estan disponibles. Es mostren les dades verificades.'));
 const k=heKeeper(matches),known=records.length===1?records[0].sports||{}:{},calc=key=>heSum(matches,key)??(Number.isInteger(known[key])?known[key]:null);
 if(tab==='Resum'){
  const grid=el('div','zok-jp-grid'),goals=calc('goals'),pj=matches.length||null;
  const season=keeper?keeperTeamSeason('HE',selected,window.ZonaOKFederacions?.heRows()):null;
  if(keeper)keeperSummary(body,id,p.name,'HE',selected,matches,k,season,[['Actes com a porter',k.acts],['Faltes comeses',calc('foulsCommitted')],['Faltes rebudes',calc('foulsReceived')]],
   [['Grogues',calc('yellowCards')],['Blaves',calc('blueCards')],['Vermelles',calc('redCards')]],keeperTeamFields(season));
  else{
   const fields=field?[['Consta a l’acta',pj],['Gols',goals],['Gols/acta',pj&&goals!=null?decimal(goals/pj):null],['Assist.',calc('assists')]]:[['Consta a l’acta',pj]];
   fields.push(['Faltes comeses',calc('foulsCommitted')],['Faltes rebudes',calc('foulsReceived')]);
   fieldSummary(body,fields,[['Grogues',calc('yellowCards')],['Blaves',calc('blueCards')],['Vermelles',calc('redCards')]],keeperTeamSeason('HE',selected,window.ZonaOKFederacions?.heRows()));
  }
 }else if(tab==='Partits'){
  appendPlayerUpcoming(body,selected,'HE',id);
  for(const a of matches){const c=card(),main=el('div','zok-jp-match-content'),side=el('div','zok-jp-match-side'),valid=Number.isInteger(a.homeScore)&&Number.isInteger(a.awayScore),own=a.side==='home'?a.homeScore:a.awayScore,opp=a.side==='home'?a.awayScore:a.homeScore,kind=valid?(own>opp?'win':own<opp?'loss':'draw'):'unknown';
   main.append(el('strong','',[a.date,a.opponent||(a.side==='home'?a.away:a.home)].filter(Boolean).join(' · ')||'Partit '+a.matchId));
   const statsLine=el('div','zok-jp-match-stats');
   statsLine.append(el('span','zok-jp-gold',a.position==='goalkeeper'?(valid?'GC equip: '+opp:'GC equip: —'):(a.stats?.goals??'—')+' gols · '+(a.stats?.assists??'—')+' assist.'));
   const individual=individualMatchNote('HE',id,a);if(individual)statsLine.append(individual);
   const cards=el('span','zok-jp-match-card-counts');for(const [k,l,col] of [['yellowCards','Grogues','yellow'],['blueCards','Blaves','blue'],['redCards','Vermelles','red']])cards.append(cardCount(l,col,a.stats?.[k]));statsLine.append(cards);main.append(statsLine);
   const foot=el('div','zok-jp-match-foot');foot.append(el('p','zok-jp-note',(selectedKey===ALL&&a.competition?a.competition+' · ':'')+'Dorsal '+(a.shirtNumber??'—')+(a.captain?' · Capità':'')+' · '+(a.position==='goalkeeper'?'Porter':a.position==='field'?'Pista':'Posició no verificada')));main.append(foot);
   const score=el('strong','zok-jp-match-score '+kind,valid?a.homeScore+' : '+a.awayScore:'— : —');score.setAttribute('aria-label',({win:'Victòria',loss:'Derrota',draw:'Empat',unknown:'Resultat no verificat'})[kind]+': '+score.textContent);side.append(score);
   if(a.home&&a.away){const b=btn('Acta',()=>window.ZonaOKActaFitxa?.open({...a,iso:a.date,federation:'HE',officialMatchId:String(a.matchId)}));b.classList.add('zok-jp-he-acta');side.append(b);}
   c.classList.add('zok-jp-match-card');c.dataset.zokPlayerTime=String(a.date||'')+'T'+String(a.time||'00:00');window.ZonaOKFederacions?.markFederation(c,'HE',main.querySelector('strong'));c.append(main,side);body.append(c);
  }if(!matches.length)body.append(el('p','zok-jp-note','Encara no hi ha actes disponibles.'));
 }else if(tab==='Equips'){
  for(const r of records){const a=heMatches([r]),q=heKeeper(a),role=heRole(new Set(a.map(x=>x.position).filter(Boolean))),teamHead=el('div','zok-jp-team-head'),played=Number.isInteger(r.sports?.played)?r.sports.played:null;
   teamHead.append(el('strong','zok-jp-team-name',r.teamName||r.team),el('strong','zok-jp-team-pj',played!=null?played+' PJ':a.length+' actes'));
   const c=card(teamHead,el('p','zok-jp-gold',r.competition||r.groupName),el('p','zok-jp-note',role+' · 2026/2027')),line=el('div','zok-jp-team-cards');
   for(const [key,label,color] of [['yellowCards','Grogues','yellow'],['blueCards','Blaves','blue'],['redCards','Vermelles','red']])line.append(cardCount(label,color,Number.isInteger(r.sports?.[key])?r.sports[key]:heSum(a,key)));
   if(a.length)line.append(el('strong','zok-jp-team-goals',q.acts?(q.gc??'—')+' GC equip':(heSum(a,'goals')??'—')+' gols'));c.append(line);body.append(c);
  }
 }else if(tab==='Classificacions'){
  const groups=Object.values(window.ZonaOKFederacions?.get('classificacions')?.competitions||{});let n=0;
  for(const lid of new Set(selected.map(m=>String(m.leagueId))))for(const g of groups.filter(g=>String(g.leagueId).replace(/^HE:/,'')===lid)){n++;body.append(el('h3','zok-jp-gold',g.name));const reading=el('div','zok-jp-standing-reading'),stamp=new Date(g.standingsAt||g.capturedAt||'');reading.append(el('p','zok-jp-note','Lectura: '+(Number.isNaN(stamp.getTime())?'—':stamp.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}))));if(['3568','3569','3574','3575'].includes(lid)){const own=g.standings.filter(r=>selected.some(m=>String(m.teamId)===String(r.teamId)&&String(m.leagueId).replace(/^HE:/,'')===lid));const rank=btn('Pronòstic',()=>window.ZonaOKOpenTeamRanking?.('HE:'+lid,{groupId:'HE:'+lid+':clasificacion-general',category:g.name,team:own.length===1?own[0].team:''}),'zok-jp-standing-rank-btn');window.ZonaOKSetRankingLabel?.(rank,'Pronòstic',16);rank.title='Obrir el pronòstic de '+g.name;rank.setAttribute('aria-label',rank.title);reading.append(rank)}body.append(reading);const t=el('table','zok-jp-rank-table'),h=el('tr');for(const l of ['Pos.','Equip','PJ','Pts','GF','GC'])h.append(el('th','',l));const th=el('thead');th.append(h);t.append(th);const tb=el('tbody');for(const r of g.standings){const tr=el('tr');if(selected.some(m=>String(m.teamId)===String(r.teamId)&&String(m.leagueId)===lid))tr.style.background='#55472c';for(const v of [r.pos,r.team,r.played,r.points,r.gf,r.ga])tr.append(el('td','',String(v??'—')));tb.append(tr)}t.append(tb);const w=el('div');w.style.overflowX='auto';w.append(t);body.append(w);}
  if(!n)body.append(el('p','zok-jp-note','Classificació no disponible.'));
 }else if(tab==='Rànquings'){
  if(!keeper&&!field){body.append(el('p','zok-jp-note','Posició pendent de verificació. No hi ha rànquing assignat.'));return;}
  const leagues=[...new Map(selected.map(m=>[String(m.leagueId),m.groupName])).entries()],s=el('select');for(const [v,l] of leagues){const o=el('option','',l);o.value=v;s.append(o)}let heRanking=context?combinedHERankingCategory:rankingCategory;if(!leagues.some(([v])=>v===heRanking))heRanking=leagues[0]?.[0]||'';if(context)combinedHERankingCategory=heRanking;else rankingCategory=heRanking;s.value=heRanking;s.setAttribute('aria-label',keeper?'Categoria del rànquing de porters':'Categoria dels golejadors');s.onchange=()=>{if(context)combinedHERankingCategory=s.value;else rankingCategory=s.value;renderProfile()};body.append(s);
  const groups=new Map();for(const r of all.filter(r=>String(r.leagueId)===heRanking)){const pid=String(r.playerId);if(!groups.has(pid))groups.set(pid,[]);groups.get(pid).push(r)}
  if(keeper){
   const keepers=[];
   for(const [pid,rs] of groups){
    const playerId='HE:'+pid,matches=heMatches(rs),members=(HE()?.list(playerId)||[]).filter(m=>String(m.leagueId).replace(/^HE:/,'')===heRanking.replace(/^HE:/,'')&&m.position==='goalkeeper');
    if(!members.length&&!matches.some(m=>m.position==='goalkeeper'))continue;
    keepers.push({playerId,name:rs[0].name,club:[...new Set(rs.map(r=>r.teamName))].join(' / '),members:members.length?members:rs,matches});
   }
   renderKeeperRank(body,'HE',keepers,window.ZonaOKFederacions?.heRows(),id);
  }else{
   const ranks=[];
   for(const [pid,rs] of groups){
    const a=heMatches(rs),positions=new Set(a.map(m=>m.position).filter(Boolean)),g=heSum(a,'goals');
    if(positions.size!==1||!positions.has('field')||g==null)continue;
    ranks.push({id:'HE:'+pid,name:rs[0].name,team:[...new Set(rs.map(r=>r.teamName))].join(' / '),value:g,n:a.length});
   }
   ranks.sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name,'ca'));

   let rank=0,last;
   const rows=ranks.map((r,i)=>{if(r.value!==last)rank=i+1;last=r.value;return {playerId:r.id,cells:[rank,r.name,r.team,r.value,r.n+'*',r.n?decimal(r.value/r.n)+'*':'—']}});
   if(rows.length)rankTable(['Pos.','Jugador','Club','Gols','PJ','Gols/PJ'],rows,id,body);
   else body.append(el('p','zok-jp-note','No hi ha golejadors disponibles.'));
  }
  body.title='* PJ i mitjana provisionals segons les actes disponibles.';
 }
 if(tab!=='Resum')body.title=[body.title,'Font: RFEP · Dades parcials de les actes disponibles. Constar a l’acta no acredita minuts jugats.'].filter(Boolean).join(' ');
}

function renderWSKeepers(host,league,fixtures,id){
 const groups=new Map(),W=window.ZonaOKFederacions;
 for(const row of fixtures){
   if(String(row.leagueId).replace(/^WS:/,'')!==league)continue;
   const act=W?.wsActa(row);
   for(const p of act?.report?.rows||[]){
     if(p.position!=='goalkeeper'||!p.playerId||!p.name||!['home','away'].includes(p.side))continue;
     const id='WS:'+String(p.playerId).replace(/^WS:/,'');
     if(!groups.has(id))groups.set(id,{name:p.name,teams:new Set(),matches:[]});
     const g=groups.get(id);g.teams.add(p.teamName||row[p.side]);g.matches.push({...p,...row,matchId:row.officialMatchId||row.matchId});
   }
 }
 const entries=[...groups].map(([playerId,g])=>{
   const members=(WS()?.list(playerId)||[]).filter(m=>String(m.leagueId).replace(/^WS:/,'')===league&&m.position==='goalkeeper');
   return {playerId,name:g.name,club:[...g.teams].join(' / '),members:members.length?members:g.matches.map(m=>({leagueId:league,teamName:m[m.side],teamId:m[m.side+'TeamId']})),matches:g.matches};
 });
 renderKeeperRank(host,'WS',entries,fixtures,id);
}
function renderWSScorers(host,competition){
 host.append(el('h2','zok-jp-gold',competition));
 const lid=Object.keys(WS()?.names||{}).find(k=>WS().names[k]===competition);
 if(!WS()?.loaded){host.append(el('p','zok-jp-note','Carregant estadístiques WSE…'));return;}
 const records=WS().stats.filter(r=>String(r.leagueId)===lid&&Number.isInteger(r.goals)).sort((a,b)=>b.goals-a.goals||Number(a.rank)-Number(b.rank));
 if(!records.length){host.append(el('p','zok-jp-note','No hi ha estadístiques disponibles.'));return;}
 const attempts=v=>v?.attempts!=null?v.scored+'/'+v.attempts:null;rankTable(['Pos.','Jugador','Club','Gols','PJ','Gols/PJ','Assist.','FD','Pen.','Blaves','Verm.'],records.map((r,i)=>({playerId:'WS:'+r.playerId,cells:[r.rank??i+1,r.name,r.shortTeam,r.goals,r.played,r.goalsPerGame,r.assists,attempts(r.directFreeHits),attempts(r.penalties),r.blueCards,r.redCards]})),active,host);
 host.append(el('p','zok-jp-note','Font: WSE · Estadístiques oficials. — = dada no disponible.'));
}
async function renderWSProfile(){
 const token=++heToken,id=active,p=byId(id),members=WS()?.list(id)||[];if(!p||!members.length)return;
 root.replaceChildren();
 const head=el('div','zok-jp-profile-title'),backButtons=el('div','zok-jp-profile-back');backButtons.append(btn('← Cercador',back));if(rankHistory.length)backButtons.append(btn('← Rànquing',backToRanking));head.append(backButtons,star(id,renderProfile));root.append(head);
 const hero=el('div','zok-jp-hero'),avatarHost=el('div'),info=el('div');hero.append(avatarHost,info);info.append(el('h2','',p.name));window.ZonaOKFederacions?.markFederation(hero,'WS',info.querySelector('h2'));root.append(hero);avatar(id,true).then(a=>{if(avatarHost.isConnected)avatarHost.replaceChildren(a)});
 const label=el('label','','Equip i competició'),sel=el('select');sel.id='jp-membership';const total=el('option','','Tots els equips');total.value=ALL;sel.append(total);
 for(const m of members){const o=el('option','',m.teamName+' · '+m.groupName);o.value=heKey(m);sel.append(o)}
 if(!members.some(m=>heKey(m)===membershipKey))membershipKey=ALL;sel.value=membershipKey;sel.onchange=()=>{membershipKey=sel.value;rankingCategory='';renderProfile()};label.append(sel);
 const selected=membershipKey===ALL?members:members.filter(m=>heKey(m)===membershipKey),roles=new Set(selected.map(m=>m.position).filter(Boolean)),keeper=roles.size===1&&roles.has('goalkeeper'),field=roles.size===1&&roles.has('field');
 info.append(el('p','zok-jp-gold',heRole(roles)),el('p','zok-jp-note',(p.birthYear??'—')+' · 2026/2027'),el('p','zok-jp-note','Categoria: '+[...new Set(selected.map(m=>m.groupName).filter(Boolean))].join(' / ')),el('p','zok-jp-note',[...new Set(selected.map(m=>m.teamName).filter(Boolean))].join(' / ')));
 const {controls,message}=profilePhotoControls(id);const officialLinks=[...new Map(selected.flatMap(m=>{
  const league=String(m.leagueId||'').replace(/^WS:/,''),team=String(m.teamId||''),player=String(id).replace(/^WS:/,'');
  if(![league,team,player].every(v=>/^[1-9]\d*$/.test(v)))return [];
  const u=new URL('https://www.wse.sidgad.com/');
  u.search=new URLSearchParams({liga:league,vista:'plantillas',filtro:team,jugador:player,s:'41'}).toString();
  return [[u.href,{url:u.href,label:[m.teamName,m.groupName].filter(Boolean).join(' · ')}]];
 })).values()];
 if(officialLinks.length===1){const l=el('a','zok-jp-btn zok-jp-fecapa','WSE');l.href=officialLinks[0].url;l.target='_blank';l.rel='noopener noreferrer';controls.append(l)}
 else if(officialLinks.length>1){const picker=el('details','zok-jp-fecapa-picker'),summary=el('summary','zok-jp-btn zok-jp-fecapa','WSE'),menu=el('div','zok-jp-fecapa-menu');for(const x of officialLinks){const l=el('a','zok-jp-btn',x.label);l.href=x.url;l.target='_blank';l.rel='noopener noreferrer';menu.append(l)}picker.append(summary,menu);controls.append(picker)}
 root.append(controls,message,label);
 const nav=el('div','zok-jp-segment zok-jp-profile-tabs');for(const t of ['Resum','Partits','Equips','Classificacions','Rànquings']){const b=btn(t==='Rànquings'?(keeper?'Porters':field?'Golejadors':'Rànquings'):t,()=>{tab=t;renderProfile()});b.setAttribute('aria-pressed',String(tab===t));nav.append(b)}root.append(nav);compactProfileHeader(root,head,hero,controls,message,label,nav);
 const body=el('div','zok-jp-federated-content');root.append(body);body.append(el('p','zok-jp-note','Carregant la fitxa WS…'));
 const F=window.ZonaOKFederacions;
 const view=tab,records=selected;
 let fixtures=[],matches=[];
 if(view==='Classificacions')await F.loadWS('classificacions');
 else if(view==='Rànquings'){
  if(keeper){await Promise.all(['agenda','resultats','actes'].map(k=>F.loadWS(k)));fixtures=F.wsRows();}
  else await WS().load();
 }else{
  const slim=await WS().profileFor(id);
  if(slim){
   fixtures=slim.fixtures;
   matches=slim.matches.filter(p=>records.some(m=>p.leagueId==='WS:'+m.leagueId&&D.norm(p.teamName)===D.norm(m.teamName)));
  }else{
   await Promise.all(['agenda','resultats','actes'].map(k=>F.loadWS(k)));
   fixtures=F.wsRows();
   for(const m of records)for(const r of fixtures){if(r.leagueId!=='WS:'+m.leagueId)continue;const a=F.wsActa(r);if(!a)continue;for(const p of a.report.rows||[]){if('WS:'+p.playerId!==id||D.norm(p.teamName)!==D.norm(m.teamName))continue;matches.push({...p,...r,date:r.iso,opponent:p.side==='home'?r.away:r.home,matchId:r.officialMatchId,leagueId:r.leagueId});}}
  }
 }
 if(active!==id||token!==heToken||!body.isConnected)return;
 const unique=[...new Map(matches.map(r=>[r.leagueId+'|'+r.matchId,r])).values()];matches.splice(0,matches.length,...unique.sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)));
 const dorsals=[...new Set(matches.map(a=>a.shirtNumber).filter(Number.isInteger))].sort((a,b)=>a-b);
 if(dorsals.length)info.querySelector('.zok-jp-gold').textContent='Dorsal '+dorsals.join(' / ')+' · '+heRole(new Set(matches.map(a=>a.position).filter(Boolean)));
 body.replaceChildren();
 const k=heKeeper(matches),known=records.length===1?records[0].sports||{}:{},calc=key=>Number.isInteger(known[key])?known[key]:heSum(matches,key);
 if(tab==='Resum'){
  const grid=el('div','zok-jp-grid'),goals=calc('goals'),pj=known.played??matches.length??null;
  const season=keeper?keeperTeamSeason('WS',selected,fixtures):null;
  if(keeper)keeperSummary(body,id,p.name,'WS',selected,matches,k,season,[['Actes com a porter',k.acts],['Faltes comeses',calc('foulsCommitted')],['Faltes rebudes',calc('foulsReceived')]],
   [['Grogues',calc('yellowCards')],['Blaves',calc('blueCards')],['Vermelles',calc('redCards')]],keeperTeamFields(season));
  else{
   const fields=field?[[Number.isInteger(known.played)?'PJ':'Consta a l’acta',pj],['Gols',goals],[Number.isInteger(known.played)?'Gols/PJ':'Gols/acta',pj&&goals!=null?decimal(goals/pj):null],['Assist.',calc('assists')]]:[[Number.isInteger(known.played)?'PJ':'Consta a l’acta',pj]];
   fields.push(['Faltes comeses',calc('foulsCommitted')],['Faltes rebudes',calc('foulsReceived')]);
   fieldSummary(body,fields,[['Grogues',calc('yellowCards')],['Blaves',calc('blueCards')],['Vermelles',calc('redCards')]],keeperTeamSeason('WS',selected,fixtures));
  }
 }else if(tab==='Partits'){
  appendPlayerUpcoming(body,selected,'WS',id);
  for(const a of matches){const c=card(),main=el('div','zok-jp-match-content'),side=el('div','zok-jp-match-side'),valid=Number.isInteger(a.homeScore)&&Number.isInteger(a.awayScore),own=a.side==='home'?a.homeScore:a.awayScore,opp=a.side==='home'?a.awayScore:a.homeScore,kind=valid?(own>opp?'win':own<opp?'loss':'draw'):'unknown';
   main.append(el('strong','',[a.date,a.opponent||(a.side==='home'?a.away:a.home)].filter(Boolean).join(' · ')||'Partit '+a.matchId));
   const statsLine=el('div','zok-jp-match-stats');
   statsLine.append(el('span','zok-jp-gold',a.position==='goalkeeper'?(valid?'GC equip: '+opp:'GC equip: —'):(a.stats?.goals??'—')+' gols · '+(a.stats?.assists??'—')+' assist.'));
   const individual=individualMatchNote('WS',id,a);if(individual)statsLine.append(individual);
   const cards=el('span','zok-jp-match-card-counts');for(const [k,l,col] of [['yellowCards','Grogues','yellow'],['blueCards','Blaves','blue'],['redCards','Vermelles','red']])cards.append(cardCount(l,col,a.stats?.[k]));statsLine.append(cards);main.append(statsLine);
   const foot=el('div','zok-jp-match-foot');foot.append(el('p','zok-jp-note',(membershipKey===ALL&&a.competition?a.competition+' · ':'')+'Dorsal '+(a.shirtNumber??'—')+(a.captain?' · Capità':'')+' · '+(a.position==='goalkeeper'?'Porter':a.position==='field'?'Pista':'Posició no verificada')));main.append(foot);
   const score=el('strong','zok-jp-match-score '+kind,valid?a.homeScore+' : '+a.awayScore:'— : —');score.setAttribute('aria-label',({win:'Victòria',loss:'Derrota',draw:'Empat',unknown:'Resultat no verificat'})[kind]+': '+score.textContent);side.append(score);
   if(a.home&&a.away){const b=btn('Acta',()=>window.ZonaOKWSActa?.open({...a,iso:a.date,federation:'WS',officialMatchId:String(a.matchId)}));b.classList.add('zok-jp-he-acta');side.append(b);}
   c.classList.add('zok-jp-match-card');c.dataset.zokPlayerTime=String(a.date||'')+'T'+String(a.time||'00:00');window.ZonaOKFederacions?.markFederation(c,'WS',main.querySelector('strong'));c.append(main,side);body.append(c);
  }if(!matches.length)body.append(el('p','zok-jp-note','Encara no hi ha actes disponibles.'));
 }else if(tab==='Equips'){
  for(const r of records){const a=matches.filter(m=>m.leagueId==='WS:'+r.leagueId&&D.norm(m.teamName)===D.norm(r.teamName)),q=heKeeper(a),role=heRole(new Set(a.map(x=>x.position).filter(Boolean))),teamHead=el('div','zok-jp-team-head'),played=Number.isInteger(r.sports?.played)?r.sports.played:null;
   teamHead.append(el('strong','zok-jp-team-name',r.teamName||r.team),el('strong','zok-jp-team-pj',played!=null?played+' PJ':a.length+' actes'));
   const c=card(teamHead,el('p','zok-jp-gold',r.competition||r.groupName),el('p','zok-jp-note',role+' · 2026/2027')),line=el('div','zok-jp-team-cards');
   for(const [key,label,color] of [['yellowCards','Grogues','yellow'],['blueCards','Blaves','blue'],['redCards','Vermelles','red']])line.append(cardCount(label,color,Number.isInteger(r.sports?.[key])?r.sports[key]:heSum(a,key)));
   if(a.length)line.append(el('strong','zok-jp-team-goals',q.acts?(q.gc??'—')+' GC equip':(heSum(a,'goals')??'—')+' gols'));c.append(line);body.append(c);
  }
 }else if(tab==='Classificacions'){
  const groups=Object.values(F.wsStandings());let n=0;
  for(const lid of new Set(selected.map(m=>String(m.leagueId))))for(const g of groups.filter(g=>String(g.leagueId).replace(/^WS:/,'')===lid)){n++;body.append(el('h3','zok-jp-gold',g.name));const reading=el('div','zok-jp-standing-reading'),stamp=new Date(g.standingsAt||g.capturedAt||'');reading.append(el('p','zok-jp-note','Lectura: '+(Number.isNaN(stamp.getTime())?'—':stamp.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}))));if(false){const own=g.standings.filter(r=>selected.some(m=>String(m.teamId)===String(r.teamId)&&String(m.leagueId).replace(/^WS:/,'')===lid));const rank=btn('Pronòstic',()=>window.ZonaOKOpenTeamRanking?.('HE:'+lid,{groupId:'HE:'+lid+':clasificacion-general',category:g.name,team:own.length===1?own[0].team:''}),'zok-jp-standing-rank-btn');window.ZonaOKSetRankingLabel?.(rank,'Pronòstic',16);rank.title='Obrir el pronòstic de '+g.name;rank.setAttribute('aria-label',rank.title);reading.append(rank)}body.append(reading);const t=el('table','zok-jp-rank-table'),h=el('tr');for(const l of ['Pos.','Equip','PJ','Pts','GF','GC'])h.append(el('th','',l));const th=el('thead');th.append(h);t.append(th);const tb=el('tbody');for(const r of g.standings){const tr=el('tr');if(selected.some(m=>String(m.teamId)===String(r.teamId)&&String(m.leagueId)===lid))tr.style.background='#23534d';for(const v of [r.pos,r.team,r.played,r.points,r.gf,r.ga])tr.append(el('td','',String(v??'—')));tb.append(tr)}t.append(tb);const w=el('div');w.style.overflowX='auto';w.append(t);body.append(w);}
  if(!n)body.append(el('p','zok-jp-note','Classificació no disponible.'));
 }else if(tab==='Rànquings'){
 const leagues=[...new Map(selected.map(m=>[String(m.leagueId),m.groupName])).entries()],sel=el('select');for(const [v,l] of leagues){const o=el('option','',l);o.value=v;sel.append(o)}if(!leagues.some(([v])=>v===rankingCategory))rankingCategory=leagues[0]?.[0]||'';sel.value=rankingCategory;sel.setAttribute('aria-label',keeper?'Categoria del rànquing de porters':'Categoria dels golejadors');sel.onchange=()=>{rankingCategory=sel.value;renderProfile()};if(leagues.length>1)body.append(sel);if(keeper)renderWSKeepers(body,rankingCategory,fixtures,id);else renderWSScorers(body,WS().names[rankingCategory]);
 }
 if(tab!=='Resum')body.title='Font: WSE · Dades oficials disponibles. — = dada no disponible.';
}
function renderProfile(){
 root.classList.remove('zok-jp-embedded-scorers');
 if(isWS(active))return renderWSProfile();
 if(!combinedIdentity(active))return isHE(active)?renderHEProfile():renderHCProfile();
 if(!unifiedAll&&isHE(active))return renderHEProfile();
 const hc=preferredIdentity(active),he=identityPairs.get(hc);
 if(!canOpenPlayer(hc)){
  if(combinedHCLoading===hc)return;
  combinedHCLoading=hc;
  root.replaceChildren(btn('← Cercador',back),el('p','zok-jp-note','Carregant el perfil HC + HE…'));
  const load=async()=>{try{await D.loadPlayer?.(hc);if(!canOpenPlayer(hc))await window.ZonaOKEnsureFullPlayers?.();const person=D.players.find(p=>p.playerId===hc);if(person)playerIndex.set(hc,person)}catch{}finally{combinedHCLoading=null}
   if(!active||preferredIdentity(active)!==hc||(!unifiedAll&&isHE(active)))return;
   if(canOpenPlayer(hc))renderProfile();else{unifiedAll=false;active=he;membershipKey=ALL;renderHEProfile();root.prepend(el('p','zok-jp-note','Les dades HC no s’han pogut carregar. Pots reintentar-les des del selector d’equips.'))}
  };void load();return;
 }
 active=hc;if(unifiedAll)membershipKey=ALL;renderHCProfile();
 if(active!==hc||!unifiedAll)return;
 const host=el('section','zok-jp-federated-content');host.style.marginTop='16px';root.append(host);
 void renderHEProfile({host,id:he});
}
function renderHCProfile(){const id=active,p=byId(id);if(!p)return;const rows=D.list(id);if(!rows.length)return;const exact=rows.find(x=>key(x)===membershipKey);const all=membershipKey===ALL||!exact;const m=exact||rows[0];membershipKey=all?ALL:key(m);const selected=all?rows:[m],match=uniqueMatches(selected,id),allMatches=uniqueMatches(rows,id),totals=profileTotals(selected,match,rows,allMatches),sp=totals.sp;const keeperRows=selected.filter(x=>rankingPosition([x],rows,allMatches).isKeeper),fieldRows=selected.filter(x=>!keeperRows.includes(x)&&x.position==='field'),keeper=keeperRows.length>0;const rankingKeeper=rankingPosition(selected,rows,allMatches).isKeeper;const positions=[...new Set(selected.map(x=>x.position).filter(Boolean))];const position=positions.length>1?'Diverses posicions':rankingKeeper?'Porter':positions[0]==='field'?'Jugador de pista':'Posició no verificada';root.replaceChildren();const head=el('div','zok-jp-profile-title');const backButtons=el('div','zok-jp-profile-back');backButtons.append(btn(embeddedCategory?'← Golejadors':'← Cercador',back));if(rankHistory.length)backButtons.append(btn('← Rànquing',backToRanking));head.append(backButtons,star(id,renderProfile));root.append(head);
const hero=el('div','zok-jp-hero'),avatarHost=el('div'),info=el('div');hero.append(avatarHost,info);info.append(el('h2','',profileDisplayName(id,p.name)),el('p','zok-jp-gold','Dorsal '+profileNumbers(selected,match)+' · '+position),el('p','zok-jp-note',(p.birthYear??'—')+' · '+m.seasonName),el('p','zok-jp-note','Categoria: '+(ownCategory(id)||'No informada')),el('p','zok-jp-note',(combinedIdentity(id)&&unifiedAll?'Tots els equips · '+(rows.length+listMemberships(identityPairs.get(id)).length)+' vinculacions':all?'Tots els equips · '+rows.length+' vinculacions':m.clubName+' · '+m.groupName)));markProfileIdentity(hero,id,info.querySelector('h2'));root.append(hero);avatar(id,true).then(a=>avatarHost.replaceChildren(a));
const {controls,message}=profilePhotoControls(id);const official=selected.filter(x=>x.profileUrl);if(!D.preview&&official.length){const links=[...new Map(official.map(x=>[x.profileUrl,x])).values()];if(links.length===1){const l=el('a','zok-jp-btn zok-jp-fecapa','FECAPA');l.href=links[0].profileUrl;l.target='_blank';l.rel='noopener';controls.append(l)}else{const picker=el('details','zok-jp-fecapa-picker'),summary=el('summary','zok-jp-btn zok-jp-fecapa','FECAPA'),menu=el('div','zok-jp-fecapa-menu');for(const x of links){const l=el('a','zok-jp-btn',x.teamName+' · '+x.groupName);l.href=x.profileUrl;l.target='_blank';l.rel='noopener';menu.append(l)}picker.append(summary,menu);controls.append(picker)}}root.append(controls,message);
const label=el('label','','Equip i competició'),sel=el('select');sel.id='jp-membership';const totalOption=el('option','','Tots els equips');totalOption.value=ALL;sel.append(totalOption);[...rows].sort(comparePlayerMembershipAge).forEach(x=>{const o=el('option','',x.teamName+' · '+x.groupName);o.value=key(x);sel.append(o)});sel.value=membershipKey;sel.onchange=()=>{membershipKey=sel.value;rankingCategory='';renderProfile()};unifiedPicker(sel,id);label.append(sel);root.append(label);
const nav=el('div','zok-jp-segment zok-jp-profile-tabs');['Resum','Partits','Equips','Classificacions','Rànquings'].forEach(t=>{const b=btn(t==='Rànquings'?(rankingKeeper?'Porters':'Golejadors'):t,()=>{tab=t;renderProfile()});b.setAttribute('aria-pressed',String(t===tab));nav.append(b)});root.append(nav);compactProfileHeader(root,head,hero,controls,message,label,nav);
 const dataHost=el('section','zok-jp-federated-content');root.append(dataHost);if(combinedIdentity(id)&&unifiedAll)dataHost.append(el('h3','zok-jp-gold','HC · Competicions catalanes'),el('p','zok-jp-note',[...new Set(selected.map(m=>[m.teamName,m.groupName].filter(Boolean).join(' · ')))].join(' / ')));
if(tab==='Resum'&&keeper){
 const season=keeperTeamSeason('HC',selected,D.seasonFixtures);
 const own=profileTotals(keeperRows,uniqueMatches(keeperRows,id)).sp,team=keeperStats(match);
 keeperSummary(dataHost,id,p.name,'HC',selected,match,team,season,[['PJ',own.played]],
  [['Grogues',own.yellowCards],['Blaves',own.blueCards],['Vermelles',own.redCards]],keeperTeamFields(season));
 if(fieldRows.length){dataHost.append(el('h3','','Jugador de pista'));const fs=profileTotals(fieldRows,uniqueMatches(fieldRows,id)).sp,g=el('div','zok-jp-grid');[['PJ',fs.played],['Gols',fs.goals],['Assist.',fs.assists]].forEach(x=>g.append(stat(...x)));dataHost.append(g)}
}
else if(tab==='Resum'){
 const partial=k=>totals.partial.includes(k),ratio=sp.played>0&&Number.isInteger(sp.goals)?decimal(sp.goals/sp.played):null;
 const fields=[['PJ',sp.played,partial('played')],['Gols',sp.goals,partial('goals')],['Gols/PJ',ratio,partial('played')||partial('goals')],
  ['Assist.',sp.assists,partial('assists')],['Capità (actes)',match.filter(a=>a.captain).length],['Consta a l’acta',match.length]];
 const cards=[['Grogues',sp.yellowCards,partial('yellowCards')],['Blaves',sp.blueCards,partial('blueCards')],['Vermelles',sp.redCards,partial('redCards')]];
 fieldSummary(dataHost,fields,cards,keeperTeamSeason('HC',selected,D.seasonFixtures));
 if(match.some(a=>Number.isInteger(a.stats.goals))){
  dataHost.append(el('h3','zok-jp-gold','Evolució golejadora'));
  const spark=el('div','zok-jp-spark');
  for(const a of [...match].reverse().filter(a=>Number.isInteger(a.stats.goals))){
   const col=el('div','',String(a.stats.goals));
   col.style.height=Math.max(12,Math.min(100,a.stats.goals*24))+'%';spark.append(col);
  }
  dataHost.append(spark);
 }
}
if(tab==='Partits'){
 appendPlayerUpcoming(dataHost,selected,'HC',id);
 if(!match.length)dataHost.append(el('p','zok-jp-note','No hi ha partits disponibles per a aquesta vinculació.'));
 for(const a of match){
  const matchCard=card();const content=el('div','zok-jp-match-content'),side=el('div','zok-jp-match-side');content.append(el('strong','',a.fixture.date+' · '+a.fixture.rival));const outcome=matchOutcome(a),score=el('strong','zok-jp-match-score '+outcome,a.fixture.result||'— : —');score.setAttribute('aria-label',({win:'Victòria',loss:'Derrota',draw:'Empat',unknown:'Resultat no verificat'})[outcome]+': '+(a.fixture.result||'— : —'));side.append(score);
  matchCard.classList.add('zok-jp-match-card');matchCard.dataset.zokPlayerTime=String(a.fixture.date||'')+'T'+String(a.fixture.time||'00:00');window.ZonaOKFederacions?.markFederation(matchCard,'HC',content.querySelector('strong'));
  const statsLine=el('div','zok-jp-match-stats');
  if(a.position!=='goalkeeper')statsLine.append(el('span','zok-jp-gold',(a.stats.goals??'—')+' gols · '+(a.stats.assists??'—')+' assist.'));
  const individual=individualMatchNote('HC',id,a);if(individual)statsLine.append(individual);
  const cards=el('span','zok-jp-match-card-counts');for(const [k,label,color] of [['yellowCards','Grogues','yellow'],['blueCards','Blaves','blue'],['redCards','Vermelles','red']])cards.append(cardCount(label,color,a.stats[k]));statsLine.append(cards);content.append(statsLine);
  const foot=el('div','zok-jp-match-foot');foot.append(el('p','zok-jp-note',(all?(rows.find(x=>key(x)===key(a))?.groupName||a.teamName)+' · ':'')+'Dorsal '+(a.shirtNumber??'—')+(a.captain?' · Capità':'')+' · '+(a.position==='goalkeeper'?'Porter':a.position==='field'?'Pista':'Posició no verificada')));
  const actaUrl=window.ZonaOKActaLinks.savedUrl(a);if(actaUrl){const l=btn('Acta',()=>window.ZonaOKActaFitxa.open({...a,iso:a.fixture.date,home:a.side==='home'?a.teamName:a.fixture.rival,away:a.side==='away'?a.teamName:a.fixture.rival,homeScore:a.fixture.homeScore,awayScore:a.fixture.awayScore,competition:rows.find(x=>key(x)===key(a))?.groupName},actaUrl));side.append(l)}
  content.append(foot);matchCard.append(content,side);dataHost.append(matchCard);
 }
}
else if(tab==='Equips'){
 const teams=playedTeamEntries(selected,rows,allMatches);
 if(!teams.length)dataHost.append(el('p','zok-jp-note','No hi ha cap acta disponible del jugador en els equips seleccionats.'));
 for(const {member:x,acts} of teams){
  const totals=profileTotals([x],acts,rows,allMatches),line=el('div','zok-jp-team-cards');
  const teamHead=el('div','zok-jp-team-head'),played=el('strong','zok-jp-team-pj',(totals.sp.played??'—')+' PJ'+(totals.partial.includes('played')&&Number.isInteger(totals.sp.played)?'*':''));
  teamHead.append(el('strong','zok-jp-team-name',x.teamName),played);
  const teamCard=card(teamHead,el('p','zok-jp-gold',x.groupName),el('p','zok-jp-note',(x.position==='goalkeeper'?'🥅 Porter · ':'')+x.seasonName));
  for(const [k,label,color] of [['yellowCards','Grogues','yellow'],['blueCards','Blaves','blue'],['redCards','Vermelles','red']]){
   const value=totals.sp[k],partial=totals.partial.includes(k)&&Number.isInteger(value);
   line.append(cardCount(label,color,value,partial));
  }
  const goalInfo=playerTeamGoalLabel(x,acts,totals),goals=el('strong','zok-jp-team-goals',goalInfo.label);
  if(goalInfo.description){goals.title=goalInfo.description;goals.setAttribute('aria-label',goalInfo.description+' · '+goalInfo.label);}
  line.append(goals);teamCard.append(line);
  if(x.position==='goalkeeper'&&goalInfo.label.endsWith('*'))teamCard.append(el('p','zok-jp-note','* Gols encaixats de l’equip: cobertura parcial.'));
  if(['played',...(x.position==='goalkeeper'?[]:['goals']),'yellowCards','blueCards','redCards'].some(k=>totals.partial.includes(k)&&Number.isInteger(totals.sp[k])))teamCard.append(el('p','zok-jp-note','* Dades parcials de les actes disponibles.'));
  dataHost.append(teamCard);
 }
}
else if(tab==='Classificacions')renderPlayerStandings(selected,id,dataHost);
else if(tab==='Rànquings'){
 if(D.loaded||D.preview||!window.ZonaOKEnsureFullPlayers){renderCategoryRanking(selected,id,dataHost);return;}
 const wait=el('p','zok-jp-note','Carregant les dades de la categoria…');
 dataHost.append(wait);window.ZonaOKEnsureFullPlayers().then(ok=>{
  if(!wait.isConnected||active!==id||tab!=='Rànquings')return;
  if(ok){wait.remove();renderCategoryRanking(selected,id,dataHost);}
  else wait.textContent='No s’ha pogut carregar el rànquing. Torna a obrir la pestanya per reintentar.';
 });
}}
// Restore the public catalogue filters, not player names typed in the search
// field, player profiles, photos or any private editor state.
window.ZonaOKPlayersViewState={
 read:()=>({scope,order:listOrder,filters:[...filterUI.values()].filter(s=>s.selected!==null).map(s=>({id:s.id,selected:s.selected,label:s.input.value}))}),
 restore(value){
  if(!value||filterUI.size!==FILTERS.length)return false;
  scope=value.scope==='all'?'all':'favorites';listOrder=value.order==='stats'?'stats':'az';
  for(const s of filterUI.values()){clearFilter(s);const v=Array.isArray(value.filters)?value.filters.find(v=>v?.id===s.id):null;if(v&&typeof v.selected==='string'&&v.selected.length<=120&&typeof v.label==='string'&&v.label.length<=120){s.selected=v.selected;s.input.value=v.label;}}
  filterOptions();renderList();return true;
 }
};
$('jp-favs').onclick=()=>{scope='favorites';searchInput.value='';renderList()};$('jp-all').onclick=()=>{scope='all';searchInput.value='';renderList()};searchInput.oninput=()=>{if(searchInput.value.trim())warmCatalog(catalogForMode());scheduleListInput(true)};searchInput.addEventListener('keydown',e=>{if(e.key==='Escape'){searchInput.value='';renderList()}else if(e.key==='Enter'){if(listInputTimer!==null){cancelListInput();filterOptions();renderList()}if(!searchInput.value.trim())return;const first=$('jp-list').querySelector('button.zok-jp-row-main');if(first){e.preventDefault();first.click()}}});if(!embeddedCategory){mountFilters();filterOptions();renderList();for(const state of filterUI.values())state.input.addEventListener('focus',()=>warmCatalog(catalogForMode()));}
function openRequestedPlayer(){const id=new URLSearchParams(location.search).get('playerId');if(id&&byId(id)&&!active&&(embeddedPlayer||embeddedCategory||mode()==='all'||(isWS(id)?mode()==='ws':isHE(id)?mode()==='esp':mode()==='cat'))){if(canOpenPlayer(id)){open(id);return true}}return false}
window.ZonaOKOpenActaPlayer=id=>{if(!byId(id))return false;open(id);return true};
if(embeddedCategory){document.body.classList.add('zok-jp-embedded-scorers');renderEmbeddedScorers();const check=()=>window.ZonaOKRefreshPlayers?.().then(ok=>{if(!ok&&!D.loaded&&!active)root.replaceChildren(el('p','zok-jp-note','No s’han pogut carregar els golejadors. Tanca la finestra i torna-ho a provar.'))});if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check,{once:true});else check()}else {const requested=embeddedParams.get('playerId');if(requested&&!openRequestedPlayer())document.addEventListener('DOMContentLoaded',()=>{if(!active&&!pendingFavorite){const actualMode=mode();if(embeddedPlayer||favoriteVisible(requested,actualMode))void openSavedFavorite(requested,byId(requested)||favoriteCards.get(requested));}},{once:true});}
window.addEventListener('zonaok:jugadors-index',()=>{playerIndex=new Map(D.players.map(p=>[p.playerId,p]));listSummaryCache.clear();ownCategoryCache.clear();refreshUnified();});
window.addEventListener('zonaok:jugadors-loaded',()=>{rebuildIdentityPairs();catalogFilterReady=false;filterMemo.clear();listSummaryCache.clear();ownCategoryCache.clear();normalizedPlayerNames.clear();filteredMembershipCache.clear();playerIndex=new Map(D.players.map(p=>[p.playerId,p]));if(!embeddedCategory)filterOptions();if(embeddedCategory&&!active){renderEmbeddedScorers();return}if(openRequestedPlayer())return;if(active&&byId(active)&&listMemberships(active).length){renderProfile();return}rankHistory=[];active=null;profile.hidden=true;search.hidden=false;renderList()});
function refreshUnified(reset=false){
 rebuildIdentityPairs();
 if(embeddedCategory)return;
 if(reset)pendingFavorite='';
 catalogFilterReady=false;filterMemo.clear();filteredMembershipCache.clear();normalizedPlayerNames.clear();
 if(reset){for(const state of filterUI.values()){clearFilter(state);closeFilter(state)}searchInput.value='';}
 filterOptions(true);
 const heading=search.querySelector('.overline');if(heading)heading.textContent='CONSULTA · '+(mode()==='ws'?'WS':mode()==='esp'?'HE':mode()==='cat'?'HC':'HC · HE · WS');
 if(!embeddedPlayer&&active&&(mode()!=='all'&&fed(active)!==({esp:'HE',cat:'HC',ws:'WS'})[mode()])){active=null;rankHistory=[];profile.hidden=true;search.hidden=false;}
 if(openRequestedPlayer())return;if(active&&(isHE(active)||isWS(active)||combinedIdentity(active)))renderProfile();else if(!active)renderList();
}
window.addEventListener('zonaok:he-jugadors-loaded',()=>refreshUnified());
window.addEventListener('storage',e=>{if(!active&&(!e.key||['zonaok.jugadors.preferences.v1','ZONAOK_HE_JUGADORS_FAVORITS_V1','ZONAOK_WS_JUGADORS_FAVORITS_V1'].includes(e.key)))renderList()});
window.addEventListener('zonaok:ws-jugadors-loaded',()=>{if(embeddedCategory&&!active)renderEmbeddedScorers();else refreshUnified()});
window.addEventListener('zonaok:federacio-canvi',()=>refreshUnified(true));
window.addEventListener('pageshow',e=>{if(e.persisted){if(embeddedCategory){active?renderProfile():renderEmbeddedScorers();return}refreshUnified();if(active)renderProfile()}});
if(!embeddedCategory){refreshUnified();void loadShirtIndex();document.addEventListener('DOMContentLoaded',()=>{if(!active&&!pendingFavorite)renderList();},{once:true});}
})();

