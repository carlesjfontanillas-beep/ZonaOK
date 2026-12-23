/* ZonaOK Pronòstic — fonts HC i HE independents. */
(function(root){
'use strict';
const norm=x=>String(x??'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const group=r=>norm(r.competition||r.groupName||r.category||'');
const baseGroup=g=>g.replace(/ (?:GRUP|GRUPO|GROUP) [A-Z0-9]+$/,'').replace(/ (OR|PLATA|BRONZE|BRONCE) \d+$/,' $1');
const score=x=>x!==null&&x!==undefined&&x!==''&&Number.isInteger(Number(x))&&Number(x)>=0&&Number(x)<100;
const scored=r=>score(r.homeScore)&&score(r.awayScore);
const invalid=r=>/CANCEL|ANUL|SUSP|AJORN|APLAZ|NO DISPUT/.test(norm(r.status));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const average=(a,f)=>a.length?a.reduce((s,x)=>s+f(x),0)/a.length:0;
function todayTime(){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute}
function pending(r){return !scored(r)&&!invalid(r)&&/^\d{4}-\d{2}-\d{2}$/.test(r.iso||'')&&/^\d{2}:\d{2}$/.test(r.time||'')&&r.iso+'T'+r.time>todayTime()}
function history(rows,cutoff){
 const dedup=new Map();
 for(const r of rows||[]){
  if(!r||!scored(r)||invalid(r)||!r.iso||r.iso>=cutoff||!/^\d{4}-\d{2}-\d{2}$/.test(r.iso))continue;
  const g=group(r),h=norm(r.home),a=norm(r.away);if(!g||!h||!a||h===a)continue;
  const k=[g,r.iso,r.time||'',h,a].join('|'),v={g,h,a,iso:r.iso,time:r.time||'',hs:Number(r.homeScore),as:Number(r.awayScore)};
  if(!dedup.has(k))dedup.set(k,v);
  else if(dedup.get(k)&& (dedup.get(k).hs!==v.hs||dedup.get(k).as!==v.as))dedup.set(k,null);
 }
 return [...dedup.values()].filter(Boolean).sort((a,b)=>(a.iso+a.time).localeCompare(b.iso+b.time));
}
function poisson(l){const p=[Math.exp(-l)];for(let i=1;i<=80;i++){p.push(p[i-1]*l/i);if(i>l+12&&p[i]<1e-12)break}const sum=p.reduce((a,b)=>a+b,0);return p.map(x=>x/sum)}
function distribution(lh,la){const a=poisson(lh),b=poisson(la);let home=0,draw=0,away=0;const top=[];
 for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){const p=a[i]*b[j];if(i>j)home+=p;else if(i===j)draw+=p;else away+=p;top.push({h:i,a:j,p})}
 top.sort((x,y)=>y.p-x.p);return {home,draw,away,top:top.slice(0,5)};
}
function predict(row,rows,asOf,scenario=null){
 const cutoff=[String(row.iso||''),asOf||todayTime().slice(0,10)].sort()[0];
 const g=group(row),hg=scenario?norm(scenario.homeGroup):g,ag=scenario?norm(scenario.awayGroup):g,neutral=scenario?.venue==='neutral';
 const home=norm(row.home),away=norm(row.away),cross=hg!==ag;
 if(!hg||!ag||!home||!away||home===away||!cutoff)return {ok:false,reason:scenario?'Tria dos equips diferents amb el seu grup identificat.':'No s’ha identificat la competició o els equips.'};
 if(cross&&baseGroup(hg)!==baseGroup(ag))return {ok:false,reason:'Els equips de grups diferents han de ser de la mateixa categoria i nivell per poder-los comparar.'};
 // Group-scoped team names keep two unrelated squads with the same label from sharing results or ratings.
 const scope=(g,t)=>cross?g+'|'+t:t,h=scope(hg,home),a=scope(ag,away);
 const all=history(rows,cutoff),league=all.filter(x=>x.g===hg||x.g===ag).map(x=>cross?{...x,h:scope(x.g,x.h),a:scope(x.g,x.a)}:x);
 const pool=all.filter(x=>baseGroup(x.g)===baseGroup(hg));
 const hs=league.filter(x=>x.h===h||x.a===h),as=league.filter(x=>x.h===a||x.a===a);
 if(hs.length<3||as.length<3||league.length<6)return {ok:false,reason:cross?'Calen almenys 3 partits previs de cada equip al seu grup.':'Calen almenys 3 partits previs de cada equip al mateix grup.',nHome:hs.length,nAway:as.length,cutoff};
 const prior=pool.length>=12?pool:league,meanH=clamp(average(prior,x=>x.hs),.7,30),meanA=clamp(average(prior,x=>x.as),.7,30),mean=(meanH+meanA)/2;
 const elo=new Map(),rating=t=>elo.get(t)??1500;
 const homeAdv=clamp(400*Math.log10((meanH+.5)/(meanA+.5)),0,75);
 for(const x of league){const rh=rating(x.h),ra=rating(x.a),expected=1/(1+10**((ra-rh-homeAdv)/400)),actual=x.hs>x.as?1:x.hs===x.as?.5:0,k=24*(1+Math.min(1,Math.log1p(Math.abs(x.hs-x.as))*.3)),d=k*(actual-expected);elo.set(x.h,rh+d);elo.set(x.a,ra-d)}
 const sides=(rows,t)=>rows.map(x=>({opp:x.h===t?x.a:x.h,gf:x.h===t?x.hs:x.as,ga:x.h===t?x.as:x.hs,home:x.h===t}));
 const hv=sides(hs,h),av=sides(as,a);
 function stats(v,t,home){
  let gf=mean*3,ga=mean*3,w=3;
  for(let i=0;i<v.length;i++){const x=v[i],recent=i>=v.length-5?1.5:1,venue=!neutral&&x.home===home?1.15:1,weight=recent*venue;
   const opp=clamp((rating(x.opp)-1500)/400,-.5,.5);
   gf+=weight*x.gf*Math.exp(opp*.35);ga+=weight*x.ga*Math.exp(-opp*.35);w+=weight;
  }return {gf:gf/w,ga:ga/w,form:v.slice(-5).map(x=>x.gf>x.ga?'V':x.gf===x.ga?'E':'D').join(' '),pts:v.reduce((s,x)=>s+(x.gf>x.ga?3:x.gf===x.ga?1:0),0)/v.length};
 }
 const H=stats(hv,h,true),A=stats(av,a,false),diff=clamp((rating(h)-rating(a))/400,-.8,.8);
 const common=[...new Set(hv.map(x=>x.opp))].filter(o=>o!==a&&o!==h&&av.some(x=>x.opp===o));
 const gd=(v,o)=>average(v.filter(x=>x.opp===o),x=>x.gf-x.ga);
 const shared=common.length?average(common,o=>gd(hv,o)-gd(av,o)):0;
 const direct=hv.filter(x=>x.opp===a),headDiff=average(direct,x=>x.gf-x.ga);
 // Ratings from separate groups are not directly calibrated; shrink their
 // relative adjustment and never invent common opponents or head-to-head evidence.
 const adj=clamp((cross ? .5 : 1)*(.17*diff+.10*(H.pts-A.pts)/3)+.12*clamp(shared/(mean+1),-1,1)*common.length/(common.length+3)+.08*clamp(headDiff/(mean+1),-1,1)*direct.length/(direct.length+3),-.4,.4);
 const estH=Math.sqrt(Math.max(.05,H.gf*A.ga)),estA=Math.sqrt(Math.max(.05,A.gf*H.ga));
 const lh=clamp((neutral?estH:estH*meanH/mean)*Math.exp(adj),.12,35);
 const la=clamp((neutral?estA:estA*meanA/mean)*Math.exp(-adj),.12,35);
 return {ok:true,cutoff,nHome:hs.length,nAway:as.length,leagueCount:league.length,common:common.length,direct:direct.length,homeRating:Math.round(rating(h)),awayRating:Math.round(rating(a)),homeForm:H.form,awayForm:A.form,homePoints:H.pts,awayPoints:A.pts,lh,la,coverage:Math.min(hs.length,as.length)>=10&&league.length>=35?'Àmplia':Math.min(hs.length,as.length)>=5?'Mitjana':'Baixa',...distribution(lh,la)};
}
// Estimate goal shares using prior team matches with reconciled individual goals.
// Escenari coherent amb el marcador modal, amb reserva per a altres golejadors.
function allocateGoals(players,total){
 const n=Number.isInteger(total)&&total>=0?total:0;
 const weights=players.map(x=>Math.max(0,Number(x.share)||0)),sum=weights.reduce((a,b)=>a+b,0),den=Math.max(1,sum);
 const shares=[...weights.map(w=>w/den),Math.max(0,1-sum/den)];
 const parts=shares.map((share,i)=>({i,goals:Math.floor(n*share),remainder:n*share-Math.floor(n*share)}));
 const remaining=n-parts.reduce((a,x)=>a+x.goals,0);
 const order=parts.slice().sort((a,b)=>b.remainder-a.remainder||a.i-b.i);
 for(let i=0;i<remaining;i++)order[i%order.length].goals++;
 return {players:players.map((x,i)=>({...x,predictedGoals:parts[i].goals})),otherGoals:parts[players.length].goals};
}
function scorers(row,p,master,catalog,scenario=null){
 const empty=()=>({home:[],away:[],homeOther:0,awayOther:0});
 if(!p?.top?.length||master?.schema!=='zonaok-jugadors-v1'||master.source!=='FECAPA'||!master.players||!master.memberships||!Array.isArray(catalog?.matches))return empty();
 const leagueId=r=>String(r?.leagueId||r?.league||r?.liga||'');
 const g=group(row),h=norm(row.home),a=norm(row.away);
 const target=catalog.matches.filter(f=>f.iso===row.iso&&norm(f.home)===h&&norm(f.away)===a&&(group(f)===g||!group(f))&&(!row.time||!f.time||row.time===f.time));
 const explicit=leagueId(row),inferred=target.length===1?leagueId(target[0]):'';
 if(!scenario&&explicit&&inferred&&explicit!==inferred)return empty();
 const memberships=Object.values(master.memberships);
 const groupRoster=team=>memberships.filter(x=>x.seasonId===master.seasonId&&norm(x.teamName)===team&&norm(x.groupName||x.leagueName||'')===g);
 let league=explicit||inferred;
 if(!scenario&&!league){
  const leagues=new Set([h,a].flatMap(team=>groupRoster(team).map(leagueId)).filter(Boolean));
  if(leagues.size!==1)return empty();
  league=[...leagues][0];
 }
 function side(team,expected,modal,selectedLeague=league,selectedGroup=g){
  if(!selectedLeague||!selectedGroup)return {players:[],otherGoals:0};
  const roster=new Map();
  for(const x of memberships){
   if(x.seasonId!==master.seasonId||leagueId(x)!==selectedLeague||norm(x.teamName)!==team)continue;
   // El simulador necessita la pertinença exacta del grup escollit, fins i tot si hi ha equips amb el mateix nom.
   const membershipGroup=norm(x.groupName||x.leagueName||'');
   if(scenario?membershipGroup!==selectedGroup:x.groupName&&membershipGroup!==selectedGroup)continue;
   const id=String(x.playerId||''),player=master.players[id],sports=x.sports||{};
   const goals=sports.goals,played=sports.played;
   if(!id||!player||!Number.isInteger(goals)||goals<0||!Number.isInteger(played)||played<1||typeof player.name!=='string'||!player.name.trim())continue;
   const entry={id,name:player.name.trim(),goals,played};
   if(roster.has(id)){
    const prior=roster.get(id);
    if(prior&&(prior.goals!==goals||prior.played!==played))roster.set(id,null);
   }else roster.set(id,entry);
  }
  const candidates=[...roster.values()].filter(Boolean).filter(x=>x.goals>0);
  const total=candidates.reduce((sum,x)=>sum+x.goals,0);
  if(!total)return {players:[],otherGoals:0};
  for(const x of candidates){
   x.share=x.goals/(total+2);
   x.prob=1-Math.exp(-expected*x.share);
  }
  candidates.sort((x,y)=>y.goals-x.goals||y.goals/y.played-x.goals/x.played||x.name.localeCompare(y.name,'ca'));
  const allocated=allocateGoals(candidates,modal);
  const players=allocated.players.sort((x,y)=>y.predictedGoals-x.predictedGoals||y.prob-x.prob||x.name.localeCompare(y.name,'ca')).slice(0,8);
  return {players,otherGoals:Math.max(0,modal-players.reduce((sum,x)=>sum+x.predictedGoals,0))};
 }
 const H=scenario?side(h,p.lh,p.top[0].h,String(scenario.homeLeagueId||''),norm(scenario.homeGroup)):side(h,p.lh,p.top[0].h);
 const A=scenario?side(a,p.la,p.top[0].a,String(scenario.awayLeagueId||''),norm(scenario.awayGroup)):side(a,p.la,p.top[0].a);
 return {home:H.players,away:A.players,homeOther:H.otherGoals,awayOther:A.otherGoals};
}
const heLeague=r=>String(r?.leagueId||r?.league||'').replace(/^HE:/,'');
function heResults(row,packet){if(packet?.source!=='RFEP'||!Array.isArray(packet.rows))return [];const lid=heLeague(row);if(!lid)return [];return packet.rows.filter(r=>heLeague(r)===lid&&!/EN JOC|EN DIRECTE|LIVE|EN JUEGO|EN CURSO|PLAYING|IN PROGRESS|DESCANS/.test(norm(r.status)));}
function heScorers(row,p,packet){
 const empty={home:[],away:[],homeOther:0,awayOther:0};
 if(!['RFEP','RFEP-actes-calculat'].includes(packet?.source)||!Array.isArray(packet.rows)||!p.ok)return empty;
 function side(team,expected,modal){
  const players=new Map();
  for(const r of packet.rows){
   if(heLeague(r)!==heLeague(row)||norm(r.teamName)!==norm(team)||!r.playerId||!r.name||r.position==='goalkeeper')continue;
   const id=String(r.playerId);if(!players.has(id))players.set(id,{id,name:r.name,acts:new Map()});
   const q=players.get(id);
   for(const a of r.matches||[]){const date=a.iso||a.date,g=a.stats?.goals;if(!a.matchId||!date||date>=p.cutoff||a.position!=='field'||!Number.isInteger(g)||g<0)continue;const k=String(a.matchId);if(!q.acts.has(k))q.acts.set(k,g);else if(q.acts.get(k)!==g)q.acts.set(k,null);}
  }
  const candidates=[...players.values()].map(q=>({id:q.id,name:q.name,goals:[...q.acts.values()].filter(Number.isInteger).reduce((s,g)=>s+g,0),played:[...q.acts.values()].filter(Number.isInteger).length})).filter(q=>q.goals>0&&q.played>0);
  const total=candidates.reduce((s,q)=>s+q.goals,0);if(!total)return {players:[],otherGoals:modal};
  for(const q of candidates){q.share=q.goals/(total+2);q.prob=1-Math.exp(-expected*q.share);}
  const list=allocateGoals(candidates,modal).players.sort((a,b)=>b.predictedGoals-a.predictedGoals||b.prob-a.prob||a.name.localeCompare(b.name,'ca')).slice(0,8);
  return {players:list,otherGoals:Math.max(0,modal-list.reduce((s,q)=>s+q.predictedGoals,0))};
 }
 const h=side(row.home,p.lh,p.top[0].h),a=side(row.away,p.la,p.top[0].a);return {home:h.players,away:a.players,homeOther:h.otherGoals,awayOther:a.otherGoals};
}
const api={predict,pending,distribution,history,scorers,allocateGoals,heResults,heScorers};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
const el=(tag,cls,t)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(t!==undefined)n.textContent=t;return n};
let hcHistory=null;
function fullHcHistory(){
 const rows=root.ZonaOKFullAgendaRows;
 if(root.ZonaOKAgendaCoverage?.full===true&&Array.isArray(rows)&&rows.length)return Promise.resolve(rows);
 if(hcHistory&&(hcHistory.pending||Date.now()-hcHistory.loadedAt<5000))return hcHistory.promise;
 const slot={pending:true,loadedAt:0,promise:null};hcHistory=slot;
 slot.promise=Promise.resolve().then(async()=>{
  // Inici can show the compact weekly agenda while the season is still loading.
  // Never send that partial history to the prediction engine.
  if(typeof root.ZonaOKReadAgendaPacket==='function'){
   const packet=await root.ZonaOKReadAgendaPacket();
   if(packet?.schema!=='zonaok-all-v1'||packet.kind!=='agenda'||packet.coverage||!Array.isArray(packet.rows)||!packet.rows.length)throw Error('Històric HC');
   return packet.rows;
  }
  const response=await fetch('zonaok-tots-partits.json',{cache:'no-cache'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const packet=await response.json();
  if(packet?.schema!=='zonaok-partits-total-v1'||packet.coverage||!Array.isArray(packet.matches)||!packet.matches.length)throw Error('Històric HC');
  return packet.matches;
 }).then(rows=>{slot.pending=false;slot.loadedAt=Date.now();return rows},error=>{if(hcHistory===slot)hcHistory=null;throw error});
 return slot.promise;
}
function data(row){
 if(row?.federation==='HE')return fetch('esp/resultats.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Resultats HE');return r.json()}).then(p=>heResults(row,p));
 return fullHcHistory();
}
async function simulateMatch({home,away,homeGroup,awayGroup,venue='home'}){
 const asOf=todayTime().slice(0,10),row={home,away,competition:homeGroup,iso:asOf};
 const rows=await data(row);
 const p=predict(row,rows,asOf,{homeGroup,awayGroup,venue});
 const crest=(team,competition)=>{
  const t=norm(team),g=norm(competition),exact=new Set(),other=new Set();
  for(const match of rows){
   if(!match||match.federation==='HE'||match.federation==='WS')continue;
   for(const side of ['home','away']){
    if(norm(match[side])!==t||!match[side+'Logo'])continue;
    (group(match)===g?exact:other).add(match[side+'Logo']);
   }
  }
  return exact.size===1?[...exact][0]:!exact.size&&other.size===1?[...other][0]:'';
 };
 return {...p,homeLogo:p.ok?crest(home,homeGroup):'',awayLogo:p.ok?crest(away,awayGroup):'',crossGroup:norm(homeGroup)!==norm(awayGroup),neutral:venue==='neutral'};
}
function pct(p){return (p*100).toLocaleString('ca-ES',{maximumFractionDigits:1})+'%'}
function line(parent,label,value){const n=el('div','zok-af-event');n.append(el('span','zok-af-muted',label),el('strong','',value));parent.append(n)}
function resultsChart(p){
 const chart=el('section','zok-pred-results');chart.setAttribute('aria-label','Probabilitats dels cinc marcadors més probables');
 const max=Math.min(1,Math.max(.05,Math.ceil(p.top[0].p*20)/20));
 for(const [i,x] of p.top.entries()){
  const line=el('div','zok-pred-result-line'),label=el('strong','zok-pred-result-score',x.h+' : '+x.a),track=el('div','zok-pred-result-track'),fill=el('span','zok-pred-result-fill'+(i===0?' first':''));
  fill.style.width=clamp(x.p/max*100,0,100)+'%';track.append(fill);track.setAttribute('aria-hidden','true');
  line.append(label,track,el('b','zok-pred-result-percent',pct(x.p)));chart.append(line)
 }
 const axis=el('div','zok-pred-result-axis');axis.append(el('span','','0%'),el('span','',pct(max)));chart.append(axis);
 chart.append(el('p','zok-pred-result-note','Altres marcadors: '+pct(clamp(1-p.top.reduce((s,x)=>s+x.p,0),0,1))));
 return chart;
}
function scorerData(rows){
 const refresh=String(Date.now());
 const publishedURL=path=>{
  const url=new URL(path,document.baseURI);
  url.searchParams.set('_zonaok_refresh',refresh);
  return url.href;
 };
 const opts={cache:'no-store',credentials:'same-origin'};
 return Promise.all([
  fetch(publishedURL('imports/jugadors-master.json.gz'),opts).then(r=>{if(!r.ok||typeof DecompressionStream==='undefined')throw Error('Jugadors');return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()}),
  Promise.resolve({matches:rows})
 ]);
}
// Ajustem l'alçada de les gràfiques a l'espai real del diàleg.
// En pantalles molt petites o amb text ampliat es conserva el scroll accessible.
function fitPrediction(d){
 if(!d.open)return;
 const body=d.querySelector('.zok-af-body'),plots=[...d.querySelectorAll('.zok-pred-scorer-plot')];
 if(!body)return;
 d.classList.remove('zok-pred-tight');
 d.style.removeProperty('--zok-pred-plot-height');
 const shrink=()=>{
  const overflow=body.scrollHeight-body.clientHeight;
  if(overflow<=1||!plots.length)return;
  const rows=d.querySelectorAll('.zok-pred-scorer-columns').length||1;
  const current=plots[0].getBoundingClientRect().height;
  d.style.setProperty('--zok-pred-plot-height',Math.max(34,Math.floor(current-overflow/rows-2))+'px');
 };
 shrink();
 if(body.scrollHeight>body.clientHeight+1){
  d.classList.add('zok-pred-tight');
  shrink();
 }
 body.scrollTop=0;
}
function renderScorers(host,row,p,d,rows,scenario=null,isCurrent=()=>Boolean(d?.open)){
 const active=()=>isCurrent()&&(scenario||host.isConnected);
 const fit=()=>{if(d?.open)requestAnimationFrame(()=>fitPrediction(d));};
 host.append(el('p','zok-af-muted','Carregant golejadors…'));
 const task=row.federation==='HE'?fetch('esp/fitxes-calculades.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Fitxes HE');return r.json()}).then(packet=>heScorers(row,p,packet)):Promise.resolve(rows).then(scorerData).then(([master,catalog])=>scorers(row,p,master,catalog,scenario));
 return task.then(lists=>{
  if(!active())return;host.replaceChildren();
  const max=Math.max(1,...lists.home.map(x=>x.predictedGoals),...lists.away.map(x=>x.predictedGoals),lists.homeOther,lists.awayOther);
  const label=n=>n===1?'1 gol':n+' gols';
  function bar(chart,name,goals,prob,first,compact){
   const item=el('div','zok-pred-scorer-column'),plot=el('div','zok-pred-scorer-plot'),stack=el('div','zok-pred-scorer-stack'),count=el('b','zok-pred-scorer-count',String(goals)),fill=el('span','zok-pred-scorer-fill'+(first?' first':''));
   fill.style.height=clamp(goals/max*100,0,100)+'%';
   plot.append(fill,count);plot.setAttribute('aria-hidden','true');
   const words=String(name).trim().split(/\s+/),short=compact&&words.length>2?words[0]+' '+words[1]+' '+words.slice(2).map(w=>w.charAt(0)+'.').join(' '):name;
   const playerLabel=el('strong','zok-pred-scorer-name',short);playerLabel.title=name;stack.append(playerLabel);
   if(prob!==null){const small=el('small','zok-pred-scorer-prob',pct(prob));small.title='Probabilitat estimada de marcar almenys un gol';stack.append(small)}
   item.append(plot,stack);
   item.setAttribute('aria-label',name+': '+label(goals)+(prob===null?'':', '+pct(prob)+' de marcar almenys un gol'));
   chart.append(item);
  }
  for(const [side,name,total,other] of [['home',row.home,p.top[0].h,lists.homeOther],['away',row.away,p.top[0].a,lists.awayOther]]){
   const section=el('section','zok-pred-scorer-team'),head=el('div','zok-pred-scorer-heading');head.append(el('h4','',name),el('b','',label(total)));section.append(head);
   const list=lists[side];
   if(!list.length){section.append(el('p','zok-af-muted','No hi ha prou actes amb gols individuals verificables.'));host.append(section);continue}
   const compact=list.length>6;
   const chart=el('div','zok-pred-scorer-columns'+(compact?' zok-pred-eight':''));
   chart.style.gridTemplateColumns='repeat('+list.length+', minmax(0, 1fr))';chart.setAttribute('aria-label','Gràfica de gols previstos · '+name);
   for(const [i,x] of list.entries())bar(chart,x.name,x.predictedGoals,x.prob,i===0,compact);
   section.append(chart);
   if(other>0)section.append(el('p','zok-pred-other-goals','Altres golejadors · '+label(other)));
   host.append(section)
  }
  if(!scenario&&(lists.home.length||lists.away.length))host.append(el('p','zok-af-muted','Gols previstos · % de marcar almenys un gol. Alineacions no confirmades.'));
  fit();
 }).catch(()=>{if(active()){host.replaceChildren(el('p','zok-af-muted','No s’han pogut carregar les estadístiques individuals.'));fit()}});
}
function renderSimulationScorers(host,scenario,p,isCurrent){
 const row={home:scenario.home,away:scenario.away,competition:scenario.homeGroup,iso:p.cutoff};
 // Reutilitzem les mateixes gràfiques i estadístiques individuals de Pronòstic.
 // No fem servir l'altre grup ni altres equips si falta cobertura del seleccionat.
 return renderScorers(host,row,p,null,fullHcHistory(),scenario,isCurrent);
}
function favoritePhaseFooter(row){
 if(row.federation==='HE'||typeof root.ZonaOKOpenTeamRanking!=='function')return null;
 let state;try{state=JSON.parse(localStorage.getItem('ZONAOK_FAVORITS_V1')||'{}')}catch(_){return null}
 const key=v=>{const n=norm(v);const c=n.match(/^(?:CP )?SANT CELONI(?: ([A-Z]))?$/)||n.match(/^CPSC(?: ([A-Z]))?$/);return c?'CP SANT CELONI'+(c[1]?' '+c[1]:''):n==='BAR'?'BARCA':n};
 const teams=[row.home,row.away].map(key),category=group(row),league=String(row.leagueId||row.league||row.liga||'');
 const favorites=(Array.isArray(state.teams)?state.teams:[]).flatMap(id=>{
  if(typeof id!=='string')return [];const parts=id.split('|');if(parts.length<3||parts[0]==='HE')return [];
  const team=norm(parts[1]),cat=norm(parts.slice(2).join('|')),stored=String(state.teamLeagueIds?.[id]||root.ZonaOKLookupTeamLeague?.(id)||'');
  if(!teams.includes(key(team))||!(cat===category||(!category&&league&&stored===league)))return [];
  return [{id,team:key(team),category:cat,league:stored||league}];
 });
 if(!favorites.length)return null;
 const footer=el('footer','zok-pred-phase-footer');footer.style.cssText='flex:none;margin-top:auto;padding:7px 9px 10px;border-top:1px solid #45627a;background:#0c263c;display:grid;gap:5px';
 let selected=favorites[0];
 if(favorites.length>1){const select=el('select');select.setAttribute('aria-label','Equip favorit');select.style.cssText='width:100%;background:#173950;color:#ecf5ff;border:1px solid #52738a;border-radius:8px;padding:5px;font:inherit';favorites.forEach((f,i)=>{const o=el('option','',f.team);o.value=String(i);select.append(o)});select.onchange=()=>{selected=favorites[Number(select.value)]||favorites[0]};footer.append(select)}
 const actions=el('div');actions.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:6px';
 ['Rànquing','Pronòstic nova fase'].forEach((label,index)=>{const b=el('button','',label);b.type='button';b.style.cssText='min-height:42px;padding:7px 4px;border:1px solid #52738a;border-radius:9px;font:inherit;font-size:clamp(11px,3.2vw,14px);font-weight:800;cursor:pointer;background:'+(index?'#173950':'#fbc252')+';color:'+(index?'#d9e8f4':'#142c40');b.onclick=()=>root.ZonaOKOpenTeamRanking(selected.league,selected,undefined,index);actions.append(b)});
 footer.append(actions);return footer;
}
function show(row,retro=false){
 const source=row.federation==='HE'?'RFEP':'FECAPA';
 const d=el('dialog','zok-af-dialog zok-prediction-dialog');d.setAttribute('aria-label','Pronòstic ZonaOK');
 const head=el('header','zok-af-header'),title=el('div');title.append(el('small','','ZONAOK · '+(row.federation==='HE'?'HE':'FECAPA')),el('strong','','PRONÒSTIC DEL PARTIT'));const close=el('button','zok-af-close','×');close.type='button';close.setAttribute('aria-label','Tancar pronòstic');close.onclick=()=>d.close();head.append(title,close);
 const body=el('div','zok-af-body'),summary=el('div','zok-af-top'),content=el('div','zok-af-content');summary.append(el('h2','',row.competition||'Partit'),el('p','zok-af-muted',[row.iso,row.time].filter(Boolean).join(' · ')));body.append(summary,content);d.append(head,body);const phaseFooter=favoritePhaseFooter(row);if(phaseFooter)d.append(phaseFooter);content.append(el('p','zok-af-muted','Carregant l’històric de resultats '+source+'…'));document.body.append(d);const resize=()=>requestAnimationFrame(()=>fitPrediction(d));window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);d.addEventListener('close',()=>{window.removeEventListener('resize',resize);window.visualViewport?.removeEventListener('resize',resize);d.remove()},{once:true});d.showModal();
 data(row).then(rows=>{if(!d.open)return;const p=predict(row,rows);content.replaceChildren();if(!p.ok){content.append(el('h3','','Pronòstic no disponible'),el('p','zok-af-muted','No hi ha prou dades disponibles per a aquest partit.'));return}
 const score=el('div','zok-af-score');score.append(el('strong','zok-af-team',row.home),el('b','',p.top[0].h+' : '+p.top[0].a),el('strong','zok-af-team',row.away));content.append(score,el('p','zok-af-muted','Marcador exacte més probable · '+pct(p.top[0].p)));
 const bar=el('div','zok-pred-bar');for(const [v,c] of [[p.home,'#53b58a'],[p.draw,'#fbc252'],[p.away,'#df777b']]){const n=el('span');n.style.width=v*100+'%';n.style.background=c;bar.append(n)}content.append(bar);
 const grid=el('div','zok-pred-probs');for(const [label,v] of [['Victòria local',p.home],['Empat',p.draw],['Victòria visitant',p.away]]){const n=el('div','zok-af-metric');n.append(el('b','',pct(v)),el('small','',label));grid.append(n)}content.append(grid);
 content.append(el('h3','','Marcadors més probables'),resultsChart(p));
 const scorersHost=el('div','zok-pred-scorers');content.append(el('h3','','Golejadors més probables'),scorersHost);renderScorers(scorersHost,row,p,d,rows);
 if(retro&&scored(row))line(content,'Resultat real '+source,row.homeScore+' : '+row.awayScore);
 content.append(el('p','zok-af-muted',(retro?'Estimació retrospectiva, no arxivada abans del partit. ':'')+'Pronòstic orientatiu · '+source+'. Probabilitats no calibrades.'));
 requestAnimationFrame(()=>fitPrediction(d));
 }).catch(()=>{if(d.open)content.replaceChildren(el('p','zok-af-muted','No s’han pogut carregar les dades de '+source+'. Torna-ho a provar.'))});
}
function button(row){const b=el('button','zok-acta-action zok-prediction-action','▥ Pronòstic');b.type='button';b.setAttribute('aria-label','Pronòstic de '+row.home+' contra '+row.away);if(row.federation!=='HE')b.addEventListener('pointerdown',()=>fullHcHistory().catch(()=>{}),{passive:true});b.onclick=e=>{e.stopPropagation();show(row)};return b}
root.ZonaOKPrediction={...api,show,button,simulateMatch,renderSimulationScorers};
})(typeof window!=='undefined'?window:globalThis);
