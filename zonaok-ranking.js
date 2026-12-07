/* ZonaOK · finestra compartida de rànquing de competicions. */
(()=>{
'use strict';
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
/* Una única icona de rànquing per a tota la interfície. */
function rankingIcon(size=20){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:String(size),height:String(size),fill:'none',stroke:'#fbc252','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false',class:'zok-ranking-icon'}))svg.setAttribute(k,v);
 svg.style.cssText='display:inline-block;vertical-align:-0.18em;flex:none';
 for(const d of ['M3 3v18h18','M7 17v-5m5 5V7m5 10V4']){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path)}
 return svg;
}
function setRankingLabel(node,label='',size=20){
 const icon=rankingIcon(size);node.replaceChildren(icon);
 if(label)node.append(document.createTextNode(' '+label));
 return node;
}
window.ZonaOKRankingIcon=rankingIcon;
window.ZonaOKSetRankingLabel=setRankingLabel;
  function buildFavoriteRanking(data,league,fav){
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,' ').trim().toUpperCase().replace(/\bFASE\s*(\d+)\b/g,'FASE $1');
 const num=v=>v==null||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v);
 const groupEntries=Object.entries(data?.competitions||{}).filter(([,g])=>Array.isArray(g?.standings)),groupIds=new Map(groupEntries.map(([id,g])=>[g,id]));
 const all=groupEntries.map(([,g])=>g),cat=norm(fav.category),team=norm(fav.team);
 const byLeague=all.filter(g=>league&&String(g.leagueId)===String(league));
 const specific=byLeague.filter(g=>norm(g.name)!=='CLASSIFICACIO GENERAL');
 const pool=specific.length?specific:byLeague;
 const exact=pool.filter(g=>norm(g.name)===cat),fallback=all.filter(g=>norm(g.name)===cat&&norm(g.name)!=='CLASSIFICACIO GENERAL');
 const anchors=exact.length?exact:pool.length?pool:fallback;
 const matching=anchors.filter(g=>g.standings.some(r=>norm(r.team)===team));
 const direct=fav.groupId?groupEntries.find(([id])=>String(id)===String(fav.groupId))?.[1]:null;
 const anchor=direct||(matching.length===1?matching[0]:anchors.length===1?anchors[0]:null);
 if(!anchor)throw Error('No s’ha pogut identificar un únic grup de l’equip a les classificacions importades.');
 const familyOf=g=>norm(g.competition||g.name).replace(/^BCN PB INICIACIO \d+$/,'BCN PB INICIACIO');
 const categoryOf=g=>norm(g.category).replace(/^BCN PB INICIACIO \d+$/,'BCN PB INICIACIO');
 const family=familyOf(anchor),groups=all.filter(g=>String(g.leagueId)===String(anchor.leagueId)&&familyOf(g)===family&&categoryOf(g)===categoryOf(anchor));
 const seen=new Set(),rows=[];
 for(const g of groups)for(const r of g.standings){
  const key=norm(g.name)+'|'+norm(r.team);if(!r.team||seen.has(key))continue;seen.add(key);
  const s=r.stats||{},pj=num(r.played??s.PJ),pts=num(r.points??s.PTS),gf=num(r.gf??s.GF),gc=num(r.ga??s.GC),dg=gf!==null&&gc!==null?gf-gc:num(r.difference??s.DIF),valid=pj!==null&&pj>0&&pts!==null;
  const groupPos=num(r.pos??r.position??s.POS);const position=groupPos!==null&&Number.isInteger(groupPos)&&groupPos>0?groupPos:null;
  rows.push({team:r.team,group:g.name,groupId:groupIds.get(g),position,pj,pts,gf,gc,dg,pg:num(s.PG),pe:num(s.PE),pp:num(s.PP),coef:valid?pts/pj:null,goalCoef:valid&&gf!==null&&gc!==null&&gf>=0&&gc>=0?(gc>0?gf/gc:gf>0?Infinity:null):null,dgm:valid&&dg!==null?dg/pj:null,gfm:valid&&gf!==null?gf/pj:null,favorite:!!team&&norm(g.name)===norm(anchor.name)&&norm(r.team)===team});
 }
 const desc=(a,b)=>a===b?0:a===null?1:b===null?-1:b-a;
 const posOrder=r=>r.position??Infinity;
 rows.sort((a,b)=>(posOrder(a)===posOrder(b)?0:posOrder(a)-posOrder(b))||desc(a.coef,b.coef)||desc(a.goalCoef,b.goalCoef)||a.team.localeCompare(b.team,'ca')||a.group.localeCompare(b.group,'ca'));
 const prefRule=preferentRule(family,anchor.leagueId);
 let thirds=0,rank=0;rows.forEach(r=>{r.rank=r.position===null||r.coef===null?null:++rank;r.tier=r.rank===null?'':prefRule?(r.rank>prefRule.places?'':r.position===1?'first':r.position===2?'second':'third'):(r.position===1?'first':r.position===2?'second':r.position===3&&thirds++<4?'third':'')});
 const boundary=rows.find(r=>r.rank===prefRule?.places),next=rows.find(r=>r.rank===((prefRule?.places||0)+1));
 const boundaryTie=!!(boundary&&next&&boundary.position===next.position&&boundary.coef===next.coef&&boundary.goalCoef===next.goalCoef);
 return {rows,groups,prefRule,boundaryTie,competition:family==='BCN PB INICIACIO'?'BCN PB-INICIACIÓ':anchor.competition||anchor.name,capturedAt:data.capturedAt};
}
const currentSeason='2026/2027';
const preferentRules=Object.freeze({
 'ALEVI OR':{league:'4789',places:24,groupCount:4,groupSize:6,reference:'2025/2026',confirmed:false,checkedOn:'07/12/2026'},
 'INFANTIL OR':{league:'4786',places:24,groupCount:4,groupSize:6,reference:'2025/2026',confirmed:false,checkedOn:'07/12/2026'},
 'JUVENIL OR':{league:'4784',places:24,groupCount:4,groupSize:6,reference:'2025/2026',confirmed:false,checkedOn:'07/12/2026'},
 'JUNIOR OR':{league:'4782',places:24,groupCount:4,groupSize:6,reference:'2025/2026',confirmed:false,checkedOn:'07/12/2026'}
});
function preferentRule(name,league){const key=String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase(),rule=preferentRules[key];return rule&&rule.league===String(league)?rule:null;}
function preferentSourceWarning(rule){
 return rule.confirmed?'Normativa '+currentSeason+' verificada.':'AVÍS: No s’han localitzat les especificacions o circulars '+currentSeason+' aplicables a aquesta categoria. Pronòstic provisional basat en la temporada anterior ('+rule.reference+'). Darrera consulta: '+rule.checkedOn+'.';
}
function simulatePreferent(rows,rule){
 if(!rule||rule.places!==rule.groupCount*rule.groupSize)return null;
 const {places,groupCount,groupSize}=rule;
 const selected=rows.filter(r=>Number.isInteger(r.rank)&&Number.isInteger(r.position)&&Number.isFinite(r.coef)).slice(0,places);
 if(selected.length!==places)return null;
 const origins=new Set(selected.map(r=>r.groupId||r.group));
 if(origins.size<groupSize)return null;
 const tiers=new Map();for(const r of selected){if(!tiers.has(r.position))tiers.set(r.position,[]);tiers.get(r.position).push(r);}
 let seed=21737;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const shuffle=a=>{a=a.slice();for(let j=a.length-1;j>0;j--){const k=Math.floor(random()*(j+1));[a[j],a[k]]=[a[k],a[j]];}return a;};
 const average=g=>g.reduce((s,r)=>s+r.coef,0)/g.length,target=average(selected);
 let best=null,bestScore=Infinity;
 for(let attempt=0;attempt<350;attempt++){
  const groups=Array.from({length:groupCount},()=>[]),used=Array.from({length:groupCount},()=>new Set()),limits=new Map(),sequence=[];let offset=0;
  for(const [p,tier] of tiers){const slots=Array(groupCount).fill(0);for(let j=0;j<tier.length;j++)slots[(offset+j)%groupCount]++;offset=(offset+tier.length)%groupCount;limits.set(p,slots);sequence.push(...shuffle(tier));}
  let nodes=0;
  function place(i){if(i===sequence.length)return true;if(++nodes>16000)return false;
   const r=sequence[i],origin=r.groupId||r.group,slots=limits.get(r.position);
   for(const g of shuffle(Array.from({length:groupCount},(_,i)=>i))){if(!slots[g]||used[g].has(origin))continue;slots[g]--;used[g].add(origin);groups[g].push(r);if(place(i+1))return true;groups[g].pop();used[g].delete(origin);slots[g]++;}
   return false;
  }
  if(!place(0))continue;
  const score=groups.reduce((s,g)=>s+(average(g)-target)**2,0);
  if(score<bestScore){best=groups;bestScore=score;}
 }
 return best?{groups:best.map((g,i)=>({number:i+1,rows:g.sort((a,b)=>a.rank-b.rank),mean:average(g)}))}:null;
}
function phaseBox(parent,title,description,open=false){
 const details=el('details','zok-phase-box'),summary=el('summary','',title),body=el('div','zok-phase-body');details.open=open;body.append(el('div','zok-pref-note',description));details.append(summary,body);parent.append(details);return body;
}
function forecastOrder(a,b){return b.coef-a.coef||(a.goalCoef===b.goalCoef?0:(b.goalCoef??-Infinity)-(a.goalCoef??-Infinity))||a.rank-b.rank;}
function forecastTeam(parent,r,fmt,note){
 const line=el('div','zok-pref-team'+(r.favorite?' zok-pref-favorite':'')),info=el('div');
 info.append(el('strong','',r.team),el('small','',note||r.group+' · '+r.position+'a posició'));
 line.append(info,el('span','zok-pref-coef',fmt(r.coef,3)));parent.append(line);
}
function projectedFinals(groups){
 const ranked=groups.map(g=>({number:g.number,rows:g.rows.slice().sort(forecastOrder)}));
 return {champions:ranked.flatMap(g=>g.rows.slice(0,2).map((r,i)=>({r,g:g.number,pos:i+1}))),elite:ranked.map(g=>({r:g.rows[2],g:g.number,pos:3})),playoffs:ranked.map((g,i)=>({a:g.rows[3],b:ranked[(i+1)%ranked.length].rows[4],ga:g.number,gb:ranked[(i+1)%ranked.length].number})),bottom:ranked.map(g=>({r:g.rows[5],g:g.number,pos:6}))};
}
function renderFinals(panel,rule,sim,fmt){
 if(!sim)return;
 const p=projectedFinals(sim.groups);
 panel.append(el('h3','zok-phase-title','FASE 3 · PRONÒSTIC COMPETICIONS FINALS'),el('div','zok-pref-note','Escenari basat en els resultats actuals de la primera fase: dins de cada grup Preferent simulat, s’ordenen els equips per PTS/PJ i GF/GC. No és una classificació real de la segona fase.'));
 const champ=phaseBox(panel,'Campionat de Catalunya · 8 candidats','Pronòstic: primers i segons dels grups Preferent simulats.',true);
 p.champions.forEach(x=>forecastTeam(champ,x.r,fmt,'Preferent '+x.g+' · '+x.pos+'a posició simulada'));
 const elite=phaseBox(panel,'Copa Elit · 4 candidats directes + 4 eliminatòries','Pronòstic: tercers i encreuaments de quarts i cinquens. Els guanyadors encara no són coneguts.',true);
 p.elite.forEach(x=>forecastTeam(elite,x.r,fmt,'Preferent '+x.g+' · 3a posició simulada'));
 for(const x of p.playoffs){
  const card=el('section','zok-pref-card');card.append(el('h3','','Eliminatòria provisional'));
  forecastTeam(card,x.a,fmt,'Preferent '+x.ga+' · 4a posició simulada');forecastTeam(card,x.b,fmt,'Preferent '+x.gb+' · 5a posició simulada');elite.append(card);
 }
 const bottom=phaseBox(panel,'Rànquing · posicions 21–24','Pronòstic: sisens de Preferent.',true);
 p.bottom.forEach(x=>forecastTeam(bottom,x.r,fmt,'Preferent '+x.g+' · 6a posició simulada'));
 const ranking=phaseBox(panel,'Rànquing · posicions 17–20','Els perdedors dels quatre encreuaments simulats de Copa Elit disputaran aquestes places. Sense assignar-ne els perdedors.',false);
 for(const x of p.playoffs)ranking.append(el('div','zok-pref-team',x.a.team+' / '+x.b.team));
}
function renderPreferent(panel,result,fmt){
 const sim=simulatePreferent(result.rows,result.prefRule);
 panel.replaceChildren();
 panel.append(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Es recalcula amb els resultats importats. Els grups només seran definitius quan es verifiqui el tancament de la fase i la distribució oficial FECAPA.'));
 panel.append(el('h3','zok-phase-title','FASE 2 · NOVES COMPETICIONS'));
 if(result.boundaryTie)panel.append(el('div','zok-pref-note','Empat exacte al tall de Preferent. L’ordre alfabètic és només visual; la darrera plaça no es pot confirmar.'));
 if(!sim){panel.append(el('p','zok-pref-note','No hi ha prou dades vàlides o no s’ha trobat una distribució sense coincidències de grup d’origen.'));return;}
 const counts=new Map();for(const g of sim.groups)for(const r of g.rows)counts.set(r.position,(counts.get(r.position)||0)+1);
 const prefBox=phaseBox(panel,'Preferent · '+result.prefRule.places+' equips','Pronòstic provisional. 24 primers del rànquing, quatre grups de sis. Sorteig condicionat (3.1.1.2 i 3.1.1.5).',true);
 prefBox.append(el('div','zok-pref-note',result.prefRule.places+' equips · '+result.prefRule.groupCount+' grups de '+result.prefRule.groupSize+' · '+[...counts].sort((a,b)=>a[0]-b[0]).map(([p,n])=>n+' de '+p+'a posició').join(' · ')));
 const grid=el('div','zok-pref-grid');
 const order=sim.groups.slice().sort((a,b)=>b.mean-a.mean||a.number-b.number);
 for(const g of sim.groups){
  const card=el('section','zok-pref-card'),heading=el('h3','','PREFERENT '+g.number),difficulty=el('div','zok-pref-difficulty','Dificultat: '+fmt(g.mean,3)+' / 3 · '+(order.indexOf(g)+1)+' de 4 (1 = més alta)');
  const bar=el('div','zok-pref-bar'),fill=el('div');fill.style.width=Math.max(0,Math.min(100,g.mean/3*100))+'%';bar.append(fill);card.append(heading,difficulty,bar);
  for(const r of g.rows){
   const line=el('div','zok-pref-team'+(r.favorite?' zok-pref-favorite':'')),info=el('div'),team=el('strong','',r.team),origin=el('small','',r.group+' · '+r.position+'a posició · #'+r.rank);
   info.append(team,origin);line.append(info,el('span','zok-pref-coef',fmt(r.coef,3)));card.append(line);
  }
  grid.append(card);
 }
 prefBox.append(grid,el('div','zok-pref-note','Dificultat = mitjana del coeficient PTS/PJ dels sis equips. Es compara el rendiment de la primera fase, no la probabilitat de victòria.'));
 panel.append(el('div','zok-pref-note','Copa Catalana OR i Grups Rànquing: no es mostra el repartiment mentre el tall de classificació no es pugui verificar.'));
 renderFinals(panel,result.prefRule,sim,fmt);
}
function renderNormativa(panel,result){
 const competition=result.competition,rule=result.prefRule;
 panel.replaceChildren(el('h3','','NORMATIVA · '+competition+' · '+currentSeason),el('div','zok-pref-note','Documents de la temporada actual: '+(rule.confirmed?'verificats.':'no localitzats en la consulta del '+rule.checkedOn+'.')));
 const search=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason),query='site:fcpatinatge.cat ("hoquei patins" OR "hoquei sobre patins") ("2026/2027" OR "2026/27" OR "2026-27" OR "26-27") (circular OR especificacions OR "bases de competició")';
 search.href='https://www.google.com/search?q='+encodeURIComponent(query);search.target='_blank';search.rel='noopener noreferrer';
 const searchNote=el('div','zok-pref-note','Cerca externa en una nova pestanya, limitada al domini oficial. Els resultats s’han de revisar abans de modificar els pronòstics; obrir la cerca no actualitza la data de verificació.');
 panel.append(search,searchNote,el('h3','','Referència: temporada anterior '+rule.reference));
 const items=[['Criteri de classificació · Bases generals 1.2.5','Primer, posició oficial del grup; després, punts per partit; finalment, gols a favor dividits pels gols en contra.'],['Primera fase OR · 3.1.1.2','24 equips accedeixen a Preferent; el 50% millor classificat dels restants, a Copa Catalana OR; la resta, a Grups Rànquing. El tall i l’arrodoniment de Copa Catalana no es donen per confirmats.'],['Segona fase Preferent','Quatre grups de sis. Sorteig procurant equilibrar les posicions d’origen i separar els equips que ja coincidien. Deu partits per equip.'],['Copa Catalana OR · 3.1.1.6','Grups de 8. Primers dels grups i millors segons (i tercers si escau) per a les eliminatòries.'],['Fases finals','Primer i segon de cada grup Preferent: Campionat de Catalunya. Tercer: Copa Elit. Quart i cinquè: eliminatòria per entrar a Copa Elit. Sisè: lligueta de les posicions 21–24.']];
 for(const [title,body] of items){const section=el('section','zok-pref-card');section.append(el('h3','',title),el('p','',body));panel.append(section);}
 for(const [title,href] of [['Especificacions FECAPA 2025/2026 (temporada anterior) · apartats 3.1.1.2, 3.1.1.5 i 3.1.1.6','https://www.fcpatinatge.cat/wp-content/uploads/2025/09/ESPECIFICACIONS-BASES-25-26-v28-8-25-2.pdf#page=17'],['Bases generals FECAPA 2025/2026 (document de referència) · apartat 1.2.5, pàg. 7','https://www.fcpatinatge.cat/wp-content/uploads/2025/09/Bases-de-competicio-2025-26.pdf#page=7'],['Web oficial FECAPA','https://www.fcpatinatge.cat/']]){const a=el('a','zok-pref-doc',title+' ↗');a.href=href;a.target='_blank';a.rel='noopener noreferrer';panel.append(a);}
}
function mountPreferentTabs(d,scroll,foot,pdfButton,result,fmt){
 const tabs=el('div','zok-pref-tabs'),panel=el('div','zok-ranking-scroll zok-pref-panel'),notice=el('div','zok-pref-warning',preferentSourceWarning(result.prefRule));tabs.setAttribute('role','tablist');d.insertBefore(tabs,scroll);d.insertBefore(notice,scroll);d.insertBefore(panel,foot);panel.hidden=true;panel.style.display='none';
 const labels=['Rànquing','Pronòstic nova fase','Normativa'],buttons=[],baseFoot=foot.textContent;
 function select(index){
  buttons.forEach((b,j)=>{b.setAttribute('aria-selected',String(index===j));b.classList.toggle('active',index===j);});
  scroll.hidden=index!==0;scroll.style.display=index===0?'':'none';panel.hidden=index===0;panel.style.display=index===0?'none':'block';pdfButton.hidden=index!==0;pdfButton.style.display=index===0?'':'none';
  foot.textContent=index===0?baseFoot:index===1?'Simulació no oficial · temporada '+currentSeason+'.':'Documents FECAPA · temporada de cada document identificada.';
  try{if(index===1)renderPreferent(panel,result,fmt);if(index===2)renderNormativa(panel,result);}catch(error){console.error('ZonaOK: error en pronòstic',error);panel.replaceChildren(el('div','zok-pref-note','No s’ha pogut generar aquesta consulta. Torna a obrir la finestra per reintentar-ho.'));}panel.scrollTop=0;
 }
 labels.forEach((label,index)=>{const b=el('button','',label);b.type='button';b.setAttribute('role','tab');b.addEventListener('click',()=>select(index));buttons.push(b);tabs.append(b);});select(0);
}
  function zonaokRankingPdf(result,stamp){
 const W=842,H=595,margin=24,widths=[28,300,65,65,40,40,40,40,43,43,43,41],total=widths.reduce((a,b)=>a+b,0);
 const enc=v=>Array.from(String(v??'').normalize('NFC').replace(/[’‘]/g,"'").replace(/[—–]/g,'-').replace(/∞/g,'inf.')).map(c=>{const n=c.charCodeAt(0);return n<32||n>255?'?':n>126?'\\'+n.toString(8).padStart(3,'0'):/[\\()]/.test(c)?'\\'+c:c}).join('');
 const wrap=(v,n)=>{let rest=String(v??'').trim(),out=[];while(rest.length>n){let i=rest.lastIndexOf(' ',n);if(i<1)i=n;out.push(rest.slice(0,i));rest=rest.slice(i).trimStart()}out.push(rest);return out};
 const fmt=(v,n=0)=>v==null?'-':v===Infinity?'inf.':v.toLocaleString('ca-ES',{minimumFractionDigits:n,maximumFractionDigits:n});
 const pages=[];let cmds=[],y=0;
 const rect=(x,y,w,h,c)=>cmds.push(`${c} rg ${x} ${H-y-h} ${w} ${h} re f`);
 const txt=(v,x,y,size=9,bold=false,c='0.08 0.15 0.22')=>cmds.push(`BT /${bold?'F2':'F1'} ${size} Tf ${c} rg 1 0 0 1 ${x} ${H-y} Tm (${enc(v)}) Tj ET`);
 const heads=['#','Equip / grup','Coef.','GF/GC','PJ','PG','PE','PP','PTS','GF','GC','DG'];
 const start=()=>{cmds=[];rect(margin,20,total,35,'0.07 0.20 0.30');txt('ZONAOK | RÀNQUING - '+result.competition,margin+10,42,15,true,'1 0.83 0.45');txt(`${result.rows.length} equips | ${result.groups.length} grups | Dades FECAPA: ${stamp}`,margin,69,9);txt(result.prefRule?'Temporada '+currentSeason+' | '+(result.prefRule.confirmed?'Normativa confirmada':'PROVISIONAL: normativa anterior '+result.prefRule.reference+'; circulars actuals no localitzades.'):'Rànquing no oficial. Cobertura segons l’última importació; pot ser parcial.',margin,82,8);rect(margin,90,total,18,'0.13 0.29 0.40');let x=margin;heads.forEach((v,i)=>{txt(v,x+4,102,8,true,'1 1 1');x+=widths[i]});y=108;};
 const finish=()=>{txt(result.prefRule?'Preferent provisional: daurat (primers), blau (segons), granat (resta fins al tall).':'Daurat fosc: primers  |  Blau: segons  |  Granat: 4 millors tercers  |  Ordre: posició, PTS/PJ i GF/GC',margin,568,8);txt('Pàgina '+(pages.length+1),W-90,568,8);pages.push(cmds.join('\n')+'\n');};
 start();
 result.rows.forEach((r,i)=>{const team=wrap(r.team,34),group=wrap(r.group+(r.position==null?'':' · '+r.position+'è'),43),h=Math.max(24,team.length*10+group.length*9+5);if(y+h>550){finish();start();}
 const color=r.tier==='first'?'0.235 0.220 0.180':r.tier==='second'?'0.125 0.224 0.294':r.tier==='third'?'0.220 0.188 0.263':i%2?'0.93 0.96 0.98':'1 1 1',ink=r.tier==='first'?'0.953 0.898 0.776':r.tier==='second'?'0.890 0.929 0.961':r.tier==='third'?'0.933 0.890 0.929':'0.08 0.15 0.22';rect(margin,y,total,h,color);if(r.favorite)rect(margin,y,3,h,'0.80 0.55 0.10');
 const vals=[r.rank==null?'-':String(r.rank),'',fmt(r.coef,3),fmt(r.goalCoef,3),fmt(r.pj),fmt(r.pg),fmt(r.pe),fmt(r.pp),fmt(r.pts),fmt(r.gf),fmt(r.gc),fmt(r.dg)];let x=margin;vals.forEach((v,j)=>{if(j===1){team.forEach((line,k)=>txt(line,x+4,y+10+k*10,8.5,!!r.tier||r.favorite,ink));group.forEach((line,k)=>txt(line,x+4,y+10+team.length*10+k*9,7,false,ink));}else txt(v,x+4,y+12,8,!!r.tier||r.favorite,ink);x+=widths[j]});y+=h;});
 finish();
 const objs=['','<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const kids=[];pages.forEach(stream=>{const id=objs.length;kids.push(id+' 0 R');objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id+1} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);});objs[2]=`<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`;
 let pdf='%PDF-1.4\n',offsets=[0];for(let i=1;i<objs.length;i++){offsets[i]=pdf.length;pdf+=`${i} 0 obj\n${objs[i]}\nendobj\n`;}const xref=pdf.length;pdf+=`xref\n0 ${objs.length}\n0000000000 65535 f \n`+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return pdf;
}
  function openFavoriteRanking(league,fav,loadedData){
 if(window.ZonaOKRankingDialog?.open)window.ZonaOKRankingDialog.close();
 if(!document.getElementById('zok-ranking-style')){
 const style=document.createElement('style');style.id='zok-ranking-style';style.textContent=`.zok-ranking-dialog{--zok-rank-safe-top:max(60px,calc(env(safe-area-inset-top,0px) + 14px));--zok-rank-safe-bottom:max(24px,calc(env(safe-area-inset-bottom,0px) + 10px));position:fixed;inset:var(--zok-rank-safe-top) 0 var(--zok-rank-safe-bottom);margin:auto;width:min(96vw,1000px);max-width:96vw;height:min(950px,calc(100vh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom)));height:min(950px,calc(100dvh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom)));max-height:calc(100vh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom));max-height:calc(100dvh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom));box-sizing:border-box;padding:0;overflow:hidden;border:1px solid #52738a;border-radius:16px;background:#0c263c;color:#ecf5ff;box-shadow:0 20px 70px #000a;color-scheme:dark;font:inherit}
.zok-ranking-dialog[open]{display:flex;flex-direction:column}
.zok-ranking-dialog::backdrop{background:#03172bd9}
.zok-ranking-head{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:#12344d;border-bottom:1px solid #52738a}
.zok-ranking-head strong{color:#fbc252;font-size:clamp(14px,4.2vw,19px);line-height:1.2;min-width:0}
.zok-ranking-head button{flex:0 0 34px;min-width:34px;height:36px;border:1px solid #7597b0;border-radius:9px;background:#183d5b;color:#fff;font-size:24px;line-height:1;padding:0;display:grid;place-items:center;cursor:pointer}
.zok-ranking-head strong{flex:1}.zok-ranking-head .zok-ranking-pdf{flex:0 0 auto;min-width:48px;padding:0 7px;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:4px}.zok-ranking-head .zok-ranking-pdf:disabled{opacity:.45;cursor:default}
.zok-ranking-head button:focus-visible{outline:2px solid #fbc252;outline-offset:2px}
.zok-ranking-meta{flex:none;margin:9px 10px 8px;padding:9px 10px;border:1px solid #45627a;border-radius:11px;background:#173950;font-size:12px;line-height:1.4;color:#ecf5ff}
.zok-ranking-meta strong{display:block;color:#fbc252;font-size:14px;margin-bottom:3px}
.zok-ranking-meta .zok-ranking-selected{font-weight:750;color:#ffe1a1}
.zok-ranking-meta .zok-ranking-source{color:#b9cddd;font-size:10px;line-height:1.35;margin-top:4px}
.zok-ranking-scroll{flex:1;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;margin:0 8px;border:1px solid #45627a;border-radius:10px;scrollbar-width:thin;scrollbar-color:#52738a #0c263c}
.zok-ranking-table{--rank-width:33px;width:100%;border-collapse:separate;border-spacing:0;font-size:12px;white-space:nowrap;color:#ecf5ff;font-variant-numeric:tabular-nums}
.zok-ranking-table th,.zok-ranking-table td{box-sizing:border-box;padding:7px 7px;border-bottom:1px solid #34536d;text-align:right;background:#102d45}
.zok-ranking-table tbody tr:nth-child(even) td{background:#14364e}
.zok-ranking-table th{position:sticky;top:0;background:#214966;color:#d6e7f3;font-size:11px;font-weight:750;z-index:3;border-bottom:1px solid #52738a}
.zok-ranking-table th:first-child,.zok-ranking-table td:first-child{position:sticky;left:0;width:var(--rank-width);min-width:var(--rank-width);max-width:var(--rank-width);text-align:center;z-index:1}
.zok-ranking-table th:nth-child(2),.zok-ranking-table td:nth-child(2){text-align:left;min-width:124px;width:160px;max-width:180px;white-space:normal;overflow-wrap:anywhere;position:sticky;left:var(--rank-width);z-index:1;box-shadow:2px 0 0 #52738a55}
.zok-ranking-table th:first-child,.zok-ranking-table th:nth-child(2){z-index:4;background:#214966}
.zok-ranking-table td:nth-child(3){color:#fbc252;font-weight:750}
.zok-ranking-table tbody tr.zok-ranking-first td{background:#3c382e;color:#f3e5c6;border-bottom-color:#555044;font-weight:800}
.zok-ranking-table tbody tr.zok-ranking-second td{background:#20394b;color:#e3edf5;border-bottom-color:#3c5262;font-weight:800}
.zok-ranking-table tbody tr.zok-ranking-third td{background:#383043;color:#eee3ed;border-bottom-color:#51465c;font-weight:800}
.zok-ranking-table tr.zok-ranking-favorite td{font-weight:850}
.zok-ranking-table tr.zok-ranking-favorite td:first-child{box-shadow:inset 4px 0 #fbc252}
.zok-ranking-team-link{display:block;appearance:none;-webkit-appearance:none;width:100%;border:0;background:none;color:inherit;padding:0;margin:0;font:inherit;font-weight:inherit;text-align:left;text-decoration:underline;text-underline-offset:2px;white-space:normal;overflow-wrap:anywhere;cursor:pointer}.zok-ranking-team-link:focus-visible{outline:2px solid currentColor;outline-offset:2px;border-radius:3px}
.zok-ranking-group{display:block;color:#9fbed2;font-size:10px;line-height:1.25;margin-top:2px;font-weight:500}
.zok-ranking-table tr.zok-ranking-first .zok-ranking-group,.zok-ranking-table tr.zok-ranking-second .zok-ranking-group,.zok-ranking-table tr.zok-ranking-third .zok-ranking-group{color:inherit;opacity:.85}
.zok-ranking-foot{flex:none;padding:9px 12px 10px;background:#0c263c;color:#b9cddd;font-size:10px;line-height:1.4}
@media(min-width:701px) and (min-height:501px){.zok-ranking-dialog{--zok-rank-safe-top:max(24px,calc(env(safe-area-inset-top,0px) + 12px));--zok-rank-safe-bottom:max(24px,env(safe-area-inset-bottom,0px))}}
@media(max-height:500px) and (orientation:landscape){.zok-ranking-dialog{--zok-rank-safe-top:max(18px,calc(env(safe-area-inset-top,0px) + 10px));--zok-rank-safe-bottom:max(12px,env(safe-area-inset-bottom,0px))}.zok-ranking-head{padding:5px 9px}.zok-ranking-meta{margin:4px 8px;padding:4px 8px}.zok-ranking-foot{padding:4px 8px}}
@media(max-width:480px){.zok-ranking-head{padding:6px 9px}.zok-ranking-meta{margin:5px 8px;padding:6px 8px}.zok-ranking-foot{padding:6px 9px}.zok-ranking-table{--rank-width:29px;font-size:11px}.zok-ranking-table th,.zok-ranking-table td{padding:6px 5px}.zok-ranking-table th:nth-child(2),.zok-ranking-table td:nth-child(2){min-width:108px;width:115px;max-width:135px}.zok-ranking-group{font-size:9px}.zok-ranking-scroll{margin:0 6px}}
.zok-pref-tabs{display:flex;flex:none;gap:5px;margin:0 10px 8px}
.zok-pref-tabs button{flex:1;min-width:0;padding:8px 3px;border:1px solid #52738a;border-radius:8px;background:#173950;color:#d9e8f4;font:inherit;font-size:clamp(10px,2.7vw,13px);font-weight:750;cursor:pointer}
.zok-pref-tabs button.active{background:#fbc252;color:#142c40;border-color:#fbc252}
.zok-pref-warning{flex:none;margin:0 10px 8px;padding:7px 9px;border:1px solid #94743b;border-radius:8px;background:#3c382e;color:#ffe1a1;font-size:11px;line-height:1.35}.zok-pref-panel{padding:9px;box-sizing:border-box;font-size:12px;line-height:1.4}
.zok-phase-title{margin:12px 0 8px!important;color:#fbc252}.zok-phase-box{border:1px solid #45627a;border-radius:10px;background:#102d45;margin:8px 0;overflow:hidden}.zok-phase-box>summary{padding:10px 12px;color:#fbc252;font-weight:800;cursor:pointer;background:#173950;overflow-wrap:anywhere}.zok-phase-body{padding:9px}.zok-phase-box[open]>summary{border-bottom:1px solid #45627a}.zok-pref-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.zok-pref-card{min-width:0;border:1px solid #45627a;border-radius:10px;background:#173950;padding:10px;margin-bottom:8px}
.zok-pref-card h3,.zok-pref-panel>h3{margin:0 0 7px;color:#fbc252;font-size:14px}
.zok-pref-note{color:#c4d9e8;font-size:11px;margin:0 0 9px}
.zok-pref-difficulty{font-size:11px;font-weight:700;color:#e9cf96}
.zok-pref-bar{height:7px;background:#0c263c;border-radius:8px;overflow:hidden;margin:5px 0 7px}
.zok-pref-bar>div{height:100%;background:#c9a452;border-radius:8px}
.zok-pref-team{display:flex;align-items:center;justify-content:space-between;gap:7px;border-top:1px solid #45627a;padding:7px 3px}
.zok-pref-team>div{min-width:0;overflow-wrap:anywhere}
.zok-pref-team small{display:block;color:#a8c6da;font-size:10px}
.zok-pref-team strong{font-size:12px}.zok-pref-coef{font-weight:800;font-variant-numeric:tabular-nums;flex:none}
.zok-pref-favorite{background:#fbc25222;border-left:3px solid #fbc252;color:#fbc252}
.zok-pref-doc{display:block;color:#fbc252;padding:8px 3px;overflow-wrap:anywhere}
.zok-pref-search{display:block;margin:4px 0 8px;padding:10px 12px;border:1px solid #fbc252;border-radius:8px;background:#fbc252;color:#142c40;text-align:center;text-decoration:none;font-weight:800}.zok-pref-search:focus-visible{outline:2px solid #fff;outline-offset:2px}
@media(max-width:600px){.zok-pref-grid{grid-template-columns:1fr}}
`;document.head.append(style);
 }
 const d=el('dialog','zok-ranking-dialog'),head=el('div','zok-ranking-head'),title=setRankingLabel(el('strong'),'RÀNQUING',20),close=el('button','','×'),pdfButton=el('button','zok-ranking-pdf','↓ PDF'),meta=el('div','zok-ranking-meta','Carregant classificacions FECAPA…'),scroll=el('div','zok-ranking-scroll'),foot=el('div','zok-ranking-foot','Rànquing ZonaOK (no oficial). Posició al grup, després PTS/PJ · desempat GF/GC. Daurat fosc: primers · blau: segons · granat: 4 millors tercers.');
 d.setAttribute('aria-label','Rànquing de la competició');close.type='button';close.setAttribute('aria-label','Tancar');close.addEventListener('click',()=>d.close());pdfButton.type='button';pdfButton.disabled=true;pdfButton.setAttribute('aria-label','Descarregar el rànquing en PDF');head.append(title,pdfButton,close);d.append(head,meta,scroll,foot);document.body.append(d);window.ZonaOKRankingDialog=d;d.addEventListener('close',()=>{d.remove();if(window.ZonaOKRankingDialog===d)window.ZonaOKRankingDialog=null});d.showModal();
 const url=new URL('zonaok-classificacions.json',document.baseURI);url.searchParams.set('v',String(Date.now()));
 (loadedData?Promise.resolve(loadedData):fetch(url,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('No s’han pogut carregar les classificacions.');return r.json()})).then(data=>{
  if(!d.isConnected)return;
  const result=buildFavoriteRanking(data,league,fav),favorite=result.rows.find(r=>r.favorite),dt=new Date(result.capturedAt),stamp=Number.isNaN(dt.getTime())?'—':dt.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'});
  setRankingLabel(title,'RÀNQUING · '+result.competition,20);
  if(result.prefRule)foot.textContent='Preferent provisional · '+result.prefRule.places+' places · Daurat: primers · blau: segons · granat: resta de classificats. Ordre: posició, PTS/PJ, GF/GC · Referència '+result.prefRule.reference+'.'+(result.boundaryTie?' Empat exacte al tall.':'');
  window.ZonaOKFederacions?.markFederation(d,loadedData?.source==='HE'?'HE':{id:fav.groupId,name:result.competition},title);
  meta.replaceChildren(el('strong','',result.rows.length+' equips · '+result.groups.length+' grups importats'),el('div','zok-ranking-selected',favorite?(favorite.team+' · '+(favorite.rank===null?'sense posició':favorite.rank+'a posició')):fav.groupId?'Grup consultat: '+fav.category:'Equip favorit no identificat exactament.'),el('div','zok-ranking-source','Dades '+(window.ZonaOKFederacions?.federationCode(loadedData?.source==='HE'?'HE':{id:fav.groupId,name:result.competition})||'HC')+': '+stamp+' · Cobertura segons l’última importació; pot ser parcial.'));
  const table=el('table','zok-ranking-table'),thead=el('thead'),header=el('tr'),body=el('tbody');
  ['#','Equip / grup','Coef.','GF/GC','PJ','PG','PE','PP','PTS','GF','GC','DG'].forEach(v=>{const th=el('th','',v);th.scope='col';header.append(th)});thead.append(header);
  const fmt=(v,digits=0)=>v===null?'—':v===Infinity?'∞':v.toLocaleString('ca-ES',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  result.rows.forEach(r=>{const tr=el('tr');window.ZonaOKFederacions?.markFederation(tr,data.competitions?.[r.groupId]||{id:r.groupId,name:r.group},null,false);if(r.tier)tr.classList.add('zok-ranking-'+r.tier);if(r.favorite)tr.classList.add('zok-ranking-favorite');tr.append(el('td','',r.rank===null?'—':String(r.rank)));const name=el('td'),hasHistory=typeof window.ZonaOKOpenRankingTeamHistory==='function',teamButton=el(hasHistory?'button':'span',hasHistory?'zok-ranking-team-link':'',r.team);if(hasHistory){teamButton.type='button';teamButton.setAttribute('aria-label','Veure els partits de '+r.team+' · '+r.group);teamButton.addEventListener('click',()=>{const g=data.competitions?.[r.groupId],row=g?.standings?.find(x=>x.team===r.team);if(g&&row)window.ZonaOKOpenRankingTeamHistory?.({id:r.groupId,name:g.name,competition:g.competition,category:g.category,rows:g.standings},row);});}const groupLabel=el('span','zok-ranking-group',r.group+(r.position===null?'':' · '+r.position+'è'));name.append(teamButton,groupLabel);tr.append(name);[fmt(r.coef,3),fmt(r.goalCoef,3),fmt(r.pj),fmt(r.pg),fmt(r.pe),fmt(r.pp),fmt(r.pts),fmt(r.gf),fmt(r.gc),fmt(r.dg)].forEach(v=>tr.append(el('td','',v)));body.append(tr)});
  table.append(thead,body);scroll.replaceChildren(table);
  if(result.prefRule)meta.append(el('div','zok-ranking-source','Temporada '+currentSeason+' · PRONÒSTIC PROVISIONAL (fase següent no confirmada)'));
  if(loadedData?.source!=='HE'&&data?.source!=='HE'&&result.prefRule)mountPreferentTabs(d,scroll,foot,pdfButton,result,fmt);
  pdfButton.disabled=false;pdfButton.addEventListener('click',()=>{try{const blob=new Blob([zonaokRankingPdf(result,stamp)],{type:'application/pdf'}),href=URL.createObjectURL(blob),link=document.createElement('a');link.href=href;link.download='ZonaOK-ranking-'+String(result.competition).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')+'.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);}catch(e){alert('No s’ha pogut generar el PDF del rànquing.');}});
 }).catch(e=>{if(d.isConnected)meta.textContent=e.message||'Error en carregar el rànquing.'});
}
  window.ZonaOKOpenTeamRanking=openFavoriteRanking;
  window.ZonaOKOpenCompetitionRanking=(entry,data)=>openFavoriteRanking(String(entry.leagueId||entry.id).split(':')[0],{groupId:String(entry.id),category:entry.name,team:entry.team||''},data);

})();
