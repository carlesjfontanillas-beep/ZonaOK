/* ZonaOK — fitxa pròpia d'acta. Dades publicades FECAPA i RFEP. */
(function(root){
'use strict';
const int=x=>Number.isInteger(x)&&x>=0,fmt=x=>int(x)?String(x):'',str=x=>typeof x==='string'?x.trim():'';
const normName=x=>str(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,' ').trim().toUpperCase();
function equivalentActaName(actual,person){
 const expected=normName(person),parts=str(actual).split(',');
 return normName(actual)===expected||(parts.length===2&&parts.every(p=>normName(p))&&normName(parts[1]+' '+parts[0])===expected);
}
function identity(url){try{const u=new URL(url);if(u.protocol!=='https:'||!['www.hoqueipatins.fecapa.cat','hoqueipatins.fecapa.cat'].includes(u.hostname)||u.username||u.password||u.port)return null;const l=u.searchParams.get('liga'),m=u.searchParams.get('partido');return /^\d{3,10}$/.test(l||'')&&/^\d{3,10}$/.test(m||'')?{leagueId:l,matchId:m,key:l+'|'+m,url:u.href}:null}catch{return null}}
function canonicalActaURL(url){
 const official=identity(url);if(!official)return '';
 const u=new URL(official.url);
 if(u.searchParams.getAll('liga').length!==1||u.searchParams.getAll('partido').length!==1)return '';
 u.hostname='www.hoqueipatins.fecapa.cat';u.hash='';u.searchParams.sort();return u.href;
}
// Confirmed user-reported source discrepancy: do not show a stale roster until
// a full official acta snapshot is newer than the discrepancy report.
const reportedActaConflicts=Object.freeze({'4789|152687':'2026-12-12T20:15:00Z'});
const supplementalIndexes=new WeakMap();
function hcSupplementalDetails(id,fixture,state){
 const matches=state?.matches,url=canonicalActaURL(id.url),scores=[fixture?.homeScore,fixture?.awayScore];
 if(!matches||typeof matches!=='object'||!url||!scores.every(int)||reportedActaConflicts[id.key])return {};
 const status=str(fixture?.status),iso=str(fixture?.iso);
 const legacy=!status&&/^\d{4}-\d{2}-\d{2}$/.test(iso)&&iso<new Date().toISOString().slice(0,10);
 if(!legacy&&!/^(final|finalitzat|acabat)$/i.test(status))return {};
 let index=supplementalIndexes.get(matches);
 const key=(url,matchId,h,a)=>JSON.stringify([url,matchId,h,a]);
 if(!index){
  index=new Map();
  for(const [stateKey,entry] of Object.entries(matches)){
   if(entry?.status!=='verified'||entry.partial===true||entry.details?.source!=='FECAPA')continue;
   const m=/^\d{3,10}\|(\d{3,10})$/.exec(stateKey);if(!m)continue;
   let p;try{p=JSON.parse(entry.fingerprint)}catch{continue}
   if(!Array.isArray(p)||!int(p[0])||!int(p[1])||p[3]!=='available'||(p[2]!==''&&!/^final$/i.test(p[2])))continue;
   const linked=identity(p[4]),canonical=canonicalActaURL(p[4]);
   if(!canonical||linked.matchId!==m[1])continue;
   const sig=key(canonical,m[1],p[0],p[1]),values=index.get(sig)||[];
   values.push({details:entry.details,legacy:p[2]===''});index.set(sig,values);
  }
  supplementalIndexes.set(matches,index);
 }
 const values=(index.get(key(url,id.matchId,...scores))||[]).filter(x=>legacy||!x.legacy);
 return values.length===1?values[0].details:{};
}
function hcKeeperVerified(f,entry,id){
 const scores=[f?.homeScore,f?.awayScore],status=str(f?.status),iso=str(f?.iso);
 const legacy=!status&&/^\d{4}-\d{2}-\d{2}$/.test(iso)&&iso<new Date().toISOString().slice(0,10);
 if(entry?.status!=='verified'||entry.details?.source!=='FECAPA'||!scores.every(int)||(!legacy&&!/^(final|finalitzat|acabat)$/i.test(status)))return false;
 if(reportedActaConflicts[id.key]&&!(Date.parse(entry.checkedAt)>Date.parse(reportedActaConflicts[id.key])))return false;
 try{const a=JSON.parse(entry.fingerprint);return a[0]===scores[0]&&a[1]===scores[1]&&(/^final$/i.test(a[2])||(legacy&&a[2]===''))&&a[3]==='available';}catch{return false;}
}
function officialKeeperScores(report){
 if(report?.validated!==true)return null;
 const scores=['home','away'].map(side=>{const c=report.scoreCheck?.[side];return c?.matches===true?c.teamScore:null;});
 return scores.every(int)?scores:null;
}
function reportSides(report){
 const r=report?.rows||[];
 return {home:r.filter(p=>p.side==='home'),away:r.filter(p=>p.side==='away')};
}
function verifiedReportRoster(f,report){
 const pair=officialKeeperScores(report);
 return pair&&pair[0]===f.homeScore&&pair[1]===f.awayScore?reportSides(report):null;
}
function buildKeeperIndex(K,scope,catalog,master,state){
 const index=new Map(),add=(l,m,sides,scores)=>{
   const key=K.recordKey(scope,l,m);
   if(!key)return;
   if(index.has(key)){index.set(key,null);return;}
   const record=K.automatic(scope,scores,sides)||{scores:[...scores],home:null,away:null,automatic:true};
   // A verified scoreboard with no goals against needs no split, even with multiple listed keepers.
   // Keep the existing identity and participation checks; this index does not establish minutes played.
   for(const [i,side] of ['home','away'].entries()){
     if(scores[1-i]!==0||record[side])continue;
     const played=new Set();
     for(const keeper of sides[side]||[]){
       const single=K.automatic(scope,scores,{...sides,[side]:[keeper]});
       for(const id of single?.[side]?.played||[])played.add(id);
     }
     if(played.size)record[side]={goals:[],played:[...played]};
   }
   index.set(key,record.home||record.away?record:null);
 };
 if(scope==='HC'){
   if(!master||!(master.source==='FECAPA'||master.trusted===true))return index;
   const byMatch=new Map();
   for(const a of Object.values(master.matchAppearances||{})){
     if(a.position!=='goalkeeper'||!['home','away'].includes(a.side))continue;
     const key=a.leagueId+'|'+a.matchId,person=master.players?.[a.playerId];
     if(!byMatch.has(key))byMatch.set(key,{home:[],away:[]});
     const disputed=!str(person?.name)||(!!str(a.actaName)&&!equivalentActaName(a.actaName,person.name));
     const conflict=reportedActaConflicts[key];
     byMatch.get(key)[a.side].push({...a,identityDisputed:disputed||!!(conflict&&!(Date.parse(a.checkedAt)>Date.parse(conflict)&&str(a.actaName)))});
   }
   for(const r of catalog?.matches||[]){
     const id=identity(r.actaUrl);if(!id||!byMatch.has(id.key)||!hcKeeperVerified(r,state?.matches?.[id.key],id))continue;
     add(id.leagueId,id.matchId,byMatch.get(id.key),[r.homeScore,r.awayScore]);
   }
 }else if(catalog?.source===(scope==='HE'?'RFEP':'WSE')){
   for(const r of catalog.rows||[]){
     const report=scope==='HE'?(r.officialValidated===true?r.official:null):r.report,pair=officialKeeperScores(report);
     if(pair)add(r.leagueId,r.officialMatchId||r.matchId,reportSides(report),pair);
   }
 }
 return index;
}
function matchData(id,row,catalog,master,state){
 const matches=(catalog?.matches||[]).filter(r=>{const linked=identity(r.actaUrl);return linked?linked.key===id.key:String(r.leagueId||r.league)===id.leagueId&&String(r.matchId||r.id)===id.matchId});
 const fixture=matches.length===1?{...row,...matches[0]}:row;
 const people=master?.players||{},seen=new Set(),sides={home:[],away:[]},keeperRoster={home:[],away:[]};
 const officialURL=canonicalActaURL(id.url),exact=[],aliases=[];
 if(master?.source==='FECAPA'||master?.trusted===true)for(const a of Object.values(master.matchAppearances||{})){
  if(String(a.matchId)!==id.matchId||(a.side!=='home'&&a.side!=='away'))continue;
  if(String(a.leagueId)===id.leagueId)exact.push(a);
  else if(officialURL&&canonicalActaURL(a.actaUrl)===officialURL)aliases.push(a);
 }
 for(const a of exact.concat(aliases)){
  if(String(a.leagueId)===id.leagueId&&a.position==='goalkeeper'){const person=people[a.playerId],name=str(person?.name);keeperRoster[a.side].push({...a,identityDisputed:!name||!!str(a.actaName)&&!equivalentActaName(a.actaName,name)});}
  if(seen.has(String(a.playerId)))continue;
  const person=people[a.playerId];if(!person||!str(person.name))continue;const matchName=str(a.actaName)||str(person.name);if(!matchName)continue;seen.add(String(a.playerId));sides[a.side].push({...a,name:matchName,identityDisputed:!!str(a.actaName)&&!equivalentActaName(a.actaName,person.name)});
 }
 for(const side of Object.values(sides))side.sort((a,b)=>(a.shirtNumber??999)-(b.shirtNumber??999)||a.name.localeCompare(b.name,'ca'));
 const entry=state?.matches?.[id.key],details=entry?.details?.source==='FECAPA'?entry.details:entry?{}:hcSupplementalDetails(id,fixture,state);
 const reportedAt=Date.parse(reportedActaConflicts[id.key]||'');
 let integrityPending=false;
 if(Number.isFinite(reportedAt)){
  const appearances=[...sides.home,...sides.away];
  const fresh=entry?.status==='verified'&&Date.parse(entry.checkedAt)>reportedAt&&appearances.length>0&&
   appearances.every(a=>str(a.actaName)&&Date.parse(a.checkedAt)>reportedAt);
  if(!fresh){sides.home.length=0;sides.away.length=0;integrityPending=true}
 }
 return {fixture,sides,details,integrityPending,keeperRoster:!integrityPending&&matches.length===1&&hcKeeperVerified(fixture,entry,id)?keeperRoster:null};
}
function heIdentity(row){
 const leagueId=String(row.leagueId||row.league||'').replace(/^HE:/,''),matchId=String(row.officialMatchId||row.matchId||'').replace(/^HE:/,'');
 return /^\d{3,10}$/.test(leagueId)&&/^\d{3,10}$/.test(matchId)?{leagueId,matchId,key:leagueId+'|'+matchId}:null;
}
function heMatchData(id,row,packet){
 const sides={home:[],away:[]},details={},fixture=row;
 if(packet?.source!=='RFEP')return {fixture,sides,details};
 const entries=(packet.rows||[]).filter(a=>String(a.leagueId)===id.leagueId&&String(a.matchId)===id.matchId);
 if(entries.length!==1)return {fixture,sides,details};
 const a=entries[0],official=a.officialValidated===true&&a.official?.validated===true?a.official:null,people=new Map();
 for(const x of [...(a.summary?.rows||[]),...(official?.rows||[])]){
  if(!sides[x.side]||!x.playerId||!str(x.name))continue;
  const key=x.side+'|'+String(x.playerId),prev=people.get(key)||{};
  people.set(key,{...prev,...x,name:prev.name||x.name,stats:{...prev.stats,...x.stats},playerId:'HE:'+String(x.playerId)});
 }
 for(const p of people.values())sides[p.side].push(p);
 for(const side of Object.values(sides))side.sort((a,b)=>(a.shirtNumber??999)-(b.shirtNumber??999)||a.name.localeCompare(b.name,'ca'));
 if(official){details.periods=Array.isArray(official.periods)?official.periods:[];const total=details.periods.find(p=>String(p.period).toUpperCase()==='TOTAL');const fouls=String(total?.fouls||'').match(/^(\d+)\s*[-:]\s*(\d+)$/);if(fouls)details.fouls={home:Number(fouls[1]),away:Number(fouls[2])};}
 return {fixture,sides,details,keeperRoster:verifiedReportRoster(fixture,official)};
}
function wsMatchData(row,entry){
 const sides={home:[],away:[]},details={},fixture=row;
 if(!entry?.report?.validated)return {fixture,sides,details};
 const r=entry.report,m=r.metadata||{};
 for(const p of r.rows||[])if(sides[p.side]&&p.playerId)sides[p.side].push({...p,playerId:'WS:'+p.playerId});
 details.periods=r.periods||[];const total=details.periods.find(p=>String(p.period).toUpperCase()==='TOTAL'),fouls=String(total?.fouls||'').match(/^(\d+)\s*[-:]\s*(\d+)$/);
 if(fouls)details.fouls={home:Number(fouls[1]),away:Number(fouls[2])};
 details.header={competition:m.COMPETITION,season:m.SEASON,venue:m.VENUE,town:m.TOWN,round:m.ROUND,referee1:m['REFEREE 1'],referee2:m['REFEREE 2'],timekeeper:m.TIMEKEEPER,assistantReferee:m['ASSISTANT REFEREE'],startTime:m['START TIME']};
 details.staff={home:[],away:[]};for(const p of r.staff||[])if(details.staff[p.side])details.staff[p.side].push(p);
 return {fixture,sides,details,keeperRoster:verifiedReportRoster(fixture,r)};
}
if(typeof module!=='undefined'&&module.exports){module.exports={identity,matchData,heIdentity,heMatchData,wsMatchData,buildKeeperIndex};return}
const el=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
const button=(label,fn,cls)=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b};
let active=null,cache=null,heCache=null;
async function json(path,gz=false){const r=await fetch(path,{cache:'no-cache',credentials:'same-origin'});if(!r.ok)throw Error('HTTP '+r.status);if(gz){if(typeof DecompressionStream==='undefined')throw Error('gzip');return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json()}return r.json()}
function loadedPlayers(){const d=root.ZonaOKJugadors;if(!d?.loaded||d.preview)return null;return {trusted:true,players:Object.fromEntries(d.players.map(p=>[p.playerId,p])),matchAppearances:d.appearances}}
function data(){if(!cache){cache=Promise.allSettled([json('zonaok-tots-partits.json'),loadedPlayers()||json('imports/jugadors-master.json.gz',true),json('imports/jugadors-maintenance-state.json')]).then(xs=>xs.map(x=>x.status==='fulfilled'?x.value:null));setTimeout(()=>{cache=null},60000)}return cache}
function heData(){if(root.ZonaOKFederacions?.loadActes)return root.ZonaOKFederacions.loadActes();if(!heCache){heCache=json('esp/actes.json').catch(()=>null);setTimeout(()=>{heCache=null},60000)}return heCache}
const keeperIndexes=new Map();
function loadKeeperDefaults(scope){
 const K=root.ZonaOKKeepers;if(!K)return Promise.resolve();
 if(!keeperIndexes.has(scope)){
   const packets=scope==='HC'?data():scope==='HE'?heData().then(r=>[r]):json('ws/actes.json').then(r=>[r]);
   const lookup=packets.then(args=>{
     if(!args[0]||(scope==='HC'&&(!args[1]||!args[2])))throw Error('Actes no disponibles');
     K.useDefaults(scope,buildKeeperIndex(K,scope,...args));
   }).catch(()=>{keeperIndexes.delete(scope);});
   keeperIndexes.set(scope,lookup);
 }
 return keeperIndexes.get(scope);
}
const colors={yellowCards:'#fbc252',blueCards:'#3893f5',redCards:'#ed5353'};
function icon(k){const n=el('span','zok-af-card');n.style.background=colors[k];n.setAttribute('aria-label',({yellowCards:'Grogues',blueCards:'Blaves',redCards:'Vermelles'})[k]);return n}
function metric(label,value){const n=el('div','zok-af-metric');n.append(el('b','',fmt(value)),el('small','',label));return n}
function addFacts(parent,heading,items){const known=items.filter(([_,v])=>str(v)||int(v));if(!known.length)return;if(heading)parent.append(el('h3','',heading));for(const [k,v] of known){const line=el('div','zok-af-event');line.append(el('span','zok-af-muted',k),el('strong','',String(v)));parent.append(line)}}
function addStaff(parent,details,home,away){for(const [side,name] of [['home',home],['away',away]]){addFacts(parent,'Cos tècnic · '+name,(details.staff?.[side]||[]).map(p=>[p.role,p.name]))}}
function team(name,logo,row,side){const n=el('div','zok-af-team');if(/^https:\/\/sidgad\.cloud\/(?:fecapa|rfep|fep|worldskate)\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(str(logo))){const img=el('img');img.src=logo;img.alt='';n.append(img)}n.append(el('strong','',name||'—'));window.ZonaOKTeamLink?.bind(n,row,side,name);return n}
function playerLink(a){if(a.identityDisputed){const v=el('span','zok-af-player',a.name);v.title='Identitat del partit FECAPA diferent de la fitxa general; enllaç desactivat';return v}const l=el('a','zok-af-player',a.name);l.href='jugadors.html?playerId='+encodeURIComponent(a.playerId);l.onclick=e=>{if(root.ZonaOKOpenActaPlayer){e.preventDefault();const dialog=active;active=null;dialog?.close();if(!root.ZonaOKOpenActaPlayer(a.playerId))location.href=l.href}};return l}
function keeperEditor(model,id,scope,sharedState,onSaved){
 const K=root.ZonaOKKeepers, f=model.fixture;
 if(!K||model.integrityPending||/programat|ajornat|susp[eè]|cancel|anul|en joc|en directe|live|pendent/i.test(f.status||''))return null;
 const scores=[f.homeScore,f.awayScore],key=K.recordKey(scope,id.leagueId,id.matchId);
 if(!key||!scores.every(n=>Number.isInteger(n)&&n>=0&&n<=99))return null;
 const roster={};
 for(const side of ['home','away']){
   const seen=new Set();roster[side]=model.sides[side].filter(a=>{
     const pid=K.playerKey(scope,a.playerId);
     if(a.position!=='goalkeeper'||a.identityDisputed||!pid||seen.has(pid))return false;
     seen.add(pid);return true;
   }).map(a=>({id:K.playerKey(scope,a.playerId),name:a.name}));
 }
 const published=K.stored()[key], shared=sharedState==='ready'&&['home','away'].some(side=>K.sharedMatch?.(key,scores,side));
 const admin=K.isAdmin(), localOnly=sharedState==='error'&&!!model.keeperRoster;
 const editableSide=side=>roster[side].length>=2&&(shared?
   !!model.keeperRoster&&K.sharedMatch(key,scores,side):localOnly||admin&&sharedState==='unsupported');
 // Do not open an editor until the service answered or the lookup failed.
 if(sharedState==='pending'&&!!model.keeperRoster&&['home','away'].some(side=>roster[side].length>=2)){
   const status=el('p','zok-af-muted','Comprovant si es poden desar els gols encaixats…');
   status.setAttribute('role','status');return status;
 }
 if(!['home','away'].some(side=>editableSide(side)||K.teamNote(published,scores,side)))return null;
 const box=el('details','zok-af-keepers'),summary=el('summary','',(shared||localOnly)?'Edita els gols encaixats per porter':'Gols encaixats per porter');
 function paintNote(open){
   const publicEntry=K.stored()[key],draft=(admin||localOnly)&&!publicEntry?K.legacy(key):null,old=publicEntry||draft,fields={},groups=el('div','zok-af-keeper-groups'),hint=el('p','zok-af-muted');
   hint.setAttribute('role','status');
   if(old&&(!Array.isArray(old.scores)||scores[0]!==old.scores[0]||scores[1]!==old.scores[1]))hint.textContent='El marcador ha canviat. Les anotacions anteriors no es compten.';
   for(const [i,side] of ['home','away'].entries()){
     const canEdit=editableSide(side),goalCount=scores[1-i],prev=K.teamNote(old,scores,side),group=el('fieldset','zok-af-keeper-side');
     if(!canEdit&&!K.teamNote(publicEntry,scores,side))continue;
     group.append(el('legend','',(f[side]||(i?'Visitant':'Local'))+' · '+goalCount+' GC equip'));
     const goalFields=[],playedFields=[];
     const keepers=new Set(roster[side].map(p=>p.id));
     for(const a of roster[side]){
       const n=K.individual(old,scores,side,a.id);
       if(!canEdit){if(n)group.append(el('p','zok-af-muted',a.name+' · '+n.goals+' GC anotats'+(n.unassigned?' (parcial)':'')));continue;}
       const label=el('label','zok-af-keeper-check'),check=el('input');check.type='checkbox';check.checked=!!prev?.played.includes(a.id);
       label.append(check,el('span','',a.name+(n?' · '+n.goals+' GC anotats'+(n.unassigned?' (parcial)':''):'')));group.append(label);playedFields.push([a.id,check]);
     }
     if(!canEdit){if(prev)group.append(el('p','zok-af-muted',prev.goals.filter(Boolean).length+' de '+goalCount+' gols classificats'));groups.append(group);continue;}
     group.append(el('p','zok-af-muted','Marca qui va jugar, també si no va encaixar cap gol.'));
     for(let k=0;k<goalCount;k++){
       const label=el('label','zok-af-keeper-goal'),sel=el('select');
       label.append(el('span','','Gol encaixat '+(k+1)));
       sel.append(new Option('Sense atribuir',''),new Option('Porteria buida',K.EMPTY));
       for(const a of roster[side])sel.append(new Option(a.name,a.id));
       const v=prev?.goals[k];sel.value=v===K.EMPTY||keepers.has(v)?v:'';
       label.append(sel);group.append(label);goalFields.push(sel);
     }
     if(prev)group.append(el('p','zok-af-muted',prev.goals.filter(Boolean).length+' de '+goalCount+' gols classificats'));
     fields[side]={goalFields,playedFields};groups.append(group);
   }
   const save=button(shared?'Desa':localOnly?'Desa en aquest dispositiu':'Continua per publicar',async()=>{
     const data={};for(const [side,v] of Object.entries(fields))data[side]={goals:v.goalFields.map(x=>x.value),played:v.playedFields.filter(([,x])=>x.checked).map(([id])=>id)};
     try{
       if(shared){
         save.disabled=true;
         hint.textContent='Desant…';
         await K.saveShared(scope,key,scores,data,roster);
         onSaved?.();
         return;
       }
       if(localOnly){K.saveLocal(scope,key,scores,data,roster);onSaved?.('local');return;}
       const url=K.publishURL(scope,key,scores,data,roster);
       const link=el('a','zok-af-official','Obre GitHub per confirmar');link.href=url;
       hint.replaceChildren(el('span','','Amb el compte administrador, prem «Submit new issue». Fins llavors no es publica res. '),link);
     }catch(e){hint.textContent=e.message||'No s’ha pogut desar.';if(shared&&e instanceof TypeError){
       hint.textContent='No s’ha pogut connectar amb el servei compartit. Les seleccions encara no s’han publicat.';
       hint.append(' ',button('Desa en aquest dispositiu',()=>{try{K.saveLocal(scope,key,scores,data,roster);onSaved?.('local');}catch(err){hint.textContent=err.message||'No s’ha pogut desar en aquest dispositiu.';}},'zok-af-keeper-save'));
     }}finally{save.disabled=false;}
   },'zok-af-keeper-save');
   box.replaceChildren(summary,el('p','zok-af-muted',localOnly?'El servei compartit no respon. El que desis es veurà només en aquest dispositiu.':'Anotacions de ZonaOK, separades de l’acta federativa. Deixa sense atribuir el que no sàpigues.'),groups);
   if(draft||publicEntry?.localSides?.length)box.append(el('p','zok-af-muted',shared?'Hi ha anotacions només d’aquest dispositiu. Revisa-les abans de desar-les per a tothom.':'Hi ha anotacions només d’aquest dispositiu.'));
   if(Object.keys(fields).length)box.append(save);
   box.append(hint);
   if(open)box.open=true;
 }
 paintNote(false);return box;
}
const friendlyMode=Symbol('zonaok-friendly-acta');
function openFriendly(row,details){return open(row,'',details.initialTab,{[friendlyMode]:details,source:details.source});}
function open(row,url,initialTab='Resum',options={}){
 const friendly=options[friendlyMode];
 if(!friendly&&root.ZonaOKFederacions?.hiddenCompetition(row))return;
 const isWS=!friendly&&row?.federation==='WS',isHE=!friendly&&row?.federation==='HE',community=root.ZonaOKCommunity;
 const communityEligible=!friendly&&community?.eligible?.(row)===true,communityReader=communityEligible&&options.community===true;
 const hcIdentity=identity(url);
 const id=friendly?null:isWS?{leagueId:String(row.leagueId||'').replace(/^WS:/,''),matchId:String(row.officialMatchId||row.matchId||'').replace(/^WS:/,'')}:isHE?heIdentity(row):hcIdentity||(communityReader?(community.fixtureIdentity(row)||{leagueId:'',matchId:'',key:'',url:''}):null);
 if(!friendly&&(!id||(!isWS&&!isHE&&!communityReader&&root.ZonaOKActaLinks?.savedUrl({actaUrl:url,leagueId:id.leagueId,matchId:id.matchId})==='')))return;
 if(active?.open)active.close();
 const source=options.source||document.activeElement;
 const enclosing=options.appParent||source?.closest?.('dialog[open]');
 const parent=enclosing?.classList.contains('zok-tournament-in-app-view')?enclosing:null;
 const pos={x:scrollX,y:scrollY},d=el('dialog','zok-af-dialog');d.setAttribute('aria-label',friendly?'Detall del partit':'Acta del partit');if(friendly)d.classList.add('zok-af-friendly');active=d;
 const head=el('header','zok-af-header zok-af-match-header'),label=el('div',''),title=el('strong','',friendly?'DETALL DEL PARTIT':'ACTA DEL PARTIT');
 // Start at the reading heading, not at the first actionable link/button of the dialog.
 title.tabIndex=-1;title.setAttribute('autofocus','');title.setAttribute('role','heading');title.setAttribute('aria-level','2');title.style.outline='none';
 label.append(title);if(!friendly)root.ZonaOKFederacions?.markFederation(d,row,label);
 const official=el('a','zok-af-official','');official.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M13 5H5v14h14v-8M14 4h6v6m0-6-9 9"/></svg><span>Acta FECAPA</span>';if(id?.url)official.href=id.url;official.target='_blank';official.rel='noopener noreferrer';official.title='Obre l’acta oficial de FECAPA';
 const close=button('',()=>d.close(),'zok-af-close');close.setAttribute('aria-label','Torna enrere');close.title='Torna enrere';close.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';head.append(label);if(!isWS&&!isHE&&id?.url)head.append(official);head.append(close);
 const body=el('div','zok-af-body'),top=el('div','zok-af-top'),tabs=el('div','zok-af-tabs'),content=el('div','zok-af-content');body.append(top,tabs,content);d.append(head,body);document.body.append(d);
 let current='Resum',loading=!isWS&&!!id?.matchId,model=friendly?{fixture:row,sides:{home:[],away:[]},details:{}}:isWS?wsMatchData(row,root.ZonaOKFederacions?.wsActa(row)):isHE?heMatchData(id,row,null):matchData(id,row,null,null,null),archive=null,archiveState='idle';
 const hasTimeline=!friendly&&(isWS||isHE||['4774','4775'].includes(id.leagueId));
 if((friendly||hasTimeline||communityReader)&&initialTab==='Incidències')current=initialTab;
 let communityArchive=null,communityState='idle',communityBusy=false,keeperState='pending';
 async function loadCommunity(){
  if(!communityEligible||communityBusy||!community?.readPublic||!d.open)return;
  communityBusy=true;const was=communityState,revision=communityArchive?.revision;
  if(was==='idle'){communityState='loading';render();}
  try{communityArchive=await community.readPublic(row);communityState='ready';}
  catch(_){communityState='error';}
  finally{communityBusy=false;if(d.open&&current==='Incidències'&&(was!==communityState||revision!==communityArchive?.revision))render();}
 }
 function showCommunity(){
  if(!communityEligible||(!communityReader&&!communityArchive))return;
  const section=el('section','zok-af-community');
  section.append(el('h3','','Anotacions dels usuaris'),el('p','zok-af-muted','No són dades oficials de FECAPA.'));
  if(communityArchive?.events?.length){
   const list=el('ul','zok-af-community-list');
   for(const e of communityArchive.events){
    const who=e.side==='home'?row.home:e.side==='away'?row.away:'';
    list.append(el('li','zok-af-event',[e.minute===null?'':e.minute+'′',e.label,who,e.player].filter(Boolean).join(' · ')));
   }
   section.append(list);
  }else section.append(el('p','zok-af-muted',communityState==='loading'?'Carregant les anotacions…':communityState==='error'?'No s’han pogut llegir les anotacions.':'No hi ha anotacions compartides per a aquest partit.'));
  content.append(section);
 }
 function loadTimeline(){if(!hasTimeline||archiveState==='loading'||archiveState==='ready'||!root.ZonaOKLiveIncidents?.readArchive)return;archiveState='loading';root.ZonaOKLiveIncidents.readArchive(model.fixture,id.leagueId,id.matchId).then(result=>{archive=result;archiveState='ready';}).catch(()=>{archiveState='error';}).finally(()=>{if(d.open&&current==='Incidències')render()});}
 const names=friendly?['Resum','Jugadors','Incidències']:['Resum','Jugadors','Incidències','Arbitratge'];const controls=names.map(n=>button(n,()=>{current=n;if(n==='Incidències'){loadTimeline();void loadCommunity();}render()},''));
 tabs.append(...controls);
 function render(){
  const {fixture:f,sides,details}=model,home=f.home||'Local',away=f.away||'Visitant';
  const h=details.header||{};
  top.replaceChildren(el('h2','',h.competition||f.competition||f.category||'Acta del partit'),el('p','zok-af-muted',[h.round||f.round,[f.iso,f.time].filter(Boolean).join(' · ')||h.dateTime].filter(Boolean).join(' · ')));
  const score=el('div','zok-af-score');score.append(team(home,f.homeLogo,f,'home'),el('b','',(fmt(f.homeScore)||(friendly?'—':''))+' : '+(fmt(f.awayScore)||(friendly?'—':''))),team(away,f.awayLogo,f,'away'));top.append(score);
  if(h.venue||f.venue)top.append(el('p','zok-af-muted','📍 '+(h.venue||f.venue)));
  const fouls=el('div','zok-af-fouls');if(int(details.fouls?.home))fouls.append(metric('Faltes local',details.fouls.home));if(int(details.fouls?.away))fouls.append(metric('Faltes visitant',details.fouls.away));if(fouls.children.length)top.append(fouls);
  controls.forEach((b,i)=>b.setAttribute('aria-pressed',String(names[i]===current)));content.replaceChildren();
  if(friendly){friendly.render(current,content);if(friendly.edit)content.append(button('Edita partit',()=>{d.close();friendly.edit();},'zok-af-friendly-edit'));return;}
  if(loading)content.append(el('p','zok-af-muted','Carregant dades publicades…'));
  if(current==='Resum'){
   const grid=el('div','zok-af-grid');if(int(f.homeScore))grid.append(metric('Gols local',f.homeScore));if(int(f.awayScore))grid.append(metric('Gols visitant',f.awayScore));if(grid.children.length)content.append(grid);
   for(const side of ['home','away']){
    const line=el('div','zok-af-event'),values=el('div','');line.append(el('strong','',side==='home'?home:away));
    for(const k of Object.keys(colors)){
     const a=sides[side],known=a.filter(p=>int(p.stats?.[k]));const v=known.length?known.reduce((n,p)=>n+p.stats[k],0):null;
     if(int(v))values.append(icon(k),el('span','',fmt(v)+(known.length&&known.length!==a.length?'*':'')));
    }
    if(values.children.length){line.append(values);content.append(line);}
   }
   if([...sides.home,...sides.away].some(p=>Object.keys(colors).some(k=>int(p.stats?.[k]))))content.append(el('p','zok-af-muted','* Suma parcial de les targetes individuals disponibles.'));
   addFacts(content,'Dades del partit',[['Estat',f.status],['Temporada',h.season],['Localitat',h.town],['Hora real d’inici',h.startTime],['Àrbitre',h.referee1],['Segon àrbitre',h.referee2]]);
   addStaff(content,details,home,away);
   if(!isWS&&root.ZonaOKPrediction&&int(f.homeScore)&&int(f.awayScore)&&f.iso){content.append(button('▥ Comparar amb estimació prèvia',()=>root.ZonaOKPrediction.show(f,true),'zok-pred-retro'));}
   if(details.periods?.some(p=>p.period.toLowerCase()!=='total'&&p.score))addFacts(content,'Parcials',details.periods.filter(p=>p.period.toLowerCase()!=='total').map(p=>['Període '+p.period,p.score]));
  }else if(current==='Jugadors'){
   const K=root.ZonaOKKeepers,scope=isWS?'WS':isHE?'HE':'HC',scores=[f.homeScore,f.awayScore],entry=K?.stored()[K.recordKey(scope,id.leagueId,id.matchId)],auto=model.keeperRoster?K?.automatic(scope,scores,model.keeperRoster):null;let hasKeepers=false;
   if(model.integrityPending){content.append(el('p','zok-af-muted','Acta en revisió: s’ha detectat una discrepància amb FECAPA. Es mostraran els jugadors i golejadors quan la nova captura oficial estigui verificada. Mentrestant, consulta Acta FECAPA.'));}
   else for(const side of ['home','away']){
    content.append(el('h3','',side==='home'?home:away));
    if(!sides[side].length){content.append(el('p','zok-af-muted','Encara no hi ha alineació importada.'));continue}
    const t=el('table','zok-af-table'),head=el('tr');const extra=[['assists','As'],['penalties','PEN'],['directFreeHits','FD'],['foulsCommitted','F→'],['foulsReceived','F←']].filter(([k])=>sides[side].some(a=>int(a.stats?.[k])));for(const k of ['D.','Cat.','Jugador','G',...Object.keys(colors),...extra.map(x=>x[1])]){const th=el('th');if(colors[k])th.append(icon(k));else th.textContent=k;head.append(th)}const thead=el('thead');thead.append(head);t.append(thead);const tb=el('tbody');
    for(const a of sides[side]){const tr=el('tr'),name=el('td','zok-af-player-cell'),category=el('td','zok-af-category',a.playerCategory||'');name.append(playerLink(a));const tags=[[a.position==='goalkeeper','P','Porter'],[a.captain,'C','Capità'],[a.startingFive,'5i','Cinc inicial']].filter(x=>x[0]);if(tags.length){const flags=el('span','zok-af-player-flags',tags.map(x=>x[1]).join(' · '));flags.title=tags.map(x=>x[2]).join(' · ');flags.setAttribute('aria-label',flags.title);name.append(flags)}if(K&&a.position==='goalkeeper'){name.classList.add('zok-af-player-cell-keeper');hasKeepers=true;const note=!a.identityDisputed?K.attributed(entry,auto,scores,side,K.playerKey(scope,a.playerId)):null,v=K.displayGoalkeeper(note),badge=el('span','zok-af-gc-badge'+(!note?' zok-af-gc-empty':''),'GC '+v.value);badge.title=v.label;badge.setAttribute('aria-label',v.label);name.append(badge)}tr.append(el('td','',fmt(a.shirtNumber)),category,name,el('td','',fmt(a.stats?.goals)));for(const k of [...Object.keys(colors),...extra.map(x=>x[0])])tr.append(el('td','',fmt(a.stats?.[k])));tb.append(tr)}t.append(tb);const wrap=el('div','zok-af-table-scroll');wrap.append(t);content.append(wrap)
   }
   if(hasKeepers)content.append(el('p','zok-af-muted','GC: gols encaixats. Amb un sol porter a l’acta verificada, rep els gols de l’equip si no hi ha una assignació publicada. — Sense atribució. * Recompte parcial.'));
   if(!loading){
    const gcs=keeperEditor(model,id,scope,keeperState,mode=>{
     if(!d.open||current!=='Jugadors')return;
     render();
     const done=el('p','zok-af-muted',mode==='local'?'Assignació desada en aquest dispositiu. No s’ha publicat.':'Assignació desada i publicada.');done.setAttribute('role','status');
     content.prepend(done);
    });
    if(gcs)content.prepend(gcs);
   }
  }else if(current==='Incidències'){
   showCommunity();
   if(hasTimeline){
    const title=el('h3','','Cronologia del partit');content.append(title);
    if(archive){const at=new Date(archive.observedAt);content.append(el('p','zok-af-muted','Última lectura '+(isWS?'WSE':isHE?'RFEP':'FECAPA')+': '+(isNaN(at.getTime())?'—':at.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}))+' · '+(archive.incidents?.length||0)+' incidències registrades.'));const timeline=el('div','zok-li-list');content.append(timeline);root.ZonaOKLiveIncidents?.renderTimeline(timeline,archive,f);if(!archive.incidents?.length)content.append(el('p','zok-af-muted','No hi ha incidències detallades en la lectura conservada.'));}
    else content.append(el('p','zok-af-muted',archiveState==='loading'?'Carregant l’historial del directe…':archiveState==='error'?'No s’ha pogut llegir l’historial del directe.':'No hi ha historial del directe guardat per a aquest partit.'));
   }
   content.append(el('h3','',(hasTimeline||communityReader||communityArchive)?'Resum de l’acta oficial':'Gols, targetes i faltes'));
   let count=0;
   for(const side of ['home','away']){const list=sides[side].filter(a=>['goals',...Object.keys(colors)].some(k=>int(a.stats?.[k])&&a.stats[k]>0));if(!list.length)continue;count+=list.length;const section=el('div','zok-af-incident-team');section.dataset.side=side;section.append(el('h4','',(side==='home'?'LOCAL · ':'VISITANT · ')+(side==='home'?home:away)));for(const a of list){const r=el('div','zok-af-event'),vals=el('div','');r.append(playerLink(a));if(a.stats.goals>0)vals.append(el('b','',a.stats.goals+(a.stats.goals===1?' gol':' gols')));for(const k of Object.keys(colors))if(a.stats[k]>0){vals.append(icon(k),el('span','',fmt(a.stats[k])))}r.append(vals);section.append(r)}content.append(section)}
   if(!count)content.append(el('p','zok-af-muted','No hi ha incidències individuals importades.'));
   if(int(details.fouls?.home)||int(details.fouls?.away))content.append(el('p','zok-af-muted','Recompte de faltes a la capçalera.'));
  }else{
   addFacts(content,'Equip arbitral',[['Àrbitre 1',h.referee1],['Àrbitre 2',h.referee2],['Àrbitre auxiliar',h.assistantReferee],['Cronometrador',h.timekeeper],['Delegat de pista',h.rinkDelegate],['Delegat FCP',h.federationDelegate],['Delegat d’acta',h.reportDelegate]]);
  }
  if(!loading)content.append(el('p','zok-af-muted',(isWS?'Font: WSE':isHE?'Font: RFEP':'Font: FECAPA')+' · Dades publicades a ZonaOK. Les dades poden ser parcials.'));
 }
 const timer=communityReader?setInterval(()=>{if(current==='Incidències')void loadCommunity();},12000):0;
 let nativeFallback=false;
 d.addEventListener('close',()=>{if(timer)clearInterval(timer);d.remove();if(active===d){active=null;
   // The app-dialog stack restores its own opener. Restore explicitly only for the native fallback.
   if(nativeFallback&&source?.isConnected&&source!==document.body)source.focus?.({preventScroll:true});
   requestAnimationFrame(()=>scrollTo(pos.x,pos.y));}},{once:true});
 render();
 if((enclosing&&!parent)||!root.ZonaOKAppDialogs?.open(d,parent,source)){nativeFallback=true;d.showModal();}
 // Safari may ignore autofocus on a non-interactive element in a dynamically created dialog.
 title.focus({preventScroll:true});
 if(friendly)return {refresh(){if(d.open)render();}};
 if(current==='Incidències')void loadCommunity();if(!id.matchId&&!isHE&&!isWS)return;const keepers=root.ZonaOKKeepers, keeperKey=keepers?.recordKey(isWS?'WS':isHE?'HE':'HC',id.leagueId,id.matchId);
 if(keeperKey)keepers.loadPublic(keeperKey,state=>{
  if(state==='unsupported')return; // Wait for the historical registry before enabling its fallback.
  keeperState=state;if(d.open&&current==='Jugadors')render();
 }).then(()=>{
  // The slow historical lookup must not discard an editor already in use.
  if(keeperState!=='pending')return;
  keeperState=keepers.sharedStatus?.(keeperKey)||'error';if(d.open&&current==='Jugadors')render();
 }).catch(()=>{});
 if(current==='Incidències')loadTimeline();if(isWS)return true;if(isHE){heData().then(packet=>{if(!d.open)return;model=heMatchData(id,row,packet);loading=false;render();if(!packet)content.prepend(el('p','zok-af-muted','No s’han pogut carregar les actes HE.'));});return;}data().then(([catalog,master,state])=>{if(!d.open)return;model=matchData(id,row,catalog,master,state);loading=false;render()});
}
root.ZonaOKActaFitxa={open,openFriendly,loadKeeperDefaults};root.ZonaOKWSActa={open};
})(typeof window!=='undefined'?window:globalThis);
