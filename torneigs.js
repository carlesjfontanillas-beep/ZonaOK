'use strict';
const KEY='ZONAOK_TORNEIG_ESBORRANYS_V1';
const side=r=>typeof r==='string'?r:r?.name;
const canon=x=>String(x??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const same=(a,b)=>!!a&&!!b&&canon(a)===canon(b);
const goals=x=>Number.isSafeInteger(x)&&x>=0&&x<=99;
const score=r=>goals(r?.homeScore)&&goals(r?.awayScore);
const groupOf=f=>/^Grup ([AB])$/.exec(f.phase)?.[1];
const pointsConfigured=p=>p&&Number.isSafeInteger(p.win)&&p.win>=0&&Number.isSafeInteger(p.loss)&&p.loss>=0&&(Number.isSafeInteger(p.draw)&&p.draw>=0||p.directWin===1);
function fixturePoints(p,r){
 if(!pointsConfigured(p)||!score(r))return null;
 if(p.directWin===1){
  if(r.confirmedScore===true&&[r.homePoints,r.awayPoints].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=4))return [r.homePoints,r.awayPoints];
  if(!['home','away','tie'].includes(r.directWinner)||r.homeScore===r.awayScore&&!Number.isSafeInteger(p.draw))return null;
 }
 const [h,a]=r.homeScore===r.awayScore?[p.draw,p.draw]:r.homeScore>r.awayScore?[p.win,p.loss]:[p.loss,p.win];
 return [h+(p.directWin===1&&r.directWinner==='home'?1:0),a+(p.directWin===1&&r.directWinner==='away'?1:0)];
}
function confirmedRanks(c,group,feed){
 const teams=c.groups[group]||[], input=c.ranks?.[group];
 if(teams.length>1&&input?.length===teams.length&&teams.every(t=>input.filter(x=>same(x,t)).length===1))return input;
 if(!pointsConfigured(c.points)||teams.length<2)return [];
 const pairs=new Set(), totals=new Map(teams.map(t=>[canon(t),0]));
 const matches=c.fixtures.filter(f=>groupOf(f)===group);
 for(const f of matches){
  const h=canon(f.home),a=canon(f.away),pair=[h,a].sort().join('|');
  const r=result(f,f.home,f.away,feed);
  if(!totals.has(h)||!totals.has(a)||h===a||pairs.has(pair)||!score(r))return [];
  pairs.add(pair);
  const pts=fixturePoints(c.points,r);
  if(!pts)return [];
  totals.set(h,totals.get(h)+pts[0]);totals.set(a,totals.get(a)+pts[1]);
 }
 if(pairs.size!==teams.length*(teams.length-1)/2)return [];
 const sorted=teams.slice().sort((a,b)=>totals.get(canon(b))-totals.get(canon(a)));
 return sorted.map(t=>[...totals.values()].filter(p=>p===totals.get(canon(t))).length===1?t:null);
}
function result(f,h,a,feed){
 if(!h||!a)return null;
 if(f.confirmedScore===true&&score(f)&&(!f.lockedSides||same(f.lockedSides.home,h)&&same(f.lockedSides.away,a)))return f;
 const r=feed.get(f.id);
 if(r&&(r.home||r.away)&&(!same(side(r.home),h)||!same(side(r.away),a)))return null;
 if(!r&&f.lockedSides&&(!same(f.lockedSides.home,h)||!same(f.lockedSides.away,a)))return null;
 return r||f;
}
function resolve(c,feed=new Map()){
 const done=new Map(), queue=new Set();
 const ranks={A:confirmedRanks(c,'A',feed),B:confirmedRanks(c,'B',feed)};
 const lookup=new Map(c.fixtures.map(f=>[f.id,f]));
 function get(id){
  if(done.has(id))return done.get(id);
  const f=lookup.get(id);
  if(!f||queue.has(id))return null;
  queue.add(id);
  const read=s=>{
   if(!s?.startsWith('@'))return s||null;
   const rank=/^@([AB])([1-9]\d*)$/.exec(s);
   if(rank)return ranks[rank[1]][+rank[2]-1]||null;
   const pred=/^@(guany|perd):(.+)$/.exec(s);
   const p=pred&&get(pred[2]);
   return p?.winner?(pred[1]==='guany'?p.winner:p.loser):null;
  };
  const home=read(f.home),away=read(f.away);
  const r=!same(home,away)&&result(f,home,away,feed);
  let winner=null,loser=null;
  if(score(r)){
   const h=r.homeScore,a=r.awayScore;
   winner=h>a?home:a>h?away:r.winner==='home'?home:r.winner==='away'?away:null;
   if(winner)loser=winner===home?away:home;
  }
  const x={...f,home,away,homeRef:f.home,awayRef:f.away,result:score(r)?r:null,winner,loser};
  done.set(id,x);queue.delete(id);return x;
 }
 return c.fixtures.map(f=>get(f.id));
}
function label(s){
 const rank=/^@([AB])(\d+)$/.exec(s||'');
 if(rank)return (['','1r','2n','3r','4t'][+rank[2]]||rank[2]+'è')+' del grup '+rank[1];
 const pred=/^@(guany|perd):(.+)$/.exec(s||'');
 return pred?(pred[1]==='guany'?'Guanyador ':'Perdedor ')+pred[2].split('-').at(-1).toUpperCase():s||'Per confirmar';
}
function addFixture(c,phase,prefix,venue,home='',away=''){
 const ids=new Set(c.fixtures.flatMap(f=>[f.id,...[f.home,f.away].map(x=>/^@(guany|perd):(.+)$/.exec(x||'')?.[2])]).filter(Boolean).map(x=>x.toLowerCase()));
 let n=1;while(ids.has(prefix+n))n++;
 const f={id:prefix+n,phase,date:c.fixtures.map(f=>f.date).filter(Boolean).sort().at(-1)||'',time:'',venue,home,away};
 c.fixtures.push(f);return f;
}
function hasBracket(c){return c.fixtures.some(f=>/semi.?final|^final(?:$|\s)/i.test(f.phase))}
function addBracket(c,venue){
 if(hasBracket(c))return [];
 if(c.groups.A.length>=3&&!c.groups.B.length){
  const semi=addFixture(c,'Semifinal 1','sf',venue,'@A2','@A3');
  return [semi,addFixture(c,'Final','final-',venue,'@A1','@guany:'+semi.id)];
 }
 if(!['A','B'].every(g=>c.groups[g].length>=2))return [];
 const sf1=addFixture(c,'Semifinal 1','sf',venue,'@A1','@B2');
 const sf2=addFixture(c,'Semifinal 2','sf',venue,'@B1','@A2');
 const final=addFixture(c,'Final','final-',venue,'@guany:'+sf1.id,'@guany:'+sf2.id);
 return [sf1,sf2,final];
}
function renameFixture(c,f,next){
 const old=f.id;
 if(old===next)return true;
 if(!/^[a-z0-9][a-z0-9-]{0,59}$/i.test(next)||c.fixtures.some(x=>x!==f&&x.id.toLowerCase()===next.toLowerCase()))return false;
 for(const x of c.fixtures)for(const k of ['home','away']){
  const ref=/^@(guany|perd):(.+)$/.exec(x[k]||'');
  if(ref?.[2]===old)x[k]='@'+ref[1]+':'+next;
 }
 f.id=next;return true;
}
// Equivalent sporting age bands; no tie-break within the same age or among unknown labels.
function tournamentCategoryAge(value){
 const label=canon(typeof value==='string'?value:value?.label||value?.name||value?.id);
 if(/\b(veterans?|masters?|lcv)\b/.test(label))return 40;
 const age=label.match(/\b(?:u|sub|fem(?:eni|enina)?)[ ]*(\d{1,2})\b/);
 if(age&&+age[1]>=4&&+age[1]<=28)return +age[1];
 if(/\b(?:escoleta|escola)\b/.test(label))return 5;
 if(/\biniciacio\b/.test(label))return 6;
 if(/\bpre ?benjami\b/.test(label))return 8;
 if(/\bminifem\b/.test(label))return 8;
 if(/\bbenjami\b/.test(label))return 10;
 if(/\balevi\b/.test(label))return 12;
 if(/\binfantil\b/.test(label))return 14;
 if(/\bjuvenil\b/.test(label))return 16;
 if(/\bjunior\b/.test(label))return 18;
 if(/\b(?:senior|ok (?:lliga|liga)|nacional catalana|[123]a catalana)\b/.test(label))return 30;
 return 99;
}
function sortTournamentCategories(categories){
 return categories.slice().sort((a,b)=>tournamentCategoryAge(a)-tournamentCategoryAge(b));
}
function madridCalendarDate(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(({type,value})=>[type,value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}
const isTournamentDate=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d);
function tournamentIsPast(t,today=madridCalendarDate()){
 return isTournamentDate(t.endDate)&&t.endDate<today;
}
function tournamentDirectoryOrder(a,b,today=madridCalendarDate()){
 const pastA=tournamentIsPast(a,today),pastB=tournamentIsPast(b,today);
 if(pastA!==pastB)return Number(pastA)-Number(pastB);
 const date=t=>pastA?(t.endDate||''):(t.startDate||t.endDate||'9999-12-31');
 return (pastA?date(b).localeCompare(date(a)):date(a).localeCompare(date(b)))||
   String(a.name||'').localeCompare(String(b.name||''),'ca')||
   String(a.id||'').localeCompare(String(b.id||''));
}
function groupTable(c,key,fixtures){
 const configured=(c.groups?.[key]||[]).filter(Boolean);
 const names=configured.length?configured:fixtures.flatMap(f=>[f.home,f.away]).filter(Boolean);
 const rows=new Map(names.map(name=>[canon(name),{name,played:0,win:0,draw:0,loss:0,points:0}]));
 const p=c.points;
 const hasPoints=pointsConfigured(p);let incomplete=false;
 for(const f of fixtures){
  if(f.provisional||!score(f.result))continue;
  const h=rows.get(canon(f.home)),a=rows.get(canon(f.away));
  if(!h||!a||h===a)continue;
  const scored=f.result.homeScore===f.result.awayScore;
  const hs=scored?'draw':f.result.homeScore>f.result.awayScore?'win':'loss';
  const as=hs==='draw'?'draw':hs==='win'?'loss':'win';
  const pts=fixturePoints(p,f.result);
  if(hasPoints&&!pts)incomplete=true;
  for(const [team,outcome,index] of [[h,hs,0],[a,as,1]]){
   team.played++;team[outcome]++;if(pts)team.points+=pts[index];else if(hasPoints)team.pointsPending=true;
  }
 }
 const manual=key&&c.ranks?.[key];
 const exact=Array.isArray(manual)&&manual.length===rows.size&&new Set(manual.map(canon)).size===rows.size&&manual.every(name=>rows.has(canon(name)));
 const sorted=exact?manual.map(name=>rows.get(canon(name))):[...rows.values()].sort((a,b)=>(hasPoints?b.points-a.points:0)||a.name.localeCompare(b.name,'ca'));
 const played=sorted.some(r=>r.played),tied=hasPoints&&played&&!exact&&new Set(sorted.map(r=>r.points)).size<sorted.length;
 return {rows:sorted.map((r,i)=>({...r,place:exact||(played&&hasPoints&&!incomplete&&sorted.filter(s=>s.points===r.points).length===1)?i+1:null})),hasPoints,played,tied,exact,incomplete};
}
// Placement rounds flow from lower places towards the podium.
function diagramPlacementRows(fixtures){
 const place=f=>Number(canon(f.phase).match(/^\d+/)?.[0]||999);
 const key=f=>String(f.date||'')+' '+String(f.time||'');
 const sorted=fixtures.slice().sort((a,b)=>place(a)-place(b)||key(a).localeCompare(key(b)));
 const podium=sorted.filter(f=>place(f)===3),other=sorted.filter(f=>place(f)!==3),rows=[];
 for(let i=0;i<other.length;i+=2)rows.push(other.slice(i,i+2));
 for(const f of podium)rows.push([f]);
 return rows;
}
function stageOf(phase){
 const text=canon(phase);
 if(/^grup [ab]$/.test(text))return 'Grup '+text.at(-1).toUpperCase();
 if(text==='grup unic')return 'Grup únic';
 if(text==='lligueta')return 'Lligueta';
 if(/semi ?final/.test(text))return 'Semifinals';
 if(text==='final'||text==='gran final')return 'Final';
 if(/final|eliminat|creuament|quart|vuite/.test(text))return 'Altres eliminatòries';
 if(/posici|lloc/.test(text))return 'Partits de posició';
 return 'Altres partits';
}
if(typeof module!=='undefined')module.exports={resolve,confirmedRanks,addFixture,addBracket,renameFixture,tournamentDirectoryOrder,tournamentIsPast,madridCalendarDate,sortTournamentCategories,groupTable,stageOf,diagramPlacementRows};
if(typeof document!=='undefined')(()=>{
 const $=s=>document.getElementById(s);
 const elt=(tag,text,cls)=>{let n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
 const form=$('form'), ed=$('categories'), status=$('notice');
 const unavailable='Ara no es pot publicar. Pots desar l’esborrany en aquest dispositiu i tornar-ho a provar més tard.';
 let publicReady=false,verifiedMine=null;
 let base=null, feed=new Map(), draft=null, editingRev=null, publicRecord=null;
 const registry='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/tournaments';
 const route=new URL(location.href).searchParams;
 const selected=route.get('torneig');
 const formats={hockey:'Torneig',ok3x3:'OK 3x3',ok4x4:'4x4'};
 const kindOf=t=>Object.hasOwn(formats,t?.kind)?t.kind:'hockey';
 const customTeams=t=>kindOf(t)!=='hockey';
 let publicKind='hockey',registryCaps=null;
 function applyKind(kind){
  document.documentElement.classList.toggle('zok-t-3x3',kind==='ok3x3');
  document.documentElement.classList.toggle('zok-t-4x4',kind==='ok4x4');
 }
 const exampleId='copa-ok-3x3-2027';
 const tournamentReader=()=>import('./zonaok-torneigs-publics.js?v=20261227-horta-feed1');
 const loadTournaments=()=>tournamentReader().then(m=>m.ZonaOKLoadPublicTournaments());
 const inApp=route.get('app')==='1';
 const requestedCategory=route.get('categoria');
 const requestedView=route.get('vista');
 let viewMode=['esquema','normativa'].includes(requestedView)?requestedView:'partits',viewCategory=null;
 let partitsOpened=null;
 const updateViewVisibility=()=>{
  for(const mode of ['partits','esquema','normativa'])$('mode-'+mode).setAttribute('aria-pressed',String(viewMode===mode));
  $('view-category').hidden=viewMode!=='esquema';
  $('tournament-detail').classList.toggle('zok-t-diagram-mode',viewMode==='esquema');
  $('bracket').hidden=viewMode==='normativa';
  $('regulation').hidden=viewMode!=='normativa';
 };
 const updateViewControls=categories=>{
  if(viewCategory===null){
   const goal=requestedCategory&&categories.find(c=>c.id===requestedCategory||same(c.label,requestedCategory));
   viewCategory=goal?.id||categories[0]?.id||'';
  }
  if(!categories.some(c=>c.id===viewCategory))viewCategory=categories[0]?.id||'';
  updateViewVisibility();
  const select=$('view-category-select'),opts=categories.map(c=>[c.id,c.label||c.id]);
  if(JSON.stringify([...select.options].map(o=>[o.value,o.text]))!==JSON.stringify(opts)){
   select.replaceChildren(...opts.map(([value,label])=>new Option(label,value)));
  }
  select.value=viewCategory;
 };
 let bracketInitialized=false;
 document.documentElement.classList.toggle('zok-t-embedded',inApp);
 const setupPanel=$('setup'),canonicalPanel=$('canonical-editor'),notice=$('notice');
 const pullEditorNotice=()=>{
  const slot=$(setupPanel.hidden?'zok-t-notice-home':'zok-t-notice-save');
  if(slot&&notice.parentElement!==slot)slot.append(notice);
 };
 const editorVisibility=new MutationObserver(pullEditorNotice);
 editorVisibility.observe(setupPanel,{attributes:true,attributeFilter:['hidden']});
 pullEditorNotice();
 if(inApp){
  try{
   const bar=window.frameElement?.closest('.zok-app-tournament-panel')?.querySelector(':scope > .zok-app-tournament-bar');
   if(bar){
    const button=bar.querySelector('.zok-app-tournament-back');
    const setup=$('setup'),canonical=$('canonical-editor'),update=()=>{bar.style.display='none';};
    if(selected&&button){
     $('detail-back').hidden=false;
     $('detail-back').onclick=()=>button.click();
    }
    update();
    const observer=new MutationObserver(update);for(const section of [setup,canonical])observer.observe(section,{attributes:true,attributeFilter:['hidden']});
   }
  }catch{/* Standalone and cross-origin hosts keep their own headings. */}
 }

 if(selected){
   const back=$('tournament-home');back.href='torneigs.html?v=20261224-passats1';
   back.setAttribute('aria-label','Torna als torneigs');back.title='Torna als torneigs';
 }
 const hortaId='vi-nadal-horta-2027';
 let hortaDetails=null,hortaDetailModule=null;
 const hortaDetailReader=()=>import('./zonaok-horta-detall.js?v=20270102-verd1');
 let localTournaments=[],archive=null,archiveDraftId=null;
 const archiveDraftIds=new Set(['vi-nadal-horta-2027','geieg-la-bola-2026','reus-deportiu-2026','patins-de-gel-4x4-caldes-2026','copa-ok-3x3-2027'].map(id=>'copia-'+id));
 async function loadCanonical(){
  const data=await loadTournaments();
  localTournaments=data.tournaments.map(t=>{
   const {dates,startDate,endDate,pending,example,location}=t.directory;
   return {...t,dates,startDate,endDate,pending,example,location:location||t.location};
  });
  const known=localTournaments.find(t=>t.id===selected);
  archiveDraftId=known?'copia-'+known.id:null;
  if(archiveDraftId)archiveDraftIds.add(archiveDraftId);
  archive=known&&known.id!==hortaId&&(known.id!==exampleId||known.canonicalProgramme)?known:null;
  return data.tournaments.find(t=>t.id===selected);
 }
 let archiveRecord=null;


 // Same color picker as Favorits, but shared colours belong to the tournament.
 // Only the authorized editor can publish; drafts do not update the public view.
 const colors=window.ZonaOKTournamentColors;
 const colorId=id=>archiveDraftIds.has(id)?id.slice(6):id;
 let viewCardColors={};
 function colorRow(t,c,f){
  return {tournament:{id:colorId(t),categoryId:c.id,fixtureId:f.id,homeResolved:!!f.home&&!String(f.home).startsWith('@'),awayResolved:!!f.away&&!String(f.away).startsWith('@')},home:f.home,away:f.away};
 }
 function tintCard(node,t,c,f){
  if(!colors)return;
  node._zokColorFixture=colorRow(t,c,f);
  const x=colors.resolve(node._zokColorFixture,t===selected?viewCardColors:(draft?.cardColors||{}));
  if(x){const palette=colors.tones(x);node.style.setProperty('background-color',palette.dark,'important');node.style.setProperty('--zok-color-accent',palette.accent);node.dataset.zokPersonalColor=x;}
  else{node.style.removeProperty('background-color');node.style.removeProperty('--zok-color-accent');delete node.dataset.zokPersonalColor;}
 }
 function renderColors(host,t,categories,kind,values){
  if(!host||!colors||!t||!values)return;
  const previous=host.querySelector('select[data-color-category]')?.value;
  host.replaceChildren();
  const id=colorId(t),catList=sortTournamentCategories(categories||[]),syncers=[];
  const note=elt('small','Colors públics en desar el torneig. Prioritat: partit > equip > torneig. Si tots dos equips tenen color, preval el local.','zok-t-colors-note');
  const feedback=elt('small',null,'zok-t-color-feedback');feedback.setAttribute('role','status');
  function picker(caption,key,inherited){
   const line=elt('div',null,'zok-t-color-line'),title=elt('label',caption),input=elt('input',null,'zok-favorite-color'),reset=elt('button','Per defecte','zok-t-color-reset');
   input.type='color';input.setAttribute('aria-label',caption);title.append(input);reset.type='button';reset.setAttribute('aria-label','Restableix '+caption.toLowerCase());
   const sync=()=>{const own=values[key];input.value=own||inherited();reset.disabled=!own;};
   const save=value=>{if(value)values[key]=value;else delete values[key];for(const refresh of syncers)refresh();feedback.textContent='Pendent de desar';};
   input.addEventListener('input',()=>save(input.value));input.addEventListener('change',()=>save(input.value));reset.onclick=()=>save('');syncers.push(()=>{if(input.isConnected)sync();});sync();
   line.append(title,reset);return line;
  }
  const whole=colors.key(id),base=()=>colors.defaultColor(kind),parent=()=>values[whole]||base();
  host.append(picker('Color de fons del torneig',whole,base));
  if(catList.length){
   const category=elt('select');category.dataset.colorCategory='1';category.setAttribute('aria-label','Categoria del color');
   category.append(...catList.map(c=>new Option(c.label||c.id,c.id)));if(catList.some(c=>c.id===previous))category.value=previous;
   const advanced=elt('details',null,'zok-t-color-advanced');advanced.append(elt('summary','Colors per equip i partit'));host.append(advanced);
   const wrap=elt('label','Categoria');wrap.append(category);advanced.append(wrap);
   const fields=elt('div',null,'zok-t-color-specific');advanced.append(fields);
   function refreshCategory(){
    const c=catList.find(c=>c.id===category.value);fields.replaceChildren();if(!c)return;
    const teams=[...new Set([...(c.groups?.A||[]),...(c.groups?.B||[]),...c.fixtures.flatMap(f=>[f.home,f.away]).filter(x=>x&&!x.startsWith('@'))])];
    const select=elt('select');select.setAttribute('aria-label','Equip del color');select.append(new Option('Tria un equip',''),...teams.map(v=>new Option(v,v)));
    const teamLabel=elt('label','Equip');teamLabel.append(select);const teamPicker=elt('div');fields.append(teamLabel,teamPicker);
    select.onchange=()=>{teamPicker.replaceChildren();if(select.value)teamPicker.append(picker('Color de '+select.value,colors.key(id,c.id,'',select.value),parent));};
    const matches=elt('select');matches.setAttribute('aria-label','Partit del color');matches.append(new Option('Tria un partit',''),...c.fixtures.map(f=>new Option([f.time, f.phase, (label(f.home)+' – '+label(f.away))].filter(Boolean).join(' · '),f.id)));
    const matchLabel=elt('label','Partit');matchLabel.append(matches);const matchPicker=elt('div');fields.append(matchLabel,matchPicker);
    matches.onchange=()=>{matchPicker.replaceChildren();const f=c.fixtures.find(x=>x.id===matches.value);if(f){const row=colorRow(id,c,f);row.tournament.fixtureId='';matchPicker.append(picker('Color del partit',colors.key(id,c.id,f.id),()=>colors.resolve(row,values)||parent()));}};
   }
   category.onchange=refreshCategory;refreshCategory();
  }
  host.append(note,feedback);
 }
 const publisherToken=()=>{try{return localStorage.getItem('zonaok.training.publisher.v1')||''}catch{return ''}};
 const catList=sortTournamentCategories(['Iniciació','Prebenjamí','Benjamí','Aleví','Infantil','Juvenil','Júnior','MiniFem','FEM 11','FEM 13','FEM 15','FEM 17','FEM 19','1a Catalana femenina','OK Lliga','Sènior','Veterans']);
 let directories=null,agendaTeams=null;
 const tournamentUrl=id=>'torneigs.html?v=20261224-passats1&torneig='+encodeURIComponent(id)+(inApp?'&app=1':'');
 const id=()=>crypto.randomUUID().slice(0,12);
 const dateLabel=x=>x?.split('-').reverse().join('/')||'Dia per confirmar';
 const order=(x,y)=>(x.date+' '+x.time).localeCompare(y.date+' '+y.time);
 const boxCount=(n,one,many)=>n+' '+(n===1?one:many);
 const boxStates=host=>new Set([...host.querySelectorAll('details[data-zok-box][open]')].map(n=>n.dataset.zokBox));
 function disclosure(key,title,count,opened,cls='',heading='span'){
  const box=elt('details',null,'zok-t-disclosure '+cls);
  box.dataset.zokBox=key;box.open=opened.has(key);
  const summary=elt('summary',null,'zok-t-disclosure-head');
  summary.append(elt(heading,title,'zok-t-disclosure-name'),elt('span',count,'zok-t-disclosure-count'));
  box.append(summary);return box;
 }
 let localProjection=new Map(),publicProjection=new Map(),shownBracket=null,tablesCatalog=null;
 function displayTeam(c,raw){
  const bucket=tablesCatalog?.tournaments?.[selected]?.[c.id];
  const info=bucket&&Object.hasOwn(bucket,raw)?bucket[raw]:null;
  if(!info?.name)return typeof raw==='string'?raw.toLocaleUpperCase('ca'):raw;
  const name=canon(info.name)==='barca'?'Barça'+(c.label?' '+c.label:''):info.name;
  return name.toLocaleUpperCase('ca');
 }
 function changeView(next){
  if(viewMode===next)return;
  if(viewMode==='partits')partitsOpened=boxStates($('bracket'));
  viewMode=next;updateViewVisibility();
  const url=new URL(location.href);
  if(next!=='partits')url.searchParams.set('vista',next);else url.searchParams.delete('vista');
  if(!inApp)history.replaceState(null,'',url);
  if(next==='normativa')diagramResize?.disconnect();
  else if(shownBracket)draw($('bracket'),shownBracket.categories,shownBracket.results);
 }
 for(const mode of ['partits','esquema','normativa'])$('mode-'+mode).onclick=()=>changeView(mode);
 updateViewVisibility();
 $('view-category-select').onchange=e=>{
  viewCategory=e.target.value;
  if(!inApp&&viewCategory){const url=new URL(location.href);url.searchParams.set('categoria',viewCategory);history.replaceState(null,'',url);}
  if(shownBracket)draw($('bracket'),shownBracket.categories,shownBracket.results);
 };
 if(inApp)window.ZonaOKRenderTournamentScores=snapshot=>{
   const next=JSON.stringify(snapshot);
   if(window.ZonaOKTournamentScoreFingerprint===next)return;
   window.ZonaOKTournamentScoreFingerprint=next;
   localProjection=new Map(snapshot.map(r=>[JSON.stringify([r.category,r.id]),r]));
   if(shownBracket)draw($('bracket'),shownBracket.categories,shownBracket.results);
 };
 function localMatch(f,c){
   const k=JSON.stringify([c.id,f.id]),r=localProjection.get(k)||publicProjection.get(k);
   if(!r||f.result?.confirmedScore===true)return f;
   const result=score(r)?r:null;
   return {...f,home:r.home,away:r.away,date:f.canonicalSchedule?.date?f.date:r.date,time:f.canonicalSchedule?.time?f.time:r.time,venue:f.canonicalSchedule?.venue?f.venue:r.venue,result,winner:r.winner,
     ...(r.winner?{loser:r.winner===r.home?r.away:r.home}:{}),
     ...(result&&!r.finished?{provisional:true}:{})};
 }
 const stages=['Grup A','Grup B','Grup únic','Lligueta','Altres eliminatòries','Semifinals','Final','Partits de posició','Altres partits'];
 function drawStandings(stage,c,title,fixtures,qualified=new Set()){
  const k=/^Grup ([AB])$/.exec(title)?.[1];
  if(!k&&!['Grup únic','Lligueta'].includes(title))return;
  const table=groupTable(c,k,fixtures);
  if(!table.rows.length)return;
  if(!table.hasPoints){
   const list=elt('ul',null,'zok-t-stage-teams');
   for(const r of table.rows)list.append(elt('li',displayTeam(c,r.name)));
   stage.append(list,elt('p','El programa no indica la puntuació d’aquesta fase.','zok-t-stage-caption'));
   return;
  }
  const el=elt('table',null,'zok-t-standings'),head=elt('thead'),cols=elt('tr'),body=elt('tbody');
  el.append(elt('caption','Classificació · '+title),head,body);head.append(cols);
  for(const [short,long] of [['Pos.','Posició'],['Equip','Equip'],['PJ','Partits jugats'],['V','Victòries'],['E','Empats'],['D','Derrotes'],['Pts','Punts']]){
   const th=elt('th',short);th.scope='col';th.setAttribute('aria-label',long);cols.append(th);
  }
  for(const r of table.rows){
   const row=elt('tr'),team=elt('th',displayTeam(c,r.name));team.scope='row';
   if(qualified.has(canon(r.name))){row.classList.add('zok-t-qualified');team.append(elt('span','Classificat','zok-t-qualified-note'));}
   row.append(elt('td',r.place==null?'—':String(r.place)),team,...[r.played,r.win,r.draw,r.loss,r.pointsPending?'—':r.points].map(n=>elt('td',String(n))));body.append(row);
  }
  stage.append(el,elt('p',c.points.directWin===1?'Victòria: 3 pts · Empat: 1 pt · Faltes directes: 1 pt':'Victòria: '+c.points.win+' · Empat: '+c.points.draw+' · Derrota: '+c.points.loss,'zok-t-stage-caption'));
  if(table.incomplete)stage.append(elt('p','Puntuació pendent de confirmar en algun partit.','zok-t-stage-caption'));
  if(!table.played&&!table.exact)stage.append(elt('p','Encara no hi ha resultats confirmats.','zok-t-stage-caption'));
  else if(table.tied)stage.append(elt('p','Els empats a punts es mostren sense posició fins que es confirmi el desempat.','zok-t-stage-caption'));
 }
 // A category is one vertically read diagram. Connections use the stored fixture
 // references, never the order or display names of the boxes.
 let diagramResize=null, detailDialog=null;
 function openDiagramDetail(title,body,trigger){
  if(!detailDialog){
   detailDialog=elt('dialog',null,'zok-t-graph-dialog');
   detailDialog.setAttribute('aria-labelledby','zok-t-graph-dialog-title');
   const header=elt('header'),h=elt('h3');h.id='zok-t-graph-dialog-title';
   const close=elt('button','←','zok-t-graph-back');close.type='button';close.setAttribute('aria-label','Torna a l’esquema');
   close.onclick=()=>detailDialog.close();
   header.append(h,close);detailDialog.append(header,elt('div',null,'zok-t-graph-details'));$('bracket').closest('main').append(detailDialog);
  }
  if(detailDialog.open)detailDialog.close();
  detailDialog.querySelector('h3').textContent=title;
  const container=detailDialog.querySelector('.zok-t-graph-details');
  const restore=body.parentNode,after=body.nextSibling;
  if(body.tagName==='DETAILS')body.open=true;
  container.replaceChildren(body);
  detailDialog.addEventListener('close',()=>{if(restore&&body.parentNode===container)restore.insertBefore(body,after?.parentNode===restore?after:null);if(trigger?.isConnected)trigger.focus({preventScroll:true});},{once:true});
  detailDialog.showModal();
 }
 function drawDiagram(c,byStage,grid,ordered){
  const graph=elt('section',null,'zok-t-graph');
  graph.setAttribute('aria-label','Quadre de '+(c.label||'la categoria'));
  const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg');
  svg.setAttribute('aria-hidden','true');svg.classList.add('zok-t-graph-lines');graph.append(svg);
  const titleAt=new Map(),fixtureAt=new Map(),edges=[];
  const names=new Map(ordered.map(f=>[f.id,f.phase||f.id]));
  const targets=new Map();
  const ordinal=n=>({1:'1r',2:'2n',3:'3r',4:'4t',5:'5è',6:'6è',7:'7è',8:'8è'})[n]||n+'è';
  const refText=(v,short=false)=>{
   const rank=/^@([AB])([1-9]\d*)$/.exec(v||'');
   if(rank)return ordinal(+rank[2])+(short?' '+rank[1]:' del grup '+rank[1]);
   const prev=/^@(guany|perd):(.+)$/.exec(v||'');
   if(prev){const p=names.get(prev[2])||prev[2],semi=/^semifinal\s*(\d+)$/i.exec(p);
    return (prev[1]==='guany'?'Guanyador ':'Perdedor ')+(semi?'SF'+semi[1]:p);}
   return v||'Per confirmar';
  };
  const makeRow=(nodes,cls='')=>{
   if(!nodes.length)return;
   for(let i=0;i<nodes.length;i+=2){
    const row=elt('div',null,'zok-t-graph-row '+cls);
    const pair=nodes.slice(i,i+2);row.classList.toggle('is-single',pair.length===1);row.append(...pair);graph.append(row);
   }
  };
  const button=(label,kind,click)=>{
   const b=elt('button',null,'zok-t-graph-node '+kind);b.type='button';b.setAttribute('aria-label',label);
   b.onclick=()=>click(b);return b;
  };
  const groupTitles=['Grup A','Grup B','Grup únic','Lligueta'].filter(x=>byStage.has(x));
  const groupNodes=[];
  for(const name of groupTitles){
   const stage=[...grid.children].find(n=>n.dataset.zokBox===c.id+':'+name);
   const fk=byStage.get(name),k=/^Grup ([AB])$/.exec(name)?.[1];
   const table=groupTable(c,k,fk);
   const b=button('Mostra els partits i la classificació de '+name,'is-group',x=>openDiagramDetail(name,stage,x));
   const h=elt('span',null,'zok-t-graph-node-title');
   h.append(elt('strong',name),elt('small',table.hasPoints?'Pts':''));b.append(h);
   const teams=elt('span',null,'zok-t-graph-teams');b.append(teams);
   for(const t of table.rows.slice(0,4)){
    const row=elt('span',null,'zok-t-graph-team');
    row.append(elt('span',(t.place?t.place+'. ':'')+displayTeam(c,t.name)),elt('b',table.hasPoints?String(t.points):''));teams.append(row);
   }
   if(table.rows.length>4)teams.append(elt('small','+'+(table.rows.length-4)+' equips'));
   b.append(elt('span',boxCount(fk.length,'partit','partits')+' i taula ›','zok-t-graph-more'));
   titleAt.set(name,b);groupNodes.push(b);
  }
  if(groupNodes.length){graph.append(elt('p','Fase de grups','zok-t-graph-label'));makeRow(groupNodes);}
  const knockout=ordered.filter(f=>!groupTitles.includes(stageOf(f.phase)));
  const semifinals=knockout.filter(f=>stageOf(f.phase)==='Semifinals');
  const finals=knockout.filter(f=>stageOf(f.phase)==='Final');
  const placement=knockout.filter(f=>stageOf(f.phase)==='Partits de posició');
  const podium=placement.filter(f=>/^3(?:\D|$)/.test(canon(f.phase)));
  const extra=knockout.filter(f=>![...semifinals,...finals,...placement].includes(f));
  function fixture(f){
   const fallback=()=>[...grid.querySelectorAll('[data-fixture-id]')].find(n=>n.dataset.fixtureId===f.id);
   const isFinal=finals.includes(f),isPodium=podium.includes(f),placementMatch=placement.includes(f);
   const h=displayTeam(c,f.home)||refText(f.homeRef,placementMatch&&!isPodium);
   const a=displayTeam(c,f.away)||refText(f.awayRef,placementMatch&&!isPodium);
   const name=f.phase||'Partit';
   const b=button(name+': '+h+' i '+a+(f.result?', '+f.result.homeScore+' a '+f.result.awayScore:''),'is-match'+(isFinal?' is-final':isPodium?' is-podium':placementMatch?' is-position':''),x=>{
    const row=fallback();if(row)openDiagramDetail(name,row,x);
   });
   const title=elt('span',null,'zok-t-graph-node-title');title.append(elt('strong',name),elt('small',f.time?.replace(':','.')||''));b.append(title);
   if(placementMatch&&!isPodium&&!f.result&&!f.home&&!f.away)b.append(elt('span',h+' · '+a,'zok-t-graph-match-team'));
   else if(!f.home&&!f.away&&!f.result&&(isFinal||isPodium)&&[f.homeRef,f.awayRef].every(v=>v?.startsWith(isFinal?'@guany:':'@perd:'))&&[f.homeRef,f.awayRef].every(v=>semifinals.some(s=>s.id===v.split(':')[1]))){
    b.append(elt('span',isFinal?'Guanyadors de les semis':'Perdedors de les semis','zok-t-graph-match-team'));
    b.append(elt('small','Marcador pendent','zok-t-graph-more'));
   }else if(f.home||f.away||f.homeRef||f.awayRef){
    for(const [text,side,goals] of [[h,f.home,f.result?.homeScore],[a,f.away,f.result?.awayScore]]){
     const n=elt('span',null,'zok-t-graph-team zok-t-graph-match-team');
     const winner=f.winner&&!f.provisional&&same(f.winner,side);
     if(winner)n.classList.add('is-winner');n.append(elt('span',text),elt('b',goals==null?'':String(goals)));b.append(n);
    }
    if(f.provisional)b.append(elt('small','Provisional','zok-t-graph-more'));
   }else b.append(elt('small','Mostra el detall ›','zok-t-graph-more'));
   b.dataset.zokColorFixture='1';tintCard(b,selected,c,f);fixtureAt.set(f.id,b);// Published pairings can be literal team names after the semifinals.
   // Preserve the diagram connection only if the actual predecessor is unique.
   const refs=[f.homeRef,f.awayRef].map((ref,i)=>{
    if(ref?.startsWith('@')||!(isFinal||isPodium))return ref;
    const team=i===0?f.home:f.away,kind=isFinal?'winner':'loser',prior=semifinals.filter(s=>team&&s[kind]&&same(team,s[kind]));
    return prior.length===1?'@'+(isFinal?'guany':'perd')+':'+prior[0].id:ref;
   });
   targets.set(f.id,refs);return b;
  }
  // Existing published rounds are ordered before their descendants. No empty
  // rounds are invented for a category that proceeds directly to the final.
  const remaining=new Map(extra.map(f=>[f.id,f]));
  const depends=f=>[f.homeRef,f.awayRef].map(v=>/^@(guany|perd):(.+)$/.exec(v||'')?.[2]).filter(Boolean);
  while(remaining.size){
   let layer=[...remaining.values()].filter(f=>!depends(f).some(id=>remaining.has(id)));
   if(!layer.length)layer=[...remaining.values()];
   makeRow(layer.map(fixture),'has-links');for(const f of layer)remaining.delete(f.id);
  }
  if(semifinals.length)makeRow(semifinals.map(fixture),'has-links');
  for(const row of diagramPlacementRows(placement))makeRow(row.map(fixture),'has-links has-positions');
  for(const f of finals)makeRow([fixture(f)],'has-links has-final');
  if(finals.length===1){
   const f=finals[0],champ=f.winner&&!f.provisional&&score(f.result)?displayTeam(c,f.winner):'pendent';
   const trophy=elt('div','🏆 Campió: '+champ,'zok-t-graph-node is-champ');
   makeRow([trophy],'has-champ');edges.push({from:fixtureAt.get(f.id),to:trophy,kind:'win'});
  }
  for(const [id,refs] of targets){
   const to=fixtureAt.get(id);
   for(const ref of refs){
    const group=/^@([AB])[1-9]\d*$/.exec(ref||'');
    const prev=/^@(guany|perd):(.+)$/.exec(ref||'');
    const from=group?titleAt.get('Grup '+group[1])||titleAt.get('Grup únic')||titleAt.get('Lligueta'):prev?fixtureAt.get(prev[2]):null;
    const kind=prev?.[1]==='guany'?'win':prev?.[1]==='perd'?'lose':'seed';
    if(from&&to&&from!==to&&!edges.some(e=>e.from===from&&e.to===to&&e.kind===kind))edges.push({from,to,kind});
   }
  }
  function paths(){
   if(!graph.isConnected)return;
   // The viewport is the app's scroll frame in embedded mode. Fill spare
   // height only for an actual multi-round diagram; tall diagrams keep scrolling.
   if(graph.querySelectorAll('.zok-t-graph-row').length>=3){
    const viewport=document.documentElement.clientHeight;
    const top=graph.getBoundingClientRect().top+window.scrollY;
    const room=Math.max(0,Math.min(690,Math.floor(viewport-top-24)))+'px';
    if(graph.style.getPropertyValue('--zok-graph-space')!==room)graph.style.setProperty('--zok-graph-space',room);
   }
   const box=graph.getBoundingClientRect();if(!box.width||!box.height)return;
   svg.setAttribute('viewBox','0 0 '+box.width+' '+box.height);
   const seen=new Set(),frag=document.createDocumentFragment();
   for(const {from,to,kind} of edges){
    const p=from.getBoundingClientRect(),q=to.getBoundingClientRect();
    const y1=p.bottom-box.top,y2=q.top-box.top;if(y2<=y1+2)continue;
    const offset=kind==='win'?-0.13:kind==='lose'?0.15:0;
    const x1=p.left-box.left+p.width*(0.5+offset),x2=q.left-box.left+q.width*0.5;
    const fromRow=from.parentElement,toRow=to.parentElement;
    const departure=Math.max(y1,fromRow.getBoundingClientRect().bottom-box.top);
    const mid=departure+(y2-departure)*(kind==='win'?0.32:kind==='lose'?0.72:0.5);
    let route='M '+x1+' '+y1+' V '+mid+' H '+x2+' V '+(y2-2);
    // Keep skips (semifinal winners past the placement row, and group seeds)
    // on distinct side rails; horizontal runs stay between rows, never on a card.
    if(fromRow.nextElementSibling!==toRow&&y2-departure>22){
     const railOffset=kind==='win'?2:kind==='lose'?5:8;
     const rail=p.left+p.width/2<box.left+box.width/2?railOffset:box.width-railOffset;
     const start=departure+(kind==='seed'?5:10),end=y2-(kind==='seed'?9:5);
     route='M '+x1+' '+y1+' V '+start+' H '+rail+' V '+end+' H '+x2+' V '+(y2-2);
    }
    if(seen.has(route))continue;seen.add(route);
    const path=document.createElementNS(NS,'path');path.setAttribute('d',route);path.setAttribute('class','is-'+kind);frag.append(path);
    const tip=document.createElementNS(NS,'path');tip.setAttribute('d','M '+(x2-3)+' '+(y2-6)+' l 3 4 l 3 -4');tip.setAttribute('class','is-'+kind+' is-tip');frag.append(tip);
   }
   svg.replaceChildren(frag);
  }
  diagramResize?.disconnect();
  if(typeof ResizeObserver==='function'){diagramResize=new ResizeObserver(paths);diagramResize.observe(graph);diagramResize.observe(document.documentElement);}
  requestAnimationFrame(paths);
  return graph;
 }
 function draw(host,categories,results){
  categories=sortTournamentCategories(categories);
  const publicView=host===$('bracket');
  const showFlow=publicView&&viewMode==='esquema';
  if(publicView){shownBracket={categories,results};updateViewControls(categories);if(viewMode==='normativa')return;}
  host.classList.toggle('zok-t-flow',showFlow);
  const opened=publicView&&!showFlow&&partitsOpened?partitsOpened:boxStates(host);
  if(publicView&&!showFlow){partitsOpened=null;diagramResize?.disconnect();}
  if(publicView&&!bracketInitialized&&categories.length){
   bracketInitialized=true;
   const c=requestedCategory&&(categories.find(c=>c.id===requestedCategory)||categories.find(c=>same(c.label,requestedCategory)));
   if(c){opened.add(c.id); for(const stage of stages)opened.add(c.id+':'+stage);}
  }
  host.replaceChildren();
  if(publicView&&!categories.length){host.append(elt('p','Els partits i les categories encara no estan confirmats.','zok-t-empty'));return;}
  for(const c of categories){
   if(showFlow&&viewCategory&&viewCategory!==c.id)continue;
   const visibility=showFlow?new Set([c.id,...stages.map(title=>c.id+':'+title)]):opened;
   const el=disclosure(c.id,c.label||'Categoria',(publicView&&publicKind==='ok3x3'&&c.qualifierSlots?.length&&!c.fixtures.length?'Places de classificació':boxCount(c.fixtures.length,'partit','partits')),visibility,'category zok-t-program','h3');
   if((publicView?publicKind:kindOf(draft))!=='hockey'){
    if(c.date)el.append(elt('p',dateLabel(c.date),'zok-t-stage-caption'));
    if(Array.isArray(c.qualifierSlots)&&c.qualifierSlots.length){
     const slots=elt('ul',null,'zok-t-stage-teams');
     for(const slot of c.qualifierSlots)slots.append(elt('li',(slot.label||'Plaça')+' · '+(slot.team?slot.team.toLocaleUpperCase('ca'):'Per confirmar')));
     el.append(slots);
    }
    for(const [team,players] of Object.entries(c.rosters||{})){
     if(!players?.length)continue;
     const r=elt('details',null,'zok-t-roster');r.append(elt('summary',team.toLocaleUpperCase('ca')+' · Jugadors'));
     const list=elt('ul');for(const player of players)list.append(elt('li',player.name+' · '+String(player.club||'').toLocaleUpperCase('ca')));r.append(list);el.append(r);
    }
   }
   const fixturesByStage=new Map();
   const ordered=resolve(c,results).map(f=>publicView?localMatch(f,c):f).sort(order);
   const qualified=new Set(showFlow?ordered.flatMap(f=>[
     /^@[AB][1-9]/.test(f.homeRef||'')&&f.home?canon(f.home):'',
     /^@[AB][1-9]/.test(f.awayRef||'')&&f.away?canon(f.away):''
   ]).filter(Boolean):[]);
   for(const f of ordered){
    const section=stageOf(f.phase);
    if(!fixturesByStage.has(section))fixturesByStage.set(section,[]);
    fixturesByStage.get(section).push(f);
   }
   for(const key of ['A','B'])if(c.groups?.[key]?.length&&!fixturesByStage.has('Grup '+key))fixturesByStage.set('Grup '+key,[]);
   const grid=elt('div',null,'zok-t-stage-grid zok-t-bracket-grid');
   for(const title of stages){
    const fixtures=fixturesByStage.get(title);if(!fixtures)continue;
    const stage=disclosure(c.id+':'+title,title,boxCount(fixtures.length,'partit','partits'),visibility,'zok-t-stage'+(['Semifinals','Final','Altres eliminatòries','Partits de posició'].includes(title)?' zok-t-knockout':''),'h4');
    if(title==='Final'){
     stage.classList.add('zok-t-final-stage');
     const f=fixtures.length===1?fixtures[0]:null;
     if(f?.winner&&score(f.result)&&!f.provisional)stage.append(elt('p','🏆 Campió: '+displayTeam(c,f.winner),'zok-t-champion'));
    }
    drawStandings(stage,c,title,fixtures,qualified);
    for(const f of fixtures){
     const row=elt('article',null,'zok-t-fixture'), dt=elt('div',null,'detail'), duel=elt('div',null,'zok-t-public-duel');
     const hortaMatch=publicView&&selected===hortaId&&f.home&&f.away, live=hortaMatch&&!f.result?hortaDetailModule?.hortaLiveState(hortaDetails,f.id,f.home,f.away):null;
     row.dataset.fixtureId=f.id;
     if(publicView||draft?.id){row.dataset.zokColorFixture='1';tintCard(row,publicView?selected:draft.id,c,f);}
     if(showFlow&&score(f.result)&&!f.provisional)row.classList.add('zok-t-complete');
     dt.append(elt('span',f.phase||'Fase per definir','phase'),elt('small',[dateLabel(f.date),f.time||'Hora per confirmar',f.venue].filter(Boolean).join(' · ')));
     const local=elt('div',null,'zok-t-duel-side'), visit=elt('div',null,'zok-t-duel-side');
     local.append(elt('small','Local'),elt('strong',displayTeam(c,f.home)||label(f.homeRef),!f.provisional&&f.winner&&same(f.winner,f.home)?'zok-t-winner':null));
     visit.append(elt('small','Visitant'),elt('strong',displayTeam(c,f.away)||label(f.awayRef),!f.provisional&&f.winner&&same(f.winner,f.away)?'zok-t-winner':null));
     duel.append(local,elt('span',f.result?f.result.homeScore+'–'+f.result.awayScore:live?live.homeScore+'–'+live.awayScore:'vs','zok-t-duel-score'),visit);
     if(title==='Final')row.classList.add('zok-t-final');
     row.append(dt);if(f.homeRef||f.awayRef||f.home||f.away||f.phase!=='Grup únic')row.append(duel);
     if(f.result?.confirmedScore===true&&c.points?.directWin===1&&[f.result.homePoints,f.result.awayPoints].every(Number.isInteger))row.append(elt('small','FD: '+(f.result.directWinner==='tie'?'empat':f.result.directWinner==='home'?displayTeam(c,f.home):f.result.directWinner==='away'?displayTeam(c,f.away):'pendent de confirmar')+' · Punts: '+f.result.homePoints+'–'+f.result.awayPoints));
     if(!f.provisional&&f.result&&f.winner&&f.result.homeScore===f.result.awayScore)row.append(elt('small',(f.result.directWinner==='home'||f.result.directWinner==='away'?'Faltes directes: ':'Desempat: ')+displayTeam(c,f.winner)));
     else if(f.provisional)row.append(elt('small','Marcador provisional'));
     else if(!f.home||!f.away){
      if(f.homeRef||f.awayRef)row.append(elt('small','Pendent de la classificació o del desempat'));
      else if(f.phase!=='Grup únic')row.append(elt('small','El programa no indica els equips.'));
     }
     if(hortaMatch&&host===$('bracket')&&(f.result||live)){
      if(live){row.classList.add('zok-t-horta-inplay');const b=elt('span','● En joc · '+(live.phaseLabel||'Provisional'),'zok-t-horta-live');row.append(b);}
      const btn=elt('button','Detall / Acta','zok-t-horta-detail-button');btn.type='button';
      btn.onclick=()=>void hortaDetailReader().then(m=>m.openHortaDetail(f.id,{home:f.home,away:f.away,category:c.label,phase:f.phase,date:f.date,time:f.time,venue:f.venue},btn)).catch(()=>{btn.textContent='Detall no disponible';});
      row.append(btn);
     }
     if(inApp&&selected&&host===$('bracket')&&f.date&&(f.home||f.away||f.homeRef||f.awayRef)){
      const click=elt('button',null,'zok-t-fixture-open'),hint=elt('small',null,'zok-t-fixture-notice');
      click.type='button';
      click.setAttribute('aria-label','Edita partit: '+(f.home||label(f.homeRef))+' – '+(f.away||label(f.awayRef)));
      hint.setAttribute('role','status');
      click.onclick=async()=>{
       if(click.disabled)return;click.disabled=true;hint.textContent='';
       const panel=click.closest('.zok-t-graph-dialog');
       try{if(!await window.ZonaOKOpenTournamentMatch?.(c.id,f.id))hint.textContent='Ara no s’ha pogut obrir el partit.';else if(panel?.open)panel.close();}
       catch{hint.textContent='Ara no s’ha pogut obrir el partit.';}
       finally{click.disabled=false;}
      };
      row.append(click,hint);
     }
     stage.append(row);
    }
    grid.append(stage);
   }
   if(showFlow)host.append(drawDiagram(c,fixturesByStage,grid,ordered));
   else{el.append(grid);host.append(el);}
  }
 }
 const pull=async u=>{const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);try{const r=await fetch(u,{cache:'no-store',signal:ctrl.signal});if(!r.ok)throw Object.assign(Error('No disponible'),{status:r.status});return await r.json()}finally{clearTimeout(timer)}};
 if(selected)void pull('zonaok-torneig-equips.json?v=20261220-esquema1').then(map=>{
  if(map?.schema!=='zonaok-torneig-equips-v1')return;
  tablesCatalog=map;if(shownBracket)draw($('bracket'),shownBracket.categories,shownBracket.results);
 }).catch(()=>{});
 async function post(data){
  const key=publisherToken();
  if(!/^(?:[A-Za-z0-9_-]{43}|z1\.[A-Za-z0-9_-]{43}\.\d{10}\.[A-Za-z0-9_-]{43})$/.test(key))throw Error('Activa el mateix permís que fas servir per publicar amistosos.');
  const r=await fetch(registry,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(r.status===401||r.status===403)throw Error('El permís de publicació no és vàlid en aquest dispositiu.');
  if(r.status===409)throw Error('Aquest torneig ha canviat o no tens permís per editar-lo. Obre la versió publicada abans de tornar-ho a provar.');
  if(r.status===400&&data.action==='create-canonical'){const body=await r.json().catch(()=>null);if(body?.error==='schedule_required')throw Error('Afegeix almenys un partit amb data abans de publicar.');}
  if(r.status===400&&data.action==='save-canonical-programme')throw Error('Revisa els equips, les dates i els encreuaments. Els partits començats o amb una acta compartida mantenen els equips i la identitat.');
  if(r.status===400&&data.action==='save-canonical')throw Error('Revisa el nom, la seu, les dates i les hores. No s’ha confirmat cap canvi.');
  if(r.status===400)throw Error('Revisa els equips, els creuaments i les hores. No es pot publicar un resultat d’un partit que encara no ha començat.');
  if(!r.ok)throw Error('El servei no ha confirmat la publicació. El formulari continua obert.');
  return await r.json();
 }
 const datesById=new Map();let directoryVersion=0;
 function tournamentDateRange(t){
  return [...new Set([t?.startDate,t?.endDate,...(t?.categories||[]).flatMap(c=>[c.date,...(c.fixtures||[]).map(f=>f.date)])].filter(isTournamentDate))].sort();
 }
 function tournamentDates(t){
  const ds=tournamentDateRange(t);
  if(!ds.length)return 'Data per confirmar';
  return ds.length===1?dateLabel(ds[0]):dateLabel(ds[0])+' – '+dateLabel(ds.at(-1));
 }
 async function showPublicLinks(rows=[]){
  if(selected)return;
  const links=$('public-list'),version=++directoryVersion;
  const official=localTournaments.find(t=>t.id===exampleId)?.canonicalProgramme?null:rows.find(t=>t?.id===exampleId&&kindOf(t)==='ok3x3'&&typeof t.name==='string');
  const localIds=new Set(localTournaments.map(t=>t.id));
  const remote=rows.filter(t=>t&&typeof t.name==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/i.test(t.id)&&!localIds.has(t.id));
  const pending=[],cards=[];
  for(const entry of [...localTournaments.map(t=>official&&t.id===exampleId?{...t,...official,example:false}:t),...remote]){
   const cached=datesById.get(entry.id+'|'+entry.revision);
   const t={...entry,startDate:entry.startDate||cached?.startDate||'',endDate:entry.endDate||cached?.endDate||''};
   const a=elt('a',null,'zok-t-directory-card');a.href=tournamentUrl(t.id);a.dataset.kind=kindOf(t);
   const dates=elt('span',t.dates||cached?.label||'Data per confirmar','zok-t-directory-date');
   a.append(elt('span',formats[kindOf(t)],'zok-t-format-tag'),elt('strong',t.name),dates,elt('span',t.location||'Ubicació per confirmar','zok-t-directory-place'),elt('span',t.example?'Mostra · equips pendents':t.pending?'Programa pendent':'Veure partits ↗','zok-t-directory-open'));
   const check=elt('span',null,'zok-t-directory-check');
   check.setAttribute('role','img');check.setAttribute('aria-label','Torneig passat');
   const tick=elt('span','✓');tick.setAttribute('aria-hidden','true');check.append(tick);
   cards.push({t,a,check});
   if(!t.endDate&&!cached)pending.push([t,dates]);
  }
  const renderOrder=()=>{
   if(directoryVersion!==version)return;
   const focused=links.contains(document.activeElement)?document.activeElement:null;
   const previousPast=links.querySelector('.zok-t-directory-past');
   const pastOpen=previousPast?.open===true;
   const focusedPastSummary=focused===previousPast?.firstElementChild;
   const today=madridCalendarDate();
   const ordered=cards.slice().sort((a,b)=>tournamentDirectoryOrder(a.t,b.t,today));
   const sections=[['Propers',false],['Passats',true]].flatMap(([heading,passed])=>{
    const group=ordered.filter(({t})=>tournamentIsPast(t,today)===passed);
    if(!group.length)return [];
    const section=elt(passed?'details':'section',null,'zok-t-directory-section'+(passed?' zok-t-directory-past':''));
    const grid=elt('div',null,'zok-t-directory');
    if(passed){
     section.open=pastOpen;
     const summary=elt('summary',null,'zok-t-directory-past-summary');
     summary.append(elt('span',heading),elt('span',String(group.length),'zok-t-directory-past-count'));
     section.append(summary,grid);
    }else section.append(elt('h3',heading),grid);
    for(const {a,check} of group){
     a.classList.toggle('is-past',passed);
     if(passed)a.append(check);else check.remove();
     grid.append(a);
    }
    return [section];
   });
   links.replaceChildren(...sections);
   if(focusedPastSummary)links.querySelector('.zok-t-directory-past-summary')?.focus({preventScroll:true});
   else if(focused&&links.contains(focused))focused.focus({preventScroll:true});
  };
  renderOrder();
  async function enrich(){
   while(pending.length&&directoryVersion===version){
    const [t,node]=pending.shift();
    try{
     const fromCatalog=localTournaments.find(p=>p.id===t.id);
     const p=fromCatalog?{tournament:fromCatalog}:await pull(registry+'?id='+encodeURIComponent(t.id));
     if(p.tournament?.id!==t.id)continue;
     const dates=tournamentDateRange(p.tournament);
     const data={label:tournamentDates(p.tournament),startDate:dates[0]||'',endDate:dates.at(-1)||''};
     datesById.set(t.id+'|'+t.revision,data);t.startDate=data.startDate;t.endDate=data.endDate;node.textContent=data.label;
    }catch{}
   }
  }
  if(pending.length){await Promise.all(Array.from({length:Math.min(4,pending.length)},enrich));renderOrder();}
 }
 async function loadRegistry(){
  try{await loadCanonical();}catch{}
  showPublicLinks();
  try{
   const p=await pull(registry);
   if(p.schema!=='zonaok-torneigs-v1')throw Error('Format inesperat');
   publicReady=true;registryCaps=p.capabilities||null;verifiedMine=publisherToken()?await post({action:'mine'}).catch(()=>null):null;syncPublishButton();
   if(status.textContent===unavailable&&(!draft||canPublish(draft)))status.textContent='';
   showPublicLinks(p.rows||[]);
  }catch{publicReady=false;registryCaps=null;verifiedMine=null;syncPublishButton();if(!$('setup').hidden){if(!status.textContent||status.textContent===unavailable)status.textContent=unavailable;}else if(selected&&selected!==hortaId&&selected!==exampleId&&!archive&&!publicRecord){status.textContent='Ara no s’ha pogut llegir el registre públic de torneigs.';}}
 }
 const includes=(label,q)=>canon(q).split(' ').filter(Boolean).every(w=>canon(label).includes(w));
 function venueSearch(){
  const input=$('venue-edit'),menu=$('venue-options');
  const close=()=>{menu.hidden=true;input.setAttribute('aria-expanded','false')};
  async function paint(){
   const q=input.value.trim();if(q.length<2){close();return}
   directories??=Promise.allSettled([pull('torneig-clubs.json'),pull('zonaok-planning-venues.json')]);
   const [c,p]=await directories;if(input.value.trim()!==q||document.activeElement!==input)return;
   const clubs=(c.value||[]).filter(s=>includes(s,q)).slice(0,5).map(s=>[s,'Club']);
   const locations=(p.value?.venues||[]).filter(r=>r?.[0]&&r?.[1]&&includes(r[0]+' '+r[1],q)&&(r[5]==='Pista'||r[5]==='Pavelló'||/hoquei/i.test(r[0])))
    .slice(0,30).sort((a,b)=>Number(canon(b[0]).startsWith(canon(q)))-Number(canon(a[0]).startsWith(canon(q))))
    .map(r=>[r[0]+' · '+r[1],r[5]]);
   const seen=new Set(), hits=[...clubs,...locations].filter(r=>!seen.has(canon(r[0]))&&seen.add(canon(r[0]))).slice(0,10);
   menu.replaceChildren();
   for(const [value,type] of hits){const btn=elt('button',value,'zok-t-option');btn.type='button';btn.append(elt('small',type));btn.onclick=()=>{input.value=value;draft.location=value;close();input.focus()};menu.append(btn)}
   if(!hits.length){menu.append(elt('small','Pots escriure una ubicació manualment.','zok-t-option'))}
   menu.hidden=false;input.setAttribute('aria-expanded','true');
  }
  input.addEventListener('input',paint);input.addEventListener('focus',paint);
  input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close()}if(e.key==='ArrowDown'&&!menu.hidden){e.preventDefault();menu.querySelector('button')?.focus()}});
  menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();input.focus()} if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const all=[...menu.querySelectorAll('button')];all[(all.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+all.length)%all.length]?.focus()}});
  document.addEventListener('click',e=>{if(!e.target.closest('.zok-t-venue'))close()});
 }
 function categoryChoices(){
  const host=$('category-choices');host.replaceChildren();
  for(const name of catList){
   const lb=elt('label'),cb=document.createElement('input');cb.type='checkbox';cb.checked=draft.categories.some(c=>same(c.label,name));
   cb.onchange=()=>{
    if(cb.checked){draft.categories.push(category(name));renderEdit();return}
    const match=draft.categories.find(c=>same(c.label,name));
    if(canonicalBase&&match&&baseCategory(match)?.qualifierSlots!==undefined){cb.checked=true;status.textContent='La categoria forma part de la normativa oficial. Pots editar-ne el programa.';return;}
    if(match&&(match.fixtures.length||match.groups.A.length||match.groups.B.length)&&!confirm('Vols treure '+name+' amb els equips i partits que hi has afegit?')){cb.checked=true;return}
    draft.categories=draft.categories.filter(c=>c!==match);renderEdit();
   };
   lb.append(cb,document.createTextNode(name));host.append(lb)
  }
 }

 let officialPlayers=null;
 function loadPlayers(){
  if(officialPlayers)return officialPlayers;
  officialPlayers=(async()=>{
   const r=await fetch('imports/jugadors-master.json.gz');
   if(!r.ok||!window.DecompressionStream)throw Error('Catàleg no disponible');
   const m=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
   if(m.schema!=='zonaok-jugadors-v1'||m.source!=='FECAPA')throw Error('Catàleg no disponible');
   const names=new Map(Object.values(m.players||{}).map(x=>[String(x.playerId),x.name]));
   const result=new Map();
   for(const a of Object.values(m.memberships||{})){
    const id=String(a.playerId),name=names.get(id),club=String(a.clubName||'').trim();
    if(!/^\d+$/.test(id)||typeof name!=='string'||!club||!a.teamFilterId||a.seasonId!==m.seasonId)continue;
    result.set(JSON.stringify([id,club]),{id,name,club,scope:'HC'});
   }
   return [...result.values()];
  })();
  officialPlayers.catch(()=>{officialPlayers=null});
  return officialPlayers;
 }
 function rosterEditor(c,team){
  if(!c.rosters)c.rosters=Object.create(null);
  const own=()=>Object.hasOwn(c.rosters,team)?c.rosters[team]:[];
  const save=players=>Object.defineProperty(c.rosters,team,{value:players,enumerable:true,configurable:true,writable:true});
  const box=elt('details',null,'zok-t-roster'),list=elt('div',null,'zok-t-roster-list'),input=elt('input'),options=elt('div');
  const label=elt('label','Cerca jugador per nom o club');label.append(input); input.type='search';input.autocomplete='off';
  const heading=elt('summary','Jugadors · '+team);box.append(heading,list,label,options);
  const render=()=>{
   heading.textContent='Jugadors · '+team+' ('+own().length+')';
   list.replaceChildren(...own().map(p=>{const b=elt('button');b.append(elt('span',p.name+' · '+p.club,'zok-t-roster-player'),document.createTextNode(' ×'));b.type='button';b.onclick=()=>{save(own().filter(x=>x.id!==p.id));render();preview()};return b;}));
  };
  let epoch=0;
  input.oninput=async()=>{
   const q=input.value.trim(),run=++epoch;options.replaceChildren();
   if(q.length<2)return;
   const note=elt('small','Cercant al catàleg HC…');note.setAttribute('role','status');options.append(note);
   try{
    const players=(await loadPlayers()).filter(p=>includes(p.name+' '+p.club,q)&&!Object.values(c.rosters).some(rs=>rs.some(x=>x.id===p.id))).slice(0,12);
    if(run!==epoch)return;
    options.replaceChildren();
    for(const p of players){const b=elt('button');b.append(elt('span',p.name+' · '+p.club,'zok-t-roster-player'));b.type='button';b.onclick=()=>{
      if(Object.values(c.rosters).some(rs=>rs.some(x=>x.id===p.id)))return;
      save([...own(),p]);input.value='';epoch++;options.replaceChildren();render();preview();input.focus();
    };options.append(b);}
    if(!players.length)options.append(elt('small','Cap coincidència disponible.'));
   }catch{if(run===epoch)note.textContent='Ara no s’ha pogut llegir el catàleg HC.';}
  };
  render();return box;
 }
 function groupTeams(c,key,container,opened){
  const personal=customTeams(draft);
  const panel=disclosure(c.id+':'+key,'Grup '+key,boxCount(c.groups[key].length,'equip','equips'),opened,'zok-t-stage','h4');
  const outer=elt('div',null,'zok-t-team-group'),chips=elt('div',null,'zok-t-team-chips');
  const picker=elt('div',null,'zok-t-team-picker'),l=elt('label','Equip'),input=elt('input'),options=elt('div',null,'zok-t-team-options');
  input.id='team-'+c.id+'-'+key;l.htmlFor=input.id;
  options.id=input.id+'-opcions';options.hidden=true;options.setAttribute('role','listbox');options.setAttribute('aria-label','Equips del grup '+key);
  input.type='search';input.maxLength=120;input.placeholder=personal?'Nom personal de l’equip':'Cerca i selecciona un equip…';
  input.autocomplete='off';input.autocapitalize='none';input.spellcheck=false;input.enterKeyHint='search';
  input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-expanded','false');input.setAttribute('aria-controls',options.id);
  const add=elt('button','Afegeix');add.type='button';
  let active=-1, suggestions=[], epoch=0;
  const close=()=>{epoch++;active=-1;options.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')};
  const duplicate=value=>[...c.groups.A,...c.groups.B].some(x=>same(x,value));
  function put(value){
   value=value.trim();
   if(!value||value.startsWith('@')||duplicate(value)||c.groups[key].length>=16)return;
   c.groups[key].push(value);input.value='';close();renderChips();preview();
  }
  function mark(i){
   if(!suggestions.length)return;
   active=(i+suggestions.length)%suggestions.length;
   [...options.querySelectorAll('[role=option]')].forEach((el,k)=>el.setAttribute('aria-selected',String(k===active)));
   const n=options.children[active];if(n){input.setAttribute('aria-activedescendant',n.id);n.scrollIntoView({block:'nearest'});}
  }
  function renderChoices(values,message=''){
   suggestions=values;active=-1;input.removeAttribute('aria-activedescendant');options.replaceChildren();
   for(const [i,t] of values.entries()){
    const btn=elt('button',t.toLocaleUpperCase('ca'),'zok-t-option');btn.type='button';btn.tabIndex=-1;btn.id=options.id+'-'+i;btn.setAttribute('role','option');btn.setAttribute('aria-selected','false');
    btn.onmousedown=e=>e.preventDefault();btn.onclick=()=>put(t);options.append(btn)
   }
   if(!values.length&&message){const info=elt('div',message,'zok-t-empty');info.setAttribute('role','status');options.append(info);}
   options.hidden=!options.childElementCount;input.setAttribute('aria-expanded',String(!options.hidden));
  }
  async function search(){
   if(personal)return;
   const q=input.value.trim(),id=++epoch;
   if(canon(q).length<2){close();return}
   renderChoices([],'Cercant equips…');
   agendaTeams??=pull('zonaok-agenda-setmanes.json').then(x=>x.matches?.length?x.matches:Promise.reject()).catch(()=>pull('zonaok-tots-partits.json').then(x=>x.matches||[])).catch(()=>[]);
   const rows=await agendaTeams;
   if(id!==epoch||input.value.trim()!==q||document.activeElement!==input)return;
   const byName=new Map(), term=canon(c.label);
   for(const m of rows){
    if(!(' '+canon(m.competition||m.category||'')+' ').includes(' '+term+' '))continue;
    for(const k of ['home','away']){
     const t=m[k],club=m[k+'ClubName']||m[k+'Club']||'';
     if(typeof t==='string'&&t.trim()&&includes(t+' '+(typeof club==='string'?club:''),q)&&!duplicate(t))byName.set(canon(t),t);
    }
   }
   const qn=canon(q), ranks=t=>canon(t)===qn?0:canon(t).startsWith(qn)?1:2;
   const values=[...byName.values()].sort((a,b)=>ranks(a)-ranks(b)||a.localeCompare(b,'ca',{numeric:true})).slice(0,12);
   renderChoices(values,'Cap equip coincideix amb la cerca.');
  }
  input.addEventListener('focus',search);input.addEventListener('input',search);
  input.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();close();return}
   if((e.key==='ArrowDown'||e.key==='ArrowUp')&&suggestions.length&&!options.hidden){e.preventDefault();mark(active<0?(e.key==='ArrowDown'?0:suggestions.length-1):active+(e.key==='ArrowDown'?1:-1));return}
   if(e.key==='Enter'||e.key==='Tab'&&active>=0){
    if(e.key==='Enter')e.preventDefault();
    const found=active>=0?suggestions[active]:suggestions.find(t=>same(t,input.value));
    if(found||personal)put(found||input.value);
   }
  });
  picker.addEventListener('focusout',e=>{if(!picker.contains(e.relatedTarget))setTimeout(()=>{if(!picker.contains(document.activeElement))close()},80)});
  function renderChips(){
   chips.replaceChildren();panel.querySelector('.zok-t-disclosure-count').textContent=boxCount(c.groups[key].length,'equip','equips');
   for(const name of c.groups[key]){
    const b=elt('button',name.toLocaleUpperCase('ca')+' ×');b.type='button';b.setAttribute('aria-label','Treu '+name+' del grup '+key);
    b.onclick=()=>{if(c.fixtures.some(f=>same(f.home,name)||same(f.away,name))){status.textContent='Treu l’equip dels partits abans de treure’l del grup.';return}c.groups[key]=c.groups[key].filter(x=>x!==name);if(personal&&c.rosters&&Object.hasOwn(c.rosters,name))delete c.rosters[name];if(c.ranks?.[key])c.ranks[key]=c.ranks[key].filter(x=>x!==name);renderChips();preview()};
    chips.append(b);
    if(personal)chips.append(rosterEditor(c,name));
   }
  }
  add.onclick=()=>{
   const matched=suggestions.find(t=>same(t,input.value));
   if(personal||matched)put(matched||input.value);
   else {status.textContent='Tria un equip del catàleg per a aquest torneig d’hoquei.';input.focus();}
  };
  picker.append(l,input,options);outer.append(chips,picker,add);panel.append(outer);container.append(panel);renderChips();
 }
 function tournamentRegulation(t){
  const host=$('regulation-body'),data=t?.regulation;
  const lines=arr=>Array.isArray(arr)?arr.filter(x=>typeof x==='string'&&x.trim()):[];
  const sections=Array.isArray(data?.sections)?data.sections.filter(x=>x&&typeof x.title==='string'&&x.title.trim()&&(lines(x.paragraphs).length||lines(x.items).length)):[];
  const summary=typeof t?.rules==='string'?t.rules.trim():'';
  const complete=data?.status==='complete'&&sections.length>0;
  const intro=elt('div',null,'zok-t-regulation-intro');
  intro.append(elt('strong',complete?'Bases completes de l’edició':sections.length?'Normativa parcial':summary?'Resum disponible':'Normativa no disponible'));
  if(!complete)intro.append(elt('p',sections.length||summary?'El text disponible no recull tota la normativa del torneig.':'Encara no tenim cap document de normativa per a aquest torneig.'));
  if(data?.source?.title){
   const caption=elt('p','Font: ','zok-t-regulation-source');
   let url;
   try{const source=new URL(data.source.url);if(source.protocol==='https:')url=source.href;}catch{}
   if(url){const a=elt('a',data.source.title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';caption.append(a);}
   else caption.append(document.createTextNode(data.source.title));
   intro.append(caption);
  }
  const cards=sections.map((entry,i)=>{
   const card=elt('section',null,'zok-t-regulation-card'),heading=elt('h4');
   const number=elt('span',String(i+1),'zok-t-regulation-number');number.setAttribute('aria-hidden','true');
   heading.append(number,elt('span',entry.title));card.append(heading);
   for(const paragraph of lines(entry.paragraphs))card.append(elt('p',paragraph));
   const items=lines(entry.items);
   if(items.length){const list=elt('ul');for(const item of items)list.append(elt('li',item));card.append(list);}
   return card;
  });
  const fallback=!cards.length&&summary?elt('div',summary,'zok-t-regulation-card zok-t-regulation-summary'):null;
  host.replaceChildren(intro,...cards,...(fallback?[fallback]:[]));
 }
 // Private images are not tournament records and are never included in a catalogue payload.
 const photoRaster=(v,limit)=>typeof v==='string'&&v.length<=limit&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
 let photoDatabase=null;
 function tournamentPhotoKey(id){return archiveDraftIds.has(id)?id.slice(6):id;}
 function photoDb(){
  if(!('indexedDB' in window))return Promise.reject(Error('No disponible'));
  return photoDatabase??=new Promise((resolve,reject)=>{
   const req=indexedDB.open('zonaok-torneig-fotos-privades',1);
   req.onupgradeneeded=()=>{req.result.createObjectStore('photos')};
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Bloquejat'));
  }).catch(e=>{photoDatabase=null;throw e;});
 }
 async function photoAction(id,mode='readonly',data=null){
  const key=tournamentPhotoKey(id), db=await photoDb();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('photos',mode),store=tx.objectStore('photos');
   const req=mode==='readonly'?store.get(key):data?store.put(data,key):store.delete(key);
   tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
 }
 const photoService=registry.replace(/tournaments$/,'photos');
 const photoKind='tournament',photoSchema='zonaok-public-photo-v1';
 const photoToken=()=>/^(?:[A-Za-z0-9_-]{43}|z1\.[A-Za-z0-9_-]{43}\.\d{10}\.[A-Za-z0-9_-]{43})$/.test(publisherToken());
 const photoId=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/i.test(id);
 async function verifiedPhotoAdmin(){
  if(!photoToken())return false;
  const token=publisherToken(),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
  try{
   const r=await fetch(registry,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:ctrl.signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'mine'})});
   if(!r.ok||token!==publisherToken())return false;
   const mine=await r.json();return mine?.confirmed===true&&(mine.capabilities?.ok3x3===true||mine.capabilities?.publicPhotos===true);
  }catch{return false;}finally{clearTimeout(timer);}
 }

 function validPublishedPhoto(p){
  return p===null||p&&photoRaster(p.value,350000)&&photoRaster(p.source,600000)&&typeof p.zoom==='number'&&Number.isFinite(p.zoom)&&p.zoom>=.6&&p.zoom<=3;
 }
 function validatePhotoPacket(p,id){
  if(p?.schema!==photoSchema||p.kind!==photoKind||p.id!==id||!Number.isSafeInteger(p.revision)||p.revision<0||!validPublishedPhoto(p.photo))throw Error('Resposta de la foto no vàlida.');
  return p;
 }
 async function publicPhoto(id){
  if(!photoId(id))throw Error('Torneig no vàlid.');
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),30000);
  try{
   const r=await fetch(photoService+'?kind='+photoKind+'&id='+encodeURIComponent(id),{credentials:'omit',cache:'no-store',signal:ctrl.signal,redirect:'error'});
   if(!r.ok)throw Error('No s’ha pogut llegir la foto pública.');
   return validatePhotoPacket(await r.json(),id);
  }finally{clearTimeout(timer);}
 }
 function fromPublishedPhoto(photo){
  return photo?{value:photo.value,state:{source:photo.source,zoom:photo.zoom}}:null;
 }
 function samePhoto(a,b){
  return (a?.value||'')===(b?.value||'')&&(a?.state?.source||'')===(b?.state?.source||'')&&(a?.state?.zoom??1)===(b?.state?.zoom??1);
 }
 function editorPhoto(editor){
  if(!editor)return null;
  if(editor.pending)throw Error('Espera que s’acabi de preparar la foto.');
  const value=editor.value||'',state=editor.state;
  if(!value)return null;
  if(!photoRaster(value,350000))throw Error('La foto no és vàlida.');
  if(state?.source&&!photoRaster(state.source,3000000))throw Error('La foto és massa gran.');
  return {value,state:state?.source?{source:state.source,zoom:state.zoom}:null};
 }
 async function compactPublicSource(source,value){
  let raw=source||value;
  if(photoRaster(raw,600000))return raw;
  if(!photoRaster(raw,3000000))throw Error('No s’ha pogut preparar la foto pública.');
  const img=new Image();img.src=raw;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>50000000)throw Error('La foto és massa gran.');
  const c=elt('canvas');
  for(const size of [1024,840,640,480,320]){
   const scale=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));
   c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#061d33';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
   const compact=c.toDataURL('image/jpeg',.78);
   if(photoRaster(compact,600000))return compact;
  }
  throw Error('La foto pública és massa gran. Tria una imatge més petita.');
 }
 function publishedPhotoEquals(a,b){return a===null&&b===null||!!a&&!!b&&a.value===b.value&&a.source===b.source&&a.zoom===b.zoom;}
 async function publishTournamentPhoto(session,button,message){
  if(!session.publicPacket||session.blocked||!photoToken()||button.disabled)return;
  // Explicit independent write: never occurs from a draft or the ordinary catalogue save.
  button.disabled=true;session.editor.element.inert=true;
  const prior=session.publicPacket;
  let sent=false;
  try{
   const next=editorPhoto(session.editor);
   if(!next&&!prior.photo)throw Error('Tria una foto abans de publicar.');
   const prepared=next?{value:next.value,source:await compactPublicSource(next.state?.source,next.value),zoom:next.state?.zoom??1}:null;
   if(publishedPhotoEquals(prepared,prior.photo)){message.textContent='Aquesta foto ja està publicada i verificada.';return;}
   message.textContent='Publicant i verificant la foto…';
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),30000);
   let r;
   try{
    sent=true;
    r=await fetch(photoService,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:ctrl.signal,headers:{Authorization:'Bearer '+publisherToken(),'Content-Type':'application/json'},body:JSON.stringify({action:'save',kind:photoKind,id:prior.id,revision:prior.revision,photo:prepared})});
   }finally{clearTimeout(timer);}
   if(r.status===401||r.status===403){sent=false;session.blocked=true;throw Error('El permís de publicació de fotos no és vàlid en aquest dispositiu.');}
   if(r.status===409){sent=false;session.blocked=true;throw Error('La foto pública ha canviat. Torna a obrir l’editor abans de publicar.');}
   if(!r.ok){if(r.status<500)sent=false;throw Error('El servei no ha confirmat la publicació de la foto.');}
   const result=await r.json();
   if(result?.confirmed!==true||result.kind!==photoKind||result.id!==prior.id||result.revision!==prior.revision+1||!publishedPhotoEquals(result.photo,prepared))throw Error('No s’ha pogut confirmar la publicació.');
   const checked=await publicPhoto(prior.id);
   if(checked.revision!==result.revision||!publishedPhotoEquals(checked.photo,prepared))throw Error('No s’ha pogut verificar la foto pública.');
   sent=false;session.publicPacket=checked;
   message.textContent=prepared?'Foto publicada i verificada. La veuran tots els usuaris.':'Eliminació de la foto pública verificada. La còpia privada, si n’hi ha, no s’ha modificat.';
   if(prior.id===selected)void showTournamentPhoto();
  }catch(error){
   if(sent){session.blocked=true;message.textContent='No s’ha pogut verificar la publicació de la foto. Torna a obrir l’editor per comprovar-ho.';}
   else message.textContent=error.message||'No s’ha pogut publicar la foto.';
  }finally{session.editor.element.inert=false;session.updatePublishButton?.();}
 }
 let draftPhoto=null;
 function mountTournamentPhotoColumns(host,details){
  if(!document.getElementById('zok-t-photo-columns-style')){
   const style=elt('style');style.id='zok-t-photo-columns-style';
   style.textContent=`
     .zok-tournaments form .zok-t-photo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 10px;align-items:start;min-width:0;margin:7px 0 12px}
     .zok-tournaments form .zok-t-photo-grid>.zok-t-tournament-photo-field{display:contents}
     .zok-tournaments form .zok-t-photo-grid .zok-t-photo-left{grid-column:1;grid-row:1;min-width:0;align-self:start}
     .zok-tournaments form .zok-t-photo-grid .zok-t-photo-left>strong{display:block;color:#edf6ff;font-size:.95rem;overflow-wrap:anywhere}
     .zok-tournaments form .zok-t-photo-grid>.zok-t-photo-details{grid-column:2;grid-row:1;display:grid;grid-template-columns:minmax(0,1fr);align-items:start;min-width:0;gap:7px;margin:0;padding:0}
     .zok-tournaments form .zok-t-photo-grid>.zok-t-photo-details>*{min-width:0;max-width:100%;overflow-wrap:anywhere}
     .zok-tournaments form .zok-t-photo-grid>.zok-t-photo-details input{width:100%;min-width:0;max-width:100%;box-sizing:border-box}
     .zok-tournaments form .zok-t-photo-grid .zok-t-photo-privacy,.zok-tournaments form .zok-t-photo-grid .zok-t-public-photo-tools{grid-column:1/-1;min-width:0;overflow-wrap:anywhere}
     .zok-tournaments form .zok-t-photo-grid .zok-t-photo-privacy{font-size:.78rem;color:#c3d9eb;line-height:1.3}
     .zok-tournaments form .zok-t-photo-grid .zok-t-public-photo-tools button{max-width:100%;white-space:normal;overflow-wrap:anywhere}
     .zok-tournaments form .zok-t-photo-grid .zok-t-photo-editor,.zok-tournaments form .zok-t-photo-grid .zok-t-photo-editor>div{min-width:0;max-width:100%}
   `;
   document.head.append(style);
  }
  if(!details||host.parentElement?.classList.contains('zok-t-photo-grid'))return;
  const grid=elt('div',null,'zok-t-photo-grid');
  details.before(grid);details.classList.add('zok-t-photo-details');grid.append(host,details);
 }
 function setupTournamentPhoto(host,tournamentId,details){
  mountTournamentPhotoColumns(host,details);
  const session={id:tournamentId,editor:null,old:null,initial:null,ready:null,publicPacket:null,blocked:false};
  const control=elt('div',null,'zok-t-photo-editor'),privacy=elt('small','La foto es desa en aquest dispositiu. No es publicarà sense que ho triïs.','zok-t-photo-privacy');
  const left=elt('div',null,'zok-t-photo-left');left.append(elt('strong','Foto (opcional)'),control);
  host.replaceChildren(left,privacy);
  session.ready=(async()=>{
   try{
    if(!window.ZonaOKPhotoEditor)throw Error('No disponible');
    const key=tournamentPhotoKey(tournamentId);
    // Opening a new draft (including a draft on the directory screen) cannot request a public write.
    const potentiallyPublic=selected===key&&photoId(key);
    const [old,shared]=await Promise.all([photoAction(tournamentId).catch(()=>null),potentiallyPublic?publicPhoto(key).catch(()=>null):null]);
    if(!control.isConnected)return;
    session.old=photoRaster(old?.value,350000)?old:null;
    session.publicPacket=shared;
    // Prefer a public image when one exists. A private image can be published only from an explicit click.
    session.initial=fromPublishedPhoto(shared?.photo)||session.old;
    session.editor=window.ZonaOKPhotoEditor.create({value:session.initial?.value||'',state:session.initial?.state,compact:true,onChange:()=>session.updatePublishButton?.()});
    // Same compact left-hand crop as the training editor: pinch instead of +/-.
    for(const button of session.editor.element.querySelectorAll('button'))if(['+ Apropa','− Allunya'].includes(button.getAttribute('aria-label')))button.remove();
    session.editor.element.style.justifyItems='start';
    const preview=session.editor.element.querySelector('canvas'),upload=[...session.editor.element.querySelectorAll('button')].find(x=>x.textContent==='Puja o ajusta la foto');
    if(preview){preview.style.width='min(190px,100%)';preview.setAttribute('aria-label','Vista prèvia del retall. Pessiga amb dos dits per ajustar la foto.');}
    if(upload){upload.style.setProperty('max-width','100%','important');upload.style.setProperty('font-size','12px','important');upload.style.setProperty('padding','6px 8px','important');upload.style.setProperty('white-space','normal','important');}
    control.append(session.editor.element);
    if(shared&&await verifiedPhotoAdmin()&&control.isConnected){
     const tools=elt('div',null,'zok-t-public-photo-tools'),button=elt('button','Publica la foto'),message=elt('small',shared.photo?'Hi ha una foto pública. Els altres usuaris la poden veure.':'Publica-la si vols que tots els usuaris la vegin.');
     button.type='button';message.setAttribute('role','status');
     tools.append(button,message);host.append(tools);
     privacy.textContent='Desa la foto localment o publica-la per a tots els usuaris. El programa del torneig no canviarà.';
     session.updatePublishButton=()=>{
      const empty=!session.editor.value;
      button.textContent=empty&&session.publicPacket.photo?'Elimina la foto pública':'Publica la foto';
      button.disabled=session.blocked||session.editor.pending||session.editor.element.inert||empty&&!session.publicPacket.photo;
     };
     button.onclick=()=>void publishTournamentPhoto(session,button,message);
     session.updatePublishButton();
    }else if(potentiallyPublic){
     privacy.textContent=shared?'La foto que afegeixis només es desa en aquest dispositiu; la publicació requereix permís.':'La foto que afegeixis només es desa en aquest dispositiu. La publicació no està disponible.';
    }
   }catch{control.replaceChildren(elt('small','El selector de fotos no està disponible en aquest dispositiu.'));}
  })();
  return session;
 }
 async function saveTournamentPhoto(session){
  if(!session)return false;
  await session.ready;
  if(!session.editor)return false;
  const next=editorPhoto(session.editor);
  if(samePhoto(next,session.initial))return false;
  try{await photoAction(session.id,'readwrite',next)}catch{throw Error('No s’ha pogut desar la foto en aquest dispositiu.');}
  session.old=next;session.initial=next;
  if(tournamentPhotoKey(session.id)===selected)void showTournamentPhoto();
  return true;
 }
 function viewTournamentPhoto(photo,thumb){
  if(document.querySelector('dialog.zok-t-photo-view[open]'))return;
  const d=elt('dialog',null,'zok-t-photo-view'),head=elt('header'),title=elt('strong','Foto del torneig'),close=elt('button','×'),img=elt('img');
  d.setAttribute('aria-label','Foto del torneig ampliada');close.type='button';close.setAttribute('aria-label','Tanca la foto');
  img.alt='Foto completa del torneig';img.src=photoRaster(photo.state?.source,3000000)?photo.state.source:photo.value;
  img.addEventListener('error',()=>{if(img.getAttribute('src')!==photo.value)img.src=photo.value;},{once:true});
  head.append(title,close);d.append(head,img);close.onclick=()=>d.close();
  d.addEventListener('close',()=>{d.remove();if(thumb.isConnected)thumb.focus({preventScroll:true});},{once:true});
  document.body.append(d);d.showModal();
 }
 let photoViewVersion=0;
 async function showTournamentPhoto(){
  if(!selected)return;
  const thumb=$('tournament-photo-thumb'),generation=++photoViewVersion;
  try{
   const [shared,local]=await Promise.all([publicPhoto(selected).catch(()=>null),photoAction(selected).catch(()=>null)]);
   if(generation!==photoViewVersion)return;
   const photo=fromPublishedPhoto(shared?.photo)||local;
   if(!photoRaster(photo?.value,350000)){thumb.hidden=true;thumb.replaceChildren();return;}
   const img=elt('img');img.alt='Foto del torneig';img.src=photo.value;thumb.replaceChildren(img);
   thumb.onclick=()=>viewTournamentPhoto(photo,thumb);thumb.hidden=false;
  }catch{if(generation===photoViewVersion)thumb.hidden=true;}
 }
 void showTournamentPhoto();
 const canonicalButton=$('edit-canonical'),canonicalEditor=$('canonical-editor');
 let canonicalSaving=false,canonicalCheck=null;
 async function checkCanonicalEditor(){
  if(!publisherToken()||!selected)return null;
  if(canonicalCheck)return canonicalCheck;
  canonicalCheck=Promise.all([post({action:'mine'}),tournamentReader().then(m=>m.readTournamentService())])
   .then(([mine,packet])=>{if(mine?.confirmed!==true)return null;const record=packet.tournaments.find(t=>t.id===selected);
     const programme=mine.capabilities?.canonicalProgramme===true&&mine.canonicalIds?.includes(selected);
     if(!record||!programme&&mine.capabilities?.canonicalColors!==true&&mine.capabilities?.canonicalTournaments!==true)return null;
     verifiedMine=mine;return {record,programme,full:mine.capabilities?.canonicalTournaments===true&&selected!==exampleId};})
   .catch(()=>null).finally(()=>{canonicalCheck=null;});
  return canonicalCheck;
 }
 function syncCanonicalEditor(){
  if(canonicalEditor.hidden===false||!publisherToken())return;
  void checkCanonicalEditor().then(record=>{canonicalButton.hidden=!record;});
 }
 function closeCanonicalEditor(){
  if(canonicalSaving)return;
  canonicalEditor.hidden=true;$('browse').hidden=false;
  $('canonical-fields').replaceChildren();$('canonical-status').textContent='';
  if(!canonicalButton.hidden)canonicalButton.focus({preventScroll:true});
 }
 $('canonical-close').onclick=closeCanonicalEditor;
 canonicalButton.onclick=async()=>{
  canonicalButton.disabled=true;
  const access=await checkCanonicalEditor();
  canonicalButton.disabled=false;
  const record=access?.record,full=access?.full===true;
  if(!record){canonicalButton.hidden=true;status.textContent='Ara no s’ha pogut verificar l’edició pública. No s’ha modificat res.';return;}
  if(access.programme){open(structuredClone(record),record.revision,record);return;}
  const fields=$('canonical-fields'),changes=[];
  function field(host,label,key,initial,out,type='text',limit=180){
   const wrap=elt('label',label),input=elt('input');input.type=type;if(type==='text')input.maxLength=limit;
   input.value=initial||'';const value=input.value;wrap.append(input);host.append(wrap);
   changes.push(()=>{delete out[key];if(input.value===value)return false;const next=input.value.trim();if(!next||/[<>\p{Cc}\p{Cf}]/u.test(next)||type==='date'&&!isTournamentDate(next))throw Error('Revisa el camp «'+label+'».');out[key]=next;return true;});
  }
  fields.replaceChildren();
  const top=elt('div',null,'zok-t-canonical-fields'),t={id:record.id},directory={};
  if(full){
  field(top,'Nom del torneig','name',record.name,t);
  field(top,'Seu del torneig','location',record.location,t);
  field(top,'Data d’inici','startDate',record.directory.startDate,directory,'date');
  field(top,'Data de fi','endDate',record.directory.endDate,directory,'date');
  field(top,'Dates que es mostren a la llista','dates',record.directory.dates,directory,'text',240);
  fields.append(top);
  }
  const selectedColors={...(record.cardColors||{})},originalColors=JSON.stringify(selectedColors);
  const colorHost=elt('div',null,'zok-t-colors-panel');fields.append(colorHost);renderColors(colorHost,record.id,record.categories,kindOf(record),selectedColors);
  const photoHost=elt('div',null,'zok-t-tournament-photo-field');fields.append(photoHost);
  const canonicalPhoto=full?setupTournamentPhoto(photoHost,record.id,top):null;
  if(!full)photoHost.hidden=true;
  const patches=[];
  for(const category of full?sortTournamentCategories(record.categories):[]){
   if(!category.fixtures.length)continue;
   const box=elt('details',null,'zok-t-canonical-group'),cat={id:category.id,fixtures:[]};
   box.append(elt('summary',category.label||category.id));
   for(const f of category.fixtures){
    const row=elt('fieldset',null,'zok-t-canonical-fields'),patch={id:f.id};
    row.append(elt('legend',[f.phase,f.home+' – '+f.away].filter(Boolean).join(' · ')));
    field(row,'Dia','date',f.date,patch,'date');
    field(row,'Hora','time',f.time,patch,'time');
    field(row,'Pista','venue',f.venue,patch);
    cat.fixtures.push(patch);box.append(row);
   }
   fields.append(box);patches.push(cat);
  }
  $('browse').hidden=true;canonicalEditor.hidden=false;canonicalEditor.querySelector('h2').focus();
  let accepted=null,acceptedColors=null;
  $('canonical-form').onsubmit=async e=>{
   e.preventDefault();if(canonicalSaving)return;
   const feedback=$('canonical-status'),save=$('canonical-save'),close=$('canonical-close');
   canonicalSaving=true;save.disabled=true;close.disabled=true;
   try{
    if(!acceptedColors&&JSON.stringify(selectedColors)!==originalColors){
     feedback.textContent='Desant els colors públics…';
     const result=await post({action:'save-canonical-colors',id:record.id,revision:record.revision,colors:selectedColors});
     if(result.confirmed!==true||result.action!=='save-canonical-colors'||result.id!==record.id||result.revision!==record.revision+1)throw Error('No s’ha pogut confirmar el desament dels colors.');
     acceptedColors=result.revision;
    }
    if(acceptedColors){
      const reader=await tournamentReader(),packet=await reader.readTournamentService(),saved=packet.tournaments.find(x=>x.id===record.id);
      if(saved?.revision!==acceptedColors&&saved?.revision!==accepted?.revision||JSON.stringify(saved?.cardColors||{})!==JSON.stringify(selectedColors))throw Error('No s’ha pogut verificar el color públic.');
    }
    if(!accepted){
     for(const field of changes)field();
     const patch={...t},categories=patches.map(c=>({...c,fixtures:c.fixtures.filter(f=>Object.keys(f).length>1)})).filter(c=>c.fixtures.length);
     if(Object.keys(directory).length){
      const start=directory.startDate||record.directory.startDate,end=directory.endDate||record.directory.endDate;
      if(start>end)throw Error('La data de fi no pot ser anterior a la data d’inici.');
      if((directory.startDate||directory.endDate)&&!directory.dates)throw Error('Actualitza també el text de les dates que es mostra a la llista.');
      patch.directory=directory;
     }
     if(categories.length)patch.categories=categories;
     const photoChanged=canonicalPhoto?await saveTournamentPhoto(canonicalPhoto):false;
     if(Object.keys(patch).length===1){
      if(!photoChanged&&!acceptedColors)throw Error('No hi ha cap canvi per desar.');
      if(acceptedColors){try{if(window.parent!==window)window.parent.dispatchEvent(new Event('zonaok:cataleg-torneigs-actualitzat'));}catch{};canonicalSaving=false;closeCanonicalEditor();await publicView();status.textContent='Colors desats i verificats a la versió pública.';return;}
      canonicalSaving=false;closeCanonicalEditor();status.textContent='Foto desada en aquest dispositiu. No s’ha modificat el torneig públic.';return;
     }
     feedback.textContent='Desant i verificant el programa públic…';
     const baseRevision=acceptedColors||record.revision;
     const result=await post({action:'save-canonical',id:record.id,revision:baseRevision,tournament:patch});
     if(result.confirmed!==true||result.action!=='save-canonical'||result.id!==record.id||result.revision!==baseRevision+1)throw Error('No s’ha pogut confirmar el desament. Comprova la versió pública abans de tornar a enviar els canvis.');
     accepted={revision:result.revision,patch:structuredClone(patch)};
    }
    const reader=await tournamentReader();
    const packet=await reader.readTournamentService(),saved=packet.tournaments.find(x=>x.id===record.id);
    const matches=(old,edit)=>Object.entries(edit).every(([k,v])=>old?.[k]===v);
    const {categories,directory:savedDirectory,...meta}=accepted.patch;
    if(saved?.revision!==accepted.revision||!matches(saved,meta)||savedDirectory&&!matches(saved.directory,savedDirectory)||categories?.some(c=>c.fixtures.some(f=>!matches(saved.categories.find(k=>k.id===c.id)?.fixtures.find(r=>r.id===f.id),f))))throw Error('El servidor ha acceptat el canvi, però encara no s’ha pogut verificar a la versió pública.');
    try{
     if(window.parent!==window)window.parent.dispatchEvent(new Event('zonaok:cataleg-torneigs-actualitzat'));
    }catch{}
    canonicalSaving=false;closeCanonicalEditor();
    await publicView();
    status.textContent='Torneig desat i verificat a la versió pública.';
   }catch(error){
    feedback.textContent=String(error?.message||'No s’ha pogut confirmar el desament.');
    if(accepted||acceptedColors){save.textContent='Verifica la publicació';for(const input of colorHost.querySelectorAll('input,button,select'))input.disabled=true;}
   }finally{canonicalSaving=false;save.disabled=false;close.disabled=false;}
  };
  $('canonical-save').textContent=full?'Desa el torneig públic':'Desa els colors públics';
 };
 async function publicView(){
  if(!selected||!canonicalEditor.hidden)return;
  const canonical=await loadCanonical().catch(()=>null);
  viewCardColors=canonical?.cardColors||{};
  if(canonical)syncCanonicalEditor();
  if(selected===exampleId&&!canonical?.canonicalProgramme){
   publicKind='ok3x3';if($('setup').hidden)applyKind(publicKind);
   try{
    const request=pull(registry+'?id='+encodeURIComponent(selected)).then(record=>({record})).catch(error=>({error}));
    const original=canonical;
    if(original.id!==selected||kindOf(original)!=='ok3x3')throw Error('Programa no vàlid');
    const {record,error}=await request;
    const valid=record?.schema==='zonaok-torneigs-v1'&&record.tournament?.id===selected&&kindOf(record.tournament)==='ok3x3'&&Number.isInteger(record.revision)&&Array.isArray(record.tournament.categories);
    const isNew=error?.status===404;
    const t=valid?record.tournament:original;
    viewCardColors={...(original.cardColors||{}),...(t.cardColors||{})};
    const categories=t.categories.map(c=>{
     const initial=original.categories.find(x=>x.id===c.id);
     return initial?{...c,date:initial.date,qualifierSlots:initial.qualifierSlots}:c;
    });
    if(valid)for(const c of original.categories)if(!categories.some(x=>x.id===c.id))categories.push(c);
    const viewing=$('setup').hidden;
    if(viewing){
     $('title').textContent=t.name;$('venue').textContent=[t.location,original.directory?.dates||original.dateLabel||original.datesLabel].filter(Boolean).join(' · ');
     tournamentRegulation(original);$('official').hidden=true;
     status.textContent=valid?'Programa editat a ZonaOK. Les dates i places de classificació són el context oficial.':isNew?'Mostra del format oficial. Equips, emparellaments i hores pendents.':'Mostra del format oficial. Ara no s’ha pogut comprovar si ja hi ha canvis publicats.';
     draw($('bracket'),categories,new Map());
    }
    const mine=(isNew||valid)&&publisherToken()?await post({action:'mine'}).catch(()=>null):null;
    const canEdit=mine?.capabilities?.canonicalProgramme!==true&&mine?.capabilities?.ok3x3===true&&(isNew||mine?.ids?.includes(selected));
    if(canEdit){
     const seed={id:selected,kind:'ok3x3',name:original.name,location:original.location,
      categories:original.categories.map(c=>({id:c.id,label:c.label,groups:{A:[],B:[]},fixtures:[],rosters:{},points:c.points||{win:3,draw:1,loss:0}}))};
     publicRecord=valid?record:{tournament:seed,revision:null};
    }else publicRecord=null;
    $('edit-public').hidden=!canEdit;
    if(canEdit){$('edit-public').textContent='✎ Edita aquest OK 3x3';$('edit-public').setAttribute('aria-label','Edita aquest OK 3x3');}
    else if(viewing&&publisherToken()&&(isNew||valid))status.textContent+=' Cal el permís d’administrador per editar aquesta fitxa pública.';
   }catch{if($('setup').hidden)$('bracket').replaceChildren(elt('p','Ara no s’ha pogut carregar la fitxa.'));}
   return;
  }
  if(archive){
   try{
    archiveRecord=canonical;syncCanonicalEditor();
    if(archiveRecord.id!==archive.id||!Array.isArray(archiveRecord.categories))throw Error('Programa no vàlid');
    publicKind=kindOf(archiveRecord);if($('setup').hidden)applyKind(publicKind);
    $('title').textContent=archiveRecord.name;$('venue').textContent=[archiveRecord.location,archiveRecord.directory?.dates||archiveRecord.datesLabel||archive.dates,archiveRecord.organizer].filter(Boolean).join(' · ');
    tournamentRegulation(archiveRecord);
    $('official').hidden=true;
    try{const source=new URL(archiveRecord.official);if(source.protocol==='https:'){$('official').href=source.href;$('official').hidden=false;}}catch{}
    $('edit-public').hidden=true;$('edit-archive').hidden=false;
    draw($('bracket'),archiveRecord.categories,new Map());
    const packet=await pull('https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/friendlies').catch(()=>null);
    if(packet?.schema==='zonaok-amistosos-v1'&&Array.isArray(packet.rows)){
     const snapshot=window.ZonaOKProjectPublishedTournament?.(archiveRecord,packet.rows,null,packet.removed)||[];
     publicProjection=new Map(snapshot.map(r=>[JSON.stringify([r.category,r.id]),r]));
     draw($('bracket'),archiveRecord.categories,new Map());
    }
   }catch{$('title').textContent=archive.name;$('official').hidden=true;$('bracket').replaceChildren(elt('p','Ara no s’ha pogut carregar el programa públic.'));}
   return;
  }
  if(selected!==hortaId){
   try{
    const p=await pull(registry+'?id='+encodeURIComponent(selected));
    if(p.schema!=='zonaok-torneigs-v1'||p.tournament?.id!==selected||!Number.isInteger(p.revision))throw Error('Format inesperat');
    publicRecord=p;viewCardColors=p.tournament.cardColors||{};publicKind=kindOf(p.tournament);if($('setup').hidden)applyKind(publicKind);
    $('title').textContent=p.tournament.name;$('venue').textContent=p.tournament.location+' · '+tournamentDates(p.tournament);tournamentRegulation(p.tournament);
    $('official').hidden=true;draw($('bracket'),p.tournament.categories,new Map());
    if(publisherToken()){
     const mine=await post({action:'mine'}).catch(()=>null);
     $('edit-public').hidden=!mine?.ids?.includes(selected);
    }
   }catch{if(!publicRecord){$('title').textContent='Torneig no disponible';$('official').hidden=true;status.textContent='No s’ha pogut obrir aquest torneig públic.'}}
   return;
  }
  try{
   if(canonical){
    base=canonical;
    archiveRecord=base;syncCanonicalEditor();$('edit-archive').hidden=false;$('official').hidden=false;
    $('title').textContent=base.name;$('venue').textContent=base.location+' · '+base.directory.dates;tournamentRegulation(base);
    draw($('bracket'),base.categories,feed);
   }
   if(!base)throw Error('Programa de l’Horta no disponible.');
   const resultats=base.officialResults;
   try{hortaDetailModule=await hortaDetailReader();hortaDetails=await hortaDetailModule.readHortaPacket();}catch{hortaDetails=null;}
   const [manifest,worker]=await Promise.allSettled([pull('zonaok-amistosos-publics.json'),pull('https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/friendlies')]);
   if(manifest.status==='fulfilled'||worker.status==='fulfilled'){
    feed=new Map([...(manifest.value?.rows||[]),...(worker.value?.rows||[])].map(r=>[r.id,r]));
    for(const id of worker.value?.removed||[])feed.delete(id);
   }
   for(const r of resultats?.rows||[])if(score(r)&&r.home&&r.away)feed.set(r.id,r);
   if(worker.value?.schema==='zonaok-amistosos-v1'){
    const snapshot=window.ZonaOKProjectPublishedTournament?.(base,[...(manifest.value?.rows||[]),...(worker.value?.rows||[])],resultats,worker.value?.removed)||[];
    publicProjection=new Map(snapshot.map(r=>[JSON.stringify([r.category,r.id]),r]));
   }
   const cs=base.categories.map(c=>({...c,ranks:resultats?.ranks?.[c.id]||c.ranks}));
   draw($('bracket'),cs,feed);
  }catch{if(!base){const retry=elt('button','Torna-ho a provar');retry.type='button';retry.onclick=()=>void publicView();$('bracket').replaceChildren(elt('p','Ara no s’ha pogut carregar el programa públic.'),retry);}}
 }
 let loadedDrafts=new Map(),storageOp=Promise.resolve(),database;
 function draftDb(){
  if(!('indexedDB' in window))return Promise.reject(Error('No disponible'));
  return database??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('zonaok-torneigs-privats',1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('drafts'))req.result.createObjectStore('drafts',{keyPath:'id'})};
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Bloquejat'));req.onsuccess=()=>resolve(req.result);
  }).catch(e=>{database=null;throw e;});
 }
 async function dbAction(mode, action){
   const db=await draftDb();
   return new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts',mode),req=action(tx.objectStore('drafts'));
    tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
   });
 }
 function legacyDrafts(){
  const raw=JSON.parse(localStorage.getItem(KEY)||'[]');
  if(!Array.isArray(raw))throw Error('Registre d’esborranys no vàlid');
  return raw.map(d=>d?.draft?d:{id:d?.id,draft:d,savedAt:0,revision:null}).filter(d=>d.id&&Array.isArray(d.draft?.categories));
 }
 function mergeDrafts(batch){
  for(const d of batch||[])if(d?.id&&Array.isArray(d.draft?.categories)&&(!loadedDrafts.has(d.id)||(d.savedAt||0)>loadedDrafts.get(d.id).savedAt))loadedDrafts.set(d.id,d);
 }
 async function readDrafts(){
  try{mergeDrafts(legacyDrafts())}catch{}
  try{mergeDrafts(await dbAction('readonly',store=>store.getAll()))}catch{}
 }
 async function deleteDraft(d){
   // Remove just this ID from both private stores, without altering public fixtures.
   const old=legacyDrafts();
   const hadLegacy=old.some(x=>x.id===d.id);
   try{await dbAction('readwrite',store=>store.delete(d.id));}
   catch(e){if('indexedDB' in window)throw Error('No s’ha pogut eliminar l’esborrany del dispositiu.');}
   if(hadLegacy)localStorage.setItem(KEY,JSON.stringify(legacyDrafts().filter(x=>x.id!==d.id)));
   if(legacyDrafts().some(x=>x.id===d.id))throw Error('No s’ha pogut confirmar l’eliminació.');
   loadedDrafts.delete(d.id);
 }
 function showRemoveDraft(){
   const remove=$('remove-draft');
   remove.hidden=!!canonicalBase||!draft||(editingRev!==null&&!loadedDrafts.has(draft.id));
   const label=archiveDraftIds.has(draft?.id)?'Elimina la còpia':'Elimina l’esborrany';
   remove.setAttribute('aria-label',label);remove.title=label;
 }
 function showDrafts(){
  const list=[...loadedDrafts.values()].sort((a,b)=>b.savedAt-a.savedAt);$('drafts').replaceChildren();
  for(const d of list){const o=elt('option',(d.draft.name||'Torneig sense nom')+' · '+formats[kindOf(d.draft)]);o.value=d.id;$('drafts').append(o)}
  $('open').hidden=$('draft-pick').hidden=!list.length;
 }
 async function putDraft(d){
  await readDrafts();
  // One private record, with a second copy where available; never sent to the public registry.
  const results=await Promise.allSettled([dbAction('readwrite',store=>store.put(d)),Promise.resolve().then(()=>{
    const latest=legacyDrafts();
    localStorage.setItem(KEY,JSON.stringify([...latest.filter(x=>x.id!==d.id),d]));
  })]);
  if(results.every(x=>x.status==='rejected'))throw Error('Aquest dispositiu no ha pogut desar l’esborrany. El formulari continua obert.');
  loadedDrafts.set(d.id,d);showDrafts();
 }
 function category(label){return {id:id(),label,groups:{A:[],B:[]},points:kindOf(draft)==='ok4x4'?{win:null,draw:null,loss:null}:{win:3,draw:1,loss:0},fixtures:[]}}
 let canonicalBase=null,canonicalDateFields=null,programmeSaving=false;
 const baseCategory=c=>canonicalBase?.categories.find(x=>x.id===c.id);
 const baseFixture=(c,f)=>baseCategory(c)?.fixtures.find(x=>x.id===f.id);
 const teamList=s=>[...new Set(s.split(';').map(s=>s.trim()).filter(Boolean))];
 function field(container,title,type,value,update,opts={}){
  const l=elt('label',title,opts.wide?'wide':null),x=document.createElement(opts.items?'select':'input');l.append(x);container.append(l);x.setAttribute('aria-label',title);
  if(opts.items)for(const [v,t] of opts.items){let o=elt('option',t);o.value=v;x.append(o)}
  else{x.type=type;if(type==='number'){x.min='0';x.max='99'}if(opts.placeholder)x.placeholder=opts.placeholder;if(type==='text')x.maxLength=160}
  x.value=value??'';x.required=!!opts.required;
  x.addEventListener('change',()=>{update(type==='number'?(x.value===''?null:+x.value):x.value);preview()});
  return x;
 }
 function preview(){draw($('preview'),draft.categories,new Map())}
 form.addEventListener('invalid',e=>{
  for(let n=e.target.parentElement;n&&n!==form;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;
 },true);
 function fixtureHasAnnotations(f){
  return score(f)||!!f.winner||!!f.matchLog?.length||!!f.activeKeepers||!!f.playerStats||!!f.lineups;
 }
 async function editDraftMatch(c,f){
  const r=resolve(c).find(x=>x.id===f.id);
  if(!r?.home||!r.away||same(r.home,r.away)||!isTournamentDate(f.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time||'')){
   status.textContent='Confirma els dos equips, la data i l’hora abans d’obrir Edita partit.';return;
  }
  if(f.lockedSides&&(!same(f.lockedSides.home,r.home)||!same(f.lockedSides.away,r.away))){
   status.textContent='Els equips ja no coincideixen amb els de les anotacions desades.';return;
  }
  const owner=draft,categoryName=c.label||'Torneig',kind=kindOf(draft);
  const makeSide=name=>({name,scope:'HC',category:categoryName,roster:(c.rosters?.[name]||[]).map(p=>({...p,playerId:p.id||p.playerId}))});
  const data={id:('draft-'+owner.id+'-'+c.id+'-'+f.id).slice(0,60),category:categoryName,home:makeSide(r.home),away:makeSide(r.away),date:f.date,time:f.time,venue:f.venue||'',homeScore:f.homeScore,awayScore:f.awayScore,playerStats:f.playerStats,matchLog:f.matchLog,activeKeepers:f.activeKeepers,lineups:f.lineups,tournamentWinner:f.winner,tournament:{kind,phase:f.phase}};
  const save=async row=>{
   const live=resolve(c).find(x=>x.id===f.id);
   if(draft!==owner||!live||!same(live.home,r.home)||!same(live.away,r.away)||f.date!==data.date||f.time!==data.time)throw Error('La fitxa del partit ha canviat. Torna a obrir l’editor.');
   const old={...f};
   f.homeScore=row.homeScore;f.awayScore=row.awayScore;
   for(const [to,from] of [['winner','tournamentWinner'],['matchLog','matchLog'],['activeKeepers','activeKeepers'],['playerStats','playerStats'],['lineups','lineups']]){
    if(row[from])f[to]=row[from];else delete f[to];
   }
   if(fixtureHasAnnotations(f))f.lockedSides={home:r.home,away:r.away};else delete f.lockedSides;
   owner.name=$('name').value.trim();owner.location=$('venue-edit').value.trim();
   try{await putDraft({id:owner.id,draft:structuredClone(owner),revision:editingRev,savedAt:Date.now()});}
   catch(e){for(const k of Object.keys(f))delete f[k];Object.assign(f,old);throw e;}
   showRemoveDraft();status.textContent='Partit desat a l’esborrany d’aquest dispositiu.';preview();
  };
  if(inApp){if(!await window.ZonaOKOpenTournamentDraftMatch?.(data,save))status.textContent='Ara no s’ha pogut obrir Edita partit.';}
  else if(window.ZonaOKFriendlies?.openDraftMatch)void window.ZonaOKFriendlies.openDraftMatch(data,save);
  else status.textContent='Ara no s’ha pogut obrir Edita partit.';
 }
 function renderEdit(){
  const opened=boxStates(ed);
  ed.replaceChildren();categoryChoices();
  const copy=archiveDraftIds.has(draft.id);$('draft-colors').hidden=copy;
  if(!copy){draft.cardColors??={};renderColors($('draft-colors'),draft.id,draft.categories,kindOf(draft),draft.cardColors);}
  if(!draft.categories.length)ed.append(elt('p','Tria una o més categories per començar.','zok-t-empty'));
  for(const c of sortTournamentCategories(draft.categories)){
   const box=disclosure(c.id,c.label||'Categoria','',opened,'category','h3');ed.append(box);
   const groups=elt('div',null,'zok-t-group-grid');box.append(groups);
   const advanced=elt('details',null,'zok-t-group-details'), rankFields=elt('div',null,'bar');advanced.append(elt('summary','Classificació i desempats'),rankFields);
   for(const key of ['A','B']){
    groupTeams(c,key,groups,opened);
    field(rankFields,'Ordre oficial '+key+' (opcional, separat per ;)','text',c.ranks?.[key]?.join('; '),v=>{c.ranks??={};c.ranks[key]=teamList(v)});
   }
   box.append(advanced);
   if(c.points){const p=elt('div',null,'bar');advanced.append(p);for(const [key,t] of [['win','Victòria'],['draw','Empat'],['loss','Derrota']])field(p,'Punts · '+t,'number',c.points[key],v=>c.points[key]=v,{required:kindOf(draft)!=='ok4x4'});}
   const editor=elt('div',null,'zok-t-fixtures-edit');
   const toolbar=elt('div',null,'bar zok-t-bracket-tools');
   const how=elt('small','Pots preparar les eliminatòries abans de jugar. En un creuament, tria una posició de grup (p. ex. «1r del grup A») o el guanyador d’un altre partit. Deixa els gols buits.');
   const phase=elt('select');phase.setAttribute('aria-label','Fase del nou partit');phase.style.fontSize='16px';
   phase.append(...['Grup A','Grup B','Partit de posició','Altres partits'].map(value=>new Option(value,value)));
   const add=elt('button','+ Partit');add.type='button';
   add.onclick=()=>{addFixture(c,phase.value,'p',$('venue-edit').value.trim());renderEdit();scrollToEditor(c.label);};
   const knockout=elt('button',c.groups.B.length?'+ Semifinals i final':'+ Semifinal i final');knockout.type='button';knockout.className='zok-t-bracket-button';
   knockout.disabled=hasBracket(c);
   knockout.onclick=()=>{
    if(!addBracket(c,$('venue-edit').value.trim()).length){status.textContent='Per generar el quadre, afegeix tres equips al grup únic o dos equips a cada grup.';return;}
    status.textContent='Semifinals i final afegides. Ara posa el dia, l’hora i la pista de cada partit.';renderEdit();scrollToEditor(c.label,true);
   };
   const addSemi=elt('button','+ Semifinal');addSemi.type='button';
   addSemi.onclick=()=>{
    const f=addFixture(c,'Semifinal','sf',$('venue-edit').value.trim());
    f.phase='Semifinal '+f.id.slice(2);
    status.textContent='Tria els participants de la semifinal: equips o posicions de grup.';
    renderEdit();scrollToEditor(c.label,f.id);
   };
   const addFinal=elt('button','+ Final');addFinal.type='button';
   addFinal.onclick=()=>{
    const semis=c.fixtures.filter(f=>/^semi.?final/i.test(f.phase));
    const participants=semis.length===2?semis.map(s=>'@guany:'+s.id):
     semis.length===1&&c.groups.A.length>=3&&!c.groups.B.length?['@A1','@guany:'+semis[0].id]:
     !semis.length&&c.groups.A.length&&c.groups.B.length?['@A1','@B1']:
     !semis.length&&c.groups.A.length>=2?['@A1','@A2']:['',''];
    const f=addFixture(c,'Final','final-',$('venue-edit').value.trim(),...participants);
    status.textContent=participants.every(Boolean)?'Final vinculada al quadre. Pots canviar els creuaments.':'Tria qui hi arribarà: un equip, una posició de grup o el guanyador d’un altre partit.';
    renderEdit();scrollToEditor(c.label,f.id);
   };
   toolbar.append(phase,add,addSemi,addFinal,knockout);const fixturesBox=disclosure(c.id+':partits','Partits i eliminatòries',boxCount(c.fixtures.length,'partit','partits'),opened,'zok-t-stage zok-t-editor-title','h4');
   fixturesBox.append(how,toolbar,editor);box.append(fixturesBox);
   if(knockout.disabled)toolbar.append(elt('small','Aquesta categoria ja té eliminatòries.'));

   for(const f of c.fixtures){
    const row=elt('article',null,'editrow');row.dataset.phase=f.phase;row.dataset.fixtureId=f.id;if(/semi.?final|^final/i.test(f.phase))row.classList.add('zok-t-edit-knockout');editor.append(row);
    const config=elt('div',null,'zok-t-match-config');
    const slots=elt('div',null,'zok-t-match-slots');
    const actions=elt('div',null,'zok-t-match-actions');
    row.append(config,slots,actions);
    const set=k=>v=>{f[k]=v;if(k==='homeScore'||k==='awayScore'||k==='winner')delete f.lockedSides};
    const code=field(config,'Codi de partit','text',f.id,n=>{
     const old=f.id,next=n.trim();
     if(!renameFixture(c,f,next)){code.value=f.id;status.textContent='El codi ha de ser únic i només pot tenir lletres, números i guionets.';return;}
     code.value=next;row.dataset.fixtureId=next;
     if(old===next)return;
     for(const picker of editor.querySelectorAll('.zok-t-match-side select')){
      const selected=picker.value;
      for(const o of picker.options){
       const ref=/^@(guany|perd):(.+)$/.exec(o.value);
       if(ref?.[2]===old){o.value='@'+ref[1]+':'+next;o.textContent=(ref[1]==='guany'?'Guanyador':'Perdedor')+' · '+(f.phase||next)+' ('+next+')';if(selected==='@'+ref[1]+':'+old)picker.value=o.value;}
      }
     }
    },{required:true});
    if(baseFixture(c,f)){code.readOnly=true;code.title='Identificador estable del partit públic';}
    field(config,'Fase','text',f.phase,set('phase'),{placeholder:'Grup A, Grup B, Final…',required:true});
    for(const [k,t] of [['date','Dia'],['time','Hora'],['venue','Pista']])
     field(config,t,k==='date'?'date':k==='time'?'time':'text',f[k],set(k),{required:!baseFixture(c,f)||!!f[k],wide:k==='venue'});
    for(const [k,title] of [['home','Local'],['away','Visitant']]){
     const side=elt('div',null,'zok-t-match-side');slots.append(side);
     const pickItems=()=>{
      const values=new Map([['','Tria equip o creuament']]);
      for(const t of [...c.groups.A,...c.groups.B])values.set(t,t);
      for(const match of c.fixtures)for(const t of [match.home,match.away])if(t&&!t.startsWith("@"))values.set(t,t);
      for(const g of ['A','B'])for(let n=1;n<=c.groups[g].length;n++){const ref='@'+g+n;values.set(ref,label(ref))}
      for(const other of c.fixtures)if(other!==f&&other.id)for(const [ref,text] of [['guany','Guanyador'],['perd','Perdedor']])values.set('@'+ref+':'+other.id,text+' · '+(other.phase||other.id)+' ('+other.id+')');
      if(f[k]&&!values.has(f[k]))values.set(f[k],label(f[k]));
      return values;
     };
     const picker=field(side,title,'text',f[k],value=>{
      if(fixtureHasAnnotations(f)&&value!==f[k]){picker.value=f[k];status.textContent='El partit ja té marcador o anotacions. No es poden canviar els equips.';return;}
      set(k)(value);
     },{items:pickItems(),required:!baseFixture(c,f)||!!f[k],wide:true});
     picker.addEventListener('focus',()=>{picker.replaceChildren();for(const [val,txt] of pickItems()){const o=elt('option',txt);o.value=val;picker.append(o)}picker.value=f[k]||'';});
    }
    const liveEditor=elt('button','Edita partit');liveEditor.type='button';liveEditor.onclick=()=>void editDraftMatch(c,f);
    if(!canonicalBase)actions.append(liveEditor);
    const del=elt('button','Treu partit');del.type='button';del.onclick=()=>{
     if(canonicalBase&&baseFixture(c,f)&&!confirm('Vols treure aquest partit del programa públic? El canvi s’aplicarà només quan publiquis el programa.'))return;
     if(c.fixtures.some(x=>x!==f&&[x.home,x.away].some(ref=>ref==='@guany:'+f.id||ref==='@perd:'+f.id))){
      status.textContent='Aquest partit alimenta un altre creuament. Canvia primer el local o el visitant del partit següent.';return;
     }
     c.fixtures=c.fixtures.filter(x=>x!==f);renderEdit()
    };actions.append(del);
   }
  }
  preview();
 }
 function scrollToEditor(label,fixture=null){
  const sections=[...ed.children];const box=sections.find(el=>el.querySelector('h3')?.textContent===label);
  const hits=box?.querySelectorAll('.editrow');
  const target=fixture===true?box?.querySelector('.zok-t-edit-knockout'):fixture?[...hits||[]].find(el=>el.dataset.fixtureId===fixture):hits?.[hits.length-1];
  target?.scrollIntoView({block:'start'});
 }
 function canPublish(t){
  if(canonicalBase)return verifiedMine?.capabilities?.canonicalProgramme===true&&verifiedMine.canonicalIds?.includes(canonicalBase.id);
  if(!publicReady)return false;
  if(verifiedMine?.capabilities?.canonicalProgramme===true)return kindOf(t)!=='ok3x3'||verifiedMine.capabilities.ok3x3===true;
  if(kindOf(t)==='ok4x4')return false;
  return kindOf(t)!=='ok3x3'||/^[A-Za-z0-9_-]{43}$/.test(publisherToken())&&registryCaps?.ok3x3===true;
 }
 function syncPublishButton(){
  const button=form.querySelector('button[type=submit]');
  button.hidden=!!draft&&(archiveDraftIds.has(draft.id)||kindOf(draft)==='ok4x4'&&!canPublish(draft));
  button.disabled=programmeSaving||!draft||!canPublish(draft);
 }
 function chooseFormat(show){
  $('format-choices').hidden=!show;$('new').setAttribute('aria-expanded',String(show));
 }
 function open(d,rev=null,publicBase=null){
  canonicalBase=publicBase;canonicalDateFields=null;
  chooseFormat(false);ed.replaceChildren();$('preview').replaceChildren();draft=d;editingRev=rev;syncPublishButton();
  applyKind(kindOf(d));
  status.textContent=canonicalBase?'Programa públic. Els canvis només es publiquen quan cliques Desa el torneig públic.':archiveDraftIds.has(d.id)?'Esborrany local. No modifica el torneig públic.':canPublish(d)?'':unavailable;
  showRemoveDraft();$('save-draft').hidden=!!canonicalBase;$('remove-draft').hidden=!!canonicalBase||$('remove-draft').hidden;form.querySelector('button[type=submit]').textContent=canonicalBase?'Desa el torneig públic':'Desa el torneig';$('browse').hidden=true;$('manage').hidden=true;$('setup').hidden=false;
  $('name').value=d.name||'';$('venue-edit').value=d.location||'';
  document.getElementById('canonical-programme-dates')?.remove();
  if(canonicalBase){
   const dates=elt('div',null,'bar');dates.id='canonical-programme-dates';
   const entries=[['startDate','Data d’inici','date'],['endDate','Data de fi','date'],['dates','Dates de la llista','text']];
   canonicalDateFields=Object.fromEntries(entries.map(([key,label,type])=>{
    const wrap=elt('label',label),input=elt('input');input.type=type;if(type==='text')input.maxLength=240;input.value=canonicalBase.directory[key];wrap.append(input);dates.append(wrap);return [key,input];
   }));
   $('draft-colors').before(dates);
  }
  draftPhoto=setupTournamentPhoto($('draft-photo-field'),d.id,form.querySelector('.zok-t-basic'));renderEdit();$('setup').querySelector('.zok-t-config-header h2')?.focus({preventScroll:true});
 }
 $('new').onclick=()=>chooseFormat($('format-choices').hidden);
 for(const button of $('format-choices').querySelectorAll('button[data-kind]'))button.onclick=()=>{
  const kind=button.dataset.kind;
  open({id:id(),name:'',location:'',categories:[],...(kind==='hockey'?{}:{kind})});
 };
 void readDrafts().then(showDrafts);
 $('open').onclick=()=>{const d=loadedDrafts.get($('drafts').value);if(d)open(structuredClone(d.draft),d.revision)};
 $('save-draft').onclick=async()=>{
  if(!draft||canonicalBase||$('save-draft').disabled)return;
  draft.name=$('name').value.trim();draft.location=$('venue-edit').value.trim();
  const packet={id:draft.id,draft:structuredClone(draft),revision:editingRev,savedAt:Date.now()};
  $('save-draft').disabled=true;
  const photoSession=draftPhoto;
  const saving=storageOp.then(async()=>{await saveTournamentPhoto(photoSession);await putDraft(packet);});
  storageOp=saving.catch(()=>{});
  try{await saving;showRemoveDraft();status.textContent='Esborrany desat en aquest dispositiu. No s’ha publicat.';}
  catch(e){status.textContent=e.message;}
  finally{$('save-draft').disabled=false;}
 };
 $('remove-draft').onclick=async()=>{
  const remove=$('remove-draft'),save=$('save-draft'),current=draft;
  if(!current||canonicalBase||remove.hidden||remove.disabled||save.disabled)return;
  const name=$('name').value.trim(),copy=archiveDraftIds.has(current.id);
  if(!window.confirm('Vols eliminar '+(copy?'la còpia':'l’esborrany')+(name?' «'+name+'»':'')+' d’aquest dispositiu? No es modificarà cap torneig públic.'))return;
  remove.disabled=save.disabled=true;
  const operation=storageOp.then(async()=>{await deleteDraft(current);if(!archiveDraftIds.has(current.id))await photoAction(current.id,'readwrite',null).catch(()=>{});});
  storageOp=operation.catch(()=>{});
  try{
   await operation;
   if(draft===current&&!$('setup').hidden){draft=null;editingRev=null;$('close').click();}
   showDrafts();status.textContent=copy?'Còpia eliminada d’aquest dispositiu.':'Esborrany eliminat d’aquest dispositiu.';
  }catch{status.textContent='No s’ha pogut eliminar l’esborrany del dispositiu.';}
  finally{remove.disabled=save.disabled=false;}
 };
 $('close').onclick=()=>{if(programmeSaving)return;canonicalBase=null;canonicalDateFields=null;document.getElementById('canonical-programme-dates')?.remove();$('save-draft').hidden=false;draftPhoto=null;$('draft-photo-field').replaceChildren();$('browse').hidden=false;$('manage').hidden=!!selected;$('setup').hidden=true;status.textContent='';applyKind(publicKind);showDrafts()};
 $('edit-public').onclick=()=>{if(publicRecord)open(structuredClone(publicRecord.tournament),publicRecord.revision)};
 $('edit-archive').onclick=async()=>{
  if(!archiveRecord)return;
  await readDrafts();
  const copy=loadedDrafts.get(archiveDraftId)?.draft??{...archiveRecord,id:archiveDraftId};
  const updated=structuredClone(copy),defaults=new Map(archiveRecord.categories.map(c=>[c.id,c]));
  for(const c of updated.categories){
   const configured=defaults.get(c.id);if(!configured)continue;
   if(!c.points&&configured.points)c.points={...configured.points};
   if(!c.groups.A.length&&!c.groups.B.length&&configured.groups.A.length)c.groups=structuredClone(configured.groups);
   const stages=new Map(configured.fixtures.map(f=>[f.id,f]));
   for(const f of c.fixtures){
    const base=stages.get(f.id);if(!base)continue;
    if(/^Fase de grups$|^Lligueta$/.test(f.phase)&&/^Grup [AB]$/.test(base.phase))f.phase=base.phase;
    for(const side of ['home','away'])if(!f[side]&&base[side]?.startsWith('@'))f[side]=base[side];
   }
  }
  open(updated);form.querySelector('button[type=submit]').hidden=true;
  status.textContent='Esborrany local. No modifica el torneig públic.';
 };
 venueSearch();
 function programmePayload(t){
  const payload={id:t.id,name:t.name,location:t.location,categories:t.categories.map(c=>{
   const out={id:c.id,label:c.label,groups:structuredClone(c.groups),fixtures:c.fixtures.map(f=>Object.fromEntries(['id','phase','date','time','venue','home','away'].map(k=>[k,f[k]??''])))};
   for(const k of ['points','ranks','rosters'])if(Object.hasOwn(c,k))out[k]=structuredClone(c[k]);
   return out;
  })};
  const allowed=new Set([colors.key(t.id)]);
  for(const c of t.categories){
   for(const name of [...Object.values(c.groups||{}).flat(),...c.fixtures.flatMap(f=>[f.home,f.away])])if(name&&!name.startsWith('@'))allowed.add(colors.key(t.id,c.id,'',name));
   for(const f of c.fixtures)allowed.add(colors.key(t.id,c.id,f.id));
  }
  payload.cardColors=Object.fromEntries(Object.entries(t.cardColors||{}).filter(([k])=>allowed.has(k)));
  if(canonicalDateFields){const directory=Object.fromEntries(Object.entries(canonicalDateFields).map(([k,input])=>[k,input.value]));if(Object.keys(directory).some(k=>directory[k]!==canonicalBase.directory[k]))payload.directory=directory;}
  return payload;
 }
 async function publishExistingProgramme(){
  const initial=canonicalBase,payload=programmePayload(draft),save=form.querySelector('button[type=submit]');
  if(!confirm('Desar aquests canvis al programa públic? Tots els usuaris els veuran.'))return;
  programmeSaving=true;syncPublishButton();$('close').disabled=true;
  let accepted=false;
  try{
   status.textContent='Desant i verificant el programa públic…';
   const result=await post({action:'save-canonical-programme',id:initial.id,revision:initial.revision,tournament:payload});
   if(result.confirmed!==true||result.action!=='save-canonical-programme'||result.id!==initial.id||result.revision!==initial.revision+1)throw Error('No s’ha pogut confirmar la publicació.');
   accepted=true;
   const packet=await (await tournamentReader()).readTournamentService(),stored=packet.tournaments.find(t=>t.id===initial.id&&t.revision===result.revision);
   const fields=['id','name','location','categories','cardColors'];
   if(!stored||!stored.canonicalProgramme||fields.some(k=>k!=='categories'&&JSON.stringify(stored[k]??{})!==JSON.stringify(payload[k]??{}))||
      JSON.stringify(programmePayload({...stored,cardColors:stored.cardColors||{}}).categories)!==JSON.stringify(payload.categories)||
      payload.directory&&Object.entries(payload.directory).some(([k,v])=>stored.directory[k]!==v))throw Error('El servidor ha acceptat els canvis, però encara no s’ha comprovat la lectura pública. Torna a obrir el torneig abans de tornar a desar.');
   await saveTournamentPhoto(draftPhoto).catch(()=>{});
   try{if(window.parent!==window)window.parent.dispatchEvent(new Event('zonaok:cataleg-torneigs-actualitzat'));}catch{}
   programmeSaving=false;$('close').disabled=false;$('close').click();await publicView();status.textContent='Programa públic desat i verificat.';
  }catch(error){status.textContent=error.message||'No s’ha pogut confirmar la publicació.';if(accepted){verifiedMine=null;save.textContent='Torna a obrir el torneig';}}
  finally{programmeSaving=false;$('close').disabled=false;syncPublishButton();}
 }
 form.onsubmit=async e=>{
  e.preventDefault();const button=form.querySelector('button[type=submit]');if(button.disabled||!draft||archiveDraftIds.has(draft.id)||!canPublish(draft))return;button.disabled=true;draft.name=$('name').value.trim();draft.location=$('venue-edit').value.trim();
  if(canonicalBase){try{await publishExistingProgramme();}finally{syncPublishButton();}return;}
  try{
   if(!draft.name)throw Error('Posa un nom al torneig.');
   for(const c of draft.categories){
    const ids=new Set(c.fixtures.map(f=>f.id));
    if(c.fixtures.some(f=>[f.home,f.away].some(x=>{const m=/^@([AB])([1-9]\d*)$/.exec(x||'');return m&&+m[2]>c.groups[m[1]].length})))throw Error('Un creuament demana una posició de grup que encara no té prou equips.');
    if(ids.size!==c.fixtures.length)throw Error('Els codis de partit no es poden repetir dins una categoria.');
    if(c.fixtures.some(f=>(f.homeScore!=null||f.awayScore!=null)&&!score(f)))throw Error('Posa els dos gols o deixa els dos camps buits.');
    const deps=new Map(c.fixtures.map(f=>[f.id,[f.home,f.away].map(x=>/^@(guany|perd):(.+)$/.exec(x)?.[2]).filter(Boolean)]));
    function check(k,path=new Set()){if(path.has(k)||!deps.has(k))throw Error('Revisa els creuaments: hi ha un codi absent o circular.');for(const n of deps.get(k))check(n,new Set([...path,k]));}
    for(const k of ids)check(k);
    for(const v of resolve(c)){const f=c.fixtures.find(x=>x.id===v.id);if(!score(f)||f.lockedSides)continue;if(!v.home||!v.away||same(v.home,v.away))throw Error('No es pot donar un resultat per final amb equips pendents.');f.lockedSides={home:v.home,away:v.away};}
   }
   if(kindOf(draft)==='hockey'&&!draft.categories.some(c=>c.fixtures.length))throw Error('Afegeix almenys un partit abans de publicar.');
   await saveTournamentPhoto(draftPhoto);
   status.textContent='Publicant el torneig…';
   const publishable=structuredClone(draft);
   const allowedColors=new Set([colors.key(draft.id)]);
   for(const c of draft.categories){for(const name of [...Object.values(c.groups||{}).flat(),...c.fixtures.flatMap(f=>[f.home,f.away])])if(name&&!name.startsWith('@'))allowedColors.add(colors.key(draft.id,c.id,'',name));for(const f of c.fixtures)allowedColors.add(colors.key(draft.id,c.id,f.id));}
   publishable.cardColors=Object.fromEntries(Object.entries(draft.cardColors||{}).filter(([k,v])=>allowedColors.has(k)));
   for(const c of publishable.categories)for(const f of c.fixtures){
    delete f.matchLog;delete f.activeKeepers;delete f.playerStats;delete f.lineups;
    if(!score(f))delete f.lockedSides;
   }
   if(editingRev===null&&draft.id!==exampleId){
    const reader=await tournamentReader();
    const [mine,service]=await Promise.all([post({action:'mine'}),reader.readTournamentService().then(packet=>({packet}),error=>({error}))]);
    if(mine?.confirmed!==true)throw Error('No s’ha pogut confirmar el permís de publicació.');
    if(mine.capabilities?.canonicalProgramme===true||mine.capabilities?.canonicalTournaments===true){
     if(!service.packet)throw Error('El catàleg de torneigs no està disponible. L’esborrany continua obert.');
     if(!draft.categories.some(c=>c.fixtures.length))throw Error('Afegeix almenys un partit amb data abans de publicar.');
     const action=mine.capabilities?.canonicalProgramme===true?'publish-programme':'create-canonical';
     const p=await post({action,tournament:publishable});
     if(p.confirmed!==true||p.action!==action||p.id!==draft.id||p.revision!==1)throw Error('No s’ha pogut confirmar la publicació.');
     const check=await reader.readTournamentService(),saved=check.tournaments.find(t=>t.id===p.id&&t.revision===p.revision);
     if(!saved||saved.name!==publishable.name||JSON.stringify(saved.cardColors||{})!==JSON.stringify(publishable.cardColors||{})||kindOf(saved)!==kindOf(publishable)||publishable.categories.some(c=>{
      const stored=saved.categories.find(x=>x.id===c.id);
      return !stored||JSON.stringify(c.rosters||{})!==JSON.stringify(stored.rosters||{})||c.fixtures.length!==stored.fixtures.length||c.fixtures.some(f=>!stored.fixtures.some(row=>row.id===f.id&&row.date===f.date&&row.time===f.time));
     }))throw Error('Desat al servidor. Encara no he pogut comprovar la vista pública.');
     try{if(window.parent!==window)window.parent.dispatchEvent(new Event('zonaok:cataleg-torneigs-actualitzat'));}catch{}
     location.assign(tournamentUrl(p.id));return;
    }
    if(!service.error?.legacy)throw Error('No s’ha confirmat el permís per publicar al catàleg únic. Pots desar l’esborrany en aquest dispositiu.');
   }
   const p=await post({action:'upsert',revision:editingRev,tournament:publishable});
   if(!p.confirmed||p.action!=='upsert'||p.id!==draft.id||!Number.isInteger(p.revision))throw Error('No s’ha pogut confirmar la publicació.');
   editingRev=p.revision;
   const check=await pull(registry+'?id='+encodeURIComponent(p.id));
   if(check.schema!=='zonaok-torneigs-v1'||check.tournament?.id!==p.id||check.revision!==p.revision||JSON.stringify(check.tournament.cardColors||{})!==JSON.stringify(publishable.cardColors||{})||
      kindOf(draft)==='ok3x3'&&(kindOf(check.tournament)!=='ok3x3'||draft.categories.some(c=>JSON.stringify(c.rosters||{})!==JSON.stringify(check.tournament.categories.find(x=>x.id===c.id)?.rosters||{}))))throw Error('Desat al servidor. Encara no he pogut comprovar la vista pública.');
   location.assign(tournamentUrl(p.id));
  }catch(err){status.textContent=err.message||'No s’ha pogut publicar el torneig.'}
  finally{syncPublishButton()}
 };
 $('manage').hidden=!!selected;$('directory').hidden=!!selected;$('tournament-detail').hidden=!selected;
 if(location.hash==='#nou')$('new').onclick();
 window.addEventListener('hashchange',()=>{if(location.hash==='#nou'&&$('setup').hidden)$('new').onclick()});
 void loadRegistry();void publicView();setInterval(()=>{if(!document.hidden){void loadRegistry();void publicView();void showTournamentPhoto()}},60000);
})();


