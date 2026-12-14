/* Atribucions locals de ZonaOK; no modifiquen actes federatives. */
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
function stored(){try{return read(root.localStorage);}catch{return {};}}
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
function matchKey(scope,a){const f=a.fixture||{};return recordKey(scope,a.leagueId||f.leagueId,a.officialMatchId||a.matchId||f.officialMatchId||f.matchId);}
function matchNote(scope,id,a,db=stored()){
 if(a.position!=='goalkeeper'||!SIDES.includes(a.side)||!playerKey(scope,id))return null;
 const f=a.fixture||a,scores=[f.homeScore??a.homeScore,f.awayScore??a.awayScore];
 return individual(db[matchKey(scope,a)],scores,a.side,playerKey(scope,id));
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
function setNote(scope,key,scores,data,roster){
 if(!key)throw Error('Falta l’identificador del partit.');
 const old=read(root.localStorage), note=mergeNotes(old[key],scores,data,scope,roster);
 if(!note.home&&!note.away)delete old[key];else old[key]=note;
 root.localStorage.setItem(KEY,JSON.stringify(old));
 root.dispatchEvent(new Event('zonaok:porters-canvi'));
 return note;
}
if(typeof module!=='undefined'&&module.exports){module.exports={playerKey,recordKey,makeRecord,mergeNotes,teamNote,individual,matchNote,summary};return;}
root.ZonaOKKeepers={playerKey,recordKey,stored,teamNote,individual,matchNote,summary,setNote,EMPTY};
})(typeof window==='undefined'?null:window);
