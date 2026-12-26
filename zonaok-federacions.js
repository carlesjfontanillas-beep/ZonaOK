/* ZonaOK · HC/HE: lectures independents i selecció pública. Les fonts originals no es modifiquen. */
(()=>{
'use strict';
const KEY='ZONAOK_FEDERACIO_V1',choices=[['all','Totes','Totes les competicions'],['cat','HC','Hoquei català'],['esp','HE','Hoquei estatal'],['ws','WS','World Skate Europe']];
const valid=v=>choices.some(c=>c[0]===v);
function read(){try{const v=localStorage.getItem(KEY)||localStorage.getItem('ZONAOK_FEDERACIO_ADMIN_V1');return valid(v)?v:'all'}catch{return 'all'}}
let current=read(),bar=null,notice=null;
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]+/gi,' ').trim().toUpperCase();
const isState=v=>/^(?:OK\s*LIGA|IBERDROLA|COPA (?:DEL REY|DE LA REINA|DEL REI|DE LA REINA)|SUPER\s*COPA (?:DE ESPANA|D ESPANYA)|CAMPEONATO DE ESPANA|CAMPIONAT D ESPANYA|LIGA ESTATAL|LLIGA ESTATAL)(?: |$)/.test(norm(v));
const pausedIds=new Set(['3571','3572','3573']);
const pausedNames=/\bOK LIGA (?:PLATA FEMENINA|BRONCE MASCULINA (?:NORTE|SUR))\b/;
const hiddenCompetition=r=>typeof r==='string'?pausedIds.has(r.replace(/^HE:/,''))||pausedNames.test(norm(r)):!!r&&([r.leagueId,r.league,r.groupId].some(v=>pausedIds.has(String(v||'').replace(/^HE:/,'').split(':')[0]))||[r.competition,r.category,r.name,r.groupName,r.leagueName].some(v=>pausedNames.test(norm(v))));
const filterPacket=p=>({...p,...(Array.isArray(p.rows)?{rows:p.rows.filter(r=>!hiddenCompetition(r))}:{}),...(Array.isArray(p.finalsSenseId)?{finalsSenseId:p.finalsSenseId.filter(r=>!hiddenCompetition(r))}:{}),...(p.competitions?{competitions:Object.fromEntries(Object.entries(p.competitions).filter(([id,g])=>!hiddenCompetition(g)&&!hiddenCompetition(id.split(':')[0])))}:{})});
const clean=v=>String(v??'').replace(/RFEP/gi,'HE');
const he=r=>r?.federation==='HE';
const ws=r=>r?.federation==='WS'||r?.source==='WSE';
const isCat=r=>!ws(r)&&!he(r)&&!isState(r?.competition||r?.name||r?.category);
const allowRow=(r,mode=current)=>!hiddenCompetition(r)&&(mode==='ws'?ws(r):mode==='esp'?he(r):mode==='cat'?isCat(r):ws(r)||he(r)||isCat(r));
const isWSName=v=>/^WSE (?:CHAMPIONS LEAGUE|CUP)\b/i.test(String(v||'').trim());
function teamAllowed(id,mode=current){const cat=String(id).split('|').slice(2).join(' '),europe=isWSName(cat)||/^WS[:|]/i.test(String(id));return mode==='all'||(mode==='ws'?europe:europe?false:mode==='esp'?isState(cat):!isState(cat));}
function clubAllowed(name,mode=current,raw=[]){if(mode==='all')return true;const n=norm(name);const match=t=>{const k=norm(t);return k&&(k===n||k.startsWith(n+' ')||n.startsWith(k+' ')||(/^(?:BARCA|FC BARCELONA)$/.test(n)&&/^(?:BAR|BARCA|FC BARCELONA)(?: |$)/.test(k))||(/^(?:CP )?SANT CELONI$/.test(n)&&/^CPSC(?:[AB]| [AB])?$/.test(k)))};if(mode==='ws')return wsRows().some(r=>match(r.home)||match(r.away));if(mode==='esp'){const p=cache.get('classificacions');return Object.values(p?.competitions||{}).some(g=>g.standings.some(r=>match(r.team)))||(cache.get('agenda')?.rows||[]).some(r=>match(r.home)||match(r.away));}return !raw.length||raw.some(r=>isCat(r)&&(match(r.home)||match(r.away)));}
const cache=new Map(),pending=new Map(),failures=new Set();
const kinds=['agenda','classificacions','jugadors-parcial','actes-parcials','actes','clubs','resultats','directe'];
const stamp=p=>p?.capturedAt||p?.reconciledAt||'';
function fixtureRows(p){
 const seen=new Set(),out=[];
 for(const raw of p.rows||[]){
  if(hiddenCompetition(raw))continue;
  if(!raw||raw.scheduleConfirmed===false||!/^\d{4}-\d{2}-\d{2}$/.test(raw.iso)||!raw.home||!raw.away||!raw.competition||!isState(raw.competition))continue;
  const time=/^\d{1,2}:\d{2}$/.test(String(raw.time))?String(raw.time).padStart(5,'0'):'';
  const id=raw.matchId?'HE:'+raw.matchId:'',league=raw.leagueId?'HE:'+raw.leagueId:'';
  const key=id?league+'|'+id:[raw.iso,time,norm(raw.competition),norm(raw.home),norm(raw.away)].join('|');
  if(seen.has(key))continue;seen.add(key);
  const score=v=>v==null||v===''||!Number.isInteger(Number(v))||Number(v)<0?null:Number(v);
  out.push({...raw,federation:'HE',source:'HE',competition:clean(raw.competition),home:clean(raw.home),away:clean(raw.away),time,officialMatchId:String(raw.matchId||''),matchId:id,id,leagueId:league,league,actaUrl:'',capturedAt:stamp(p),scoreSource:'HE',homeScore:score(raw.homeScore),awayScore:score(raw.awayScore),status:/^(?:FINAL|FINALIZADO|FINALITZAT|AJORNAT|APLAZADO|CANCELADO|SUSPENDIDO|EN JOC|EN DIRECTE|LIVE|IN PROGRESS|PLAYING|DESCANS|PRIMERA PART|SEGONA PART|EN JUEGO|EN CURSO|DESCANSO|PRIMER TIEMPO|SEGUNDO TIEMPO)$/i.test(String(raw.status))?String(raw.status):''});
 }
 return out;
}
function pendingFixtureRows(p){
 const seen=new Set(),out=[];
 for(const raw of p.rows||[]){
  if(hiddenCompetition(raw))continue;
  if(!raw||raw.scheduleConfirmed!==false||!raw.home||!raw.away||!raw.competition||!isState(raw.competition))continue;
  const key=[raw.leagueId,norm(raw.home),norm(raw.away)].join('|');
  if(seen.has(key))continue;seen.add(key);
  out.push({round:String(raw.round||''),home:clean(raw.home),away:clean(raw.away),iso:/^\d{4}-\d{2}-\d{2}$/.test(raw.iso)?raw.iso:''});
 }
 return out.sort((a,b)=>Number(a.round)-Number(b.round)||a.home.localeCompare(b.home,'ca'));
}
function standingsPacket(p){
 const entries={};
 for(const [id,g] of Object.entries(p.competitions||{})){
  if(hiddenCompetition(g)||!Array.isArray(g?.standings)||!g.standings.length||!isState(g.name))continue;
  const name=clean(g.name),league='HE:'+String(g.leagueId||id.split(':')[0]);
  entries['HE:'+id]={...g,federation:'HE',leagueId:league,name,competition:name,category:name,standingsAt:g.standingsAt||stamp(p),standings:g.standings.map(r=>({...r,team:clean(r.team)}))};
 }
 return {...p,source:'HE',competitions:entries};
}
// Live HE JSON is already public on GitHub. Read it directly to avoid waiting
// for the next Pages build; use the existing Pages copy if unavailable.
const liveKind=k=>k==='directe'||k==='resultats';
const actaKind=k=>k==='actes-parcials'||k==='actes';
const sourceStamp=p=>Math.max(0,...[p?.capturedAt,p?.reconciledAt,p?.finalsSenseIdCapturedAt].map(v=>Date.parse(v)).filter(Number.isFinite));
async function fetchHE(kind){
 const local=new URL('esp/'+kind+'.json',document.baseURI);
 if(liveKind(kind)||actaKind(kind)){
  const raw='https://raw.githubusercontent.com/carlesjfontanillas-beep/ZonaOK/main/esp/'+kind+'.json?v='+Math.floor(Date.now()/30000);
  try{
   const r=await fetch(raw,{cache:'no-store',signal:AbortSignal.timeout(4500)});
   if(r.ok){const p=await r.json();if(p?.source==='RFEP'&&Array.isArray(p.rows))return p;}
  }catch{}
 }
 if(actaKind(kind))local.searchParams.set('v',String(Math.floor(Date.now()/30000)));
 const r=await fetch(local,{cache:actaKind(kind)?'no-store':'no-cache'});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r.json();
}
function load(kind,force=false){
 if(!kinds.includes(kind))return Promise.reject(Error('Secció desconeguda'));
 if(pending.has(kind))return pending.get(kind);
 if(cache.has(kind)&&!force)return Promise.resolve(cache.get(kind));
 const job=fetchHE(kind).then(raw=>{
  const p=filterPacket(raw);
  if(p?.source!=='RFEP'||(kind==='classificacions'?!p.competitions||typeof p.competitions!=='object':!Array.isArray(p.rows)))throw Error('Format HE incorrecte');
  const data=kind==='agenda'?{...p,rows:fixtureRows(p),pendingRows:pendingFixtureRows(p)}:kind==='classificacions'?standingsPacket(p):p;
  if((liveKind(kind)||actaKind(kind))&&cache.has(kind)&&sourceStamp(data)<sourceStamp(cache.get(kind)))return cache.get(kind);
  cache.set(kind,data);failures.delete(kind);return data;
 }).catch(e=>{failures.add(kind);if(cache.has(kind))return cache.get(kind);return null}).finally(()=>pending.delete(kind));
 pending.set(kind,job);return job;
}
const catCache=new WeakMap();
function catRows(raw){if(!catCache.has(raw))catCache.set(raw,raw.filter(isCat));return catCache.get(raw)}
const cancelledStatus=/AJORNAT|APLAZADO|CANCEL|SUSPES|SUSPENDIDO|ANUL/;
const liveStatus=/EN JOC|EN DIRECTE|(?:^| )LIVE(?: |$)|IN PROGRESS|PLAYING|DESCANS|PRIMERA PART|SEGONA PART|EN JUEGO|EN CURSO|DESCANSO|PRIMER TIEMPO|SEGUNDO TIEMPO/;
const finalStatus=/(?:^| )(?:FINAL|FINALITZAT|FINALIZADO|ACABAT|TERMINAT|TERMINADO|FINISHED|FULL TIME)(?: |$)/;
const validScore=r=>[r.homeScore,r.awayScore].every(v=>v!==null&&v!==undefined&&v!==''&&Number.isInteger(Number(v))&&Number(v)>=0);
  function mergeHELive(rows,packet){
    if(packet?.source!=='RFEP'||!Array.isArray(packet.rows))return rows;
    const league=r=>String(r.leagueId||'').replace(/^HE:/,'');
    const mid=r=>String(r.officialMatchId||r.matchId||'').replace(/^HE:/,'');
    const id=r=>/^\d{3,10}$/.test(league(r))&&/^\d{3,10}$/.test(mid(r))?league(r)+'|'+mid(r):'';
    const slot=r=>/^\d{3,10}$/.test(league(r))&&/^20\d\d-\d\d-\d\d$/.test(String(r.iso))&&/^\d{2}:\d{2}$/.test(String(r.time))&&norm(r.home)&&norm(r.away)?
      [league(r),r.iso,r.time,norm(r.home),norm(r.away)].join('|'):'';
    const ids=new Map(),slots=new Map(),agendaSlots=new Map();
    const insert=(m,k,r)=>{if(k)m.set(k,m.has(k)?null:r)};
    for(const r of packet.rows){if(!r)continue;insert(ids,id(r),r);insert(slots,slot(r),r);}
    for(const r of rows)if(r?.federation==='HE')insert(agendaSlots,slot(r),r);
    return rows.map(a=>{
      if(a?.federation!=='HE')return a;
      const aid=id(a),key=slot(a);
      let r=aid?ids.get(aid):undefined;
      if(aid&&ids.has(aid)&&!r)return a;
      if(!r){
        // No ID is not a license to guess: both sides must identify exactly
        // one fixture by the league, date, kickoff and complete team names.
        if(!key||agendaSlots.get(key)!==a)return a;
        r=slots.get(key);
        if(!r||(mid(a)&&mid(r)&&mid(a)!==mid(r))||(id(r)&&ids.get(id(r))!==r))return a;
      }
      if(a.iso!==r.iso||norm(a.home)!==norm(r.home)||norm(a.away)!==norm(r.away))return a;
      const state=norm(r.status),final=finalStatus.test(state),playing=liveStatus.test(state);
      if(!final&&!playing&&!cancelledStatus.test(state))return a;
      if(!final&&(finalStatus.test(norm(a.status))||a.finalDetectedAt))return a;
      const observed=r.scoreUpdatedAt||r.capturedAt||packet.capturedAt||'';
      const previous=a.scoreCapturedAt||a.scoreUpdatedAt||'';
      if(Number.isFinite(Date.parse(observed))&&Number.isFinite(Date.parse(previous))&&Date.parse(observed)<Date.parse(previous))return a;
      return {...a,...(!mid(a)&&id(r)?{officialMatchId:mid(r),matchId:'HE:'+mid(r),id:'HE:'+mid(r)}:{}),status:r.status,...(r.videoUrl?{videoUrl:r.videoUrl}:{}),...(validScore(r)?{homeScore:Number(r.homeScore),awayScore:Number(r.awayScore),scoreSource:'HE directe',scoreCapturedAt:observed}:{})};
    });
  }
  function mergeHEPublished(rows,results,live){
    if(results?.source==='RFEP'&&Array.isArray(results.rows)){
      rows=mergeHELive(rows,{...results,rows:[...results.rows,...(Array.isArray(results.finalsSenseId)?results.finalsSenseId:[])]});
    }
    return mergeHELive(rows,live);
  }

