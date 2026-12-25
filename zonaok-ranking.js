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
  const circular08='https://www.fcpatinatge.cat/wp-content/uploads/2026/12/Circular08_XVII_Copa-Generalitat-1.pdf';
 const circular09='https://www.fcpatinatge.cat/wp-content/uploads/2026/12/Circular09_Lliga_Nacional_Alevi_2027.pdf';
 const seasonRules='https://www.fcpatinatge.cat/wp-content/uploads/2026/09/ESPECIFICACIONS-BASES-26-27-2.pdf';
 function officialRuleLink(parent,url,label){
  const a=el('a','zok-pref-doc',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
 }
 function copaGeneralitatCandidates(rows){
  // Do not substitute second-half standings for a mid-season qualification.
  const sorted=rows.slice().sort((a,b)=>a.position-b.position);
  if(sorted.length!==16||new Set(sorted.map(r=>r.team)).size!==16||sorted.some((r,i)=>r.position!==i+1||!Number.isInteger(r.pj)||r.pj<1||r.pj>15))return [];
  return sorted.slice(0,4);
 }
 function nationalYouthSlotCount(result){
  const id=String(result.league||'');
  return ['4789','4790','4791'].includes(id)?4:['4804','4805'].includes(id)?2:0;
 }
 function appendNationalYouthCircular(panel,result,normative=false){
  const count=nationalYouthSlotCount(result);if(!count)return;
  const category=count===4?'Aleví mixt':'FEM13';
  const box=phaseBox(panel,'Lliga Nacional '+category+' · '+count+' places','Circular 09 (21/12/2026). Torneig classificatori voluntari, independent de la lliga catalana. Dret d’inscripció segons la participació a les fases finals del Campionat de Catalunya o Copa Elit 2025/26.');
  box.append(el('div','zok-pref-note','Sorteig sense caps de sèrie (previst 24/12). Fins a dues eliminatòries d’anada i tornada: 27–31/12 i 3–10/01. Les places i l’ordre es decideixen pel sorteig i els resultats; no per la classificació OR o Plata actual.'));
  box.parentElement.dataset.zokKeepForecast='1';
  if(!normative)for(let i=1;i<=count;i++)box.append(el('div','zok-pref-team','Plaça '+i+' · pendent de confirmar amb el quadre i els resultats oficials'));
  box.append(el('div','zok-pref-note','Lliga Nacional: 12–14/02 i 26–28/03/2027. Comunicació dels representants abans del 15/01.'));
  officialRuleLink(box,circular09,'Circular 09 · 21/12/2026 ↗');
  const es=phaseBox(panel,'Campionat d’Espanya '+category+' · 2 places','Accedeixen els dos millors de la classificació final del Campionat de Catalunya que siguin elegibles. Els classificats a la Lliga Nacional no hi poden participar, però mantenen el dret al Campionat de Catalunya.');
  es.parentElement.dataset.zokKeepForecast='1';
  if(!normative)for(let i=1;i<=2;i++)es.append(el('div','zok-pref-team','Plaça '+i+' · pendent del Campionat de Catalunya i de l’elegibilitat'));
  officialRuleLink(es,circular09,'Circular 09 · apartat 9 ↗');
 }
 function otherRule(league){
  const id=String(league),name={'4788':'Infantil Bronze','4791':'Aleví Bronze','4808':'MiniFem'}[id];
  return name?{league:id,section:name,reference:'2026/2027',confirmed:id==='4808',checkedOn:'25/12/2026'}:null;
 }
 function renderOtherForecast(panel,result,fmt,data){
  const rule=result.otherRule;
  panel.replaceChildren(el('h3','','PRONÒSTIC · '+rule.section+' · '+currentSeason));
  let rows=result.rows, title=rule.section;
  if(rule.league==='4808'){
   const second=Object.entries(data?.competitions||{}).find(([id,g])=>String(g.leagueId)==='4808'&&/2ª FASE/i.test(g.name)&&Array.isArray(g.standings)&&g.standings.length);
   if(second){
    const [id,g]=second;rows=buildFavoriteRanking(data,'4808',{groupId:id,category:g.name,team:result.rows.find(r=>r.favorite)?.team||''}).rows;
    title='MiniFem · segona fase';
   }
   panel.append(el('div','zok-pref-note','Les bases (3.2.10) preveuen dos grups de cinc a la primera fase i deixen el format posterior a decisió del Comitè després de la Festa MiniFem. Es mostra la fase que consta a FECAPA, no una distribució simulada.'));
  }else panel.append(el('div','zok-pref-note','Normativa específica de la fase següent no localitzada per a 2026/27. No s’apliquen les regles d’OR o Plata a Bronze.'));
  const seen=new Set(),distinct=rows.filter(r=>{const key=data?.competitions?.[r.groupId]?.standings?.find(x=>x.team===r.team)?.teamId||r.team;if(seen.has(key))return false;seen.add(key);return true;});
  const ranked=distinct.filter(r=>Number.isInteger(r.position)&&r.pj>0&&Number.isFinite(r.coef));
  const box=phaseBox(panel,title+' · '+ranked.length+' equips amb resultats','Ordre actual de la classificació importada. No s’assignen places de cap fase posterior.');
  if(rule.league==='4808')box.parentElement.dataset.zokKeepForecast='1';
  ranked.forEach(r=>forecastTeam(box,r,fmt,r.group+' · '+r.position+'a posició actual'));
  const pending=distinct.filter(r=>!ranked.includes(r));if(pending.length){const b=phaseBox(panel,'Equips pendents · '+pending.length,'Sense classificació vàlida.');if(rule.league==='4808')b.parentElement.dataset.zokKeepForecast='1';pending.forEach(r=>forecastTeam(b,r,fmt,'Sense partits o posició vàlida'));}
 }
 function renderOtherNormativa(panel,result){
  const r=result.otherRule;
  panel.replaceChildren(el('h3','','NORMATIVA · '+r.section+' · '+currentSeason));
  if(r.league==='4808'){
   phaseBox(panel,'Primera fase','Especificacions 3.2.10: dos grups de cinc equips per proximitat, a una volta.');
   phaseBox(panel,'Segona fase','El Comitè decideix el format després de la Festa MiniFem segons els inscrits. No s’infereixen places finals.');
  }else phaseBox(panel,'Fase següent · pendent','Les especificacions 2026/27 no concreten la destinació dels equips Bronze. Només es mostra l’ordre actual.');
  officialRuleLink(panel,seasonRules,'Especificacions de les bases 2026/27 ↗');
 }
 function seniorRule(league,groups){
 const cfg={'4774':['Nacional Catalana masculina','2.4',5,[16]],'4775':['Nacional Catalana femenina','2.10',12,[16]],'4776':['Primera Catalana masculina','2.5',9,[18,18]],'4778':['Primera Catalana femenina','2.11',15,[13,13]],'4779':['Segona Catalana masculina','2.6',10,[14,14,14,14]],'4780':['Segona Catalana femenina','2.12',16,[12,13]],'4781':['Tercera Catalana masculina','2.7',11,[13,13,13,13,16,16]]};
 const c=cfg[String(league)];
 return c&&groups.map(g=>g.standings.length).sort((a,b)=>a-b).join(',')===c[3].join(',')?{league:String(league),section:c[0],article:c[1],page:c[2],reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026'}:null;
}
function seniorGroups(data,league){
 return Object.entries(data?.competitions||{}).filter(([id,g])=>String(g.leagueId)===String(league)&&Array.isArray(g.standings)&&g.standings.length&&g.name!=='CLASSIFICACIÓ GENERAL').map(([id,g])=>({name:g.name,rows:g.standings.map(r=>({team:r.team,group:g.name,groupId:id,position:Number(r.pos??r.position),pj:Number(r.played??r.stats?.PJ),clubId:String(r.teamLogo||'').match(/\/(\d+)(?:_\d+)?\.[a-z]+$/i)?.[1]||null,coef:Number(r.played)>0?Number(r.points)/Number(r.played):null,goalCoef:Number(r.ga)>0?Number(r.gf)/Number(r.ga):Number(r.gf)>0?Infinity:null})).sort((a,b)=>a.position-b.position)})).sort((a,b)=>a.name.localeCompare(b.name,'ca'));
}
function seniorAffiliate(a,b){
 return !!a&&!!b&&(a===b||[['328','330'],['474','290'],['334','638'],['308','312'],['246','253'],['339','335'],['319','317']].some(p=>p.includes(a)&&p.includes(b)));
}
function seniorSimulation(result,data){
 const id=result.seniorRule.league,gs=seniorGroups(data,id);
 if(!gs.length||gs.some(g=>g.rows.some((r,i)=>r.position!==i+1)))return null;
 const upperId={'4776':'4774','4778':'4775','4779':'4776','4780':'4778','4781':'4779'}[id],upper=upperId?seniorGroups(data,upperId):[];
 const match=r=>upper.flatMap(g=>g.rows).find(u=>seniorAffiliate(r.clubId,u.clubId));
 const at=(g,p)=>g.rows[p-1],top=n=>gs.flatMap(g=>g.rows.slice(0,n)),bottom=n=>gs.flatMap(g=>g.rows.slice(-n));
 const entry=(r,play=false)=>({r,status:match(r)?(play?'Coincidència de club/afiliat amb ':'Condicionat a la situació de ')+match(r).team+' a la categoria superior':!r.clubId?'Identitat del club pendent':'Candidat segons la taula actual'});
 const order=(a,b)=>a.position-b.position||(b.coef??-1)-(a.coef??-1)||(a.goalCoef===b.goalCoef?0:(b.goalCoef??-1)-(a.goalCoef??-1))||a.team.localeCompare(b.team,'ca');
 if(['4774','4775'].includes(id))return {gs,champion:at(gs[0],1),asc:top(4),reserves:gs[0].rows.slice(4),down:id==='4774'?bottom(2):[],playdown:id==='4774'?[[at(gs[0],13),at(gs[0],14)]]:[[at(gs[0],13),at(gs[0],16)],[at(gs[0],14),at(gs[0],15)]]};
 if(id==='4781'){
  const leaders=gs.map(g=>g.rows[0]),eligible=[],conditional=[];
  leaders.forEach((r,i)=>{const u=match(r);if(i<2&&r.clubId&&!u)eligible.push(r);else conditional.push({r,status:u?'Només si '+u.team+' puja directament a Primera (ara '+u.position+'a posició)':'Cal verificar el vincle i l’elegibilitat'});});
  const pool=gs.slice(0,2).flatMap(g=>g.rows.slice(1)).sort(order);
  return {gs,eligible,conditional,candidates:pool.map(r=>entry(r))};
 }
 const direct=top(id==='4779'?3:1).map(r=>entry(r));
 const desc=id==='4776'?bottom(3):id==='4778'?bottom(1):id==='4779'?bottom(2):[];
 if(id==='4779'){
  const pool=gs.flatMap(g=>g.rows.slice(3)).sort(order),initial=pool.filter(r=>r.position===4),eligible=initial.filter(r=>r.clubId&&!match(r));
  return {gs,direct,desc,eligible,excluded:initial.filter(r=>!eligible.includes(r)).map(r=>entry(r,true)),alternates:pool.filter(r=>r.position>4&&r.clubId&&!match(r)).slice(0,8),needs:4-eligible.length};
 }
 const n=id==='4776'?4:2;
 const eligible=gs.map(g=>g.rows.slice(1).filter(r=>r.clubId&&!match(r)).slice(0,n));
 const excluded=gs.flatMap(g=>g.rows.slice(1,n+1)).filter(r=>!r.clubId||match(r)).map(r=>entry(r,true));
 const [a,b]=eligible;
 const pairs=a.length===n&&b.length===n?(n===4?[[a[0],b[3]],[a[1],b[2]],[b[0],a[3]],[b[1],a[2]]]:[[a[1],b[0]],[b[1],a[0]]]):[];
 return {gs,direct,desc,eligible,excluded,pairs,second:id==='4780'?top(2).filter(r=>r.position===2).map(r=>entry(r)):[],argent:id==='4776'?gs.flatMap(g=>g.rows.slice(1)).sort(order).map(r=>entry(r)):null};
}
function renderSeniorForecast(panel,result,fmt,data){
 const r=result.seniorRule,p=seniorSimulation(result,data),id=r.league;
 panel.replaceChildren(el('h3','','PRONÒSTIC SÈNIOR · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Escenari sense descensos catalans addicionals de categories estatals. Cap eliminatòria té guanyador assignat. Les coincidències de club es comproven per escut FECAPA i afiliacions identificades; la inscripció inicial i els vincles no identificats s’han de confirmar.'));
 if(!p){panel.append(el('div','zok-pref-note','Classificacions incompletes.'));return;}
 const showSenior=(parent,t,note='')=>{
   if(!(t.pj>0)){
    forecastTeam(parent,t,fmt,t.group+' · Sense partits disputats: plaça pendent de confirmar');
   }else forecastTeam(parent,t,fmt,t.group+' · '+t.position+'a posició'+(note?' · '+note:''));
  };
  const box=(title,note,rows)=>{const b=phaseBox(panel,title,note);for(const x of rows){showSenior(b,x.r||x,x.status||'');}return b;};
 const pairs=(title,note,ps)=>{const b=phaseBox(panel,title,note);for(const [i,rs] of ps.entries()){const c=el('section','zok-pref-card');c.append(el('h3','','Eliminatòria '+(i+1)));rs.forEach(t=>showSenior(c,t));b.append(c);}return b;};
 if(p.gs.some(g=>g.rows.some(t=>!(t.pj>0))))panel.append(el('div','zok-pref-note','Equips sense partits disputats: les seves posicions de taula no confirmen cap plaça. Els talls que els afecten queden pendents.'));
 panel.append(el('h3','zok-phase-title','ASCENSOS I TÍTOLS'));
 if(['4774','4775'].includes(id)){
  box('Campió de lliga · 1 candidat','Primera posició al final de lliga regular.',[p.champion]);
  box('Playoff d’ascens · 4 places','Quatre millors elegibles sense equip del club o afiliat a '+(id==='4774'?'OK Liga Plata':'OK Liga femenina')+' a inici de curs. Llista per posició actual; elegibilitat estatal no verificada.',p.asc);
  pairs('Semifinals orientatives','1r–4t i 2n–3r entre elegibles; millor de tres. Els guanyadors disputen una plaça d’ascens.',[[p.asc[0],p.asc[3]],[p.asc[1],p.asc[2]]]);
  box('Possibles substituts','Ordre actual, pendent de verificar elegibilitat.',p.reserves);
  const copa=copaGeneralitatCandidates(p.gs[0].rows);
   const cupNote='Circular 08 · 6–7/02/2027. Compten els quatre primers en tancar la primera volta, independentment de l’elegibilitat per a l’ascens. '+(id==='4775'?'La campiona participa a la Copa de la Princesa. ':'')+'Seu pendent de confirmació.';
   if(copa.length){
    const cup=pairs('Copa Generalitat · 4 candidats provisionals',cupNote+' Taula actual, no confirmació oficial.',[[copa[0],copa[3]],[copa[1],copa[2]]]);
    officialRuleLink(cup,circular08,'Circular 08 · 11/12/2026 ↗');
   }else{
    const cup=phaseBox(panel,'Copa Generalitat · 4 places pendents',cupNote+' Cal recuperar la classificació oficial al tancament de la primera volta; no s’utilitza la taula de la segona volta.');
    cup.parentElement.dataset.zokKeepForecast='1';
    officialRuleLink(cup,circular08,'Circular 08 · 11/12/2026 ↗');
   }
  panel.append(el('h3','zok-phase-title','DESCENSOS'));
  if(p.down.length)box('Descens directe a Nacional Catalana Argent · 2 places','15è i 16è.',p.down);
  pairs('Playout de descens',id==='4774'?'13è–14è; perdedor a Argent.':'13è–16è i 14è–15è; dos perdedors a Primera.',p.playdown);return;
 }
 if(id==='4781'){
  box('Primers de grup · candidats','Primers d’A/B sense coincidència superior detectada.',p.eligible);
  box('Primers de grup · condicionats','Els de C–F només poden pujar si el seu equip de Segona ascendeix directament.',p.conditional);
  box('Grups A i B · candidats per completar 15 places','Ordre de posició. El tall depèn dels ascensos dels primers; empat al tall per posició, eliminatòria a doble partit. No es decideix el guanyador.',p.candidates);return;
 }
 box('Ascens directe · '+p.direct.length+' posicions','Places per posició; coincidències de club superior condicionades a composició 2027/28.',p.direct);
 if(id==='4780')box('Segones posicions · en revisió','El punt 2.12.2 assigna al segon ascens directe i playoff. Mostrem el primer de cada grup com a candidat directe i mantenim el segon condicionat.',p.second);
 if(id==='4779'){
  box('Playoff d’ascens · '+p.eligible.length+' candidats de 4t lloc','Sorteig; dues eliminatòries a doble partit. Guanyadors pugen; perdedors disputen tercera plaça.',p.eligible);
  if(p.needs)box('Possibles substituts · '+p.needs+' places per resoldre','Ordre de posició i coeficient. El text es refereix a tres grups malgrat existir-ne quatre; no es confirma substitut ni sorteig.',p.alternates);
 }else{
  const note=id==='4780'?'Encreuaments orientatius 3r–2n segons el punt 2.12.2, condicionats a aclarir el doble dret dels segons.':'Encreuaments amb substitucions per coincidències de club superior detectades. '+(id==='4776'?'Guanyadors QF1–QF4 i QF2–QF3 per dues places.':'Guanyadors per una plaça.');
  if(p.pairs.length)pairs('Playoff d’ascens · '+p.pairs.length+' encreuaments',note,p.pairs);
  else box('Playoff · candidats pendents de completar',note,p.eligible.flat());
 }
 if(p.excluded.length)box('Equips amb coincidències o identitat pendent','No elegibles segons la coincidència detectada; cal confirmar inscripció inicial i afiliacions.',p.excluded);
 if(p.argent)box('Nacional Catalana Argent · candidats condicionats','Nova categoria 2027/28: 16 clubs diferents dels de Nacional. Descendits de Nacional més millor classificats de Primera que no pugin a Nacional. No es fixa el tall fins a conèixer ascensos i descensos.',p.argent);
 if(p.desc.length){panel.append(el('h3','zok-phase-title','DESCENSOS'));box('Descens directe · '+p.desc.length+' posicions','Escenari base; pot variar per retirades o descensos addicionals.',p.desc);}
}
function renderSeniorNormativa(panel,result){
 const r=result.seniorRule;
 panel.replaceChildren(el('h3','','NORMATIVA · '+r.section+' · '+currentSeason),el('div','zok-pref-note','Especificacions FECAPA 2026/2027 · apartat '+r.article+', pàgina '+r.page+' i següents. Preval qualsevol circular posterior aplicable.'));
 phaseBox(panel,'Escenari i elegibilitat','Sense descensos catalans addicionals de les categories estatals (2.1). La inscripció inicial i les afiliacions poden modificar les places.');
 const rules={
 '4774':[['Lliga regular','Primer campió; 15è i 16è a Argent.'],['Playoff','Quatre elegibles, 1r–4t i 2n–3r; dues rondes al millor de tres.'],['Playout','13è–14è; perdedor a Argent.'],['Copa Generalitat','Quatre primers al final de primera volta.']],
 '4775':[['Lliga regular','Primer campió.'],['Playoff','Quatre elegibles; dues rondes al millor de tres.'],['Playout','13è–16è i 14è–15è; perdedors a Primera.'],['Copa Generalitat','Quatre primers al final de primera volta.']],
 '4776':[['Ascens i descens','Primers de grup a Nacional; 16è–18è a Segona.'],['Playoff','2n–5è elegibles; QF1 2A–5B, QF2 3A–4B, QF3 2B–5A, QF4 3B–4A; guanyadors QF1–QF4 i QF2–QF3 per dues places.'],['Argent 2.4.5','16 clubs diferents dels de Nacional, descendits de Nacional i millor classificats de Primera que no pugin a Nacional; empat al tall senar resolt a partit únic.']],
 '4778':[['Ascens i descens','Primers de grup a Nacional; últims a Segona.'],['Playoff','2n i 3r elegibles; 3A–2B i 3B–2A, guanyadors per una plaça.']],
 '4779':[['Ascens i descens','1r–3r de cada grup a Primera; dos últims a Tercera.'],['Playoff','4ts elegibles; sorteig, dues eliminatòries a doble partit, guanyadors pugen i perdedors disputen una tercera plaça. El text de substitució menciona tres grups en lloc de quatre.']],
 '4780':[['Ascens directe','El punt 2.12.2 diu dos primers de cada grup.'],['Playoff','El mateix punt indica 2n i 3r de cada grup, 3A–2B i 3B–2A. Discrepància: el segon queda condicionat.']],
 '4781':[['15 ascensos','Primers elegibles dels sis grups; resta per ordre de posició d’A i B fins a 15. C–F només si són primers i el seu equip superior puja directament.'],['Playoff','Empat al tall de la mateixa posició: doble partit; tornada segons coeficient.']]
 };
 for(const [t,n] of rules[r.league])phaseBox(panel,t,n);
  if(['4774','4775'].includes(r.league)){
   const box=phaseBox(panel,'Copa Generalitat · Circular 08','6 i 7 de febrer de 2027, seu pendent. Quatre primers al final de la primera volta. Semifinals 1r–4t i 2n–3r; final entre els guanyadors.'+(r.league==='4775'?' La campiona femenina es classifica per a la Copa de la Princesa.':''));
   officialRuleLink(box,circular08,'Circular 08 · 11/12/2026 ↗');
  }
 const a=el('a','zok-pref-doc','Consultar documentació oficial FECAPA ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';panel.append(a);
}
function bcnRule(league,groups,rows){
 const cfg={'4810':['Benjamí OR',[7,7,8,8,8,8]],'4811':['Benjamí Plata',[13,13,13,13,14]],'4812':['Benjamí Bronze',[7,7,7]],'4813':['Prebenjamí OR',[7,7,7]],'4814':['Prebenjamí Plata',[13,14,14,14]],'4815':['Prebenjamí Bronze',[6,7,7,7]],'4816':['PB Iniciació',[6,7,8]]},id=String(league),c=cfg[id];
 return c&&groups.map(g=>g.standings.length).sort((a,b)=>a-b).join(',')===c[1].join(',')&&rows.length===c[1].reduce((a,b)=>a+b,0)?{league:id,section:c[0],reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026'}:null;
}
function bcnRows(data,league,result){
 if(result.bcnRule.league===String(league))return result.rows;
 const entry=Object.entries(data?.competitions||{}).find(([id,g])=>String(g.leagueId)===String(league)&&Array.isArray(g.standings)&&g.standings.length);
 if(!entry)return null;
 const [id,g]=entry,p=buildFavoriteRanking(data,league,{groupId:id,category:g.name,team:''});
 return p.bcnRule?p.rows:null;
}
function bcnOrder(a,b){return a.position-b.position||forecastOrder(a,b)||a.group.localeCompare(b.group,'ca');}
function bcnBalanced(rows,sizes){
 if(rows.length!==sizes.reduce((a,b)=>a+b,0)||rows.some(r=>!Number.isFinite(r.coef)))return null;
 const avg=rs=>rs.reduce((n,r)=>n+r.coef,0)/rs.length,target=avg(rows);
 let seed=9271;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 let best=null,score=Infinity;
 for(let k=0;k<200;k++){
  const gs=sizes.map(()=>[]),orig=sizes.map(()=>new Map()),tier=sizes.map(()=>new Map()),sums=sizes.map(()=>0);
  const sorted=rows.map(r=>({r,t:rand()})).sort((a,b)=>a.r.position-b.r.position||a.t-b.t);
  for(const {r} of sorted){
   const key=r.groupId||r.group;
   const opts=gs.map((g,i)=>({i,t:rand()})).filter(x=>gs[x.i].length<sizes[x.i]);
   opts.sort((a,b)=>(orig[a.i].get(key)||0)-(orig[b.i].get(key)||0)||(tier[a.i].get(r.position)||0)-(tier[b.i].get(r.position)||0)||gs[a.i].length/sizes[a.i]-gs[b.i].length/sizes[b.i]||((sums[a.i]+r.coef)/(gs[a.i].length+1))-((sums[b.i]+r.coef)/(gs[b.i].length+1))||a.t-b.t);
   const i=opts[0].i;gs[i].push(r);orig[i].set(key,(orig[i].get(key)||0)+1);tier[i].set(r.position,(tier[i].get(r.position)||0)+1);sums[i]+=r.coef;
  }
  const duplicates=orig.reduce((n,m)=>n+[...m.values()].reduce((a,v)=>a+Math.max(0,v-1),0),0);
  const balance=tier.reduce((n,m)=>n+[...m.values()].reduce((a,v)=>a+Math.max(0,v-1)**2,0),0);
  const v=duplicates*100+balance*2+gs.reduce((n,g)=>n+(avg(g)-target)**2,0);
  if(v<score){score=v;best=gs;}
 }
 return best&&{groups:best.map((rows,i)=>({number:i+1,rows:rows.slice().sort(bcnOrder),mean:avg(rows)}))};
}
function bcnSimulation(result,data){
 const id=result.bcnRule.league,rows=result.rows.slice().sort(bcnOrder);
 if(rows.some(r=>!Number.isInteger(r.position)||!Number.isFinite(r.coef)))return null;
 if(+id<=4812){
  if(id==='4810'){
   const pref=rows.filter(r=>r.position<=4),cup=rows.filter(r=>r.position>4);
   return {buckets:[{name:'Preferent',rows:pref,sizes:[6,6,6,6],note:'Quatre primers de cada grup.'},{name:'Copa BCN OR',rows:cup,sizes:[8,7,7],note:'Equips d’OR no classificats per Preferent.'}]};
  }
  const plata=bcnRows(data,'4811',result),bronze=bcnRows(data,'4812',result);if(!plata||!bronze)return null;
  const cup=plata.filter(r=>r.position<=5);
  const fed=plata.filter(r=>(r.position>=6&&r.position<=11)||(r.position===12&&/\b1$/.test(r.group)));
  const rank=plata.filter(r=>!cup.includes(r)&&!fed.includes(r)).concat(bronze);
  const ranking={name:'Rànquing Plata + Bronze',rows:rank,sizes:[8,8,8,7],note:'Dos darrers de cada grup Plata i tots els de Bronze.'};
  return {buckets:id==='4811'?[{name:'Copa BCN Plata',rows:cup,sizes:[7,6,6,6],note:'Cinc primers de cada grup Plata.'},{name:'Copa FCP',rows:fed,sizes:[8,8,8,7],note:'Posicions 6–11 de cada grup i 12è del grup 1.'},ranking]:[ranking]};
 }
 const sizes={'4813':[7,7,7],'4814':[8,8,8,8,8,8,7],'4815':[7,7,7,6],'4816':[8,7,6]}[id];
 let start=0;const buckets=sizes.map((n,i)=>{const a=rows.slice(start,start+n);start+=n;return {name:'Grup '+(i+1),rows:a,sizes:[n],note:'Distribució per posició d’origen i coeficient en els talls.'};});
 const cuts=[];let k=0;for(const n of sizes.slice(0,-1)){k+=n;const a=rows[k-1],b=rows[k];if(a.position===b.position&&a.coef===b.coef&&a.goalCoef===b.goalCoef)cuts.push(k);}
 return {buckets,formative:true,cuts};
}
function renderBcnForecast(panel,result,fmt,data){
 const p=bcnSimulation(result,data),id=result.bcnRule.league;
 panel.replaceChildren(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Circular TBCN/01/2026-2027. Posicions actuals FECAPA. La composició oficial dels grups es confirmarà quan es publiqui.'));
 if(!p){panel.append(el('div','zok-pref-note','Dades insuficients per simular la fase.'));return;}
 panel.append(el('h3','zok-phase-title','FASE 2 · '+(p.formative?'GRUPS DE NIVELL':'NOVES COMPETICIONS')));
 if(p.formative){
  panel.append(el('div','zok-pref-note','Competició formativa: sense Campionat ni Copes. Es mantenen els nivells d’inscripció i es reagrupen els equips per nivell de joc.'));
  if(id==='4816')panel.append(el('div','zok-pref-note','Nota: la circular enumera tres setens i no esmenta l’equip vuitè. La simulació inclou els dos setens i el vuitè real al darrer grup per conservar els 21 equips.'));
  if(p.cuts.length)panel.append(el('div','zok-pref-note','Empat exacte al tall de grup: ordre visual provisional, pendent de desempat federatiu.'));
  for(const b of p.buckets){const box=phaseBox(panel,b.name+' · '+b.rows.length+' equips',b.note);b.rows.forEach(r=>forecastTeam(box,r,fmt,r.group+' · '+r.position+'a posició'));}
  return;
 }
 const finals=[];
 for(const b of p.buckets){
  const sim=bcnBalanced(b.rows,b.sizes),box=phaseBox(panel,b.name+' · '+b.rows.length+' equips',b.note+' Grups simulats: '+b.sizes.join(' + ')+'. Sorteig no oficial.');
  phaseCards(box,sim,b.rows,b.name.toUpperCase(),fmt);
  if(sim)finals.push({name:b.name,groups:sim.groups.map(g=>({number:g.number,rows:g.rows.slice().sort(forecastOrder)}))});
 }
 const f=finals.filter(x=>x.name!=='Rànquing Plata + Bronze');
 if(!f.length)return;
 panel.append(el('h3','zok-phase-title','FASE 3 · PRONÒSTIC COMPETICIONS FINALS'),el('div','zok-pref-note','Posicions simulades segons coeficients actuals. No es pressuposen guanyadors d’eliminatòries.'));
 const list=(title,note,rs)=>{const b=phaseBox(panel,title,note);rs.forEach(x=>forecastTeam(b,x.r,fmt,x.group+' · '+x.pos+'a posició simulada'));return b;};
 for(const x of f){
  const rank=x.groups.flatMap(g=>g.rows.map((r,i)=>({r,group:x.name+' '+g.number,pos:i+1})));
  if(x.name==='Preferent'){
   list('Campionat de Barcelona · 8 candidats','Primers i segons dels quatre grups Preferent.',rank.filter(r=>r.pos<=2));
   for(let pos=3;pos<=6;pos++)list('Rànquing '+(pos*4-3)+'–'+pos*4+' · 4 equips','Lligueta a una volta.',rank.filter(r=>r.pos===pos));
  }else if(x.name==='Copa FCP'){
   list('Copa Federació · 8 candidats','Primers i segons dels quatre grups Copa FCP.',rank.filter(r=>r.pos<=2));
  }else{
   const sorted=rank.slice().sort((a,b)=>a.pos-b.pos||forecastOrder(a.r,b.r)),cut=sorted.slice(0,8),last=cut[7],next=sorted[8];
   const tied=last&&next&&last.pos===next.pos&&last.r.coef===next.r.coef&&last.r.goalCoef===next.r.goalCoef;
   const note=x.name==='Copa BCN OR'?'Primers i segons dels tres grups OR i dos millors tercers.':'Primers i segons dels quatre grups Plata.';
   const b=list(x.name+' · 8 places a eliminatòries',note+' Els quatre guanyadors de cada itinerari accedeixen a Copa Barcelona.',tied?cut.filter(q=>q.pos<last.pos||q.r.coef!==last.r.coef||q.r.goalCoef!==last.r.goalCoef):cut);
   if(tied){b.append(el('div','zok-pref-note','Empat al tall; places pendents de desempat.'));sorted.filter(q=>q.pos===last.pos&&q.r.coef===last.r.coef&&q.r.goalCoef===last.r.goalCoef).forEach(q=>forecastTeam(b,q.r,fmt,'Candidat empatat'));}
   else{
    const c=phaseBox(b,'Encreuaments provisionals','Ordre invers de coeficient entre els vuit classificats; doble partit. El sorteig/quadre oficial preval.');
    const ordered=cut.slice().sort((a,b)=>forecastOrder(a.r,b.r));
    for(let i=0;i<4;i++){const card=el('section','zok-pref-card');card.append(el('h3','','Eliminatòria '+(i+1)));[ordered[i],ordered[7-i]].forEach(q=>forecastTeam(card,q.r,fmt,q.group+' · '+q.pos+'a posició simulada'));c.append(card);}
   }
  }
 }
}
function renderBcnNormativa(panel,result){
 const id=result.bcnRule.league;
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.bcnRule.section+' · '+currentSeason));
 const rules={
 '4810':[['Fase 1 i 2 (2.1–2.3)','46 equips; quatre primers de cadascun dels sis grups a Preferent (24, quatre grups de sis); 22 restants a Copa BCN OR (tres grups de 7/8).'],['Campionat i rànquing (2.2 i 2.4)','Primers i segons de Preferent al Campionat de Barcelona; tercers, quarts, cinquens i sisens juguen lliguetes per posicions 9–12, 13–16, 17–20 i 21–24.'],['Copa BCN (3.2)','Primers, segons i dos millors tercers dels tres grups OR a eliminatòries a doble partit; quatre guanyadors a Copa Barcelona.']],
 '4811':[['Fase 1 (3.1)','66 equips; cinc primers de cada grup a Copa BCN Plata; 6è–11è més 12è del grup 1 a Copa FCP; dos darrers de cada grup a Rànquing amb Bronze.'],['Copa BCN i FCP (3.2–3.3)','25 equips en quatre grups de Copa BCN Plata: primers i segons a eliminatòries, quatre guanyadors a Copa Barcelona. Copa FCP: 31 equips en quatre grups, primers i segons a Copa Federació.'],['Rànquing (3.4)','31 equips en quatre grups de 7/8.']],
 '4812':[['Fase 1 i 2 (4.1–4.2)','21 equips Bronze més 10 de Plata a Rànquing: quatre grups de 7/8.']],
 '4813':[['Segona fase (1.2)','Grup 1: primers, segons i millor tercer. Grup 2: dos tercers restants, quarts i dos millors cinquens. Grup 3: cinquè restant, sisens i setens.']],
 '4814':[['Segona fase (2.2)','Set grups segons posicions: 1–2, 3–4, 5–6, 7–8, 9–10, 11–12, 13–14 (tres equips en catorzena posició).']],
 '4815':[['Segona fase (3.2)','Grup 1: primers i tres millors segons; grup 2: segon restant, tercers i dos millors quarts; grup 3: dos quarts restants, cinquens i millor sisè (interpretació del tall); grup 4: tres sisens restants i tres setens.']],
 '4816':[['Segona fase (1.2)','Grup 1: primers, segons i dos millors tercers; grup 2: tercer restant, quarts i cinquens; grup 3: sisens i equips restants. Nota: el text enumera tres setens però els grups originals són de 8/7/6. S’inclou el vuitè al grup 3 com a interpretació provisional.']]
 };
 for(const [t,n] of rules[id])phaseBox(panel,t,n);
 if(+id>=4813)phaseBox(panel,'Objectiu formatiu','No es celebra Campionat ni Copes.');
 if(+id<=4812)phaseBox(panel,'Nota de calendari','El punt 3.2 indica una data d’eliminatòries de juny de 2026 dins la temporada 2026/27. Data concreta pendent de confirmació.');
 const a=el('a','zok-pref-doc','Circular TBCN 01/2026-27 · FECAPA ↗');a.title='Circular territorial de Barcelona. Preval qualsevol circular posterior aplicable.';a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';panel.append(a);
}
function tgnRule(league,groups,rows){
 const id=String(league),cfg={'4817':['Benjamí Or',8],'4818':['Benjamí',17],'4819':['Prebenjamí Or',6],'4820':['Prebenjamí Plata',8],'4821':['Prebenjamí Bronze',12]},c=cfg[id];
 return c?{league:id,section:c[0],expected:c[1],confirmed:true,reference:'2026/2027',checkedOn:'07/12/2026'}:null;
}
function tgnProjection(result,data){
 const r=result.tgnRule,seen=new Set(),rows=result.rows.filter(x=>{const key=x.team.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().trim();if(seen.has(key))return false;seen.add(key);return true;});
 if(!rows.some(x=>x.pj>0))return {pending:true,rows};
 const activeOther=new Set(Object.values(data?.competitions||{}).filter(g=>String(g.leagueId)==='4821'&&/TARRAGONA/i.test(g.name)).flatMap(g=>g.standings||[]).filter(x=>Number(x.played??x.stats?.PJ)>0).map(x=>x.team.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().trim()));
 const excluded=r.league==='4820'?rows.filter(x=>!(x.pj>0)&&activeOther.has(x.team.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().trim())):[];
 const eligible=rows.filter(x=>!excluded.includes(x)),ranked=eligible.filter(x=>x.pj>0&&Number.isInteger(x.position)&&Number.isFinite(x.coef)).sort(bcnOrder);
 return {rows,eligible,ranked,excluded,unplayed:eligible.filter(x=>!ranked.includes(x)),complete:rows.length===r.expected};
}
function renderTgnForecast(panel,result,fmt,data){
 const r=result.tgnRule,p=tgnProjection(result,data);
 panel.replaceChildren(el('h3','','PRONÒSTIC · TARRAGONA · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Circular núm. 1/HP Tarragona. Dades de classificació importades de FECAPA.'));
 if(p.pending){panel.append(el('div','zok-pref-note','Pendent d’inici · sense pronòstic fins que hi hagi resultats.'));return;}
 if(!p.complete)panel.append(el('div','zok-pref-note','Discrepància: '+p.rows.length+' equips importats; la circular en preveu '+r.expected+'. No es creen equips ficticis.'));
 if(p.excluded.length)panel.append(el('div','zok-pref-note','Discrepància provisional: '+p.excluded.map(x=>x.team).join(', ')+' consta a Plata sense partits i a Bronze amb partits disputats. No es duplica al pronòstic; pendent de confirmació FECAPA.'));
 if(r.league==='4818'){
  if(!p.complete||p.ranked.length!==17){panel.append(el('div','zok-pref-note','Dades insuficients per repartir els 17 equips sense inventar posicions.'));return;}
  for(const [name,rs,note] of [['Lliga Or',p.ranked.slice(0,8),'Posicions 1–8 de la primera fase. Anada i tornada.'],['Lliga Plata',p.ranked.slice(8),'Posicions 9–17 de la primera fase.']]){const b=phaseBox(panel,name+' · '+rs.length+' equips',note);rs.forEach(x=>forecastTeam(b,x,fmt,x.position+'a posició actual'));}
  phaseBox(panel,'Copa Tarragona Or / Plata','La circular no concreta els criteris de classificació. Pendent de confirmació.');
 }else{
  const b=phaseBox(panel,r.section+' · '+p.ranked.length+' equips amb resultats','Lliga a doble volta. Ordre provisional segons la classificació actual, no una classificació final oficial.');
  p.ranked.forEach(x=>forecastTeam(b,x,fmt,x.position+'a posició actual'));
  if(p.unplayed.length){const u=phaseBox(panel,'Equips pendents d’inici · '+p.unplayed.length,'Sense posició pronosticada fins que disputin partits.');p.unplayed.forEach(x=>forecastTeam(u,x,fmt,'Sense partits disputats'));}
 }
}
function renderTgnNormativa(panel,result){
 const r=result.tgnRule;panel.replaceChildren(el('h3','','NORMATIVA · TARRAGONA · '+currentSeason),el('div','zok-pref-note','Circular núm. 1/HP Tarragona · Benjamí i Prebenjamí 2026–2027.'));
 if(r.league==='4817'||r.league==='4818'){phaseBox(panel,'Primera fase','17 equips, tots contra tots a una volta.');phaseBox(panel,'Segona fase','8 primers a Or (anada i tornada); 9 restants a Plata. Copa Tarragona Or / Plata, criteris no especificats.');}
 else phaseBox(panel,r.section,r.expected+' equips, tots contra tots a doble volta.');
 const a=el('a','zok-pref-doc','Consultar documentació oficial FECAPA ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';panel.append(a);
}
function girRule(league){
 const id=String(league),c={'4822':'Benjamí Or','4823':'Benjamí Plata','4824':'Prebenjamí Or','4825':'Prebenjamí Plata','5027':'Benjamí Lleida F1','4833':'Prebenjamí Or Lleida F1','4834':'Prebenjamí Plata-Bronze F1'}[id],territory=['5027','4833','4834'].includes(id)?'Lleida':'Girona';
 return c?{league:id,section:c,territory,confirmed:false,reference:'2026/2027',checkedOn:'07/12/2026'}:null;
}
function renderGirForecast(panel,result,fmt,data){
 const r=result.girRule,seen=new Set(),rows=result.rows.filter(x=>{const original=data?.competitions?.[x.groupId]?.standings?.find(y=>y.team===x.team);const k=String(original?.teamId||x.team.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().trim());if(seen.has(k))return false;seen.add(k);return true;});
 panel.replaceChildren(el('h3','','PRONÒSTIC · '+r.territory.toUpperCase()+' · '+currentSeason),el('div','zok-pref-note','PROVISIONAL · Ordre orientatiu de la classificació FECAPA actual. Circular territorial 2026/2027 no localitzada; no s’assignen places de la fase següent.'));
 const general=Object.values(data?.competitions||{}).find(g=>String(g.leagueId)===r.league&&/CLASSIFICACIÓ GENERAL/i.test(g.name));
 const activeIds=new Set(result.groups.flatMap(g=>g.standings||[]).map(x=>String(x.teamId||x.team)));
 const missing=(general?.standings||[]).filter(x=>!activeIds.has(String(x.teamId||x.team)));
 if(missing.length){const b=phaseBox(panel,'Discrepància · '+missing.length+' equips només a la taula general','No es pronostiquen fins que constin a la classificació de joc.');missing.forEach(x=>b.append(el('div','zok-pref-team',x.team)));}
 if(!rows.some(x=>x.pj>0)){panel.append(el('div','zok-pref-note','Pendent d’inici · sense pronòstic fins que hi hagi resultats.'));return;}
 for(const g of result.groups){
  const rs=rows.filter(x=>x.group===g.name),ranked=rs.filter(x=>x.pj>0&&Number.isFinite(x.coef)&&Number.isInteger(x.position)).sort(bcnOrder),unplayed=rs.filter(x=>!ranked.includes(x));
  const b=phaseBox(panel,g.name+' · '+ranked.length+' equips amb resultats','Ordre actual de la classificació; no implica classificació oficial a cap nova fase.');
  ranked.forEach(x=>forecastTeam(b,x,fmt,x.position+'a posició actual'));
  unplayed.forEach(x=>forecastTeam(b,x,fmt,'Sense partits disputats · sense pronòstic'));
 }
}
function renderGirNormativa(panel,result){
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.girRule.territory.toUpperCase()+' · '+currentSeason),el('div','zok-pref-note','Circular territorial específica no localitzada. No es pressuposen criteris d’accés a fases finals ni nombre de places.'));
 phaseBox(panel,result.girRule.section,'Grups i equips segons la classificació importada de FECAPA. Pendent de verificar el format oficial de competició.');
 const a=el('a','zok-pref-doc','Consultar documentació oficial FECAPA ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';panel.append(a);
}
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
 const preferredTgn= ['4818','4819','4820','4821'].includes(String(league))&&specific.length===1?specific[0]:null;
 const pendingTgn=String(league)==='4817'&&!byLeague.length?{leagueId:'4817',name:'BENJAMÍ OR TARRAGONA',competition:'BENJAMÍ OR TARRAGONA',standings:[]}:null;
 const preferredGir=['4822','4823','4824','4825','5027','4833','4834'].includes(String(league))&&specific.length&&(direct&&specific.includes(direct)?direct:matching[0]||specific[0]);
 const anchor=preferredGir||preferredTgn||pendingTgn||direct||(matching.length===1?matching[0]:anchors.length===1?anchors[0]:null);
 if(!anchor)throw Error('No s’ha pogut identificar un únic grup de l’equip a les classificacions importades.');
 const familyOf=g=>norm(g.competition||g.name).replace(/^BCN PB INICIACIO \d+$/,'BCN PB INICIACIO');
 const categoryOf=g=>norm(g.category).replace(/^BCN PB INICIACIO \d+$/,'BCN PB INICIACIO');
 const family=familyOf(anchor),groups=String(anchor.leagueId)==='4823'?all.filter(g=>String(g.leagueId)==='4823'&&/^BENJAMI PLATA GIRONA FASE 1 GRUP [ABC]$/.test(norm(g.name))):all.filter(g=>String(g.leagueId)===String(anchor.leagueId)&&familyOf(g)===family&&categoryOf(g)===categoryOf(anchor));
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
 const prefRule=preferentRule(family,anchor.leagueId),additionalPlata=plataRule(family,anchor.leagueId),additionalFem=femRule(family,anchor.leagueId,groups,rows),additionalSenior=seniorRule(anchor.leagueId,groups),additionalBcn=bcnRule(anchor.leagueId,groups,rows),additionalTgn=tgnRule(anchor.leagueId,groups,rows),additionalGir=girRule(anchor.leagueId),additionalOther=otherRule(anchor.leagueId);
 let thirds=0,rank=0;rows.forEach(r=>{r.rank=r.position===null||r.coef===null?null:++rank;r.tier=r.rank===null||additionalFem||additionalSenior||additionalBcn||additionalTgn||additionalGir||additionalOther?'':prefRule?(r.rank>prefRule.places?'':r.position===1?'first':r.position===2?'second':'third'):(r.position===1?'first':r.position===2?'second':r.position===3&&thirds++<4?'third':'')});
 const boundary=rows.find(r=>r.rank===prefRule?.places),next=rows.find(r=>r.rank===((prefRule?.places||0)+1));
 const boundaryTie=!!(boundary&&next&&boundary.position===next.position&&boundary.coef===next.coef&&boundary.goalCoef===next.goalCoef);
 return {rows,groups,prefRule,plataRule:additionalPlata,femRule:additionalFem,seniorRule:additionalSenior,bcnRule:additionalBcn,tgnRule:additionalTgn,girRule:additionalGir,otherRule:additionalOther,league:String(anchor.leagueId),boundaryTie,competition:family==='BCN PB INICIACIO'?'BCN PB-INICIACIÓ':anchor.competition||anchor.name,capturedAt:data.capturedAt};
}
const currentSeason='2026/2027';
const preferentRules=Object.freeze({
 'ALEVI OR':{league:'4789',places:24,groupCount:4,groupSize:6,reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026'},
 'INFANTIL OR':{league:'4786',places:24,groupCount:4,groupSize:6,reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026'},
 'JUVENIL OR':{league:'4784',places:24,groupCount:4,groupSize:6,reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026'},
 'JUNIOR OR':{league:'4782',places:24,groupCount:4,groupSize:6,reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026'}
});
function preferentRule(name,league){const key=String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase(),rule=preferentRules[key];return rule&&rule.league===String(league)?rule:null;}
const preferentStandingsCache=new WeakMap();
const preferentPhaseGroups={'4789':10,'4786':10,'4784':10,'4782':7};
const preferentName=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
window.ZonaOKPreferentStandings=function(competitions){
 if(!competitions||typeof competitions!=='object')return new Map();
 if(preferentStandingsCache.has(competitions))return preferentStandingsCache.get(competitions);
 const marks=new Map();preferentStandingsCache.set(competitions,marks);
 for(const [family,rule] of Object.entries(preferentRules)){
  const qualifying=Object.entries(competitions).filter(([id,g])=>{
   const tail=preferentName(g?.name).slice(family.length+1);
   return (!g?.federation||g.federation==='HC')&&String(g?.leagueId)===rule.league&&id.startsWith(rule.league+':')&&preferentName(g?.competition)===family&&preferentName(g?.name).startsWith(family+' ')&&/^\d+$/.test(tail)&&g.standings?.length>=2;
  });
  const expected=preferentPhaseGroups[rule.league],nums=new Set(qualifying.map(([,g])=>Number(preferentName(g.name).slice(family.length+1))));
  if(qualifying.length!==expected||nums.size!==expected||[...nums].some(n=>n<1||n>expected))continue;
  const [id,g]=qualifying[0],result=buildFavoriteRanking({competitions:Object.fromEntries(qualifying)},rule.league,{groupId:id,category:g.name,team:''});
  const cutoff=result.rows.find(r=>r.rank===rule.places);
  if(!cutoff)continue;
  for(const r of result.rows){
   const tied=result.boundaryTie&&r.position===cutoff.position&&r.coef===cutoff.coef&&r.goalCoef===cutoff.goalCoef;
   const band=tied?'tie':r.tier;if(!band)continue;
   if(!marks.has(r.groupId))marks.set(r.groupId,new Map());
   marks.get(r.groupId).set(r.team,band);
  }
 }
 return marks;
};
const preferentStandingLabels={first:'Primer de grup · en zona Preferent',second:'Segon de grup · en zona Preferent',third:'En zona Preferent pel rànquing',tie:'Plaça Preferent pendent de desempat'};
window.ZonaOKMarkPreferentStanding=function(cell,band){
 if(!cell||!preferentStandingLabels[band])return;
 const label=preferentStandingLabels[band],pill=el('span','zok-standing-pref-badge zok-standing-pref-'+band,cell.textContent);
 pill.title=label;pill.setAttribute('role','img');pill.setAttribute('aria-label',cell.textContent+' · '+label);cell.replaceChildren(pill);
};
window.ZonaOKPreferentStandingLegend=function(bands){
 const legend=el('div','zok-standing-pref-legend');
 legend.append(el('strong','','Preferent · provisional'));
 for(const [band,label] of [['first','Primers'],['second','Segons'],['third','Altres places'],['tie','Pendent de desempat']]){
  if(band==='tie'&&!bands?.has('tie'))continue;
  const item=el('span','zok-standing-pref-key'),mark=el('i','zok-standing-pref-badge zok-standing-pref-'+band);
  mark.setAttribute('aria-hidden','true');item.append(mark,document.createTextNode(label));legend.append(item);
 }
 return legend;
};
function preferentSourceWarning(rule){
 return rule.confirmed?'Especificacions FECAPA '+currentSeason+' · setembre 2026. Pronòstic provisional; preval qualsevol circular posterior aplicable.':'AVÍS: No s’han localitzat les especificacions o circulars '+currentSeason+' aplicables a aquesta categoria. Pronòstic provisional basat en la temporada anterior ('+rule.reference+'). Darrera consulta: '+rule.checkedOn+'.';
}
// Observed 2025/26 group mixes, not seeding rules. This season supplies every team.
const historicalPreferent={
 '4789':{label:'Aleví Or',groups:[[2,3,1],[3,2,1],[2,2,2],[3,3,0]]},
 '4786':{label:'Infantil Or',groups:[[4,1,1],[2,3,1],[2,3,1],[2,3,1]],source:'https://hoqueihub.cat/competition/63-infantil-or'},
 '4784':{label:'Juvenil Or',groups:[[2,2,2],[2,3,1],[3,1,2],[2,3,1]],adapted:[[3,2,1],[2,3,1],[3,2,1],[2,3,1]],source:'https://hoqueihub.cat/competition/61-juvenil-or'}
};
const preferentSlots=groups=>new Map([1,2,3].map(p=>[p,groups.map(g=>g[p-1])]));
const describePreferentMix=groups=>groups.map(g=>g.join('–')).join(', ');
function matchesPreferentSlots(rows,rule,groups){
 const expected=preferentSlots(groups);
 const selected=rows.filter(validForecast).slice(0,rule.places);
 return selected.length===rule.places&&[...expected].every(([p,byGroup])=>selected.filter(r=>r.position===p).length===byGroup.reduce((a,b)=>a+b,0));
}
function simulatePreferent(rows,rule,pattern=null){
 if(!rule||rule.places!==rule.groupCount*rule.groupSize)return null;
 const {places,groupCount,groupSize}=rule;
 const selected=rows.filter(r=>Number.isInteger(r.rank)&&Number.isInteger(r.position)&&Number.isFinite(r.coef)).slice(0,places);
 if(selected.length!==places)return null;
 const origins=new Set(selected.map(r=>r.groupId||r.group));
 if(origins.size<groupSize)return null;
 const tiers=new Map();for(const r of selected){if(!tiers.has(r.position))tiers.set(r.position,[]);tiers.get(r.position).push(r);}
 if(pattern&&(tiers.size!==pattern.size||[...pattern].some(([p,slots])=>slots.reduce((a,b)=>a+b,0)!==(tiers.get(p)?.length||0))))return null;
 let seed=21737;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const shuffle=a=>{a=a.slice();for(let j=a.length-1;j>0;j--){const k=Math.floor(random()*(j+1));[a[j],a[k]]=[a[k],a[j]];}return a;};
 const average=g=>g.reduce((s,r)=>s+r.coef,0)/g.length,target=average(selected);
 let best=null,bestScore=Infinity;
 for(let attempt=0;attempt<350;attempt++){
  const groups=Array.from({length:groupCount},()=>[]),used=Array.from({length:groupCount},()=>new Set()),limits=new Map(),sequence=[];let offset=0;
  for(const [p,tier] of tiers){
   const slots=pattern?pattern.get(p).slice():Array(groupCount).fill(0);
   if(!pattern){for(let j=0;j<tier.length;j++)slots[(offset+j)%groupCount]++;offset=(offset+tier.length)%groupCount;}
   limits.set(p,slots);sequence.push(...shuffle(tier));
  }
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
function validForecast(r){return Number.isInteger(r.rank)&&Number.isInteger(r.position)&&Number.isFinite(r.coef);}
function distributeRows(rows,min,max){
 if(!rows.length)return null;
 const n=Math.ceil(rows.length/max);if(rows.length<n*min)return null;
 const cap=Array.from({length:n},(_,i)=>Math.floor(rows.length/n)+(i<rows.length%n?1:0));
 const avg=g=>g.reduce((a,r)=>a+r.coef,0)/g.length,target=avg(rows);
 let seed=55231;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 let best=null,score=Infinity;
 for(let a=0;a<400;a++){
  const groups=cap.map(()=>[]),used=cap.map(()=>new Set()),tiers=cap.map(()=>new Map()),sums=cap.map(()=>0);
  const sorted=rows.map(r=>({r,t:rand()})).sort((a,b)=>a.r.position-b.r.position||a.t-b.t).map(x=>x.r);
  let failed=false;
  for(const r of sorted){
   const origin=r.groupId||r.group;
   const opts=groups.map((g,i)=>({i,t:rand()})).filter(x=>groups[x.i].length<cap[x.i]&&!used[x.i].has(origin));
   if(!opts.length){failed=true;break;}
   opts.sort((a,b)=>(tiers[a.i].get(r.position)||0)-(tiers[b.i].get(r.position)||0)||groups[a.i].length/cap[a.i]-groups[b.i].length/cap[b.i]||((sums[a.i]+r.coef)/(groups[a.i].length+1))-((sums[b.i]+r.coef)/(groups[b.i].length+1))||a.t-b.t);
   const i=opts[0].i;groups[i].push(r);used[i].add(origin);tiers[i].set(r.position,(tiers[i].get(r.position)||0)+1);sums[i]+=r.coef;
  }
  if(failed)continue;
  const value=groups.reduce((a,g)=>a+(avg(g)-target)**2,0);
  if(value<score){score=value;best=groups;}
 }
 return best&&{groups:best.map((rows,i)=>({number:i+1,rows:rows.slice().sort((a,b)=>a.position-b.position||forecastOrder(a,b)),mean:avg(rows)}))};
}
function phaseCards(parent,sim,rows,prefix,fmt){
 if(!sim){parent.append(el('div','zok-pref-note','Candidats segons el rànquing. Distribució concreta pendent: no s’ha pogut simular respectant mides i grups d’origen.'));rows.forEach(r=>forecastTeam(parent,r,fmt));return;}
 const grid=el('div','zok-pref-grid'),order=sim.groups.slice().sort((a,b)=>b.mean-a.mean||a.number-b.number);
 for(const g of sim.groups){
  const card=el('section','zok-pref-card');card.append(el('h3','',prefix+' '+g.number),el('div','zok-pref-difficulty','Dificultat: '+fmt(g.mean,3)+' / 3 · '+(order.indexOf(g)+1)+' de '+sim.groups.length));
  const bar=el('div','zok-pref-bar'),fill=el('div');fill.style.width=Math.max(0,Math.min(100,g.mean/3*100))+'%';bar.append(fill);card.append(bar);
  g.rows.forEach(r=>forecastTeam(card,r,fmt,r.group+' · '+r.position+'a posició · #'+r.rank));grid.append(card);
 }
 parent.append(grid);
}
function splitOr(rows,places){
 const valid=rows.filter(validForecast),rest=valid.slice(places),unranked=rows.filter(r=>!validForecast(r)),half=(rows.length-places)/2;
 const count=Math.max(0,Math.min(Math.floor(rest.length/8),Math.round(half/8)))*8;
 return {cup:rest.slice(0,count),ranking:rest.slice(count),unranked,half};
}
function renderRestOr(panel,result,fmt){
 const p=splitOr(result.rows,result.prefRule.places);
 const cup=phaseBox(panel,'Copa Catalana OR · '+p.cup.length+' equips','Pronòstic: 50% dels equips restants ('+fmt(p.half,1)+'). Hipòtesi ZonaOK: múltiple de 8 més proper per completar grups. Tall oficial no confirmat.');
 const sim=distributeRows(p.cup,8,8);phaseCards(cup,sim,p.cup,'COPA CATALANA OR',fmt);
 const rank=phaseBox(panel,'Grups Rànquing · '+p.ranking.length+' equips','Resta d’equips amb classificació vàlida, grups de màxim 8.');phaseCards(rank,distributeRows(p.ranking,1,8),p.ranking,'RÀNQUING',fmt);
 if(p.unranked.length){const pending=phaseBox(panel,'Equips pendents · '+p.unranked.length,'Sense coeficient vàlid. No se’ls assigna destinació.');p.unranked.forEach(r=>forecastTeam(pending,r,fmt));}
 return sim;
}
function renderCupFinals(panel,sim,fmt){
 if(!sim)return;
 const candidates=sim.groups.flatMap(g=>g.rows.slice().sort(forecastOrder).map((r,i)=>({r,g:g.number,pos:i+1}))).sort((a,b)=>a.pos-b.pos||forecastOrder(a.r,b.r)).slice(0,8);
 if(candidates.length!==8)return;
 const body=phaseBox(panel,'Copa Catalana OR · 8 candidats a eliminatòries','Primers de cada grup simulat, completats amb millors segons i tercers si escau. Quatre guanyadors accediran a la final a 4; no se’n pressuposen els encreuaments ni els guanyadors.');
 candidates.forEach(x=>forecastTeam(body,x.r,fmt,'Copa Catalana OR '+x.g+' · '+x.pos+'a posició simulada'));
}
function plataRule(family,league){
 const map={'4790':'ALEVI PLATA','4787':'INFANTIL PLATA','4785':'JUVENIL PLATA','4783':'JUNIOR PLATA'};
 return map[String(league)]===family?{reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026',bronze:String(league)==='4791',seniorYouth:['4783','4785'].includes(String(league)),category:family.split(' ')[0]}:null;
}
function plataBuckets(rows,bronzeRows){
 const valid=rows.filter(validForecast);
 return {out:[valid.filter(r=>r.position<=3),valid.filter(r=>r.position>=4&&r.position<=7),valid.filter(r=>r.position>=8&&r.position<=10),valid.filter(r=>r.position>=11).concat(bronzeRows.filter(validForecast))],pending:rows.concat(bronzeRows).filter(r=>!validForecast(r))};
}
function plataInputs(data,result){
 const rule=result.plataRule,category=rule.category,plataId=category==='ALEVI'?'4790':'4787';
 const a=Object.entries(data.competitions).find(([id,g])=>String(g.leagueId)===plataId&&Array.isArray(g.standings)&&g.standings.length);
 const b=null; // Bronze: la normativa 2026/27 no en determina la destinació.
 if(!a)return null;
 const p=rule.bronze?buildFavoriteRanking(data,plataId,{groupId:a[0],category:a[1].name,team:''}):result;
 const bronze=b?(rule.bronze?result:buildFavoriteRanking(data,'4791',{groupId:b[0],category:b[1].name,team:''})):null;
 return plataBuckets(p.rows,bronze?bronze.rows:[]);
}
function splitOlderPlata(rows){
 const valid=rows.filter(validForecast),pending=rows.filter(r=>!validForecast(r)),half=rows.length/2;
 const count=Math.floor(half);
 const before=valid[count-1],after=valid[count];
 const tied=!!(before&&after&&before.position===after.position&&before.coef===after.coef&&before.goalCoef===after.goalCoef);
 if(pending.length||!Number.isInteger(half)||tied)return {cup:[],federation:[],pending,half,tied,unresolved:true};
 return {cup:valid.slice(0,count),federation:valid.slice(count),pending,half,tied,unresolved:false};
}
function renderOlderPlataForecast(panel,result,fmt){
 const p=splitOlderPlata(result.rows),rule=result.plataRule;
 panel.replaceChildren(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Escenari del 50% segons les especificacions '+rule.reference+' (3.1.4.1–2). El tall exacte es pot arrodonir per completar grups.'));
 panel.append(el('h3','zok-phase-title','FASE 2 · NOVES COMPETICIONS'));
 if(p.unresolved){panel.append(el('div','zok-pref-note',p.tied?'Empat exacte al tall; no s’assignen equips a una competició.':'Tall no determinable amb garanties: falten dades o cal confirmar l’arrodoniment.'));return;}
 const names=['Copa Catalana Plata','Copa Federació'],notes=['Meitat superior del rànquing actual.','Meitat inferior del rànquing actual.'];
 [p.cup,p.federation].forEach((rows,i)=>{const box=phaseBox(panel,names[i]+' · '+rows.length+' candidats',notes[i]);rows.forEach(r=>forecastTeam(box,r,fmt,r.group+' · '+r.position+'a posició · #'+r.rank));});
 panel.append(el('div','zok-pref-note','Grups de 7 o 8 per proximitat geogràfica: no se’n simula la distribució. Fase final Copa Catalana Plata: 16 equips entre procedents d’OR i Plata, repartiment pendent de circular. Copa Federació: 8 equips a eliminatòries per 4 places finals.'));
}
function renderOlderPlataNormativa(panel,result){
 const rule=result.plataRule;
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.competition+' · '+currentSeason),el('div','zok-pref-note','Especificacions '+rule.reference+' · apartats 3.1.4.1–2, pàgina 20.'));
 phaseBox(panel,'Fase 1 · criteri d’accés','Meitat millor classificada: Copa Catalana Plata; meitat restant: Copa Federació. Ordre de posició del grup i coeficient. La federació pot arrodonir el tall per completar grups.');
 phaseBox(panel,'Fase 2 · distribució','Grups de 7 o 8 per proximitat geogràfica. No es pronostiquen grups concrets sense dades geogràfiques verificades.');
 const a=el('a','zok-pref-doc','Especificacions FECAPA 2026/2027 · pàgina 20 (consultar web oficial) ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';
 const b=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason);b.href='https://www.google.com/search?q='+encodeURIComponent('site:fcpatinatge.cat hoquei patins circular normativa 2026 2027 '+result.competition);b.target='_blank';b.rel='noopener noreferrer';panel.append(b,a);
}
function renderPlataForecast(panel,result,fmt,data){
 if(result.plataRule.seniorYouth){renderOlderPlataForecast(panel,result,fmt);return;}
 panel.replaceChildren(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Posicions actuals. Els grups i resultats futurs no són oficials.'));
 const p=plataInputs(data,result);if(!p){panel.append(el('div','zok-pref-note','Dades insuficients.'));return;}
 const names=['Copa Catalana Plata Preferent','Copa Catalana Plata','Copa Federació Preferent','Copa Federació'],notes=['Posicions 1–3 de Plata.','Posicions 4–7 de Plata.','Posicions 8–10 de Plata.','Posicions 11 i següents de Plata. Bronze no incorporat: itinerari no especificat per a 2026/2027.'];
 panel.append(el('h3','zok-phase-title','FASE 2 · NOVES COMPETICIONS'));
 const sims=p.out.map((rows,i)=>distributeRows(rows,7,8));
 p.out.forEach((rows,i)=>{const box=phaseBox(panel,names[i]+' · '+rows.length+' equips',notes[i]);phaseCards(box,sims[i],rows,names[i].toUpperCase(),fmt);});
 if(p.pending.length){const b=phaseBox(panel,'Equips pendents · '+p.pending.length,'Sense classificació vàlida.');p.pending.forEach(r=>forecastTeam(b,r,fmt));}
 let heading=false;
 for(const [a,b,name] of [[0,1,'Copa Catalana Plata'],[2,3,'Copa Federació']]){
  if(!sims[a]||sims[a].groups.length!==3||!sims[b])continue;
  const direct=sims[a].groups.flatMap(g=>g.rows.slice().sort(forecastOrder).slice(0,2).map((r,i)=>({r,g:g.number,pos:i+1})));
  const prelim=sims[a].groups.flatMap(g=>g.rows.slice().sort(forecastOrder).slice(2,4).map((r,i)=>({r,g:g.number,pos:i+3})));
  const other=sims[b].groups.flatMap(g=>g.rows.slice().sort(forecastOrder).map((r,i)=>({r,g:g.number,pos:i+1}))).sort((a,b)=>a.pos-b.pos||forecastOrder(a.r,b.r)).slice(0,14);
  if(other.length!==14)continue;
  if(!heading){panel.append(el('h3','zok-phase-title','FASE 3 · PRONÒSTIC COMPETICIONS FINALS'));heading=true;}
  const box=phaseBox(panel,name+' · candidats a fases finals','Escenari per coeficients actuals dins els grups simulats. 6 candidats directes; 20 candidats a eliminatòries prèvies, sense predir guanyadors.');
  direct.forEach(x=>forecastTeam(box,x.r,fmt,'Accés directe simulat · Preferent '+x.g+' · '+x.pos+'a posició'));
  prelim.concat(other).forEach((x,i)=>forecastTeam(box,x.r,fmt,'Candidat a eliminatòria · '+(i<prelim.length?'Preferent ':'grup ')+x.g+' · '+x.pos+'a posició'));
 }
 panel.append(el('div','zok-pref-note','Les fases finals només es mostren quan el format permet identificar 6 directes i 6 candidats Preferent a eliminatòries segons 3.1.2.2.'));
}
function renderPlataNormativa(panel,result){
 if(result.plataRule.seniorYouth){renderOlderPlataNormativa(panel,result);return;}
 const rule=result.plataRule;
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.competition+' · '+currentSeason),el('div','zok-pref-note','Especificacions '+rule.reference+' · apartats 3.1.2.1–2, pàgines 18–19.'));
 for(const [t,h] of [['Criteris d’accés','1–3 Copa Catalana Plata Preferent; 4–7 Copa Catalana Plata; 8–10 Copa Federació Preferent; 11 i següents Copa Federació. La destinació dels equips Bronze no queda especificada enguany.'],['Distribució','Grups de 7 o 8, equilibrats per posició, evitant rivals de la fase anterior.'],['Fases finals','Sis millors classificats dels grups Preferent directes; tercers i quarts (sis equips) més 14 equips dels altres grups a eliminatòries. No s’aplica si la composició no coincideix.']])phaseBox(panel,t,h);
 const a=el('a','zok-pref-doc','Especificacions FECAPA 2026/2027 · pàgines 18–19 (consultar web oficial) ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';
 const b=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason);b.href='https://www.google.com/search?q='+encodeURIComponent('site:fcpatinatge.cat hoquei patins circular normativa 2026 2027 '+result.competition);b.target='_blank';b.rel='noopener noreferrer';panel.append(b,a);
}
function femExtraRule(family,league,rows,common){
 const rules={'4792':['FEM 19','play','3.2.1',22,12],'4793':['FEM 17 OR','seed','3.2.2',22,21],'4794':['FEM 17 PLATA','cup','3.2.3',23,14],'4802':['FEM 15 OR','play','3.2.4',23,25],'4804':['FEM 13 OR','seed','3.2.6',23,21],'4807':['FEM 11 PLATA','cup','3.2.9',24,26]};
 const r=rules[String(league)];
 return r&&family===r[0]&&rows.length===r[4]?{...common,section:r[0],kind:r[1],article:r[2],page:r[3],places:rows.length}:null;
}
function femExtraSimulation(rows,rule){
 const ordered=rows.slice().sort((a,b)=>a.position-b.position);
 const valid=ordered.filter(r=>Number.isFinite(r.coef));
 if(valid.length!==ordered.length)return null;
 if(rule.kind==='cup')return {cup:ordered.slice(0,4),rest:ordered.slice(4)};
 const direct=ordered.slice(0,6),out=ordered.slice(6,8),play=ordered.slice(8,10),rest=ordered.slice(10);
 const seeds=rule.kind==='seed'?[[direct[0],direct[3],direct[4]],[direct[1],direct[2],direct[5]]]:[];
 const ranking=rule.kind==='seed'?[rest.slice(0,4),rest.slice(4,8),rest.slice(8)]:[];
 return {direct,out,play,rest,seeds,ranking};
}
function femList(parent,title,note,rows,fmt){
 const box=phaseBox(parent,title,note);
 rows.forEach(r=>forecastTeam(box,r,fmt,'Posició actual '+r.position));
 return box;
}
function renderFemExtraForecast(panel,result,fmt){
 const rule=result.femRule,p=femExtraSimulation(result.rows,rule);
 panel.replaceChildren(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Posicions actuals de la classificació FECAPA. Especificacions 2026/2027, apartat '+rule.article+'.'));
 if(!p){panel.append(el('div','zok-pref-note','Classificació incompleta: no es poden assignar places amb garanties.'));return;}
 if(rule.kind==='cup'){
  panel.append(el('h3','zok-phase-title','FASE FINAL · COPA CATALANA'));
  femList(panel,'Copa Catalana · 4 candidats','Els quatre primers de la lliga regular accedeixen directament a la final a 4.',p.cup,fmt);
  femList(panel,'Resta de la lliga · '+p.rest.length+' equips','Sense plaça a la Copa Catalana segons el pronòstic actual.',p.rest,fmt);
  return;
 }
 if(rule.kind==='seed'){
  panel.append(el('h3','zok-phase-title','FASE 2 · CLASSIFICACIÓ I ELIMINATÒRIES'));
  femList(panel,'Lligueta dels 6 primers · 6 equips','Cinc partits a la pista de qui fou visitant a la primera fase. S’arrosseguen els punts dels enfrontaments de lliga entre aquests sis equips.',p.direct,fmt);
 }else panel.append(el('h3','zok-phase-title','FASE 2 · ELIMINATÒRIES'));
 femList(panel,'Play-out · 7è contra 8è','Doble partit (16–17/04/2027); tornada a pista del 7è. Guanyador al Campionat, perdedor al play-in final.',p.out,fmt);
 femList(panel,'Play-in · 9è contra 10è','Doble partit (16–17/04/2027); tornada a pista del 9è. El guanyador disputa la darrera plaça.',p.play,fmt);
 const final=phaseBox(panel,'Play-in final · 1 plaça','23–24/04/2027. Perdedor del play-out contra guanyador del play-in; no es pressuposa el resultat.');
 final.append(markForecastParticipants(el('div','zok-pref-team','Perdedor: '+p.out.map(r=>r.team).join(' / ')),p.out),markForecastParticipants(el('div','zok-pref-team','Guanyador: '+p.play.map(r=>r.team).join(' / ')),p.play));
 if(rule.kind==='seed'){
  const box=phaseBox(panel,'Grups de classificació · '+p.rest.length+' equips','Posicions 11–21. Grups de 3 o 4 a una volta. Distribució per blocs de posició 4+4+3 com a simulació ZonaOK: les bases no concreten la composició.');
  const groups=p.ranking.map((rows,i)=>({number:i+1,rows,mean:rows.reduce((a,r)=>a+r.coef,0)/rows.length}));
  phaseCards(box,{groups},p.rest,'RÀNQUING',fmt);
 }else if(p.rest.length)femList(panel,'Resta d’equips · '+p.rest.length,'Sense plaça al Campionat en el pronòstic actual. Les especificacions no n’indiquen una fase posterior.',p.rest,fmt);
 panel.append(el('h3','zok-phase-title','FASE 3 · CAMPIONAT DE CATALUNYA'));
 const championship=femList(panel,'Campionat de Catalunya · 6 directes + 2 places condicionades','Sis primers de la fase regular. Les dues places restants corresponen als guanyadors del play-out i del play-in final.',p.direct,fmt);
 championship.append(markForecastParticipants(el('div','zok-pref-note','Candidats condicionats a les dues places: '+p.out.concat(p.play).map(r=>r.team).join(' / ')),p.out.concat(p.play)));
 if(rule.kind==='seed'){
  const box=phaseBox(panel,'Distribució provisional dels 6 directes','La distribució real depèn dels punts dels enfrontaments particulars de primera fase i de la lligueta de cinc partits. Aquí s’utilitza la posició actual de la lliga com a aproximació; no és el còmput particular oficial.');
  p.seeds.forEach((rows,i)=>{
   const card=el('section','zok-pref-card');card.append(el('h3','','Grup '+(i+1)),el('div','zok-pref-difficulty','Dificultat: '+fmt(rows.reduce((a,r)=>a+r.coef,0)/rows.length,3)+' / 3 · només directes'));
   rows.forEach(r=>forecastTeam(card,r,fmt,'Posició actual '+r.position));card.append(el('div','zok-pref-note','1 plaça procedent de les eliminatòries · assignació pendent'));box.append(card);
  });
 }
}
function renderFemExtraNormativa(panel,result){
 const rule=result.femRule;
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.competition+' · '+currentSeason),el('div','zok-pref-note','Especificacions FECAPA 2026/2027 · apartat '+rule.article+', pàgina '+rule.page+(rule.article==='3.2.6'?'–24':'')+'. Setembre 2026. Preval qualsevol circular posterior aplicable.'));
 if(rule.kind==='cup'){
  phaseBox(panel,'Lliga regular',rule.article==='3.2.3'?'Grup únic a doble volta (26 partits).':'Grup únic a una volta (25 partits).');
  phaseBox(panel,'Copa Catalana','Els classificats de l’1 al 4 accedeixen directament a la final a 4.');
 }else{
  phaseBox(panel,'Lliga regular',rule.article==='3.2.1'?'Grup únic a doble volta. Sis primers al Campionat de Catalunya.':'Grup únic a una volta. Sis primers al Campionat de Catalunya.');
  if(rule.kind==='seed')phaseBox(panel,'Lligueta dels sis primers','Cinc partits a la pista del visitant anterior. Es compten els punts dels partits de primera fase entre els sis més els de segona fase. Distribució dels sis: 1–4–5 i 2–3–6.');
  phaseBox(panel,'Play-out','7è contra 8è a doble partit, tornada a pista del 7è. Guanyador al Campionat; perdedor al play-in final.');
  phaseBox(panel,'Play-in','9è contra 10è a doble partit, tornada a pista del 9è. Guanyador contra perdedor del play-out per l’última plaça.');
  if(rule.kind==='seed')phaseBox(panel,'Rànquing','Posicions 11 a 21, grups de 3 o 4 a una volta, a la pista del visitant de la fase regular. El repartiment concret no s’especifica.');
 }
 const a=el('a','zok-pref-doc','Especificacions FECAPA 2026/2027 · apartat '+rule.article+' (consultar web oficial) ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';
 const b=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason);b.href='https://www.google.com/search?q='+encodeURIComponent('site:fcpatinatge.cat hoquei patins circular normativa 2026 2027 '+result.competition);b.target='_blank';b.rel='noopener noreferrer';panel.append(b,a);
}
function fem13PlataSimulation(rows){
 const ordered=rows.slice().sort((a,b)=>a.position-b.position);
 const groups=Array.from({length:4},(_,i)=>{const rows=ordered.slice(i*5,i*5+5),valid=rows.filter(r=>Number.isFinite(r.coef));return {number:i+1,rows,valid:valid.length,mean:valid.length?valid.reduce((sum,r)=>sum+r.coef,0)/valid.length:null,vacancies:5-rows.length};});
 const upper=groups[0].rows.filter(r=>Number.isFinite(r.coef)).sort(forecastOrder);
 const tied=upper.length===5&&upper[3].coef===upper[4].coef&&upper[3].goalCoef===upper[4].goalCoef;
 return {groups,cup:upper.length===5?upper.slice(0,tied?3:4):[],tied};
}
function renderFem13PlataForecast(panel,result,fmt){
 const p=fem13PlataSimulation(result.rows);
 panel.replaceChildren(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Especificacions 2026/2027, apartat 3.2.7. Quatre grups de cinc previstos. Amb 18 equips, es mantenen dues places addicionals pendents d’assignar als següents equips elegibles. No s’incorporen equips d’OR sense confirmació.'));
 panel.append(el('h3','zok-phase-title','FASE 2 · GRUPS PLATA'));
 for(const g of p.groups){
  const first=(g.number-1)*5+1,last=first+4;
  const box=phaseBox(panel,(g.number===1?'Plata Preferent':'Plata '+g.number)+' · '+g.rows.length+' equips'+(g.vacancies?' + '+g.vacancies+' places pendents':''),'Posicions '+first+'–'+last+' · repartiment per blocs com a hipòtesi ZonaOK. Dificultat: '+fmt(g.mean,3)+' / 3 (només equips amb coeficient vàlid).');
  g.rows.forEach(r=>forecastTeam(box,r,fmt,'Posició actual '+r.position));
  for(let i=0;i<g.vacancies;i++)box.append(el('div','zok-pref-team','Plaça '+(first+g.rows.length+i)+' · pendent del següent equip elegible'));
 }
 panel.append(el('h3','zok-phase-title','FASE 3 · PRONÒSTIC COMPETICIONS FINALS'));
 if(p.cup.length){const box=phaseBox(panel,'Copa Catalana · '+p.cup.length+' candidats','Quatre primers del grup preferent, projectats segons els coeficients actuals.');p.cup.forEach((r,i)=>forecastTeam(box,r,fmt,'Posició simulada '+(i+1)));}
 if(p.tied)panel.append(el('div','zok-pref-note','Empat exacte al tall; quarta plaça pendent.'));
 if(!p.cup.length)panel.append(el('div','zok-pref-note','Dades insuficients per simular les places de Copa Catalana.'));
}
function renderFem13PlataNormativa(panel,result){
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.competition+' · '+currentSeason),el('div','zok-pref-note','Especificacions FECAPA 2026/2027 · apartat 3.2.7, pàgina 24.'));
 phaseBox(panel,'Primera fase','Grup únic a una volta; el document preveu 19 partits (20 equips).');
 phaseBox(panel,'Segona fase','Quatre grups de cinc segons classificació de primera fase. Doble volta. Simulació ZonaOK: 18 equips actuals i dues places pendents d’assignar. No es pressuposa la procedència dels equips addicionals.');
 phaseBox(panel,'Copa Catalana','Els quatre primers del grup preferent accedeixen directament a la final a 4.');
 const a=el('a','zok-pref-doc','Especificacions FECAPA 2026/2027 · pàgina 24 (consultar web oficial) ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';
 const b=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason);b.href='https://www.google.com/search?q='+encodeURIComponent('site:fcpatinatge.cat hoquei patins circular normativa 2026 2027 FEM13');b.target='_blank';b.rel='noopener noreferrer';panel.append(b,a);
}
function femRule(family,league,groups,rows){
 if(groups.length!==1||rows.some((r,i)=>r.position!==i+1))return null;
 const common={reference:'2026/2027',confirmed:true,checkedOn:'07/12/2026'};
 if(family==='FEM 11 OR'&&String(league)==='4806'&&rows.length===15)return {...common,section:'FEM11 OR',kind:'fem11or',places:15};
 if(family==='FEM 15 PLATA'&&String(league)==='4803'&&rows.length===18)return {...common,section:'FEM15 PLATA',kind:'fem15plata',places:rows.length};
 if(family==='FEM 13 PLATA'&&String(league)==='4805'&&[18,19,20].includes(rows.length))return {...common,section:'FEM13 PLATA',kind:'fem13plata',places:20};
 return femExtraRule(family,league,rows,common);
}
function fem11Simulation(rows){
 const groups=Array.from({length:3},(_,i)=>({number:i+1,rows:[]}));
 rows.forEach((r,i)=>groups[i%3].rows.push(r));
 groups.forEach(g=>{const valid=g.rows.filter(r=>Number.isFinite(r.coef));g.mean=valid.length?valid.reduce((sum,r)=>sum+r.coef,0)/valid.length:null;g.valid=valid.length;});
 const ranked=groups.map(g=>({number:g.number,rows:g.rows.filter(r=>Number.isFinite(r.coef)).sort(forecastOrder)}));
 if(ranked.some(g=>g.rows.length<3))return {groups,champions:[],cup:[],pending:true};
 const thirds=ranked.map(g=>({r:g.rows[2],g:g.number,pos:3})).sort((a,b)=>forecastOrder(a.r,b.r));
 const tied=thirds[1].r.coef===thirds[2].r.coef&&thirds[1].r.goalCoef===thirds[2].r.goalCoef;
 return {groups,champions:ranked.flatMap(g=>g.rows.slice(0,2).map((r,i)=>({r,g:g.number,pos:i+1}))).concat(tied?thirds.slice(0,1):thirds.slice(0,2)),cup:[],tied,pending:rows.some(r=>!Number.isFinite(r.coef))};
}
function fem15PlataSimulation(rows){
 const groups=[rows.filter(r=>r.position<=6),rows.filter(r=>r.position>=7&&r.position<=12),rows.filter(r=>r.position>=13)].map((rows,i)=>{
  const valid=rows.filter(r=>Number.isFinite(r.coef));
  return {number:i+1,rows,valid:valid.length,mean:valid.length?valid.reduce((sum,r)=>sum+r.coef,0)/valid.length:null};
 });
 const upper=groups[0].rows.filter(r=>Number.isFinite(r.coef)).sort(forecastOrder);
 const tied=upper.length>=5&&upper[3].coef===upper[4].coef&&upper[3].goalCoef===upper[4].goalCoef;
 return {groups,cup:upper.length===6?upper.slice(0,tied?3:4):[],tied,pending:rows.filter(r=>!Number.isFinite(r.coef))};
}
function renderFem15PlataForecast(panel,result,fmt){
 const p=fem15PlataSimulation(result.rows);
 panel.replaceChildren(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Escenari basat en les especificacions 2026/2027, pàgina 23. Els grups de la fase 2 es reparteixen per blocs de posició oficial, no per sorteig.'));
 panel.append(el('h3','zok-phase-title','FASE 2 · GRUPS PLATA'));
 panel.append(el('div','zok-pref-note','Tres grups de sis segons la classificació de primera fase (3.2.5).'));
 for(const g of p.groups){
  const first=(g.number-1)*6+1,last=first+g.rows.length-1;
  const box=phaseBox(panel,'Plata '+g.number+' · '+g.rows.length+' equips','Posicions '+first+'–'+last+' de la primera fase. Dificultat: '+fmt(g.mean,3)+' / 3 ('+g.valid+'/'+g.rows.length+' amb coeficient vàlid).');
  g.rows.forEach(r=>forecastTeam(box,r,fmt,'Posició actual '+r.position+(Number.isFinite(r.coef)?'':' · pendent de confirmar')));
 }
 if(p.pending.length)panel.append(el('div','zok-pref-note','Hi ha '+p.pending.length+' equips sense coeficient vàlid. La seva continuïtat queda pendent; no es compten en la dificultat.'));
 panel.append(el('h3','zok-phase-title','FASE 3 · PRONÒSTIC COMPETICIONS FINALS'));
 if(p.cup.length){
  const box=phaseBox(panel,'Copa Catalana · '+p.cup.length+' candidats Plata','Els quatre primers del grup preferent (posicions 1–6 inicials), projectats amb els coeficients actuals.');
  p.cup.forEach((r,i)=>forecastTeam(box,r,fmt,'Plata 1 · '+(i+1)+'a posició simulada'));
 }
 if(p.tied)panel.append(el('div','zok-pref-note','Empat exacte al tall de Copa Catalana; no s’assigna la quarta plaça.'));
 if(!p.cup.length&&!p.tied)panel.append(el('div','zok-pref-note','Dades insuficients per simular les places de Copa Catalana.'));
}
function renderFem15PlataNormativa(panel,result){
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.competition+' · '+currentSeason),el('div','zok-pref-note','Especificacions 2026/2027 · FEM15 Plata, apartat 3.2.5, pàgina 23.'));
 phaseBox(panel,'Primera fase','18 equips en un grup a una volta (17 partits).');
 phaseBox(panel,'Segona fase','Tres grups de sis per classificació: 1–6, 7–12 i 13–18. Repartiment per blocs com a interpretació provisional.');
 phaseBox(panel,'Copa Catalana','Els quatre primers del grup preferent accedeixen a la final a 4.');
 const a=el('a','zok-pref-doc','Especificacions FECAPA 2026/2027 · pàgina 23 (consultar web oficial) ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';
 const b=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason);b.href='https://www.google.com/search?q='+encodeURIComponent('site:fcpatinatge.cat hoquei patins circular normativa 2026 2027 FEM15');b.target='_blank';b.rel='noopener noreferrer';panel.append(b,a);
}
function renderFemForecast(panel,result,fmt){
 if(result.femRule.kind==='fem13plata'){renderFem13PlataForecast(panel,result,fmt);return;}
 if(['play','seed','cup'].includes(result.femRule.kind)){renderFemExtraForecast(panel,result,fmt);return;}
 if(result.femRule.kind==='fem15plata'){renderFem15PlataForecast(panel,result,fmt);return;}
 const p=fem11Simulation(result.rows);
 panel.replaceChildren(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason),el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · Escenari segons les bases 2026/2027. Repartiment rotatiu 1–2–3 per posició actual; no és un calendari oficial.'));
 panel.append(el('h3','zok-phase-title','FASE 2 · GRUPS OR'));
 if(p.pending)panel.append(el('div','zok-pref-note','Hi ha equips sense partits o coeficient. La composició pressuposa que tots els inscrits continuen; la seva plaça queda pendent de confirmar.'));
 const box=phaseBox(panel,'Segona fase OR · 15 places','Tres grups de cinc. La dificultat només compta equips amb coeficient vàlid.');
 const grid=el('div','zok-pref-grid');
 for(const g of p.groups){const card=el('section','zok-pref-card');card.append(el('h3','','OR '+g.number),el('div','zok-pref-difficulty','Dificultat: '+fmt(g.mean,3)+' / 3 · '+g.valid+'/'+g.rows.length+' equips amb dades'));
 for(const r of g.rows)forecastTeam(card,r,fmt,'Posició actual '+r.position+(Number.isFinite(r.coef)?'':' · pendent de confirmar'));grid.append(card);}
 box.append(grid);
 if(!p.champions.length){panel.append(el('div','zok-pref-note','Dades insuficients per pronosticar les finals.'));return;}
 panel.append(el('h3','zok-phase-title','FASE 3 · PRONÒSTIC COMPETICIONS FINALS'),el('div','zok-pref-note','Es projecten posicions dins els grups simulats segons PTS/PJ i GF/GC actuals. Resultats de la segona fase encara desconeguts.'));
 const c=phaseBox(panel,'Campionat de Catalunya · '+p.champions.length+' candidats','Primers i segons dels tres grups i els dos millors tercers.');
 p.champions.forEach(x=>forecastTeam(c,x.r,fmt,'OR '+x.g+' · '+x.pos+'a posició simulada'));

 if(p.tied)panel.append(el('div','zok-pref-note','Empat exacte entre tercers al tall: no s’assigna la darrera plaça de Campionat.'));
}
function renderFemNormativa(panel,result){
 if(result.femRule.kind==='fem13plata'){renderFem13PlataNormativa(panel,result);return;}
 if(['play','seed','cup'].includes(result.femRule.kind)){renderFemExtraNormativa(panel,result);return;}
 if(result.femRule.kind==='fem15plata'){renderFem15PlataNormativa(panel,result);return;}
 panel.replaceChildren(el('h3','','NORMATIVA · '+result.competition+' · '+currentSeason),el('div','zok-pref-note','Especificacions 2026/2027 · FEM11 OR, apartat 3.2.8, pàgina 24.'));
 phaseBox(panel,'Primera fase','15 equips en un grup, lliga a una volta.');
 phaseBox(panel,'Segona fase','Tres grups equilibrats de cinc segons nivell de primera fase. Repartiment rotatiu propi per simular la norma.');
 phaseBox(panel,'Competicions finals','Primers, segons i dos millors tercers per coeficient al Campionat de Catalunya. Cap plaça OR de Copa Catalana especificada.');
 const a=el('a','zok-pref-doc','Especificacions FECAPA 2026/2027 · pàgina 24 (consultar web oficial) ↗');a.href='https://www.fcpatinatge.cat/';a.target='_blank';a.rel='noopener noreferrer';
 const b=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason);b.href='https://www.google.com/search?q='+encodeURIComponent('site:fcpatinatge.cat hoquei patins circular normativa 2026 2027 FEM11');b.target='_blank';b.rel='noopener noreferrer';panel.append(b,a);
}
function rankingVisualIcon(name){
 const paths={cup:'<path d="M8 3h8v8a4 4 0 0 1-8 0V3ZM8 5H4v3a5 5 0 0 0 5 5m7-8h4v3a5 5 0 0 1-5 5m-3 2v5m-5 0h10"/>',crown:'<path d="m3 6 5 5 4-7 4 7 5-5-3 13H6Z"/><path d="M6 22h12"/>',group:'<circle cx="12" cy="7" r="3"/><path d="M6 20v-3a6 6 0 0 1 12 0v3M5 5a3 3 0 0 0 0 6M19 5a3 3 0 0 1 0 6M2 19v-3a4 4 0 0 1 4-4m16 7v-3a4 4 0 0 0-4-4"/>',layers:'<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m4-6v8"/>',shield:'<path d="M12 22S4 18 4 10V5l8-3 8 3v5c0 8-8 12-8 12Z"/><path d="M9 5v12m6-12v12"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',rank:'<path d="M4 20h17M6 17v-5m6 5V8m6 9V3"/>',chevron:'<path d="m9 5 7 7-7 7"/>'};
 const span=el('span','zok-rank-icon');span.setAttribute('aria-hidden','true');span.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||paths.group)+'</svg>';return span;
}
function rankingCompactNote(text,short,cls=''){
 const details=el('details','zok-rank-note '+cls),summary=el('summary','',short);summary.prepend(rankingVisualIcon('info'));details.append(summary,el('div','zok-rank-note-full',text));return details;
}
const forecastDrilldowns=new WeakMap();
function closeForecastDetail(panel,restore=true){
 const state=forecastDrilldowns.get(panel);if(!state)return;
 forecastDrilldowns.delete(panel);state.observer?.disconnect();if(state.onScroll)panel.removeEventListener('scroll',state.onScroll);if(state.touchStart)panel.removeEventListener('touchstart',state.touchStart);if(state.touchEnd){panel.removeEventListener('touchend',state.touchEnd);panel.removeEventListener('touchcancel',state.touchEnd);}clearTimeout(state.snapTimer);state.body.querySelectorAll('.zok-phase-snap-end').forEach(n=>n.remove());state.body.classList.remove('zok-phase-drill-body');state.body.style.removeProperty('--zok-phase-tail-pad');state.box.append(state.body);
 panel.classList.remove('zok-phase-drilling','zok-phase-snap');panel.style.removeProperty('--zok-phase-sticky-space');panel.style.removeProperty('--zok-phase-page-height');state.body.querySelectorAll('.zok-phase-page-group').forEach(n=>n.classList.remove('zok-phase-page-group'));
 if(!restore)return;
 panel.replaceChildren(...state.overview);panel.classList.add('zok-phase-overview');
 state.scroller.scrollTop=state.offset;state.summary.focus({preventScroll:true});
}
function forecastScroller(panel){
 for(let node=panel;node&&node!==document.body;node=node.parentElement){
  const style=getComputedStyle(node);if(/auto|scroll/.test(style.overflowY)&&node.scrollHeight>node.clientHeight+1)return node;
 }
 return panel;
}
function mountForecastOverview(panel){
 const boxes=[...panel.querySelectorAll(':scope > .zok-phase-box')];
 if(!boxes.length){panel.classList.remove('zok-phase-overview');return}
 panel.classList.add('zok-phase-overview');
 // Keep the format selector accessible. Move explanatory material into an
 // additional collapsed box instead of deleting qualification caveats.
 const quick=!!panel.closest('.zok-ranking-quick');
 const extra=[...panel.children].filter(n=>!n.matches('.zok-phase-box,.zok-pref-tabs,h3'));
 const notes=extra.filter(n=>!n.hidden&&n.textContent.trim()&&!(quick&&n.matches('.zok-rank-team-focus')));
 extra.filter(n=>!notes.includes(n)).forEach(n=>n.remove());
 const headings=[...panel.querySelectorAll(':scope > h3')];headings.forEach(n=>n.remove());
 if(notes.length){
  if(quick){
   const destination=boxes[0].querySelector(':scope>.zok-phase-body');
   const existing=destination?.querySelector(':scope>.zok-rank-note>.zok-rank-note-full');
   if(existing)notes.forEach(n=>existing.append(n));
   else if(destination){const detail=rankingCompactNote('','Criteris i avisos');notes.forEach(n=>detail.querySelector('.zok-rank-note-full').append(n));destination.append(detail);}
  }else{
   const info=phaseBox(panel,'Criteris i avisos',null);notes.forEach(n=>info.append(n));boxes.push(info.parentElement);
  }
 }
 for(const box of boxes){
  box.open=false;const summary=box.querySelector(':scope > summary'),body=box.querySelector(':scope > .zok-phase-body');
  if(!summary||!body)continue;
  summary.addEventListener('click',event=>{
   event.preventDefault();
   const scroller=forecastScroller(panel),state={overview:[...panel.children],box,summary,body,scroller,offset:scroller.scrollTop};forecastDrilldowns.set(panel,state);
   const header=el('header','zok-phase-drill-head'),title=el('div','zok-phase-drill-title');
   const icon=summary.firstElementChild,labels=summary.querySelector('.zok-phase-labels');if(icon)title.append(icon.cloneNode(true));if(labels)title.append(labels.cloneNode(true));
   const back=el('button','zok-phase-drill-back');back.type='button';back.title='Torna a les competicions';back.setAttribute('aria-label',back.title);
   back.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
   back.onclick=()=>closeForecastDetail(panel);header.append(title,back);
   panel.classList.remove('zok-phase-overview');panel.classList.add('zok-phase-drilling');
   body.classList.add('zok-phase-drill-body');panel.replaceChildren(header,body);
   // Each actual group/elimination card is a snap destination. Keep the
   // scrolling container local to the phase (never the main application).
   if(body.querySelector('.zok-pref-card,.zok-pref-grid')){
    const updateStickySpace=()=>{
      if(!header.isConnected){state.observer?.disconnect();return;}
      const space=Math.ceil(header.getBoundingClientRect().height+7);panel.style.setProperty('--zok-phase-sticky-space',space+'px');
      // Some WebKit sizes treat a partially oversized target as a single
      // stop. Add end-of-page positions inside tall cards so every last row
      // can be reached without crossing into the next group.
      const available=panel.clientHeight-space-7;
      if(available<80)return;
      panel.style.setProperty('--zok-phase-page-height',available+'px');
      for(const card of body.querySelectorAll('.zok-pref-card')){
       const teams=card.querySelectorAll(':scope>.zok-pref-team');
       card.classList.toggle('zok-phase-page-group',teams.length===6&&!!card.querySelector('.zok-pref-difficulty'));
       const height=Math.ceil(card.getBoundingClientRect().height),ends=[];
       if(height>available+4){
        for(let y=available*2-24;y<height-4;y+=available-24)ends.push(y);
        ends.push(height);
       }
       const previous=[...card.querySelectorAll(':scope>.zok-phase-snap-end')];
       if(previous.length===ends.length&&previous.every((n,i)=>n.dataset.y===String(ends[i])))continue;
       previous.forEach(n=>n.remove());
       for(const y of ends){const marker=el('span','zok-phase-snap-end');marker.setAttribute('aria-hidden','true');marker.dataset.y=String(y);marker.style.top=Math.max(0,y-1)+'px';card.append(marker);}
      }
      // Leave enough ending space for even the last short elimination to align.
      const last=[...body.querySelectorAll('.zok-pref-card')].at(-1);
      if(last){const old=parseFloat(getComputedStyle(body).paddingBottom)||0,after=Math.max(0,body.getBoundingClientRect().bottom-last.getBoundingClientRect().bottom-old);
       body.style.setProperty('--zok-phase-tail-pad',Math.max(0,Math.ceil(available+7-last.getBoundingClientRect().height-after))+'px');}
     };
    updateStickySpace();panel.classList.add('zok-phase-snap');
    if(typeof ResizeObserver==='function'){state.observer=new ResizeObserver(updateStickySpace);state.observer.observe(header);state.observer.observe(panel);body.querySelectorAll('.zok-pref-card').forEach(card=>state.observer.observe(card));}
    // Snap to a card edge after the user's gesture and momentum finish.
    // Preserve internal stops for tall/expanded cards and the explanatory notes.
    const settle=()=>{
      if(!panel.isConnected||forecastDrilldowns.get(panel)!==state||state.touching)return;
      state.pendingSnap=false;
      const top=panel.scrollTop,max=Math.max(0,panel.scrollHeight-panel.clientHeight);
      if(top<=2||max-top<=2)return;
      const bounds=panel.getBoundingClientRect(),origin=bounds.top,padding=Math.ceil(header.getBoundingClientRect().height+7);
      const clamp=n=>Math.max(0,Math.min(max,Math.round(n)));
      const targets=[0,max];
      for(const card of body.querySelectorAll('.zok-pref-card'))targets.push(clamp(card.getBoundingClientRect().top-origin+top-padding));
      for(const mark of body.querySelectorAll('.zok-phase-snap-end'))targets.push(clamp(mark.getBoundingClientRect().bottom+top-bounds.bottom+7));
      for(const note of body.querySelectorAll(':scope>.zok-rank-note,:scope>.zok-pref-note'))targets.push(clamp(note.getBoundingClientRect().top-origin+top-padding));
      const nearest=targets.reduce((a,b)=>Math.abs(a-top)<=Math.abs(b-top)?a:b);
      if(Math.abs(nearest-top)>2)panel.scrollTo({top:nearest,behavior:'instant'});
    };
    state.onScroll=()=>{
      state.pendingSnap=true;clearTimeout(state.snapTimer);
      if(!state.touching)state.snapTimer=setTimeout(settle,180);
    };
    state.touchStart=()=>{state.touching=true;clearTimeout(state.snapTimer);};
    state.touchEnd=()=>{state.touching=false;if(state.pendingSnap)state.onScroll();};
    panel.addEventListener('touchstart',state.touchStart,{passive:true});
    panel.addEventListener('touchend',state.touchEnd,{passive:true});
    panel.addEventListener('touchcancel',state.touchEnd,{passive:true});
    panel.addEventListener('scroll',state.onScroll,{passive:true});
   }
   if(scroller===panel)panel.scrollTop=0;else{const y=panel.getBoundingClientRect().top-scroller.getBoundingClientRect().top;scroller.scrollTop+=y;}
   back.focus({preventScroll:true});
  });
 }
}
function styleForecastPanel(panel){
 panel.classList.add('zok-forecast-visual');
 // Integra el número de fase al requadre principal: no cal una segona capçalera.
 let phase='';
 for(const node of [...panel.children]){
  if(node.matches('h3.zok-phase-title')){phase=node.textContent.match(/^FASE\s+(\d+)/i)?.[1]||'';node.remove();continue}
  if(phase&&node.matches('.zok-phase-box')){
   const summary=node.querySelector(':scope > summary'),icon=summary?.querySelector(':scope > .zok-rank-icon');
   if(summary&&icon){const number=el('span','zok-phase-number',phase);number.title='Fase '+phase;number.setAttribute('aria-label',number.title);icon.replaceWith(number);}
  }
 }
 for(const note of [...panel.querySelectorAll(':scope > .zok-pref-note')]){
  const original=note.textContent;
  if(/^PRONÒSTIC PROVISIONAL/i.test(original))note.replaceWith(rankingCompactNote(original,'Pronòstic provisional · Més informació','zok-rank-provisional'));
  else if(/^Pronòstic segons l’apartat 3\.1\.1\.5|^Posicions simulades segons coeficients actuals/.test(original)){
   const compact=rankingCompactNote(original,'Criteris de simulació');let next=note.nextElementSibling;
   while(next&&!next.matches('.zok-phase-box'))next=next.nextElementSibling;
   const body=next?.querySelector(':scope > .zok-phase-body');
   if(body){body.prepend(compact);note.remove()}else note.replaceWith(compact);
  }
 }
 for(const card of panel.querySelectorAll('.zok-pref-card')){
  const heading=card.querySelector(':scope > h3');if(heading&&!heading.querySelector('.zok-rank-icon'))heading.prepend(rankingVisualIcon('group'));
  if(card.querySelector('.zok-pref-favorite')){card.classList.add('zok-rank-favorite-group');if(heading)heading.append(el('span','zok-rank-group-label','Equip favorit'));}
 }
 mountForecastOverview(panel);
}
function phaseBox(parent,title,description,open=false){
 const details=el('details','zok-phase-box'),summary=el('summary'),body=el('div','zok-phase-body'),parts=String(title).split(' · '),labels=el('span','zok-phase-labels');details.open=false;
 const icon=/campionat/i.test(parts[0])?'crown':/preferent|copa|elit/i.test(parts[0])?'cup':/rànquing|ranking/i.test(parts[0])?'rank':'group';
 labels.append(el('strong','',parts[0]));if(parts.length>1)labels.append(el('small','',parts.slice(1).join(' · ')));
 summary.append(rankingVisualIcon(icon),labels,rankingVisualIcon('chevron'));if(description)body.append(parent.closest('.zok-normativa-active')?el('p','zok-normativa-description',description):rankingCompactNote(description,'Detalls de la competició'));details.append(summary,body);parent.append(details);return body;
}
function forecastOrder(a,b){return b.coef-a.coef||(a.goalCoef===b.goalCoef?0:(b.goalCoef??-Infinity)-(a.goalCoef??-Infinity))||a.rank-b.rank;}
function markForecastParticipants(node,rows){node.dataset.forecastParticipants=JSON.stringify(rows.filter(Boolean).map(r=>[String(r.groupId||''),String(r.group||''),String(r.team||'')]));return node;}
function forecastTeam(parent,r,fmt,note){
 const line=el('div','zok-pref-team'+(r.favorite?' zok-pref-favorite':'')),info=el('div');
 info.append(el('strong','',r.team),el('small','',note||r.group+' · '+r.position+'a posició'));
 line.append(info,el('span','zok-pref-coef',fmt(r.coef,3)));parent.append(markForecastParticipants(line,[r]));
}
function projectedFinals(groups){
 const ranked=groups.map(g=>({number:g.number,rows:g.rows.slice().sort(forecastOrder)}));
 const cross=(a,b)=>ranked.map((g,i)=>({a:g.rows[a-1],b:ranked[(i+1)%ranked.length].rows[b-1],ga:g.number,gb:ranked[(i+1)%ranked.length].number}));
 return {champions:ranked.map(g=>({r:g.rows[0],g:g.number,pos:1})),championshipPlayoffs:cross(2,3),playoffs:cross(4,5),bottom:ranked.map(g=>({r:g.rows[5],g:g.number,pos:6}))};
}
function renderFinals(panel,rule,sim,fmt){
 if(!sim)return;
 const p=projectedFinals(sim.groups);
 panel.append(el('h3','zok-phase-title','FASE 3 · PRONÒSTIC COMPETICIONS FINALS'),el('div','zok-pref-note','Pronòstic segons l’apartat 3.1.1.5 de les especificacions 2026/2027. Posicions simulades amb els coeficients actuals; no són classificacions definitives.'));
 const champ=phaseBox(panel,'Campionat de Catalunya · 4 directes + 4 eliminatòries','Primers de cada grup i guanyadors de les eliminatòries a doble partit entre segons i tercers del grup següent. Tornada a pista del segon.');
 const direct=el('section','zok-pref-card zok-pref-direct-champions');
 direct.append(el('h3','','Accés directe · 4 equips (simulació)'));
 p.champions.forEach(x=>forecastTeam(direct,x.r,fmt,'Preferent '+x.g+' · 1a posició simulada'));
 champ.append(direct);
 for(const x of p.championshipPlayoffs){const card=el('section','zok-pref-card');card.append(el('h3','','Eliminatòria provisional · Campionat / Elit'));forecastTeam(card,x.a,fmt,'Preferent '+x.ga+' · 2a posició simulada');forecastTeam(card,x.b,fmt,'Preferent '+x.gb+' · 3a posició simulada');champ.append(card);}
 const elite=phaseBox(panel,'Copa Elit · 8 places condicionades','Escenari: 4 perdedors de les eliminatòries entre segons i tercers; 4 guanyadors de les eliminatòries entre quarts i cinquens. No es pronostiquen guanyadors.');
 const losers=el('section','zok-pref-card zok-pref-elite-losers');
 const losersHeading=el('h3');losersHeading.append(el('span','','4 perdedors del Campionat'));losers.append(losersHeading);
 p.championshipPlayoffs.forEach((x,i)=>{
  const pair=el('div','zok-pref-elite-pair'),names=el('div','zok-pref-elite-pair-names');
  pair.append(el('span','zok-pref-elite-number',String(i+1)));
  const first=el('strong',x.a.favorite?'zok-pref-elite-favorite-name':'',x.a.team),second=el('strong',x.b.favorite?'zok-pref-elite-favorite-name':'',x.b.team);
  names.append(first,el('span','zok-pref-elite-or','o'),second);pair.append(names);if(x.a.favorite||x.b.favorite)pair.classList.add('zok-pref-elite-favorite-pair');
  losers.append(markForecastParticipants(pair,[x.a,x.b]));
 });
 elite.append(losers);
 p.playoffs.forEach((x,i)=>{const card=el('section','zok-pref-card zok-pref-elite-playoff');card.append(el('h3','','Eliminatòria '+(i+1)+' · Copa Elit'));forecastTeam(card,x.a,fmt,'Preferent '+x.ga+' · 4a posició simulada');forecastTeam(card,x.b,fmt,'Preferent '+x.gb+' · 5a posició simulada');elite.append(card);});
 const ranking=phaseBox(panel,'Rànquing · posicions 17–20','Perdedors dels encreuaments entre quarts i cinquens.');
 for(const x of p.playoffs)ranking.append(markForecastParticipants(el('div','zok-pref-team',x.a.team+' / '+x.b.team),[x.a,x.b]));
 const bottom=phaseBox(panel,'Rànquing · posicions 21–24','Sisens de Preferent.');
 p.bottom.forEach(x=>forecastTeam(bottom,x.r,fmt,'Preferent '+x.g+' · 6a posició simulada'));
}
function renderPreferent(panel,result,fmt,historical=false){
 const observed=historicalPreferent[result.prefRule.league];
 const comparison=!!observed&&!!historical;
 panel.dataset.zokForecastFormat=comparison?'historical':'balanced';
 const exact=comparison&&matchesPreferentSlots(result.rows,result.prefRule,observed.groups);
 const adapted=comparison&&!exact&&observed.adapted&&matchesPreferentSlots(result.rows,result.prefRule,observed.adapted);
 const groups=comparison?(exact?observed.groups:adapted?observed.adapted:null):null;
 const sim=!comparison||groups?simulatePreferent(result.rows,result.prefRule,groups?preferentSlots(groups):null):null;
 panel.replaceChildren();
 const provisional='Es recalcula amb els resultats importats. Els grups només seran definitius quan es verifiqui el tancament de la fase i la distribució oficial FECAPA.';
 panel.append(el('h3','','PRONÒSTIC NOVA FASE · '+currentSeason));
 if(!observed)panel.append(el('div','zok-pref-note','PRONÒSTIC PROVISIONAL · '+provisional));
 panel.append(el('h3','zok-phase-title','FASE 2 · NOVES COMPETICIONS'));
 if(result.boundaryTie)panel.append(el('div','zok-pref-note','Empat exacte al tall de Preferent. L’ordre alfabètic és només visual; la darrera plaça no es pot confirmar.'));
 if(observed){
  const toolbar=el('div','zok-pref-tabs');toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Repartiment simulat · '+observed.label+'');
  for(const [enabled,label] of [[false,'Equilibrat'],[true,'Format 2025/26']]){
   const b=el('button',enabled===comparison?'active':'',label);b.type='button';b.setAttribute('aria-pressed',String(enabled===comparison));b.onclick=()=>{
    if(enabled===comparison)return;
    const scroller=panel.closest('.zok-ranking-scroll'),offset=scroller?.scrollTop;
    renderPreferent(panel,result,fmt,enabled);appendNationalYouthCircular(panel,result);filterTeamForecast(panel,result);styleForecastPanel(panel);
    if(scroller&&offset!=null)scroller.scrollTop=offset;
    panel.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
   };toolbar.append(b);
  }
  panel.append(toolbar);

 }
 if(!sim){panel.append(el('p','zok-pref-note',comparison?'El format de l’any passat no encaixa amb les dades actuals sense repetir grups d’origen. Prova el repartiment equilibrat.':'No hi ha prou dades vàlides o no s’ha trobat una distribució sense coincidències de grup d’origen.'));return;}
 const counts=new Map();for(const g of sim.groups)for(const r of g.rows)counts.set(r.position,(counts.get(r.position)||0)+1);
 const prefBox=phaseBox(panel,'Preferent · '+result.prefRule.places+' equips','Pronòstic provisional. 24 primers del rànquing, quatre grups de sis. Sorteig condicionat (3.1.1.2 i 3.1.1.5).',true);
 const details=observed?prefBox.querySelector('.zok-rank-note-full'):prefBox;
 details.append(el('div','zok-pref-note',result.prefRule.places+' equips · '+result.prefRule.groupCount+' grups de '+result.prefRule.groupSize+' · '+[...counts].sort((a,b)=>a[0]-b[0]).map(([p,n])=>n+' de '+p+'a posició').join(' · ')));
 if(observed){
  details.append(el('p','zok-pref-note','SIMULACIÓ · L’accés es projecta per posició del grup, PTS/PJ i GF/GC. Es procura equilibrar les posicions d’origen i no repetir cap grup d’origen. Els números només identifiquen grups d’exemple: no anticipen el sorteig oficial. '+provisional));
  if(comparison){
   const note=el('p','zok-pref-note','Proporcions observades de 1rs/2ns/3rs del 2025/26: '+describePreferentMix(observed.groups)+'. Els equips són de la temporada actual i el sorteig continua pendent.');
   if(observed.source){
    const link=el('a','',' Consulta l’arxiu 2025/26 ↗');link.href=observed.source;link.target='_blank';link.rel='noopener noreferrer';note.append(link);
   }
   details.append(note);
   if(adapted)details.append(el('p','zok-pref-note','Adaptació al repartiment actual: '+describePreferentMix(groups)+'. Ara hi ha 10 primers, 10 segons i 4 tercers; el 2025/26 n’hi havia 9, 9 i 6.'));
  }
 }
 const grid=el('div','zok-pref-grid');
 const order=sim.groups.slice().sort((a,b)=>b.mean-a.mean||a.number-b.number);
 for(const g of sim.groups){
  const card=el('section','zok-pref-card'),heading=el('h3','',(observed?'GRUP SIMULAT ':'PREFERENT ')+g.number),difficulty=el('div','zok-pref-difficulty','Dificultat: '+fmt(g.mean,3)+' / 3 · '+(order.indexOf(g)+1)+' de 4 (1 = més alta)');
  const bar=el('div','zok-pref-bar'),fill=el('div');fill.style.width=Math.max(0,Math.min(100,g.mean/3*100))+'%';bar.append(fill);card.append(heading);
  const infoBox=el('div','zok-pref-group-information');infoBox.hidden=true;
  const more=el('button','zok-pref-group-more','+');more.type='button';more.setAttribute('aria-label','Més informació del grup '+g.number);more.title=more.getAttribute('aria-label');more.setAttribute('aria-expanded','false');
  more.addEventListener('click',()=>{infoBox.hidden=!infoBox.hidden;more.textContent=infoBox.hidden?'+':'−';more.setAttribute('aria-expanded',String(!infoBox.hidden));more.setAttribute('aria-label',(infoBox.hidden?'Més informació':'Amaga la informació')+' del grup '+g.number);more.title=more.getAttribute('aria-label');});
  heading.append(more);card.append(infoBox);
  if(observed){
   const positions=[1,2,3].map(p=>g.rows.filter(r=>r.position===p).length);
   const origins=new Set(g.rows.map(r=>r.groupId||r.group));
   infoBox.append(el('small','zok-pref-note',positions[0]+' de 1a posició · '+positions[1]+' de 2a · '+positions[2]+' de 3a · '+origins.size+' grups d’origen'));
  }
  infoBox.append(difficulty,bar);
  for(const r of g.rows){
   const line=el('div','zok-pref-team'+(r.favorite?' zok-pref-favorite':'')),info=el('div'),team=el('strong','',r.team),origin=el('small','',r.group+' · '+r.position+'a posició · #'+r.rank);
   const fullOrigin=origin.textContent,groupNumber=String(r.group||'').match(/(?:GRUP\s+)?(\d+[A-Z]?)$/i);
   if(groupNumber){origin.title=fullOrigin;origin.textContent='Grup '+groupNumber[1]+' · '+r.position+({1:'r',2:'n',3:'r',4:'t'}[r.position]||'è')+' · #'+r.rank;}
   info.append(team,origin);line.append(info,el('span','zok-pref-coef',fmt(r.coef,3)));card.append(markForecastParticipants(line,[r]));
  }
  grid.append(card);
 }
 const competitionInfo=prefBox.querySelector(':scope>.zok-rank-note');
 prefBox.append(grid);
 if(competitionInfo)prefBox.append(competitionInfo);
 const difficultyExplanation=el('div','zok-pref-note','Dificultat = mitjana del coeficient PTS/PJ dels sis equips. Es compara el rendiment de la primera fase, no la probabilitat de victòria.');
 if(competitionInfo)competitionInfo.querySelector('.zok-rank-note-full')?.append(difficultyExplanation);
 else for(const info of grid.querySelectorAll('.zok-pref-group-information'))info.append(difficultyExplanation.cloneNode(true));
 const cupSim=renderRestOr(panel,result,fmt);
 renderFinals(panel,result.prefRule,sim,fmt);renderCupFinals(panel,cupSim,fmt);
}
function renderNormativa(panel,result){
 const competition=result.competition,rule=result.prefRule;
 panel.replaceChildren(el('h3','','NORMATIVA · '+competition+' · '+currentSeason),el('div','zok-pref-note','Documents de la temporada actual: '+(rule.confirmed?'verificats.':'no localitzats en la consulta del '+rule.checkedOn+'.')));
 const search=el('a','zok-pref-search','↻ Buscar circulars '+currentSeason),query='site:fcpatinatge.cat ("hoquei patins" OR "hoquei sobre patins") ("2026/2027" OR "2026/27" OR "2026-27" OR "26-27") (circular OR especificacions OR "bases de competició")';
 search.href='https://www.google.com/search?q='+encodeURIComponent(query);search.target='_blank';search.rel='noopener noreferrer';
 search.title='Cerca externa al domini oficial. Obrir-la no actualitza la verificació.';
 panel.append(search,el('h3','','Referència: temporada '+rule.reference));
 const items=[['Criteri de classificació · Bases generals 1.2.5','Primer, posició oficial del grup; després, punts per partit; finalment, gols a favor dividits pels gols en contra.'],['Primera fase OR · 3.1.1.2','24 equips accedeixen a Preferent; el 50% millor classificat dels restants, a Copa Catalana OR; la resta, a Grups Rànquing. El tall i l’arrodoniment de Copa Catalana no es donen per confirmats.'],['Segona fase Preferent','Quatre grups de sis. Sorteig procurant equilibrar les posicions d’origen i separar els equips que ja coincidien. Deu partits per equip.'],['Copa Catalana OR · 3.1.1.6','Grups de 8. Primers dels grups i millors segons (i tercers si escau) per a les eliminatòries.'],['Fases finals','3.1.1.5: primers directes, segons contra tercers del grup següent a doble partit; guanyadors al Campionat i perdedors a Copa Elit. Quarts contra cinquens a doble partit; sisens a rànquing.']];
 for(const [title,body] of items){const section=el('section','zok-pref-card');section.append(el('h3','',title),el('p','',body));panel.append(section);}
 const discrepancy=el('section','zok-pref-card');discrepancy.append(el('h3','','Nota de discrepància normativa'),el('p','','Especificacions 2026/2027, pàgines 17–19: l’apartat 3.1.1.5 estableix que els primers de Preferent accedeixen directament al Campionat de Catalunya i els segons i tercers disputen una eliminatòria a doble partit. L’apartat 3.1.3.1 conserva un redactat diferent: primers i segons directes al Campionat i tercers a Copa Elit. ZonaOK adopta el criteri específic del punt 3.1.1.5 per als seus pronòstics, pendent d’un eventual aclariment o circular federativa posterior.'));panel.append(discrepancy);
 for(const [title,href] of [['Especificacions FECAPA 2026/2027 (consultar web oficial) · apartats 3.1.1.2, 3.1.1.5 i 3.1.1.6','https://www.fcpatinatge.cat/wp-content/uploads/2026/09/ESPECIFICACIONS-BASES-26-27-2.pdf#page=17'],['Bases generals FECAPA 2026/2027 (consultar web oficial) · apartat 1.2.5, pàg. 7','https://www.fcpatinatge.cat/wp-content/uploads/2026/07/Bases-de-competicio-2026-2027_.pdf#page=7'],['Web oficial FECAPA','https://www.fcpatinatge.cat/']]){const a=el('a','zok-pref-doc',title+' ↗');a.href=href;a.target='_blank';a.rel='noopener noreferrer';panel.append(a);}
}
function filterTeamForecast(panel,result){
 const favorite=result.rows.find(r=>r.favorite);
 if(!favorite)return;
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
 const matches=node=>JSON.parse(node.dataset.forecastParticipants||'[]').some(([id,group,team])=>norm(team)===norm(favorite.team)&&(id&&favorite.groupId?String(id)===String(favorite.groupId):norm(group)===norm(favorite.group)));
 const relevant=node=>[...node.querySelectorAll('[data-forecast-participants]')].some(matches);
 const boxes=[...panel.querySelectorAll('.zok-phase-box')];
 for(const box of boxes.reverse())if(!relevant(box)&&box.dataset.zokKeepForecast!=='1')box.remove();
 // Keep the full field of opponents within each relevant competition; remove only unrelated competition boxes.
 const children=[...panel.children];
 for(let i=0;i<children.length;i++){const node=children[i];if(!node.classList.contains('zok-phase-title'))continue;let found=false;for(let j=i+1;j<children.length&&!children[j].classList.contains('zok-phase-title');j++){if(children[j].isConnected&&children[j].classList.contains('zok-phase-box'))found=true;}if(!found)node.remove();}
 const note=el('div','zok-rank-team-focus');note.append(rankingVisualIcon('shield'),el('strong','',favorite.team),el('small','','Participació prevista o condicionada'));
 panel.insertBefore(note,panel.children[1]||null);
 if(!panel.querySelector('.zok-phase-box'))panel.append(el('div','zok-pref-note','No hi ha cap destinació de fase identificada per a aquest equip amb les dades actuals.'));
}
let rankingTeamPickerId=0;
const matchSimulatorSelections=new Map();
function makeMatchSimulator(result,data){
 const key=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
 const box=el('section','zok-match-sim'),form=el('form','zok-match-sim-form'),fields=el('div','zok-match-sim-fields'),output=el('div','zok-match-sim-output');
 box.dataset.competition=result.competition||'';
 output.setAttribute('aria-live','polite');output.setAttribute('aria-atomic','true');
 const choices=[...new Map(result.rows.filter(x=>x.team&&x.group).map(r=>[key(r.team)+'|'+key(r.group),r])).values()].sort((a,b)=>a.team.localeCompare(b.team,'ca',{numeric:true})||a.group.localeCompare(b.group,'ca',{numeric:true}));
 const select=(label,items)=>{
  const wrap=el('label','zok-match-sim-field'),control=el('select');wrap.append(el('span','',label),control);
  for(const [value,name] of items){const option=el('option','',name);option.value=value;control.append(option);}
  fields.append(wrap);return control;
 };
 const choiceId=r=>r?key(r.team)+'|'+key(r.group):'';
 const scope=key(result.competition)+'|'+choices.map(choiceId).join(';');
 const saved=matchSimulatorSelections.get(scope);
 let nextTeamPickerId=0;
 const teamPicker=(label,initial=-1)=>{
  const wrap=el('div','zok-match-sim-field'),title=el('label','',label),input=el('input'),list=el('ul','zok-match-picker-list'),hint=el('small','zok-match-picker-empty','Cap equip trobat.');
  const id='zok-match-team-'+(++rankingTeamPickerId)+'-'+(++nextTeamPickerId);
  input.id=id;title.htmlFor=id;list.id=id+'-list';hint.hidden=true;list.hidden=true;
  input.type='text';input.placeholder='Escriu el nom…';input.autocomplete='off';input.spellcheck=false;
  input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-expanded','false');input.setAttribute('aria-controls',list.id);list.setAttribute('role','listbox');list.setAttribute('aria-label',label);
  const labelFor=r=>r.team+' · '+r.group;
  let selected=initial,active=-1,shown=[],buttons=[],touch=null;
  if(selected>=0)input.value=labelFor(choices[selected]);
  const close=()=>{list.hidden=true;hint.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1};
  const move=i=>{
   active=i;buttons.forEach((node,j)=>node.setAttribute('aria-selected',String(j===i)));
   const node=buttons[i];if(node){input.setAttribute('aria-activedescendant',node.id);node.scrollIntoView({block:'nearest'});}
  };
  const accept=i=>{selected=i;input.value=labelFor(choices[i]);close();input.dispatchEvent(new Event('change',{bubbles:true}));};
  const render=query=>{
   const tokens=key(query).split(' ').filter(Boolean);
   shown=choices.map((r,i)=>[r,i]).filter(([r])=>tokens.every(t=>key(labelFor(r)).includes(t)));active=-1;input.removeAttribute('aria-activedescendant');
   buttons=shown.map(([r,i])=>{
    const row=el('li','zok-match-picker-option');row.id=id+'-option-'+i;row.setAttribute('role','option');row.setAttribute('aria-selected','false');
    row.append(el('span','',r.team),el('small','',r.group));
    row.addEventListener('pointerdown',e=>{
     if(e.button!==0||e.isPrimary===false)return;
     // Keep the text field focused until the option is committed. A pan
     // still belongs to the scrollable list and cancels this pointer.
     e.preventDefault();
     if(e.pointerType!=='mouse')touch={id:e.pointerId,x:e.clientX,y:e.clientY};
    });
    row.addEventListener('pointercancel',()=>{touch=null;});
    row.addEventListener('pointerup',e=>{
     const tap=touch;touch=null;
     if(!tap||tap.id!==e.pointerId||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>10)return;
     accept(i);input.blur();
    });
    row.addEventListener('click',()=>{if(selected!==i||!list.hidden)accept(i);input.blur();});return row;
   });
   list.replaceChildren(...buttons);list.hidden=!buttons.length;hint.hidden=!!buttons.length;input.setAttribute('aria-expanded',String(!!buttons.length));list.scrollTop=0;
  };
  input.addEventListener('focus',()=>{render(selected<0?input.value:'');if(selected>=0)input.select();});
  input.addEventListener('click',()=>{if(list.hidden)render(selected<0?input.value:'');});
  input.addEventListener('input',()=>{selected=-1;render(input.value);input.dispatchEvent(new Event('change',{bubbles:true}));});
  input.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&input.getAttribute('aria-expanded')==='true'){e.preventDefault();e.stopPropagation();close();return;}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();if(list.hidden)render(selected<0?input.value:'');
    if(!shown.length)return;
    const i=active<0?(e.key==='ArrowDown'?0:shown.length-1):Math.max(0,Math.min(shown.length-1,active+(e.key==='ArrowDown'?1:-1)));
    move(i);return;
   }
   if(e.key==='Enter'&&!list.hidden&&(active>=0||(selected<0&&shown.length===1))){e.preventDefault();accept(shown[active<0?0:active][1]);}
  });
  // Keep the choices interactive on touch: leaving the input for an option must not hide it before its click.
  wrap.addEventListener('focusout',e=>{if(!touch&&e.relatedTarget&&!wrap.contains(e.relatedTarget))close();});
  const control={wrap,input,close,
   capture:()=>({selected,query:input.value}),
   restore:state=>{selected=state.selected;input.value=state.query;touch=null;close();},
   get value(){if(selected>=0)return choices[selected];const q=key(input.value);if(!q)return null;const exact=choices.filter(r=>key(r.team)===q||key(labelFor(r))===q);return exact.length===1?exact[0]:null;}};
  wrap.append(title,input,list,hint);fields.append(wrap);return control;
 };
 const favorite=choices.findIndex(r=>r.favorite),find=id=>choices.findIndex(r=>choiceId(r)===id),home=teamPicker('Primer equip',saved?find(saved.home):favorite),away=teamPicker('Segon equip',find(saved?.away)),venue=select('Pista',[['home','Casa del primer equip'],['neutral','Pista neutral']]);
 const swap=el('button','zok-match-sim-swap');
 swap.type='button';swap.title='Intercanvia el local i el visitant';swap.setAttribute('aria-label',swap.title);
 swap.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg>';
 fields.insertBefore(swap,away.wrap);
 if(saved?.venue==='neutral')venue.value='neutral';
 const remember=()=>matchSimulatorSelections.set(scope,{home:choiceId(home.value),away:choiceId(away.value),venue:venue.value});
 form.addEventListener('pointerdown',e=>{if(!e.target.closest('.zok-match-sim-field')){home.close();away.close();}});
 for(const [active,other] of [[home,away],[away,home]])active.input.addEventListener('focus',()=>other.close());
 venue.addEventListener('focus',()=>{home.close();away.close();});
 const run=el('button','zok-match-sim-run','Calcula el pronòstic');run.type='submit';run.disabled=choices.length<2;
 const note=(v,extra='')=>el('p','zok-pref-note'+(extra?' '+extra:''),v),percent=p=>(p*100).toLocaleString('ca-ES',{maximumFractionDigits:1})+'%';
 box.append(el('h3','','Pronòstic partit'),form,output);
 form.append(fields,run);
 if(choices.length<2)output.append(note('No hi ha dos equips disponibles en aquest rànquing.'));
 let serial=0;
 const syncSwap=()=>{swap.disabled=!home.input.value.trim()&&!away.input.value.trim();};
 const changed=()=>{remember();serial++;run.disabled=choices.length<2;box.classList.remove('has-result');output.replaceChildren();syncSwap();};
 for(const control of [home.input,away.input,venue])control.addEventListener('change',changed);
 syncSwap();
 swap.addEventListener('click',()=>{
  const shouldRecalculate=box.classList.contains('has-result')||(run.disabled&&choices.length>=2);
  const formerHome=home.capture(),formerAway=away.capture();
  home.restore(formerAway);away.restore(formerHome);changed();
  // Preserve the venue mode: "Casa del primer equip" now gives the new home side the advantage.
  if(shouldRecalculate&&home.value&&away.value&&key(home.value.team)!==key(away.value.team))form.requestSubmit(run);
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();const token=++serial;
  home.close();away.close();box.classList.remove('has-result');
  const h=home.value,a=away.value;
  if(!h||!a||key(h.team)===key(a.team)){output.replaceChildren(note('Tria dos equips diferents.'));return;}
  remember();
  if(typeof window.ZonaOKPrediction?.simulateMatch!=='function'){output.replaceChildren(note('El simulador no està disponible. Recarrega ZonaOK i torna-ho a provar.'));return;}
  run.disabled=true;output.replaceChildren(note('Carregant l’històric i calculant el pronòstic…'));
  try{
   const p=await window.ZonaOKPrediction.simulateMatch({home:h.team,away:a.team,homeGroup:h.group,awayGroup:a.group,venue:venue.value});
   if(token!==serial)return;
   if(!p.ok){
    output.replaceChildren(note(p.reason||'No hi ha prou dades per fer el pronòstic.'));
    if(Number.isInteger(p.nHome)&&Number.isInteger(p.nAway))output.append(note(h.team+': '+p.nHome+' partits · '+a.team+': '+p.nAway+' partits.'));
    return;
   }
   const result=el('section','zok-match-sim-result'),score=el('div','zok-match-sim-score'),headline=el('div','zok-match-sim-heading','Marcador exacte més probable · '+percent(p.top[0].p));
   const duel=el('div','zok-match-sim-duel'),badges=el('div','zok-match-sim-duel-badges'),middle=el('div','zok-match-sim-middle');
   badges.append(el('span','zok-match-sim-duel-tag',box.dataset.competition||'Pronòstic partit'),el('span','zok-match-sim-duel-fed','HC'));
   middle.append(el('b','',p.top[0].h+' : '+p.top[0].a),el('span','zok-match-sim-duel-status','Simulació'));
   const side=(r,historicalLogo)=>{
    const panel=el('div','zok-match-sim-side'),crest=el('span','zok-match-sim-crest'),official=data?.competitions?.[r.groupId]?.standings?.find(x=>x.team===r.team);
    const fallback=()=>crest.replaceChildren(rankingVisualIcon('shield'));
    const urls=[...new Set([official?.teamLogo,historicalLogo,window.ZonaOKFavoriteLogoFor?.(r.team)].flatMap(source=>{
     if(!source)return [];try{const u=new URL(source,document.baseURI);return ['https:','http:'].includes(u.protocol)?[u.href]:[];}catch{return [];}
    }))];
    if(!urls.length)fallback();
    else{
     const img=el('img');img.alt='';let i=0;
     const load=()=>{if(i<urls.length)img.src=urls[i++];else fallback();};
     img.addEventListener('error',load);crest.append(img);load();
    }
    panel.append(crest,el('span','zok-match-sim-team-name',r.team));return panel;
   };
   score.append(side(h,p.homeLogo),middle,side(a,p.awayLogo));duel.append(badges,score);
   const cards=el('div','zok-match-sim-probs'),bar=el('div','zok-match-sim-bar');bar.setAttribute('aria-hidden','true');
   for(const [key,label,value] of [['one','Guanya el primer',p.home],['draw','Empat',p.draw],['two','Guanya el segon',p.away]]){
    const metric=el('div','zok-match-sim-prob '+key),fill=el('span',key);fill.style.width=value*100+'%';
    metric.append(el('strong','',percent(value)),el('small','',label));cards.append(metric);bar.append(fill);
   }
   const scores=el('div','zok-match-sim-alternatives');
   for(const x of p.top.slice(1,4)){
    const alternative=el('div','zok-match-sim-alt');
    alternative.append(el('b','zok-match-sim-alt-score',x.h+' : '+x.a),el('small','zok-match-sim-alt-percent',percent(x.p)));scores.append(alternative);
   }
   result.append(duel,headline,bar,cards,el('div','zok-match-sim-heading','Altres marcadors possibles'),scores,el('small','',p.nHome+' i '+p.nAway+' partits analitzats · Cobertura '+p.coverage.toLowerCase()+(p.neutral?' · Pista neutral':'')));
   box.classList.add('has-result');
   const scorerSection=el('section','zok-match-sim-result'),scorerHost=el('div','zok-pred-scorers');
   const scorerHeading=el('div','zok-match-sim-heading zok-match-sim-scorer-head'),info=el('button','zok-sim-info','ⓘ'),detail=note('Gols previstos · % de marcar almenys un gol. Alineacions no confirmades. Simulació no oficial.'+(p.crossGroup?' Grups diferents: fiabilitat menor.':''),'zok-match-sim-caveat');
   info.type='button';info.title='Informació del pronòstic';info.setAttribute('aria-label',info.title);info.setAttribute('aria-expanded','false');
   detail.hidden=true;info.onclick=()=>{detail.hidden=!detail.hidden;info.setAttribute('aria-expanded',String(!detail.hidden));};
   scorerHeading.append(el('span','','Golejadors més probables'),info);
   scorerSection.append(scorerHeading,scorerHost,detail);
   output.replaceChildren(result,scorerSection);
   const scorerContext={home:h.team,away:a.team,homeGroup:h.group,awayGroup:a.group,homeLeagueId:data?.competitions?.[h.groupId]?.leagueId,awayLeagueId:data?.competitions?.[a.groupId]?.leagueId};
   if(typeof window.ZonaOKPrediction.renderSimulationScorers==='function')void window.ZonaOKPrediction.renderSimulationScorers(scorerHost,scorerContext,p,()=>token===serial);
   else scorerHost.append(note('No s’han pogut carregar les estadístiques individuals.'));
   box.closest('.zok-pref-panel')?.scrollTo(0,0);
  }catch{if(token===serial)output.replaceChildren(note('No s’ha pogut carregar l’històric. Torna-ho a provar.'));}
  finally{if(token===serial)run.disabled=false;}
 });
 return box;
}
function favoriteRankingIcon(kind){
 const paths={
  rank:'<path d="M10 5h11M10 12h11M10 19h11" stroke="#b6d2e5"/><g fill="currentColor" stroke="none" font-family="system-ui,sans-serif" font-size="7" font-weight="800"><text x="2" y="7">1</text><text x="2" y="14">2</text><text x="2" y="21">3</text></g>',
  phase:'<path d="M4 3v18h17M8 16l4-6 4 3 5-9m-5 0h5v5" stroke="currentColor"/>',
  match:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 4v16M3 9h3v6H3m18-6h-3v6h3"/><circle cx="12" cy="12" r="3"/>',
  rules:'<path d="M5 3h7a4 4 0 0 1 4 4v14a4 4 0 0 0-4-4H5zm11 18a4 4 0 0 1 4-4h1V3h-1a4 4 0 0 0-4 4M8 7h4M8 11h4"/>',
  pdf:'<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 14l4 4 4-4m-4-4v8"/>'
 };
 const icon=el('span','zok-ranking-quick-icon');icon.setAttribute('aria-hidden','true');
 icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(paths[kind]||paths.rank)+'</svg>';return icon;
}
function iconifyFavoriteRankingButton(button,label,kind){
 button.title=label;button.setAttribute('aria-label',label);const short={rank:'Rànq.',phase:'Fases',match:'Partit',rules:'Regles',pdf:'PDF'}[kind]||label;button.replaceChildren(favoriteRankingIcon(kind),el('span','zok-ranking-quick-label',short));
}
// En mòbil, només un gest horitzontal intencionat sobre les dades mou les
// columnes numèriques. El desplaçament vertical continua sent natiu.
function fitQuickRankingNames(scroll){
 const table=scroll?.querySelector('.zok-ranking-table-hc');
 if(!table)return;
 const items=[...table.querySelectorAll('.zok-ranking-team-oneline')];
 if(!items.length)return;
 const fit=()=>{
  if(!scroll.isConnected||scroll.clientWidth<1)return;
  // Budget the rank and both coefficient cells before assigning the team width.
  const rank=Math.ceil(parseFloat(getComputedStyle(table).getPropertyValue('--rank-width'))||39);
  const widths=[3,4].map((column,i)=>{
   let max=i===0?66:76;
   for(const node of table.querySelectorAll('tbody td:nth-child('+column+') .zok-ranking-points')){
    const cell=node.parentElement,css=getComputedStyle(cell);
    max=Math.max(max,Math.ceil(node.getBoundingClientRect().width+parseFloat(css.paddingLeft)+parseFloat(css.paddingRight)+2));
   }
   return max;
  });
  const available=Math.floor(scroll.clientWidth-rank-widths[0]-widths[1]-8);
  table.style.setProperty('--zok-ranking-team-width',Math.max(70,Math.min(275,available))+'px');
  table.style.setProperty('--zok-ranking-coef-width',widths[0]+'px');
  table.style.setProperty('--zok-ranking-gfcoef-width',widths[1]+'px');
  // Some WebKit table layouts allocate more than the nominal cell width. Verify the actual edge.
  for(let n=0;n<3;n++){const cell=table.tHead?.rows[0]?.cells[3];if(!cell)break;const excess=Math.ceil(cell.getBoundingClientRect().right-scroll.getBoundingClientRect().right+scroll.scrollLeft);if(excess<=0)break;const w=parseFloat(table.style.getPropertyValue('--zok-ranking-team-width'));table.style.setProperty('--zok-ranking-team-width',Math.max(54,w-excess-2)+'px');}
  for(const item of items){
   const text=item.firstElementChild;if(!text)continue;
   item.style.removeProperty('font-size');text.style.transform='none';text.style.removeProperty('width');text.style.removeProperty('text-overflow');text.style.removeProperty('overflow');
   if(text.scrollWidth>item.clientWidth&&item.clientWidth>0){
    const ratio=item.clientWidth/text.scrollWidth;
    if(ratio>=.87)text.style.transform='scaleX('+ratio+')';
    else{text.style.width='100%';text.style.overflow='hidden';text.style.textOverflow='ellipsis';}
   }
  }
 };
 fit();requestAnimationFrame(fit);
 scroll.zokFitRanking=fit;
 if(typeof ResizeObserver==='function'){
  const ob=new ResizeObserver(()=>{if(!scroll.isConnected)ob.disconnect();else fit();});
  ob.observe(scroll);
  const d=scroll.closest('.zok-ranking-dialog');d?.addEventListener('close',()=>ob.disconnect(),{once:true});
 }
}
function lockFavoriteRankingScroll(scroll){
 if(!scroll||scroll.dataset.zokAxisLock)return;
 scroll.dataset.zokAxisLock='1';
 let gesture=null;
 scroll.addEventListener('touchstart',event=>{
  if(event.touches.length!==1){gesture=null;return;}
  const t=event.touches[0],cell=event.target.closest('td,th');
  gesture={x:t.clientX,y:t.clientY,left:Math.max(0,scroll.scrollLeft),numeric:!!cell&&cell.cellIndex>=2,axis:null};
 },{passive:true});
 scroll.addEventListener('touchmove',event=>{
  if(!gesture||event.touches.length!==1){gesture=null;return;}
  const t=event.touches[0],dx=t.clientX-gesture.x,dy=t.clientY-gesture.y;
  if(!gesture.axis){
   if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
   gesture.axis=Math.abs(dx)>Math.abs(dy)*1.3?'x':'y';
  }
  if(gesture.axis==='x'){
   if(event.cancelable)event.preventDefault();
   if(gesture.numeric)scroll.scrollLeft=Math.max(0,Math.min(scroll.scrollWidth-scroll.clientWidth,gesture.left-dx));
  }
 },{passive:false});
 const end=()=>{gesture=null;};
 scroll.addEventListener('touchend',end,{passive:true});
 scroll.addEventListener('touchcancel',end,{passive:true});
}
function mountFavoriteRankingToolbar(d,tabs,pdfButton,labels,kinds,position=null,team="",projected=false){
 if(!d.classList.contains('zok-ranking-quick'))return;
 const toolbar=el('div','zok-ranking-quick-toolbar');toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Controls del rànquing');
 tabs.classList.add('zok-ranking-icon-tabs');tabs.before(toolbar);toolbar.append(tabs);
 [...tabs.querySelectorAll('button')].forEach((b,i)=>iconifyFavoriteRankingButton(b,labels[i],kinds[i]));
 if(pdfButton){iconifyFavoriteRankingButton(pdfButton,'Descarregar el rànquing en PDF','pdf');toolbar.append(pdfButton)}
 if(Number.isInteger(position)&&position>0){
  const ordinal=String(position)+({1:'r',2:'n',3:'r',4:'t'}[position]||'è');
  const badge=el('span','zok-ranking-toolbar-position',ordinal);
  if(ordinal.length>3)badge.classList.add('zok-ranking-position-long');
  badge.title=(team?team+' · ':'')+position+'a posició'+(projected?' prevista':'');
  badge.setAttribute('aria-label',badge.title);badge.setAttribute('role','img');
  toolbar.append(badge);toolbar.classList.add('zok-ranking-toolbar-has-position');
 }
 d.classList.add('zok-ranking-quick-ready');
 const listing=d.querySelector('.zok-ranking-scroll:not(.zok-pref-panel)');lockFavoriteRankingScroll(listing);fitQuickRankingNames(listing);
}
function mountPreferentTabs(d,scroll,foot,pdfButton,result,fmt,data,initialTab=0){
 const tabs=el('div','zok-pref-tabs'),panel=el('div','zok-ranking-scroll zok-pref-panel'),notice=el('div','zok-pref-warning',result.otherRule?'Format de fase posterior pendent de confirmació.':result.girRule?'AVÍS: Circular territorial '+result.girRule.territory+' 2026/2027 no localitzada. Ordre provisional; fases següents pendents de normativa.':result.tgnRule?'Circular núm. 1/HP Tarragona 2026/2027 · Pronòstic provisional.':preferentSourceWarning(result.prefRule||result.plataRule||result.femRule||result.seniorRule||result.bcnRule||result.tgnRule||result.girRule||result.otherRule));tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Vistes de la competició');
 d.classList.add('zok-ranking-tabs-fixed');d.insertBefore(tabs,scroll);d.insertBefore(panel,foot);
 d.addEventListener('close',()=>closeForecastDetail(panel,false),{once:true});
 // Move ranking-only context below the tabs into its own scrolling content.
 const meta=d.querySelector('.zok-ranking-meta'),bands=d.querySelector('.zok-ranking-bands');
 if(bands)scroll.prepend(bands);
 const favorite=result.rows.find(r=>r.favorite);
 if(meta&&d.classList.contains('zok-ranking-quick')){meta.remove();}
 else if(meta){
  const details=el('details','zok-ranking-list-context');
  const label=favorite?favorite.team+(Number.isInteger(favorite.rank)?' · '+favorite.rank+'a posició':''):'Dades del rànquing';
  details.append(el('summary','',label),meta);scroll.prepend(details);
 }
 panel.hidden=true;panel.style.display='none';
 tabs.classList.add('zok-match-tabs');
 const labels=['Rànquing','Pronòstic nova fase','Pronòstic partit','Normativa'],buttons=[];let simulator=null;
 function select(index){
  closeForecastDetail(panel,false);panel.classList.remove('zok-phase-overview');
  d.classList.toggle('zok-match-sim-active',index===2);
  panel.classList.toggle('zok-normativa-active',index===3);
  d.classList.toggle('zok-ranking-list-active',index===0);
  buttons.forEach((b,j)=>{b.setAttribute('aria-selected',String(index===j));b.classList.toggle('active',index===j);});
  scroll.hidden=index!==0;scroll.style.display=index===0?'':'none';if(index===0){scroll.scrollLeft=0;requestAnimationFrame(()=>scroll.zokFitRanking?.());}panel.hidden=index===0;panel.style.display=index===0?'none':'block';
  try{if(index===1){if(result.prefRule)renderPreferent(panel,result,fmt,panel.dataset.zokForecastFormat?panel.dataset.zokForecastFormat==='historical':Boolean(data));else (result.femRule?renderFemForecast:result.seniorRule?renderSeniorForecast:result.bcnRule?renderBcnForecast:result.tgnRule?renderTgnForecast:result.girRule?renderGirForecast:result.otherRule?renderOtherForecast:renderPlataForecast)(panel,result,fmt,data);}if(index===1){appendNationalYouthCircular(panel,result);filterTeamForecast(panel,result);styleForecastPanel(panel);}if(index===2||index===3)panel.classList.remove('zok-forecast-visual');if(index===2){if(!simulator)simulator=makeMatchSimulator(result,data);panel.replaceChildren(simulator);}if(index===3)(result.prefRule?renderNormativa:result.femRule?renderFemNormativa:result.seniorRule?renderSeniorNormativa:result.bcnRule?renderBcnNormativa:result.tgnRule?renderTgnNormativa:result.girRule?renderGirNormativa:result.otherRule?renderOtherNormativa:renderPlataNormativa)(panel,result);if(index===3)appendNationalYouthCircular(panel,result,true);/* Normativa ja mostra la seva font i advertiments específics: no repetir l’avís de pronòstic. */}catch(error){console.error('ZonaOK: error en pronòstic',error);panel.replaceChildren(el('div','zok-pref-note','No s’ha pogut generar aquesta consulta. Torna a obrir la finestra per reintentar-ho.'));}panel.scrollTop=0;
 }
 labels.forEach((label,index)=>{const b=el('button','',label);b.type='button';b.setAttribute('role','tab');b.addEventListener('click',()=>select(index));buttons.push(b);tabs.append(b);});mountFavoriteRankingToolbar(d,tabs,pdfButton,labels,['rank','phase','match','rules'],favorite?.rank,favorite?.team);select(initialTab===1?1:0);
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
 const finish=()=>{txt(result.girRule?result.girRule.territory+': ordre provisional, normativa pendent.':result.tgnRule?'Pronòstic territorial Tarragona provisional.':result.bcnRule?'Pronòstic territorial Barcelona provisional.':result.seniorRule?'Pronòstic sènior provisional; elegibilitat pendent.':result.femRule?result.femRule.section+': ordre de posició del grup; previsió de fases finals no oficial.':result.prefRule?'Preferent provisional: daurat (primers), blau (segons), granat (resta fins al tall).':'Daurat fosc: primers  |  Blau: segons  |  Granat: 4 millors tercers  |  Ordre: posició, PTS/PJ i GF/GC',margin,568,8);txt('Pàgina '+(pages.length+1),W-90,568,8);pages.push(cmds.join('\n')+'\n');};
 start();
 result.rows.forEach((r,i)=>{const team=wrap(r.team,34),group=wrap(r.group+(r.position==null?'':' · '+r.position+'è'),43),h=Math.max(24,team.length*10+group.length*9+5);if(y+h>550){finish();start();}
 const color=r.tier==='first'?'0.985 0.968 0.928':r.tier==='second'?'0.936 0.963 0.982':r.tier==='third'?'0.984 0.936 0.950':i%2?'0.972 0.979 0.987':'1 1 1',ink='0.08 0.15 0.22';rect(margin,y,total,h,color);if(r.favorite)rect(margin,y,3,h,'0.80 0.55 0.10');
 const vals=[r.rank==null?'-':String(r.rank),'',fmt(r.coef,3),fmt(r.goalCoef,3),fmt(r.pj),fmt(r.pg),fmt(r.pe),fmt(r.pp),fmt(r.pts),fmt(r.gf),fmt(r.gc),fmt(r.dg)];let x=margin;vals.forEach((v,j)=>{if(j===1){team.forEach((line,k)=>txt(line,x+4,y+10+k*10,8.5,!!r.tier||r.favorite,ink));group.forEach((line,k)=>txt(line,x+4,y+10+team.length*10+k*9,7,false,ink));}else txt(v,x+4,y+12,8,!!r.tier||r.favorite,ink);x+=widths[j]});y+=h;});
 finish();
 const objs=['','<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const kids=[];pages.forEach(stream=>{const id=objs.length;kids.push(id+' 0 R');objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id+1} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);});objs[2]=`<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`;
 let pdf='%PDF-1.4\n',offsets=[0];for(let i=1;i<objs.length;i++){offsets[i]=pdf.length;pdf+=`${i} 0 obj\n${objs[i]}\nendobj\n`;}const xref=pdf.length;pdf+=`xref\n0 ${objs.length}\n0000000000 65535 f \n`+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return pdf;
}
function ensureRankingStyle(){
 if(!document.getElementById('zok-ranking-style')){
 const style=document.createElement('style');style.id='zok-ranking-style';style.textContent=`.zok-ranking-dialog{--zok-rank-safe-top:max(60px,calc(env(safe-area-inset-top,0px) + 14px));--zok-rank-safe-bottom:max(24px,calc(env(safe-area-inset-bottom,0px) + 10px));position:fixed;inset:var(--zok-rank-safe-top) 0 var(--zok-rank-safe-bottom);margin:auto;width:min(96vw,1000px);max-width:96vw;height:min(950px,calc(100vh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom)));height:min(950px,calc(100dvh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom)));max-height:calc(100vh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom));max-height:calc(100dvh - var(--zok-rank-safe-top) - var(--zok-rank-safe-bottom));box-sizing:border-box;padding:0;overflow:hidden;border:1px solid #52738a;border-radius:16px;background:#0c263c;color:#ecf5ff;box-shadow:0 20px 70px #000a;color-scheme:dark;font:inherit;font-size:14px}
.zok-ranking-dialog[open]{display:flex;flex-direction:column}
.zok-ranking-dialog::backdrop{background:#03172bd9}
body.zok-tournament-in-app .zok-ranking-dialog.zok-tournament-in-app-view[open]{
 width:min(100%,1000px);box-shadow:none;background:#0d2b40;overflow:hidden;
}
.zok-ranking-dialog.zok-tournament-in-app-view .zok-ranking-head{padding:5px 8px;gap:6px}
.zok-ranking-head>.zok-ranking-back{flex:0 0 42px;min-width:42px;width:42px;height:40px;color:#ffca66}
.zok-ranking-head>.zok-ranking-back svg{display:block;pointer-events:none}
.zok-ranking-dialog.zok-tournament-in-app-view .zok-ranking-scroll{min-height:0;overscroll-behavior:contain}

.zok-ranking-head{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:#12344d;border-bottom:1px solid #52738a}
.zok-ranking-head strong{color:#fbc252;font-size:clamp(14px,4.2vw,19px);line-height:1.2;min-width:0}
.zok-ranking-head button{flex:0 0 34px;min-width:34px;height:36px;border:1px solid #7597b0;border-radius:9px;background:#183d5b;color:#fff;font-size:24px;line-height:1;padding:0;display:grid;place-items:center;cursor:pointer}
.zok-ranking-head strong{flex:1}.zok-ranking-head .zok-ranking-pdf{flex:0 0 auto;min-width:48px;padding:0 7px;font-size:14px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:4px}.zok-ranking-head .zok-ranking-pdf:disabled{opacity:.45;cursor:default}
.zok-ranking-head button:focus-visible{outline:2px solid #fbc252;outline-offset:2px}
.zok-ranking-meta{flex:none;margin:9px 10px 8px;padding:9px 10px;border:1px solid #45627a;border-radius:11px;background:#173950;font-size:14px;line-height:1.4;color:#ecf5ff}
.zok-ranking-meta strong{display:block;color:#fbc252;font-size:14px;margin-bottom:3px}
.zok-ranking-meta .zok-ranking-selected{font-weight:750;color:#ffe1a1}
.zok-ranking-meta .zok-ranking-source{color:#b9cddd;font-size:14px;line-height:1.35;margin-top:4px}
.zok-ranking-scroll{flex:1;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;margin:0 8px;border:1px solid #45627a;border-radius:10px;scrollbar-width:thin;scrollbar-color:#52738a #0c263c}
.zok-ranking-table{--rank-width:33px;width:100%;border-collapse:separate;border-spacing:0;font-size:14px;white-space:nowrap;color:#ecf5ff;font-variant-numeric:tabular-nums}
.zok-ranking-table th,.zok-ranking-table td{box-sizing:border-box;padding:7px 7px;border-bottom:1px solid #34536d;text-align:right;background:#102d45}
.zok-ranking-table tbody tr:nth-child(even) td{background:#14364e}
.zok-ranking-table th{position:sticky;top:0;background:#214966;color:#d6e7f3;font-size:14px;font-weight:750;z-index:3;border-bottom:1px solid #52738a}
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
.zok-ranking-group{display:block;color:#9fbed2;font-size:14px;line-height:1.25;margin-top:2px;font-weight:500}
.zok-ranking-table tr.zok-ranking-first .zok-ranking-group,.zok-ranking-table tr.zok-ranking-second .zok-ranking-group,.zok-ranking-table tr.zok-ranking-third .zok-ranking-group{color:inherit;opacity:.85}
.zok-ranking-foot{flex:none;padding:9px 12px 10px;background:#0c263c;color:#b9cddd;font-size:14px;line-height:1.4}
@media(min-width:701px) and (min-height:501px){.zok-ranking-dialog{--zok-rank-safe-top:max(24px,calc(env(safe-area-inset-top,0px) + 12px));--zok-rank-safe-bottom:max(24px,env(safe-area-inset-bottom,0px))}}
@media(max-height:500px) and (orientation:landscape){.zok-ranking-dialog{--zok-rank-safe-top:max(18px,calc(env(safe-area-inset-top,0px) + 10px));--zok-rank-safe-bottom:max(12px,env(safe-area-inset-bottom,0px))}.zok-ranking-head{padding:5px 9px}.zok-ranking-meta{margin:4px 8px;padding:4px 8px}.zok-ranking-foot{padding:4px 8px}}
@media(max-width:480px){.zok-ranking-head{padding:6px 9px}.zok-ranking-meta{margin:5px 8px;padding:6px 8px}.zok-ranking-foot{padding:6px 9px}.zok-ranking-table{--rank-width:29px;font-size:14px}.zok-ranking-table th,.zok-ranking-table td{padding:6px 5px}.zok-ranking-table th:nth-child(2),.zok-ranking-table td:nth-child(2){min-width:108px;width:115px;max-width:135px}.zok-ranking-group{font-size:14px}.zok-ranking-scroll{margin:0 6px}}
.zok-pref-tabs{display:flex;flex:none;gap:5px;margin:0 10px 8px}
.zok-pref-tabs button{flex:1;min-width:0;padding:8px 3px;border:1px solid #52738a;border-radius:8px;background:#173950;color:#d9e8f4;font:inherit;font-size:clamp(14px,2.7vw,14px);font-weight:750;cursor:pointer}
.zok-pref-tabs button.active{background:#fbc252;color:#142c40;border-color:#fbc252}
.zok-pref-tabs.zok-match-tabs button{min-height:44px;line-height:1.15;overflow-wrap:normal}
@media(max-width:480px){.zok-pref-tabs.zok-match-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
.zok-match-sim{display:grid;gap:8px;min-width:0}
.zok-match-sim>h3{margin:0;color:#ffcc6a}
.zok-match-sim>p,.zok-match-sim-output>p{margin:0}
.zok-match-sim-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.zok-match-sim-field{display:grid;gap:4px;min-width:0;color:#d9e8f4;font-size:14px;font-weight:750}
.zok-match-sim-field:last-child{grid-column:1/-1}
.zok-match-sim-field select,.zok-match-sim-run{box-sizing:border-box;width:100%;min-width:0;min-height:44px;border:1px solid #52738a;border-radius:8px;background:#173950;color:#eff8ff;padding:7px;font:inherit;font-size:16px}
.zok-match-sim-run{margin-top:7px;color:#10283c;background:#fbc252;border-color:#fbc252;font-weight:850;cursor:pointer}
.zok-match-sim-run:disabled{opacity:.55;cursor:default}
.zok-match-sim-output{display:grid;gap:7px}
.zok-match-sim-result{display:grid;gap:7px;border:1px solid #52738a;border-radius:9px;padding:8px;background:#12384e}
.zok-match-sim-heading{font-size:14px;font-weight:800;color:#d9e8f4}
.zok-match-sim-score,.zok-match-sim-probs{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.8fr) minmax(0,1fr);gap:4px;align-items:center;text-align:center;overflow-wrap:anywhere}
.zok-match-sim-score b{font-size:clamp(20px,7vw,36px);color:#ffd47d;white-space:nowrap;font-variant-numeric:tabular-nums}
.zok-match-sim-score strong{font-size:clamp(14px,3vw,16px)}
.zok-match-sim-probs{grid-template-columns:repeat(3,minmax(0,1fr))}
.zok-match-sim-prob{display:grid;gap:3px;border:1px solid #42627b;border-radius:7px;padding:5px 2px;background:#102e43}
.zok-match-sim-prob strong{font-size:clamp(14px,4vw,17px)}
.zok-match-sim-prob small,.zok-match-sim-result>small{font-size:14px;color:#d9e8f4}
.zok-match-sim-bar{display:flex;height:6px;overflow:hidden;border-radius:8px}
.zok-match-sim-bar .one{background:#68d99b}.zok-match-sim-bar .draw{background:#fbc252}.zok-match-sim-bar .two{background:#f3848d}
.zok-match-sim-prob.one strong{color:#8ce5b3}.zok-match-sim-prob.draw strong{color:#ffd47d}.zok-match-sim-prob.two strong{color:#ffa4a9}
.zok-match-sim-alternatives{display:flex;flex-wrap:wrap;gap:4px;font-size:14px;color:#eef8ff}
.zok-match-sim-alternatives span{border:1px solid #42627b;border-radius:6px;padding:4px 5px}
.zok-match-sim-fields{gap:9px}
.zok-match-sim-field{position:relative}
.zok-match-sim .zok-match-sim-field :is(input,select){
 box-sizing:border-box;width:100%;min-width:0;height:52px;min-height:52px;min-inline-size:0;
 border:1px solid #60839a;border-radius:9px;background:#173950;color:#eff8ff;padding:0 10px;
 font:400 14px/1.2 system-ui,sans-serif;
}
/* Preserve the iOS keyboard zoom threshold during text entry only. */
@supports (-webkit-touch-callout:none){.zok-match-sim .zok-match-sim-field input:focus{font-size:16px}}
.zok-match-sim .zok-match-sim-field input::placeholder{color:#bbcedd;opacity:1}
.zok-match-sim .zok-match-sim-field :is(input,select):focus-visible{outline:2px solid #ffc252;outline-offset:1px}
.zok-match-picker-list,.zok-match-picker-empty{position:absolute;z-index:2;inset:100% 0 auto;min-width:0;margin:3px 0 0;padding:4px;background:#102e43;border:1px solid #60839a;border-radius:8px;box-shadow:0 7px 16px #04142270}
.zok-match-picker-list{max-height:min(230px,35dvh);overflow-y:auto;overscroll-behavior:contain;list-style:none;touch-action:pan-y}
.zok-match-picker-option{display:grid;align-content:center;min-height:46px;padding:5px 7px;border-radius:5px;font:400 14px/1.2 system-ui,sans-serif;color:#f0f7ff;overflow-wrap:anywhere;cursor:pointer}
.zok-match-picker-option+li{border-top:1px solid #3e6178}
.zok-match-picker-option small,.zok-match-picker-empty{color:#c3d6e5;font:400 14px/1.3 system-ui,sans-serif}
.zok-match-picker-option:hover,.zok-match-picker-option[aria-selected="true"]{background:#265472}
.zok-match-sim-duel{--zok-sim-crest:clamp(38px,13vw,73px);display:grid;gap:12px;padding:clamp(9px,3vw,16px);border:1px solid #648498;border-inline-start:4px solid #24aeda;border-radius:13px;background:radial-gradient(circle at 100% 0%,#eaf6ff 0 25%,#dfeef7 25% 35%,transparent 35%),#d4e5ef;color:#143d5b}
.zok-match-sim-duel-badges{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.zok-match-sim-duel-tag,.zok-match-sim-duel-fed,.zok-match-sim-duel-status{border-radius:8px;background:#143d5b;color:#ffca63;padding:4px 7px;font-size:14px;font-weight:800;text-align:center}
.zok-match-sim-duel-fed{background:#25addc;color:#10283c}
.zok-match-sim-score{grid-template-columns:minmax(0,1fr) minmax(0,.82fr) minmax(0,1fr);align-items:start;gap:6px}
.zok-match-sim-side,.zok-match-sim-middle{display:grid;grid-template-rows:var(--zok-sim-crest) auto;justify-items:center;min-width:0;gap:5px}
.zok-match-sim-crest{box-sizing:border-box;width:var(--zok-sim-crest);height:var(--zok-sim-crest);display:grid;place-items:center;background:#fff9;border:1px solid white;border-radius:11px;padding:4px;color:#143d5b}
.zok-match-sim-crest :is(img,svg){display:block;width:100%;height:100%;object-fit:contain}
.zok-match-sim-score b{align-self:center;font-size:clamp(21px,7vw,47px);color:#143d5b}
.zok-match-sim-team-name{font-size:clamp(14px,3.2vw,15px);font-weight:500;line-height:1.2;overflow-wrap:anywhere}
.zok-match-sim-duel-status{border-radius:999px;background:#fff8;color:#143d5b;line-height:1.1}
.zok-match-sim .zok-match-sim-result>.zok-match-sim-heading{margin-top:2px}
/* Simulator is a single screen: the ranking summary stays on the ranking tabs. */
.zok-ranking-dialog.zok-match-sim-active .zok-ranking-meta{display:none!important}
.zok-ranking-dialog.zok-ranking-tabs-fixed .zok-pref-tabs{margin-block:5px;flex:none}
.zok-ranking-dialog.zok-ranking-tabs-fixed .zok-ranking-foot{display:none!important}
.zok-ranking-dialog.zok-ranking-tabs-fixed .zok-ranking-scroll{margin-block-end:6px}
.zok-ranking-list-context{margin:4px 5px 5px;border:1px solid #337c9b;border-radius:8px;background:#102f46;color:#dcebf5}
.zok-ranking-list-context>summary{cursor:pointer;padding:5px 7px;font-size:14px;line-height:1.15;font-weight:720;overflow-wrap:normal}
.zok-ranking-list-context>.zok-ranking-meta{margin:1px 5px 5px!important}
.zok-ranking-dialog.zok-ranking-tabs-fixed .zok-ranking-bands{margin-inline:5px}
.zok-ranking-dialog.zok-ranking-tabs-fixed .zok-pref-warning{margin:0 0 7px}
.zok-ranking-dialog.zok-match-sim-active .zok-pref-panel{padding:7px}
.zok-match-sim{gap:6px}
.zok-match-sim>h3{display:none}
.zok-match-sim-intro{font-size:14px;line-height:1.2}
.zok-match-sim.has-result .zok-match-sim-intro{display:none}
.zok-match-sim-fields{grid-template-columns:minmax(0,1fr) 44px minmax(0,1fr);gap:5px 6px}
.zok-match-sim-swap{display:grid;place-items:center;align-self:end;width:44px;height:44px;
 margin:0;padding:0 0 0 1px;border:1px solid #60839a;border-radius:9px;background:#204969;color:#ffd47d;
 cursor:pointer;touch-action:manipulation;box-sizing:border-box}
.zok-match-sim-swap:focus-visible{outline:2px solid #ffd47d;outline-offset:2px}
.zok-match-sim-swap:disabled{opacity:.55;cursor:default}
.zok-match-sim-swap>svg{display:block;pointer-events:none}
.zok-match-sim-field{gap:3px}
.zok-match-sim .zok-match-sim-field :is(input,select){height:48px;min-height:48px}
.zok-match-sim-run{min-height:44px;margin-top:5px}
.zok-match-sim-result,.zok-match-sim-output{gap:5px}
.zok-match-sim-result{padding:6px}
.zok-match-sim-duel{--zok-sim-crest:clamp(34px,7dvh,64px);padding:8px;gap:6px}
.zok-match-sim-duel-badges :is(.zok-match-sim-duel-tag,.zok-match-sim-duel-fed){padding:3px 6px}
.zok-match-sim-prob{gap:1px}
.zok-match-sim-heading{font-size:14px;line-height:1.15}
.zok-match-sim-result>small{font-size:14px;line-height:1.2}
.zok-match-sim-alternatives{font-size:14px}
.zok-match-sim-alternatives span{padding:2px 4px}
.zok-match-sim-output .zok-match-sim-caveat{font-size:14px;line-height:1.2}
/* Alternative scores keep their own visual weight, with extra room on taller panels. */
.zok-match-sim .zok-match-sim-alternatives{
 display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;text-align:center;
}
.zok-match-sim-alt{
 display:grid;justify-items:center;align-content:center;gap:2px;min-inline-size:0;min-block-size:36px;
 border:1px solid #52738a;border-radius:8px;background:#102e43;padding:3px;color:#eff8ff;
}
.zok-match-sim-alt-score{color:#ffd47d;font-size:clamp(14px,4.4vw,20px);line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap}
.zok-match-sim-alt-percent{font-size:14px;line-height:1.15;color:#d9e8f4}
.zok-ranking-dialog:not(.zok-ranking-embedded).zok-match-sim-active .zok-pref-panel{container:zonaok-simulator / size}
@container zonaok-simulator (min-height: 570px){
 .zok-match-sim.has-result{display:flex;flex-direction:column;min-block-size:100%;gap:8px}
 .zok-match-sim.has-result .zok-match-sim-form{flex:none}
 .zok-match-sim.has-result .zok-match-sim-output{flex:1 0 auto;display:flex;flex-direction:column}
 .zok-match-sim.has-result .zok-match-sim-result{
  flex:1 0 auto;grid-template-rows:minmax(min-content,1fr) repeat(6,auto);gap:clamp(6px,1.15cqh,11px);padding:8px;
 }
 .zok-match-sim-duel{
  --zok-sim-crest:clamp(47px,9cqh,85px);grid-template-rows:auto minmax(min-content,1fr);padding:clamp(8px,2.1cqh,18px);
 }
 .zok-match-sim-duel .zok-match-sim-score{align-self:center}
 .zok-match-sim-prob{padding-block:clamp(6px,1.35cqh,13px)}
 .zok-match-sim-alt{min-block-size:clamp(44px,9cqh,78px)}
 .zok-match-sim-alt-score{font-size:clamp(17px,4.9vw,25px)}
 .zok-match-sim-alt-percent{font-size:clamp(14px,3vw,14px)}
}

@media(max-height:680px){
 .zok-ranking-dialog.zok-ranking-tabs-fixed{--zok-rank-safe-top:max(12px,env(safe-area-inset-top,0px));--zok-rank-safe-bottom:max(10px,env(safe-area-inset-bottom,0px))}
 .zok-ranking-dialog.zok-match-sim-active .zok-ranking-foot{display:none}
 .zok-match-sim-duel{--zok-sim-crest:clamp(30px,6dvh,49px)}
 .zok-match-sim .zok-match-sim-field :is(input,select){height:44px;min-height:44px}
}

.zok-pref-warning{flex:none;margin:0 10px 8px;padding:7px 9px;border:1px solid #94743b;border-radius:8px;background:#3c382e;color:#ffe1a1;font-size:14px;line-height:1.35}.zok-pref-panel{padding:9px;box-sizing:border-box;font-size:14px;line-height:1.4}
.zok-phase-title{margin:12px 0 8px!important;color:#fbc252}.zok-phase-box{border:1px solid #45627a;border-radius:10px;background:#102d45;margin:8px 0;overflow:hidden}.zok-phase-box>summary{padding:10px 12px;color:#fbc252;font-weight:800;cursor:pointer;background:#173950;overflow-wrap:anywhere}.zok-phase-body{padding:9px}.zok-phase-box[open]>summary{border-bottom:1px solid #45627a}.zok-pref-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.zok-pref-card{min-width:0;border:1px solid #45627a;border-radius:10px;background:#173950;padding:10px;margin-bottom:8px}
.zok-pref-card h3,.zok-pref-panel>h3{margin:0 0 7px;color:#fbc252;font-size:14px}
.zok-pref-note{color:#c4d9e8;font-size:14px;margin:0 0 9px}
.zok-pref-difficulty{font-size:14px;font-weight:700;color:#e9cf96}
.zok-pref-bar{height:7px;background:#0c263c;border-radius:8px;overflow:hidden;margin:5px 0 7px}
.zok-pref-bar>div{height:100%;background:#c9a452;border-radius:8px}
.zok-pref-team{display:flex;align-items:center;justify-content:space-between;gap:7px;border-top:1px solid #45627a;padding:7px 3px}
.zok-pref-team>div{min-width:0;overflow-wrap:anywhere}
.zok-pref-team small{display:block;color:#a8c6da;font-size:14px}
.zok-pref-team strong{font-size:14px}.zok-pref-coef{font-weight:800;font-variant-numeric:tabular-nums;flex:none}
.zok-pref-favorite{background:#fbc25222;border-left:3px solid #fbc252;color:#fbc252}
.zok-pref-doc{display:block;color:#fbc252;padding:8px 3px;overflow-wrap:anywhere}
.zok-pref-search{display:block;margin:4px 0 8px;padding:10px 12px;border:1px solid #fbc252;border-radius:8px;background:#fbc252;color:#142c40;text-align:center;text-decoration:none;font-weight:800}.zok-pref-search:focus-visible{outline:2px solid #fff;outline-offset:2px}
@media(max-width:600px){.zok-pref-grid{grid-template-columns:1fr}}

.zok-ranking-dialog{background:linear-gradient(155deg,#0e2e46,#081f32);border-color:#3e9bbb}
.zok-ranking-dialog .zok-rank-icon{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;flex:none;color:#fbc252;vertical-align:middle}
.zok-ranking-dialog .zok-rank-icon svg{display:block;width:100%;height:100%}
.zok-ranking-meta{padding:8px 10px;background:linear-gradient(125deg,#2c3c45 0%,#143a55 38%,#0d2b42 100%);border-color:#4a859d;display:grid;gap:4px}
.zok-rank-stats{display:flex;flex-wrap:wrap;gap:5px}
.zok-rank-chip,.zok-rank-position{display:inline-flex;align-items:center;gap:4px;border:1px solid #c5a35b;border-radius:20px;padding:2px 8px;font-size:14px;font-weight:800;line-height:1.2}
.zok-rank-chip .zok-rank-icon,.zok-rank-position .zok-rank-icon{width:13px;height:13px}
.zok-ranking-meta .zok-ranking-selected{display:flex;align-items:center;flex-wrap:wrap;gap:5px;color:#fff}
.zok-ranking-meta .zok-ranking-selected strong{font-size:clamp(14px,4vw,19px);color:#fff;margin:0}
.zok-rank-position{background:#fbc252;color:#10283c;border-color:#fbc252}.zok-rank-position .zok-rank-icon{color:inherit}
.zok-ranking-meta .zok-ranking-source{display:flex;align-items:center;gap:5px;margin:0;font-size:14px}.zok-ranking-source .zok-rank-icon{color:#9bc8de;width:14px;height:14px}
.zok-rank-note{margin:5px 0 7px;border:1px solid #526c7c;border-radius:8px;background:#112c40;color:#c4d9e8;font-size:14px}
.zok-rank-note>summary{display:flex;gap:5px;align-items:center;cursor:pointer;list-style:none;padding:6px 8px}
.zok-rank-note>summary::-webkit-details-marker,.zok-phase-box>summary::-webkit-details-marker{display:none}
.zok-rank-note>summary:after{content:'+';margin-left:auto;font-weight:800}.zok-rank-note[open]>summary:after{content:'−'}
.zok-rank-note-full{padding:0 8px 7px;line-height:1.4;overflow-wrap:anywhere}
.zok-rank-note .zok-rank-icon{width:14px;height:14px}
.zok-rank-provisional,.zok-rank-meta-note{background:#3c382e;color:#ffe1a1;border-color:#94743b}
.zok-rank-meta-note{margin:0;border:0;background:transparent}.zok-rank-meta-note>summary{padding:0}
.zok-forecast-visual{border:0;background:transparent;padding:7px 8px}
.zok-forecast-visual>h3:first-child{font-size:clamp(14px,3.8vw,20px);padding-bottom:7px;border-bottom:1px solid #4487a3;margin-bottom:8px}
.zok-rank-team-focus{display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px;background:#123950;border:1px solid #36b4d2;border-radius:9px;padding:7px 9px;margin-bottom:7px}
.zok-rank-team-focus strong{color:#fff;font-size:14px}.zok-rank-team-focus small{color:#b6d2e5;font-size:14px}
.zok-forecast-visual .zok-phase-number{display:grid;place-items:center;flex:0 0 30px;width:30px;height:30px;border:1px solid #fbc252;border-radius:8px;color:#fbc252;font-size:16px;font-weight:850;font-variant-numeric:tabular-nums;line-height:1}
.zok-forecast-visual .zok-phase-title{display:flex;align-items:center;gap:5px;color:#fff;font-size:15px;margin:12px 0 6px!important}
.zok-phase-title small{font-size:14px;font-weight:600;color:#b6d2e5;overflow-wrap:anywhere}.zok-phase-title:after{content:'';flex:1;min-width:8px;height:1px;background:#387b98}
.zok-phase-box{border:1px solid #36b4d2;background:#0d2b42;border-radius:11px;margin:7px 0}
.zok-phase-box>summary{list-style:none;display:flex;align-items:center;gap:10px;padding:10px 11px;background:linear-gradient(120deg,#354647 0%,#143b55 25%,#0d2b42 100%);color:#fff}
.zok-phase-box>summary>.zok-rank-icon:first-child{width:29px;height:29px;padding-right:9px;border-right:1px solid #9ab6cf;box-sizing:content-box}
.zok-phase-box>summary>.zok-rank-icon:last-child{margin-left:auto;width:15px;height:15px}
.zok-phase-box[open]>summary>.zok-rank-icon:last-child{transform:rotate(90deg)}
.zok-phase-labels{display:grid;gap:2px;min-width:0;flex:1}.zok-phase-labels strong{font-size:14px;color:#fff;line-height:1.25}.zok-phase-labels small{font-size:14px;color:#acd0e6;font-weight:600}
.zok-phase-body{padding:7px}.zok-pref-card{background:linear-gradient(145deg,#143c55,#0c283d);border-color:#3a8ba9;border-radius:10px;padding:8px}
.zok-pref-card h3{display:flex;align-items:center;flex-wrap:wrap;gap:5px;color:#fff;font-size:14px}
.zok-rank-favorite-group{border:2px solid #fbc252;box-shadow:0 0 9px #fbc25235}
.zok-rank-group-label{background:#fbc252;color:#10283c;border-radius:12px;padding:2px 6px;font-size:14px}
.zok-pref-team{background:#102e45;border:1px solid #385c76;border-radius:6px;padding:5px 6px;margin:4px 0;gap:4px}
.zok-pref-team strong{font-size:14px}.zok-pref-team small{font-size:14px}
.zok-pref-favorite{background:#fbc252;color:#10283c;border-color:#fbc252}.zok-pref-favorite small{color:#294354}
@media(max-width:767px), (pointer:coarse) and (max-width:1000px){.zok-ranking-dialog .zok-pref-grid{grid-template-columns:minmax(0,1fr);gap:9px}.zok-pref-grid .zok-pref-card{padding:9px}.zok-pref-grid .zok-pref-team{flex-wrap:nowrap}.zok-pref-grid .zok-pref-team strong{font-size:14px}}

.zok-ranking-bands{flex:none;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px;margin:0 8px 7px;padding:6px 8px;border:1px solid #337c9b;border-radius:9px;background:#102f46;font-size:14px;color:#dcebf5}
.zok-ranking-band-chips{display:flex;gap:5px;flex-wrap:wrap}
.zok-ranking-band{padding:3px 8px;border:1px solid currentColor;border-radius:7px;font-size:14px;line-height:1.2;font-weight:800;white-space:nowrap}
.zok-band-first{color:#ffdc73;background:#4b4020}.zok-band-second{color:#7ee6ff;background:#123d56}.zok-band-third{color:#ffc19d;background:#4a3032}
.zok-ranking-dialog .zok-ranking-table{--rank-width:39px;font-size:14px}
.zok-ranking-dialog .zok-ranking-scroll:not(.zok-pref-panel){border-color:#3286a8;border-radius:11px}
.zok-ranking-dialog .zok-ranking-table th{background:#184864;color:#d8eefb}
.zok-ranking-dialog .zok-ranking-table td{background:#0e2b40;color:#ecf5ff;border-bottom-color:#2b4d65;padding:7px 5px}
.zok-ranking-dialog .zok-ranking-table tbody tr:nth-child(even) td{background:#12344a}
.zok-ranking-dialog .zok-ranking-table tbody tr.zok-ranking-first td{background:#302e23;color:#fff4d8;border-bottom-color:#6e592d}
.zok-ranking-dialog .zok-ranking-table tbody tr.zok-ranking-second td{background:#13364c;color:#e5f7ff;border-bottom-color:#356782}
.zok-ranking-dialog .zok-ranking-table tbody tr.zok-ranking-third td{background:#382b35;color:#ffe9df;border-bottom-color:#79514c}
/* Give the list the first claim on the screen. Source and rules remain on Normativa. */
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-foot{display:none!important}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-meta{gap:3px;margin-block:4px;padding-block:5px}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-meta .zok-ranking-source{font-size:14px}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-meta .zok-rank-meta-note{margin-block:0;padding-block:0}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-bands{margin-block-end:4px;padding-block:4px}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-scroll{margin-block-end:6px}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-table-hc tbody :is(td,td:first-child){padding-block:4px}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-table-hc .zok-ranking-group{margin-top:1px}
.zok-ranking-dialog.zok-ranking-list-active .zok-ranking-table-hc :is(.zok-ranking-rank-badge,.zok-ranking-points){padding-block:2px}
/* HC rank bands are legible in the chips and numerals, not painted across the whole row. */
.zok-ranking-table-hc tr.zok-ranking-first{--zok-hc-rank-accent:#ffe084}
.zok-ranking-table-hc tr.zok-ranking-second{--zok-hc-rank-accent:#9beaff}
.zok-ranking-table-hc tr.zok-ranking-third{--zok-hc-rank-accent:#ffd2b8}
.zok-ranking-dialog .zok-ranking-table.zok-ranking-table-hc tbody tr:is(.zok-ranking-first,.zok-ranking-second,.zok-ranking-third) td{
 background:#0e2b40;color:#ecf5ff;border-bottom-color:#2b4d65;
}
.zok-ranking-dialog .zok-ranking-table.zok-ranking-table-hc tbody tr:is(.zok-ranking-first,.zok-ranking-second,.zok-ranking-third):nth-child(even) td{background:#12344a}
.zok-ranking-dialog .zok-ranking-table.zok-ranking-table-hc tbody tr:is(.zok-ranking-first,.zok-ranking-second,.zok-ranking-third) td:nth-child(n+3){color:var(--zok-hc-rank-accent)}
.zok-ranking-dialog .zok-ranking-table.zok-ranking-table-hc tbody tr:is(.zok-ranking-first,.zok-ranking-second,.zok-ranking-third) .zok-ranking-group{color:#a9c5d8;opacity:1}
.zok-ranking-table.zok-ranking-table-hc tr:is(.zok-ranking-first,.zok-ranking-second,.zok-ranking-third) :is(.zok-ranking-rank-badge,.zok-ranking-points){
 background:transparent;color:var(--zok-hc-rank-accent);border-color:currentColor;
}
.zok-ranking-dialog .zok-ranking-table td:first-child{padding:4px 3px}
.zok-ranking-rank-badge,.zok-ranking-points{display:inline-flex;align-items:center;justify-content:center;min-width:24px;padding:4px 5px;border-radius:7px;border:1px solid #486b84;background:#214861;color:#e5f3fc;font-weight:850;font-variant-numeric:tabular-nums;line-height:1.2}
.zok-ranking-first :is(.zok-ranking-rank-badge,.zok-ranking-points){background:linear-gradient(145deg,#665225,#392f17);border-color:#d4ad4b;color:#ffe084}
.zok-ranking-second :is(.zok-ranking-rank-badge,.zok-ranking-points){background:linear-gradient(145deg,#20546d,#12394e);border-color:#44bbdd;color:#9beaff}
.zok-ranking-third :is(.zok-ranking-rank-badge,.zok-ranking-points){background:linear-gradient(145deg,#71473b,#472e30);border-color:#d68f73;color:#ffd2b8}
.zok-ranking-dialog .zok-ranking-table tr.zok-ranking-favorite td:first-child{box-shadow:inset 4px 0 #fbc252}
.zok-ranking-dialog .zok-ranking-table tr.zok-ranking-favorite td:nth-child(2){box-shadow:inset 0 2px #fbc252,inset 0 -2px #fbc252}
.zok-ranking-dialog .zok-ranking-table td:nth-child(3){font-weight:850}
.zok-ranking-dialog .zok-ranking-team-link{text-decoration:none}.zok-ranking-dialog .zok-ranking-team-link:hover{text-decoration:underline}
.zok-ranking-dialog .zok-ranking-foot{background:#102e43;border-top:1px solid #325b74}
@media(max-width:480px){.zok-ranking-dialog .zok-ranking-table{--rank-width:35px;font-size:14px}.zok-ranking-dialog .zok-ranking-table td{padding:6px 4px}.zok-ranking-dialog .zok-ranking-table td:first-child{padding:3px 2px}.zok-ranking-rank-badge,.zok-ranking-points{min-width:23px;padding:4px 3px}.zok-ranking-bands{margin:0 6px 6px;padding:5px 6px}.zok-ranking-band{padding:3px 6px}}

/* Pronòstic: tipografia més llegible, sense alterar la taula de rànquing. */
.zok-ranking-dialog .zok-forecast-visual{font-size:15px;line-height:1.4}
.zok-ranking-dialog .zok-forecast-visual>h3:first-child{font-size:18px}
.zok-ranking-dialog .zok-forecast-visual .zok-phase-title{font-size:17px}
.zok-ranking-dialog .zok-forecast-visual .zok-phase-title small{font-size:14px}
.zok-ranking-dialog .zok-forecast-visual .zok-phase-labels strong{font-size:18px}
.zok-ranking-dialog .zok-forecast-visual .zok-phase-labels small{font-size:15px}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-card h3{font-size:17px}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-difficulty{font-size:15px}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-team strong{font-size:16px;line-height:1.3}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-team small{font-size:15px;line-height:1.35}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-coef{font-size:16px}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-team{padding:7px 7px;gap:7px}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-team>div{flex:1;min-width:0}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-note,.zok-ranking-dialog .zok-forecast-visual .zok-rank-note{font-size:14px}
.zok-ranking-dialog .zok-forecast-visual .zok-rank-team-focus strong{font-size:16px}
.zok-ranking-dialog .zok-forecast-visual .zok-rank-team-focus small{font-size:15px}
.zok-ranking-dialog .zok-forecast-visual .zok-rank-group-label{font-size:14px}
.zok-ranking-dialog.zok-ranking-embedded{position:static;inset:auto;margin:0;width:100%;max-width:100%;height:auto;max-height:none;display:block;box-shadow:none;border:0;border-radius:0;background:transparent;overflow:visible}.zok-ranking-embedded .zok-ranking-scroll{max-height:none;overflow-x:auto;margin:0}.zok-ranking-embedded .zok-pref-panel{overflow:visible}.zok-ranking-embedded .zok-ranking-meta{margin:5px 0}.zok-ranking-embedded .zok-ranking-foot{margin-top:8px}.zok-ranking-embedded .zok-pref-grid{grid-template-columns:minmax(0,1fr)}

/* Llegibilitat comuna de les quatre pestanyes: text de 14 px com a mínim. */
.zok-ranking-dialog .zok-fed-label{font-size:14px!important}
.zok-ranking-dialog .zok-pref-panel :is(small,p,li){font-size:inherit}
.zok-ranking-dialog .zok-pref-panel :is(h3,h4){line-height:1.3}
.zok-ranking-dialog .zok-pref-tabs{gap:7px;margin-block:7px}
.zok-ranking-dialog .zok-pref-tabs button{font-size:14px;min-width:0;overflow-wrap:normal}
.zok-ranking-dialog .zok-pref-panel{overflow-x:hidden;overflow-wrap:anywhere;padding:7px}
.zok-ranking-dialog .zok-pref-card{margin-bottom:7px}
.zok-ranking-dialog .zok-pref-grid{gap:7px}
.zok-ranking-dialog .zok-phase-box{margin-block:7px}
.zok-ranking-dialog .zok-match-sim-fields,.zok-ranking-dialog .zok-match-sim-output,.zok-ranking-dialog .zok-match-sim-result{gap:7px}
.zok-ranking-dialog .zok-match-sim-scorer-head{display:flex;align-items:center;justify-content:space-between;gap:7px}
.zok-ranking-dialog .zok-sim-info{flex:0 0 30px;width:30px;height:30px;padding:0;border:1px solid #52738a;border-radius:7px;color:#fbc252;background:#173a57;font-size:18px;line-height:1;cursor:pointer}
.zok-ranking-dialog .zok-match-sim-caveat[hidden]{display:none!important}
.zok-ranking-dialog .zok-match-sim-caveat{font-size:14px}

.zok-ranking-dialog .zok-match-sim-duel .zok-match-sim-score{grid-template-columns:minmax(0,1fr) minmax(80px,.95fr) minmax(0,1fr)}
.zok-ranking-dialog .zok-match-sim-duel-status{padding-inline:3px;white-space:nowrap}
.zok-ranking-dialog .zok-match-sim .zok-match-sim-field :is(input,select){font-size:16px}
.zok-ranking-dialog .zok-ranking-table th,.zok-ranking-dialog .zok-ranking-table :is(td,button,span){font-size:14px}
.zok-ranking-dialog .zok-ranking-table{--rank-width:39px}
.zok-ranking-dialog .zok-pref-panel .zok-pred-scorers{gap:7px}
.zok-ranking-dialog .zok-pref-panel .zok-pred-scorer-team{min-width:0;gap:7px}
.zok-ranking-dialog .zok-pref-panel .zok-pred-scorer-columns{grid-template-columns:none!important;grid-auto-flow:column;grid-auto-columns:minmax(64px,1fr);overflow-x:auto;padding-block:4px 7px;gap:7px}
.zok-ranking-dialog .zok-pref-panel .zok-pred-scorer-name,.zok-ranking-dialog .zok-pref-panel .zok-pred-scorer-prob{font-size:14px;line-height:1.25}
.zok-ranking-dialog .zok-pref-panel .zok-pred-scorer-heading>b,.zok-ranking-dialog .zok-pref-panel .zok-pred-scorer-heading h4{font-size:14px}
.zok-ranking-dialog .zok-pref-panel .zok-pred-other-goals{font-size:14px}
@media(max-width:480px){.zok-ranking-dialog .zok-pref-tabs.zok-match-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}}

/* Resum de fases i detall a tota l'amplada: conserva el mateix panell i les pestanyes. */
.zok-ranking-dialog .zok-phase-overview>:is(.zok-pref-tabs,.zok-phase-box){margin:0!important}
.zok-ranking-dialog .zok-phase-overview>:is(.zok-pref-tabs,.zok-phase-box)+:is(.zok-pref-tabs,.zok-phase-box){margin-block-start:7px!important}
.zok-ranking-dialog .zok-phase-overview>.zok-phase-box>summary{min-height:44px;padding:7px;gap:7px}
.zok-ranking-dialog .zok-phase-drill-head{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:7px;padding:7px;background:#28516b;border-bottom:1px solid #5685a0;margin:0 0 7px;min-width:0}
.zok-ranking-dialog .zok-phase-drill-title{display:flex;align-items:center;gap:7px;min-width:0;flex:1}
.zok-ranking-dialog .zok-phase-drill-title>.zok-phase-number{flex:none}
.zok-ranking-dialog .zok-phase-drill-title .zok-phase-labels{min-width:0;overflow-wrap:anywhere}
.zok-ranking-dialog .zok-phase-drill-title .zok-phase-labels strong{font-size:18px;color:#fbc252}
.zok-ranking-dialog .zok-phase-drill-title .zok-phase-labels small{font-size:14px}
.zok-ranking-dialog .zok-phase-drill-back{display:grid;place-items:center;box-sizing:border-box;flex:0 0 34px;width:34px;height:34px;padding:0;border:1px solid #52738a;border-radius:8px;background:#183d5b;color:#fbc252;cursor:pointer}
.zok-ranking-dialog .zok-phase-drill-back:focus-visible{outline:2px solid #fbc252;outline-offset:2px}
.zok-ranking-dialog .zok-phase-drill-body{min-width:0;width:100%;padding:0!important;box-sizing:border-box;padding-bottom:var(--zok-phase-tail-pad,0px)!important}
.zok-ranking-dialog .zok-phase-drill-body>.zok-pref-grid{margin:0;gap:7px}
.zok-ranking-dialog .zok-phase-drill-body>:first-child{margin-block-start:0}
.zok-ranking-dialog .zok-phase-drill-body>:last-child{margin-block-end:0}

/* Només el rànquing incrustat sota les quatre accions del favorit: una fila d'icones quadrades, sense capçalera duplicada. */
.zok-favorite-inline-host>section.zok-ranking-embedded.zok-ranking-quick>.zok-ranking-head{display:none!important}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar{flex:none;display:flex;align-items:center;justify-content:center;gap:7px;min-width:0;margin:7px}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar>.zok-ranking-icon-tabs{display:flex!important;flex:none;align-items:center;gap:7px;margin:0!important;min-width:0}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar :is(.zok-ranking-icon-tabs>button,.zok-ranking-pdf){box-sizing:border-box;display:grid;place-items:center;flex:0 0 42px;min-width:42px;width:42px;height:42px;min-height:42px;padding:0;border:1px solid #52738a;border-radius:9px;background:#173a57;color:#fbc252;cursor:pointer}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar :is(.zok-ranking-icon-tabs>button,.zok-ranking-pdf):focus-visible{outline:2px solid #ffd47d;outline-offset:2px}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar .zok-ranking-icon-tabs>button.active{background:#fbc252;color:#142c40;border-color:#fbc252}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar .zok-ranking-pdf:disabled{opacity:.45;cursor:default}
/* Rànquing del favorit: sense requadre exterior ni duplicació del nom/posició. */
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-scroll:not(.zok-pref-panel){border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;touch-action:pan-y pinch-zoom;overscroll-behavior:none;overflow-anchor:none;scrollbar-width:none}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-toolbar-has-position{justify-content:flex-start;--zok-quick-size:clamp(34px,calc((100vw - 64px)/6),42px)}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-toolbar-has-position :is(.zok-ranking-icon-tabs>button,.zok-ranking-pdf){flex-basis:var(--zok-quick-size);min-width:var(--zok-quick-size);width:var(--zok-quick-size);height:var(--zok-quick-size);min-height:var(--zok-quick-size)}
.zok-ranking-toolbar-position{box-sizing:border-box;display:grid;place-items:center;flex:0 0 var(--zok-quick-size);width:var(--zok-quick-size);height:var(--zok-quick-size);margin-inline-start:auto;border:1px solid #fbc252;border-radius:9px;background:#102e47;color:#fbc252;font-size:18px;line-height:1;font-weight:800;font-variant-numeric:tabular-nums}
/* Una línia per nom; columnes de dades més separades i lliscants. */
 .zok-ranking-dialog.zok-ranking-quick-ready .zok-ranking-table-hc{--zok-ranking-team-width:clamp(80px,calc(100vw - 200px),275px);--zok-ranking-coef-width:66px;--zok-ranking-gfcoef-width:76px}
.zok-ranking-dialog.zok-ranking-quick-ready .zok-ranking-table-hc :is(th,td):nth-child(3){width:var(--zok-ranking-coef-width);min-width:var(--zok-ranking-coef-width);max-width:var(--zok-ranking-coef-width)}
.zok-ranking-dialog.zok-ranking-quick-ready .zok-ranking-table-hc :is(th,td):nth-child(4){width:var(--zok-ranking-gfcoef-width);min-width:var(--zok-ranking-gfcoef-width);max-width:var(--zok-ranking-gfcoef-width)}
.zok-ranking-dialog.zok-ranking-quick-ready .zok-ranking-table-hc :is(th,td):nth-child(2){width:var(--zok-ranking-team-width);min-width:var(--zok-ranking-team-width);max-width:var(--zok-ranking-team-width)}
.zok-ranking-dialog.zok-ranking-quick-ready .zok-ranking-table-hc :is(th,td):nth-child(n+3){padding-inline:9px}
.zok-ranking-dialog.zok-ranking-quick-ready .zok-ranking-table-hc th{background:#28516b!important}
.zok-ranking-dialog.zok-ranking-quick-ready .zok-ranking-team-oneline{display:block;appearance:none;-webkit-appearance:none;border:0;background:none;color:inherit;padding:0;margin:0;font:inherit;font-weight:inherit;width:100%;min-width:0;max-width:100%;overflow:hidden;white-space:nowrap;font-size:14px!important;text-align:left}
button.zok-ranking-team-oneline{cursor:pointer}button.zok-ranking-team-oneline:focus-visible{outline:2px solid currentColor;outline-offset:2px}button.zok-ranking-team-oneline:hover{text-decoration:underline}
.zok-ranking-dialog .zok-ranking-table .zok-ranking-team-fullname{display:inline-block;white-space:nowrap;width:max-content;transform-origin:left center;font-size:inherit!important}
/* Icona i etiqueta curta en una fila, amb la posició a la dreta. */
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar{container-type:inline-size;--zok-control-size:clamp(42px,calc((100vw - 89px)/5),60px);--zok-control-size:clamp(42px,calc((100cqw - 69px)/5),60px)}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar :is(.zok-ranking-icon-tabs>button,.zok-ranking-pdf){display:flex;flex-direction:column;justify-content:center;align-items:center;gap:3px;box-sizing:border-box;flex:0 0 var(--zok-control-size);min-width:var(--zok-control-size);width:var(--zok-control-size);height:54px;min-height:54px;padding:2px 0}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-quick-toolbar .zok-ranking-quick-icon{width:21px;height:21px;flex:none}
.zok-ranking-quick-label{font-size:14px;line-height:1.05;font-weight:650;white-space:nowrap;letter-spacing:-.5px;color:inherit}
.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-toolbar-has-position .zok-ranking-toolbar-position{width:34px;flex:0 0 34px;height:54px}
@media(min-width:400px){.zok-ranking-dialog.zok-ranking-quick-ready>.zok-ranking-toolbar-has-position .zok-ranking-toolbar-position{width:42px;flex-basis:42px}}
.zok-ranking-toolbar-position.zok-ranking-position-long{font-size:14px}
.zok-ranking-quick-icon{display:block;width:24px;height:24px;pointer-events:none}
.zok-ranking-quick-icon svg{display:block;width:100%;height:100%}
.zok-ranking-quick-toolbar .zok-ranking-icon-tabs>button.active svg [stroke="#b6d2e5"]{stroke:currentColor}

/* Parades verticals només dins el detall de fase. La mida gran de les zones de snap deixa llegir
   els grups alts i les notes fins al final; la capçalera no tapa el grup. */
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap{scroll-snap-type:y mandatory;scroll-padding-block-start:var(--zok-phase-sticky-space,56px);scroll-padding-block-end:7px}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-pref-grid{grid-template-columns:minmax(0,1fr);gap:7px}
/* Una pàgina completa de sis equips; el contingut no es talla en alçades excepcionals. */
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group{box-sizing:border-box;min-height:var(--zok-phase-page-height,0px);display:flex;flex-direction:column;gap:3px;padding:7px!important}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>h3{margin:0 0 3px!important;font-size:16px;line-height:1.15}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>.zok-pref-note{margin:0!important;padding:0!important;font-size:14px;line-height:1.15}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>.zok-pref-difficulty{font-size:14px;line-height:1.15;margin:0!important}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>.zok-pref-bar{height:5px;margin:0 0 2px!important}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>.zok-pref-team{box-sizing:border-box;flex:1 1 auto;min-height:0;margin:0!important;padding:3px 6px!important;gap:5px}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>.zok-pref-team strong{font-size:clamp(14px,3.8vw,16px);line-height:1.15}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>.zok-pref-team small{font-size:14px;line-height:1.15;margin:0!important}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-page-group>.zok-pref-team .zok-pref-coef{font-size:16px}
.zok-pref-group-more{display:grid;place-items:center;order:9;margin-left:auto;box-sizing:border-box;flex:0 0 30px;width:30px;height:30px;padding:0;border:1px solid #52738a;border-radius:8px;background:#183d5b;color:#fbc252;font-size:22px;line-height:1;cursor:pointer}
.zok-pref-group-more:focus-visible{outline:2px solid #fbc252;outline-offset:2px}
.zok-pref-group-information[hidden]{display:none!important}
.zok-pref-group-information:not([hidden]){display:grid;gap:4px;padding:4px 6px;border-radius:7px;background:#102e47}
.zok-pref-group-information>.zok-pref-note{margin:0!important;padding:0!important;font-size:14px;line-height:1.2}
.zok-pref-group-information>.zok-pref-difficulty{font-size:14px!important;line-height:1.2;margin:0!important}
.zok-pref-group-information>.zok-pref-bar{height:5px;margin:0!important}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-direct-champions{background:#cfb783;color:#10283c;border-color:#c3a76a;box-shadow:none}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-direct-champions h3{color:#10283c}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-direct-champions .zok-rank-icon{color:#10283c}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-direct-champions .zok-pref-team{background:#ffffff20;color:#10283c;border-color:#a48b56}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-direct-champions .zok-pref-team small{color:#294354}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-direct-champions .zok-pref-favorite{background:#ecdfbf;border:2px solid #10283c}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-direct-champions .zok-rank-group-label{background:#10283c;color:#fbc252}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-elite-losers{background:#39364e;border-color:#82779e;color:#edf1ff}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-elite-losers h3{color:#f1e8ff;font-size:16px;line-height:1.2}
.zok-pref-elite-pair{display:flex;align-items:center;gap:7px;padding:5px 6px;margin:4px 0;border:1px solid #6b6387;border-radius:7px;background:#272b43}
.zok-pref-elite-number{flex:none;display:grid;place-items:center;width:24px;height:24px;border:1px solid #c5b4ea;border-radius:6px;color:#e3d6fd;font-size:14px;font-weight:800}
.zok-pref-elite-pair-names{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:3px 6px}
.zok-pref-elite-pair-names strong{font-size:14px;line-height:1.2;overflow-wrap:anywhere}
.zok-pref-elite-or{color:#c5b4ea;font-size:14px;font-weight:600}
.zok-pref-elite-favorite-pair{border-color:#fbc252}.zok-pref-elite-favorite-name{color:#fbc252}
.zok-ranking-dialog .zok-forecast-visual .zok-pref-elite-playoff{background:#183c4c;border-color:#4f899c}




.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-pref-card{position:relative;scroll-snap-align:start;scroll-snap-stop:always;scroll-margin-block-start:0;margin-block-end:0}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-snap-end{display:block;position:absolute;left:0;width:1px;height:1px;pointer-events:none;scroll-snap-align:end;scroll-snap-stop:normal}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-drill-body>.zok-pref-card+.zok-pref-card{margin-block-start:7px}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-drill-body>:first-child:not(.zok-pref-card,.zok-pref-grid){scroll-snap-align:start;scroll-snap-stop:normal}
.zok-ranking-dialog .zok-phase-drilling.zok-phase-snap .zok-phase-drill-body>:last-child:not(.zok-pref-card,.zok-pref-grid){scroll-snap-align:end;scroll-snap-stop:normal}
`;document.head.append(style);
 }
}
 function rankingBackButton(d){
  const back=el('button','zok-ranking-back');
  back.type='button';back.title='Torna enrere';back.setAttribute('aria-label',back.title);
  back.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
  back.addEventListener('click',()=>d.close());return back;
 }
 function showRankingView(d,head,host,source){
  if(host){host.replaceChildren(d);if(host.dataset.zokFavoriteInline){d.classList.add('zok-ranking-quick');d.close=()=>host.zokClose?.();}else{head.hidden=true;head.style.display='none';}return;}
  document.body.append(d);
  window.ZonaOKRankingDialog=d;
  d.addEventListener('close',()=>{d.remove();if(window.ZonaOKRankingDialog===d)window.ZonaOKRankingDialog=null;});
  // Standalone pages without the application masthead keep the modal fallback.
  const parent=source?.closest('dialog.zok-tournament-in-app-view[open]');
  if(!window.ZonaOKAppDialogs?.open(d,parent,source))d.showModal();
  d.querySelector('.zok-ranking-back')?.focus({preventScroll:true});
 }
  function openFavoriteRanking(league,fav,loadedData,initialTab=0,host=null,source=document.activeElement){
 if(!host&&window.ZonaOKRankingDialog?.open)window.ZonaOKRankingDialog.close();
 ensureRankingStyle();
 const d=el(host?'section':'dialog','zok-ranking-dialog'+(host?' zok-ranking-embedded':'')),head=el('div','zok-ranking-head'),title=setRankingLabel(el('strong'),'RÀNQUING',20),close=rankingBackButton(d),pdfButton=el('button','zok-ranking-pdf','↓ PDF'),meta=el('div','zok-ranking-meta','Carregant classificacions FECAPA…'),scroll=el('div','zok-ranking-scroll'),foot=el('div','zok-ranking-foot','Rànquing ZonaOK (no oficial). Posició al grup, després PTS/PJ · desempat GF/GC. Daurat fosc: primers · blau: segons · granat: 4 millors tercers.');
 d.setAttribute('aria-label','Rànquing de la competició');pdfButton.type='button';pdfButton.disabled=true;pdfButton.setAttribute('aria-label','Descarregar el rànquing en PDF');head.append(title,pdfButton,close);d.append(head,meta,scroll,foot);showRankingView(d,head,host,source);
 const url=new URL('zonaok-classificacions.json',document.baseURI);url.searchParams.set('v',String(Date.now()));
 (loadedData?Promise.resolve(loadedData):fetch(url,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('No s’han pogut carregar les classificacions.');return r.json()})).then(data=>{
  if(!d.isConnected)return;
  const result=buildFavoriteRanking(data,league,fav),favorite=result.rows.find(r=>r.favorite),dt=new Date(result.capturedAt),stamp=Number.isNaN(dt.getTime())?'—':dt.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'});
  setRankingLabel(title,'RÀNQUING · '+result.competition,20);
  if(result.girRule)foot.textContent='Pronòstic orientatiu · Normativa territorial '+result.girRule.territory+' pendent de verificar.';
  if(result.tgnRule)foot.textContent='Pronòstic provisional · Circular territorial Tarragona 2026/2027.';
  if(result.bcnRule)foot.textContent='Pronòstic provisional · Circular territorial Barcelona 2026/2027.';
  if(result.seniorRule)foot.textContent='Pronòstic provisional · Ascensos i descensos condicionats a normativa i elegibilitat.';
  if(result.femRule)foot.textContent='Rànquing provisional · '+result.femRule.section+' · Places de segona fase i finals no confirmades.';
  if(result.prefRule)foot.textContent='Preferent provisional · '+result.prefRule.places+' places · Ordre: posició, PTS/PJ, GF/GC · '+result.prefRule.reference+'.'+(result.boundaryTie?' Empat exacte al tall.':'');
  window.ZonaOKFederacions?.markFederation(d,loadedData?.source==='HE'?'HE':{id:fav.groupId,name:result.competition},title);
  const stats=el('div','zok-rank-stats'),selected=el('div','zok-ranking-selected'),source=el('div','zok-ranking-source'),fed=window.ZonaOKFederacions?.federationCode(loadedData?.source==='HE'?'HE':{id:fav.groupId,name:result.competition})||'HC';
  for(const [icon,label] of [['group',result.rows.length+' equips'],['layers',result.groups.length+' grups']]){const chip=el('span','zok-rank-chip',label);chip.prepend(rankingVisualIcon(icon));stats.append(chip)}
  selected.append(el('strong','',favorite?favorite.team:fav.groupId?'Grup consultat: '+fav.category:'Equip favorit no identificat exactament.'));
  if(favorite){const rank=el('span','zok-rank-position',favorite.rank===null?'Sense posició':favorite.rank+'a posició');rank.prepend(rankingVisualIcon('cup'));selected.append(rank)}
  source.append(rankingVisualIcon('calendar'),el('span','','Dades '+fed+' · '+stamp));source.title='Cobertura segons l’última importació; pot ser parcial.';
  meta.replaceChildren(stats,selected,source);
  const table=el('table','zok-ranking-table zok-ranking-table-hc'),thead=el('thead'),header=el('tr'),body=el('tbody');
  ['#','Equip / grup','Coef.','GF/GC','PJ','PG','PE','PP','PTS','GF','GC','DG'].forEach(v=>{const th=el('th','',v);th.scope='col';header.append(th)});thead.append(header);
  const fmt=(v,digits=0)=>v===null?'—':v===Infinity?'∞':v.toLocaleString('ca-ES',{minimumFractionDigits:digits,maximumFractionDigits:digits});
  result.rows.forEach(r=>{const tr=el('tr');window.ZonaOKFederacions?.markFederation(tr,data.competitions?.[r.groupId]||{id:r.groupId,name:r.group},null,false);if(r.tier)tr.classList.add('zok-ranking-'+r.tier);if(r.favorite)tr.classList.add('zok-ranking-favorite');const rankCell=el('td'),rankBadge=el('span','zok-ranking-rank-badge',r.rank===null?'—':String(r.rank));rankCell.append(rankBadge);tr.append(rankCell);const name=el('td'),hasHistory=typeof window.ZonaOKOpenRankingTeamHistory==='function',teamButton=el(hasHistory?'button':'span',hasHistory?'zok-ranking-team-link':'',r.team);if(hasHistory){teamButton.type='button';teamButton.setAttribute('aria-label','Veure els partits de '+r.team+' · '+r.group);teamButton.addEventListener('click',()=>{const g=data.competitions?.[r.groupId],row=g?.standings?.find(x=>x.team===r.team);if(g&&row)window.ZonaOKOpenRankingTeamHistory?.({id:r.groupId,name:g.name,competition:g.competition,category:g.category,rows:g.standings},row,teamButton);});}if(d.classList.contains('zok-ranking-quick')){teamButton.classList.remove('zok-ranking-team-link');teamButton.classList.add('zok-ranking-team-oneline');teamButton.title=r.team;teamButton.replaceChildren(el('span','zok-ranking-team-fullname',r.team));}const stem=String(result.competition||'').trim(), groupName=String(r.group||''),tail=stem&&groupName.toLocaleUpperCase('ca-ES').startsWith(stem.toLocaleUpperCase('ca-ES')+' ')?groupName.slice(stem.length).trim():'';
const compactGroup=/^(?:GRUP\s+)?\d+[A-Z]?$/i.test(tail)?'Grup '+tail.replace(/^GRUP\s+/i,''):groupName;
const place=r.position===null?'':' · '+r.position+'è',groupLabel=el('span','zok-ranking-group',compactGroup+place);groupLabel.title=groupName+place;name.append(teamButton,groupLabel);tr.append(name);[fmt(r.coef,3),fmt(r.goalCoef,3),fmt(r.pj),fmt(r.pg),fmt(r.pe),fmt(r.pp),fmt(r.pts),fmt(r.gf),fmt(r.gc),fmt(r.dg)].forEach((v,i)=>{const td=el('td');if(i===0||i===1)td.append(el('span','zok-ranking-points',v));else td.textContent=v;tr.append(td)});body.append(tr)});
  table.append(thead,body);scroll.replaceChildren(table);
  if(result.prefRule||result.plataRule||result.femRule||result.seniorRule||result.bcnRule||result.tgnRule||result.girRule||result.otherRule)meta.append(rankingCompactNote('Temporada '+currentSeason+' · PRONÒSTIC PROVISIONAL (fase següent no confirmada). Cobertura segons l’última importació; pot ser parcial.','Temporada '+currentSeason+' · Provisional','zok-rank-meta-note'));
  if(loadedData?.source!=='HE'&&data?.source!=='HE'&&(result.prefRule||result.plataRule||result.femRule||result.seniorRule||result.bcnRule||result.tgnRule||result.girRule||result.otherRule))mountPreferentTabs(d,scroll,foot,pdfButton,result,fmt,data,initialTab);
  else {
   if(initialTab===1)scroll.prepend(el('p','zok-pref-note','Pronòstic de nova fase no disponible per a aquesta competició. Es mostra el rànquing.'));
   if(d.classList.contains('zok-ranking-quick')){
    const tabs=el('div','zok-pref-tabs'),b=el('button','active','Rànquing');b.type='button';b.setAttribute('aria-pressed','true');b.onclick=()=>{scroll.scrollTop=0};tabs.append(b);d.insertBefore(tabs,scroll);
    meta.remove();mountFavoriteRankingToolbar(d,tabs,pdfButton,['Rànquing'],['rank'],favorite?.rank,favorite?.team);
   }
  }
  pdfButton.disabled=false;pdfButton.addEventListener('click',()=>{try{const blob=new Blob([zonaokRankingPdf(result,stamp)],{type:'application/pdf'}),href=URL.createObjectURL(blob),link=document.createElement('a');link.href=href;link.download='ZonaOK-ranking-'+String(result.competition).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')+'.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);}catch(e){alert('No s’ha pogut generar el PDF del rànquing.');}});
 }).catch(e=>{if(d.isConnected)meta.textContent=e.message||'Error en carregar el rànquing.'});
}
  async function openHEForecast(league,fav,loadedData,initialTab=0,host=null,source=document.activeElement){
 ensureRankingStyle();
 if(!host&&window.ZonaOKRankingDialog?.open)window.ZonaOKRankingDialog.close();
 const d=el(host?'section':'dialog','zok-ranking-dialog'+(host?' zok-ranking-embedded':''));d.style.borderColor='#e5a331';d.dataset.zokFederation='HE';
 const head=el('div','zok-ranking-head'),title=setRankingLabel(el('strong'),'PRONÒSTIC · HE',20),close=rankingBackButton(d);head.append(title,close);d.setAttribute('aria-label','Pronòstic HE');
 const meta=el('div','zok-ranking-meta','Carregant dades RFEP…'),tabs=el('div','zok-pref-tabs'),body=el('div','zok-ranking-scroll'),foot=el('div','zok-ranking-foot','Temporada 2026/2027 · RFEP · Provisional');d.append(head,meta,tabs,body,foot);
 showRankingView(d,head,host,source);

 try{
 const key=v=>String(v||'').replace(/^HE:/,'').split(':')[0],normHE=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
 const known={'OK LIGA MASCULINA':'3568','OK LIGA IBERDROLA':'3569','OK LIGA PLATA NORTE':'3574','OK LIGA PLATA SUR':'3575'};
 const category=normHE(fav.category),requested=known[category]||key(fav.groupId)||key(league);
 if(!['3568','3569','3574','3575'].includes(requested))throw Error('Competició HE no habilitada per al pronòstic.');
 const response=await fetch(new URL('esp/classificacions.json',document.baseURI),{cache:'no-store'});if(!response.ok)throw Error('Classificacions RFEP: HTTP '+response.status);
 const packet=await response.json();if(packet.source!=='RFEP')throw Error('Font de classificacions RFEP no vàlida.');
 const entries=Object.entries(packet.competitions||{}).filter(([id,g])=>key(g.leagueId||id)===requested&&Array.isArray(g.standings)&&g.standings.length);
 const selected=entries.find(([id])=>id===requested+':clasificacion-general')||(entries.length===1?entries[0]:null);if(!selected)throw Error('Classificació general RFEP no disponible per a '+requested+'.');
 const g=selected[1],num=v=>v==null||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v),rows=g.standings.map(r=>({id:String(r.teamId||''),name:r.team,pj:num(r.played??r.stats?.PJ),pts:num(r.points??r.stats?.PTS),pos:num(r.pos??r.position),gf:num(r.gf??r.stats?.GF),gc:num(r.ga??r.stats?.GC),pg:num(r.stats?.PG),pe:num(r.stats?.PE),pp:num(r.stats?.PP),dg:num(r.difference??r.stats?.DIF)}));
 if(rows.length<2||rows.some(r=>r.pj===null||r.pj<1||r.pts===null))throw Error('Dades insuficients per calcular el pronòstic.');
 const plata=['3574','3575'].includes(requested),female=requested==='3569',male=requested==='3568',total=(rows.length-1)*2,validFormat=rows.length===14;
 const filial={'3712':'3711','3689':'3688','3685':'3684','3697':'3696','3683':'3716'};
 const senior=(packet.competitions['3568:clasificacion-general']?.standings||[]).map(r=>({id:String(r.teamId),name:r.team,pj:num(r.played??r.stats?.PJ),pts:num(r.points??r.stats?.PTS),pos:num(r.pos??r.position)}));
 const seniorValid=senior.length===14&&senior.every(r=>r.pj>0&&r.pts!==null);
 senior.sort((a,b)=>b.pts/b.pj-a.pts/a.pj||(a.pos??999)-(b.pos??999));
 for(const r of rows){r.coef=r.pts/r.pj;r.projected=r.coef*total;const parent=filial[r.id];r.parent=parent?senior.find(x=>x.id===parent):null;r.filial=!!parent;r.blocked=r.filial&&(!seniorValid||!r.parent||senior.indexOf(r.parent)<11);r.parentUnknown=r.filial&&(!seniorValid||!r.parent);}
 rows.sort((a,b)=>b.projected-a.projected||(a.pos??999)-(b.pos??999));
 const eligible=rows.filter(r=>!r.filial);
 const status=(r,i)=>{const p=i+1;if(!validFormat)return '—';if(plata){if(p>=13)return 'Descens';if(r.filial)return r.parentUnknown?'Filial · pendent':r.blocked?'Filial · sense ascens previst':'Filial · elegibilitat pendent';if(eligible.indexOf(r)===0)return 'Candidat ascens*';if(eligible.indexOf(r)===1)return 'Candidat promoció*';return 'Permanència'}return p>=12?'Descens':p<=(female?4:8)?'Play-off títol':male&&(p===9||p===10)?'Play-off 9a plaça':'Permanència'};
 const favorite=rows.find(r=>normHE(r.name)===normHE(fav.team)),stamp=new Date(g.standingsAt||packet.capturedAt||'');
 setRankingLabel(title,'RÀNQUING · '+g.name,20);window.ZonaOKFederacions?.markFederation(d,'HE',title);
 const stats=el('div','zok-rank-stats');for(const [icon,label] of [['group',rows.length+' equips'],['layers','1 grup']]){const chip=el('span','zok-rank-chip',label);chip.prepend(rankingVisualIcon(icon));stats.append(chip)}
 const sel=el('div','zok-ranking-selected');if(favorite){sel.append(el('strong','',favorite.name),el('span','zok-rank-position',(rows.indexOf(favorite)+1)+'a posició prevista'))}
 meta.replaceChildren(stats,sel,el('div','zok-ranking-source','Dades HE · '+(Number.isNaN(stamp.getTime())?'—':stamp.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}))),el('div','zok-rank-meta-note','Temporada 2026/2027 · Provisional'));
 const fmt=(v,n=0)=>v===null||!Number.isFinite(v)?'—':v.toLocaleString('ca-ES',{minimumFractionDigits:n,maximumFractionDigits:n});
 const note='* Candidats orientatius entre equips no filials; reassignació de places i elegibilitat definitives subjectes a la normativa RFEP.';
 function renderTable(forecast){const table=el('table','zok-ranking-table'),thead=el('thead'),hr=el('tr'),tb=el('tbody');const labels=forecast?['#','Equip','PJ','PTS','Prev. PTS','Zona prevista']:['#','Equip','Coef.','GF/GC','PJ','PG','PE','PP','PTS','GF','GC','DG'];labels.forEach(v=>hr.append(el('th','',v)));thead.append(hr);
 const ordered=forecast?rows:rows.slice().sort((a,b)=>(a.pos??999)-(b.pos??999));ordered.forEach((r,i)=>{const tr=el('tr'),zone=status(r,rows.indexOf(r));if(/Descens/.test(zone))tr.classList.add('zok-ranking-third');else if(/ascens\*|títol/.test(zone))tr.classList.add('zok-ranking-first');else if(/promoció\*|9a plaça/.test(zone))tr.classList.add('zok-ranking-second');if(r===favorite)tr.classList.add('zok-ranking-favorite');const rank=el('td');rank.append(el('span','zok-ranking-rank-badge',String(i+1)));tr.append(rank);const name=el('td','',r.name);if(r.filial)name.append(el('span','zok-ranking-group','FILIAL'));tr.append(name);const values=forecast?[fmt(r.pj),fmt(r.pts),fmt(r.projected,1),zone]:[fmt(r.coef,3),r.gc===0&&r.gf>0?'∞':fmt(r.gc>0&&r.gf!==null?r.gf/r.gc:null,3),fmt(r.pj),fmt(r.pg),fmt(r.pe),fmt(r.pp),fmt(r.pts),fmt(r.gf),fmt(r.gc),fmt(r.dg)];values.forEach(v=>tr.append(el('td','',v)));tb.append(tr)});table.append(thead,tb);body.replaceChildren(table);if(forecast&&plata)body.append(el('p','zok-pref-note',note));}
 const buttons=[];function select(i){buttons.forEach((b,j)=>{b.setAttribute('aria-selected',String(i===j));b.classList.toggle('active',i===j);b.style.background=i===j?'#fbc252':'';b.style.color=i===j?'#10283c':''});if(i===0)renderTable(false);else if(i===1)renderTable(true);else{body.replaceChildren(el('h3','zok-phase-title','Normativa RFEP · 2026/2027'),el('p','zok-pref-note','Projecció provisional: punts per partit × jornades previstes. Empats segons posició actual. No simula els partits pendents.'));if(plata)body.append(el('p','zok-pref-note',note),el('p','zok-pref-note','Filials identificats: Reus, Barça, Noia, Igualada i Alcoi. La permanència prevista del primer equip impedeix preveure l’ascens del filial.'));const link=el('a','','Bases RFEP 2026/2027');link.href='https://www.trescantoshockey.com/reglamentos/2026-27/bases-competiciones-rfep-hockey-patines-2026-27.pdf';link.target='_blank';link.rel='noopener';link.style.color='#fbc252';body.append(link)}}
 tabs.setAttribute('role','tablist');const labels=['Rànquing','Pronòstic','Normativa'];labels.forEach((label,i)=>{const b=el('button','',label);b.type='button';b.setAttribute('role','tab');b.onclick=()=>select(i);buttons.push(b);tabs.append(b)});if(d.classList.contains('zok-ranking-quick'))meta.remove();mountFavoriteRankingToolbar(d,tabs,null,labels,['rank','phase','rules'],favorite?rows.indexOf(favorite)+1:null,favorite?.name,true);select(initialTab===1?1:0);
 foot.textContent='Pronòstic provisional · RFEP · 2026/2027 · '+rows.length+' equips';

 }catch(e){meta.textContent='Dades RFEP no disponibles';body.replaceChildren(el('p','',e.message||'No s’han pogut carregar les dades RFEP.'))}
 }
 function routeRanking(league,fav,data,initialTab=0,host=null,source=document.activeElement){const he=String(league).startsWith('HE:')||String(fav?.groupId).startsWith('HE:')||String(fav?.id).startsWith('HE|')||data?.source==='HE'||window.ZonaOKFederacions?.isState(fav?.category);return he?openHEForecast(league,fav,data,initialTab,host,source):openFavoriteRanking(league,fav,data,initialTab,host,source);}
 window.ZonaOKOpenTeamRanking=routeRanking;
  window.ZonaOKOpenCompetitionRanking=(entry,data,source)=>{
   if(entry.federation==='WS'||String(entry.id).startsWith('WS:'))return;
   const league=String(entry.leagueId||entry.id).replace(/^HE:/,'').split(':')[0];
   return routeRanking(entry.federation==='HE'?'HE:'+league:league,{groupId:String(entry.id),category:entry.name,team:entry.team||''},data,0,null,source);
  };

})();
