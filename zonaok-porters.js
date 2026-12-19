/* Atribucions públiques de ZonaOK; no modifiquen actes federatives. */
(function(root){
'use strict';
const KEY='ZONAOK_PORTERS_ACTES_V1',EMPTY='@empty';
const SIDES=['home','away'];
const LOCAL='ZONAOK_PORTERS_ACTES_LOCAL_PENDING_V1';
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
function read(store,key=KEY){const raw=store.getItem(key);if(!raw)return {};const doc=JSON.parse(raw);if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('No s’han pogut llegir les anotacions.');return doc;}
let publicNotes={}, sharedNotes={}, loadedAt=0, inflight;
const sharedURL='https://zonaok-community.carles-j-fontanillas.workers.dev/v1/keepers/';
const sharedTimes=new Map(), sharedReads=new Map(), sharedFailures=new Set();
function localNotes(store){try{return read(store,LOCAL);}catch{return {};}}
function preferLocal(notes,locals){
 const result={...notes};
 for(const [key,local] of Object.entries(locals)){
   if(!Array.isArray(local?.scores)||local.scores.length!==2||!local.scores.every(isScore))continue;
   const shared=result[key],same=local.scores.every((n,i)=>n===shared?.scores?.[i]);
   if(shared&&!same)continue;
   const next={...(same?shared:{}),scores:local.scores};
   for(const side of SIDES)if(local.localSides?.includes(side)){
     next[side]=teamNote(local,local.scores,side);
   }
   next.localSides=local.localSides;
   result[key]=next;
 }
 return result;
}
function stored(){
 const notes={...publicNotes};
 for(const [key,value] of Object.entries(sharedNotes))notes[key]={...publicNotes[key],...value};
 try{return preferLocal(notes,localNotes(root.localStorage));}catch{return notes;}
}
function saveLocal(scope,key,scores,data,roster,store=root.localStorage){
 publicationPayload(scope,key,scores,data,roster,null);
 const doc=read(store,LOCAL),previous=doc[key],note=mergeNotes(previous,scores,data,scope,roster);
 const same=scores.every((x,i)=>x===previous?.scores?.[i]);
 note.localSides=[...new Set([...(same?(previous.localSides||[]):[]),...Object.keys(data)])];
 doc[key]=note;
 store.setItem(LOCAL,JSON.stringify(doc));
 const checked=read(store,LOCAL)[key];
 if(JSON.stringify(checked)!==JSON.stringify(note))throw Error('No s’ha pogut desar en aquest dispositiu.');
}
function clearLocal(key,sides,scores,store=root.localStorage){
 const doc=read(store,LOCAL),note=doc[key];
 if(!note||!scores.every((x,i)=>x===note.scores?.[i]))return;
 note.localSides=(note.localSides||[]).filter(side=>!sides.includes(side));
 if(note.localSides.length)doc[key]=note;else delete doc[key];
 store.setItem(LOCAL,JSON.stringify(doc));
}
function sharedStatus(key){
 if(sharedReads.has(key))return 'pending';
 if(sharedFailures.has(key))return 'error';
 if(sharedNotes[key])return 'ready';
 return sharedTimes.has(key)?'unsupported':'pending';
}
function sharedMatch(key,scores,side){
 const m=sharedNotes[key];
 return m&&m.scores.every((n,i)=>n===scores[i])&&m.editableSides.includes(side);
}
function acceptShared(key,packet){
 if(!packet||!Array.isArray(packet.scores)||packet.scores.length!==2||!packet.scores.every(isScore)||
    !Number.isSafeInteger(packet.revision)||!Array.isArray(packet.sides)||!packet.notes||Array.isArray(packet.notes))
   throw Error('Resposta del servidor no vàlida.');
 sharedFailures.delete(key);
 sharedNotes[key]={...packet.notes,scores:packet.scores,
   revision:packet.revision,editableSides:packet.sides};
 sharedTimes.set(key,Date.now());
}
async function loadShared(key){
 if(!key||Date.now()-(sharedTimes.get(key)||0)<15000)return;
 if(sharedReads.has(key))return sharedReads.get(key);
 const pending=(async()=>{
   const abort=typeof root.AbortController==='function'?new root.AbortController():null;
   const deadline=abort?root.setTimeout(()=>abort.abort(),12000):null;
   try{
    const r=await root.fetch(sharedURL+encodeURIComponent(key),{cache:'no-store',...(abort?{signal:abort.signal}:{})});
    if(r.ok)acceptShared(key,await r.json());
    else if(r.status===404){delete sharedNotes[key];sharedFailures.delete(key);sharedTimes.set(key,Date.now());}
    else throw Error('HTTP '+r.status);
   }catch(error){sharedFailures.add(key);throw error;}
   finally{if(deadline!==null)root.clearTimeout(deadline);sharedReads.delete(key);}
 })();
 sharedReads.set(key,pending);
 return pending;
}
const queued=new Map();
let queueTimer;
function queueMatch(key){
 if(!key||Date.now()-(sharedTimes.get(key)||0)<15000)return Promise.resolve();
 if(sharedReads.has(key))return sharedReads.get(key);
 return new Promise(resolve=>{
   if(!queued.has(key))queued.set(key,[]);
   queued.get(key).push(resolve);
   if(!queueTimer)queueTimer=root.setTimeout(flushQueued,10);
 });
}
async function flushQueued(){
 queueTimer=null;
 const keys=[...queued.keys()];
 for(let i=0;i<keys.length;i+=18){
   const slice=keys.slice(i,i+18),done=slice.map(k=>[k,queued.get(k)||[]]);
   for(const k of slice)queued.delete(k);
   try{
     const r=await root.fetch(sharedURL.slice(0,-1)+'?keys='+encodeURIComponent(slice.join(',')),{cache:'no-store'});
     if(r.ok){
       const packet=await r.json();
       for(const k of slice){
         if(Object.hasOwn(packet.matches??{},k))acceptShared(k,packet.matches[k]);
         else{delete sharedNotes[k];sharedTimes.set(k,Date.now());}
       }
     }
   }catch{}
   finally{for(const [,resolvers] of done)for(const resolve of resolvers)resolve();}
 }
}
async function loadForMatches(scope,matches){
 await loadCurated().catch(()=>{});
 await Promise.all([...new Set((matches||[]).filter(a=>a.position==='goalkeeper').map(a=>matchKey(scope,a)))].map(queueMatch));
}
async function saveShared(scope,key,scores,data,roster){
 const m=sharedNotes[key];
 if(!m||!Object.keys(data).every(side=>sharedMatch(key,scores,side)))throw Error('L’edició compartida no està disponible.');
 let editor;try{editor=root.localStorage.getItem('ZONAOK_KEEPER_EDITOR_V1');}catch{}
 if(!/^[a-f0-9]{64}$/.test(editor||'')){
   editor=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
   try{root.localStorage.setItem('ZONAOK_KEEPER_EDITOR_V1',editor);}catch{}
 }
 const body=publicationPayload(scope,key,scores,data,roster,m);
 const response=await root.fetch(sharedURL+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json','X-ZonaOK-Editor':editor},body:JSON.stringify({requestId:crypto.randomUUID(),...body})});
 if(response.status===409){sharedTimes.delete(key);await loadShared(key).catch(()=>{});throw Error('Algú ha canviat l’assignació. Tanca i torna a obrir l’acta abans de desar.');}
 if(response.status===429)throw Error('Massa canvis seguits. Torna-ho a provar d’aquí a un minut.');
 if(!response.ok)throw Error('No s’ha pogut publicar. No s’ha desat cap canvi.');
 acceptShared(key,await response.json());
 try{clearLocal(key,Object.keys(data),scores);}catch{}
}

function legacy(key){try{return read(root.localStorage)[key];}catch{return undefined;}}
async function loadPublic(key='', onShared){
 const match=key||'HC|4789|152574';
 const shared=loadShared(match).catch(()=>{}).then(()=>onShared?.(sharedStatus(match)));
 const curated=loadCurated().catch(()=>{});
 await Promise.all([shared,curated]);
 return stored();
}
async function loadCurated(){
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
 if(teamNote(entry,scores,side)||entry?.localSides?.includes(side)&&scores.every((v,i)=>v===entry.scores?.[i])){
   const n=individual(entry,scores,side,id);return n&&entry?.localSides?.includes(side)?{...n,local:true}:n;
 }
 const n=individual(auto,scores,side,id);
 return n?{...n,automatic:true}:null;
}
let defaults={};
function useDefaults(scope,index){defaults[scope]=index;}
function displayGoalkeeper(note){
 if(!note)return {value:'—',label:'Sense atribució individual publicada'};
 return {value:String(note.goals)+(note.unassigned?'*':''),label:note.goals+' gols encaixats'+(note.automatic?' · atribuïts al porter únic de l’acta':note.local?' · només en aquest dispositiu':note.unassigned?' · atribució parcial':' · atribució publicada')};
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
if(typeof module!=='undefined'&&module.exports){module.exports={playerKey,recordKey,makeRecord,mergeNotes,teamNote,individual,automatic,attributed,useDefaults,matchNote,summary,displayGoalkeeper,publicationPayload,preferLocal,saveLocal,clearLocal};return;}
root.ZonaOKKeepers={playerKey,recordKey,stored,legacy,teamNote,individual,automatic,attributed,useDefaults,matchNote,summary,displayGoalkeeper,loadPublic,loadForMatches,publishURL,sharedMatch,sharedStatus,saveShared,saveLocal,isAdmin,EMPTY};
})(typeof window==='undefined'?null:window);