let mergedHECache=null;
function heRows(){const agenda=cache.get('agenda'),results=cache.get('resultats'),live=cache.get('directe');if(mergedHECache&&mergedHECache.agenda===agenda&&mergedHECache.results===results&&mergedHECache.live===live)return mergedHECache.rows;const rows=mergeHEPublished(agenda?.rows||[],results,live);mergedHECache={agenda,results,live,rows};return rows;}
const wsCache=new Map(),wsFailures=new Set();
const wsNames={'339':'WSE CHAMPIONS LEAGUE MEN','342':'WSE CHAMPIONS LEAGUE WOMEN','351':'WSE CUP MEN','352':'WSE CUP WOMEN'};
const wsKinds=['agenda','resultats','directe','classificacions','actes','actes-parcials','incidencies','clubs'];
async function loadWS(kind){
 try{
  const r=await fetch(new URL('ws/'+kind+'.json',document.baseURI),{cache:'no-cache'});
  if(!r.ok)throw Error('HTTP '+r.status);
  const p=await r.json();if(p.source!=='WSE'||p.federation!=='WS'||!Array.isArray(p.rows))throw Error('Format WS incorrecte');
  if(sourceStamp(p)>=sourceStamp(wsCache.get(kind)))wsCache.set(kind,p);
  wsFailures.delete(kind);
 }catch{wsFailures.add(kind)}
}
function wsRows(){
 const agenda=(wsCache.get('agenda')?.rows||[]).filter(r=>wsNames[r.leagueId]&&r.scheduleConfirmed!==false&&/^\d{4}-\d{2}-\d{2}$/.test(r.iso)&&r.home&&r.away);
 const slot=r=>[String(r.leagueId),r.iso,r.time,norm(r.home),norm(r.away)].join('|');
 const unique=rows=>{const m=new Map();for(const r of rows){const k=slot(r);m.set(k,m.has(k)?null:r)}return m};
 const agendaSlots=unique(agenda);
 const finals=unique((wsCache.get('resultats')?.rows||[]).filter(r=>finalStatus.test(norm(r.status))&&validScore(r)));
 const live=unique((wsCache.get('directe')?.rows||[]).filter(r=>(finalStatus.test(norm(r.status))||liveStatus.test(norm(r.status)))&&validScore(r)));
 const logos=new Map((wsCache.get('clubs')?.rows||[]).filter(r=>r.teamLogo).map(r=>[String(r.leagueId)+'|'+norm(r.team),r.teamLogo]));
 return agenda.map(a=>{
  const lid=String(a.leagueId),key=slot(a),original=String(a.matchId||'');
  const compatible=r=>r&&agendaSlots.get(key)===a&&(!original||!r.matchId||original===String(r.matchId));
  const f=finals.get(key),l=live.get(key);
  const verified=compatible(f)?f:compatible(l)?l:null;
  const mid=original||String(verified?.matchId||''),id=mid?'WS:'+mid:'';
  return {...a,...(verified?{status:verified.status,homeScore:Number(verified.homeScore),awayScore:Number(verified.awayScore),scoreCapturedAt:verified.scoreUpdatedAt||verified.capturedAt||'',videoUrl:verified.videoUrl||a.videoUrl}: {status:cancelledStatus.test(norm(a.status))?a.status:'',homeScore:null,awayScore:null}),competition:wsNames[lid],federation:'WS',source:'WSE',leagueId:'WS:'+lid,league:'WS:'+lid,officialMatchId:mid,matchId:id,id,homeLogo:a.homeLogo||logos.get(lid+'|'+norm(a.home))||'',awayLogo:a.awayLogo||logos.get(lid+'|'+norm(a.away))||'',actaUrl:'',scoreSource:'WS'};
 });
}
function wsStandings(){
 const groups={};
 for(const r of wsCache.get('classificacions')?.rows||[]){
  const lid=String(r.leagueId);if(!wsNames[lid])continue;
  const id='WS:'+lid,g=groups[id]||={federation:'WS',leagueId:id,name:wsNames[lid],competition:wsNames[lid],category:wsNames[lid],standings:[]};
  g.standings.push(r);
 }
 return groups;
}
const agendaRows=(raw=[],mode=current)=>[...(mode==='all'||mode==='cat'?catRows(raw):[]),...(mode==='all'||mode==='esp'?heRows():[]),...(mode==='all'||mode==='ws'?wsRows():[])];
const standings=(raw={},mode=current)=>({...Object.fromEntries(mode==='all'||mode==='cat'?Object.entries(raw).filter(([,g])=>isCat(g)):[]),...(mode==='all'||mode==='esp'?cache.get('classificacions')?.competitions||{}:{}),...(mode==='all'||mode==='ws'?wsStandings():{})});
function heActaKey(r){const lid=String(r?.leagueId||r?.league||'').replace(/^HE:/,''),mid=String(r?.officialMatchId||r?.matchId||r?.id||'').replace(/^HE:/,'');return /^\d{3,10}$/.test(lid)&&/^\d{3,10}$/.test(mid)?lid+'|'+mid:'';}
let actaPacket=null,actaKeys=new Set();
function wsActa(r){if(!ws(r))return null;const lid=String(r.leagueId||'').replace(/^WS:/,''),mid=String(r.officialMatchId||r.matchId||'').replace(/^WS:/,'');return (wsCache.get('actes')?.rows||[]).find(a=>String(a.leagueId)===lid&&String(a.matchId)===mid&&a.report?.validated===true)||null;}
function wsPartial(r){
 if(!ws(r))return null;
 const lid=String(r.leagueId||'').replace(/^WS:/,''),mid=String(r.officialMatchId||r.matchId||'').replace(/^WS:/,'');
 if(!/^\d+$/.test(lid)||!/^\d+$/.test(mid))return null;
 return (wsCache.get('actes-parcials')?.rows||[]).find(a=>String(a.leagueId)===lid&&String(a.matchId)===mid&&a.kind==='official-match-summary'&&Array.isArray(a.players)&&a.players.length>=10)||null;
}
function wsEvents(r){
 if(!ws(r))return null;
 const lid=String(r.leagueId||'').replace(/^WS:/,''),mid=String(r.officialMatchId||r.matchId||'').replace(/^WS:/,'');
 return (wsCache.get('incidencies')?.rows||[]).find(a=>String(a.leagueId)===lid&&String(a.matchId)===mid&&a.goalsVerified===true&&Array.isArray(a.events))||null;
}
function wsOpenActa(r){
 const full=wsActa(r),partial=full?null:wsPartial(r);
 if(!full&&!partial)return false;
 const report=full?.report,players=report?.rows||partial.players;
 const events=wsEvents(r)?.events||[];
 let dlg=document.getElementById('zok-ws-report-dialog');
 if(!dlg){
  dlg=document.createElement('dialog');dlg.id='zok-ws-report-dialog';
  dlg.style.cssText='width:min(760px,94vw);max-width:94vw;max-height:86dvh;overflow:auto;padding:18px;border:1px solid #777;border-radius:12px;background:Canvas;color:CanvasText;box-sizing:border-box;';
  document.body.append(dlg);
 }
 dlg.replaceChildren();
 const add=(parent,tag,value)=>{const el=document.createElement(tag);el.textContent=String(value??'');parent.append(el);return el};
 const top=document.createElement('div');top.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px';
 add(top,'strong',report?'Acta oficial WS':'Resum oficial parcial WS');
 const close=add(top,'button','Tanca');close.type='button';close.onclick=()=>dlg.close();
 dlg.append(top);
 add(dlg,'h2',String(r.home||'')+' '+(Number.isInteger(Number(r.homeScore))&&Number.isInteger(Number(r.awayScore))?Number(r.homeScore)+' : '+Number(r.awayScore):'– : –')+' '+String(r.away||''));
 add(dlg,'p',report?'Acta completa verificada amb el marcador oficial.':'Plantilles i estadístiques verificades; l’acta completa encara és pendent.');
 for(const side of ['home','away']){
  add(dlg,'h3',side==='home'?r.home:r.away);
  const table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse;font-size:0.9rem';
  const head=document.createElement('tr');
  for(const label of ['Núm.','Jugador/a','G','As','TG','TB','TR']){const th=add(head,'th',label);th.style.cssText='padding:5px;text-align:left;border-bottom:1px solid currentColor';}
  table.append(head);
  for(const p of players.filter(p=>p.side===side)){
   const tr=document.createElement('tr');
   const values=[p.shirtNumber,p.name,p.stats?.goals||'',p.stats?.assists||'',p.stats?.yellowCards||'',p.stats?.blueCards||'',p.stats?.redCards||''];
   for(const value of values){const td=add(tr,'td',value);td.style.cssText='padding:5px;border-bottom:1px solid #8884';}
   table.append(tr);
  }
  dlg.append(table);
 }
 if(events.length){
  const details=document.createElement('details');details.style.marginTop='16px';
  add(details,'summary','Incidències verificades ('+events.length+')');
  const list=document.createElement('ol');
  for(const e of events){add(list,'li',[e.period,e.matchClock,e.team,e.description].filter(Boolean).join(' · '));}
  details.append(list);dlg.append(details);
 }
 const source=full?.url||partial?.url;
 try{
  const u=new URL(source);
  if(u.protocol==='https:'&&(u.hostname==='www.wse.sidgad.com'||u.hostname==='wse.sidgad.com')){
   const a=add(dlg,'a','Obre la fitxa oficial WS');a.href=source;a.target='_blank';a.rel='noopener noreferrer';a.style.display='block';a.style.marginTop='16px';
  }
 }catch{}

 if(dlg.open)dlg.close();
 dlg.showModal();
 return true;
}
window.ZonaOKWSActa={open:wsOpenActa};
let fullActaPacket=null,lastFullActaCheck=0;
function hasActa(r){
 if(ws(r))return !!wsActa(r)||!!wsPartial(r);
 if(!he(r))return false;
 const p=cache.get('actes-parcials'),full=cache.get('actes');
 if(p!==actaPacket||full!==fullActaPacket){
  actaPacket=p;fullActaPacket=full;
  actaKeys=new Set([...(p?.rows||[]),...(full?.rows||[])].filter(a=>a.summaryRowCount>0||a.officialValidated===true||a.summary?.rows?.length>0||a.official?.rows?.length>0).map(heActaKey).filter(Boolean));
 }
 const k=heActaKey(r);return !!k&&actaKeys.has(k);
}
function loadActes(){const index=cache.get('actes-parcials'),full=cache.get('actes');return load('actes',!full||sourceStamp(index)>sourceStamp(full));}
async function ensureActes(rows,refreshIndex=true){
 const index=refreshIndex?await load('actes-parcials',true):cache.get('actes-parcials');
 if((rows||[]).some(r=>he(r)&&heActaKey(r)&&!hasActa(r))){
  const full=cache.get('actes'),outdated=!full||sourceStamp(index)>sourceStamp(full);
  if(outdated||Date.now()-lastFullActaCheck>=300000){lastFullActaCheck=Date.now();await load('actes',true);}
 }
 return index;
}
function ready(force=false){return Promise.all([...(current==='all'||current==='esp'?[load('agenda',force),load('classificacions',force),load('actes-parcials',force),load('resultats',force),load('directe',force)]:[]),...(current==='all'||current==='ws'?wsKinds.map(loadWS):[])])}
function announce(){
 if(!notice)return;
 const p=cache.get('agenda'),s=cache.get('classificacions'),missing=failures.has('agenda')||failures.has('classificacions');
 const wm=(current==='all'||current==='ws')&&wsFailures.size>0;
 notice.hidden=!(wm||((current==='all'||current==='esp')&&missing));
 notice.textContent=wm?'WS · No s’han pogut llegir totes les dades europees.':missing?'HE · No s’han pogut llegir totes les dades estatals.':'';
}
function emit(changed=false){if(changed)window.dispatchEvent(new CustomEvent('zonaok:federacio-canvi',{detail:current}));announce();window.dispatchEvent(new CustomEvent('zonaok:federacio-dades',{detail:current}))}
let seq=0;
function refresh(changed=false,force=false){const token=++seq;emit(changed);if(window.ZonaOKPlayersLazy)return Promise.resolve();return ready(force).then(()=>{if(token===seq)emit(false)})}
function select(v){if(!valid(v))return;const changed=v!==current;current=v;try{localStorage.setItem(KEY,v)}catch{}update();refresh(changed)}
function update(){
 if(!bar)return;for(const b of bar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.federation===current));
 document.documentElement.dataset.zokFederacio=current;announce();
}
function mount(){
 if(document.documentElement.classList.contains('zok-scorers-frame'))return;
 const main=document.querySelector('main.app'),mast=main?.querySelector(':scope > .mast'),actions=mast?.querySelector(':scope > .zok-header-actions');if(!actions)return;
 // Keep the native menu and Home control, and add the same Favorite route
 // as the menu. The federation group has its own central flex position.
 const home=actions.querySelector(':scope > .zok-home-top'),profile=actions.querySelector(':scope > .zok-profile');
 if(home&&profile){
  let favorite=actions.querySelector(':scope > .zok-favorites-top');
  if(!favorite){
   favorite=document.createElement('a');favorite.className='zok-favorites-top';
   favorite.href=profile.querySelector('a.zok-profile-action[href^="favorits.html"]')?.getAttribute('href')||'favorits.html';
   favorite.title='Favorits';favorite.setAttribute('aria-label','Obrir Favorits');
   favorite.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/></svg>';
  }
  if((window.ZonaOKRoutes?.page||location.pathname.split('/').pop())==='favorits.html')favorite.setAttribute('aria-current','page');
  actions.insertBefore(favorite,home);
  mast.classList.add('zok-main-header');
 }
 if(!bar){bar=document.createElement('div');bar.className='zok-fed-switch';bar.setAttribute('role','group');bar.setAttribute('aria-label','Àmbit de competicions');
  for(const [v,label,title] of choices){const b=document.createElement('button');b.type='button';b.dataset.federation=v;b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.addEventListener('click',()=>select(v));bar.append(b)}
  if(mast.classList.contains('zok-main-header'))mast.insertBefore(bar,actions);else actions.prepend(bar);mast.classList.add('zok-fed-preview');
  notice=document.createElement('p');notice.className='zok-fed-preview-note';notice.setAttribute('role','status');mast.after(notice);
 }
 update();refresh();
}
/* Identificació visual per registre, independent del filtre HC/HE seleccionat. */
function federationCode(value){
 if(value==='HE'||value==='HC'||value==='WS')return value;
 const r=typeof value==='string'?{name:value}:value||{};
 if(ws(r)||[r.id,r.leagueId,r.league,r.matchId].some(v=>String(v||'').startsWith('WS:')))return 'WS';
 if(r.federation==='HE'||r.source==='HE'||r.source==='RFEP'||[r.id,r.leagueId,r.league,r.groupId,r.matchId].some(v=>String(v||'').startsWith('HE:')))return 'HE';
 if(r.federation==='HC'||r.source==='HC'||r.source==='FECAPA')return 'HC';
 return isState(r.competition||r.name||r.category||r.group||r.groupName||r.leagueName)?'HE':'HC';
}
function markFederation(node,value,host=null,edge=true){
 if(!node)return;
 const code=federationCode(value);
 node.dataset.zokFederation=code;
 if(edge)node.classList.add('zok-fed-edge');
 if(host){
  let badge=Array.from(host.children||[]).find(n=>n.classList.contains('zok-fed-label'));
  if(!badge){badge=document.createElement('span');badge.className='zok-fed-label';host.append(badge);}
  badge.dataset.zokFederation=code;badge.textContent=code;badge.title=code==='WS'?'World Skate Europe':code==='HC'?'Hoquei català':'Hoquei estatal';badge.setAttribute('aria-label',badge.title);
 }
 return code;
}
function markMatch(node,row,top,date){
 markFederation(node,row,top);
 if(date)markFederation(node,row,date);
}

const api={isWSName,loadWS,ws,wsRows,wsStandings,wsActa,wsPartial,wsEvents,hiddenCompetition,filterPacket,federationCode,markFederation,markMatch,hasActa,ensureActes,loadActes,get mode(){return current},load,ready,refresh,agendaRows,heRows,mergeHEPublished,standings,isState,isCat,he,allowRow,fixtureRows,standingsPacket,teamAllowed,clubAllowed,get(kind){return cache.get(kind)},failed:k=>failures.has(k)};
window.ZonaOKFederacions=api;
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
window.addEventListener('storage',e=>{if(e.key===KEY){current=read();update();refresh(true)}});
window.addEventListener('pageshow',e=>{if(e.persisted){current=read();update();refresh(true)}});
})();
