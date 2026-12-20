'use strict';
const KEY='ZONAOK_TORNEIG_ESBORRANYS_V1';
const side=r=>typeof r==='string'?r:r?.name;
const canon=x=>String(x??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const same=(a,b)=>!!a&&!!b&&canon(a)===canon(b);
const goals=x=>Number.isSafeInteger(x)&&x>=0&&x<=99;
const score=r=>goals(r?.homeScore)&&goals(r?.awayScore);
const groupOf=f=>/^Grup ([AB])$/.exec(f.phase)?.[1];
function confirmedRanks(c,group,feed){
 const teams=c.groups[group]||[], input=c.ranks?.[group];
 if(teams.length>1&&input?.length===teams.length&&teams.every(t=>input.filter(x=>same(x,t)).length===1))return input;
 if(!c.points||teams.length<2)return [];
 const pairs=new Set(), totals=new Map(teams.map(t=>[canon(t),0]));
 const matches=c.fixtures.filter(f=>groupOf(f)===group);
 for(const f of matches){
  const h=canon(f.home),a=canon(f.away),pair=[h,a].sort().join('|');
  const r=result(f,f.home,f.away,feed);
  if(!totals.has(h)||!totals.has(a)||h===a||pairs.has(pair)||!score(r))return [];
  pairs.add(pair);
  const p=c.points;
  totals.set(h,totals.get(h)+(r.homeScore===r.awayScore?p.draw:r.homeScore>r.awayScore?p.win:p.loss));
  totals.set(a,totals.get(a)+(r.homeScore===r.awayScore?p.draw:r.awayScore>r.homeScore?p.win:p.loss));
 }
 if(pairs.size!==teams.length*(teams.length-1)/2)return [];
 const sorted=teams.slice().sort((a,b)=>totals.get(canon(b))-totals.get(canon(a)));
 return sorted.map(t=>[...totals.values()].filter(p=>p===totals.get(canon(t))).length===1?t:null);
}
function result(f,h,a,feed){
 if(!h||!a)return null;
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
function tournamentDirectoryOrder(a,b){
 return String(b.startDate||'').localeCompare(String(a.startDate||''))||
   String(a.name||'').localeCompare(String(b.name||''),'ca')||
   String(a.id||'').localeCompare(String(b.id||''));
}
function groupTable(c,key,fixtures){
 const configured=(c.groups?.[key]||[]).filter(Boolean);
 const names=configured.length?configured:fixtures.flatMap(f=>[f.home,f.away]).filter(Boolean);
 const rows=new Map(names.map(name=>[canon(name),{name,played:0,win:0,draw:0,loss:0,points:0}]));
 const p=c.points;
 const hasPoints=p&&['win','draw','loss'].every(k=>Number.isSafeInteger(p[k])&&p[k]>=0);
 for(const f of fixtures){
  if(f.provisional||!score(f.result))continue;
  const h=rows.get(canon(f.home)),a=rows.get(canon(f.away));
  if(!h||!a||h===a)continue;
  const scored=f.result.homeScore===f.result.awayScore;
  const hs=scored?'draw':f.result.homeScore>f.result.awayScore?'win':'loss';
  const as=hs==='draw'?'draw':hs==='win'?'loss':'win';
  for(const [team,outcome] of [[h,hs],[a,as]]){
   team.played++;team[outcome]++;if(hasPoints)team.points+=p[outcome];
  }
 }
 const manual=key&&c.ranks?.[key];
 const exact=Array.isArray(manual)&&manual.length===rows.size&&new Set(manual.map(canon)).size===rows.size&&manual.every(name=>rows.has(canon(name)));
 const sorted=exact?manual.map(name=>rows.get(canon(name))):[...rows.values()].sort((a,b)=>(hasPoints?b.points-a.points:0)||a.name.localeCompare(b.name,'ca'));
 const played=sorted.some(r=>r.played),tied=hasPoints&&played&&!exact&&new Set(sorted.map(r=>r.points)).size<sorted.length;
 return {rows:sorted.map((r,i)=>({...r,place:exact||(played&&hasPoints&&sorted.filter(s=>s.points===r.points).length===1)?i+1:null})),hasPoints,played,tied,exact};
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
if(typeof module!=='undefined')module.exports={resolve,confirmedRanks,addFixture,addBracket,renameFixture,tournamentDirectoryOrder,groupTable,stageOf};
if(typeof document!=='undefined')(()=>{
 const $=s=>document.getElementById(s);
 const elt=(tag,text,cls)=>{let n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
 const form=$('form'), ed=$('categories'), status=$('notice');
 const unavailable='Ara no es pot publicar. Pots desar l’esborrany en aquest dispositiu i tornar-ho a provar més tard.';
 let publicReady=false;
 let base=null, feed=new Map(), draft=null, editingRev=null, publicRecord=null;
 const registry='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/tournaments';
 const route=new URL(location.href).searchParams;
 const selected=route.get('torneig');
 const inApp=route.get('app')==='1';
 const requestedCategory=route.get('categoria');
 let viewMode=route.get('vista')==='esquema'?'esquema':'partits',viewCategory=null;
 let partitsOpened=null;
 const esquemaOpened=new Set(),esquemaClosed=new Set();
 const updateViewControls=categories=>{
  if(viewCategory===null){
   const goal=requestedCategory&&categories.find(c=>c.id===requestedCategory||same(c.label,requestedCategory));
   viewCategory=goal?.id||'';
  }
  if(viewCategory&&!categories.some(c=>c.id===viewCategory))viewCategory='';
  $('mode-partits').setAttribute('aria-pressed',String(viewMode==='partits'));
  $('mode-esquema').setAttribute('aria-pressed',String(viewMode==='esquema'));
  $('view-category').hidden=viewMode!=='esquema';
  const select=$('view-category-select'),opts=[['','Totes les categories'],...categories.map(c=>[c.id,c.label||c.id])];
  if(JSON.stringify([...select.options].map(o=>[o.value,o.text]))!==JSON.stringify(opts)){
   select.replaceChildren(...opts.map(([value,label])=>new Option(label,value)));
  }
  select.value=viewCategory;
 };
 let bracketInitialized=false;
 document.documentElement.classList.toggle('zok-t-embedded',inApp);
 if(selected){
   const back=$('tournament-home');back.href='torneigs.html?v=20261220-marcadors-publics1';
   back.setAttribute('aria-label','Torna als torneigs');back.title='Torna als torneigs';
 }
 const hortaId='vi-nadal-horta-2027';
 const localTournaments=[
  {id:hortaId,name:'VI Torneig de Nadal UE Horta',dates:'2 i 3 de gener de 2027',startDate:'2027-01-02',location:'CEM Horta · Barcelona'},
  {id:'geieg-la-bola-2026',name:'GEiEG · La Bola 2026',dates:'29 i 30 d’agost de 2026',startDate:'2026-08-29',location:'GEiEG · Pistes Lluís Bachs i Torho'},
  {id:'reus-deportiu-2026',name:'25è Torneig Internacional d’Hoquei Base · Reus Deportiu',dates:'Del 3 al 6 de setembre de 2026',startDate:'2026-09-03',location:'Reus · Palau d’Esports i Pavelló Joan Rebull'}
 ];
 const archive=localTournaments.find(t=>t.id===selected&&t.id!==hortaId);
 const archiveDraftIds=new Set(localTournaments.map(t=>'copia-'+t.id));
 const archiveDraftId=localTournaments.some(t=>t.id===selected)?'copia-'+selected:null;
 let archiveRecord=null;

 const publisherToken=()=>{try{return localStorage.getItem('zonaok.training.publisher.v1')||''}catch{return ''}};
 const catList=['Iniciació','Prebenjamí','Benjamí','Aleví','Infantil','Juvenil','Júnior','MiniFem','FEM 11','FEM 13','FEM 15','FEM 17','FEM 19','1a Catalana femenina','OK Lliga','Sènior','Veterans'];
 let directories=null,agendaTeams=null;
 const tournamentUrl=id=>'torneigs.html?v=20261220-marcadors-publics1&torneig='+encodeURIComponent(id)+(inApp?'&app=1':'');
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
  if(!info?.name)return raw;
  return canon(info.name)==='barca'?'Barça'+(c.label?' '+c.label:''):info.name;
 }
 function changeView(next){
  if(viewMode===next||!shownBracket)return;
  if(viewMode==='partits')partitsOpened=boxStates($('bracket'));
  viewMode=next;
  const url=new URL(location.href);
  if(next==='esquema')url.searchParams.set('vista',next);else url.searchParams.delete('vista');
  if(!inApp)history.replaceState(null,'',url);
  draw($('bracket'),shownBracket.categories,shownBracket.results);
 }
 $('mode-partits').onclick=()=>changeView('partits');
 $('mode-esquema').onclick=()=>changeView('esquema');
 $('view-category-select').onchange=e=>{
  viewCategory=e.target.value;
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
   if(!r)return f;
   const result=score(r)?r:null;
   return {...f,home:r.home,away:r.away,date:r.date,time:r.time,venue:r.venue,result,winner:r.winner,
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
   row.append(elt('td',r.place==null?'—':String(r.place)),team,...[r.played,r.win,r.draw,r.loss,r.points].map(n=>elt('td',String(n))));body.append(row);
  }
  stage.append(el,elt('p','Victòria: '+c.points.win+' · Empat: '+c.points.draw+' · Derrota: '+c.points.loss,'zok-t-stage-caption'));
  if(!table.played&&!table.exact)stage.append(elt('p','Encara no hi ha resultats confirmats.','zok-t-stage-caption'));
  else if(table.tied)stage.append(elt('p','Els empats a punts es mostren sense posició fins que es confirmi el desempat.','zok-t-stage-caption'));
 }
 function draw(host,categories,results){
  const publicView=host===$('bracket');
  const showFlow=publicView&&viewMode==='esquema';
  if(publicView){shownBracket={categories,results};updateViewControls(categories);}
  host.classList.toggle('zok-t-flow',showFlow);
  const opened=publicView&&!showFlow&&partitsOpened?partitsOpened:boxStates(host);
  if(publicView&&!showFlow)partitsOpened=null;
  if(publicView&&!bracketInitialized&&categories.length){
   bracketInitialized=true;
   const c=requestedCategory&&(categories.find(c=>c.id===requestedCategory)||categories.find(c=>same(c.label,requestedCategory)));
   if(c){opened.add(c.id); for(const stage of stages)opened.add(c.id+':'+stage);}
  }
  host.replaceChildren();
  for(const c of categories){
   if(showFlow&&viewCategory&&viewCategory!==c.id)continue;
   const visibility=showFlow?new Set([c.id,...stages.map(title=>c.id+':'+title)].filter(key=>!esquemaClosed.has(key))):opened;
   const el=disclosure(c.id,c.label||'Categoria',boxCount(c.fixtures.length,'partit','partits'),visibility,'category zok-t-program','h3');
   const track=(node,key)=>{
    if(!showFlow)return;
    node.ontoggle=()=>{
     if(!node.isConnected)return;
     if(node.open){esquemaClosed.delete(key);esquemaOpened.add(key);}
     else if(esquemaOpened.has(key))esquemaClosed.add(key);
    };
   };
   track(el,c.id);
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
   const grid=elt('div',null,'zok-t-stage-grid zok-t-bracket-grid'), roadmap=elt('nav',null,'zok-t-roadmap');
   roadmap.setAttribute('aria-label','Fases de '+(c.label||'la categoria'));
   if(showFlow){
    const done=ordered.filter(f=>score(f.result)&&!f.provisional).length;
    el.append(elt('div',done+' de '+ordered.length+' amb marcador confirmat','zok-t-flow-progress'),roadmap);
   }
   for(const title of stages){
    const fixtures=fixturesByStage.get(title);if(!fixtures)continue;
    const stage=disclosure(c.id+':'+title,title,boxCount(fixtures.length,'partit','partits'),visibility,'zok-t-stage'+(['Semifinals','Final','Altres eliminatòries','Partits de posició'].includes(title)?' zok-t-knockout':''),'h4');
    track(stage,c.id+':'+title);
    if(showFlow){
     const chip=elt('button',title,'zok-t-roadmap-stop');
     chip.type='button';
     if(title==='Final')chip.classList.add('is-final');
     chip.onclick=()=>{stage.open=true;stage.scrollIntoView({block:'start'});stage.querySelector('summary')?.focus({preventScroll:true});};
     roadmap.append(chip);
    }
    if(title==='Final'){
     stage.classList.add('zok-t-final-stage');
     const f=fixtures.length===1?fixtures[0]:null;
     if(f?.winner&&score(f.result)&&!f.provisional)stage.append(elt('p','🏆 Campió: '+displayTeam(c,f.winner),'zok-t-champion'));
    }
    drawStandings(stage,c,title,fixtures,qualified);
    for(const f of fixtures){
     const row=elt('article',null,'zok-t-fixture'), dt=elt('div',null,'detail'), duel=elt('div',null,'zok-t-public-duel');
     row.dataset.fixtureId=f.id;
     if(showFlow&&score(f.result)&&!f.provisional)row.classList.add('zok-t-complete');
     dt.append(elt('span',f.phase||'Fase per definir','phase'),elt('small',[dateLabel(f.date),f.time||'Hora per confirmar',f.venue].filter(Boolean).join(' · ')));
     const local=elt('div',null,'zok-t-duel-side'), visit=elt('div',null,'zok-t-duel-side');
     local.append(elt('small','Local'),elt('strong',displayTeam(c,f.home)||label(f.homeRef),!f.provisional&&f.winner&&same(f.winner,f.home)?'zok-t-winner':null));
     visit.append(elt('small','Visitant'),elt('strong',displayTeam(c,f.away)||label(f.awayRef),!f.provisional&&f.winner&&same(f.winner,f.away)?'zok-t-winner':null));
     duel.append(local,elt('span',f.result?f.result.homeScore+'–'+f.result.awayScore:'vs','zok-t-duel-score'),visit);
     if(title==='Final')row.classList.add('zok-t-final');
     row.append(dt);if(f.homeRef||f.awayRef||f.home||f.away||f.phase!=='Grup únic')row.append(duel);
     if(!f.provisional&&f.result&&f.winner&&f.result.homeScore===f.result.awayScore)row.append(elt('small','Desempat: '+displayTeam(c,f.winner)));
     else if(f.provisional)row.append(elt('small','Marcador provisional'));
     else if(!f.home||!f.away){
      if(f.homeRef||f.awayRef)row.append(elt('small','Pendent de la classificació o del desempat'));
      else if(f.phase!=='Grup únic')row.append(elt('small','El programa no indica els equips.'));
     }
     if(inApp&&selected&&host===$('bracket')&&f.date&&(f.home||f.away||f.homeRef||f.awayRef)){
      const click=elt('button',null,'zok-t-fixture-open'),hint=elt('small',null,'zok-t-fixture-notice');
      click.type='button';
      click.setAttribute('aria-label','Edita partit: '+(f.home||label(f.homeRef))+' – '+(f.away||label(f.awayRef)));
      hint.setAttribute('role','status');
      click.onclick=async()=>{
       if(click.disabled)return;click.disabled=true;hint.textContent='';
       try{if(!await window.ZonaOKOpenTournamentMatch?.(c.id,f.id))hint.textContent='Ara no s’ha pogut obrir el partit.';}
       catch{hint.textContent='Ara no s’ha pogut obrir el partit.';}
       finally{click.disabled=false;}
      };
      row.append(click,hint);
     }
     stage.append(row);
    }
    grid.append(stage);
   }
   el.append(grid);host.append(el);
  }
 }
 const pull=async u=>{const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);try{const r=await fetch(u,{cache:'no-store',signal:ctrl.signal});if(!r.ok)throw Error('No disponible');return await r.json()}finally{clearTimeout(timer)}};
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
  if(r.status===400)throw Error('Revisa els equips, els creuaments i les hores. No es pot publicar un resultat d’un partit que encara no ha començat.');
  if(!r.ok)throw Error('El servei no ha confirmat la publicació. El formulari continua obert.');
  return await r.json();
 }
 const datesById=new Map();let directoryVersion=0;
 function tournamentDateRange(t){
  return [...new Set((t?.categories||[]).flatMap(c=>(c.fixtures||[]).map(f=>f.date)).filter(d=>/^20\d\d-\d\d-\d\d$/.test(d)))].sort();
 }
 function tournamentDates(t){
  const ds=tournamentDateRange(t);
  if(!ds.length)return 'Data per confirmar';
  return ds.length===1?dateLabel(ds[0]):dateLabel(ds[0])+' – '+dateLabel(ds.at(-1));
 }
 async function showPublicLinks(rows=[]){
  if(selected)return;
  const links=$('public-list'),version=++directoryVersion;
  const localIds=new Set(localTournaments.map(t=>t.id));
  const remote=rows.filter(t=>t&&typeof t.name==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/i.test(t.id)&&!localIds.has(t.id));
  const pending=[],cards=[];
  for(const entry of [...localTournaments,...remote]){
   const cached=datesById.get(entry.id+'|'+entry.revision);
   const t={...entry,startDate:entry.startDate||cached?.startDate||''};
   const a=elt('a',null,'zok-t-directory-card');a.href=tournamentUrl(t.id);
   const dates=elt('span',t.dates||cached?.label||'Data per confirmar','zok-t-directory-date');
   a.append(elt('strong',t.name),dates,elt('span',t.location||'Ubicació per confirmar','zok-t-directory-place'),elt('span','Veure partits ↗','zok-t-directory-open'));
   cards.push({t,a});
   if(!t.dates&&!cached)pending.push([t,dates]);
  }
  const renderOrder=()=>{
   if(directoryVersion!==version)return;
   const ordered=cards.slice().sort((a,b)=>tournamentDirectoryOrder(a.t,b.t)).map(m=>m.a);
   if(ordered.every((node,i)=>links.children[i]===node)&&ordered.length===links.childElementCount)return;
   const focused=links.contains(document.activeElement)?document.activeElement:null;
   links.replaceChildren(...ordered);focused?.focus({preventScroll:true});
  };
  renderOrder();
  async function enrich(){
   while(pending.length&&directoryVersion===version){
    const [t,node]=pending.shift();
    try{
     const p=await pull(registry+'?id='+encodeURIComponent(t.id));
     if(p.tournament?.id!==t.id)continue;
     const data={label:tournamentDates(p.tournament),startDate:tournamentDateRange(p.tournament)[0]||''};
     datesById.set(t.id+'|'+t.revision,data);t.startDate=data.startDate;node.textContent=data.label;
    }catch{}
   }
  }
  await Promise.all(Array.from({length:Math.min(4,pending.length)},enrich));renderOrder();
 }
 async function loadRegistry(){
  showPublicLinks();
  try{
   const p=await pull(registry);
   if(p.schema!=='zonaok-torneigs-v1')throw Error('Format inesperat');
   publicReady=true;form.querySelector('button[type=submit]').disabled=false;
   if(status.textContent===unavailable)status.textContent='';
   showPublicLinks(p.rows||[]);
  }catch{publicReady=false;form.querySelector('button[type=submit]').disabled=true;if(!$('setup').hidden){if(!status.textContent||status.textContent===unavailable)status.textContent=unavailable;}else if(selected&&selected!==hortaId&&!archive&&!publicRecord){status.textContent='Ara no s’ha pogut llegir el registre públic de torneigs.';}}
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
    if(match&&(match.fixtures.length||match.groups.A.length||match.groups.B.length)&&!confirm('Vols treure '+name+' amb els equips i partits que hi has afegit?')){cb.checked=true;return}
    draft.categories=draft.categories.filter(c=>c!==match);renderEdit();
   };
   lb.append(cb,document.createTextNode(name));host.append(lb)
  }
 }
 function groupTeams(c,key,container,opened){
  const panel=disclosure(c.id+':'+key,'Grup '+key,boxCount(c.groups[key].length,'equip','equips'),opened,'zok-t-stage','h4');
  const outer=elt('div',null,'zok-t-team-group'),chips=elt('div',null,'zok-t-team-chips');
  const picker=elt('div',null,'zok-t-team-picker'),l=elt('label','Equip'),input=elt('input'),options=elt('div',null,'zok-t-team-options');
  input.id='team-'+c.id+'-'+key;l.htmlFor=input.id;
  options.id=input.id+'-opcions';options.hidden=true;options.setAttribute('role','listbox');options.setAttribute('aria-label','Equips del grup '+key);
  input.type='search';input.maxLength=120;input.placeholder='Cerca i selecciona un equip…';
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
    const btn=elt('button',t,'zok-t-option');btn.type='button';btn.tabIndex=-1;btn.id=options.id+'-'+i;btn.setAttribute('role','option');btn.setAttribute('aria-selected','false');
    btn.onmousedown=e=>e.preventDefault();btn.onclick=()=>put(t);options.append(btn)
   }
   if(!values.length&&message){const info=elt('div',message,'zok-t-empty');info.setAttribute('role','status');options.append(info);}
   options.hidden=!options.childElementCount;input.setAttribute('aria-expanded',String(!options.hidden));
  }
  async function search(){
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
   renderChoices(values,'Cap coincidència. Prem Afegeix si és un equip nou.');
  }
  input.addEventListener('focus',search);input.addEventListener('input',search);
  input.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();close();return}
   if((e.key==='ArrowDown'||e.key==='ArrowUp')&&suggestions.length&&!options.hidden){e.preventDefault();mark(active<0?(e.key==='ArrowDown'?0:suggestions.length-1):active+(e.key==='ArrowDown'?1:-1));return}
   if(e.key==='Enter'||e.key==='Tab'&&active>=0){
    if(e.key==='Enter')e.preventDefault();
    const found=active>=0?suggestions[active]:suggestions.find(t=>same(t,input.value));
    if(found)put(found);
   }
  });
  picker.addEventListener('focusout',e=>{if(!picker.contains(e.relatedTarget))setTimeout(()=>{if(!picker.contains(document.activeElement))close()},80)});
  function renderChips(){
   chips.replaceChildren();panel.querySelector('.zok-t-disclosure-count').textContent=boxCount(c.groups[key].length,'equip','equips');
   for(const name of c.groups[key]){
    const b=elt('button',name+' ×');b.type='button';b.setAttribute('aria-label','Treu '+name+' del grup '+key);
    b.onclick=()=>{if(c.fixtures.some(f=>same(f.home,name)||same(f.away,name))){status.textContent='Treu l’equip dels partits abans de treure’l del grup.';return}c.groups[key]=c.groups[key].filter(x=>x!==name);if(c.ranks?.[key])c.ranks[key]=c.ranks[key].filter(x=>x!==name);renderChips();preview()};
    chips.append(b);
   }
  }
  add.onclick=()=>put(suggestions.find(t=>same(t,input.value))||input.value);
  picker.append(l,input,options);outer.append(chips,picker,add);panel.append(outer);container.append(panel);renderChips();
 }
 async function publicView(){
  if(!selected)return;
  if(archive){
   try{
    archiveRecord??=await pull('torneig-'+archive.id+'.json?v=20261220-quadres-automatics1');
    if(archiveRecord.id!==archive.id||!Array.isArray(archiveRecord.categories))throw Error('Programa no vàlid');
    $('title').textContent=archiveRecord.name;$('venue').textContent=archiveRecord.location+' · '+archive.dates;
    $('rules').textContent=archiveRecord.rules||'';$('public-rules').hidden=!archiveRecord.rules;$('official').hidden=true;$('edit-public').hidden=true;$('edit-archive').hidden=false;
    draw($('bracket'),archiveRecord.categories,new Map());
    const packet=await pull('https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/friendlies').catch(()=>null);
    if(packet?.schema==='zonaok-amistosos-v1'&&Array.isArray(packet.rows)){
     const snapshot=window.ZonaOKProjectPublishedTournament?.(archiveRecord,packet.rows,null,packet.removed)||[];
     publicProjection=new Map(snapshot.map(r=>[JSON.stringify([r.category,r.id]),r]));
     draw($('bracket'),archiveRecord.categories,new Map());
    }
   }catch{$('title').textContent=archive.name;$('public-rules').hidden=true;$('official').hidden=true;$('bracket').replaceChildren(elt('p','Ara no s’ha pogut carregar el programa públic.'));}
   return;
  }
  if(selected!==hortaId){
   try{
    const p=await pull(registry+'?id='+encodeURIComponent(selected));
    if(p.schema!=='zonaok-torneigs-v1'||p.tournament?.id!==selected||!Number.isInteger(p.revision))throw Error('Format inesperat');
    publicRecord=p;
    $('title').textContent=p.tournament.name;$('venue').textContent=p.tournament.location+' · '+tournamentDates(p.tournament);$('rules').textContent='';$('public-rules').hidden=true;
    $('official').hidden=true;draw($('bracket'),p.tournament.categories,new Map());
    if(publisherToken()){
     const mine=await post({action:'mine'}).catch(()=>null);
     $('edit-public').hidden=!mine?.ids?.includes(selected);
    }
   }catch{if(!publicRecord){$('title').textContent='Torneig no disponible';$('official').hidden=true;status.textContent='No s’ha pogut obrir aquest torneig públic.'}}
   return;
  }
  try{
   if(!base){
    base=await pull('torneig-horta-2027.json?v=20261220-quadres-automatics1');
    archiveRecord=base;$('edit-archive').hidden=false;$('official').hidden=false;
    $('title').textContent=base.name;$('venue').textContent=base.location+' · 2 i 3 de gener de 2027';$('rules').textContent=base.rules;$('public-rules').hidden=!base.rules;
    draw($('bracket'),base.categories,feed);
   }
   const [manifest,worker,resultats]=await Promise.allSettled([pull('zonaok-amistosos-publics.json'),pull('https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/friendlies'),pull('torneig-horta-2027-resultats.json')]);
   if(manifest.status==='fulfilled'||worker.status==='fulfilled'){
    feed=new Map([...(manifest.value?.rows||[]),...(worker.value?.rows||[])].map(r=>[r.id,r]));
    for(const id of worker.value?.removed||[])feed.delete(id);
   }
   for(const r of resultats.value?.rows||[])if(score(r)&&r.home&&r.away)feed.set(r.id,r);
   if(worker.value?.schema==='zonaok-amistosos-v1'){
    const snapshot=window.ZonaOKProjectPublishedTournament?.(base,[...(manifest.value?.rows||[]),...(worker.value?.rows||[])],resultats.value,worker.value?.removed)||[];
    publicProjection=new Map(snapshot.map(r=>[JSON.stringify([r.category,r.id]),r]));
   }
   const cs=base.categories.map(c=>({...c,ranks:resultats.value?.ranks?.[c.id]}));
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
   remove.hidden=!draft||(editingRev!==null&&!loadedDrafts.has(draft.id));
   remove.querySelector('span').textContent=archiveDraftIds.has(draft?.id)?'Elimina la còpia':'Elimina l’esborrany';
 }
 function showDrafts(){
  const list=[...loadedDrafts.values()].sort((a,b)=>b.savedAt-a.savedAt);$('drafts').replaceChildren();
  for(const d of list){const o=elt('option',d.draft.name||'Torneig sense nom');o.value=d.id;$('drafts').append(o)}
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
 function category(label){return {id:id(),label,groups:{A:[],B:[]},points:{win:3,draw:1,loss:0},fixtures:[]}}
 const teamList=s=>[...new Set(s.split(';').map(s=>s.trim()).filter(Boolean))];
 function field(container,title,type,value,update,opts={}){
  const l=elt('label',title,opts.wide?'wide':null),x=document.createElement(opts.items?'select':'input');l.append(x);container.append(l);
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
 function renderEdit(){
  const opened=boxStates(ed);
  ed.replaceChildren();categoryChoices();
  if(!draft.categories.length)ed.append(elt('p','Tria una o més categories per començar.','zok-t-empty'));
  for(const c of draft.categories){
   const box=disclosure(c.id,c.label||'Categoria','',opened,'category','h3');ed.append(box);
   const groups=elt('div',null,'zok-t-group-grid');box.append(groups);
   const advanced=elt('details',null,'zok-t-group-details'), rankFields=elt('div',null,'bar');advanced.append(elt('summary','Classificació i desempats'),rankFields);
   for(const key of ['A','B']){
    groupTeams(c,key,groups,opened);
    field(rankFields,'Ordre oficial '+key+' (opcional, separat per ;)','text',c.ranks?.[key]?.join('; '),v=>{c.ranks??={};c.ranks[key]=teamList(v)});
   }
   box.append(advanced);
   if(c.points){const p=elt('div',null,'bar');advanced.append(p);for(const [key,t] of [['win','Victòria'],['draw','Empat'],['loss','Derrota']])field(p,'Punts · '+t,'number',c.points[key],v=>c.points[key]=v,{required:true});}
   const editor=elt('div',null,'zok-t-fixtures-edit');
   const toolbar=elt('div',null,'bar zok-t-bracket-tools');
   const how=elt('small','Pots preparar les eliminatòries abans de jugar. En un creuament, tria una posició de grup (p. ex. «1r del grup A») o el guanyador d’un altre partit. Deixa els gols buits.');
   const add=elt('button','+ Partit');add.type='button';
   add.onclick=()=>{addFixture(c,'Grup A','p',$('venue-edit').value.trim());renderEdit();scrollToEditor(c.label);};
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
   toolbar.append(add,addSemi,addFinal,knockout);const fixturesBox=disclosure(c.id+':partits','Partits i eliminatòries',boxCount(c.fixtures.length,'partit','partits'),opened,'zok-t-stage zok-t-editor-title','h4');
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
    field(config,'Fase','text',f.phase,set('phase'),{placeholder:'Grup A, Grup B, Final…',required:true});
    for(const [k,t] of [['date','Dia'],['time','Hora'],['venue','Pista']])
     field(config,t,k==='date'?'date':k==='time'?'time':'text',f[k],set(k),{required:true,wide:k==='venue'});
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
     const picker=field(side,title,'text',f[k],set(k),{items:pickItems(),required:true,wide:true});
     picker.addEventListener('focus',()=>{picker.replaceChildren();for(const [val,txt] of pickItems()){const o=elt('option',txt);o.value=val;picker.append(o)}picker.value=f[k]||'';});
     const scoreKey=k==='home'?'homeScore':'awayScore';
     field(side,k==='home'?'Gols local':'Gols visitant','number',f[scoreKey],set(scoreKey));
    }
    field(actions,'Guanyador si empat','text',f.winner,set('winner'),{items:[['','Pendent'],['home','Local'],['away','Visitant']]});
    const del=elt('button','Treu partit');del.type='button';del.onclick=()=>{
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
 function open(d,rev=null){form.querySelector('button[type=submit]').hidden=archiveDraftIds.has(d.id);ed.replaceChildren();$('preview').replaceChildren();draft=d;form.querySelector('button[type=submit]').disabled=!publicReady;status.textContent=archiveDraftIds.has(d.id)?'Estàs editant una còpia en aquest dispositiu. Els canvis no modifiquen el programa públic.':publicReady?'':unavailable;editingRev=rev;showRemoveDraft();$('browse').hidden=true;$('manage').hidden=true;$('setup').hidden=false;$('name').value=d.name||'';$('venue-edit').value=d.location||'';renderEdit();$('name').focus()}
 $('new').onclick=()=>open({id:id(),name:'',location:'',categories:[]});
 void readDrafts().then(showDrafts);
 $('open').onclick=()=>{const d=loadedDrafts.get($('drafts').value);if(d)open(structuredClone(d.draft),d.revision)};
 $('save-draft').onclick=async()=>{
  if(!draft||$('save-draft').disabled)return;
  draft.name=$('name').value.trim();draft.location=$('venue-edit').value.trim();
  const packet={id:draft.id,draft:structuredClone(draft),revision:editingRev,savedAt:Date.now()};
  $('save-draft').disabled=true;
  const saving=storageOp.then(()=>putDraft(packet));
  storageOp=saving.catch(()=>{});
  try{await saving;showRemoveDraft();status.textContent='Esborrany desat en aquest dispositiu. No s’ha publicat.';}
  catch(e){status.textContent=e.message;}
  finally{$('save-draft').disabled=false;}
 };
 $('remove-draft').onclick=async()=>{
  const remove=$('remove-draft'),save=$('save-draft'),current=draft;
  if(!current||remove.hidden||remove.disabled||save.disabled)return;
  const name=$('name').value.trim(),copy=archiveDraftIds.has(current.id);
  if(!window.confirm('Vols eliminar '+(copy?'la còpia':'l’esborrany')+(name?' «'+name+'»':'')+' d’aquest dispositiu? No es modificarà cap torneig públic.'))return;
  remove.disabled=save.disabled=true;
  const operation=storageOp.then(()=>deleteDraft(current));
  storageOp=operation.catch(()=>{});
  try{
   await operation;
   if(draft===current&&!$('setup').hidden){draft=null;editingRev=null;$('close').click();}
   showDrafts();status.textContent=copy?'Còpia eliminada d’aquest dispositiu.':'Esborrany eliminat d’aquest dispositiu.';
  }catch{status.textContent='No s’ha pogut eliminar l’esborrany del dispositiu.';}
  finally{remove.disabled=save.disabled=false;}
 };
 $('close').onclick=()=>{$('browse').hidden=false;$('manage').hidden=!!selected;$('setup').hidden=true;status.textContent='';showDrafts()};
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
  status.textContent='Estàs editant una còpia en aquest dispositiu. Els canvis no modifiquen el programa públic.';
 };
 $('export-draft').onclick=()=>{
  if(!draft)return;
  const tournament={...draft,name:$('name').value.trim(),location:$('venue-edit').value.trim()};
  const a=elt('a'),url=URL.createObjectURL(new Blob([JSON.stringify({schema:'zonaok-torneig-esborrany-v1',tournament},null,2)],{type:'application/json'}));
  a.href=url;a.download='ZonaOK-torneig-esborrany.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 };

 venueSearch();
 form.onsubmit=async e=>{
  e.preventDefault();const button=form.querySelector('button[type=submit]');if(button.disabled)return;button.disabled=true;draft.name=$('name').value.trim();draft.location=$('venue-edit').value.trim();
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
   if(!draft.categories.some(c=>c.fixtures.length))throw Error('Afegeix almenys un partit abans de publicar.');
   status.textContent='Publicant el torneig…';
   const p=await post({action:'upsert',revision:editingRev,tournament:draft});
   if(!p.confirmed||p.action!=='upsert'||p.id!==draft.id||!Number.isInteger(p.revision))throw Error('No s’ha pogut confirmar la publicació.');
   editingRev=p.revision;
   const check=await pull(registry+'?id='+encodeURIComponent(p.id));
   if(check.schema!=='zonaok-torneigs-v1'||check.tournament?.id!==p.id||check.revision!==p.revision)throw Error('Desat al servidor. Encara no he pogut comprovar la vista pública.');
   location.assign(tournamentUrl(p.id));
  }catch(err){status.textContent=err.message||'No s’ha pogut publicar el torneig.'}
  finally{button.disabled=!publicReady}
 };
 $('manage').hidden=!!selected;$('directory').hidden=!!selected;$('tournament-detail').hidden=!selected;
 if(location.hash==='#nou')$('new').onclick();
 void loadRegistry();void publicView();setInterval(()=>{if(!document.hidden){void loadRegistry();void publicView()}},60000);
})();


