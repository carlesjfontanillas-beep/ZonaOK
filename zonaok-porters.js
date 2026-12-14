/* Atribucions públiques de ZonaOK; no modifiquen actes federatives. */
(function(root){
'use strict';
const KEY='ZONAOK_PORTERS_ACTES_V1',EMPTY='@empty';
const SIDES=['home','away'];
function playerKey(scope,id){
 const value=String(id??'');const p=value.match(/^(HC|HE|WS):(.*)$/);
 if(p&&p[1]!==scope)return '';
 const local=p?p[2]:value;
 return /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(local)?local:'';
}
function recordKey(scope,league,match){
 if(!['HC','HE','WS'].includes(scope))return '';
 const clean=v=>String(v??'').replace(new RegExp('^'+scope+':'),'');
 const l=clean(league),m=clean(match);
 return /^\d{1,12}$/.test(l)&&/^\d{1,12}$/.test(m)?[scope,l,m].join('|'):'';
}
const isScore=n=>Number.isInteger(n)&&n>=0&&n<=99;
function read(store){const raw=store.getItem(KEY);if(!raw)return {};const doc=JSON.parse(raw);if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('No s’han pogut llegir les anotacions.');return doc;}
let publicNotes={}, loadedAt=0, inflight;
function stored(){return publicNotes;}
function legacy(key){try{return read(root.localStorage)[key];}catch{return undefined;}}
async function loadPublic(){
 if(Date.now()-loadedAt<30000)return publicNotes;
 if(inflight)return inflight;
 inflight=(async()=>{
   try{
     const r=await root.fetch('zonaok-porters-publics.json',{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status);
     const packet=await r.json();if(packet?.schema!=='zonaok-porters-publics-v1'||!packet.matches||Array.isArray(packet.matches)||typeof packet.matches!=='object')throw Error('Registre públic invàlid');
     publicNotes=packet.matches;loadedAt=Date.now();return publicNotes;
   }finally{inflight=null;}
 })();
 return inflight;
}
function makeRecord(scores,notes,scope,roster){
 if(!Array.isArray(scores)||scores.length!==2||!scores.every(isScore))throw Error('Falta el marcador del partit.');
 const result={scores:[...scores],home:null,away:null};
 for(const [i,side] of SIDES.entries()){
   if(!notes[side])continue;
   const good=new Set((roster[side]||[]).map(x=>playerKey(scope,x.id)).filter(Boolean));
   const {goals,played}=notes[side];
   if(!Array.isArray(goals)||goals.length!==scores[1-i]||!Array.isArray(played)||goals.some(x=>x!==''&&x!==EMPTY&&!good.has(x))||played.some(x=>!good.has(x)))throw Error('Algun porter no consta a l’acta o el marcador ha canviat.');
   const seen=[...new Set([...played,...goals.filter(x=>good.has(x))])];
   if(seen.length||goals.some(Boolean))result[side]={goals:[...goals],played:seen};
 }
 return result;
}
function teamNote(entry,scores,side){
 if(!entry||!Array.isArray(entry.scores)||entry.scores[0]!==scores[0]||entry.scores[1]!==scores[1])return null;
 const n=entry[side],target=scores[side==='home'?1:0];
 return n&&isScore(target)&&Array.isArray(n.goals)&&n.goals.length===target&&Array.isArray(n.played)?n:null;
}
function individual(entry,scores,side,id){
 const n=teamNote(entry,scores,side);if(!n||!id||!n.played.includes(id))return null;
 const goals=n.goals.filter(x=>x===id).length,unassigned=n.goals.filter(x=>!x).length;
 return {goals,unassigned};
}
// A single named keeper may be attributed the final GC of that side. A
// disputed/unidentified keeper or a player on both sides blocks inference.
function automatic(scope,scores,sides){
 if(!scores.every(isScore))return null;
 const roster=Object.fromEntries(SIDES.map(side=>[side,(sides[side]||[]).filter(p=>p.position==='goalkeeper')]));
 const result={scores:[...scores],home:null,away:null,automatic:true};
 for(const [i,side] of SIDES.entries()){
   const [keeper]=roster[side],id=playerKey(scope,keeper?.playerId);
   if(roster[side].length!==1||!id||keeper.identityDisputed||keeper.participation==='did_not_play'||roster[SIDES[1-i]].some(p=>playerKey(scope,p.playerId)===id))continue;
   result[side]={goals:Array(scores[1-i]).fill(id),played:[id]};
 }
 return result.home||result.away?result:null;
}
function attributed(entry,auto,scores,side,id){
 if(teamNote(entry,scores,side))return individual(entry,scores,side,id);
 const n=individual(auto,scores,side,id);
 return n?{...n,automatic:true}:null;
}
let defaults={};
function useDefaults(scope,index){defaults[scope]=index;}
function displayGoalkeeper(note){
 if(!note)return {value:'—',label:'Sense atribució individual publicada'};
 return {value:String(note.goals)+(note.unassigned?'*':''),label:note.goals+' gols encaixats'+(note.automatic?' · atribuïts al porter únic de l’acta':note.unassigned?' · atribució parcial':' · atribució publicada')};
}
function matchKey(scope,a){const f=a.fixture||{};return recordKey(scope,a.leagueId||f.leagueId,a.officialMatchId||a.matchId||f.officialMatchId||f.matchId);}
function matchNote(scope,id,a,db=stored()){
 if(a.position!=='goalkeeper'||!SIDES.includes(a.side)||!playerKey(scope,id))return null;
 const f=a.fixture||a,scores=[f.homeScore??a.homeScore,f.awayScore??a.awayScore];
 const key=matchKey(scope,a);
 return attributed(db[key],defaults[scope]?.get(key),scores,a.side,playerKey(scope,id));
}
function summary(scope,id,acts,db=stored()){
 const counted=new Set(),ans={goals:0,matches:0,complete:0};
 for(const a of acts){
   const key=matchKey(scope,a),n=matchNote(scope,id,a,db);
   if(!n||!key||counted.has(key))continue;counted.add(key);
   ans.goals+=n.goals;ans.matches++;if(!n.unassigned)ans.complete++;
 }
 return ans;
}
function mergeNotes(previous,scores,data,scope,roster){
 const note=makeRecord(scores,data,scope,roster);
 for(const side of SIDES)if(!Object.hasOwn(data,side))note[side]=teamNote(previous,scores,side);
 return note;
}
function publicationPayload(scope,key,scores,data,roster,previous){
 if(!key||!key.startsWith(scope+'|'))throw Error('Falta l’identificador del partit.');
 const result=makeRecord(scores,data,scope,roster),sides={};
 for(const side of SIDES)if(Object.hasOwn(data,side))sides[side]=result[side];
 if(!Object.keys(sides).length)throw Error('No hi ha anotacions per publicar.');
 return {match:key,scores,revision:previous?.revision||0,sides};
}
function publishURL(scope,key,scores,data,roster){
 if(!isAdmin())throw Error('Només l’administrador pot publicar.');
 if(!loadedAt)throw Error('No s’ha pogut llegir el registre públic. Torna a obrir l’acta.');
 const body=publicationPayload(scope,key,scores,data,roster,publicNotes[key]);
 const url=new URL('https://github.com/carlesjfontanillas-beep/ZonaOK/issues/new');
 url.searchParams.set('title','ZonaOK porters: publicar');
 url.searchParams.set('body',JSON.stringify(body));
 if(url.href.length>7600)throw Error('L’atribució és massa llarga per publicar-la.');
 return url.href;
}
const isAdmin=()=>root?.ZonaOKAdminDevice?.allowed?.()===true;
if(typeof module!=='undefined'&&module.exports){module.exports={playerKey,recordKey,makeRecord,mergeNotes,teamNote,individual,automatic,attributed,useDefaults,matchNote,summary,displayGoalkeeper,publicationPayload};return;}
root.ZonaOKKeepers={playerKey,recordKey,stored,legacy,teamNote,individual,automatic,attributed,useDefaults,matchNote,summary,displayGoalkeeper,loadPublic,publishURL,isAdmin,EMPTY};
})(typeof window==='undefined'?null:window);
