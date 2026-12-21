/* ZonaOK — seguiment d'incidències publicades de Nacional Catalana. */
(function(){
'use strict';
const el=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const keys=['iso','time','competition','home','away'];
function select(packet,row,league,mid){
 if(packet?.schema!=='zonaok-live-incidents-v1'||packet.season!=='2026/2027')return null;
 const matches=Object.values(packet.matches||{}).filter(m=>String(m.fixture?.leagueId)===league);
 if(mid)return matches.find(m=>String(m.fixture?.matchId)===mid)||null;
 const exact=matches.filter(m=>keys.every(k=>norm(row[k])&&norm(row[k])===norm(m.fixture[k])));
 return exact.length===1?exact[0]:null;
}
function officialFinal(m){return !!m&&(m.matchStatus==='FINAL'||!!m.finalDetectedAt)}
function officialStart(m){return !!m&&(m.startConfirmed===true||!!m.startDetectedAt||officialFinal(m)||['LIVE','EN JOC','EN JUEGO','EN DIRECTE','EN DIRECTO'].includes(norm(m.matchStatus)))}
function lifecycleKind(e){const d=norm(e.description);if(e.event==='start'||/^(?:INICI|INICIO|COMIENZO)(?: DEL)? PART(?:IT|IDO)$/.test(d))return 'start';if(e.event==='final'||/^(?:FINAL|FI|FIN)(?: DEL)? PART(?:IT|IDO)$/.test(d))return 'final';return ''}
function periodNumber(e){const a=norm(e?.period).match(/^(?:P|PERIODE\s*|PERIODO\s*)(\d+)$/);return a?Number(a[1]):0}
function halfTime(m,row={}){
 const events=Array.isArray(m?.incidents)?m.incidents:[];
 const second=events.some(e=>periodNumber(e)>=2);
 const state=norm(m?.matchStatus)+' '+norm(row.status);
 const header=Number(m?.officialPeriod||0);
 const explicit=events.some(e=>/^(?:DESCANS|DESCANSO|MITJA PART|MEDIA PARTE|FIN DEL PRIMER PERIODO|FI DE LA PRIMERA PART)$/.test(norm(e.description)));
 const reached=!!m&&(m.halfTimeConfirmed===true||second||header>=2||explicit||/\b(?:DESCANSO?|MITJA PART|MEDIA PARTE|PERIODE 2|PERIODO 2|SEGONA PART|SEGUNDA PARTE)\b/.test(state));
 return {reached,secondStarted:reached&&(second||m?.secondPartStarted===true)};
}
function timelineEvents(m){return (Array.isArray(m?.incidents)?m.incidents:[]).filter(e=>!(officialStart(m)&&lifecycleKind(e)==='start')&&!(officialFinal(m)&&lifecycleKind(e)==='final'))}
function lifecycleMarker(kind,at){const node=el('div','zok-li-final'+(kind==='start'?' zok-li-start':''),kind==='start'?'▶ INICI DEL PARTIT':'🏁 FINAL DEL PARTIT');node.setAttribute('role','status');if(at&&!isNaN(Date.parse(at)))node.title='Detectat a les '+new Date(at).toLocaleString('ca-ES',{timeZone:'Europe/Madrid'});return node}
function finalOverlay(row,m){
 if(!officialFinal(m)||/AJORN|APLAZ|CANCEL|SUSP/i.test(row.status||''))return row;
 if(row.finalDetectedAt&&/FINAL|ACABAT|TERMINAT|FINISHED/i.test(row.status||''))return row;
 const score=incidentScore(row,m);
 return {...row,...(score?{homeScore:score[0],awayScore:score[1],scoreSource:row.federation==='HE'?'Incidències RFEP':'Incidències FECAPA'}:{}),status:'FINAL',finalDetectedAt:m.finalDetectedAt||m.observedAt};
}
function incidentScore(row,m){
 if(!m||row.finalDetectedAt||/FINAL|ACABAT|TERMINAT|FINISHED|AJORN|CANCEL|SUSP/i.test(row.status||'')||/acta/i.test(row.scoreSource||''))return null;
 const at=Date.parse(m.observedAt),base=Date.parse(row.scoreCapturedAt||row.capturedAt||'');
 if(!Number.isFinite(at)||(Number.isFinite(base)&&at<base)||Date.now()-at>3*60*60*1000)return null;
 if(row.federation==='HE'&&Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore)&&m.homeScore>=0&&m.awayScore>=0)return [m.homeScore,m.awayScore];
 const goals=(m.incidents||[]).filter(e=>e.event==='goal').map(e=>String(e.score||'').match(/^\s*(\d+)\s*[-:]\s*(\d+)\s*$/)).filter(Boolean).map(x=>[+x[1],+x[2]]);
 if(!goals.length)return null;
 const best=goals.sort((a,b)=>b[0]+b[1]-a[0]-a[1])[0];
 if(best[0]<Number(row.homeScore||0)||best[1]<Number(row.awayScore||0))return null;
 return best;
}
function officialId(row,raw){
 try{const u=new URL(raw);if(u.protocol==='https:'&&/^(www\.)?hoqueipatins\.fecapa\.cat$/.test(u.hostname)){const id=u.searchParams.get('partido');if(/^\d{4,10}$/.test(id||''))return id;}}catch(_){}
 return /^\d{4,10}$/.test(String(row.matchId||''))?String(row.matchId):'';
}
// No assignar incidències a un equip si la identificació oficial és ambigua.
function eventSide(e,fixture,row){
 const key=v=>norm(v).replace(/[^A-Z0-9]+/g,' ').trim();
 const wanted=key(e.team);if(!wanted)return 'unknown';
 const names=side=>[fixture?.[side],row[side]].map(key).filter(Boolean);
 const sides=['home','away'];
 const exact=sides.filter(side=>names(side).includes(wanted));
 if(exact.length===1)return exact[0];if(exact.length>1)return 'unknown';
 const partial=sides.filter(side=>names(side).some(n=>wanted.length>=5&&(' '+n+' ').includes(' '+wanted+' ')||n.length>=5&&(' '+wanted+' ').includes(' '+n+' ')));
 return partial.length===1?partial[0]:'unknown';
}
function team(name,logo,side){const t=el('div','zok-af-team');if(/^https:\/\/sidgad\.cloud\/(?:fecapa|rfep|fep|worldskate)\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(String(logo||''))){const img=el('img');img.src=logo;img.alt='';t.append(img)}t.dataset.side=side;t.append(el('strong','',name||'—'),el('small','zok-li-side-label',side==='home'?'LOCAL':'VISITANT'));return t}
function style(){if(document.getElementById('zok-live-incidents-style'))return;const s=el('style');s.id='zok-live-incidents-style';s.textContent=`
.zok-li-dialog.zok-af-dialog{--li-top:max(60px,calc(env(safe-area-inset-top,0px) + 14px));--li-bottom:max(24px,calc(env(safe-area-inset-bottom,0px) + 10px));inset:var(--li-top) 0 var(--li-bottom);height:min(950px,calc(100vh - var(--li-top) - var(--li-bottom)));height:min(950px,calc(100dvh - var(--li-top) - var(--li-bottom)));max-height:calc(100dvh - var(--li-top) - var(--li-bottom))}
@media(min-width:701px) and (min-height:501px){.zok-li-dialog.zok-af-dialog{--li-top:24px;--li-bottom:24px}}
@media(max-height:500px) and (orientation:landscape){.zok-li-dialog.zok-af-dialog{--li-top:18px;--li-bottom:12px}}
.zok-li-dialog .zok-af-header{padding:9px;gap:6px}.zok-li-dialog .zok-af-official{font-size:11px;padding:8px 6px}.zok-li-dialog .zok-af-body{padding:10px}
.zok-li-dialog .zok-af-top h2{font-size:16px}.zok-li-dialog .zok-af-score{margin:6px 0;padding:8px 5px}.zok-li-dialog .zok-af-score>b{color:#7ee0a4;font-size:26px}.zok-li-dialog .zok-af-team img{width:32px;height:32px}
.zok-li-tools{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0}.zok-li-tools strong{color:#fbc252;font-size:15px}.zok-li-refresh{border:1px solid #7597b0;border-radius:8px;background:#183d5b;color:#fff;padding:6px 9px;font-size:12px}.zok-li-refresh:disabled{opacity:.5}
.zok-li-list{display:grid;gap:5px}.zok-li-event{display:grid;grid-template-columns:48px minmax(0,1fr) auto;gap:7px;align-items:center;border:1px solid #45627a;border-radius:9px;background:#173950;padding:8px;font-size:12px}
.zok-li-clock{color:#c8dfef;font-size:11px;white-space:nowrap}.zok-li-event strong,.zok-li-event small{display:block;overflow-wrap:anywhere}.zok-li-event small{font-size:11px;color:#b9cddd;margin-top:3px}.zok-li-event b{color:#fbc252;white-space:nowrap;font-size:14px}.zok-li-event .zok-li-kind{color:#ecf5ff;font-size:11px;font-weight:800}.zok-li-event[data-kind=goal]{border-left:3px solid #67bf91}.zok-li-event[data-kind=card]{border-left:3px solid #8296b0}.zok-li-event[data-card=yellow]{border-left-color:#fbc252}.zok-li-event[data-card=blue]{border-left-color:#3893f5}.zok-li-event[data-card=red]{border-left-color:#ed5353}

/* Mateix color a capçalera i registre; la posició indica local/visitant,
   independentment del tipus d'incidència o del color de la targeta. */
.zok-li-dialog .zok-af-team[data-side=home]{color:#a7d6fa}.zok-li-dialog .zok-af-team[data-side=away]{color:#ffe1ad}
.zok-li-dialog .zok-af-team .zok-li-fouls{display:flex;align-items:baseline;justify-content:center;gap:6px;font-size:14px;font-weight:700;line-height:1.1;margin-top:5px;color:inherit;white-space:nowrap;letter-spacing:0}.zok-li-dialog .zok-af-team .zok-li-fouls strong{display:inline-block;font-size:22px;font-weight:900;line-height:1.1;color:#fbc252;font-variant-numeric:tabular-nums}.zok-li-side-label{display:block;font-size:9px;font-weight:800;letter-spacing:.07em;margin-top:3px}
.zok-li-list{gap:7px}.zok-li-list .zok-li-event{width:88%;min-width:0;box-sizing:border-box;grid-template-columns:48px minmax(0,1fr) auto;gap:6px;border:1px solid #45627a;border-left:1px solid #45627a;padding:8px}
.zok-li-list .zok-li-event[data-side=home]{justify-self:start;background:#173c57;border-color:#416b8a;border-left:3px solid #83bdea}
.zok-li-list .zok-li-event[data-side=away]{justify-self:end;background:#38372f;border-color:#665a42;border-right:3px solid #e8bb73}
.zok-li-list .zok-li-event[data-side=unknown]{justify-self:center;background:#263947}
.zok-li-event[data-side=home] .zok-li-team-name{color:#a7d6fa}.zok-li-event[data-side=away] .zok-li-team-name{color:#ffe1ad}
/* Compact timeline: two lines for ordinary events, additional lines only for official details. */
.zok-li-list{gap:6px}.zok-li-final{padding:10px;text-align:center;border:1px solid #e5a331;border-radius:8px;color:#fbc252;background:#263947;font-size:15px;font-weight:900}.zok-li-start{border-color:#69c891;color:#7ee0a4}.zok-li-half{border-color:#e5a331;background:#254256;color:#fbc252}
.zok-li-list .zok-li-event{width:94%;padding:7px 8px;gap:6px;grid-template-columns:56px minmax(0,1fr) auto;min-height:0;line-height:1.3;border-radius:7px}
.zok-li-event-info{min-width:0}
.zok-li-event-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px}
.zok-li-event-line .zok-li-kind{display:inline;font-size:14px;line-height:1.3}
.zok-li-event-line .zok-li-team-name{font-size:13px;font-weight:650;line-height:1.3;overflow-wrap:anywhere;min-width:0}
.zok-li-event .zok-li-official-description{font-size:13px;line-height:1.3;margin:3px 0 0}
.zok-li-event .zok-li-clock{font-size:12px}
.zok-li-event b{font-size:17px}.zok-li-event .zok-li-foul-number{font-size:18px;font-weight:900;color:#fbc252;min-width:1.4em;text-align:center}
.zok-li-event .zok-li-card-dot{width:7px;height:10px;margin-right:3px}
.zok-li-card-dot{display:inline-block;width:9px;height:12px;border-radius:2px;vertical-align:-2px;margin-right:5px;border:1px solid #ffffff44;background:#8296b0}.zok-li-card-dot[data-color=blue]{background:#3893f5}.zok-li-card-dot[data-color=yellow]{background:#fbc252}.zok-li-card-dot[data-color=red]{background:#ed5353}
`;document.head.append(s)}
// RFEP's clock counts down. Its archive preserves insertion order across
// captures, not chronological match order. Show the newest period and
// smallest remaining clock first, keeping tied or unknown times stable.
function orderHEEvents(events){
 const clock=e=>{const m=String(e.matchClock||'').match(/^(\d{1,2}):(\d{2})$/);return m&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):Infinity};
 return events.map((e,i)=>({e,i})).sort((a,b)=>periodNumber(b.e)-periodNumber(a.e)||clock(a.e)-clock(b.e)||a.i-b.i).map(x=>x.e);
}
function renderTimeline(list,m,row){
 style();
 const sourceEvents=timelineEvents(m),events=row.federation==='HE'?orderHEEvents(sourceEvents):sourceEvents,half=halfTime(m,row);list.classList.add('zok-li-list');list.replaceChildren();if(officialFinal(m))list.append(lifecycleMarker('final',m.finalDetectedAt));
 const marker=(kind,label)=>({lifecycle:kind,label});
 const timeline=half.reached?[...events.filter(e=>periodNumber(e)>=2),...(half.secondStarted?[marker('second','▶ INICI SEGONA PART')]:[]),marker('half','⏸ DESCANS · MITJA PART'),...events.filter(e=>periodNumber(e)<2)]:events;
 for(const e of timeline){
 if(e.lifecycle){const node=el('div','zok-li-final'+(e.lifecycle==='second'?' zok-li-start':' zok-li-half'),e.label);node.setAttribute('role','status');list.append(node);continue;}
 const kind=e.event==='goal'?'⚽ Gol':e.event==='directFoul'?'🏑 Falta directa':e.event==='foul'?'⚠ Falta':e.event==='timeout'?'⏱ Temps mort':e.event==='penalty'?'🎯 Penal':e.event==='disallowedGoal'?'🚫 Gol anul·lat':e.event!=='card'?(e.description||'Incidència'):e.cardType==='blue'?'Targeta blava':e.cardType==='red'?'Targeta vermella':e.cardType==='yellow'?'Targeta groga':'Targeta';
 const item=el('div','zok-li-event');item.dataset.kind=e.event;item.dataset.card=e.cardType||'';
 const side=eventSide(e,m.fixture,row);item.dataset.side=side;
 const who=el('div','zok-li-event-info'),line=el('div','zok-li-event-line'),type=el('strong','zok-li-kind',kind);
 if(e.event==='card'){const dot=el('span','zok-li-card-dot');dot.dataset.color=e.cardType||'';dot.setAttribute('aria-hidden','true');type.prepend(dot)}
 const teamName=el('span','zok-li-team-name',e.team||'Equip no informat');line.append(type,teamName);who.append(line);
 const official=String(e.description||'').trim();
 const clean=v=>norm(v).replace(/^[^A-Z0-9]+/,'').trim();
 const simple=clean(kind);
 const redundant=[kind,e.team,e.player,e.score,e.matchClock,e.period,kind+' '+(e.team||''),simple+' '+(e.team||'')].map(clean).filter(Boolean);
 const scoreKey=v=>String(v||'').trim().match(/^(\d+)\s*[-–:]\s*(\d+)$/)?.slice(1).map(Number).join(':');
 const metadata=v=>/^(?:INFORME|INFORMACIO|REPORT)\s+(?:GENERAT|GENERADO|GENERATED)\b|^(?:PERIODE|PERIODO|PERIOD)\s+\d+\b|^P\d+$/.test(norm(v));
 const isExtra=x=>x&&!metadata(x)&&!redundant.includes(clean(x))&&!(scoreKey(x)&&scoreKey(x)===scoreKey(e.score));
 const detail=(Array.isArray(e.details)?e.details:[]).map(x=>String(x||'').trim()).filter(x=>isExtra(x)&&clean(x)!==clean(official));
 const numbers=e.event==='foul'?[...new Set(detail.filter(x=>/^\d{1,2}$/.test(x)))]:[];
 const foulNumber=numbers.length===1?numbers[0]:'';
 const parts=[e.player,isExtra(official)?official:'',...detail.filter(x=>!foulNumber||x!==foulNumber)].filter(Boolean);
 if(parts.length)who.append(el('small','zok-li-official-description',[...new Set(parts)].join(' · ')));
 item.setAttribute('aria-label',(side==='home'?'Local':side==='away'?'Visitant':'Equip sense identificar')+' · '+kind+' · '+(e.team||''));
 item.append(el('span','zok-li-clock',[e.period,e.matchClock].filter(Boolean).join(' ')),who,el('b',foulNumber?'zok-li-foul-number':'',foulNumber||e.score||''));list.append(item)
 }
 if(officialStart(m))list.append(lifecycleMarker('start',m.startDetectedAt));
}
function selectHE(packet,row,league,mid){
 if(packet?.source!=='RFEP'||!Array.isArray(packet.rows))return null;
 const matches=packet.rows.filter(m=>String(m.leagueId)===league&&m.validated===true&&Array.isArray(m.incidents)&&
   (mid?String(m.matchId)===mid:!!m.fixture&&keys.every(k=>norm(row[k])&&norm(row[k])===norm(m.fixture[k]))));
 if(matches.length!==1)return null;
 const m=matches[0];
 return {...m,fixture:{...row,...m.fixture,leagueId:league,matchId:String(m.matchId)},observedAt:m.capturedAt||m.incidents.map(e=>e.observedAt||'').sort().pop()||packet.capturedAt};
}
// Live incident packets are public in main, before Pages has deployed them.
const livePackets=new Map(), liveRequests=new Map();
const packetStamp=p=>Math.max(0,...[p?.capturedAt,p?.updatedAt,p?.publishedAt,...Object.values(p?.matches||{}).map(m=>m.observedAt)].map(v=>Date.parse(v)).filter(Number.isFinite));
const validLivePacket=(p,path)=>path.startsWith('esp/')?p?.source==='RFEP'&&Array.isArray(p.rows):p?.schema==='zonaok-live-incidents-v1'&&p.season==='2026/2027';
function readLivePacket(path){
 if(liveRequests.has(path))return liveRequests.get(path);
 const job=(async()=>{
  let packet;
  const raw='https://raw.githubusercontent.com/carlesjfontanillas-beep/ZonaOK/main/'+path+'?v='+Math.floor(Date.now()/15000);
  try{
   const r=await fetch(raw,{cache:'no-store',signal:AbortSignal.timeout(4500)});
   if(r.ok){const p=await r.json();if(validLivePacket(p,path))packet=p;}
  }catch{}
  if(!packet){
   const r=await fetch(path,{cache:'no-cache'});
   if(r.status===404)return livePackets.get(path)||null;
   if(!r.ok)throw Error('HTTP '+r.status);
   packet=await r.json();
   if(!validLivePacket(packet,path))throw Error('Format d’incidències incorrecte');
  }
  const last=livePackets.get(path);
  if(last&&packetStamp(last)>packetStamp(packet))return last;
  livePackets.set(path,packet);
  return packet;
 })().finally(()=>liveRequests.delete(path));
 liveRequests.set(path,job);return job;
}
async function readHE(row,league,mid,kind){
 if(kind==='incidencies-directe')return selectHE(await readLivePacket('esp/incidencies-directe.json'),row,league,mid);
 const r=await fetch('esp/'+kind+'.json',{cache:'no-cache'});
 if(r.status===404)return null;if(!r.ok)throw Error('HTTP '+r.status);
 return selectHE(await r.json(),row,league,mid);
}
async function readArchive(row,league,mid){
 if(row.federation==='WS'){
  const lid=String(league).replace(/^WS:/,''),id=String(mid||'').replace(/^WS:/,'');
  const r=await fetch('ws/incidencies.json',{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);
  const p=await r.json();if(p.source!=='WSE'||p.federation!=='WS'||!Array.isArray(p.rows))throw Error('Format WS incorrecte');
  const matches=p.rows.filter(a=>String(a.leagueId)===lid&&String(a.matchId)===id&&Array.isArray(a.events));
  if(matches.length!==1)return null;
  const a=matches[0];
  const incidents=a.events.map(e=>e.event==='teamFoul'?{...e,event:'foul',description:'',details:Number.isInteger(e.teamFouls)?[String(e.teamFouls)]:[]}:e);
  return {fixture:row,incidents,observedAt:a.capturedAt,matchStatus:row.status==='FINAL'?'FINAL':row.status};
 }
 if(row.federation==='HE')return readHE(row,String(league).replace(/^HE:/,''),String(mid||'').replace(/^HE:/,''),'incidencies');
 const r=await fetch('zonaok-live-incidents.json',{cache:'no-cache'});
 if(!r.ok)throw Error('HTTP '+r.status);
 return select(await r.json(),row,String(league),String(mid||''));
}
let active;
function showInApp(d){
 const source=document.activeElement,enclosing=source?.closest?.('dialog[open]');
 const parent=enclosing?.classList.contains('zok-tournament-in-app-view')?enclosing:null;
 if((enclosing&&!parent)||!window.ZonaOKAppDialogs?.open(d,parent,source))d.showModal();
}
function open(row,raw,league){
 const isHE=row.federation==='HE';league=String(league||'').replace(/^HE:/,'');if(!isHE&&!['4774','4775'].includes(league))return false;
 style();if(active?.open)active.close();
 let mid=isHE?String(row.officialMatchId||row.matchId||'').replace(/^HE:/,''):officialId(row,raw),last=null,busy=false,timer;if(isHE&&!/^\d{3,10}$/.test(mid))mid='';
 const d=el('dialog','zok-af-dialog zok-li-dialog'),head=el('header','zok-af-header'),title=el('div');
 title.append(el('small','',isHE?'ZONAOK · HE':'ZONAOK · FECAPA'),el('strong','','INCIDÈNCIES'));window.ZonaOKFederacions?.markFederation(d,row,title.querySelector('small'));
 const link=el('a','zok-af-official','FECAPA ↗');link.target='_blank';link.rel='noopener noreferrer';
 function setLink(){if(isHE)return;link.href=mid?'https://www.hoqueipatins.fecapa.cat/?partido='+encodeURIComponent(mid):'https://www.hoqueipatins.fecapa.cat/?liga='+league+'&vista=calendar'}
 setLink();const close=el('button','zok-af-close','←');close.type='button';close.setAttribute('aria-label','Torna enrere');close.onclick=()=>d.close();head.append(title);if(!isHE)head.append(link);head.append(close);
 const body=el('div','zok-af-body'),top=el('div','zok-af-top');
 top.append(el('h2','',row.competition||'Nacional Catalana'),el('p','zok-af-muted',[row.iso,row.time].filter(Boolean).join(' · ')));
 const score=el('div','zok-af-score'),scoreLabel=el('b','',row.homeScore!=null&&row.homeScore!==''&&row.awayScore!=null&&row.awayScore!==''?row.homeScore+' : '+row.awayScore:'— : —');const homeTeam=team(row.home,row.homeLogo,'home'),awayTeam=team(row.away,row.awayLogo,'away');const makeFouls=()=>{const n=el('small','zok-li-fouls');n.append(el('span','','Faltes:'),el('strong','','—'));return n};const homeFouls=makeFouls(),awayFouls=makeFouls();homeTeam.append(homeFouls);awayTeam.append(awayFouls);score.append(homeTeam,scoreLabel,awayTeam);top.append(score,el('p','zok-af-muted','Marcador publicat en obrir l’acta.'));
 const tools=el('div','zok-li-tools'),count=el('strong','','Incidències del partit'),refresh=el('button','zok-li-refresh','↻ Actualitza');refresh.type='button';tools.append(count,refresh);
 const status=el('p','zok-af-muted','Carregant incidències publicades…');status.setAttribute('role','status');
 const list=el('div','zok-li-list');body.append(top,tools,status,list,el('p','zok-af-muted','Font: '+(isHE?'RFEP':'FECAPA')+' · Ordre de la lectura oficial. Minut i període segons la font.'));d.append(head,body);d.setAttribute('aria-label','Incidències de '+row.home+' – '+row.away);document.body.append(d);active=d;
 function draw(m){if(last&&Date.parse(m.observedAt)<Date.parse(last.observedAt))return;last=m;for(const [side,node] of [['home',homeFouls],['away',awayFouls]]){const value=m.teamFouls?.[side];node.querySelector('strong').textContent=Number.isInteger(value)&&value>=0?String(value):'—';node.title=Number.isInteger(value)&&value>=0?'Darrera lectura oficial de faltes'+(m.teamFoulsObservedAt?' · '+new Date(m.teamFoulsObservedAt).toLocaleString('ca-ES'):''):'Comptador oficial no disponible';}const events=Array.isArray(m.incidents)?m.incidents:[];count.textContent=(timelineEvents(m).length+Number(officialStart(m))+Number(officialFinal(m))+Number(halfTime(m,row).reached)+Number(halfTime(m,row).secondStarted))+' incidències';list.replaceChildren();if(m.fixture?.matchId){mid=String(m.fixture.matchId);setLink()}
 const date=new Date(m.observedAt);status.textContent='Última lectura '+(isHE?'RFEP':'FECAPA')+': '+(isNaN(date.getTime())?'—':date.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}))+(events.length?'':' · Encara no hi ha incidències publicades en aquesta lectura.');
 const newer=incidentScore(row,m)||(isHE&&officialFinal(m)&&Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore)?[m.homeScore,m.awayScore]:null);if(newer){scoreLabel.textContent=newer.join(' : ');top.querySelector('p:last-child').textContent='Marcador provisional segons les incidències.';}if(officialFinal(m)){scoreLabel.style.color='#fbc252';top.querySelector('p:last-child').textContent='🏁 FINAL · Partit finalitzat segons la federació.';}
 renderTimeline(list,m,row);homeRemember(row,m);

 }
 async function load(){if(busy||!d.open)return;busy=true;refresh.disabled=true;try{if(isHE){const m=await readHE(row,league,mid,'incidencies-directe');if(!d.open)return;if(m)draw(m);else if(!last)status.textContent=mid?'Pendent de la primera lectura RFEP en directe. Les incidències apareixeran quan es publiquin.':'Pendent de l’identificador oficial RFEP del partit.';return;}const packet=await readLivePacket('zonaok-live-incidents.json');if(!packet){if(!last)status.textContent='Encara no s’ha publicat el registre d’incidències. Pots consultar FECAPA amb el botó superior.';return}const m=select(packet,row,league,mid);if(!d.open)return;if(m)draw(m);else if(!last)status.textContent='Pendent de la primera lectura d’aquest partit. Les incidències apareixeran quan es publiquin.';}catch(_){if(d.open)status.textContent=last?'No s’ha pogut actualitzar. Es conserva l’última lectura.':'No s’ha pogut carregar el registre. Torna-ho a provar.';}finally{busy=false;refresh.disabled=false}}
 refresh.onclick=load;d.addEventListener('close',()=>{clearInterval(timer);d.remove();if(active===d)active=null},{once:true});showInApp(d);load();timer=setInterval(load,15000);return true;
}
if(typeof module!=='undefined'&&module.exports){module.exports={selectHE,eventSide,incidentScore,finalOverlay,officialFinal,officialStart,timelineEvents,halfTime,orderHEEvents};return;}
let archive=null,heArchive=null,signature='',reading=false;
function overlayScore(row){
 const league=String(row.leagueId||row.league||row.liga||({'NACIONAL CATALANA MASCULINA':'4774','NACIONAL CATALANA FEMENINA':'4775'}[norm(row.competition)])||'');
 const he=row.federation==='HE';
 if(!he&&!['4774','4775'].includes(league))return row;
 const m=he?selectHE(heArchive,row,league.replace(/^HE:/,''),String(row.officialMatchId||row.matchId||'').replace(/^HE:/,'')):select(archive,row,league,officialId(row,row.actaUrl));
 if(officialFinal(m))return finalOverlay(row,m);
 const score=incidentScore(row,m);
 if(he&&m?.fixture?.matchId)row={...row,officialMatchId:String(m.fixture.matchId)};
 return score?{...row,homeScore:score[0],awayScore:score[1],scoreSource:he?'Incidències RFEP':'Incidències FECAPA',status:row.status||'EN JOC'}:row;
}
async function refreshScores(){
 if(reading||document.hidden)return;reading=true;
 try{const packets=await Promise.all(['zonaok-live-incidents.json','esp/incidencies-directe.json'].map(async url=>{try{return await readLivePacket(url)}catch(_){return null}}));
 if(packets[0]?.schema==='zonaok-live-incidents-v1')archive=packets[0];
 if(packets[1]?.source==='RFEP')heArchive=packets[1];
 const next=JSON.stringify([archive?.matches,heArchive?.rows]);if(next===signature)return;
 signature=next;window.dispatchEvent(new Event('zonaok:incident-scores'));
 }catch(_){}finally{reading=false}
}

