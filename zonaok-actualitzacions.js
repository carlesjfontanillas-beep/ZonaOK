/* ZonaOK — resum de dades publicades, no de miralls ni del rellotge local. */
(function(root){
'use strict';
const num=v=>Number.isInteger(v)&&v>=0;
const norm=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/\s+/g,' ').trim();
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
const latest=xs=>xs.filter(stamp).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||null;
const score=r=>num(r.homeScore)&&num(r.awayScore);
const text=v=>typeof v==='string'?v.trim():'';
const matchId=r=>[r.matchId,r.idp,r.id].some(v=>/^\d{4,10}$/.test(String(v??'').trim()));
function categoryName(group){
 return group.replace(/\s+(?:GRUP|GRUPO|GROUP)\s+[A-Z0-9]+$/i,'').replace(/(\b(?:OR|PLATA|BRONZE|BRONCE|GOLD|SILVER))\s+\d+$/i,'$1').trim()||group;
}
function hcAge(v){
 const n=norm(v);if(/\b(?:PB|PREBENJAMI|PREBENJAMIN|INICIACIO|INICIACION)\b/.test(n))return 8;
 if(/\bMINIFEM\b/.test(n))return 9;
 if(/\bBENJAMI[N]?\b/.test(n))return 10;
 if(/\bALEVI[N]?\b/.test(n))return 12;
 if(/\bINFANTIL\b/.test(n))return 14;
 if(/\b(?:JUVENIL|CADET|CADETE)\b/.test(n))return 16;
 if(/\bJUNIOR\b/.test(n))return 19;
 const x=n.match(/\b(?:FEM(?:ENI|ENINO|ENINA)?|SUB|U)\s*(\d{1,2})\b/);if(x)return +x[1];
 if(/\b(?:VETERANS?|VETERANOS?|LCV|MASTER)\b/.test(n))return 40;
 if(/\b(?:SENIOR|CATALANA|NACIONAL|OK LIGA|IBERDROLA|ESTATAL|ABSOLUT[AA]?)\b/.test(n))return 30;
 return 99;
}
function hcKey(v){return norm(v).replace(/\bFASE\s*(\d+)/g,'FASE $1').replace(/\s*-\s*/g,'-')}
function hcPath(label){
 const n=hcKey(label);
 let category='',age=hcAge(n);
 if(/\b(?:PB|PREBENJAMI|PREBENJAMIN)\b/.test(n))category='PREBENJAMÍ';
 else if(/\bBENJAMI[N]?\b/.test(n))category='BENJAMÍ';
 else if(/\bALEVI[N]?\b/.test(n))category='ALEVÍ';
 else if(/\bINFANTIL\b/.test(n))category='INFANTIL';
 else if(/\bJUVENIL\b/.test(n))category='JUVENIL';
 else if(/\bJUNIOR\b/.test(n))category='JÚNIOR';
 else if(/\bMINIFEM\b/.test(n))category='MINIFEM';
 else {const fem=n.match(/\bFEM\s*(\d{1,2})\b/);if(fem)category='FEM '+fem[1]}
 if(!category){const base=categoryName(label);return hcKey(base)===n?[label]:[base,label]}
 const path=[category];
 const tier=n.match(/\b(?:PLATA-BRONZE|PLATA-BRONCE|ORO|OR|PLATA|BRONZE|BRONCE|INICIACIO|INICIACION)\b/);
 if(tier)path.push(tier[0].replace('ORO','OR').replace('BRONCE','BRONZE').replace('INICIACION','INICIACIÓ').replace('INICIACIO','INICIACIÓ').replace('INICIACIÓÓ','INICIACIÓ'));
 if(category==='PREBENJAMÍ'||category==='BENJAMÍ'){
  const region=n.match(/\b(?:BCN|BARCELONA|GIRONA|LLEIDA|TARRAGONA)\b/);
  if(region)path.push(region[0]==='BCN'?'BARCELONA':region[0]);
 }
 const phase=n.match(/\b(?:FASE\s*(\d+)|F(\d+)|(\d+)[ªA]?\s*FASE)\b/);
 const grp=n.match(/\b(?:GRUP|GRUPO|GROUP)\s+([A-Z0-9]+)$/)||(!phase&&tier?n.match(/\b(?:OR|ORO|PLATA|BRONZE|BRONCE|INICIACIO|INICIACION)\s+(\d+)$/):null);
 if(phase||grp)path.push([phase?'Fase '+(phase[1]||phase[2]||phase[3]):'',grp?'Grup '+grp[1]:''].filter(Boolean).join(' · '));
 return path;
}
function compareHC(a,b){
 const tier=v=>{const n=norm(v);return n==='INICIACIO'?0:n==='OR'?1:n==='PLATA'?2:n==='PLATA-BRONZE'?3:n==='BRONZE'?4:5};
 return hcAge(a)-hcAge(b)||tier(a)-tier(b)||a.localeCompare(b,'ca',{numeric:true,sensitivity:'base'});
}
function buildHC(rows,groups,master){
 const roots=new Map(),records=new Map(),byLeague=new Map(),byMatch=new Map(),byTeam=new Map(),byTeamId=new Map();
 const available=!!master?.players&&!!master?.memberships;
 const actasAvailable=!!master?.matchAppearances&&typeof master.matchAppearances==='object';
 const female=v=>/\b(?:MINIFEM|FEM\s*\d{1,2}|FEMENI|FEMENINA|FEMENINO)\b/.test(norm(v));
 const addIndex=(map,key,rec)=>{if(!key)return;if(!map.has(key))map.set(key,new Set());map.get(key).add(rec)};
 const node=(name)=>({name,total:0,results:0,players:new Set(),children:new Map()});
 const ensure=label=>{
  const k=hcKey(label);if(records.has(k))return records.get(k);
  let parent=roots;const path=[];
  for(const name of hcPath(label)){const nk=hcKey(name);if(!parent.has(nk))parent.set(nk,node(name));const x=parent.get(nk);path.push(x);parent=x.children}
  const rec={path,age:hcAge(path[0].name),female:female(label)||female(path[0].name)};records.set(k,rec);return rec;
 };
 for(const r of rows||[]){
  const label=text(r.competition)||'Sense categoria',rec=ensure(label),league=String(r.leagueId||'');
  for(const x of rec.path){x.total++;if(score(r))x.results++}
  if(league){addIndex(byLeague,league,rec);if(r.matchId)addIndex(byMatch,league+'|'+r.matchId,rec);for(const team of [r.home,r.away])if(team)addIndex(byTeam,league+'|'+hcKey(team),rec)}
 }
 for(const g of groups||[]){
  const rec=records.get(hcKey(g.name)),league=String(g.leagueId||'');if(!rec||!league)continue;
  addIndex(byLeague,league,rec);
  for(const t of g.standings||[]){if(t.teamId)addIndex(byTeamId,league+'|'+t.teamId,rec);if(t.team)addIndex(byTeam,league+'|'+hcKey(t.team),rec)}
 }
 if(available){
  const people=new Map(),validId=p=>p&&Object.prototype.hasOwnProperty.call(master.players,p.playerId)&&(!master.seasonId||p.seasonId===master.seasonId);
  const state=v=>/\b(?:OK LIGA|IBERDROLA|ESTATAL|RFEP)\b/.test(norm(v));
  const person=id=>{if(!people.has(id))people.set(id,{age:99,assignments:[]});return people.get(id)};
  const intersect=(a,b)=>a.filter(x=>b.includes(x));
  const record=(p,recs,age)=>{const entry=person(p.playerId);entry.age=Math.min(entry.age,age);if(recs.length){const common=recs.map(r=>r.path).reduce(intersect);if(common.length)entry.assignments.push({age,nodes:common})}};
  for(const m of Object.values(master.memberships)){
   if(!validId(m)||state(m.groupName)||state(m.leagueName))continue;
   const league=String(m.leagueId||''),all=[...(byLeague.get(league)||[])].filter(r=>!state(r.path[0].name));
   if(female(m.groupName)||female(m.leagueName))continue;
   const exact=records.get(hcKey(m.groupName||m.leagueName)),teamId=[...(byTeamId.get(league+'|'+m.teamFilterId)||[])],team=[...(byTeam.get(league+'|'+hcKey(m.teamName))||[])];
   let recs=exact&&all.includes(exact)?[exact]:teamId.length?teamId:team.length?team:all;
   recs=recs.filter(r=>!state(r.path[0].name)&&!r.female);
   if(!recs.length&&all.some(r=>r.female))continue;
   const ages=recs.map(r=>r.age),age=Math.min(hcAge(m.groupName),hcAge(m.leagueName),...ages);
   record(m,recs.filter(r=>r.age===age),age);
  }
  for(const a of Object.values(master.matchAppearances||{})){
   if(!a?.playerId||master.seasonId&&a.seasonId!==master.seasonId)continue;
   const recs=[...(byMatch.get(String(a.leagueId||'')+'|'+a.matchId)||[])].filter(r=>!state(r.path[0].name));
   if(['listed','played'].includes(a.participation)){
    const femaleRecs=recs.filter(r=>r.female);
    if(femaleRecs.length){const common=femaleRecs.map(r=>r.path).reduce(intersect);for(const x of common)x.players.add(String(a.playerId))}
   }
   const mixed=recs.filter(r=>!r.female);
   if(validId(a)&&mixed.length){const age=Math.min(...mixed.map(r=>r.age));record(a,mixed.filter(r=>r.age===age),age)}
  }
  for(const [id,p] of people)for(const a of p.assignments)if(a.age===p.age)for(const x of a.nodes)x.players.add(id);
 }
 const flatten=(map,isFemale=false)=>[...map.values()].sort((a,b)=>compareHC(a.name,b.name)).map(x=>{const f=isFemale||female(x.name);return {name:x.name,total:x.total,results:x.results,players:available&&(!f||actasAvailable)?x.players.size:null,groups:flatten(x.children,f)}});
 const fem=node('FEM');
 for(const [key,x] of roots){
  if(!/^(?:MINIFEM|FEM\s*\d{1,2})$/.test(norm(x.name)))continue;
  fem.children.set(key,x);fem.total+=x.total;fem.results+=x.results;
  for(const id of x.players)fem.players.add(id);
  roots.delete(key);
 }
 const nacional=node('NACIONAL CATALANA');
 for(const [key,x] of roots){
  const n=norm(x.name);
  if(!/^NACIONAL CATALANA(?: MASCULINA| FEMENINA)?$/.test(n))continue;
  const name=n.endsWith('FEMENINA')?'FEMENINA':n.endsWith('MASCULINA')?'MASCULINA':x.name;
  nacional.children.set(key,{...x,name});nacional.total+=x.total;nacional.results+=x.results;
  for(const id of x.players)nacional.players.add(id);
  roots.delete(key);
 }
 const veterans=node('VETERANS'),golden=node('GOLDEN CAT');
 const mergeNode=(parent,key,x)=>{parent.children.set(key,x);parent.total+=x.total;parent.results+=x.results;for(const id of x.players)parent.players.add(id)};
 for(const [key,x] of roots){
  const n=norm(x.name);
  if(/\b(?:LCV|VETERANS?|VETERANOS?|MASTER|MASTERS)\b/.test(n)){
   mergeNode(veterans,key,x);roots.delete(key);continue;
  }
  if(/\bGOLDEN\s*CAT\b|\bGOLDENCAT\b/.test(n)){
   const category=/\bYOUTH\b/.test(n)?'YOUTH GOLDEN CAT':/\bFEMENIN[AI]\b/.test(n)?'FEMENINA':/\bMASCULIN[AI]\b/.test(n)?'MASCULINA':x.name;
   const ck=norm(category);
   if(!golden.children.has(ck))golden.children.set(ck,node(category));
   const section=golden.children.get(ck);
   const name=/FASES? FINALS?/.test(n)?'Fases finals':/FASE DE GRUPS/.test(n)?'Fase de grups':x.name;
   mergeNode(section,key,{...x,name});golden.total+=x.total;golden.results+=x.results;for(const id of x.players)golden.players.add(id);
   roots.delete(key);
  }
 }
 if(veterans.children.size)roots.set('VETERANS',veterans);
 const lliga=node('LLIGA CATALANA'),supercopa=node('SUPERCOPA CATALANA');
 for(const [key,x] of roots){
  const n=norm(x.name);
  if(/\bSUPER\s*COPA CATALANA\b/.test(n)){
   const name=/\bFEMENINA\b/.test(n)?'FEMENINA':/\bMASCULINA\b/.test(n)?'MASCULINA':x.name;
   mergeNode(supercopa,key,{...x,name});roots.delete(key);continue;
  }
  if(/\bLLIGA CATALANA\b/.test(n)){
   const name=/\bFEMENINA\b/.test(n)?'FEMENINA':/\bPLATA\b/.test(n)?'PLATA':/\bFRIT RAVICH\b/.test(n)?'FRIT RAVICH':'MASCULINA';
   const ck=norm(name);
   if(!lliga.children.has(ck))lliga.children.set(ck,node(name));
   const section=lliga.children.get(ck);
   const phase=/FASES? FINALS?/.test(n)?'Fases finals':/FASE DE GRUPS/.test(n)?'Fase de grups':x.name;
   mergeNode(section,key,{...x,name:phase});lliga.total+=x.total;lliga.results+=x.results;for(const id of x.players)lliga.players.add(id);
   roots.delete(key);
  }
 }
 const result=flatten(roots);
 const cupSummary=(cup,sections)=>{
  if(!cup.children.size)return;
  const order=v=>v==='FRIT RAVICH'||v==='MASCULINA'?0:v==='FEMENINA'?1:v==='PLATA'?2:3;
  const groups=[...cup.children.values()].sort((a,b)=>order(a.name)-order(b.name)||compareHC(a.name,b.name)).map(x=>({name:x.name,total:x.total,results:x.results,players:available&&(x.name!=='FEMENINA'||actasAvailable)?x.players.size:null,groups:sections?flatten(x.children,x.name==='FEMENINA').sort((a,b)=>{const phase=v=>v==='Fase de grups'?0:v==='Fases finals'?1:2;return phase(a.name)-phase(b.name)||compareHC(a.name,b.name)}):flatten(x.children,x.name==='FEMENINA')}));
  const pos=result.findIndex(x=>hcAge(x.name)>=40);
  result.splice(pos<0?result.length:pos,0,{name:cup.name,total:cup.total,results:cup.results,players:available&&actasAvailable?cup.players.size:null,groups});
 };
 cupSummary(lliga,true);cupSummary(supercopa,false);
 if(golden.children.size){
  const sections=[...golden.children.values()].sort((a,b)=>{const order=v=>v==='MASCULINA'?0:v==='FEMENINA'?1:v==='YOUTH GOLDEN CAT'?2:3;return order(a.name)-order(b.name)||compareHC(a.name,b.name)});
  const groups=sections.map(x=>({name:x.name,total:x.total,results:x.results,players:available&&(x.name!=='FEMENINA'||actasAvailable)?x.players.size:null,groups:flatten(x.children,x.name==='FEMENINA').sort((a,b)=>{const phase=v=>v==='Fase de grups'?0:v==='Fases finals'?1:2;return phase(a.name)-phase(b.name)||compareHC(a.name,b.name)})}));
  const pos=result.findIndex(x=>hcAge(x.name)>=40);
  result.splice(pos<0?result.length:pos,0,{name:golden.name,total:golden.total,results:golden.results,players:available&&actasAvailable?golden.players.size:null,groups});
 }
 if(nacional.children.size){
  const groups=flatten(nacional.children).sort((a,b)=>a.name==='MASCULINA'?-1:b.name==='MASCULINA'?1:compareHC(a.name,b.name));
  const summary={name:nacional.name,total:nacional.total,results:nacional.results,players:available&&actasAvailable?nacional.players.size:null,groups};
  const pos=result.findIndex(x=>hcAge(x.name)>=30);
  result.splice(pos<0?result.length:pos,0,summary);
 }
 if(fem.children.size){
  const summary={name:fem.name,total:fem.total,results:fem.results,players:available&&actasAvailable?fem.players.size:null,groups:flatten(fem.children,true)};
  const pos=result.findIndex(x=>hcAge(x.name)>19);
  result.splice(pos<0?result.length:pos,0,summary);
 }
 return result;
}
function hePlayerCounts(cats,pr){
 const index=new Map(),byName=new Map();
 for(const c of cats.values()){
  c.players=Array.isArray(pr)?0:null;
  c.playerIds=new Set();
  for(const id of c.leagueIds||[]){if(!index.has(id))index.set(id,new Set());index.get(id).add(c)}
  byName.set(norm(c.name),c);
 }
 if(Array.isArray(pr))for(const p of pr){
  if(!p.playerId)continue;
  const candidates=index.get(String(p.leagueId||'')),named=byName.get(norm(p.competition));
  const c=candidates?.size===1?[...candidates][0]:named&&(!candidates||candidates.has(named))?named:null;
  if(c)c.playerIds.add(String(p.playerId));
 }
 for(const c of cats.values()){if(Array.isArray(pr))c.players=c.playerIds.size;delete c.playerIds}
}
function compareHE(a,b){
 const level=v=>{const n=norm(v);return /\bOK\s*LIGA\b/.test(n)?(/\bPLATA\b/.test(n)?2:/\b(?:BRONZE|BRONCE)\b/.test(n)?3:0):/\b(?:IBERDROLA)\b/.test(n)?0:/\bSUPER\s*COPA\b/.test(n)?4:/\bCOPA\b/.test(n)?5:6};
 const gender=v=>/\b(?:FEMENINA|FEMENI|IBERDROLA)\b/.test(norm(v))?1:0;
 return level(a)-level(b)||gender(a)-gender(b)||a.localeCompare(b,'ca',{numeric:true,sensitivity:'base'});
}
function isHCRow(r){
 if(!r||r.federation==='HE'||r.source==='RFEP')return false;
 const state=v=>/^(?:OK\s*LIGA|IBERDROLA|COPA (?:DEL REY|DE LA REINA|DEL REI)|SUPER\s*COPA (?:DE ESPANA|D ESPANYA)|CAMPEONATO DE ESPANA|CAMPIONAT D ESPANYA|LIGA ESTATAL|LLIGA ESTATAL)(?: |$)/.test(norm(v).replace(/['’]/g,' '));
 return ![r.competition,r.name,r.category].some(state);
}
function summarize(doc,standings,master,hcState){
 const rows=Array.isArray(doc?.matches)?doc.matches.filter(isHCRow):null;
 const groups=standings?.competitions&&typeof standings.competitions==='object'?Object.values(standings.competitions).filter(isHCRow):null;
 const groupNames=new Map();
 for(const g of groups||[]){const k=norm(g.name),v=text(g.competition)||text(g.category);if(!k||!v)continue;if(groupNames.has(k)&&groupNames.get(k)!==v)groupNames.set(k,null);else if(!groupNames.has(k))groupNames.set(k,v)}
 const categories=new Map();
 let results=0,links=0,identified=0,verified=0,pending=0;
 for(const r of rows||[]){
  const group=text(r.competition)||'Sense categoria',key=norm(group),category=groupNames.get(key)||categoryName(group),ck=norm(category);
  if(!categories.has(ck))categories.set(ck,{name:category,total:0,results:0,links:0,identified:0,verified:0,groups:new Map()});
  const c=categories.get(ck);if(!c.groups.has(key))c.groups.set(key,{name:group,total:0,results:0,links:0,identified:0,verified:0});
  const g=c.groups.get(key);
  const hasScore=score(r),hasLink=!!text(r.actaUrl),hasActa=hasLink||matchId(r),hasAct=r.actaState==='available'&&hasActa;
  for(const x of [c,g]){x.total++;if(hasScore)x.results++;if(hasLink)x.links++;if(hasActa)x.identified++;if(hasAct)x.verified++}
  if(hasScore)results++;if(hasLink)links++;if(hasActa)identified++;if(hasAct)verified++;if(hasScore&&!hasAct)pending++;
 }
 const sort=(a,b)=>compareHC(a.name,b.name);
 const source=doc?.sources||{};
 const players=master?.players&&typeof master.players==='object'?Object.keys(master.players).length:null;
 const memberships=master?.memberships&&typeof master.memberships==='object'?Object.keys(master.memberships).length:null;
 const appearances=master?.matchAppearances&&typeof master.matchAppearances==='object'?Object.keys(master.matchAppearances).length:null;
 return {hcState,season:text(doc?.season),updatedAt:stamp(doc?.updatedAt),total:rows?rows.length:null,results:rows?results:null,links:rows?links:null,identified:rows?identified:null,verified:rows?verified:null,pending:rows?pending:null,players,memberships,appearances,groups:groups?groups.length:null,teams:groups?groups.reduce((n,g)=>n+(Array.isArray(g.standings)?g.standings.length:0),0):null,
 sources:{agenda:stamp(source.agenda?.capturedAt),directe:stamp(source.directe?.capturedAt),actes:latest([source.actes?.capturedAt,...(rows||[]).filter(r=>r.actaState==='available').map(r=>r.actaCheckedAt)]),classificacions:latest([standings?.capturedAt,...(groups||[]).map(g=>g.standingsAt)]),jugadors:stamp(master?.updatedAt)},categories:buildHC(rows,groups,master)};
}
if(typeof module!=='undefined'&&module.exports){module.exports={summarize,categoryName};return}
const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n};
const $=id=>document.getElementById(id),nf=new Intl.NumberFormat('ca-ES'),df=new Intl.DateTimeFormat('ca-ES',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Madrid'});
const fmt=v=>num(v)?nf.format(v):'—',date=v=>v?df.format(new Date(v)):'Sense data registrada';
const repo='https://github.com/carlesjfontanillas-beep/ZonaOK/actions/workflows/';
const workflows={
 HC:{live:'zonaok-hc-import-live.yml',data:'zonaok-hc-data.yml',night:'zonaok-nocturn-hc-coordinador.yml',agenda:'zonaok-nocturn-hc-agenda.yml',actes:'zonaok-nocturn-hc-actes.yml',classificacions:'zonaok-nocturn-hc-classificacions.yml',jugadors:'zonaok-nocturn-hc-jugadors.yml'},
 HE:{live:'zonaok-he-auto.yml',data:'zonaok-he-data.yml',night:'zonaok-nocturn-he-coordinador.yml',agenda:'zonaok-nocturn-he-agenda.yml',actes:'zonaok-nocturn-he-actes.yml',classificacions:'zonaok-nocturn-he-classificacions.yml',jugadors:'zonaok-nocturn-he-jugadors.yml'},
 WS:{live:'zonaok-ws-import-live.yml',data:'zonaok-ws-dades.yml',night:'zonaok-nocturn-ws-coordinador.yml',batch:'zonaok-nocturn-ws-dades.yml'},
 clock:'zonaok-live-clock.yml',push:'zonaok-push-events.yml'
};
const definitions=[
 ['agenda','Agenda TOTAL',s=>fmt(s.total)+' partits · temporada '+(s.season||'—')],
 ['directe','En directe / resultats',s=>fmt(s.results)+' partits amb marcador'],
 ['actes','Actes',s=>fmt(s.identified)+' identificades · '+fmt(s.verified)+' verificades'],
 ['classificacions','Classificacions',s=>fmt(s.groups)+' grups · '+fmt(s.teams)+' places d’equip'],
 ['jugadors','Jugadors',s=>fmt(s.players)+' jugadors · '+fmt(s.appearances)+' participacions']
];
function workflowLink(file,label,mode){
 const link=el('a','zok-dashboard-flash',label+' ↗');link.href=repo+file+'?ref=main';link.target='_blank';link.rel='noopener noreferrer';link.title=mode;link.setAttribute('aria-label',label+(mode?' · '+mode:''));return link;
}
function sourceRow(host,label,at,detail,file,mode,button='Importar'){
 const row=el('div','zok-dashboard-source'),info=el('div','zok-dashboard-info');
 info.append(el('strong','',label));if(at!==undefined)info.append(el('span','zok-dashboard-date',date(at)));if(detail)info.append(el('small','',detail));
 if(mode)info.append(el('small','',mode));
 row.append(info);if(file)row.append(workflowLink(file,button,mode||label));host.append(row);
}
const pushLanes=['hc-events','hc-incidents','he-events','he-incidents'];
let pushStatus={};
function pushSummary(laneStates,federation){
 const lanes=pushLanes.filter(l=>l.startsWith(federation.toLowerCase()+'-')),records=lanes.map(l=>laneStates[l]);
 if(records.some(x=>!x))return null;
 const items=records.flatMap(x=>Object.values(x.items));
 return {at:latest(items.filter(x=>x.status==='done').map(x=>x.ackAt)),done:items.filter(x=>x.status==='done').length,pending:items.filter(x=>x.status==='pending').length,blocked:items.filter(x=>x.status==='blocked').length,verified:latest(records.map(x=>x.storageVerifiedAt))};
}
function pushRow(host,federation){
 const p=pushSummary(pushStatus,federation);
 const detail=p?fmt(p.done)+' confirmats a la cua · '+fmt(p.pending)+' pendents · '+fmt(p.blocked)+' bloquejats':'Estat de les cues no disponible';
 const mode=p?(p.at?'Última confirmació del transport':'Cap confirmació registrada a la cua actual')+(p.verified?' · Emmagatzematge verificat: '+date(p.verified):''):'No s’ha pogut verificar l’enviament';
 sourceRow(host,'Notificacions push',p?.at||null,detail,workflows.push,mode,'Push');
}
async function loadPushStatus(){
 const base='https://raw.githubusercontent.com/carlesjfontanillas-beep/ZonaOK/zonaok-push-outbox/imports/push-outbox/';
 const results=await Promise.allSettled(pushLanes.map(async lane=>{
  const response=await fetch(base+lane+'.json?v='+Date.now(),{cache:'no-store',credentials:'omit'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const x=await response.json();
  if(x.schema!=='zonaok-push-outbox-v1'||x.lane!==lane||!x.items||typeof x.items!=='object'||Array.isArray(x.items))throw Error('Cua no vàlida');
  return x;
 }));
 pushStatus={};results.forEach((r,i)=>{if(r.status==='fulfilled')pushStatus[pushLanes[i]]=r.value});
 return pushLanes.filter(l=>!pushStatus[l]);
}
function workflowHeading(host,label){host.append(el('h3','zok-dashboard-cycle',label))}
function workflowRow(host,label,file,detail,button=label){
 sourceRow(host,label,undefined,detail,file,'',button);
}
function nightRows(host,fed,agenda){
 const w=workflows[fed];
 workflowHeading(host,'Execucions nocturnes');
 workflowRow(host,'Coordinador nocturn '+fed,w.night,'Organitza les importacions nocturnes de '+fed,'Coordinador '+fed);
 if(fed==='WS'){workflowRow(host,'Dades nocturnes WS',w.batch,'Agenda, actes, classificacions i fitxes','Dades nocturnes');return}
 if(agenda)sourceRow(host,'Agenda TOTAL',agenda.at,agenda.detail,w.agenda,fed==='HC'?'Contrasta dates i horaris amb FECAPA':'Actualitza el calendari RFEP','Agenda nocturna');
 else workflowRow(host,'Agenda nocturna',w.agenda,'Calendari de la federació');
 for(const [key,label] of [['actes','Actes nocturnes'],['classificacions','Classificacions nocturnes'],['jugadors','Jugadors · nocturn']])
   workflowRow(host,label,w[key],'Execució del coordinador nocturn '+fed,label);
}
function sourceCards(s){
 const host=$('zok-dashboard-sources');host.replaceChildren();
 const w=workflows.HC;
 workflowHeading(host,'Durant els partits');
 sourceRow(host,'HC Import Live',latest(Object.values(s.hcState?.last||{}).map(v=>v.at)),'Resultats i incidències de partits',w.live,'Mode: tick','HC Live');
 const [agenda,directe,...post]=definitions;
 sourceRow(host,directe[1],s.sources.directe,directe[2](s),w.live,'Mode: tick','HC Live');
 sourceRow(host,'Incidències Nacional Catalana',stamp(s.hcState?.last?.incidencies?.at),'Seguiment de les incidències oficials',w.live,'Mode: tick','HC Live');
 pushRow(host,'HC');
 workflowHeading(host,'Després dels partits');
 for(const [key,label,detail] of post)sourceRow(host,label,s.sources[key],detail(s),w.data,'Recuperació postpartit','HC Dades');
 nightRows(host,'HC',{at:s.sources.agenda,detail:agenda[2](s)});
}
function renderWS(){
 const host=$('zok-dashboard-ws');if(!host)return;host.replaceChildren();
 const w=workflows.WS;
 workflowHeading(host,'Durant els partits');
 workflowRow(host,'WS Import Live',w.live,'Resultats i incidències de partits','WS Live');
 workflowHeading(host,'Després dels partits');
 workflowRow(host,'WS Dades',w.data,'Recuperació d’actes i estadístiques','WS Dades');
 nightRows(host,'WS');
}
function table(cats,he=false){
 const t=el('table','zok-dashboard-table'),head=el('thead'),tr=el('tr');
 for(const v of [he?'Competició':'Categoria / grup','Partits','Resultats',he?'Jugador@s':'Jugadors']){const th=el('th','',v);th.scope='col';tr.append(th)}head.append(tr);t.append(head);
 const body=el('tbody');t.append(body);
 function add(c,depth=0,parent=null){
  const row=el('tr'),cell=el('td'),kids=c.groups||[],btn=kids.length?el('button','', '▸ '+c.name):null,descendants=[];
  cell.style.paddingLeft=(4+depth*10)+'px';
  if(btn){btn.type='button';btn.style.cssText='all:unset;display:block;cursor:pointer;font-weight:700;color:inherit;overflow-wrap:anywhere;';btn.setAttribute('aria-expanded','false');cell.append(btn)}else cell.textContent=c.name;
  if(depth===0)cell.style.fontWeight='700';
  row.append(cell,el('td','',fmt(c.total)),el('td','',fmt(c.results)),el('td','',fmt(c.players)));body.append(row);
  const item={row,open:false,children:descendants,parent};
  if(parent)row.hidden=true;
  for(const g of kids)descendants.push(add(g,depth+1,item));
  function update(x,visible){x.row.hidden=!visible;for(const child of x.children)update(child,visible&&x.open)}
  if(btn)btn.onclick=()=>{item.open=!item.open;btn.textContent=(item.open?'▾ ':'▸ ')+c.name;btn.setAttribute('aria-expanded',String(item.open));update(item,!row.hidden)};
  return item;
 }
 for(const c of cats)add(c);return t;
}
function render(s){
 sourceCards(s);$('zok-dashboard-total').textContent=fmt(s.total)+' partits';
 const host=$('zok-dashboard-overview');host.replaceChildren();
 for(const [label,value] of [['Partits temporada',s.total],['Amb marcador',s.results],['Actes identificades (URL o ID)',s.identified],['Actes verificades',s.verified],['Amb marcador, acta no verificada',s.pending],['Jugadors',s.players],['Vinculacions',s.memberships],['Participacions en actes',s.appearances]]){const c=el('div','zok-dashboard-metric');c.append(el('strong','',fmt(value)),el('small','',label));host.append(c)}
 const cats=$('zok-dashboard-categories');cats.replaceChildren(el('p','zok-dashboard-hint','Resultats = amb marcador · Jugadors = categoria mixta de menor edat; categories femenines = jugadores diferents presents a les actes de cadascuna. Els totals femenins i mixtos poden compartir jugadores. Prem una categoria per veure subcategories i grups.'));
 if(s.total===null)cats.append(el('p','helper','No s’ha pogut carregar el catàleg de partits.'));else cats.append(table(s.categories));
}
let pending=false,lastData=[null,null,null,null],lastHE=[null,null,null,null,null,null,null];
function renderHE(packets){
 const [agenda,results,live,acts,standings,players,state]=packets;
 const rows=new Map(),key=r=>r.leagueId&&r.matchId?String(r.leagueId)+'|'+String(r.matchId):'',slot=r=>[r.leagueId,r.iso,r.time,norm(r.home),norm(r.away)].join('|');
 const slots=new Map();for(const r of agenda?.rows||[])slots.set(slot(r),key(r)||slot(r));
 const fixtureKey=r=>slots.get(slot(r))||key(r)||slot(r);
 for(const p of [agenda,results,live])for(const r of [...(p?.rows||[]),...(p?.finalsSenseId||[])]){const k=fixtureKey(r);if(k){const old=rows.get(k)||{};rows.set(k,{...old,...r,homeScore:score(r)?r.homeScore:old.homeScore,awayScore:score(r)?r.awayScore:old.awayScore})}}
 const ar=new Map();for(const a of acts?.rows||[]){const k=key(a);if(k)ar.set(k,a)}
 const gr=standings?.competitions?Object.values(standings.competitions):null;
 const pr=players?.rows;
 const time=p=>latest([p?.capturedAt,p?.reconciledAt,p?.updatedAt]);
 const count=agenda?.rows?new Set(agenda.rows.map(r=>key(r)||[r.leagueId,r.iso,r.time,r.home,r.away].join('|'))).size:null;
 const scored=agenda||results||live?[...rows.values()].filter(score).length:null;
 const verified=acts?[...ar.values()].filter(a=>a.officialValidated===true).length:null;
 const partial=acts?[...ar.values()].filter(a=>a.officialValidated!==true).length:null;
 const unique=Array.isArray(pr)?new Set(pr.map(p=>p.playerId).filter(Boolean)).size:null;
 const appearances=Array.isArray(pr)?new Set(pr.flatMap(p=>(p.matches||[]).filter(m=>m.matchId).map(m=>[p.playerId,p.leagueId,m.matchId].join('|')))).size:null;
 let host=$('zok-dashboard-he');if(!host){host=el('div','zok-dashboard-sources');host.id='zok-dashboard-he';$('zok-dashboard-sources').after(host)}
 host.replaceChildren();
 const data=[['Agenda TOTAL',time(agenda),fmt(count)+' partits'],['En directe / resultats',latest([time(results),time(live),time(agenda)]),fmt(scored)+' partits amb marcador'],['Actes',time(acts),fmt(acts?ar.size:null)+' recuperades · '+fmt(verified)+' verificades · '+fmt(partial)+' parcials'],['Classificacions',latest([time(standings),...(gr||[]).map(g=>g.standingsAt)]),fmt(gr?.length)+' grups · '+fmt(gr?gr.reduce((n,g)=>n+(g.standings?.length||0),0):null)+' places d’equip'],['Jugadors',time(players),fmt(unique)+' jugadors · '+fmt(appearances)+' participacions']];
 const w=workflows.HE;
 workflowHeading(host,'Durant els partits');
 sourceRow(host,'HE Import Live',stamp(state?.lastBlockFinishedAt),'Cicle de partits · '+(state?.pending?fmt(Object.keys(state.pending).length)+' tasques en cua':'cua no disponible'),w.live,'Mode: cycle','HE Live');
 const [,result,...post]=data;
 sourceRow(host,...result,w.live,'Mode: directe','HE Live');
 sourceRow(host,'Vídeos OK Liga TV',latest([time(agenda),time(results),time(live)]),fmt([...rows.values()].filter(r=>/^https:\/\/www\.okliga\.tv\/player\/\d+$/.test(r.videoUrl||'')).length)+' partits amb enllaç',w.live,'Mode: agenda','HE Live');
 pushRow(host,'HE');
 workflowHeading(host,'Després dels partits');
 for(const item of post)sourceRow(host,...item,w.data,'Recuperació postpartit','HE Dades');
 nightRows(host,'HE',{at:data[0][1],detail:data[0][2]});
 const cats=new Map();for(const r of rows.values()){const name=text(r.competition)||'Sense categoria';if(!cats.has(name))cats.set(name,{name,total:0,results:0,leagueIds:new Set(),groups:[]});const c=cats.get(name);c.total++;if(score(r))c.results++;if(r.leagueId)c.leagueIds.add(String(r.leagueId))}hePlayerCounts(cats,pr);
 const heCats=$('zok-dashboard-he-categories');if(heCats)heCats.replaceChildren(table([...cats.values()].sort((a,b)=>compareHE(a.name,b.name)),true));else host.append(table([...cats.values()].sort((a,b)=>compareHE(a.name,b.name)),true));
 return count;
}
async function json(path,gzip=false){
 const response=await fetch(path,{cache:'no-cache',credentials:'same-origin'});
 if(!response.ok)throw Error('HTTP '+response.status);
 if(gzip){if(typeof DecompressionStream==='undefined')throw Error('gzip no disponible');return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()}
 return response.json();
}
async function refresh(){
 if(pending)return false;pending=true;const button=$('zok-dashboard-refresh'),status=$('zok-dashboard-status');button.disabled=true;status.textContent='Llegint les darreres dades publicades…';
 try{
  const names=['Partits','Classificacions','Jugadors','Estat HC Live'];
  const res=await Promise.allSettled([json('zonaok-tots-partits.json'),json('zonaok-classificacions.json'),json('imports/jugadors-master.json.gz',true),json('imports/hc-import-live-state.json')]);
  const valid=(x,i)=>x.status==='fulfilled'&&(i===0?Array.isArray(x.value?.matches):i===1?!!x.value?.competitions:i===2?!!x.value?.players:!!x.value?.last);
  const failed=res.map((x,i)=>valid(x,i)?null:names[i]).filter(Boolean);
  lastData=res.map((x,i)=>valid(x,i)?x.value:lastData[i]);
  const pushFailed=await loadPushStatus();if(pushFailed.length)failed.push(...pushFailed.map(l=>'Push '+l));
  const s=summarize(...lastData);render(s);
  const heNames=['agenda','resultats','directe','actes-parcials','classificacions','jugadors-parcial','auto-estat'];
  const heRes=await Promise.allSettled(heNames.map(k=>json('esp/'+k+'.json').then(p=>k==='auto-estat'?p:(window.ZonaOKFederacions?.filterPacket(p)||p))));
  lastHE=heRes.map((x,i)=>x.status==='fulfilled'&&x.value?.source==='RFEP'?x.value:lastHE[i]);
  heRes.forEach((x,i)=>{if(x.status!=='fulfilled'||x.value?.source!=='RFEP')failed.push('HE '+heNames[i])});
  const heTotal=renderHE(lastHE);
  $('zok-dashboard-total').textContent='HC '+fmt(s.total)+' · HE '+fmt(heTotal);
  status.textContent=(s.updatedAt?'Catàleg de partits publicat: '+date(s.updatedAt):'Data del catàleg no disponible')+(failed.length?' · Sense lectura: '+failed.join(', '):'');
  return failed.length===0;
 }catch(e){status.textContent='No s’ha pogut actualitzar el resum. Torna a provar.';return false}
 finally{pending=false;button.disabled=false}
}
function mount(){
 if(!$('zok-dashboard-sources'))return;
 sourceCards(summarize(null,null,null));renderHE([]);renderWS();
 const tools=$('zok-dashboard-tools');if(tools)workflowRow(tools,'Rellotge adaptatiu HC · HE · WS',workflows.clock,'Coordina les finestres del cicle de partits','Rellotge adaptatiu');
 $('zok-dashboard-refresh').onclick=refresh;window.ZonaOKRefreshDashboard=refresh;
 let visible=false;const check=()=>{const next=document.body.classList.contains('zok-ui-import');if(next&&!visible)refresh();visible=next};
 new MutationObserver(check).observe(document.body,{attributes:true,attributeFilter:['class']});check();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(typeof window!=='undefined'?window:globalThis);
