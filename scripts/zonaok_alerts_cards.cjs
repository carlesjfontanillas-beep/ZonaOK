'use strict';
// Compact projection of already public official FCP acta card fields. Never
// publishes a disciplinary verdict, user annotations, private data or inferred zeroes.
const {createLookup}=require('./zonaok_alerts_lookup.cjs');
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const id=v=>/^\d+$/.test(String(v||''));
const date=v=>/^20\d\d-\d\d-\d\d$/.test(String(v||''));
const number=v=>Number.isInteger(v)&&v>=0;
const key=(l,m)=>String(l)+'|'+String(m);
function category(label){
 const n=norm(label);
 if(/\b(COPA|CAMPIONAT|CAMPEONATO|FASES? FINALS?|GOLDEN CAT|FASE DE GRUPS|TORNEIG|OK LIGA|OK LLIGA)\b/.test(n))return '';
 if(/PLAY OFF|PLAYOFF|ELIMINATORIA/.test(n)&&!/ASCENS|DESCENS/.test(n))return '';
 const youth=n.match(/\b(PREBENJAMI|BENJAMI|ALEVI|INFANTIL|JUVENIL|JUNIOR|MINIFEM)\b/);if(youth)return youth[1];
 const fem=n.match(/\bFEM\s*(11|13|15|17|19)\b/);if(fem)return 'FEM '+fem[1];
 const senior=n.match(/\b([123])\s*(?:A\s+)?CATALANA\b/);if(senior)return senior[1]+' CATALANA'+(/FEMENINA/.test(n)?' FEMENINA':'');
 if(/NACIONAL CATALANA/.test(n))return 'NACIONAL CATALANA'+(/FEMENINA/.test(n)?' FEMENINA':' MASCULINA');
 if(/MASTER\s*50/.test(n))return 'MASTER 50';
 if(/\b(LCV|VETERANS)\b/.test(n))return 'VETERANS';
 return '';
}
function finalState(f){const n=norm(f.status);if(/AJORN|SUSP|CANCEL|ANUL|ABANDON|APLAZ|LIVE|EN JOC|EN DIRECTE/.test(n))return false;
 return number(f.homeScore)&&number(f.awayScore)&&(/FINAL|ACABAT|FINISHED/.test(n)||f.actaState==='available'||f.actaState==='administrative'||f.actaState==='partial'||!!f.scoreSource&&!!f.scoreUpdatedAt);
}
function officialUrl(v,l,m){try{const u=new URL(v);return u.origin==='https://www.hoqueipatins.fecapa.cat'&&u.searchParams.get('liga')===String(l)&&u.searchParams.get('partido')===String(m)}catch{return false}}
function rawCount(s,k){
 if(!Object.hasOwn(s,k))return null;
 const v=String(s[k]??'').trim();if(v==='')return 0;
 return /^\d$/.test(v)&&Number(v)<=3?Number(v):null;
}
// The master is a season candidate, not an assurance of a complete acta.
// A FCP roster may be used for absence ONLY when the maintenance importer
// verified all summary/official rows for this exact fixture revision.
function verifiedRosterRevision(f,entry){
 if(entry?.status!=='verified'||entry.partial===true||entry.incompleteReason||!entry.checkedAt||f.actaState!=='available')return false;
 try{const x=JSON.parse(entry.fingerprint);return Array.isArray(x)&&x.length===5&&x[0]===f.homeScore&&x[1]===f.awayScore&&norm(x[2])===norm(f.status)&&x[3]===f.actaState&&x[4]===f.actaUrl;}catch{return false;}
}
function projectPresence(rec,roster,names){
 if(!roster)return;
 rec.presence=[0,1].map(side=>roster.filter(x=>x[1]===side&&Object.hasOwn(names,x[0])).map(x=>x[0]).sort());
}
function build(master,catalog,lookupSink,maintenance){
 if(master.schema!=='zonaok-jugadors-v1'||master.source!=='FECAPA'||!master.players||!master.matchAppearances)throw Error('Invalid public player master');
 const season=String(catalog.season||'');if(!/^20\d\d\/20\d\d$/.test(season))throw Error('Unknown season');
 const lookup=lookupSink&&createLookup('HC',season,'FECAPA',master.updatedAt||'');
 const rows=new Map(),futureNoId=[],ambiguous=new Set(),clubByTeam=new Map(),teamIdsByName=new Map();
 for(const m of Object.values(master.memberships||{})){
  if(m.seasonId!==master.seasonId||!m.teamName||!m.clubName||!id(m.leagueId))continue;
  const k=key(m.leagueId,norm(m.teamName));if(!clubByTeam.has(k))clubByTeam.set(k,new Set());clubByTeam.get(k).add(m.clubName);
  const exact=key(k,norm(m.groupName));if(id(m.teamFilterId)){for(const q of [k,exact]){if(!teamIdsByName.has(q))teamIdsByName.set(q,new Set());teamIdsByName.get(q).add(String(m.teamFilterId))}}
 }
 for(const f of catalog.matches||[]){
  const n=norm(f.competition),short=/^(?:FASES? FINALS? |FASE DE GRUPS )?(?:COPA CATALANA|COPA FEDERACIO|CAMPIONAT (?:DE )?CATALUNYA)|^FASES? FINALS? (?:FRIT RAVICH |LLIGA CATALANA)/.test(n)&&!/GOLDEN CAT|TORNEIG/.test(n);
  const c=category(f.competition)||(short?'Fase final · '+f.competition:'');if(!c||!date(f.iso)||!f.home||!f.away||f.friendly||f.isFriendly)continue;
  const start=season.slice(0,4);if(f.iso<start+'-07-01'||f.iso>=season.slice(5)+'-07-01')continue;
  const status=norm(f.status);if(/AJORN|APLAZ|CANCEL|ANUL|ABANDON|SUSP/.test(status))continue;
  const l=String(f.leagueId||''),m=String(f.matchId||'');const clubs=[f.home,f.away].map(n=>{const values=clubByTeam.get(key(l,norm(n)));return values?.size===1?[...values][0]:''});
  const teams=[f.home,f.away].map(n=>{const k=key(l,norm(n)),group=teamIdsByName.get(key(k,norm(f.competition))),all=teamIdsByName.get(k),v=group?.size===1?group:all?.size===1?all:null;return v?'HC:'+c+':'+[...v][0]:'HC:'+c+':'+norm(f.competition)+':'+norm(n)});
  const phase=short?'short':'regular',phaseKey=short?n.replace(/^FASES? FINALS? |^FASE DE GRUPS /,''):'regular';
  const rec={teams:short?[f.home,f.away].map(name=>'HC:short:'+phaseKey+':'+norm(name)):teams,phase,phaseKey,id:id(l)&&id(m)?key(l,m):'',league:String(l),match:String(m),date:f.iso,time:/^\d\d:\d\d$/.test(f.time||'')?f.time:'',category:c,competition:f.competition,home:f.home,away:f.away,clubs,final:finalState(f),state:f.actaState||'',cards:[],covered:false};
  if(rec.id){
   if(rows.has(rec.id)){ambiguous.add(rec.id);continue;}rows.set(rec.id,{rec,f,sideRows:[0,0],sideIncomplete:[false,false],seen:new Map(),lookupSeen:new Map(),rosterBad:false});
  }else if(!rec.final)futureNoId.push(rec);
 }
 const names={};
 for(const a of Object.values(master.matchAppearances)){
  if(a.seasonId!==master.seasonId)continue;
  const k=key(a.leagueId,a.matchId),entry=rows.get(k);if(!entry||ambiguous.has(k))continue;
  if(!id(a.playerId)||!['home','away'].includes(a.side)||!['listed','played'].includes(a.participation)||!['FECAPA:acta_oficial','FECAPA:acta_resum'].includes(a.source)){entry.rosterBad=true;continue;}
  const {rec,f}=entry,side=a.side==='home'?0:1;
  if(!rec.final||f.actaState!=='available'||!officialUrl(a.actaUrl,a.leagueId,a.matchId)||!officialUrl(f.actaUrl,a.leagueId,a.matchId)||norm(a.teamName)!==norm(side?f.away:f.home)){entry.rosterBad=true;continue;}
  if(!Object.keys(a.fecapaFields?.summary||{}).length||!Object.keys(a.fecapaFields?.official||{}).length)entry.rosterBad=true;
  const p=master.players[a.playerId],s=a.fecapaFields?.summary||{};
  if(!p||!p.name||p.playerId!==a.playerId){entry.sideIncomplete[side]=true;continue;}
  const b=rawCount(s,'TB'),r=rawCount(s,'TR'),y=rawCount(s,'TA');
  if(lookup){
   const values=[a.playerId,side,...[['yellowCards',y],['blueCards',b],['redCards',r]].map(([k,v])=>a.stats?.[k]!=null&&a.stats[k]!==v?null:v)];
   if(entry.lookupSeen.has(a.playerId)&&JSON.stringify(entry.lookupSeen.get(a.playerId))!==JSON.stringify(values))entry.lookupSeen.set(a.playerId,null);
   else if(!entry.lookupSeen.has(a.playerId))entry.lookupSeen.set(a.playerId,values);
  }
  // Never assume a blank field is zero unless that official column exists.
  // When the parsed and raw values disagree the row is partial, not guessed.
  if(b===null||r===null||a.stats?.blueCards!=null&&a.stats.blueCards!==b||a.stats?.redCards!=null&&a.stats.redCards!==r){entry.sideIncomplete[side]=true;continue;}
  const card=[a.playerId,side,b,r,y];
  if(entry.seen.has(a.playerId)){const first=entry.seen.get(a.playerId);if(JSON.stringify(first)!==JSON.stringify(card)){entry.sideIncomplete[0]=entry.sideIncomplete[1]=true;entry.seen.set(a.playerId,null);}continue;}
  entry.seen.set(a.playerId,card);entry.sideRows[side]++;
  if(b||r)names[a.playerId]=p.name;
 }
 const matches=[];
 for(const [k,e] of rows){
  if(ambiguous.has(k))continue;
  e.rec.covered=e.rec.final&&e.sideRows.every(n=>n>0)&&!e.sideIncomplete.some(Boolean);
  e.rec.cards=[...e.seen.values()].filter(a=>a&&(a[2]||a[3]));
  if(e.rec.covered&&!e.rosterBad&&verifiedRosterRevision(e.f,maintenance?.matches?.[k]))projectPresence(e.rec,[...e.seen.values()].filter(Boolean),names);
  if(lookup)for(const v of e.lookupSeen.values())if(v)lookup.appearance(v[0],master.players[v[0]].name,e.rec,v[1],v[2],v[3],v[4]);
  matches.push(e.rec);
 }
 // No ID means no disciplinary source; only expose dated future fixture as a
 // schedule candidate. Duplicate identical fixtures are removed.
 const known=new Set(matches.map(f=>[f.date,f.time,norm(f.competition),norm(f.home),norm(f.away)].join('|')));
 for(const f of futureNoId){const k=[f.date,f.time,norm(f.competition),norm(f.home),norm(f.away)].join('|');if(!known.has(k)){known.add(k);matches.push(f)}}
 const byPhase=new Map();for(const f of matches)if(f.phase==='short'){if(!byPhase.has(f.phaseKey))byPhase.set(f.phaseKey,[]);byPhase.get(f.phaseKey).push(f)}
 for(const fs of byPhase.values()){const teams=new Map();for(const f of fs)for(const t of f.teams)teams.set(t,(teams.get(t)||0)+1);const bounded=teams.size>1&&Math.max(...teams.values())<=6;for(const f of fs){f.phase=bounded?'short':'unverified';f.phaseEnded=bounded&&fs.every(x=>x.final);}}
 matches.sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time)||a.id.localeCompare(b.id));
 if(lookup){
  const byLeagueTeam=new Map();for(const f of matches)for(const side of [0,1]){
   const k=key(f.league,norm(side?f.away:f.home));if(!byLeagueTeam.has(k))byLeagueTeam.set(k,new Map());
   byLeagueTeam.get(k).set(f.teams[side]+'|'+f.competition,[f,side]);
  }
  for(const m of Object.values(master.memberships||{})){
   const p=master.players[m.playerId];if(m.seasonId!==master.seasonId||!p?.name||!m.teamName||!id(m.playerId))continue;
   const opts=byLeagueTeam.get(key(m.leagueId,norm(m.teamName)));
   const exact=opts&&[...opts.values()].filter(([f])=>norm(f.competition)===norm(m.groupName));
   const pair=exact?.length===1?exact[0]:opts?.size===1?[...opts.values()][0]:null;
   if(pair)lookup.member(m.playerId,p.name,...pair);
   else {const competition=m.groupName||m.leagueName;if(!competition)continue;
    lookup.member(m.playerId,p.name,{teams:['HC:directory:'+m.leagueId+':'+(m.teamFilterId||norm(m.teamName))],home:m.teamName,competition,category:category(competition)||m.leagueName||competition},0);
   }
  }
  lookupSink.packet=lookup.finish();
 }
 return {schema:'zonaok-cards-hc-v1',season,source:'FECAPA',asOf:master.updatedAt||'',agendaAsOf:catalog.updatedAt||'',coverageVerified:master.coverageVerified===true,names,matches};
}
// RFEP 2026/27 art. 23: validated league reports only, separated from
// FCP identities and cycles. Cup/playoff phase rules are not inferred.
function buildHE(acts,agenda,results,season,lookupSink){
 if(acts.source!=='RFEP'||!Array.isArray(acts.rows)||!Array.isArray(agenda.rows)||!Array.isArray(results.rows))throw Error('Invalid RFEP public packet');
 const rows=new Map(),conflicts=new Set();const names={};
 const lookup=lookupSink&&createLookup('HE',season,'RFEP',acts.capturedAt||'');
 for(const [f,isResult] of [...agenda.rows.map(x=>[x,false]),...results.rows.map(x=>[x,true])]){
  const n=norm(f.competition),state=norm(f.status);
  const stage=norm([f.competition,f.round,f.phase].filter(Boolean).join(' ')),playoff=/PLAY OFF|PLAYOFF|FASE FINAL|ELIMINATORIA|CUARTOS DE FINAL|SEMIFINAL/.test(stage);
  if(!/^OK LIGA (MASCULINA|IBERDROLA|PLATA|BRONCE)/.test(n)||/COPA/.test(n)||!date(f.iso)||!id(f.leagueId)||!f.home||!f.away||/DESCANSO/.test(norm(f.home)+' '+norm(f.away))||/AJORN|APLAZ|CANCEL|ANUL|ABANDON|SUSP/.test(state))continue;
  const k=id(f.matchId)?key(f.leagueId,f.matchId):'schedule|'+[f.leagueId,f.iso,f.time,norm(f.home),norm(f.away)].join('|'),final=isResult&&number(f.homeScore)&&number(f.awayScore)||finalState(f);
  if(final&&!id(f.matchId))continue;
  if(!final&&(f.scheduleConfirmed===false||f.dateProvisional===true||f.timeProvisional===true))continue;
  const old=rows.get(k);if(old&&old.final&&!final)continue;
  if(old&&old.final&&final&&(old.f.homeScore!==f.homeScore||old.f.awayScore!==f.awayScore||norm(old.f.home)!==norm(f.home)||norm(old.f.away)!==norm(f.away))){conflicts.add(k);continue;}
  const rec={phase:playoff||old?.rec.phase==='playoff'?'playoff':'regular',phaseKey:playoff||old?.rec.phase==='playoff'?'playoff':'regular',id:id(f.matchId)?k:'',league:String(f.leagueId),match:id(f.matchId)?String(f.matchId):'',date:f.iso,time:/^\d\d:\d\d$/.test(f.time||'')?f.time:'',category:f.competition,competition:f.competition,home:f.home,away:f.away,clubs:[f.home,f.away],teams:[f.homeTeamId,f.awayTeamId].map((v,i)=>id(v)?'HE:'+f.leagueId+':'+v:'HE:'+f.leagueId+':'+norm(i?f.away:f.home)),final,covered:false,cards:[],state:''};
  rows.set(k,{f,rec});
 }
 const visited=new Set(),verifiedRosters=new Map();
 const actCounts=new Map();for(const a of acts.rows){const k=key(a.leagueId,a.matchId);actCounts.set(k,(actCounts.get(k)||0)+1);}
 for(const a of acts.rows){
  const k=key(a.leagueId,a.matchId),x=rows.get(k);
  if(!x||!x.rec.final||conflicts.has(k)||a.officialValidated!==true||a.official?.validated!==true||!Array.isArray(a.official.rows)||!Array.isArray(a.summary?.rows)||visited.has(k))continue;
  visited.add(k);const {rec,f}=x,official=a.official;
  if(official.teams?.home?.score!==f.homeScore||official.teams?.away?.score!==f.awayScore)continue;
  const sides=[0,0],seen=new Set(),lookupSeen=new Map(),roster=[];let valid=true;
  const summary=new Map(a.summary.rows.map(row=>[String(row.playerId)+'|'+row.side,row]));
  for(const p of official.rows){
   const pid=String(p.playerId||''),side=p.side==='home'?0:p.side==='away'?1:-1,m=summary.get(pid+'|'+p.side);
   if(!id(pid)||!p.name||side<0||!p.stats||!m?.stats||norm(p.teamName)!==norm(side?f.away:f.home)||seen.has(pid)){if(seen.has(pid))lookupSeen.set(pid,null);valid=false;continue;}
   seen.add(pid);sides[side]++;roster.push(['HE:'+pid,side]);
   const b=p.stats.blueCards??0,r=p.stats.redCards??0,y=p.stats.yellowCards??0;
   if(lookup)lookupSeen.set(pid,[p.name,side,...[['yellowCards',y],['blueCards',b],['redCards',r]].map(([k,v])=>number(v)&&v<=3&&v===(m.stats[k]??0)?v:null)]);
   if(![b,r,y].every(v=>number(v)&&v<=3)||b!==(m.stats.blueCards??0)||r!==(m.stats.redCards??0)){valid=false;continue;}
   if(b||r){const i='HE:'+pid;names[i]=p.name;rec.cards.push([i,side,b,r,y]);}
  }
  if(lookup)for(const [pid,p] of lookupSeen)if(p)lookup.appearance('HE:'+pid,p[0],rec,...p.slice(1));
  rec.covered=valid&&sides.every(t=>t>0);rec.state='available';
  if(actCounts.get(k)===1&&rec.covered&&summary.size===a.summary.rows.length&&summary.size===official.rows.length&&a.summaryRowCount===summary.size)verifiedRosters.set(k,roster);
 }
 for(const [k,x] of rows)if(!conflicts.has(k))projectPresence(x.rec,verifiedRosters.get(k),names);
 const matches=[...rows].filter(([k])=>!conflicts.has(k)).map(([,x])=>x.rec).sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time));
 if(lookup){
  const byLeagueTeam=new Map();for(const f of matches)for(const side of [0,1]){const k=key(f.league,norm(side?f.away:f.home));if(!byLeagueTeam.has(k))byLeagueTeam.set(k,[f,side]);}
  for(const p of lookupSink.roster?.rows||[]){
   if(!p.profileValidated||!id(p.playerId)||!p.name||!p.teamName||!p.competition)continue;
   const pair=byLeagueTeam.get(key(p.leagueId,norm(p.teamName)));
   if(pair)lookup.member('HE:'+p.playerId,p.name,...pair);
   else lookup.member('HE:'+p.playerId,p.name,{teams:['HE:'+p.leagueId+':'+(p.teamId||norm(p.teamName))],home:p.teamName,competition:p.competition,category:p.competition},0);
  }
  lookupSink.packet=lookup.finish();
 }
 return {schema:'zonaok-cards-he-v1',season,source:'RFEP',asOf:acts.capturedAt||'',agendaAsOf:agenda.capturedAt||'',coverageVerified:false,names,matches};
}
module.exports={build,buildHE,category};