const SEEN_KEY='ZONAOK_HOME_INCIDENTS_SEEN_V1';
let seen={};try{seen=JSON.parse(localStorage.getItem(SEEN_KEY)||'{}')||{}}catch(_){}
function homeKey(row){return [row.federation||'HC',row.iso,row.competition,row.home,row.away].map(norm).join('|')}
function homeLeague(row){return String(row.leagueId||row.league||row.liga||({'NACIONAL CATALANA MASCULINA':'4774','NACIONAL CATALANA FEMENINA':'4775'}[norm(row.competition)])||'').replace(/^HE:/,'')}
function homePacket(row){
 const league=homeLeague(row);
 if(row.federation==='WS'){const w=window.ZonaOKFederacions?.wsEvents(row);return w?{incidents:w.events,observedAt:w.capturedAt}:null}
 if(row.federation==='HE')return selectHE(heArchive,row,league,String(row.officialMatchId||row.matchId||'').replace(/^HE:/,''));
 if(!['4774','4775'].includes(league))return null;
 return select(archive,row,league,officialId(row,row.actaUrl));
}
function homeFingerprint(m,row){
 if(!m)return '';
 const events=(m.incidents||[]).map(e=>[e.event,e.period,e.matchClock||e.minute||e.time,e.team,e.player||e.playerName,e.description,e.score,e.details].map(v=>JSON.stringify(v??'')).join('|')).sort();
 const half=halfTime(m,row);
 const values=[events,officialStart(m),officialFinal(m),half.reached,half.secondStarted,m.teamFouls?.home,m.teamFouls?.away];
 if(!events.length&&!officialStart(m)&&!half.reached&&!officialFinal(m)&&m.teamFouls?.home==null&&m.teamFouls?.away==null)return '';
 const value=JSON.stringify(values);let hash=2166136261;for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
 return (hash>>>0).toString(36)+':'+events.length;
}
function homeRemember(row,m){
 const mark=homeFingerprint(m,row);if(!mark)return;
 const key=homeKey(row);delete seen[key];seen[key]=mark;
 const keys=Object.keys(seen);for(const old of keys.slice(0,Math.max(0,keys.length-256)))delete seen[old];
 try{localStorage.setItem(SEEN_KEY,JSON.stringify(seen))}catch(_){}
 window.dispatchEvent(new Event('zonaok:incidents-seen'));
}
function homeState(row){
 const m=homePacket(row),mark=homeFingerprint(m,row),league=homeLeague(row);
 const live=window.ZonaOKMatchLiveLabel?.(row)==='LIVE';
 const supported=row.federation==='HE'||['4774','4775'].includes(league);
 return {available:!!mark||(live&&supported),unseen:!!mark&&seen[homeKey(row)]!==mark};
}
function openHome(row){
 if(row.federation==='WS'){
  const m=homePacket(row);if(!m)return false;
  if(window.ZonaOKWSActa?.open(row,'','Incidències')){const detail=document.querySelector('#zok-ws-report-dialog details');if(detail)detail.open=true;homeRemember(row,m);return true;}
  const d=el('dialog','zok-af-dialog zok-li-dialog');style();
  const head=el('header','zok-af-header'),close=el('button','zok-af-close','←');close.type='button';close.setAttribute('aria-label','Torna enrere');close.onclick=()=>d.close();head.append(el('strong','','Incidències WS'),close);
  const body=el('div','zok-af-body'),list=el('ol');for(const e of m.incidents||[])list.append(el('li','',[e.period,e.matchClock,e.team,e.description].filter(Boolean).join(' · ')));
  body.append(el('h2','',row.home+' – '+row.away),list);d.append(head,body);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});showInApp(d);homeRemember(row,m);return true;
 }
 return open(row,row.actaUrl,homeLeague(row));
}

window.ZonaOKLiveIncidents={open,readArchive,renderTimeline,incidentScore,overlayScore,homeState,openHome};
void refreshScores();setInterval(refreshScores,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshScores()});
})();
