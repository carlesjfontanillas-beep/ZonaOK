(()=>{'use strict';
const KEY='ZONAOK_EQUIPS_FAVORITS_V1', norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const button=(label,fn,cls='')=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b};
const MAX_PREFERRED=20, VISIBLE_PREFERRED=6;
const BACKUP=KEY+'_BACKUP_V2';let prefMemory=null,prefDB=null,prefReady=null;
function validPrefs(a){return Array.isArray(a)&&a.every(x=>x&&['club','team'].includes(x.type)&&typeof x.key==='string')}
function localRecord(key){try{const raw=localStorage.getItem(key);if(raw===null)return null;const v=JSON.parse(raw);return validPrefs(v)?{items:v.slice(0,MAX_PREFERRED),at:0}:validPrefs(v?.items)?{items:v.items.slice(0,MAX_PREFERRED),at:Number(v.at)||0}:null}catch{return null}}
function bestRecord(){return [prefMemory,localRecord(BACKUP),localRecord(KEY)].filter(Boolean).sort((a,b)=>b.at-a.at)[0]||null}
function read(){return (bestRecord()?.items||[]).map(x=>({...x}))}
function database(){if(!prefDB)prefDB=new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('IndexedDB unavailable'));return}const r=indexedDB.open('ZonaOKEquipPreferences',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('preferences'))r.result.createObjectStore('preferences')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('blocked'))});return prefDB}
async function diskRead(){const db=await database();return new Promise((resolve,reject)=>{const r=db.transaction('preferences','readonly').objectStore('preferences').get(KEY);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function diskWrite(record){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('preferences','readwrite');const store=tx.objectStore('preferences'),r=store.get(KEY);r.onsuccess=()=>{if(!r.result||Number(r.result.at||0)<=record.at)store.put(record,KEY)};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
function mirror(record){let ok=false;for(const [k,v] of [[BACKUP,record],[KEY,record.items]])try{localStorage.setItem(k,JSON.stringify(v));ok=true}catch{}return ok}
function restorePrefs(){if(!prefReady)prefReady=(async()=>{let disk=null;try{disk=await diskRead()}catch{}const latest=[bestRecord(),validPrefs(disk?.items)?disk:null].filter(Boolean).sort((a,b)=>b.at-a.at)[0];if(latest){const record={...latest,items:latest.items.slice(0,MAX_PREFERRED)};prefMemory=record;mirror(record);try{await diskWrite(record)}catch{}}})();return prefReady}
function savePrefs(items){const record={items:items.slice(0,MAX_PREFERRED).map(x=>({...x})),at:Math.max(Date.now(),(bestRecord()?.at||0)+1)};prefMemory=record;const ok=mirror(record);diskWrite(record).catch(()=>{if(!ok)alert('No s’ha pogut desar els preferits de manera persistent en aquest navegador.')});return true}

const family=c=>norm(c).replace(/\b(?:FASE|GRUP|GRUPO)\s+[A-Z0-9]+\b/g,'').replace(/\s+\d+$/,'').trim();
function category(c){const n=norm(c),m=n.match(/\b(PREBENJAMI|BENJAMI|ALEVI|INFANTIL|JUVENIL|JUNIOR|MINIFEM|FEM\s*\d+|VETERANS?|LCV|MASTERS?|NACIONAL CATALANA|OK LIGA|LLIGA CATALANA|SUPERCOPA|GOLDEN CAT|SENIOR)\b/);return m?(/^(FEM|MINIFEM)/.test(m[0])?'FEM':/^(LCV|MASTER|VETERAN)/.test(m[0])?'VETERANS':m[0]):family(c)}
const sub=c=>{const n=norm(c),m=n.match(/\b(OR|PLATA|BRONZE|BRONCE|INICIACIO|PREFERENT)\b/);return m?m[0]:family(c)};
const logo=(u,f)=>{if(!u)return '';try{const x=new URL(u,'https://sidgad.cloud');return x.protocol==='https:'&&/^(sidgad\.cloud|www\.hoqueipatins\.fecapa\.cat|www\.hockeypatines\.fep\.es)$/.test(x.hostname)&&/\/logos_clubes\//.test(x.pathname)?x.href:''}catch{return ''}};
const clubName=n=>{const raw=String(n||'').trim().replace(/\s+[A-D](?:\s+[A-D])?$/i,'').trim(),key=norm(raw);if(/^(BAR|BARCA|FC BARCELONA|FCB|FCBETRANS|FCBETERANS)$/.test(key))return 'Barça';if(/^(?:(?:CP|CLUB PATI) )?SANT CELONI$|^CPSC[A-D]?$/.test(key))return 'CP Sant Celoni';return raw};
const clubLabelKey=n=>norm(clubName(n));
const legacyClubKeys=new Map();
const displayName=(id,name)=>typeof window.zonaokStandingDisplayName==='function'?window.zonaokStandingDisplayName(id,name):name;
const clubBucket=c=>c?.bucket||c?.key;
const clubEquivalent=(a,b)=>a===b||!!(clubs.get(a)&&clubs.get(b)&&clubBucket(clubs.get(a))===clubBucket(clubs.get(b)));
const clubKey=(name,url,f)=>{const p=logo(url,f);if(p){const file=p.split('/').pop().replace(/_\d+(?=\.)/,'').replace(/\.(png|gif|jpg)$/i,'');return f+'|logo|'+file}return f+'|name|'+norm(clubName(name))};
const teamKey=(name,comp,f)=>f+'|'+category(comp)+'|'+norm(name);
const allowed=r=>window.ZonaOKFederacions?.allowRow(r)!==false;
const score=v=>v!==null&&v!==undefined&&v!==''&&Number.isInteger(Number(v))&&Number(v)>=0;
let cache=null,loading=null,dialog=null,teams=new Map(),clubs=new Map(),groups=[],rows=[],scope='all',clubFilter='',catFilter='',favFilter=true,season='2026/2027',failures=[],preferentStandings=null;
// 'Classificació general' is a table label, not a competition. Resolve it
// against the named groups of the same official league without changing scores.
function competitionGroups(packet,f){
 const entries=Object.entries(packet?.competitions||{}).map(([id,g])=>({...g,id,federation:f}));
 const generic=g=>norm(g.name||g.competition)==='CLASSIFICACIO GENERAL';
 const league=g=>String(g.leagueId||g.id||'').replace(/^(HC|HE|WS):/,'').split(':')[0];
 const sameTeam=(a,b)=>a.teamId&&b.teamId?String(a.teamId)===String(b.teamId):norm(a.team)===norm(b.team);
 const result=[];
 for(const g of entries){
  if(!generic(g)){result.push({group:g,members:g.standings||[]});continue;}
  const peers=entries.filter(p=>!generic(p)&&league(p)===league(g));
  const names=[...new Set(peers.map(p=>p.name||p.competition).filter(Boolean))];
  const missing=(g.standings||[]).filter(r=>!peers.some(p=>(p.standings||[]).some(a=>sameTeam(r,a))));
  if(!missing.length)continue;
  // Preserve aggregate-only members. A single named league provides an exact
  // category; for multi-group leagues use only the shared category/tier.
  const scheduled=[...new Set(rows.filter(r=>r.federation===f&&String(r.leagueId)===league(g)).map(r=>r.competition).filter(n=>n&&norm(n)!=='CLASSIFICACIO GENERAL'))];
  const labels=names.length?names:scheduled;
  const sharedCategories=[...new Set(labels.map(category))],sharedTiers=[...new Set(labels.map(sub))];
  const resolved=labels.length===1?labels[0]:sharedCategories.length===1&&sharedTiers.length===1?sharedCategories[0]+' '+sharedTiers[0]:'CATEGORIA PENDENT';
  result.push({group:{...g,name:resolved,competition:resolved,category:resolved},members:missing});
 }
 return result;
}
async function load(){if(loading)return loading;loading=(async()=>{
 await restorePrefs();
 const clubCatalog=await import('./zonaok-club-catalog.mjs?v=20261215-club-id1').catch(()=>null);
 const paths=['zonaok-tots-partits.json','zonaok-classificacions.json','esp/agenda.json','esp/resultats.json','esp/directe.json','esp/classificacions.json'];
 const result=await Promise.allSettled(paths.map(async p=>{const r=await fetch(p,{cache:'no-cache'});if(!r.ok)throw Error(p);return r.json()}));failures=result.flatMap((x,i)=>x.status==='rejected'?[paths[i]]:[]);const p=result.map(x=>x.status==='fulfilled'?x.value:null);season=p[0]?.season||season;preferentStandings=window.ZonaOKPreferentStandings?.(p[1]?.competitions);
 const merged=new Map();for(const [packet,f] of [[p[0],'HC'],[p[2],'HE'],[p[3],'HE'],[p[4],'HE']])for(const raw of packet?.matches||packet?.rows||[]){const r={...raw,federation:f};if(!r.home||!r.away||window.ZonaOKFederacions?.hiddenCompetition(r)||f==='HC'&&window.ZonaOKFederacions?.isState(r.competition))continue;const k=[f,r.leagueId||r.competition,r.matchId||[r.iso,r.time,norm(r.home),norm(r.away)].join('|')].join('|');const old=merged.get(k);merged.set(k,{...old,...r,homeScore:score(r.homeScore)?r.homeScore:old?.homeScore,awayScore:score(r.awayScore)?r.awayScore:old?.awayScore});}
 await window.ZonaOKFederacions?.ready();const F=window.ZonaOKFederacions;const wsRows=F?.wsRows?.()||[];rows=[...merged.values(),...wsRows];groups=[];teams=new Map();clubs=new Map();
 const hcClub=clubCatalog?.makeHcClubResolver(p[0]);
 function add(name,comp,f,url,id,clubId,leagueId){if(!name||!comp)return null;const key=teamKey(name,comp,f),ck=clubKey(name,url,f),verified=f==='HC'&&hcClub?.(name,url,clubId,leagueId);let t=teams.get(key);if(!t){t={key,name,category:category(comp),subcategories:new Set(),competitions:new Set(),federation:f,logo:logo(url,f),club:ck,ids:new Set(),matches:[],groups:[]};teams.set(key,t)}if(id)t.ids.add(String(id));if(!t.logo&&url){t.logo=logo(url,f);t.club=ck}if(verified){t.clubEvidence=t.clubEvidence||new Map();const previous=t.clubEvidence.get(verified.id);if(!previous||previous.rank<verified.rank)t.clubEvidence.set(verified.id,verified)}t.subcategories.add(sub(comp));t.competitions.add(comp);return t;}
 for(const [packet,f] of [[p[1],'HC'],[p[5],'HE'],[{competitions:F?.wsStandings?.()||{}},'WS']])for(const {group,members} of competitionGroups(packet,f)){const id=group.id;if(window.ZonaOKFederacions?.hiddenCompetition(group)||f==='HC'&&window.ZonaOKFederacions?.isState(group.name))continue;groups.push(group);for(const r of members){const t=add(r.team,group.name||group.competition,f,r.teamLogo,r.teamId,r.clubId??r.teamClubId,group.leagueId||id);if(t){t.groups.push({group,row:r});t.displayName=displayName(group.leagueId||id,r.team);}}}
 for(const r of rows)for(const side of ['home','away']){const t=add(r[side],r.competition,r.federation,r[side+'Logo'],r[side+'TeamId'],r[side+'ClubId'],r.leagueId);if(t)t.matches.push(r)}
 legacyClubKeys.clear();
 const previousKeys=new Map();
 for(const t of teams.values()){
   const oldKey=t.club,n=norm(t.displayName||t.name);
   const evidence=[...(t.clubEvidence?.values()||[])].sort((a,b)=>b.rank-a.rank);
   const verified=evidence[0]&&evidence[0].rank>(evidence[1]?.rank||0)?evidence[0]:null;
   const noia=t.federation!=='WS'&&(/\bNOIA\b/.test(n)||verified?.id==='269');
   if(noia)t.club='HC|noia|'+(t.category==='VETERANS'?'veterans':'general');
   else if(verified)t.club='HC|logo|'+verified.id;
   const edges=previousKeys.get(oldKey)||new Set();edges.add(t.club);previousKeys.set(oldKey,edges);
   let club=clubs.get(t.club);
   if(!club){club={key:t.club,name:clubName(t.displayName||t.name),logo:t.logo,teams:[],federation:t.federation,aliases:new Set()};clubs.set(t.club,club)}
   club.teams.push(t);if(!club.logo&&t.logo)club.logo=t.logo;
   const candidate=clubName(t.displayName||t.name);club.aliases.add(clubLabelKey(candidate));
   if(verified&&!noia){club.name=verified.name;club.verified=true;club.official=true;club.logo=logo(verified.logo,'HC')||club.logo}
   else if(!club.verified&&(t.groups.length&&!club.official||t.groups.length&&candidate.length<club.name.length||!club.official&&candidate.length<club.name.length)){club.name=candidate;club.official=!!t.groups.length}
 }
 for(const [key,name] of [['HC|noia|general','CE Noia Freixenet'],['HC|noia|veterans','CE Noia Veterans']]){const cl=clubs.get(key);if(cl){cl.name=name;cl.official=true;cl.aliases=new Set()}}
 for(const [key,destinations] of previousKeys)if(destinations.size===1&&!clubs.has(key))legacyClubKeys.set(key,[...destinations][0]);
 // Link exact club display names across federations only when unique in each scope.
 const buckets=new Map();
 for(const c of clubs.values()){
   const label=clubLabelKey(c.name);const peers=buckets.get(label)||[];peers.push(c);buckets.set(label,peers);
 }
 for(const [label,peers] of buckets)if(['HC','HE','WS'].every(f=>peers.filter(c=>c.federation===f&&c.key.includes('|logo|')).length<=1))
   for(const c of peers)c.bucket='label|'+label;
 const saved=read();let changed=false;for(const f of saved){
   if(f.type!=='club')continue;
   const key=/\bNOIA\b/.test(norm(f.name))?'HC|noia|'+(/\bVETERANS?\b/.test(norm(f.name))?'veterans':'general'):(legacyClubKeys.get(f.key)||f.key);
   const club=clubs.get(key);if(club&&(key!==f.key||club.name!==f.name)){f.key=key;f.name=club.name;changed=true}
 }
 if(changed)try{savePrefs(saved.filter((f,i)=>saved.findIndex(x=>x.type===f.type&&x.key===f.key)===i))}catch{}
 cache=true;return true;
 })().finally(()=>loading=null);return loading}
function preferredCategory(item){
 const cat=norm(item.category||String(item.key||'').split('|')[1]),comps=[...(item.competitions||[])].map(norm),fem=[...new Set(comps.map(s=>s.match(/\bFEM\s*(13|15|17|19)\b/)?.[1]).filter(Boolean))];
 if(cat==='FEM')return fem.length===1?'F'+fem[0]:comps.some(s=>/\bMINIFEM\b/.test(s))?'MF':'FEM';
 return ({PREBENJAMI:'PB',BENJAMI:'BEN',ALEVI:'AL',INFANTIL:'INF',JUVENIL:'JUV',JUNIOR:'JUN',SENIOR:'SEN',VETERANS:'VET','NACIONAL CATALANA':'NC','OK LIGA':'OK','1 CATALANA':'1C','2 CATALANA':'2C','3 CATALANA':'3C'})[cat]||cat.slice(0,3);
}
function matchCrest(r,side){const name=r[side],t=teams.get(teamKey(name,r.competition,r.federation));return logo(r[side+'Logo'],r.federation)||t?.logo||clubs.get(t?.club)?.logo||''}
function crest(item){const n=el('span','zok-eq-crest');if(item.logo){const img=el('img');img.src=item.logo;img.alt='';img.loading='lazy';img.onerror=()=>{img.remove();n.textContent='◇'};n.append(img)}else n.textContent='◇';return n}
function favorite(type,item){return read().some(x=>x.type===type&&x.key===item.key)}
function star(type,item,after){const b=button('',()=>{let a=read();const i=a.findIndex(x=>x.type===type&&x.key===item.key);if(i>=0)a.splice(i,1);else{if(a.length>=MAX_PREFERRED){alert('Màxim de '+MAX_PREFERRED+' favorits d’Equips.');return}a.push({type,key:item.key,name:item.name,logo:item.logo,category:item.category,competitions:item.competitions?[...item.competitions]:undefined})}try{savePrefs(a)}catch{alert('No s’ha pogut desar el favorit.');return}after?.();},'zok-eq-star');b.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" fill="'+(favorite(type,item)?'currentColor':'none')+'"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';b.setAttribute('aria-pressed',String(favorite(type,item)));b.setAttribute('aria-label',(favorite(type,item)?'Treure ':'Afegir ')+item.name+' dels preferits d’Equips');return b}
const teamScreens=new WeakMap();
function teamScreen(title,source=document.activeElement,rootBack=null){
 const previous=source?.closest('.zok-eq-dialog[open]'),current=teamScreens.get(previous);
 if(current)return current.push(source);
 const enclosing=source?.closest('dialog[open]');
 const d=el('dialog','zok-eq-dialog'),head=el('header','zok-eq-head'),heading=el('strong','',title),stack=[];
 const categoryLabel=el('span','zok-eq-head-category');categoryLabel.hidden=true;heading.append(categoryLabel);
 const showCategory=body=>{categoryLabel.textContent=body?.dataset.teamCategory||'';categoryLabel.hidden=!categoryLabel.textContent;};
 d.setAttribute('aria-label',title);
 heading.tabIndex=-1;heading.setAttribute('autofocus','');heading.setAttribute('role','heading');heading.setAttribute('aria-level','2');heading.style.outline='none';
 const back=button('',()=>{
   if(stack.length===1){d.close();rootBack?.();return;}
   const leaving=stack.pop();leaving.body.remove();
   leaving.body.dispatchEvent(new Event('zok-eq-dismiss'));
   d.append(stack.at(-1).body);stack.at(-1).body.scrollTop=leaving.scroll;showCategory(stack.at(-1).body);
   if(leaving.source?.isConnected)leaving.source.focus({preventScroll:true});else heading.focus({preventScroll:true});
 },'zok-eq-close');
 back.setAttribute('aria-label','Torna enrere');back.title='Torna enrere';
 back.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
 head.append(heading,back);d.append(head);document.body.append(d);
 const push=source=>{
   const prior=stack.at(-1),scroll=prior?.body.scrollTop||0;
   prior?.body.remove();
   const body=el('div','zok-eq-body');d.append(body);
   stack.push({body,source,scroll});showCategory(body);
   heading.focus({preventScroll:true});
   const isActive=()=>d.open&&stack.at(-1)?.body===body;
   return {d,body,isActive,setCategory:value=>{body.dataset.teamCategory=value||'';if(isActive())showCategory(body)},back:()=>{if(isActive())back.click()}};
 };
 teamScreens.set(d,{push});
 d.addEventListener('close',()=>{
   d.remove();teamScreens.delete(d);
   if(!document.querySelector('dialog.zok-eq-dialog[open]'))clearRosterCache();
   for(const layer of stack.splice(0))layer.body.dispatchEvent(new Event('zok-eq-dismiss'));
   if(source?.isConnected&&document.activeElement===document.body)source.focus({preventScroll:true});
 },{once:true});
 const parent=enclosing?.classList.contains('zok-tournament-in-app-view')?enclosing:null;
 if((enclosing&&!parent)||!window.ZonaOKAppDialogs?.open(d,parent,source))d.showModal();
 return push(source);
}
function phase(r){const c=String(r.competition||r.name||''),n=norm(c),m=n.match(/\bFASE\s*(\d+)\b/);return m?'FASE '+m[1]:/CAMPIONAT|CAMPEONATO|COPA ELIT|PLAY OFF|PLAYOFF|FINAL/.test(n)?'COMPETICIONS FINALS':/PREFERENT|COPA CATALANA|GRUPS RANQUING/.test(n)?'NOVA FASE':'LLIGA / FASE REGULAR'}
const rosterCache=new Map(),rosterExpiry=new Map();
function clearRosterCache(){for(const timer of rosterExpiry.values())clearTimeout(timer);rosterExpiry.clear();rosterCache.clear();}
async function rosterFor(t, onlyLeague=''){
 const f=t.federation;let p=rosterCache.get(f);if(!p){p=(async()=>{const r=await fetch(f==='WS'?'ws/jugadors-parcial.json':f==='HE'?'esp/plantilles.json':'imports/jugadors-master.json.gz',{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);if(f==='HE'||f==='WS')return r.json();if(!window.DecompressionStream)throw Error('Descompressió no disponible');return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()})();rosterCache.set(f,p);p.catch(()=>{if(rosterCache.get(f)===p)rosterCache.delete(f)})}
 const data=await p,leagues=new Map();for(const {group,row} of t.groups){const id=String(group.leagueId||group.id).replace(/^WS:/,'').split(':')[0];if(onlyLeague&&id!==onlyLeague)continue;if(!leagues.has(id))leagues.set(id,new Set());if(row.teamId)leagues.get(id).add(String(row.teamId))}
 const exact=(lid,tid,name)=>leagues.has(String(lid))&&(leagues.get(String(lid)).size?leagues.get(String(lid)).has(String(tid)):norm(name)===norm(t.name));
 const players=new Map(),fields=['played','goals','yellowCards','blueCards','redCards'];const add=(id,name,position,stats,group)=>{if(!id||!name)return;id=String(id);if(!players.has(id))players.set(id,{id,name,position,groups:new Map(),acts:new Map(),numbers:new Set()});const p=players.get(id);if(position&&!p.position)p.position=position;if(group&&!p.groups.has(group))p.groups.set(group,stats||{})};
 if(f==='WS'){
 if(data.source!=='WSE'||data.federation!=='WS')throw Error('Dades WS no vàlides');
 for(const r of data.rows||[])if(exact(r.leagueId,r.teamId,r.teamName)){add('WS:'+r.playerId,r.name,r.position,r.sports,String(r.leagueId)+'|'+r.teamId)}
 try{
 const response=await fetch('ws/actes.json',{cache:'no-cache'});if(!response.ok)throw Error('Actes WS no disponibles');const packet=await response.json();
 if(packet.source!=='WSE'||packet.federation!=='WS')throw Error('Font incorrecta');
 for(const m of packet.rows||[]){const lid=String(m.leagueId);if(!leagues.has(lid)||m.report?.validated!==true||!m.matchId)continue;
 for(const r of m.report.rows||[]){if(!r.playerId||!r.name||norm(r.teamName)!==norm(t.name))continue;const id='WS:'+r.playerId;add(id,r.name,r.position,null,null);const p=players.get(id);const k=lid+'|'+m.matchId;if(!p.acts.has(k))p.acts.set(k,r);if(Number.isInteger(r.shirtNumber))p.numbers.add(r.shirtNumber);}
 }
 }catch(e){console.warn('Plantilla parcial WSE',e)}
 }
 else if(f==='HE'){for(const g of data.rows||[])if(exact(g.leagueId,g.teamId,g.team))for(const r of g.players||[])add(r.id,r.name,r.position,r.sports,String(g.leagueId)+'|'+g.teamId)}
 else{if(data.schema!=='zonaok-jugadors-v1'||data.source!=='FECAPA')throw Error('Dades no vàlides');for(const m of Object.values(data.memberships||{}))if(m.seasonId===data.seasonId&&exact(m.leagueId,m.teamFilterId,m.teamName))add(m.playerId,data.players?.[m.playerId]?.name,m.position,{...m.sports,...m.profileStats},String(m.leagueId)+'|'+m.teamFilterId)}
 if(f==='HC')for(const a of Object.values(data.matchAppearances||{})){const p=players.get(String(a.playerId));if(!p||a.seasonId!==data.seasonId||!exact(a.leagueId,a.teamFilterId,a.teamName)||!a.matchId)continue;const k=a.leagueId+'|'+a.matchId;if(!p.acts.has(k))p.acts.set(k,a);if(Number.isInteger(a.shirtNumber))p.numbers.add(a.shirtNumber);if(!p.position&&a.position==='goalkeeper')p.position=a.position}
 for(const p of players.values()){p.stats={};p.partial=f==='WS'&&p.groups.size===0;const gs=[...p.groups.values()],acts=[...p.acts.values()];for(const k of fields){const vals=gs.map(s=>s[k]);if(gs.length&&vals.every(Number.isInteger)){p.stats[k]=vals.reduce((a,b)=>a+b,0);continue}if(k==='played'){const played=acts.filter(a=>a.participation==='played');if(played.length){p.stats[k]=played.length;p.partial=true}}else{const known=acts.map(a=>a.stats?.[k]).filter(Number.isInteger);if(known.length){p.stats[k]=known.reduce((a,b)=>a+b,0);p.partial=true}}}p.dorsal=p.numbers.size===1?[...p.numbers][0]:'—'}
 // The inflated HC master is about 95 MB of JSON before JS-object overhead.
 // Reuse briefly during transitions; never retain it for the life of the tab.
 if(rosterCache.get(f)===p){clearTimeout(rosterExpiry.get(f));rosterExpiry.set(f,setTimeout(()=>{if(rosterCache.get(f)===p)rosterCache.delete(f);rosterExpiry.delete(f)},15000));}
 return [...players.values()].sort((a,b)=>(a.position==='goalkeeper'?0:1)-(b.position==='goalkeeper'?0:1)||a.name.localeCompare(b.name,'ca'));
}
window.ZonaOKFriendlyRoster=async (t,{exactLeague=false}={})=>{
 if(!t?.name||!t?.category||!['HC','HE','WS'].includes(t.scope))return [];
 if(!cache)await load();
 const league=String(t.leagueId||'').replace(/^(HC|HE|WS):/,'').split(':')[0];
 const team=exactLeague
  ?exactLinkedTeam({home:t.name,homeTeamId:t.teamId,leagueId:league,competition:t.category,federation:t.scope},'home',t.name)
  :teams.get(teamKey(t.name,t.category,t.scope));
 if(!team||!team.groups.length)return [];
 const rosterGroupId=g=>String(g.leagueId||g.id||'').replace(/^(HC|HE|WS):/,'').split(':')[0];
 const groupsForRoster=exactLeague&&!league?team.groups.filter(({group,row})=>
  group.federation===t.scope&&norm(group.name||group.competition)===norm(t.category)&&norm(row.team)===norm(t.name)&&(!t.teamId||String(row.teamId)===String(t.teamId))):[];
 // Some live fixtures have no IDs yet. Resolve only the unique exact group and team.
 // The editor never treats these season candidates as a confirmed match lineup.
 if(exactLeague&&!league&&groupsForRoster.length!==1)return [];
 const scoped=groupsForRoster.length?{...team,groups:groupsForRoster}:team;
 const resolved=league||rosterGroupId(groupsForRoster[0]?.group||{});
 if(exactLeague&&!resolved)return [];
 const specific=exactLeague?await rosterFor(scoped,resolved):[];
 const result=specific.length?specific:groupsForRoster.length?[]:await rosterFor(team);
 return result.map(p=>({name:p.name,playerId:p.id,goalkeeper:p.position==='goalkeeper'}));
};
function exactLinkedTeam(row,side,label){
 const raw=String(row?.[side]||'').trim();
 const f=row.federation||window.ZonaOKFederacions?.federationCode(row)||'HC';
 const comp=String(row.competition||row.category||'');
 const id=String(row[side+'TeamId']||row[side+'FilterId']||'').replace(/^(HC|HE|WS):/,'');
 const lid=String(row.leagueId||row.league||'').replace(/^(HC|HE|WS):/,'').split(':')[0];
 const names=new Set([norm(raw),norm(label),norm(window.ZonaOKStateTeamName?.(raw,row,side))].filter(Boolean));
 const exact=comp&&teams.get(teamKey(raw,comp,f));
 if(exact&&(!id||exact.ids.size===0||exact.ids.has(id)))return exact;
 const league=t=>!lid||t.groups.some(({group})=>String(group.leagueId||group.id).replace(/^(HC|HE|WS):/,'').split(':')[0]===lid)||
   t.matches.some(r=>String(r.leagueId||r.league||'').replace(/^(HC|HE|WS):/,'').split(':')[0]===lid);
 const candidates=[...teams.values()].filter(t=>t.federation===f&&(!comp||t.category===category(comp))&&
   (id?t.ids.has(id):names.has(norm(t.name))));
 const inLeague=candidates.filter(league);
 if(inLeague.length===1)return inLeague[0];
 if(candidates.length===1&&!lid)return candidates[0];
 if(exact&&candidates.length===0&&league(exact))return exact;
 return null;
}
function bindTeamLink(node,row,side,label=row?.[side],fallback){
 if(!node||!String(row?.[side]||'').trim()||!['home','away'].includes(side)||node.dataset.zokTeamLink)return node;
 node.dataset.zokTeamLink='1';node.classList.add('zok-team-link');node.tabIndex=0;
 node.setAttribute('role','button');node.setAttribute('aria-haspopup','dialog');node.setAttribute('aria-label','Obrir fitxa de '+(label||row[side]));
 let busy=false;
 const activate=async e=>{
   e.preventDefault();e.stopPropagation();
   if(busy)return;
   busy=true;
   const ui=teamScreen('FITXA DE L’EQUIP',node);
   ui.body.addEventListener('zok-eq-dismiss',()=>{busy=false;},{once:true});
   const hint=el('p','zok-eq-muted','Carregant la fitxa de '+(label||row[side])+'…');
   hint.setAttribute('role','status');ui.body.append(hint);
   try{
     if(!cache)await load();
     let team=exactLinkedTeam(row,side,label);
     if(!team&&failures.length){await load();team=exactLinkedTeam(row,side,label);}
     if(!ui.isActive())return;
     if(!team){if(typeof fallback==='function'){ui.back();fallback();return;}hint.textContent='No he pogut identificar aquest equip i categoria al catàleg d’Equips.';return;}
     openTeam(team,ui);
   }catch{if(ui.isActive())hint.textContent='No s’ha pogut carregar la fitxa. Tanca-la i torna-ho a provar.';}
 };
 node.addEventListener('click',activate);
 node.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();if(!e.repeat)void activate(e);}});
 return node;
}
window.ZonaOKTeamLink={bind:bindTeamLink};
function compareRosterPlayers(a,b,key,direction){
 if(key==='name')return direction*a.name.localeCompare(b.name,'ca',{sensitivity:'base'});
 const value=p=>key==='dorsal'?p.dorsal:p.stats[key],av=value(a),bv=value(b),knownA=Number.isInteger(av),knownB=Number.isInteger(bv);
 if(knownA!==knownB)return knownA?-1:1;
 return (knownA?direction*(av-bv):0)||a.name.localeCompare(b.name,'ca',{sensitivity:'base'});
}
let directoryClubRowsPromise=null;
 async function clubIdForTeam(t){
  if(!directoryClubRowsPromise)directoryClubRowsPromise=fetch('zonaok-clubs.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(x=>Array.isArray(x.clubs)?x.clubs:[]).catch(e=>{directoryClubRowsPromise=null;throw e});
  const rows=await directoryClubRowsPromise,ids=new Set(rows.filter(r=>clubDirectoryMatch(t,[r])).map(r=>r.canonicalId||r.federation+':'+r.id));
  return ids.size===1?[...ids][0]:null;
 }
 function teamClubLink(t){
  const go=button('',async()=>{
   if(go.disabled)return;go.disabled=true;
   try{const id=await clubIdForTeam(t);if(!id){alert('No s’ha pogut identificar amb certesa la fitxa del club.');return;}
    const u=new URL('clubs.html?v=20261226-clubs10',location.href);u.searchParams.set('club',id);u.searchParams.set('returnTeam',t.key);location.href=u.href;
   }catch{alert('No s’ha pogut carregar la fitxa del club. Torna-ho a provar.')}finally{go.disabled=false}
  },'zok-eq-team-club-link');
  go.title='Obre la fitxa del club';go.setAttribute('aria-label','Obre la fitxa del club de '+t.name);
  go.append(crest(t),el('strong','',t.name));return go;
 }
 function openTeam(t,ui=teamScreen('FITXA DE L’EQUIP')){const {d,body}=ui;ui.setCategory?.(t.category);body.classList.add('zok-eq-team-body');const render=(tab='partits')=>{body.replaceChildren();const h=el('div','zok-eq-teamhead');h.append(teamClubLink(t),star('team',t,()=>{render(tab);if(isOpen())renderList()}));body.append(h);const tabs=el('div','zok-eq-tabs');for(const [id,label] of [['partits','Partits'],['classificacio','Classificació'],['resum','Resum']])tabs.append(button(label,()=>render(id),id===tab?'active':''));if(t.federation==='HC'&&window.ZonaOKOpenTeamRanking&&t.groups.length){const latest=t.groups.slice().sort((a,b)=>String(b.group.standingsAt||b.group.capturedAt||'').localeCompare(String(a.group.standingsAt||a.group.capturedAt||'')))[0];const group=latest.group;tabs.append(button('Pronòstic',()=>render('pronostic'),tab==='pronostic'?'active':''));if(tab==='pronostic'){const host=el('div','zok-eq-forecast-host');queueMicrotask(()=>{if(host.isConnected)window.ZonaOKOpenTeamRanking(group.leagueId,{groupId:group.id,team:t.name,category:group.name},undefined,1,host)});tabs.append(button('Plantilla',()=>render('plantilla')));tabs.classList.add('zok-eq-team-tabs');body.append(tabs,host);return;}}tabs.append(button('Plantilla',()=>render('plantilla'),tab==='plantilla'?'active':''));tabs.classList.add('zok-eq-team-tabs');body.append(tabs);
 const matches=t.matches.filter(r=>score(r.homeScore)&&score(r.awayScore)&&!/^(?:EN JOC|LIVE|EN CURS)$/i.test(String(r.status||''))).sort((a,b)=>String(b.iso+' '+b.time).localeCompare(a.iso+' '+a.time));
 if(tab==='partits'){const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());const future=t.matches.filter(r=>String(r.iso||'')+' '+String(r.time||'00:00')>=now&&!/cancel|anul|final|acab|susp[eè]s/i.test(String(r.status||''))&&!(score(r.homeScore)&&score(r.awayScore))).sort((a,b)=>String(a.iso+' '+a.time).localeCompare(b.iso+' '+b.time));const upcoming=el('details','zok-eq-upcoming');const toggle=el('summary','','↑ Pròxims partits ('+future.length+')');upcoming.append(toggle);const listFuture=el('div','zok-eq-upcoming-list');for(const r of future){const line=el('div','zok-eq-match zok-eq-match-card'),date=el('small','zok-eq-match-day',String(r.iso||'').split('-').reverse().join('/')+' · '+(r.time||'Hora pendent')+(r.round?' · J '+r.round:'')),result=el('div','zok-eq-scoreline'),home=el('div','zok-eq-side'),away=el('div','zok-eq-side');home.append(crest({logo:matchCrest(r,'home')}),el('span','',r.home));away.append(crest({logo:matchCrest(r,'away')}),el('span','',r.away));result.append(home,el('strong','zok-eq-score','— : —'),away);line.append(date,el('small','zok-eq-match-day',r.competition||''),result);listFuture.append(line)}if(!future.length)listFuture.append(el('p','zok-eq-muted','No hi ha pròxims partits programats.'));upcoming.append(listFuture);body.append(upcoming);const map=new Map();for(const r of matches){const k=phase(r)+' · '+r.competition;if(!map.has(k))map.set(k,[]);map.get(k).push(r)}for(const [k,list] of map){const box=el('details','zok-eq-box');box.open=true;box.append(el('summary','',k+' · '+list.length));for(const r of list){const url=/^https:\/\/(www\.)?(hoqueipatins\.fecapa\.cat|hockeypatines\.fep\.es)\//.test(r.actaUrl||'')?r.actaUrl:'',canOpen=!!url||r.federation==='HE'&&!!(r.matchId||r.officialMatchId)&&!!window.ZonaOKActaFitxa?.open;const line=el(canOpen?'button':'div','zok-eq-match zok-eq-match-card');if(canOpen){line.type='button';line.setAttribute('aria-label','Obrir acta: '+r.home+' – '+r.away);line.onclick=()=>{if(window.ZonaOKActaFitxa?.open){window.ZonaOKActaFitxa.open(r,url,'Resum',{appParent:d,source:line});if(document.querySelector('.zok-af-dialog[open]'))return}if(url)window.open(url,'_blank','noopener')}}const date=el('small','zok-eq-match-day',String(r.iso||'').split('-').reverse().join('/')+(r.round?' · J '+r.round:''));const result=el('div','zok-eq-scoreline'),home=el('div','zok-eq-side'),away=el('div','zok-eq-side');home.append(crest({logo:matchCrest(r,'home')}),el('span','',r.home));away.append(crest({logo:matchCrest(r,'away')}),el('span','',r.away));const local=norm(r.home)===norm(t.name),gf=Number(local?r.homeScore:r.awayScore),gc=Number(local?r.awayScore:r.homeScore),score=el('strong','zok-eq-score '+(gf>gc?'win':gf<gc?'loss':'draw'),r.homeScore+' : '+r.awayScore);result.append(home,score,away);line.append(date,result);box.append(line)}body.append(box)}if(!matches.length)body.append(el('p','','No hi ha partits amb resultat importat.'))}
 if(tab==='classificacio'){for(const {group,row} of t.groups){const bands=t.federation==='HC'?preferentStandings?.get(group.id):null;const box=el('details','zok-eq-box');box.open=true;box.append(el('summary','',group.name+' · '+(row.pos||'—')+'a posició'));const table=el('table','zok-eq-table zok-eq-standing-table'),head=el('tr');for(const x of ['Pos.','Equip','Pts','PJ','PG','PE','PP','GF','GC'])head.append(el('th','',x));table.append(head);for(const r of group.standings||[]){const tr=el('tr',r===row?'fav':'');const values=[r.pos,r.team,r.points??r.stats?.PTS,r.played??r.stats?.PJ,r.stats?.PG,r.stats?.PE,r.stats?.PP,r.gf??r.stats?.GF,r.ga??r.stats?.GC];values.forEach((v,i)=>{const td=el('td','',v??'—');if(i===0)window.ZonaOKMarkPreferentStanding?.(td,bands?.get(r.team));if(i===1&&r.team){const link=el('button','zok-eq-standing-link',r.team);link.type='button';bindTeamLink(link,{home:r.team,homeTeamId:r.teamId,competition:group.name,leagueId:group.leagueId||group.id,federation:t.federation},'home',r.team);td.replaceChildren(link)}tr.append(td)});table.append(tr)}const wrap=el('div','zok-eq-tablewrap zok-eq-standing-wrap');wrap.append(table);box.append(wrap);body.append(box);if(window.ZonaOKRenderStandingStats)window.ZonaOKRenderStandingStats(box,group,group.id||group.leagueId,t.federation==='HE',undefined,row)}if(!t.groups.length)body.append(el('p','','Classificació oficial no disponible.'))}
 if(tab==='resum'){
 const totals={pj:0,w:0,d:0,l:0,gf:0,gc:0},home={...totals},away={...totals},phases=new Map();const update=(s,a,b)=>{s.pj++;s.gf+=a;s.gc+=b;if(a>b)s.w++;else if(a===b)s.d++;else s.l++};
 for(const r of matches){const local=norm(r.home)===norm(t.name),a=Number(local?r.homeScore:r.awayScore),b=Number(local?r.awayScore:r.homeScore);update(totals,a,b);update(local?home:away,a,b);const k=phase(r)+' · '+r.competition;if(!phases.has(k))phases.set(k,{pj:0,w:0,d:0,l:0,gf:0,gc:0});update(phases.get(k),a,b)}
 const avg=(v,n)=>n?(v/n).toFixed(2).replace('.',','):'—',grid=el('div','zok-eq-statgrid');for(const [label,val] of [['Partits',totals.pj],['Victòries',totals.w],['Empats',totals.d],['Derrotes',totals.l],['Gols a favor',totals.gf],['Gols en contra',totals.gc],['Diferència',totals.gf-totals.gc],['Victòries %',totals.pj?Math.round(totals.w/totals.pj*100)+'%':'—'],['GF / partit',avg(totals.gf,totals.pj)],['GC / partit',avg(totals.gc,totals.pj)]]){const x=el('div','zok-eq-statcard');x.append(el('strong','',val),el('small','',label));grid.append(x)}body.append(grid);
 const performance=(s)=>{const box=el('div','zok-eq-perf-block'),bar=el('div','zok-eq-performance'),legend=el('div','zok-eq-perf-legend');for(const [key,label,color] of [['w','Victòries','#52cf85'],['d','Empats','#fbc252'],['l','Derrotes','#e66b79']]){const n=el('span');n.style.width=(s.pj?s[key]/s.pj*100:0)+'%';n.style.background=color;bar.append(n);const item=el('div'),num=el('strong','',s[key]);num.style.color=color;item.append(num,el('small','',label));legend.append(item)}bar.setAttribute('role','img');bar.setAttribute('aria-label',s.w+' victòries, '+s.d+' empats, '+s.l+' derrotes');box.append(bar,legend);return box};
 const overall=el('div','zok-eq-box zok-eq-visual-summary');overall.append(el('strong','zok-eq-section-title','Rendiment global'),performance(totals));body.append(overall);
 const detail=(title,s,kind)=>{const box=el('div','zok-eq-box zok-eq-visual-summary'),head=el('div','zok-eq-detail-head'),icon=el('span','zok-eq-summary-icon');icon.innerHTML=kind==='home'?'<svg viewBox="0 0 24 24"><path d="M3 11 12 3l9 8v10h-6v-7H9v7H3z"/></svg>':kind==='away'?'<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="13" rx="3"/><path d="M3 12h18M7 18v3m10-3v3M7 15h1m8 0h1"/></svg>':'<svg viewBox="0 0 24 24"><path d="M4 20h16M7 16V9m5 7V4m5 12V7"/></svg>';head.append(icon,el('strong','',title),el('span','zok-eq-pj-chip',s.pj+' PJ'));box.append(head,performance(s));const goals=el('div','zok-eq-goal-grid');for(const [label,value,color] of [['Gols a favor',s.gf,'#52cf85'],['Gols en contra',s.gc,'#e66b79']]){const cell=el('div'),num=el('strong','',value);num.style.color=color;cell.append(num,el('small','',label));goals.append(cell)}box.append(goals);return box};body.append(detail('A casa',home,'home'),detail('A fora',away,'away'));if(phases.size){body.append(el('h3','zok-eq-section-title','Rendiment per fases'));for(const [title,s] of phases)body.append(detail(title,s,'phase'))}
 body.append(el('small','zok-eq-muted','Estadístiques calculades sobre els resultats importats, no sobre partits pendents.'))}
 if(tab==='plantilla'){
  const host=el('div','zok-eq-box zok-eq-roster','Carregant plantilla…');body.append(host);
  rosterFor(t).then(players=>{
   if(!host.isConnected)return;
   host.replaceChildren(el('strong','zok-eq-roster-title',players.length+' jugadors/es'+(t.federation==='WS'&&players.some(p=>p.partial)?' · Plantilla parcial':'')));
   const table=el('table','zok-eq-roster-table'),thead=el('thead'),header=el('tr'),tbody=el('tbody');
   const columns=[['dorsal','Núm.','Dorsal'],['name','Jugador/a','Nom del jugador/a'],['played','PJ','Partits jugats'],['goals','G','Gols'],['yellowCards','','Targetes grogues','#fbc252'],['blueCards','','Targetes blaves','#3893f5'],['redCards','','Targetes vermelles','#ed5353']];
   const headers=new Map();let sortKey='',direction=1;
   const draw=()=>{
    const sorted=[...players];if(sortKey)sorted.sort((a,b)=>compareRosterPlayers(a,b,sortKey,direction));
    const fragment=document.createDocumentFragment();
    for(const p of sorted){
     const tr=el('tr'),name=el('td','zok-eq-roster-name'),link=el('a','',p.name);
     link.href='jugadors.html?playerId='+encodeURIComponent((t.federation==='HE'&&!String(p.id).startsWith('HE:')?'HE:':'')+p.id);
     name.append(link);if(p.position==='goalkeeper')name.append(el('small','','P · Porter/a'));
     tr.append(el('td','',p.dorsal),name);
     for(const k of ['played','goals','yellowCards','blueCards','redCards'])tr.append(el('td','',Number.isInteger(p.stats[k])?String(p.stats[k])+(p.partial?'*':''):'—'));
     fragment.append(tr);
    }
    tbody.replaceChildren(fragment);
    for(const [key,{th,arrow,control,title}] of headers){const active=key===sortKey;th.setAttribute('aria-sort',active?(direction===1?'ascending':'descending'):'none');arrow.textContent=active?(direction===1?'▲':'▼'):'↕︎';control.setAttribute('aria-label','Ordenar per '+title+(active?(direction===1?' · ascendent':' · descendent'):''));}
   };
   for(const [key,label,title,color] of columns){
    const th=el('th'),control=button(label,()=>{direction=sortKey===key?-direction:(key==='name'||key==='dorsal'?1:-1);sortKey=key;draw()},'zok-eq-roster-sort');
    th.scope='col';th.title=title;
    if(color){const icon=el('span','zok-eq-card-icon');icon.style.background=color;icon.setAttribute('aria-hidden','true');control.append(icon)}
    const arrow=el('span','zok-eq-sort-arrow','↕︎');arrow.setAttribute('aria-hidden','true');control.append(arrow);th.append(control);header.append(th);headers.set(key,{th,arrow,control,title});
   }
   thead.append(header);table.append(thead,tbody);draw();
   const wrap=el('div','zok-eq-tablewrap');wrap.append(table);host.append(wrap);
   if(!players.length)host.append(el('p','','No hi ha plantilla importada amb coincidència exacta.'));
   table.title='Font: '+(t.federation==='WS'?'WSE':t.federation==='HC'?'FECAPA':'RFEP')+' · — = sense dades. * = dades parcials.';
  }).catch(()=>{if(host.isConnected)host.textContent='No s’ha pogut carregar la plantilla. Torna-ho a provar.'})
 }
 };render()}
let listBody=null;
function bindPreferredOrder(bar){
 const filled=()=>[...bar.querySelectorAll('button[data-preferred-id]')];
 const empty=()=>bar.querySelector('.empty');
 const restore=original=>original.forEach(b=>bar.insertBefore(b,empty()));
 const persist=original=>{
   const order=filled();
   if(order.every((b,i)=>b===original[i]))return true;
   const saved=read(),byId=new Map(saved.map(f=>[f.type+'|'+f.key,f]));
   const next=order.map(b=>byId.get(b.dataset.preferredId));
   if(next.length===saved.length&&new Set(next).size===next.length&&next.every(Boolean)){
     try{savePrefs(next);return true}catch{}
   }
   restore(original);alert('No s’ha pogut desar l’ordre.');return false;
 };
 let drag=null,timer=0,suppressUntil=0;
 const escape=e=>{if(e.key==='Escape'){e.preventDefault();finish(false)}};
 const finish=(save)=>{
   clearTimeout(timer);
   if(!drag)return;
   const d=drag;drag=null;
   if(!d.active)return;
   document.removeEventListener('keydown',escape,true);
   d.b.classList.remove('zok-eq-moving');d.b.style.removeProperty('--zok-drag-x');
   bar.classList.remove('zok-eq-dragging');suppressUntil=Date.now()+650;
   if(save)persist(d.original);else restore(d.original);
 };
 const start=(b,id,x,y,touch)=>{
   if(!b||filled().length<2)return;
   finish(false);suppressUntil=0;
   drag={b,id,x,y,touch,active:false,original:filled()};
   timer=setTimeout(()=>{
     if(!drag||!b.isConnected)return;
     drag.active=true;drag.offset=x-b.getBoundingClientRect().left;
     b.classList.add('zok-eq-moving');bar.classList.add('zok-eq-dragging');
     document.addEventListener('keydown',escape,true);
     if(!touch)try{bar.setPointerCapture(id)}catch{}
   },430);
 };
 const move=(x,y,event)=>{
   const d=drag;if(!d)return;
   if(!d.active){if(Math.hypot(x-d.x,y-d.y)>9)finish(false);return}
   if(event.cancelable)event.preventDefault();
   const clip=bar.getBoundingClientRect();
   if(x>clip.right-22)bar.scrollLeft+=12;else if(x<clip.left+22)bar.scrollLeft-=12;
   const center=x-d.offset+d.b.offsetWidth/2;
   const target=filled().filter(b=>b!==d.b).find(b=>{const box=b.getBoundingClientRect();return center<box.left+box.width/2});
   const before=target||empty();
   if(d.b.nextElementSibling!==before)bar.insertBefore(d.b,before);
   d.b.style.setProperty('--zok-drag-x','0px');
   const left=d.b.getBoundingClientRect().left;
   const next=Math.max(clip.left,Math.min(x-d.offset,clip.right-d.b.offsetWidth));
   d.b.style.setProperty('--zok-drag-x',(next-left)+'px');
 };
 const key=e=>e.target.closest('button[data-preferred-id]');
 const touchFor=(e,id)=>Array.from(e.changedTouches).find(t=>t.identifier===id);
 // Keep scrolling available before the hold. After it, only the dragged crest moves.
 bar.addEventListener('touchstart',e=>{
   if(e.touches.length!==1){finish(false);return}
   const t=e.changedTouches[0];if(t)start(key(e),t.identifier,t.clientX,t.clientY,true);
 },{passive:true});
 bar.addEventListener('touchmove',e=>{if(drag?.touch){const t=touchFor(e,drag.id);if(t)move(t.clientX,t.clientY,e)}},{passive:false});
 bar.addEventListener('touchend',e=>{if(drag?.touch&&touchFor(e,drag.id)){if(drag.active&&e.cancelable)e.preventDefault();finish(true)}},{passive:false});
 bar.addEventListener('touchcancel',()=>{if(drag?.touch)finish(false)});
 bar.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'&&e.isPrimary&&e.button===0)start(key(e),e.pointerId,e.clientX,e.clientY,false)});
 bar.addEventListener('pointermove',e=>{if(drag&&!drag.touch&&drag.id===e.pointerId)move(e.clientX,e.clientY,e)});
 bar.addEventListener('pointerup',e=>{if(drag&&!drag.touch&&drag.id===e.pointerId)finish(true)});
 for(const type of ['pointercancel','lostpointercapture'])bar.addEventListener(type,()=>{if(drag&&!drag.touch)finish(false)});
 bar.addEventListener('pointerleave',()=>{if(drag&&!drag.touch&&!drag.active)finish(false)});
 bar.addEventListener('contextmenu',e=>{if(key(e))e.preventDefault()});
 bar.addEventListener('click',e=>{if(key(e)&&(drag?.active||Date.now()<suppressUntil)){e.preventDefault();e.stopImmediatePropagation()}},true);
 bar.addEventListener('keydown',e=>{
   if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
   const b=key(e),order=filled(),i=order.indexOf(b),step=e.key==='ArrowLeft'?-1:1;
   if(i<0||!order[i+step])return;
   e.preventDefault();bar.insertBefore(b,step<0?order[i-1]:order[i+1].nextElementSibling);
   persist(order);b.focus({preventScroll:true});b.scrollIntoView({block:'nearest',inline:'nearest'});
 });
}
function selectableTeam(t){return [...t.competitions].some(competition=>allowed({federation:t.federation,competition}));}
function availableClubOptions(){
 const choices=new Map();
 for(const club of clubs.values()){
   const eligible=club.teams.filter(selectableTeam);
   if(!eligible.length)continue;
   const labelKey=clubBucket(club);
   if(!labelKey)continue;
   let option=choices.get(labelKey);
   if(!option){option={club,aliases:new Set(),scopes:new Set()};choices.set(labelKey,option)}
   if((!option.club.official&&club.official)||(!option.club.verified&&club.verified))option.club=club;
   option.aliases.add(norm(club.name));
   if(clubLabelKey(club.name)==='BARCA')option.aliases.add('FC BARCELONA FCB');
   if(clubLabelKey(club.name)==='CP SANT CELONI')option.aliases.add('CLUB PATI SANT CELONI CPSC');
   for(const t of eligible){
     option.scopes.add(t.federation);
     for(const name of [t.name,t.displayName,clubName(t.name),clubName(t.displayName)]){
       if(name)option.aliases.add(norm(name));
     }
   }
 }
 return [...choices.values()].map(({club,aliases,scopes})=>({
   key:club.key,label:club.name,aliases:[...aliases],scopes:['HC','HE','WS'].filter(f=>scopes.has(f)).join(' · ')
 })).sort((a,b)=>a.label.localeCompare(b.label,'ca'));
}
function matchesClubOption(option,query){
 return !query || (option.aliases||[norm(option.label)]).some(label=>query.split(/\s+/).every(word=>label.includes(word)));
}
function renderTeamGroups(b,visible,rerender,onOpen=t=>openTeam(t),showFavorites=true){
 const cats=new Map(),order=['PREBENJAMI','BENJAMI','ALEVI','INFANTIL','JUVENIL','JUNIOR','FEM','NACIONAL CATALANA','SENIOR','VETERANS'];for(const t of visible){if(!cats.has(t.category))cats.set(t.category,new Map());const m=cats.get(t.category),s=[...t.subcategories][0]||t.category;if(!m.has(s))m.set(s,[]);m.get(s).push(t)}
 for(const [cat,subs] of [...cats].sort((a,b)=>(order.indexOf(a[0])<0?99:order.indexOf(a[0]))-(order.indexOf(b[0])<0?99:order.indexOf(b[0]))||a[0].localeCompare(b[0],'ca'))){const box=el('section','zok-eq-category-list');box.append(el('h3','zok-eq-category-heading',({PREBENJAMI:'PREBENJAMÍ',BENJAMI:'BENJAMÍ',ALEVI:'ALEVÍ',JUNIOR:'JÚNIOR',SENIOR:'SÈNIOR'})[cat]||cat));for(const [s,ts] of subs){const subbox=el('div','zok-eq-subcategory-list');subbox.append(el('h4','zok-eq-subcategory-heading',s+' · '+ts.length+(ts.length===1?' equip':' equips')));for(const t of ts.sort((a,b)=>a.name.localeCompare(b.name,'ca'))){const line=el('div','zok-eq-teamline'),go=button('',()=>onOpen(t),'zok-eq-open');go.append(crest(t),el('span','',(t.displayName||t.name)+' · '+t.federation));line.append(go);if(showFavorites)line.append(star('team',t,rerender));subbox.append(line)}box.append(subbox)}b.append(box)}
}
function renderList(){if(!listBody)return;const b=listBody,preferredScroll=b.querySelector('.zok-eq-quick')?.scrollLeft||0;b.replaceChildren();const tabs=el('div','zok-eq-tabs');tabs.append(button('★ Favorits',()=>{favFilter=true;clubFilter='';catFilter='';renderList()},favFilter?'active':''),button('Tots els equips',()=>{favFilter=false;renderList()},!favFilter?'active':''));b.append(tabs);
 const filt=el('div','zok-eq-filters'),options=availableClubOptions();
 if(clubFilter)clubFilter=options.find(o=>clubEquivalent(o.key,clubFilter))?.key||'';
 const categories=[...new Set([...teams.values()].filter(selectableTeam).flatMap(t=>[t.category,...t.competitions]))].sort((a,b)=>a.localeCompare(b,'ca',{numeric:true}));
 function field(title,placeholder,options,selected,onPick){const wrap=el('div','zok-eq-field'),label=el('label','',title),shell=el('div','zok-eq-input-shell'),input=el('input'),menu=el('div','zok-eq-options');input.type='search';input.autocomplete='off';input.placeholder=options.find(o=>o.key===selected)?.label||placeholder;input.setAttribute('aria-label',title);menu.hidden=true;const clear=button('×',()=>{input.value='';onPick('')},'zok-eq-clear');clear.setAttribute('aria-label','Esborrar filtre '+title);shell.append(input,clear);wrap.append(shell,menu);const draw=()=>{menu.replaceChildren();const q=norm(input.value);const clubsOnly=title==='Club',filtered=options.filter(o=>clubsOnly?matchesClubOption(o,q):!q||norm(o.label).includes(q));for(const opt of [{key:'',label:clubsOnly?'Tots els clubs ('+options.length+')':placeholder},...filtered]){const b=button('',()=>{input.value='';onPick(opt.key)});b.append(el('span','zok-eq-option-name',opt.label));if(opt.scopes)b.append(el('small','zok-eq-option-scopes',opt.scopes));menu.append(b)}if(!filtered.length)menu.append(el('p','zok-eq-options-empty',clubsOnly?'No s’ha trobat cap club':'No s’ha trobat cap categoria'));menu.scrollTop=0;menu.hidden=false};input.addEventListener('focus',draw);input.addEventListener('input',draw);input.addEventListener('blur',()=>setTimeout(()=>{menu.hidden=true},180));menu.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')e.preventDefault()});return wrap}
 filt.append(field('Club','Filtre per club…',options,clubFilter,v=>{clubFilter=v;renderList()}),field('Competició / Categoria','Filtre per categoria…',categories.map(x=>({key:x,label:x})),catFilter,v=>{catFilter=v;renderList()}));b.append(filt);
 const bar=el('div','zok-eq-quick');for(const f of read()){const item=(f.type==='club'?clubs:teams).get(f.key)||f;const q=button('',()=>{if(f.type==='club'){clubFilter=f.key;favFilter=false;renderList()}else if(teams.has(f.key))openTeam(teams.get(f.key));else alert('Equip no disponible en les dades actuals.');},f.type==='club'?'club':'team');q.title=item.name+(f.type==='team'?' · '+(item.category||''):'');q.setAttribute('aria-label',q.title);q.dataset.preferredId=f.type+'|'+f.key;q.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');q.append(crest(item));if(f.type==='team'){const name=String(item.displayName||item.name||'').trim(),letter=name.match(/(?:^|[\s-])([A-Z])$/i)?.[1]?.toUpperCase()||'';const tag=preferredCategory(item);if(tag)q.append(el('span','zok-eq-category-tag',tag));if(letter)q.append(el('span','zok-eq-letter',letter))}bar.append(q)}for(let i=read().length;i<VISIBLE_PREFERRED;i++){const empty=button('+',()=>{favFilter=false;clubFilter='';catFilter='';renderList();listBody.querySelector('input')?.focus()},'empty');empty.title='Espai '+(i+1)+' de preferits · selecciona un club o equip';empty.setAttribute('aria-label',empty.title);bar.append(empty)}bindPreferredOrder(bar);bar.setAttribute('aria-label','Preferits d’Equips');const rail=el('div','zok-eq-quick-rail');rail.append(bar);b.append(rail);
 if(read().length>VISIBLE_PREFERRED){
   rail.classList.add('has-overflow');
   const prev=button('',()=>scrollPreferred(-1),'zok-eq-quick-arrow'),next=button('',()=>scrollPreferred(1),'zok-eq-quick-arrow');
   prev.setAttribute('aria-label','Preferits anteriors');next.setAttribute('aria-label','Més preferits');
   for(const [arrow,path] of [[prev,'M15 5l-7 7 7 7'],[next,'M9 5l7 7-7 7']]){
     arrow.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
   }
   function scrollPreferred(direction){const step=(bar.firstElementChild?.getBoundingClientRect().width||0)+4;const nextLeft=Math.max(0,Math.min(bar.scrollWidth-bar.clientWidth,bar.scrollLeft+direction*step*VISIBLE_PREFERRED));bar.scrollTo({left:nextLeft,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
   function updateArrows(){prev.disabled=bar.scrollLeft<2;next.disabled=bar.scrollWidth-bar.clientWidth-bar.scrollLeft<2}
   bar.addEventListener('scroll',updateArrows,{passive:true});rail.prepend(prev);rail.append(next);requestAnimationFrame(updateArrows);
 }
 bar.scrollLeft=preferredScroll;
 if(clubFilter&&clubs.has(clubFilter)){const c=clubs.get(clubFilter),line=el('div','zok-eq-teamhead');line.append(crest(c),el('strong','',c.name),star('club',c,renderList));b.append(line)}
 const fs=read();let globalPrefs={};try{globalPrefs=JSON.parse(localStorage.getItem('ZONAOK_FAVORITS_V1')||'{}')}catch{}const globalClubs=Array.isArray(globalPrefs.clubs)?globalPrefs.clubs:[];const globalMatch=t=>globalClubs.some(name=>{const n=clubLabelKey(name),actual=clubLabelKey(t.name),u=globalPrefs.clubLogoUrls?.[name];if(/\bNOIA\b/.test(n))return t.club==='HC|noia|'+(/\bVETERANS?\b/.test(n)?'veterans':'general');return (u&&clubKey(name,u,t.federation)===t.club)||clubLabelKey(clubs.get(t.club)?.name)===n||actual===n||actual.startsWith(n+' ')||(/^(BARCA|FC BARCELONA)$/.test(n)&&/^(BARCA|FC BARCELONA|FCBETERANS|FCBETRANS)( |$)/.test(actual))||(/^(CP )?SANT CELONI$/.test(n)&&/^(CP SANT CELONI|SANT CELONI|CPSC)( |$)/.test(actual))});const visible=[...teams.values()].filter(t=>selectableTeam(t)&&(!clubFilter||clubEquivalent(t.club,clubFilter))&&(!catFilter||t.category===catFilter||t.competitions.has(catFilter))&&(!favFilter||globalMatch(t)));const meta=el('div','zok-eq-quick-meta');meta.append(el('small','zok-eq-muted',visible.length+' equips · '+season+' · Preferits '+fs.length+'/'+MAX_PREFERRED));b.append(meta);
 renderTeamGroups(b,visible,renderList);
 if(!visible.length)b.append(el('p','','No hi ha equips amb aquests filtres.'));if(failures.length)b.append(el('p','zok-eq-muted','Cobertura parcial: '+failures.join(', ')));
}

/* Same live Equips catalogue and bookmarks, embedded only after a club user opens it. */
function clubDirectoryMatch(t,records){
 const c=clubs.get(t.club);
 for(const r of records){
  if(r.federation!==t.federation)continue;
  const expected=clubKey(r.name,r.crest,r.federation);
  if(r.federation==='HC'&&/^\d+$/.test(String(r.id))&&t.club==='HC|logo|'+r.id)return true;
  if(expected.includes('|logo|')&&(t.club===expected||clubKey(t.name,t.logo,t.federation)===expected||clubKey(c?.name,c?.logo,t.federation)===expected))return true;
  // With no crest evidence, allow only a verified exact name/alias; a different
  // crest is a contradiction, not a reason to do a fuzzy match.
  if(t.logo||c?.logo)continue;
  const aliases=new Set([r.name,r.canonicalName,r.registeredName,...(Array.isArray(r.aliases)?r.aliases:[])].map(norm).filter(x=>x.length>=5));
  if([t.name,t.displayName,c?.name].map(norm).some(x=>aliases.has(x)))return true;
 }
 return false
}
window.ZonaOKClubTeams={
 async render(host,club){
  if(!host||!club?.records?.length)return false;
  host.textContent='Carregant equips…';
  try{
   const F=window.ZonaOKFederacions;
   if(club.federations?.includes('WS')&&F?.loadWS)await Promise.all(['agenda','resultats','directe','classificacions','clubs'].map(k=>F.loadWS(k)));
   if(!cache)await load();
   if(!host.isConnected)return false;
   const visible=[...teams.values()].filter(t=>clubDirectoryMatch(t,club.records));
   const rerender=()=>{
    if(!host.isConnected)return;
    host.replaceChildren();
    host.append(el('div','zok-eq-muted zok-club-team-count',visible.length+' equips · '+season));
    renderTeamGroups(host,visible,rerender,t=>{
     const u=new URL('index.html',location.href);u.searchParams.set('tab','equips');u.searchParams.set('zokTeamKey',t.key);u.searchParams.set('zokClubReturn',club.id);location.href=u.href;
    },false);
    if(!visible.length)host.append(el('p','zok-eq-muted','No hi ha equips disponibles per a aquest club.'));
    if(failures.length)host.append(el('p','zok-eq-muted','Cobertura parcial de les dades.'));
   };
   rerender();return true;
  }catch(e){if(host.isConnected)host.textContent='No s’han pogut carregar els equips. Tanca i torna a obrir l’apartat.';return false}
 }
};
let clubTeamRouteConsumed=false;
function openClubTeamRoute(){
 if(clubTeamRouteConsumed)return;
 const q=new URLSearchParams(location.search),key=q.get('zokTeamKey'),clubId=q.get('zokClubReturn');if(!key)return;
 clubTeamRouteConsumed=true;
 const t=teams.get(key);if(!t){if(listBody)listBody.prepend(el('p','zok-eq-muted','L’equip no és disponible en les dades actuals.'));return;}
 const returnClub=/^[A-Za-z0-9._:-]{1,120}$/.test(clubId||'')?()=>{const u=new URL('clubs.html?v=20261226-clubs10',location.href);u.searchParams.set('club',clubId);u.searchParams.set('teams','1');location.href=u.href}:null;
 openTeam(t,teamScreen('FITXA DE L’EQUIP',document.activeElement,returnClub));
}

function isOpen(){return document.body.classList.contains('zok-eq-mode')}
function leave(){document.body.classList.remove('zok-eq-mode');if(dialog)dialog.hidden=true;listBody?.replaceChildren();clearRosterCache();document.querySelectorAll('.zok-eq-nav').forEach(b=>{b.classList.remove('active');b.removeAttribute('aria-current')})}
async function open(){
 if(!isOpen()){favFilter=true;clubFilter='';catFilter='';}
 const main=document.querySelector('main.app');if(!main||!document.getElementById('home-cards')){const u=new URL('index.html',location.href);u.searchParams.set('tab','equips');u.searchParams.set('v','20261209-equips-pagina2');location.href=u.href;return}
 if(!dialog){dialog=el('section','zok-eq-page');dialog.id='zok-equips-page';const heading=el('div','zok-eq-pageheading');heading.append(el('small','','CONSULTA · HC · HE · WS'),el('h2','','EQUIPS'));listBody=el('div','zok-eq-body');dialog.append(heading,listBody);main.append(dialog)}
 document.body.classList.remove('zok-recent-mode');document.body.classList.add('zok-eq-mode');dialog.hidden=false;
 document.querySelectorAll('.navbtn').forEach(b=>b.classList.toggle('active',b.classList.contains('zok-eq-nav')));document.querySelectorAll('.zok-eq-nav').forEach(b=>b.setAttribute('aria-current','page'));
 window.scrollTo(0,0);if(cache){renderList();openClubTeamRoute();return}listBody.textContent='Carregant dades oficials…';try{await load();if(isOpen()){renderList();openClubTeamRoute()}}catch(e){listBody.textContent='No s’han pogut carregar les dades. Torna a obrir Equips.'}
}
// Public filter context only; no favorite contents, roster or dialog restoration.
window.ZonaOKEquipsViewState={
 read:()=>({favorites:favFilter,club:clubFilter,category:catFilter}),
 async restore(value,valid=()=>true){
  if(!value||!isOpen())return false;
  if(loading)await loading.catch(()=>{});
  if(!valid()||!isOpen()||!cache)return false;
  favFilter=value.favorites!==false;
  clubFilter=typeof value.club==='string'&&clubs.has(value.club)?value.club:'';
  catFilter=typeof value.category==='string'&&[...teams.values()].some(t=>t.category===value.category||t.competitions.has(value.category))?value.category:'';
  renderList();return true;
 }
};
function nav(){for(const fixed of document.querySelectorAll('.zok-nav-fixed')){if(fixed.querySelector('.zok-eq-nav'))continue;const b=button('',e=>{e.preventDefault();e.stopPropagation();open()},'navbtn zok-eq-nav');b.title='Equips';b.setAttribute('aria-label','Equips');const s=el('span');s.innerHTML='<svg viewBox="0 0 48 48" width="30" height="30" fill="none" stroke="#fbc252" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7H41V24Q39 37 24 44Q9 37 7 24Z"/><path d="M15 14L29 32H35L37 28H31L19 12M33 14L19 32H13L11 28H17L29 12" stroke="#b6d2e5" stroke-width="2.3"/><circle cx="24" cy="36" r="2" fill="#fbc252" stroke="none"/></svg>';b.append(s);fixed.prepend(b);}}
function mount(){const style=el('style');style.textContent=`
.zok-team-link{cursor:pointer}.zok-team-link:focus-visible{outline:2px solid #fbc252;outline-offset:3px;border-radius:4px}
.zok-eq-dialog{box-sizing:border-box;width:min(96vw,850px);max-width:96vw;height:min(86dvh,900px);max-height:86dvh;margin:auto;padding:0;border:1px solid #3997b8;border-radius:16px;background:#0c263c;color:#edf6ff;font:inherit;overflow:hidden}.zok-eq-dialog[open]{display:flex;flex-direction:column}.zok-eq-dialog::backdrop{background:#03172bdd}.zok-eq-head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:#173950;color:#fbc252;font-size:19px}.zok-eq-body{overflow:auto;flex:1;padding:10px;min-height:0}.zok-eq-dialog button,.zok-eq-dialog select{font:inherit;color:inherit;background:#173b55;border:1px solid #52738a;border-radius:9px;padding:8px;cursor:pointer}.zok-eq-dialog .active{background:#fbc252;color:#10283c}.zok-eq-close{font-size:24px!important;padding:0 10px!important}.zok-eq-tabs,.zok-eq-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:9px 0}.zok-eq-tabs:has(>button:nth-child(3)){grid-template-columns:repeat(3,minmax(0,1fr))}.zok-eq-filters label{display:grid;gap:4px;font-size:12px;color:#b6d2e5;min-width:0}.zok-eq-filters select{width:100%;min-width:0;font-size:12px}.zok-eq-quick{display:flex;flex-wrap:nowrap;gap:4px;overflow-x:auto;margin:8px 0}.zok-eq-quick button{flex:0 0 clamp(32px,9vw,42px);height:42px;padding:3px!important;display:grid;place-items:center}.zok-eq-quick .club{background:#194b70;border-color:#55bde7}.zok-eq-quick .team{background:#65502b;border-color:#fbc252}.zok-eq-crest{display:inline-grid;place-items:center;flex:none;width:28px;height:28px}.zok-eq-crest img{width:100%;height:100%;object-fit:contain}.zok-eq-box{border:1px solid #456b83;border-radius:9px;margin:7px 0;padding:7px;background:#12344b}.zok-eq-box summary{cursor:pointer;color:#fbc252;font-weight:800;padding:6px;overflow-wrap:anywhere}.zok-eq-teamline,.zok-eq-teamhead{display:flex;align-items:center;gap:6px;margin:5px 0}.zok-eq-teamhead{padding:9px;border:1px solid #4386a1;border-radius:9px;background:#173950}.zok-eq-teamhead strong{flex:1}
.zok-eq-dialog .zok-eq-teamhead .zok-eq-team-club-link{display:flex;align-items:center;gap:7px;min-width:0;flex:1;text-align:left;background:transparent;border:0;padding:0!important;color:inherit;min-height:40px}
.zok-eq-dialog .zok-eq-teamhead .zok-eq-team-club-link strong{min-width:0;overflow-wrap:anywhere}
.zok-eq-dialog .zok-eq-teamhead .zok-eq-team-club-link:focus-visible{outline:2px solid #fbc252;outline-offset:3px}
.zok-eq-dialog .zok-eq-teamhead .zok-eq-team-club-link:active{color:#ffd47c}.zok-eq-open{flex:1;display:flex;align-items:center;gap:6px;text-align:left;min-width:0;font-size:13px!important}.zok-eq-star{color:#fbc252!important;font-size:19px!important;flex:none}.zok-eq-muted{display:block;color:#a8c6da;font-size:11px;margin:6px 0}.zok-eq-match{background:#0d293e;border-radius:7px;margin:6px 0;padding:8px;font-size:13px;font-weight:700}.zok-eq-match small{display:block;color:#a8c6da;font-weight:400}.zok-eq-match a{color:#fbc252}.zok-eq-tablewrap{overflow:auto}.zok-eq-table{border-collapse:collapse;font-size:11px;width:100%;white-space:nowrap}.zok-eq-table th,.zok-eq-table td{padding:5px;border-bottom:1px solid #426078}.zok-eq-table .fav{background:#fbc252;color:#10283c;font-weight:bold}.zok-eq-stat{display:flex;justify-content:space-between;padding:12px;border-bottom:1px solid #45627a}.zok-eq-stat strong{color:#fbc252}@media(max-width:430px){.zok-nav-fixed .navbtn{--zok-fixed-width:clamp(34px,10vw,43px)!important}}

body.zok-eq-mode main.app > :not(.mast):not(#zok-equips-page):not(.zok-bottom-nav){display:none!important}
body.zok-eq-mode #zok-equips-page{display:block!important}
#zok-equips-page[hidden]{display:none!important}
.zok-eq-page{box-sizing:border-box;color:#edf6ff;padding:8px 0 90px;min-width:0}
.zok-eq-pageheading small{font-weight:800;letter-spacing:.14em;color:#a8c6da;font-size:12px}
.zok-eq-pageheading h2{color:#fbc252;font-size:clamp(22px,5.6vw,28px);font-weight:850;margin:4px 0 12px}
.zok-eq-page .zok-eq-body{overflow:visible;padding:0}
.zok-eq-page button,.zok-eq-page select{font:inherit;color:inherit;background:#173b55;border:1px solid #52738a;border-radius:9px;padding:8px;cursor:pointer}
.zok-eq-page .active{background:#fbc252;color:#10283c}
.zok-eq-page .zok-eq-quick .club{background:#194b70;border-color:#55bde7}
.zok-eq-page .zok-eq-quick .team{background:#65502b;border-color:#fbc252}
 .zok-eq-quick button{box-sizing:border-box;flex:0 0 calc((100% - 20px)/6);min-width:0;max-width:none;aspect-ratio:1;height:auto;align-self:start;scroll-snap-align:start}.zok-eq-quick .empty{border:1px dashed #52738a!important;background:#102b40!important;color:#7597b0;font-size:18px}.zok-eq-star svg{display:block}.zok-eq-quick .zok-eq-crest{width:24px;height:24px}
 .zok-eq-field{position:relative;min-width:0}.zok-eq-input-shell{position:relative;margin-top:4px}.zok-eq-input-shell input{box-sizing:border-box;width:100%;min-width:0;border:1px solid #7597b0;border-radius:10px;background:#183d5b;color:#edf6ff;font:inherit;font-size:16px!important;padding:12px 27px 12px 8px}.zok-eq-input-shell input::-webkit-search-cancel-button{display:none}.zok-eq-input-shell input::placeholder{color:#b6d2e5;opacity:1}.zok-eq-input-shell .zok-eq-clear{position:absolute;right:4px;top:50%;transform:translateY(-50%);border:0;border-radius:50%;padding:0;width:22px;height:22px;line-height:20px;font-size:17px;background:#31556e}.zok-eq-options .zok-eq-option-name{white-space:normal;overflow-wrap:anywhere;min-width:0}.zok-eq-options .zok-eq-option-scopes{font-size:9px;color:#b9dbec;white-space:nowrap;margin-left:.45em}.zok-eq-options-empty{padding:8px;margin:0;color:#b9dbec}.zok-eq-options{position:absolute;top:100%;left:0;right:0;max-height:min(320px,44dvh);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-gutter:stable;z-index:20;background:#173b55;border:1px solid #7597b0;border-radius:9px;box-shadow:0 6px 16px #0007}.zok-eq-options[hidden]{display:none!important}.zok-eq-options button{display:block;width:100%;text-align:left;border:0;border-radius:0;border-bottom:1px solid #45627a;font-size:12px;padding:9px;overflow-wrap:anywhere}
.zok-eq-quick .team{position:relative}.zok-eq-quick .team:has(.zok-eq-letter) .zok-eq-crest{transform:translateY(-3px)}.zok-eq-quick .zok-eq-letter{position:absolute;bottom:1px;right:2px;min-width:13px;height:13px;line-height:13px;text-align:center;border-radius:4px;background:#fbc252;color:#10283c;font-size:10px;font-weight:900;padding:0 2px;box-shadow:0 0 0 1px #65502b}
.zok-eq-tabs.zok-eq-four-tabs{grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}.zok-eq-four-tabs button{min-width:0;font-size:clamp(10px,2.9vw,14px);padding:10px 3px;white-space:nowrap;font-weight:700}
.zok-eq-quick .zok-eq-category-tag{position:absolute;top:1px;left:2px;min-width:15px;height:12px;line-height:12px;padding:0 2px;border-radius:3px;background:#fbc252;color:#10283c;font-size:8px;font-weight:900;text-align:center;z-index:1}.zok-eq-quick .team:has(.zok-eq-category-tag) .zok-eq-crest{transform:none;width:23px;height:23px}.zok-eq-quick .zok-eq-letter{z-index:1}
.zok-eq-dialog .zok-eq-tabs.zok-eq-team-tabs{display:grid!important;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);grid-template-columns:none!important;gap:3px}.zok-eq-dialog .zok-eq-team-tabs button{min-width:0;padding:10px 2px!important;font-size:clamp(9px,2.7vw,12px)!important;font-weight:750;white-space:nowrap;line-height:1.2}.zok-eq-match-date{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:4px}.zok-eq-match-date a{font-size:11px;text-decoration:none;padding:2px 6px;border:1px solid #5b8299;border-radius:5px}.zok-eq-statgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.zok-eq-statcard{background:#173950;border:1px solid #456b83;border-radius:9px;padding:10px;display:grid;gap:3px}.zok-eq-statcard strong{color:#fbc252;font-size:23px}.zok-eq-statcard small{color:#b6d2e5}.zok-eq-performance{display:flex;height:10px;border-radius:8px;overflow:hidden;margin:12px 0 4px}
.zok-eq-quick [data-preferred-id]{position:relative;touch-action:pan-x pan-y;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;cursor:grab}.zok-eq-quick [data-preferred-id] img{pointer-events:none;-webkit-user-drag:none}.zok-eq-quick .zok-eq-moving{z-index:3;outline:2px solid #fbc252!important;outline-offset:-3px;box-shadow:0 2px 6px #000b;cursor:grabbing;transform:translateX(var(--zok-drag-x,0px))}.zok-eq-quick.zok-eq-dragging [data-preferred-id]:not(.zok-eq-moving){opacity:.7}
/* Classificació d’equip: aparença de la taula de Classificacions de Jugadors. */
.zok-eq-standing-wrap{width:100%;max-width:100%;min-width:0;overflow-x:auto;border:1px solid #45627a;border-radius:10px;background:#102e47;margin:8px 0 14px}
.zok-eq-standing-table{width:100%;border-collapse:collapse;font-size:12px;line-height:1.3;text-align:left;font-variant-numeric:tabular-nums;white-space:normal;background:#102e47;color:#ecf5ff}
.zok-eq-standing-table th{background:#214762;color:#e7f2fb;padding:9px 5px;white-space:nowrap;font-weight:750;border:0}
.zok-eq-standing-table td{padding:9px 5px;border-top:1px solid #35516b;border-bottom:0;overflow-wrap:anywhere}
.zok-eq-standing-table :is(th,td):first-child{text-align:center;white-space:nowrap}
.zok-eq-standing-table :is(th,td):nth-child(2){min-width:112px;text-align:left;white-space:normal}
.zok-eq-standing-table :is(th,td):nth-child(n+3){text-align:right;white-space:nowrap;min-width:0}
.zok-eq-standing-table td:nth-child(3){font-size:11px;color:#b9cddd}
.zok-eq-standing-table .fav{background:#294965;outline:1px solid #fbc252;outline-offset:-1px}
.zok-eq-standing-table .fav td{color:#fbc252;font-weight:750}
.zok-eq-standing-table .fav td:first-child{font-weight:800}
.zok-eq-dialog .zok-eq-standing-table button.zok-eq-standing-link{white-space:normal;overflow-wrap:anywhere;line-height:inherit}
@media(max-width:380px){.zok-eq-standing-table{font-size:11px}.zok-eq-standing-table :is(td,th){padding:7px 4px}}
.zok-eq-dialog button.zok-eq-standing-link,.zok-eq-dialog button.zok-fss-player-link{background:none;border:0;border-radius:0;color:inherit;padding:0;text-align:left;text-decoration:underline;text-underline-offset:2px;font:inherit;cursor:pointer}
 .zok-eq-dialog button.zok-eq-roster-sort{display:inline-flex;align-items:center;justify-content:center;gap:2px;width:100%;padding:4px 0;border:0;border-radius:3px;background:none;color:inherit;font:inherit;font-weight:700;white-space:nowrap}.zok-eq-sort-arrow{font-size:8px;opacity:.65}.zok-eq-roster-table th[aria-sort]:not([aria-sort="none"]) .zok-eq-sort-arrow{color:#fbc252;opacity:1}.zok-eq-roster-sort:focus-visible{outline:2px solid #fbc252;outline-offset:1px}
 .zok-eq-roster-title{display:block;color:#fbc252;margin:4px 0 10px}.zok-eq-roster-table{width:100%;border-collapse:collapse;font-size:12px;table-layout:auto;font-variant-numeric:tabular-nums}.zok-eq-roster-table th{background:#21485f;color:#b9dbec;font-size:10px;padding:7px 3px;text-align:center}.zok-eq-roster-table td{padding:9px 3px;border-bottom:1px solid #456b83;text-align:center}.zok-eq-roster-table tbody tr:nth-child(even){background:#173950}.zok-eq-roster-table .zok-eq-roster-name{text-align:left;min-width:100px}.zok-eq-roster-name a{color:#edf6ff;text-decoration:underline;text-underline-offset:2px;font-weight:700;overflow-wrap:anywhere}.zok-eq-roster-name small{display:block;color:#fbc252;font-size:10px}.zok-eq-card-icon{display:inline-block;width:8px;height:12px;border-radius:2px}.zok-eq-roster-table td:nth-child(3),.zok-eq-roster-table td:nth-child(4){font-weight:800;color:#fbc252}
.zok-eq-statcard{text-align:center;justify-items:center;align-content:center}.zok-eq-visual-summary{padding:10px;text-align:center}.zok-eq-section-title{display:block;color:#fbc252;font-size:15px;text-align:center;margin:10px 0 7px}.zok-eq-detail-head{display:flex;align-items:center;justify-content:center;gap:7px}.zok-eq-detail-head strong{flex:1;font-size:14px;min-width:0;overflow-wrap:anywhere}.zok-eq-summary-icon{width:20px;height:20px;flex:none;color:#fbc252}.zok-eq-summary-icon svg{width:100%;height:100%;stroke:currentColor;fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.zok-eq-pj-chip{border:1px solid #547e96;border-radius:7px;padding:3px 6px;font-size:11px;color:#b6d2e5;white-space:nowrap}.zok-eq-perf-block .zok-eq-performance{height:12px;background:#0d293e;margin:10px 0 7px}.zok-eq-perf-legend,.zok-eq-goal-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;text-align:center}.zok-eq-perf-legend>div,.zok-eq-goal-grid>div{display:grid;gap:2px;justify-items:center;background:#0e2b40;border-radius:7px;padding:5px 2px}.zok-eq-perf-legend strong,.zok-eq-goal-grid strong{font-size:19px;line-height:1.2}.zok-eq-perf-legend small,.zok-eq-goal-grid small{font-size:10px;color:#b6d2e5}.zok-eq-goal-grid{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:7px}
.zok-eq-dialog .zok-eq-match-card{display:block;width:100%;box-sizing:border-box;text-align:center;padding:9px 5px!important;background:#0d293e;border:1px solid #33586e;border-radius:10px;color:#edf6ff;margin:7px 0}.zok-eq-match-card .zok-eq-match-day{display:block;text-align:center;font-size:11px;color:#a8c6da;margin-bottom:7px}.zok-eq-scoreline{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:6px}.zok-eq-side{display:grid;justify-items:center;gap:4px;min-width:0;font-size:11px;line-height:1.25;font-weight:750;overflow-wrap:anywhere}.zok-eq-side .zok-eq-crest{width:24px;height:24px}.zok-eq-score{font-size:20px;white-space:nowrap;line-height:1.2;font-variant-numeric:tabular-nums;padding:5px;border-radius:6px;background:#163b50}.zok-eq-score.win{color:#52cf85}.zok-eq-score.loss{color:#ef798a}.zok-eq-score.draw{color:#fbc252}.zok-eq-dialog button.zok-eq-match-card:active{border-color:#fbc252}.zok-eq-dialog .zok-eq-team-tabs button:nth-child(2){font-size:clamp(8px,2.25vw,11px)!important;letter-spacing:-.25px;font-weight:650;padding-inline:1px!important}
.zok-eq-category-list{margin:16px 0 12px;min-width:0}.zok-eq-category-heading{font-size:16px;font-weight:850;color:#fbc252;margin:0 0 8px;padding:0 0 5px;border-bottom:1px solid #52738a}.zok-eq-subcategory-list{margin:8px 0 12px;min-width:0}.zok-eq-subcategory-heading{font-size:12px;color:#b9dbec;font-weight:750;margin:0 0 5px}.zok-eq-category-list .zok-eq-teamline{margin:3px 0}.zok-eq-category-list .zok-eq-open{padding:6px 8px}.zok-eq-category-list .zok-eq-star{padding:6px 8px}
.zok-eq-page .zok-eq-filters{margin:5px 0 7px;gap:7px}.zok-eq-page .zok-eq-input-shell{margin-top:0}
.zok-eq-upcoming{margin:8px 0 12px}.zok-eq-upcoming>summary{list-style:none;cursor:pointer;text-align:center;border:1px solid #7597b0;border-radius:10px;background:#173b55;color:#fbc252;font-weight:800;padding:11px 6px}.zok-eq-upcoming>summary::-webkit-details-marker{display:none}.zok-eq-upcoming[open]>summary{border-color:#fbc252}.zok-eq-upcoming-list{padding-top:5px}

.zok-eq-dialog .zok-eq-head{flex:0 0 auto;justify-content:space-between;gap:8px;min-width:0;padding:4px 10px}
.zok-eq-dialog .zok-eq-head strong{font-size:clamp(15px,4.4vw,19px);line-height:1.15;overflow-wrap:anywhere}
.zok-eq-dialog .zok-eq-close{display:grid;place-items:center;flex:none;width:44px;height:44px;padding:0!important;color:#fbc252}
.zok-eq-dialog .zok-eq-close:focus-visible{outline:2px solid #fbc252;outline-offset:1px}
.zok-eq-dialog>.zok-eq-body{min-width:0;overscroll-behavior:contain}
body .zok-eq-dialog.zok-tournament-in-app-view[open]{background:#0d2b40}
body .zok-eq-dialog.zok-tournament-in-app-view>.zok-eq-body{padding:9px max(10px,env(safe-area-inset-right,0px)) 12px max(10px,env(safe-area-inset-left,0px))}

/* Llistat d'Equips: jerarquia llegible de 14 a 18 px a totes les amplades. */
#zok-equips-page .zok-eq-body{font-size:14px;line-height:1.35}
#zok-equips-page .zok-eq-quick-meta>.zok-eq-muted{font-size:14px;line-height:1.3}
#zok-equips-page .zok-eq-category-heading{font-size:18px;line-height:1.22}
#zok-equips-page .zok-eq-subcategory-heading{font-size:15px;line-height:1.25}
#zok-equips-page .zok-eq-open,#zok-equips-page .zok-eq-open>span:not(.zok-eq-crest){font-size:16px!important;line-height:1.25;white-space:normal;overflow-wrap:anywhere;min-width:0}
#zok-equips-page .zok-eq-teamhead strong{font-size:18px;line-height:1.25;min-width:0;overflow-wrap:anywhere}
#zok-equips-page .zok-eq-tabs button,#zok-equips-page .zok-eq-options button,#zok-equips-page .zok-eq-options .zok-eq-option-scopes,#zok-equips-page .zok-eq-filters label{font-size:14px!important}
#zok-equips-page .zok-eq-options .zok-eq-option-name{font-size:15px}
#zok-equips-page .zok-eq-quick{width:100%;max-width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;margin:7px 0}
#zok-equips-page .zok-eq-quick::-webkit-scrollbar{display:none}
#zok-equips-page .zok-eq-quick.zok-eq-dragging{scroll-snap-type:none}
#zok-equips-page .zok-eq-quick button .zok-eq-crest{width:clamp(20px,6.3vw,40px);height:clamp(20px,6.3vw,40px)}
#zok-equips-page .zok-eq-quick-meta{display:flex;align-items:center;justify-content:space-between;gap:4px;min-width:0}
#zok-equips-page .zok-eq-quick-meta>.zok-eq-muted{min-width:0}
#zok-equips-page .zok-eq-quick-rail{display:grid;grid-template-columns:minmax(0,1fr);align-items:center;width:100%;min-width:0}
#zok-equips-page .zok-eq-quick-rail.has-overflow{grid-template-columns:24px minmax(0,1fr) 24px;gap:3px}
#zok-equips-page .zok-eq-quick-arrow{display:grid;place-items:center;box-sizing:border-box;width:24px;height:30px;padding:0!important;color:#fbc252;background:#173950;border:1px solid #52738a;border-radius:7px;cursor:pointer}
#zok-equips-page .zok-eq-quick-arrow:disabled{visibility:hidden;pointer-events:none}

`;document.head.append(style);nav();new MutationObserver(nav).observe(document.body,{childList:true,subtree:true});window.addEventListener('zonaok:federacio-canvi',()=>{if(isOpen()&&cache)renderList()});document.addEventListener('click',e=>{if(!isOpen())return;const b=e.target.closest('.navbtn,.zok-home-top,.zok-brand-home,#refresh-home,.zok-header-actions [data-tab="home"]');if(b&&!b.closest('.zok-eq-nav')){if(b.id==='refresh-home'&&!window.ZonaOKAdminDevice?.allowed()){e.preventDefault();e.stopImmediatePropagation();cache=null;open();return}leave()}},true);if(new URLSearchParams(location.search).get('tab')==='equips')open()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();