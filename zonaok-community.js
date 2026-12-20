(() => {
'use strict';
const endpoint='https://zonaok-community.carles-j-fontanillas.workers.dev/v1/matches';
const labels={start:'▶ Inici',first:'① Primera part',break:'Ⅱ Descans',second:'② Segona part',end:'■ Final',
 goal:'⚽ Gol',foul:'✋ Falta',direct:'➜ Falta directa',penalty:'◎ Penal',blue:'🟦 Targeta blava',red:'🟥 Targeta vermella'};
const phases=['start','first','break','second','end'];
const automaticRe=/^HC:A:\d{8}:[a-f0-9]{32}$/;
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
 // An explicitly enabled public fixture can provide missing IDs when both teams
 // and the exact scheduled local kickoff match; never override a known ID.
 if(scope==='HC'){
  const kickoff=String(row.iso||'').slice(0,10)+' '+String(row.time||'').slice(0,5);
  const same=[...listings.values()].filter(item=>{
   const [fed,l,m]=item.id.split(':');
   if(automaticRe.test(item.id))return false;
   return fed==='HC'&&(!/^\d+$/.test(league)||league===l)&&(!/^\d+$/.test(match)||match===m)&&
     kickoff===madrile.format(new Date(item.open))&&norm(row.home)===norm(item.home)&&norm(row.away)===norm(item.away);
  });
  // Unlabelled double bookings must not resolve to an arbitrary match.
  if(same.length===1)return same[0].id;
 }
 return '';
}
const madrile = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function nearKickoff(row,now=Date.now()){
  const kickoff=String(row.iso||'').slice(0,10)+' '+String(row.time||'').slice(0,5);
  if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(kickoff))return false;
  const midnightSafe=t=>madrile.format(new Date(t));
  return kickoff>=midnightSafe(now-3*3600e3)&&kickoff<=midnightSafe(now+2*60e3);
}
let listings=new Map(),loadedAt=0,inflight=null;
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
 if(!eligible(row)||!localOpen(row))return null;
 const n=Date.now(),sameTeams=m=>norm(row.home)===norm(m.home)&&norm(row.away)===norm(m.away);
 const direct=listings.get(keyFor(row));
 if(direct&&n<direct.close&&sameTeams(direct))return direct;
 const kick=String(row.iso||'').slice(0,10)+' '+String(row.time||'').slice(0,5);
 const matches=[...listings.values()].filter(m=>automaticRe.test(m.id)&&n>=m.open&&n<m.close&&
   kick===madrile.format(new Date(m.open))&&norm(row.competition)===norm(m.competition)&&sameTeams(m));
 return matches.length===1?matches[0]:null;
}
function summarizeEvents(events,shared){
 const totals={home:0,away:0,homeFouls:0,awayFouls:0,hasEvents:false,phase:''};const seen=new Set();
 for(const event of events){
  if(!event)continue;
  const kind=event.kind,side=shared?event.side:event.team;
  const phase=phases.includes(kind)||(!shared&&kind==='final');
  if(!phase&&(!['goal','foul','direct','penalty','blue','red'].includes(kind)||!['home','away'].includes(side)))continue;
  if(shared){if(!uuid.test(event.id)||seen.has(event.id))continue;seen.add(event.id);}
  totals.hasEvents=true;
  if(phase)totals.phase=kind==='final'?'end':kind;
  if(kind==='goal')totals[side]++;
  if(kind==='foul')totals[side+'Fouls']++;
 }
 return totals;
}
function acceptScore(id,feed){
 if(!listings.has(id)||feed?.source!=='community'||feed.matchId!==id||!Array.isArray(feed.events)||!Number.isInteger(feed.revision))return;
 const prev=scores.get(id);if(prev&&feed.revision<prev.revision)return;
 const next=summarizeEvents(feed.events,true);
 scores.set(id,{...next,revision:feed.revision});
 if((next.hasEvents||prev?.hasEvents)&&['home','away','homeFouls','awayFouls','hasEvents','phase'].some(k=>next[k]!==prev?.[k]))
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
 if(score?.hasEvents)return {...score,shared:true};
 try{
  const local=summarizeEvents(makeOfficialNotes(row).load().events,false);
  return local.hasEvents?{...local,shared:false}:null;
 }catch(_){return null;}
}
function fixtureIdentity(row){
 const key=eligible(row)?keyFor(row,true):'';
 if(!key)return null;
 const [,leagueId,matchId]=key.split(':');return {key:leagueId+'|'+matchId,leagueId,matchId,url:''};
}
async function automaticArchiveId(row){
 if(!eligible(row))return '';
 const iso=String(row.iso||'').slice(0,10),time=String(row.time||'').slice(0,5),labels=[row.home,row.away,row.competition].map(norm);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||!/^\d{2}:\d{2}$/.test(time)||labels.some(l=>!l)||labels[0]===labels[1])return '';
 const bytes=new TextEncoder().encode(JSON.stringify([iso,time,...labels]));
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).slice(0,16), b=>b.toString(16).padStart(2,'0')).join('');
 return 'HC:A:'+iso.replace(/-/g,'')+':'+hash;
}
async function readPublic(row){
 if(!eligible(row))return null;
 const primary=getShared(row)?.id||keyFor(row,true);
 let id=primary,feed;
 try{if(id)feed=await call(id);}catch(error){if(error.message!=='404')throw error;}
 if(!feed){
  id=await automaticArchiveId(row);
  if(!id||id===primary)return null;
  try{feed=await call(id);}catch(error){if(error.message==='404')return null;throw error;}
 }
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
 openPersonal(row,getShared(row));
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
  save(events,expected){
   if(!localOpen(current()))throw Error('El partit ja no està en joc. No s’ha modificat cap dada de FECAPA.');
   if(load().revision!==expected)throw Error('S’han desat altres anotacions. Reobre l’editor abans de desar.');
   if(events.length)localStorage.setItem(storageKey,JSON.stringify({events,updatedAt:Date.now()}));else localStorage.removeItem(storageKey);
   window.dispatchEvent(new CustomEvent('zonaok:community-score'));
  }};
}
function openPersonal(row,shared=null){
 const key=personalKey(row),current=latestOfficial.get(key)||row;
 if(!localOpen(current)||typeof window.ZonaOKOfficialIncidentEditor!=='function')return;
 const [homeScore,awayScore]=officialNumbers(current);
 const sides=k=>({scope:'HC',name:current[k],category:current.competition,leagueId:fixtureIdentity(current)?.leagueId||identity(current.leagueId||current.league),teamId:String(current[k+'TeamId']||'')});
 void window.ZonaOKOfficialIncidentEditor({id:key,visibility:'official',date:String(current.iso).slice(0,10),time:String(current.time).slice(0,5),category:current.competition,
  home:sides('home'),away:sides('away'),homeScore,awayScore},shared?makeSharedNotes(current,shared):makeOfficialNotes(current));
}
function updateButtons(){
 for(const n of document.querySelectorAll('.zok-community-trigger,.zok-community-edit')){
  const row=mounted.get(n),key=personalKey(row),current=key?latestOfficial.get(key)||row:row;
  const local=key&&localOpen(current)&&typeof window.ZonaOKOfficialIncidentEditor==='function';
  const shared=current&&localOpen(current)&&getShared(current);
  const edit=n.classList.contains('zok-community-edit');
  n.hidden=!current||!(edit?local:(localOpen(current)&&window.ZonaOKActaFitxa?.open));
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
   listings=new Map((Array.isArray(data.matches)?data.matches:[]).filter(x=>(keyRe.test(x.id)||automaticRe.test(x.id))&&Number.isFinite(x.open)&&Number.isFinite(x.close)).map(x=>[x.id,x]));
  for(const id of scores.keys())if(!listings.has(id)){const prev=scores.get(id);scores.delete(id);scorePoll.delete(id);if(prev?.hasEvents)window.dispatchEvent(new CustomEvent('zonaok:community-score',{detail:{id}}));}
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
 const s=make('style');s.id='zok-community-style';s.textContent='.zok-community-trigger[hidden]{display:none!important}.zok-community-trigger:not([hidden]){background:#08743a!important;color:#fff!important;border-color:#08743a!important;font-weight:850}';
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
function makeSharedNotes(row,match){
 const id=match.id,editor=getEditor(),ownershipKey=root+'.'+id,priv=makeOfficialNotes(row);
 let snapshot=null,own=new Set(),pending=new WeakMap(),removals=new Map(),localCredits={};
 const creditKey=ownershipKey+'.private-players';
 try{const saved=JSON.parse(localStorage.getItem(creditKey)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))localCredits=saved;}catch(_){}
 const saveCredits=()=>{try{localStorage.setItem(creditKey,JSON.stringify(localCredits));}catch(_){}};
 try{const saved=JSON.parse(localStorage.getItem(ownershipKey)||'[]');if(Array.isArray(saved))own=new Set(saved.filter(x=>typeof x==='string'&&uuid.test(x)));}catch(_){}
 const keep=()=>{try{localStorage.setItem(ownershipKey,JSON.stringify([...own]));}catch(_){}};
 const open=()=>!!editor&&!!snapshot?.writable&&priv.open()&&getShared(latestOfficial.get(personalKey(row))||row)?.id===id;
 function validate(feed){
  if(feed?.source!=='community'||feed.matchId!==id||!Number.isInteger(feed.revision)||!Array.isArray(feed.events))throw Error('No s’han pogut llegir les incidències compartides.');
  acceptScore(id,feed);snapshot=feed;return feed;
 }
 const canPublish=e=>['goal','foul','direct','penalty','blue','red'].includes(e?.kind)&&['home','away'].includes(e.team)&& (e.minute==null||Number.isInteger(e.minute)&&e.minute>=0&&e.minute<=120);
 const privateNotes=()=>{try{return priv.load().events.filter(canPublish).slice(0,40);}catch(_){return [];}};
 async function send(intent){
  if(!open())throw Error('Ja no es poden desar incidències en aquest partit.');
  const result=validate(await call(id,intent,editor));
  if(intent.op==='add')own.add(intent.requestId);else{own.delete(intent.eventId);delete localCredits[intent.eventId];saveCredits();}
  keep();return result;
 }
 return {isShared:true,open,score:priv.score,canRemove:event=>!event.sharedId||own.has(event.sharedId),
  roster:side=>Object.values(snapshot?.rosters?.[side]||{}).map(name=>({name})),
  async load(){
   const feed=validate(await call(id)),seen=new Set();
   const events=[];
   for(const e of feed.events){
    if(!e||!uuid.test(e.id)||seen.has(e.id)||!ow(labels,e.kind))continue;
    seen.add(e.id);
    const minute=Number.isInteger(e.minute)&&e.minute>=0&&e.minute<=120?e.minute:null;
    if(phases.includes(e.kind))events.push({team:null,kind:e.kind==='end'?'final':e.kind,minute:minute??0,at:0,sharedId:e.id,displayMinute:minute});
    else if(['home','away'].includes(e.side))events.push({team:e.side,kind:e.kind,minute,player:ow(feed.rosters?.[e.side],e.playerId)?String(feed.rosters[e.side][e.playerId]):String(localCredits[e.id]||'').slice(0,80),sharedId:e.id});
   }
   return {events,revision:feed.revision};
  },
  async save(events,baseline){
   if(!open())throw Error('Ja no es poden desar incidències en aquest partit.');
   const ids=new Set(events.map(e=>e.sharedId).filter(Boolean));
   const added=events.filter(e=>!e.sharedId);
   if(added.some(e=>e.minute!=null&&(!Number.isInteger(e.minute)||e.minute<0||e.minute>120)))throw Error('Indica un minut entre 0 i 120.');
   for(const e of baseline){
    if(!e.sharedId||ids.has(e.sharedId)||!own.has(e.sharedId))continue;
    if(!removals.has(e.sharedId))removals.set(e.sharedId,crypto.randomUUID());
    await send({op:'remove',eventId:e.sharedId,requestId:removals.get(e.sharedId)});
   }
   for(const event of added){
    const kind=event.kind==='final'?'end':event.kind,phase=phases.includes(kind);
    if(!phase&&!canPublish(event))throw Error('Aquesta incidència no es pot compartir.');
    if(!pending.has(event))pending.set(event,crypto.randomUUID());
    const names=Object.entries(snapshot?.rosters?.[event.team]||{}).filter(([,name])=>name===event.player);
    const requestId=pending.get(event),playerId=!phase&&names.length===1?names[0][0]:null;
    await send({op:'add',requestId,kind,side:phase?null:event.team,minute:event.minute,playerId});
    if(!phase&&!playerId&&event.player){localCredits[requestId]=event.player.slice(0,80);saveCredits();}
   }
  },
  privateCount:()=>privateNotes().length,
  async publishPrivate(){
   const notes=privateNotes();
   if(!notes.length||!open()||!confirm('Compartir '+notes.length+' anotacions d’aquest partit amb els usuaris de ZonaOK? No es copiaran noms ni fases.'))return null;
   let sent=0;
   for(let index=0;index<notes.length;index++){
    const e=notes[index];
    const hex=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([editor,id,index,e.kind,e.team,e.minute??null]))))].map(n=>n.toString(16).padStart(2,'0')).join('');
    const requestId=hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);
    if(snapshot.events.some(x=>x.id===requestId))continue;
    await send({op:'add',requestId,kind:e.kind,side:e.team,minute:e.minute??null,playerId:null});sent++;
   }
   return sent;
  }};
}
window.ZonaOKCommunity={attach,communityScore,eligible,fixtureIdentity,readPublic,refresh:row=>{rememberOfficial(row);scheduleButtons();}};
setInterval(()=>{if(!document.hidden&&document.querySelector('.zok-community-trigger')){updateButtons();void discover();}},6000);
})();
