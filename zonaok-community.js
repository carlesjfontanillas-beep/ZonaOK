(() => {
'use strict';
const endpoint='https://zonaok-community.carles-j-fontanillas.workers.dev/v1/matches';
const labels={start:'▶ Inici',first:'① Primera part',break:'Ⅱ Descans',second:'② Segona part',end:'■ Final',
 goal:'⚽ Gol',foul:'✋ Falta',direct:'➜ Falta directa',penalty:'◎ Penal',blue:'🟦 Targeta blava',red:'🟥 Targeta vermella'};
const phases=['start','first','break','second','end'];
const keyRe=/^(HC|HE|WS):\d{2,9}:\d{3,12}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const root='zonaok.community.editor.v1';
const make=(tag,text,klass)=>{const n=document.createElement(tag);if(klass)n.className=klass;if(text)n.textContent=text;return n;};
const norm=x=>String(x||'').trim().normalize('NFC').replace(/\s+/g,' ').toUpperCase();
const button=(text,action,klass)=>{const n=make('button',text,klass);n.type='button';n.onclick=action;return n;};
const ow=(obj,key)=>Object.hasOwn(obj??{},key);
const identity=x=>String(x??'').replace(/^(HC|HE|WS):/,'');
function keyFor(row,allowFinished=false){
 if(!row||row.friendly||row.isFriendly||(!allowFinished&&((row.homeScore!=null&&row.awayScore!=null&&!/EN JOC|DIRECTE|EN CURS/i.test(String(row.status||'')))||
   /FINAL|ACABAT|SUSP[EÈ]S|AJORNAT/i.test(String(row.status||'')))))return '';
 const scope=['HE','WS'].includes(row.federation)?row.federation:'HC';
 const league=identity(row.leagueId||row.league),match=identity(row.officialMatchId||row.matchId||row.id),id=scope+':'+league+':'+match;
 if(keyRe.test(id))return id;
 // Verified FECAPA fixture 149311: some public live rows omit federation IDs until the final.
 // Do not match on team names alone or carry this alias over to a rescheduled fixture.
 const group=norm(row.competition).normalize('NFD').replace(/\p{M}/gu,'');
 if(scope==='HC'&&String(row.iso).slice(0,10)==='2026-12-18'&&String(row.time).slice(0,5)==='19:00'&&group==='ALEVI PLATA 6'
  &&norm(row.home)==='FARNERS B'&&norm(row.away)==='CH FIGUERES B'
  &&(!/^\d+$/.test(league)||league==='4883')&&(!/^\d+$/.test(match)||match==='149311'))return 'HC:4883:149311';
 return '';
}
const madrile = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function nearKickoff(row,now=Date.now()){
  const kickoff=String(row.iso||'').slice(0,10)+' '+String(row.time||'').slice(0,5);
  if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(kickoff))return false;
  const midnightSafe=t=>madrile.format(new Date(t));
  return kickoff>=midnightSafe(now-3*3600e3)&&kickoff<=midnightSafe(now+2*60e3);
}
let listings=new Map(),loadedAt=0,inflight=null,dialog;
const mounted=new WeakMap(), latestOfficial=new Map(), personalPrefix='zonaok.official-notes.v1:';
const scores=new Map(),scorePoll=new Map();let scoreInflight=0;
function eligible(row){return !!row&&(row.federation||'HC')==='HC'&&!row.friendly&&!row.isFriendly&&!/NACIONAL CATALANA/.test(norm(row.competition));}
let buttonsScheduled=false;
function scheduleButtons(){if(buttonsScheduled)return;buttonsScheduled=true;queueMicrotask(()=>{buttonsScheduled=false;updateButtons();});}
const finalStatus=/FINAL|ACABAT|TERMINAT|FINISHED|FINALIZAD/;
const stoppedStatus=/AJORN|APLAZ|POSTPON|CANCEL|ANUL|SUSP|ABANDON/;
const inPlay=/EN JOC|EN JUEGO|EN DIRECTE|LIVE|PLAYING|IN PROGRESS|EN CURS|DESCANS|PRIMER TIEMPO|SEGUNDO TIEMPO/;
const officialRow=row=>window.ZonaOKLiveIncidents?.overlayScore?.(row)||row;
function officialNumbers(row){const r=officialRow(row);return Number.isInteger(r.homeScore)&&Number.isInteger(r.awayScore)?[r.homeScore,r.awayScore]:[null,null];}
function personalKey(row){
 if(!eligible(row)||!norm(row.home)||!norm(row.away)||norm(row.home)===norm(row.away))return '';
 const iso=String(row.iso||'').slice(0,10),time=String(row.time||'').slice(0,5),group=norm(row.competition);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||!/^\d\d:\d\d$/.test(time)||!group)return '';
 // Keep private notes on the same scheduled fixture when an official ID is added mid-match.
 return JSON.stringify([iso,time,group,norm(row.home),norm(row.away)]);
}
function isOfficialFinal(row){
 const r=officialRow(row),status=norm(r.status),live=window.ZonaOKMatchLiveLabel?.(r);
 if(finalStatus.test(status))return true;
 const scores=officialNumbers(r);
 return scores[0]!==null&&!inPlay.test(status)&&live!=='LIVE';
}
function localOpen(row,now=Date.now()){
 if(!personalKey(row)||!nearKickoff(row,now))return false;
 const r=officialRow(row),status=norm(r.status),live=window.ZonaOKMatchLiveLabel?.(r);
 if(stoppedStatus.test(status)||isOfficialFinal(r)||String(live).toUpperCase().includes('PENDENT'))return false;
 const kickoff=String(r.iso).slice(0,10)+' '+String(r.time).slice(0,5);
 if(kickoff>madrile.format(new Date(now)))return false;
 return live==='LIVE'||inPlay.test(status)||kickoff>=madrile.format(new Date(now-2*3600e3));
}
function rememberOfficial(row){
 const key=personalKey(row);if(!key)return;
 const view=officialRow(row),previous=latestOfficial.get(key);
 if(previous&&isOfficialFinal(previous)&&!isOfficialFinal(view))return;
 latestOfficial.delete(key);latestOfficial.set(key,view);
 if(latestOfficial.size>600)latestOfficial.delete(latestOfficial.keys().next().value);
}
function getShared(row){
 const key=keyFor(row),m=listings.get(key);
 return eligible(row)&&m&&Date.now()<m.close&&norm(row.home)===norm(m.home)&&norm(row.away)===norm(m.away)?m:null;
}
function acceptScore(id,feed){
 if(!listings.has(id)||feed?.source!=='community'||feed.matchId!==id||!Array.isArray(feed.events)||!Number.isInteger(feed.revision))return;
 const prev=scores.get(id);if(prev&&feed.revision<prev.revision)return;
 let home=0,away=0;const seen=new Set();
 for(const event of feed.events){
  if(event?.kind!=='goal'||!uuid.test(event.id)||seen.has(event.id))continue;
  if(event.side==='home'){home++;seen.add(event.id);}
  if(event.side==='away'){away++;seen.add(event.id);}
 }
 scores.set(id,{home,away,revision:feed.revision,hasGoals:seen.size>0});
 if((home||away||prev?.hasGoals)&&(home!==prev?.home||away!==prev?.away))
  window.dispatchEvent(new CustomEvent('zonaok:community-score',{detail:{id}}));
}
function pollScore(match){
 if(document.hidden||scoreInflight>=3||Date.now()-12000<(scorePoll.get(match.id)||0))return;
 scorePoll.set(match.id,Date.now());scoreInflight++;
 void call(match.id).then(feed=>acceptScore(match.id,feed)).catch(()=>{}).finally(()=>{scoreInflight--;});
}
function communityScore(row){
 if(!eligible(row)||!localOpen(row)||officialNumbers(row)[0]!==null)return null;
 const match=getShared(row),score=match&&scores.get(match.id);
 return score?.hasGoals?{home:score.home,away:score.away}:null;
}
function fixtureIdentity(row){
 const key=eligible(row)?keyFor(row,true):'';
 if(!key)return null;
 const [,leagueId,matchId]=key.split(':');return {key:leagueId+'|'+matchId,leagueId,matchId,url:''};
}
async function readPublic(row){
 const id=eligible(row)?keyFor(row,true):'';
 if(!id)return null;
 let feed;
 try{feed=await call(id);}catch(error){if(error.message==='404')return null;throw error;}
 if(feed?.source!=='community'||feed.matchId!==id||!Number.isInteger(feed.revision)||!Array.isArray(feed.events))throw Error('invalid community feed');
 const seen=new Set(),events=[];
 for(const x of feed.events.slice(0,400)){
  if(!x||!uuid.test(x.id)||seen.has(x.id)||!ow(labels,x.kind))continue;seen.add(x.id);
  const side=['home','away'].includes(x.side)?x.side:'',player=side&&ow(feed.rosters?.[side],x.playerId)?String(feed.rosters[side][x.playerId]).slice(0,140):'';
  events.push({label:labels[x.kind],side,minute:Number.isInteger(x.minute)&&x.minute>=0&&x.minute<=120?x.minute:null,player});
 }
 return {events,revision:feed.revision};
}
function openReader(row){
 if(!eligible(row))return;
 const official=window.ZonaOKActaLinks?.savedUrl?.(row)||'';
 window.ZonaOKActaFitxa?.open(row,official,'Incidències',{community:true});
}
function openPreferred(row){
 if(!localOpen(row))return;
 const shared=getShared(row);if(shared)open(row,shared.id);else openPersonal(row);
}
function makeOfficialNotes(row){
 const key=personalKey(row),storageKey=personalPrefix+key;
 const current=()=>latestOfficial.get(key)||row;
 function load(){
  const raw=localStorage.getItem(storageKey);
  const x=raw?JSON.parse(raw):null;
  if(x&&(!Array.isArray(x.events)||x.events.length>400))throw Error('No s’ha pogut llegir el registre privat d’aquest partit.');
  return {events:x?.events||[],revision:raw};
 }
 return {load,open:()=>localOpen(current()),score:()=>officialNumbers(current()),
  shared:()=>{const r=current(),m=getShared(r);if(m&&localOpen(r))open(r,m.id);},
  hasShared:()=>!!getShared(current()),
  save(events,expected){
   if(!localOpen(current()))throw Error('El partit ja no està en joc. No s’ha modificat cap dada de FECAPA.');
   if(load().revision!==expected)throw Error('S’han desat altres anotacions. Reobre l’editor abans de desar.');
   if(events.length)localStorage.setItem(storageKey,JSON.stringify({events,updatedAt:Date.now()}));else localStorage.removeItem(storageKey);
  }};
}
function openPersonal(row){
 const key=personalKey(row),current=latestOfficial.get(key)||row;
 if(!localOpen(current)||typeof window.ZonaOKOfficialIncidentEditor!=='function')return;
 const [homeScore,awayScore]=officialNumbers(current);
 const sides=k=>({scope:'HC',name:current[k],category:current.competition,leagueId:identity(current.leagueId||current.league),teamId:String(current[k+'TeamId']||'')});
 void window.ZonaOKOfficialIncidentEditor({id:key,visibility:'official',date:current.iso,time:current.time,category:current.competition,
  home:sides('home'),away:sides('away'),homeScore,awayScore},makeOfficialNotes(current));
}
function updateButtons(){
 for(const n of document.querySelectorAll('.zok-community-trigger,.zok-community-edit')){
  const row=mounted.get(n),key=personalKey(row),current=key?latestOfficial.get(key)||row:row;
  const local=key&&localOpen(current)&&typeof window.ZonaOKOfficialIncidentEditor==='function';
  const shared=current&&localOpen(current)&&getShared(current);
  const edit=n.classList.contains('zok-community-edit');
  n.hidden=!current||!(edit?(local||shared):(localOpen(current)&&window.ZonaOKActaFitxa?.open));
  n.title=edit?(shared?'Edita les incidències dels usuaris':'Edita les notes privades del partit'):'Consulta l’acta i les incidències del partit';
  n.setAttribute('aria-label',n.title);
  if(!edit&&shared&&officialNumbers(current)[0]===null)pollScore(shared);
  n.style.setProperty('display',n.hidden?'none':'',n.hidden?'important':'');
 }
}
async function call(id,entry,editor){
 const init={cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(7000)};
 if(entry)Object.assign(init,{method:'POST',headers:{'Content-Type':'application/json','X-ZonaOK-Editor':editor},body:JSON.stringify(entry)});
 const res=await fetch(endpoint+(id?'/'+encodeURIComponent(id):''),init);
 if(!res.ok)throw Error(String(res.status));return res.json();
}
function discover(){
 if(inflight||document.hidden||Date.now()-loadedAt<30000)return inflight;
 inflight=call('').then(data=>{
   listings=new Map((Array.isArray(data.matches)?data.matches:[]).filter(x=>keyRe.test(x.id)&&Number.isFinite(x.close)).map(x=>[x.id,x]));
  for(const id of scores.keys())if(!listings.has(id)){const prev=scores.get(id);scores.delete(id);scorePoll.delete(id);if(prev?.hasGoals)window.dispatchEvent(new CustomEvent('zonaok:community-score',{detail:{id}}));}
 }).catch(()=>{}).finally(()=>{loadedAt=Date.now();inflight=null;updateButtons();});
 return inflight;
}
function attach(container,row){
 if(!container||!eligible(row))return;
 const personal=personalKey(row),id=keyFor(row);
 if(!personal)return;
 if(personal){
  const kickoff=String(row.iso).slice(0,10)+' '+String(row.time).slice(0,5);
  if(kickoff<madrile.format(new Date(Date.now()-3*3600e3))||kickoff>madrile.format(new Date(Date.now()+24*3600e3)))return;
  rememberOfficial(row);
 }
 if(!personal)return;
 const existing=Array.from(container.children).filter(n=>n.classList.contains('zok-community-trigger')||n.classList.contains('zok-community-edit'));
 if(existing.length){for(const node of existing)mounted.set(node,row);scheduleButtons();return;}
 function makeControl(label,mode,action){
  const n=button(label,()=>{const r=mounted.get(n)||row;action(latestOfficial.get(personalKey(r))||r);},'light '+mode);
  n.hidden=true;n.style.setProperty('display','none','important');n.dataset.id=id;n.setAttribute('aria-haspopup','dialog');mounted.set(n,row);return n;
 }
 const acta=makeControl('Acta','zok-community-trigger',openReader);
 const pencil=makeControl('','zok-community-edit',openPreferred);
 pencil.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 16 11-11 4 4L8 20H4zM13 7l4 4"/></svg>';
 container.append(acta,pencil);scheduleButtons();if(id&&nearKickoff(row))void discover();
}
function style(){
 if(document.getElementById('zok-community-style'))return;
 const s=make('style');s.id='zok-community-style';s.textContent='.zok-community-trigger[hidden]{display:none!important}.zok-community-trigger:not([hidden]){background:#08743a!important;color:#fff!important;border-color:#08743a!important;font-weight:850}.zok-community-dialog .user-notes{color:#ffdc91;font-weight:750}.zok-community-dialog .zok-community-official{color:#c3d9e8}.zok-community-dialog{width:min(94vw,560px);max-height:88dvh;overflow:auto;background:#102842;color:#fff;border:1px solid #395e7b;border-radius:16px;padding:14px}.zok-community-dialog::backdrop{background:#021020ba}.zok-community-dialog h2{color:#fbc252;margin:4px 0}.zok-community-dialog button,.zok-community-dialog select,.zok-community-dialog input{min-height:44px;font:inherit;border:1px solid #5e87a1;border-radius:8px;color:#fff;background:#1f4865;padding:6px;max-width:100%}.zok-community-dialog button[aria-pressed=true]{background:#8ad6f8;color:#11243c}.zok-community-dialog button:disabled{opacity:.55}.zok-community-dialog .tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:6px 0}.zok-community-dialog .row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.zok-community-dialog [role=status]{min-height:1.6em}.zok-community-dialog li{margin:4px 0}.zok-community-dialog li button{margin-left:8px}';
 document.head.append(s);
}
function getEditor(){
 try{
  let id=localStorage.getItem(root)||'';if(!/^[a-f0-9]{64}$/.test(id)){
    id=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem(root,id);
  }
  return id;
 }catch(_){return '';}
}
function open(row,id){
 const m=listings.get(id);if(!m||Date.now()>=m.close)return;
 style();if(dialog?.open)dialog.close();
 const d=make('dialog','', 'zok-community-dialog');dialog=d;d.setAttribute('aria-label','Edita les incidències comunitàries');
 const messages=make('p','Carregant les incidències…');messages.setAttribute('role','status');
 const info=make('p','Anotacions dels usuaris · No són dades oficials de FECAPA.','user-notes');
 const official=make('p','Marcador oficial FECAPA · —','zok-community-official'),score=make('h3','—'),teamBar=make('div','','row'),form=make('div','','row'),tiles=make('div','','tiles');
 const minute=make('input');minute.type='number';minute.min='0';minute.max='120';minute.placeholder='Minut';minute.setAttribute('aria-label','Minut opcional');
 const person=make('select');person.setAttribute('aria-label','Jugador opcional');
 const history=make('ol');history.setAttribute('aria-label','Incidències anotades pels usuaris');
 const editor=getEditor(),ownershipKey=root+'.'+id;
 let own=new Set();try{const saved=JSON.parse(localStorage.getItem(ownershipKey)||'[]');if(Array.isArray(saved))own=new Set(saved.filter(x=>typeof x==='string'&&uuid.test(x)));}catch(_){}
 const saveOwn=()=>{try{localStorage.setItem(ownershipKey,JSON.stringify([...own]));}catch(_){}};
 let snapshot=null,side='',busy=false,reading=false;const team={};
 const current=()=>latestOfficial.get(personalKey(row))||row;
 const privateNotes=()=>{try{return makeOfficialNotes(current()).load().events.filter(e=>['goal','foul','direct','penalty','blue','red'].includes(e?.kind)&&['home','away'].includes(e.team)&& (e.minute==null||Number.isInteger(e.minute)&&e.minute>=0&&e.minute<=120));}catch(_){return [];}};
 const privateButton=button('Notes privades',()=>{d.close();openPersonal(current());});
 const shareNotes=button('Comparteix notes privades',()=>void publishPrivate());shareNotes.disabled=true;
 async function noteId(e,i){
  const hex=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([editor,id,i,e.kind,e.team,e.minute??null]))))].slice(0,16).map(n=>n.toString(16).padStart(2,'0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);
 }
 async function publishPrivate(){
  const notes=privateNotes().slice(0,40);
  if(busy||!snapshot?.writable||!editor||!notes.length||!localOpen(current()))return;
  if(!confirm('Compartir '+notes.length+' anotacions d’aquest partit amb els usuaris de ZonaOK? No es copiaran noms ni fases.'))return;
  busy=true;shareNotes.disabled=true;messages.textContent='Compartint…';let sent=0;
  try{
   for(let i=0;i<notes.length;i++){
    if(!d.open||!localOpen(current())||!snapshot?.writable)break;
    const e=notes[i],requestId=await noteId(e,i);
    if(snapshot.events.some(x=>x.id===requestId))continue;
    const data=await call(id,{op:'add',requestId,kind:e.kind,side:e.team,minute:e.minute??null,playerId:null},editor);
    own.add(requestId);saveOwn();sent++;if(d.open)draw(data);
   }
   if(d.open)messages.textContent=sent?sent+' anotacions compartides.':'No hi ha anotacions noves per compartir.';
  }catch(_){if(d.open)messages.textContent=sent+' anotacions compartides. Torna-ho a provar per continuar sense duplicar-les.';}
  finally{busy=false;if(d.open)shareNotes.disabled=!snapshot?.writable||!privateNotes().length;}
 }
 const teamLabel=x=>x==='home'?m.home:m.away;
 for(const x of ['home','away']){
  team[x]=button(teamLabel(x),()=>{side=x;for(const k of Object.keys(team))team[k].setAttribute('aria-pressed',String(k===x));drawRoster(true);});
  team[x].setAttribute('aria-pressed','false');teamBar.append(team[x]);
 }
 function drawRoster(reset){
  const was=reset?'':person.value;
  person.replaceChildren(new Option('Sense jugador',''));
  for(const [id,label] of Object.entries(snapshot?.rosters?.[side]||{}))person.add(new Option(String(label),id));
  person.value=was;if(person.selectedIndex<0)person.selectedIndex=0;
 }
 function draw(feed){
  if(!d.open||feed.source!=='community'||feed.matchId!==id||!Array.isArray(feed.events)||!Number.isInteger(feed.revision))throw Error('wrong');
  if(snapshot&&feed.revision<snapshot.revision)return;
  snapshot={...feed,events:feed.events.filter(e=>e&&ow(labels,e.kind)&&uuid.test(e.id))};
  acceptScore(id,feed);shareNotes.disabled=busy||!feed.writable||!editor||!privateNotes().length;
  const eventList=snapshot.events;
  const phase=eventList.findLast(e=>phases.includes(e.kind))?.kind;
  const tally=x=>eventList.filter(e=>e.kind==='goal'&&e.side===x).length;
  const officialMatch=latestOfficial.get(personalKey(row))||row,[homeScore,awayScore]=officialNumbers(officialMatch);
  official.textContent='Marcador oficial FECAPA · '+(homeScore===null?'—':homeScore+' – '+awayScore);
  const hasGoals=tally('home')+tally('away')>0;
  score.textContent='Marcador provisional · '+(phase?labels[phase]+' · ':'')+(phase||hasGoals?tally('home')+' – '+tally('away'):'—');
  drawRoster(false);
  for(const b of tiles.children)b.disabled=!feed.writable||!editor;
  history.replaceChildren(...eventList.toReversed().map(e=>{
   const player=e.side&&ow(feed.rosters?.[e.side],e.playerId)?feed.rosters[e.side][e.playerId]:'';
   const li=make('li',[Number.isInteger(e.minute)?e.minute+'′':'',labels[e.kind],e.side?teamLabel(e.side):'',player].filter(Boolean).join(' · '));
   if(feed.writable&&own.has(e.id))li.append(button('Elimina',()=>{if(confirm('Vols eliminar aquesta incidència?'))void change({op:'remove',eventId:e.id,requestId:crypto.randomUUID()});}));
   return li;
  }));
 }
 async function refresh(){
  if(!d.open||busy||reading)return;reading=true;
  try{const first=!snapshot;const data=await call(id);if(!d.open)return;draw(data);if(first)messages.textContent=data.writable?'':'El partit és només de lectura.';}
  catch(_){if(d.open)messages.textContent='No s’han pogut actualitzar les incidències.';}
  finally{reading=false;}
 }
 async function change(intent){
  if(busy||!snapshot?.writable||!editor||!localOpen(current()))return;busy=true;messages.textContent='Desant…';
  try{
   const data=await call(id,intent,editor);acceptScore(id,data);
   if(intent.op==='add')own.add(intent.requestId);else own.delete(intent.eventId);saveOwn();
   if(d.open){draw(data);messages.textContent=intent.op==='add'?'Incidència compartida.':'Incidència eliminada.';if(intent.op==='add')person.value='';}
  } catch(e){if(d.open)messages.textContent=e.message==='429'?'Massa canvis seguits. Espera un moment.':e.message==='409'?'Ja no es poden desar canvis.':'No s’ha pogut confirmar el canvi. Comprova l’historial.';}
  finally{busy=false;}
 }
 function add(kind){
  if(!phases.includes(kind)&&!side){messages.textContent='Tria primer un equip.';team.home.focus();return;}
  if(minute.validity.badInput||minute.value!==''&&!minute.validity.valid){messages.textContent='Indica un minut vàlid.';return;}
  if(kind==='end'&&!confirm('Marcar el final provisional?'))return;
  void change({op:'add',requestId:crypto.randomUUID(),kind,side:phases.includes(kind)?null:side,
    minute:minute.value===''?null:Number(minute.value),playerId:phases.includes(kind)?null:person.value||null});
 }
 for(const [k,v] of Object.entries(labels)){const b=button(v,()=>add(k));b.disabled=true;tiles.append(b);}
 form.append(minute,person);
 d.append(button('Tanca',()=>d.close()),make('h2',m.home+' – '+m.away),info,official,score,teamBar,form,tiles,messages,make('h3','Incidències · Anotacions dels usuaris'),history,privateButton,shareNotes);
 document.body.append(d);d.showModal();void refresh();const loop=setInterval(refresh,5000);
 d.addEventListener('close',()=>{clearInterval(loop);d.remove();if(dialog===d)dialog=null;},{once:true});
}
window.ZonaOKCommunity={attach,communityScore,eligible,fixtureIdentity,readPublic,refresh:row=>{rememberOfficial(row);scheduleButtons();}};
setInterval(()=>{if(!document.hidden&&document.querySelector('.zok-community-trigger')){updateButtons();void discover();}},6000);
})();
