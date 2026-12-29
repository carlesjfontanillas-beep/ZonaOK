/* ZonaOK — planning familiar privat. Dades locals; consulta de rutes només a petició expressa. */
(() => {
'use strict';
const KEY='ZONAOK_PLANNING_PRIVATE_V1';
const defaults={people:['Pare','Mare'],origin:'',destination:'',call:75,duration:120,spectatorCall:30,spectatorDuration:90,spectatorMargin:15,spectatorDefaultsV2:true,coachCall:45,coachDuration:90,coachMargin:15,margin:15,lunch:60,homeMin:45,extra:{},stops:{},assign:{},routes:{},routeMeta:{},geo:{},geoOverride:{},saved:{},geoKey:''};
const limit=(v,min,max,base)=>v!==''&&v!=null&&Number.isFinite(Number(v))?Math.min(max,Math.max(min,Math.round(Number(v)))):base;
const clean=v=>String(v??'').trim().slice(0,200);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
let prefsTab='itinerary';
let state=fresh(),storageError=false,dialog,items=[],view='plan',pickerQuery='',pickerDay='',pickerShowExisting=false,pickerLimit=40,pickerLoading=false,pickerNotice='',pickerEpoch=0,sharePreview=false,includeHome=false,calculating=false,calcStatus='',geoOptions=new Map(),imageURL='',savedNotice='';
const backupName='zonaok-planning-reserva-v1', backupStore='planning';
let lastBackup='',storageProblem='',restoreMessage='',openSequence=0,backupPending=Promise.resolve();
function fresh(){
 return {...defaults,people:[...defaults.people,'',''],extra:{},stops:{},assign:{},routes:{},routeMeta:{},geo:{},geoOverride:{},saved:{},geoKey:''};
}
function normalizeSaved(x){
 return {...defaults,people:[clean(x.people?.[0])||'Pare',clean(x.people?.[1])||'Mare',clean(x.people?.[2]),clean(x.people?.[3])],origin:clean(x.origin),destination:clean(x.destination),
 call:limit(x.call,0,180,75),duration:limit(x.duration,30,240,120),spectatorCall:!x.spectatorDefaultsV2&&Number(x.spectatorCall)===10?30:limit(x.spectatorCall,0,60,30),spectatorDuration:limit(x.spectatorDuration,30,240,90),spectatorMargin:limit(x.spectatorMargin,0,60,limit(x.margin,0,60,15)),spectatorDefaultsV2:true,coachCall:limit(x.coachCall,0,180,45),coachDuration:limit(x.coachDuration,30,240,90),coachMargin:limit(x.coachMargin,0,60,15),margin:limit(x.margin,0,60,defaults.margin),lunch:limit(x.lunch,15,180,60),homeMin:limit(x.homeMin,0,240,45),extra:object(x.extra),stops:object(x.stops),assign:object(x.assign),routes:object(x.routes),routeMeta:object(x.routeMeta),geo:object(x.geo),geoOverride:object(x.geoOverride),saved:object(x.saved),geoKey:clean(x.geoKey)};
}
function validSaved(x){
 return !!x&&typeof x==='object'&&!Array.isArray(x)&&Array.isArray(x.people)&&
  (Object.hasOwn(x,'origin')||Object.hasOwn(x,'saved'));
}
function readPrimary(){
 try{
  const raw=localStorage.getItem(KEY);
  if(raw==null)return {value:null,problem:''};
  const data=JSON.parse(raw);
  if(!validSaved(data))return {value:null,problem:'invalid'};
  return {value:normalizeSaved(data),problem:''};
 }catch(_){return {value:null,problem:'unavailable'};}
}
function localBackup(mode,value){
 if(!globalThis.indexedDB)return Promise.resolve({ok:false,value:null});
 return new Promise(resolve=>{
  let db,done=false;
  const finish=(ok,result=null)=>{if(done)return;done=true;clearTimeout(timer);db?.close();resolve({ok,value:result});};
  const timer=setTimeout(()=>finish(false),1200);
  try{
   const req=globalThis.indexedDB.open(backupName,1);
   req.onupgradeneeded=()=>{const q=req.result;if(!q.objectStoreNames.contains(backupStore))q.createObjectStore(backupStore);};
   req.onerror=req.onblocked=()=>finish(false);
   req.onsuccess=()=>{
    db=req.result;if(done){db.close();return;}
    try{
     const tx=db.transaction(backupStore,mode),store=tx.objectStore(backupStore);
     const result=mode==='readonly'?store.get('latest'):store.put(value,'latest');
     tx.oncomplete=()=>finish(true,mode==='readonly'?result.result:null);
     tx.onabort=tx.onerror=()=>finish(false);
    }catch(_){finish(false);}
   };
  }catch(_){finish(false);}
 });
}
function keepLocalBackup(value){
 // No network access and no duplication of the optional personal API key.
 const {geoKey,...data}=value,serialized=JSON.stringify(data);
 if(serialized===lastBackup)return;
 lastBackup=serialized;
 backupPending=backupPending.then(()=>localBackup('readwrite',data)).then(r=>{if(!r.ok&&lastBackup===serialized)lastBackup='';});
}
async function recoverPlanning(){
 const first=readPrimary();
 if(first.value)return {value:first.value,problem:'',restore:''};
 await backupPending;
 const backup=await localBackup('readonly');
 const current=readPrimary();
 if(current.value)return {value:current.value,problem:'',restore:''};
 if(backup.ok&&validSaved(backup.value)){
  const value=normalizeSaved(backup.value);
  try{localStorage.setItem(KEY,JSON.stringify(value));}catch(_){}
  return {value,problem:'',restore:'Hem recuperat la planificació del mateix dispositiu.'};
 }
 return {value:null,problem:current.problem||first.problem||'',restore:''};
}
function sharedGeoKey(){return clean(window.ZonaOKPlanningConfig?.geoapifyKey);}
function effectiveGeoKey(){return sharedGeoKey()||state.geoKey;}
function save(){
 if(storageProblem){storageError=true;return;}
 try{localStorage.setItem(KEY,JSON.stringify(state));storageError=false;}catch(_){storageError=true;}
 keepLocalBackup(state);
}
const norm=v=>clean(v).toLocaleLowerCase('ca').replace(/\s+/g,' ');
const routeKey=(a,b)=>JSON.stringify([norm(a),norm(b)]);
function routeMinutes(s,a,b){
 if(!a||!b)return null;
 if(norm(a)===norm(b))return 0;
 return limit(s.routes[routeKey(a,b)],0,1440,null);
}
const minute=v=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
const hhmm=m=>m==null?'Pendent':String(Math.floor(((m%1440)+1440)%1440/60)).padStart(2,'0')+':'+String(((m%60)+60)%60).padStart(2,'0')+(m<0?' (dia anterior)':m>=1440?' (+1 dia)':'');
const dateLabel=d=>new Intl.DateTimeFormat('ca-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
function mapURL(a,b){return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin='+encodeURIComponent(a)+'&destination='+encodeURIComponent(b);}
function normalizeRow(r){
 if(!r||! /^\d{4}-\d{2}-\d{2}$/.test(r.date)||minute(r.time)==null)return null;
 const id=clean(r.id)||[r.kind,r.date,r.time,r.title,r.category].map(clean).join('|');
 return {id,date:r.date,time:r.time,title:clean(r.title)||'Partit',category:clean(r.category),venue:clean(r.venue),duration:limit(r.duration,15,r.kind==='training'?720:480,null),kind:clean(r.kind)};
}
function favoriteRows(includeHidden=false){
 const result=new Map();
 for(const card of document.querySelectorAll('#home-cards > [data-zok-planning], #home-cards > [data-zok-planning-list]')){
  if(!includeHidden&&(card.hidden||card.classList.contains('hide')))continue;
  try{const records=card.dataset.zokPlanningList?JSON.parse(card.dataset.zokPlanningList):[JSON.parse(card.dataset.zokPlanning)];for(const raw of records){const r=normalizeRow(raw);if(r)result.set(r.id,r);}}catch(_){}
 }
 return [...result.values()].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
function planningWeek(){
 const start=window.ZonaOKCurrentWeek?.()||new Date().toISOString().slice(0,10),end=new Date(start+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+6);
 return {start,end:end.toISOString().slice(0,10)};
}
function extrasForWeek(s=state){return object(s.extra?.[planningWeek().start]);}
function matchKey(r){return [r.date,r.time,norm(r.title),norm(r.category)].join('|');}
function sameMatch(a,b){return a.id===b.id||matchKey(a)===matchKey(b);}
function agendaCatalog(allDates=false){
 const range=planningWeek(),source=window.ZonaOKPlanningAgendaRows?.()||window.ZonaOKFullAgendaRows||[],result=new Map(),slots=new Set();
 for(const raw of source){
  if(!raw?.home||!raw?.away||/AJORN|APLAZ|CANCEL|SUSP/i.test(String(raw.status||'')))continue;
  const id=raw.officialMatchId||raw.matchId||raw.id, federation=raw.federation||'HC';
  const r=normalizeRow({id:id?federation+':'+String(id):'',date:String(raw.iso||'').slice(0,10),time:String(raw.time||'').slice(0,5),title:raw.home+' – '+raw.away,category:raw.competition||raw.category,venue:raw.venue,kind:'match'});
  if(!r||(!allDates&&(r.date<range.start||r.date>range.end)))continue;
  const key=federation+'|'+matchKey(r);
  if(result.has(r.id)||slots.has(key))continue;slots.add(key);result.set(r.id,{...r,federation});
 }
 return [...result.values()].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
function collect(){
 const result=favoriteRows(),extras=extrasForWeek(),catalog=Object.keys(extras).length?agendaCatalog(true):[],byId=new Map(catalog.map(r=>[r.id,r])),range=planningWeek();
 for(const stored of Object.values(extras)){
  const old=normalizeRow(stored);if(!old)continue;
  const current=byId.get(old.id)||catalog.find(r=>sameMatch(r,old));
  if(current&&(current.date<range.start||current.date>range.end))continue;
  const r={...(current||old),id:old.id,extra:true,stale:!current};
  if(result.some(i=>sameMatch(i,r)))continue;
  result.push(r);
 }
 return result.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
function appendExtra(r){
 if(items.some(i=>sameMatch(i,r)))return false;
 const week=planningWeek().start;
 state.extra[week]={...extrasForWeek(),[r.id]:r};
 state.assign[r.id]={selected:true,people:[],mode:'spectator'};save();items=collect();return true;
}
function removeExtra(r){
 const week=planningWeek().start,next={...extrasForWeek()};
 for(const [id,row] of Object.entries(next))if(sameMatch(row,r)){delete next[id];if(state.assign[id])state.assign[id].selected=false;}
 if(state.assign[r.id])state.assign[r.id].selected=false;
 if(Object.keys(next).length)state.extra[week]=next;else delete state.extra[week];save();items=collect();render();
}
const searchKey=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const stopKey=(date,p,fromId,toId)=>JSON.stringify([date,p,fromId,toId]);
const travelMargin=(s,t,mode)=>t===0?0:mode==='coach'?(s.coachMargin??15):mode==='spectator'?(s.spectatorMargin??s.margin):s.margin;
// Keep the full travel buffer: departures earlier, arrivals later, in five-minute steps.
const departureTime=m=>Math.floor(m/5)*5;
const arrivalTime=m=>Math.ceil(m/5)*5;
function betweenOptions(s,d,previous,r,call,modeForNext=attendanceMode(r,s)){
 const key=stopKey(d.date,d.p,previous.r.id,r.id),pref=object(s.stops?.[key]),mode=['direct','home','other'].includes(pref.mode)?pref.mode:'auto';
 const other=clean(pref.other),from=previous.to,end=previous.end,to=r.venue;
 const directTravel=routeMinutes(s,from,to),directDepart=directTravel==null?null:departureTime(call-directTravel-travelMargin(s,directTravel,modeForNext));
 const direct={mode:'direct',from,to,travel:directTravel,depart:directDepart,free:directDepart==null?null:directDepart-end,stop:null};
 const via=(kind,point)=>{
  const there=routeMinutes(s,from,point),onward=routeMinutes(s,point,to),arrival=there==null?null:arrivalTime(end+there+travelMargin(s,there,previous.mode)),depart=onward==null?null:departureTime(call-onward-travelMargin(s,onward,modeForNext));
  const free=arrival==null||depart==null?null:depart-arrival;
  return {mode:kind,from:point,to,travel:onward,depart,free,stop:{kind,from,to:point,travel:there,depart:end,arrival,leave:depart,free}};
 };
 const home=via('home',s.origin),custom=via('other',other);
 const recommended=home.free!=null&&home.free>=0&&(home.free>=s.homeMin||direct.free==null||direct.free<0)?'home':'direct';
 const options={direct,home,other:custom},choice=mode==='auto'?recommended:mode;
 return {key,mode,other,recommended,choice,options,selected:options[choice]};
}
function attendanceMode(r,s){
 if(r.kind==='training')return 'training';
 const mode=s.assign[r.id]?.mode;
 return ['player','spectator','coach'].includes(mode)?mode:r.extra?'spectator':'player';
}
function attendanceLabel(l){return l.mode==='spectator'||l.mode==='coach'?'Al pavelló':l.mode==='training'?'Inici':'Convocatòria';}
function calculate(rows,s){
 const days=new Map(),unassigned=[];
 for(const r of rows){
  const a=s.assign[r.id];if(!a?.selected)continue;
  const who=Array.isArray(a.people)?a.people.filter(i=>Number.isInteger(i)&&s.people[i]):[];
  if(!who.length){unassigned.push(r);continue;}
  for(const p of new Set(who)){
   const key=r.date+'|'+p;if(!days.has(key))days.set(key,{date:r.date,p,events:[]});
   days.get(key).events.push(r);
  }
 }
 const list=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.p-b.p);
 for(const d of list){
  d.events.sort((a,b)=>a.time.localeCompare(b.time));
  let prev=s.origin,previousEnd=null;d.legs=[];d.issues=[];d.free=[];d.unknown=false;
  for(const r of d.events){
   const mode=attendanceMode(r,s),start=minute(r.time),call=start-(mode==='training'?0:mode==='spectator'?(s.spectatorCall??30):mode==='coach'?(s.coachCall??45):s.call),end=start+(mode==='spectator'?(s.spectatorDuration??90):mode==='coach'?(s.coachDuration??90):(r.duration||s.duration));
   const gap=previousEnd==null?null:betweenOptions(s,d,d.legs.at(-1),r,call,mode);
   const from=gap?gap.selected.from:prev,travel=gap?gap.selected.travel:routeMinutes(s,from,r.venue),depart=travel==null?null:departureTime(call-travel-travelMargin(s,travel,mode));
   const stop=gap?.selected.stop||null;
   const leg={from,to:r.venue,travel,depart,call,start,end,r,gap,stop,mode};
   if(previousEnd!=null){
    const freeStart=stop?stop.arrival:previousEnd;
    if(previousEnd>call||(freeStart!=null&&depart!=null&&freeStart>depart)){
     if(mode==='spectator'||mode==='coach'){
      const earliest=freeStart!=null&&travel!=null?arrivalTime(freeStart+travel+travelMargin(s,travel,mode)):null;
      const direct=gap?.options.direct.travel,earliestDirect=direct!=null?arrivalTime(previousEnd+direct+travelMargin(s,direct,mode)):null;
      d.issues.push((earliest!=null&&earliest>start?'No s’arriba a l’inici de '+r.title+' ('+hhmm(start)+').':'No s’arriba amb l’antelació prevista a '+r.title+' ('+hhmm(call)+').')+(earliest!=null?' Arribada possible: '+hhmm(earliest)+'.':'')+(earliestDirect!=null&&earliest!=null&&earliestDirect<earliest?' Directe: '+hhmm(earliestDirect)+'.':''));
     }else d.issues.push('No s’arriba a la '+(mode==='training'?'sessió':'convocatòria')+' de '+r.title+' ('+hhmm(call)+').');
    }
    else if(freeStart!=null&&depart!=null)d.free.push([freeStart,depart]);
   }else if(depart!=null)d.free.push([0,depart]);
   if(travel==null||(stop&&stop.arrival==null))d.unknown=true;
   d.legs.push(leg);prev=r.venue;previousEnd=end;
  }
  const to=s.destination||s.origin,travel=routeMinutes(s,prev,to);
  const arrival=travel==null?null:arrivalTime(previousEnd+travel+travelMargin(s,travel,d.legs.at(-1)?.mode));
  d.returnLeg={from:prev,to,travel,depart:previousEnd,arrival};
  if(arrival==null)d.unknown=true;else d.free.push([arrival,1440]);
  d.lunch=d.free.map(([a,b])=>[Math.max(a,720),Math.min(b,960)]).filter(([a,b])=>b-a>=s.lunch).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0]||null;
 }
 return {days:list,unassigned};
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const btn=(label,action,cls='')=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',action);return b;};
const paragraph=(s,cls='zpl-muted')=>el('p',cls,s);
function downloadBtn(format,action){
 const b=btn(format,action,'zpl-download');b.setAttribute('aria-label','Descarregar '+format);b.title='Descarregar '+format;
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({width:'18',height:'18',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.9','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(k,v);
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5');icon.append(path);b.prepend(icon);return b;
}
function shareBtn(label,description,action,cls=''){
 const b=btn(label,action,'zpl-share-control '+cls);b.setAttribute('aria-label',description);b.title=description;
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({width:'18',height:'18',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.9','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(k,v);
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M12 16V3m-5 5 5-5 5 5M6 11H4v10h16V11h-2');icon.append(path);b.prepend(icon);return b;
}
function link(a,b){
 if(!a||!b)return null;
 const l=el('a','zpl-map','Maps ↗');l.href=mapURL(a,b);l.target='_blank';l.rel='noopener noreferrer';l.setAttribute('aria-label','Consultar trajecte a Google Maps');return l;
}
function field(name,type,value,onChange,min,max){
 const l=el('label','zpl-field');l.append(el('span','',name));const i=el('input');i.type=type;i.value=value??'';
 if(min!=null)i.min=min;if(max!=null)i.max=max;if(type==='text')i.maxLength=200;
 i.addEventListener('change',()=>onChange(i.value));l.append(i);return l;
}
function ensure(){
 if(dialog)return;
 dialog=el('dialog','zpl-dialog');dialog.setAttribute('aria-labelledby','zpl-title');document.body.append(dialog);
 const css=el('style');css.textContent=
 '.zpl-dialog{--zpl-safe-top:max(60px,calc(env(safe-area-inset-top,0px) + 14px));--zpl-safe-bottom:max(24px,calc(env(safe-area-inset-bottom,0px) + 10px));position:fixed;inset:var(--zpl-safe-top) 0 var(--zpl-safe-bottom);margin:auto;width:min(96vw,540px);max-width:96vw;height:min(950px,calc(100vh - var(--zpl-safe-top) - var(--zpl-safe-bottom)));height:min(950px,calc(100dvh - var(--zpl-safe-top) - var(--zpl-safe-bottom)));max-height:calc(100vh - var(--zpl-safe-top) - var(--zpl-safe-bottom));max-height:calc(100dvh - var(--zpl-safe-top) - var(--zpl-safe-bottom));overscroll-behavior:contain;box-sizing:border-box;overflow:auto;padding:14px;border:1px solid #6b92ad;border-radius:18px;background:#102e48;color:#eaf5ff;box-shadow:0 12px 40px #0008;font:inherit}.zpl-dialog::backdrop{background:#041323b5}.zpl-head,.zpl-row{display:flex;align-items:center;justify-content:space-between;gap:8px}.zpl-head{position:sticky;top:-14px;background:#102e48;z-index:2;padding:8px 0;border-bottom:1px solid #6b92ad66}.zpl-head h2{color:#fbc252;font-size:21px;margin:0}.zpl-dialog button,.zpl-map{border:1px solid #719cba;border-radius:9px;background:#214969;color:#ecf5ff;padding:7px 10px;min-height:36px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none;box-sizing:border-box}.zpl-dialog .zpl-primary{background:#fbc252;color:#102e48;border-color:#fbc252}.zpl-dialog .zpl-close{font-size:20px;min-width:36px}.zpl-dialog h3{font-size:15px;color:#fbc252;margin:14px 0 6px}.zpl-dialog p{margin:5px 0;line-height:1.35}.zpl-muted{color:#bdd1e1;font-size:14px}.zpl-warning{color:#fed28a;font-size:14px;font-weight:700}.zpl-box{border:1px solid #719cba55;background:#163b57;border-radius:10px;padding:9px;margin:6px 0;overflow-wrap:anywhere}.zpl-field{display:flex;flex-direction:column;gap:3px;margin:6px 0;font-size:14px;color:#dbe9f5}.zpl-dialog input:not([type=checkbox]),.zpl-dialog select,.zpl-dialog textarea{display:block;width:100%;min-width:0;box-sizing:border-box;border:1px solid #719cba;border-radius:8px;background:#0d263e;color:#eff8ff;padding:8px;font:inherit;font-size:16px;min-height:38px}.zpl-dialog input[type=checkbox]{width:19px;height:19px;accent-color:#fbc252;flex:none}.zpl-check{display:flex;gap:8px;align-items:center;font-size:14px}.zpl-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.zpl-route{display:grid;grid-template-columns:minmax(0,1fr) 76px auto;gap:6px;align-items:end;margin:7px 0}.zpl-route .zpl-field{margin:0}.zpl-route .zpl-map{min-height:38px;text-align:center;padding:8px 5px;font-size:14px}.zpl-actions{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.zpl-actions>*{flex:1}.zpl-dialog textarea{font-size:14px;min-height:145px}.zpl-preview{display:block;width:100%;height:auto;border-radius:8px;margin:6px 0}.zpl-dialog button:disabled{opacity:.5;cursor:default}.zpl-dialog a{color:#fbc252}.zpl-dialog [hidden]{display:none!important}.zpl-plan-trigger{appearance:none;display:inline-grid;place-items:center;min-height:35px;padding:5px 8px;border:1px solid #fbc25299;border-radius:9px;background:#143d5b;color:#fbc252;font:inherit;font-size:14px;font-weight:800;white-space:nowrap;cursor:pointer}';
 css.textContent+=".zpl-dialog{padding:10px;font-size:14px}.zpl-head{top:-10px;padding:5px 0}.zpl-dialog h3{margin:5px 0;font-size:15px}.zpl-dialog p{margin:3px 0}.zpl-dialog .zpl-box{padding:7px;margin:5px 0}.zpl-summary{cursor:pointer;list-style:none;position:relative;padding:3px 23px 3px 2px;min-height:23px}.zpl-summary::-webkit-details-marker{display:none}.zpl-summary::after{content:\"▾\";position:absolute;right:2px;top:3px;color:#fbc252;font-size:17px}.zpl-dialog details[open]>.zpl-summary::after{transform:rotate(180deg)}.zpl-summary strong{font-size:14px}.zpl-day-summary{display:flex;justify-content:space-between;align-items:center;gap:4px;color:#bfd6e7;font-size:14px;margin-top:3px}.zpl-ok{color:#8ad6b6;font-size:14px;font-weight:700}.zpl-day-summary .zpl-warning{font-size:14px}.zpl-leg{border-top:1px solid #719cba55;padding:6px 0 2px;margin-top:4px}.zpl-leg h3{font-size:17px;margin:0 0 2px}.zpl-match-title{font-size:14px;color:#eef6ff;font-weight:600;line-height:1.2}.zpl-leg .zpl-muted{font-size:14px;line-height:1.2}.zpl-times{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin:6px 0 3px}.zpl-times>div{display:flex;flex-direction:column;gap:1px;min-width:0}.zpl-times span{font-size:14px;color:#bcd2e2;line-height:1.1}.zpl-times strong{font-size:17px;font-variant-numeric:tabular-nums;line-height:1.1}.zpl-ret-times{grid-template-columns:repeat(2,minmax(0,1fr))}.zpl-dialog .zpl-route-inline{display:flex;justify-content:space-between;align-items:center;margin:3px 0;gap:5px}.zpl-drive{display:flex;gap:4px;align-items:center;min-width:0;color:#bfd6e7;font-size:14px}.zpl-dialog .zpl-drive input{width:53px;min-height:30px;padding:3px 4px;font-size:14px;text-align:center}.zpl-dialog .zpl-route-inline .zpl-map{min-height:30px;padding:4px 8px;white-space:nowrap}.zpl-plan-bar{display:flex;align-items:center;justify-content:space-between;gap:7px;margin-top:7px}.zpl-plan-bar h3{margin:0}.zpl-plan-bar button{min-height:34px;padding:5px 8px;font-size:14px}.zpl-status{color:#8ad6b6;font-size:14px;font-weight:700}.zpl-provider{display:flex;gap:6px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;font-size:14px}.zpl-info{flex:1;min-width:120px;color:#bdd1e1;font-size:14px}.zpl-info .zpl-summary strong{font-size:14px;font-weight:500}.zpl-info .zpl-summary{min-height:auto;padding:2px 20px 2px 0}.zpl-provider p{font-size:14px}.zpl-compact-actions{margin:5px 0}.zpl-compact-actions button{min-height:32px;padding:4px 6px;font-size:14px}.zpl-select-row{display:flex;align-items:center;justify-content:space-between;gap:5px;border-top:1px solid #719cba44;padding:5px 0}.zpl-select-row .zpl-check{min-width:0;gap:5px;flex:1}.zpl-select-label{min-width:0;display:grid;gap:2px;font-size:14px}.zpl-select-label .zpl-muted{font-size:14px;line-height:1.15}.zpl-dialog .zpl-assign select{width:100px;min-height:32px;padding:3px;font-size:14px}.zpl-dialog .zpl-select-row input[type=checkbox]{width:17px;height:17px}.zpl-selection h3{font-size:14px;margin:10px 0 3px}.zpl-dialog .zpl-actions{margin:6px 0}.zpl-dialog .zpl-actions button{padding:5px 7px;min-height:35px;font-size:14px}";
 css.textContent+=' .zpl-dialog .zpl-select-row{padding:7px 0;gap:6px}.zpl-dialog .zpl-select-label{flex:1;grid-template-columns:minmax(0,1fr)}.zpl-dialog .zpl-select-label strong{font-size:14px;line-height:1.2;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.zpl-dialog .zpl-select-label .zpl-muted{font-size:14px;line-height:1.1}.zpl-dialog .zpl-assign{flex:0 0 96px;align-self:center;display:grid;gap:3px}.zpl-dialog .zpl-assign .zpl-attendance{font-size:14px;min-height:23px;padding:2px 4px;color:#bcd2e2}.zpl-dialog .zpl-assign .zpl-attendance.is-spectator{color:#fbc252;border-color:#fbc25299}.zpl-dialog .zpl-assign .zpl-attendance.is-coach{color:#8ad6b6;border-color:#8ad6b699}.zpl-dialog .zpl-assign select{width:100%;min-height:29px;font-size:14px;line-height:1;padding:3px 4px}.zpl-dialog .zpl-selection{padding:6px}.zpl-dialog .zpl-selection .zpl-check{gap:5px}.zpl-dialog .zpl-selection input[type=checkbox]{width:16px;height:16px}';
 css.textContent+=' .zpl-dialog .zpl-download{display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}';
 css.textContent+=".zpl-title-group{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}.zpl-beta{font-size:14px;font-weight:700;letter-spacing:.03em;color:#fbc252;background:#fbc25214;border:1px solid #fbc25277;border-radius:6px;padding:3px 6px;white-space:nowrap;line-height:1}.zpl-route-heading{display:flex;align-items:center;justify-content:space-between;gap:4px 7px;flex-wrap:wrap;margin:0 0 2px}.zpl-route-heading h3{flex:1 1 112px;min-width:0;font-size:15px;line-height:1.13;margin:0}.zpl-dialog .zpl-route-heading .zpl-route-inline{flex:0 0 auto;justify-content:flex-end;gap:5px;margin:0;max-width:100%}.zpl-route-heading .zpl-drive{font-size:14px;gap:3px;white-space:nowrap}.zpl-dialog .zpl-route-heading .zpl-drive input{width:43px;min-height:28px;padding:3px 2px;font-size:14px;-moz-appearance:textfield;appearance:textfield}.zpl-route-heading input::-webkit-inner-spin-button,.zpl-route-heading input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}.zpl-dialog .zpl-route-heading .zpl-map{min-height:28px;padding:4px 6px;font-size:14px;line-height:1.2}.zpl-leg .zpl-times{margin:5px 0 2px}.zpl-leg{padding:5px 0 1px}";
 css.textContent+=".zpl-prefs{display:grid;gap:4px;padding-top:4px}.zpl-prefs h3{margin:5px 0 0;font-size:14px;line-height:1.15}.zpl-prefs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 7px}.zpl-prefs .zpl-field{margin:0;gap:2px;min-width:0;font-size:14px;line-height:1.2}.zpl-dialog .zpl-prefs input:not([type=checkbox]){min-height:32px;height:32px;padding:4px 7px;font-size:16px;border-radius:7px}.zpl-prefs-section-head{display:flex;justify-content:space-between;align-items:baseline;gap:4px}.zpl-prefs-help{font-size:14px;color:#bdd1e1;line-height:1.3;margin:1px 0}.zpl-prefs-help summary{cursor:pointer;color:#bdd1e1;padding:2px 0}.zpl-prefs-help p{font-size:14px;margin:2px 0}.zpl-dialog .zpl-prefs-save{justify-self:start;margin-top:3px;min-height:34px;padding:5px 9px;font-size:14px}";
 css.textContent+=' .zpl-dialog .zpl-share-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;flex-wrap:nowrap}.zpl-dialog .zpl-share-actions>button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:0;padding:4px 3px;white-space:nowrap;font-size:14px;min-height:34px}.zpl-share-actions svg{flex:0 0 16px;width:16px;height:16px}';
 css.textContent+=' @media(min-width:701px) and (min-height:501px){.zpl-dialog{--zpl-safe-top:max(24px,calc(env(safe-area-inset-top,0px) + 12px));--zpl-safe-bottom:max(24px,env(safe-area-inset-bottom,0px))}}@media(max-height:500px) and (orientation:landscape){.zpl-dialog{--zpl-safe-top:max(18px,calc(env(safe-area-inset-top,0px) + 10px));--zpl-safe-bottom:max(12px,env(safe-area-inset-bottom,0px))}}';
 css.textContent+=' .zpl-dialog .zpl-share-back{font-size:25px;line-height:1;min-width:34px;padding:3px 7px}.zpl-share-preview{margin-top:8px}.zpl-share-preview summary{cursor:pointer}.zpl-share-preview .zpl-preview{display:block;width:100%;margin-top:8px}.zpl-dialog #zpl-share .zpl-share-actions{margin-top:9px}.zpl-dialog #zpl-share p:empty{display:none}';
 css.textContent+=' .zpl-share-map-layer{position:relative;margin-top:8px}.zpl-share-preview .zpl-share-map-layer img{margin:0}.zpl-share-map-pin{position:absolute;display:block;box-sizing:border-box;border-radius:6px;touch-action:manipulation}.zpl-share-map-pin:focus-visible{outline:2px solid #fbc252;outline-offset:2px}';
 css.textContent+=' .zpl-dialog .zpl-plan-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}.zpl-dialog .zpl-plan-actions button{min-width:0;padding:5px 3px;font-size:clamp(14px,3vw,14px);white-space:nowrap}.zpl-dialog .zpl-plan-actions button:disabled{opacity:.45;cursor:default}';
 css.textContent+=' .zpl-gap{background:#102e48;border:1px solid #719cba66;border-radius:9px;padding:7px;margin:9px 0 4px;display:grid;gap:4px}.zpl-gap label{margin:0}.zpl-dialog .zpl-gap select{font-size:14px;min-height:32px;padding:4px 6px}.zpl-gap .zpl-gap-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.zpl-gap .zpl-gap-options>div{background:#1b405b;border-radius:6px;padding:5px;font-size:14px}.zpl-gap .zpl-gap-options strong{display:block;color:#fbc252}.zpl-gap .zpl-muted{font-size:14px}.zpl-gap .zpl-ok,.zpl-gap .zpl-warning{margin:0}';
 css.textContent+=' .zpl-dialog .zpl-gap-choice{margin:4px 0;gap:4px;color:#fbc252;font-weight:700;font-size:14px}.zpl-dialog .zpl-gap .zpl-gap-choice select{background:#fbc252;color:#102e48;border:2px solid #ffd98b;border-radius:8px;font-size:14px;font-weight:800;min-height:36px;padding:5px 8px;color-scheme:light;box-shadow:0 0 0 1px #fbc25244}.zpl-dialog .zpl-gap-choice select:focus-visible{outline:2px solid #fff;outline-offset:2px}.zpl-dialog .zpl-gap-choice select option{background:#fff8e6;color:#102e48}';
 css.textContent+=' .zpl-review-strip{display:flex;align-items:center;justify-content:space-between;gap:6px;border:1px solid #fbc252;background:#fbc25219;color:#fbc252;font-size:14px;font-weight:700;border-radius:7px;padding:5px 6px;margin-top:6px}.zpl-dialog .zpl-review-strip button{background:#fbc252;color:#102e48;border:1px solid #fbc252;border-radius:6px;min-height:27px;padding:3px 7px;font-size:14px;white-space:nowrap}.zpl-gap-review{scroll-margin-top:65px}.zpl-dialog .zpl-confirm-home{background:#fbc252;color:#102e48;border-color:#fbc252;min-height:32px;font-size:14px}.zpl-home-confirmed{color:#fbc252;font-size:14px;font-weight:700;margin-top:3px}.zpl-day-summary .zpl-day-home{display:inline-flex;align-items:center;margin-left:4px;color:#fbc252}.zpl-day-summary .zpl-compatible{display:inline-flex;align-items:center;justify-content:center;flex:none;color:#8ad6b6}.zpl-dialog .zpl-compatible .zpl-pref-icon{width:24px;height:24px;margin:0;color:inherit;vertical-align:middle}.zpl-dialog .zpl-home-confirmed .zpl-pref-icon,.zpl-dialog .zpl-day-home .zpl-pref-icon,.zpl-dialog .zpl-review-strip .zpl-pref-icon,.zpl-dialog .zpl-day .zpl-ok .zpl-pref-icon,.zpl-dialog .zpl-day .zpl-warning .zpl-pref-icon{color:inherit}';
 css.textContent+=' .zpl-dialog .zpl-prefs{gap:7px}.zpl-prefs h3{margin-top:8px}.zpl-dialog .zpl-prefs-grid{gap:10px 8px}.zpl-prefs .zpl-field{gap:4px}.zpl-pref-icon{display:inline-block;vertical-align:-3px;margin-right:5px;color:#fbc252;flex:none}.zpl-prefs h3 .zpl-pref-icon{width:17px;height:17px;vertical-align:-3px}.zpl-dialog .zpl-prefs-min-help{align-self:center;color:#bdd1e1;font-size:14px;line-height:1.35;margin:0;padding:2px 0}.zpl-prefs-help summary .zpl-pref-icon{width:13px;height:13px;vertical-align:-2px}';
 css.textContent+=' .zpl-dialog .zpl-add-match{display:block;margin:6px 0 5px auto;min-height:30px;color:#fbc252;border-color:#fbc25299}.zpl-dialog .zpl-remove-extra{flex:0 0 28px;width:28px;min-height:28px;padding:2px;color:#fbc252;font-size:17px}.zpl-picker-filters{display:grid;gap:7px;margin-bottom:8px}.zpl-dialog .zpl-picker-row .zpl-select-label{min-width:0}.zpl-dialog .zpl-picker-add,.zpl-dialog .zpl-picker-added{flex:0 0 34px;width:34px;min-height:34px;padding:3px;font-size:20px}.zpl-dialog .zpl-picker-added{opacity:1;color:#8ad6b6;background:transparent;border-color:transparent}.zpl-picker-added .zpl-pref-icon{color:inherit;margin:0;width:21px;height:21px}.zpl-dialog .zpl-picker-added:disabled{opacity:1}.zpl-picker-existing-toggle{color:#bdd1e1;font-size:14px}.zpl-dialog .zpl-picker-more{width:100%;margin-top:8px}';
 css.textContent+=' .zpl-dialog .zpl-prefs-privacy,.zpl-prefs-role{margin:0;padding:10px;border-color:#719cba66}.zpl-prefs-role{display:grid;gap:8px}.zpl-prefs-privacy summary{padding:0}.zpl-dialog .zpl-prefs-role h3{margin:0;color:#fbc252}.zpl-prefs-role .zpl-prefs-grid{align-items:stretch}.zpl-prefs-role .zpl-field{justify-content:space-between}.zpl-dialog .zpl-prefs-common-help{margin:0;font-size:14px}';
 css.textContent+=' .zpl-dialog.zpl-day-dialog{height:fit-content;max-height:calc(100dvh - var(--zpl-safe-top) - var(--zpl-safe-bottom));overflow-y:auto}.zpl-day-dialog::backdrop{background:#07192ad4}.zpl-day-dialog .zpl-head{position:sticky;z-index:2}.zpl-dialog .zpl-day-launch{display:block;width:100%;text-align:left;background:transparent;border:0;padding:2px 19px 2px 0;position:relative;font-size:inherit;color:inherit}.zpl-day-launch::after{content:"›";position:absolute;inset-inline-end:1px;top:3px;font-size:20px;color:#fbc252}.zpl-day-dialog-body{margin:0!important;padding:1px!important}.zpl-day .zpl-review-strip{margin-bottom:3px}';
 css.textContent+="\n .zpl-dialog.zpl-day-dialog{box-sizing:border-box;width:min(96vw,690px);height:calc(100vh - var(--zpl-safe-top) - var(--zpl-safe-bottom));height:calc(100dvh - var(--zpl-safe-top) - var(--zpl-safe-bottom));max-height:none;padding:0;overscroll-behavior:contain;scrollbar-gutter:stable;font-size:15px;}\n .zpl-day-dialog>.zpl-head{top:0;margin:0;padding:12px clamp(12px,4vw,25px);background:#102e48;align-items:flex-start;}\n .zpl-day-dialog .zpl-head h2{color:#ffcb6b;font-size:clamp(20px,5.6vw,27px);line-height:1.13;text-wrap:pretty;}\n .zpl-day-dialog .zpl-day-person{display:block;color:#e5f3ff;font-size:.73em;letter-spacing:.04em;margin-top:3px;}\n .zpl-day-dialog .zpl-close{flex:none;min-inline-size:42px;min-block-size:42px;border-radius:10px;font-size:22px;}\n .zpl-day-dialog .zpl-day-dialog-body{display:grid;align-content:start;gap:12px;padding:13px clamp(10px,4vw,24px) 20px!important;}\n .zpl-day-dialog :is(.zpl-day-leg,.zpl-day-between){--zpl-leg-bg:#163b57;--zpl-leg-accent:#7ec3e9;background:var(--zpl-leg-bg);border:1px solid var(--zpl-leg-accent);border-inline-start-width:4px;border-radius:13px;margin:0!important;padding:clamp(10px,3vw,16px)!important;}\n .zpl-day-dialog .zpl-day-leg[data-tone=\"1\"]{--zpl-leg-bg:#153f42;--zpl-leg-accent:#7ed4b9;}\n .zpl-day-dialog .zpl-day-leg[data-tone=\"2\"]{--zpl-leg-bg:#403252;--zpl-leg-accent:#c7a6eb;}\n .zpl-day-dialog .zpl-day-leg[data-tone=\"3\"]{--zpl-leg-bg:#3e374a;--zpl-leg-accent:#c7b3db;}\n .zpl-day-dialog .zpl-day-leg.is-return{--zpl-leg-bg:#493a2b;--zpl-leg-accent:#e9bd7d;}\n .zpl-day-dialog .zpl-day-leg.is-stop{--zpl-leg-bg:#22485b;--zpl-leg-accent:#98ccd4;margin-top:8px!important;}\n .zpl-day-dialog .zpl-day-between{--zpl-leg-bg:#132e46;--zpl-leg-accent:#557b94;gap:8px;}\n .zpl-day-dialog .zpl-route-label{color:var(--zpl-leg-accent);font-size:14px;font-weight:840;letter-spacing:.045em;text-transform:uppercase;margin-bottom:5px;line-height:1.2}\n .zpl-day-dialog .zpl-route-heading{margin:0 0 7px;column-gap:12px;row-gap:7px;}\n .zpl-day-dialog .zpl-route-heading h3{line-height:1.17;color:#ffe1a4;font-size:clamp(17px,4.7vw,22px);flex-basis:160px;}\n .zpl-day-dialog .zpl-match-title{font-size:clamp(14px,3.8vw,16px);line-height:1.24;font-weight:780;color:#f2f8ff;}\n .zpl-day-dialog :is(.zpl-leg,.zpl-gap) .zpl-muted{font-size:14px;color:#c9deed;line-height:1.25;}\n .zpl-day-dialog .zpl-route-heading .zpl-drive{font-size:14px;gap:5px;}\n .zpl-day-dialog .zpl-route-heading .zpl-drive input{width:53px;min-height:38px;font-size:16px;}\n .zpl-day-dialog .zpl-route-heading .zpl-map{min-height:38px;font-size:14px;padding:5px 9px;}\n .zpl-day-dialog :is(.zpl-leg,.zpl-gap) .zpl-times{margin:10px 0 0;gap:clamp(5px,1.8vw,14px);}\n .zpl-day-dialog .zpl-times>div{background:#071d304d;border-radius:7px;padding:6px;gap:3px;}\n .zpl-day-dialog .zpl-times span{font-size:clamp(14px,2.8vw,14px);line-height:1.1;overflow-wrap:normal;}\n .zpl-day-dialog .zpl-times strong{font-size:clamp(17px,5vw,25px);color:#f4f9ff;}\n .zpl-day-dialog .zpl-gap-options>div{padding:8px;font-size:14px;}\n .zpl-day-dialog .zpl-gap-choice select{min-height:42px;font-size:16px;}\n .zpl-day-dialog .zpl-pref-icon{width:18px;height:18px;vertical-align:-4px;}\n @media(max-width:440px){.zpl-day-dialog .zpl-route-heading{display:grid;justify-items:start;grid-template-columns:minmax(0,1fr);}\n .zpl-day-dialog .zpl-route-heading .zpl-route-inline{justify-self:stretch;width:100%;justify-content:space-between;margin-bottom:2px;}}\n @media(max-width:385px){.zpl-day-dialog .zpl-times:not(.zpl-ret-times){grid-template-columns:repeat(2,minmax(0,1fr));}}\n";
 css.textContent+=' body.zok-tournament-in-app .zpl-dialog.zok-tournament-in-app-view[open]{width:min(100%,690px);box-shadow:none;overflow:auto;scrollbar-gutter:auto}.zpl-dialog.zok-tournament-in-app-view:not(.zpl-day-dialog){padding:0 max(10px,env(safe-area-inset-right,0px)) 10px max(10px,env(safe-area-inset-left,0px))}.zpl-dialog.zok-tournament-in-app-view>.zpl-head{top:0;padding:7px 0}.zpl-day-dialog.zok-tournament-in-app-view>.zpl-head{padding-inline:12px}';
 // Readable planning typography at phone sizes; layout may wrap instead of truncating team names.
 css.textContent+=' .zpl-dialog .zpl-head h2{font-size:22px;line-height:1.15}.zpl-dialog h3,.zpl-dialog .zpl-summary strong,.zpl-dialog .zpl-day-launch>strong,.zpl-dialog .zpl-plan-bar h3,.zpl-dialog .zpl-route-heading h3{font-size:18px;line-height:1.25}.zpl-dialog .zpl-info .zpl-summary strong{font-size:14px}.zpl-dialog .zpl-select-label strong,.zpl-dialog .zpl-picker-row .zpl-select-label strong,.zpl-dialog .zpl-match-title{font-size:18px;line-height:1.2;text-transform:uppercase;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:break-word;word-break:normal;min-width:0}.zpl-dialog .zpl-select-label .zpl-muted,.zpl-dialog .zpl-beta{font-size:14px;line-height:1.2}.zpl-dialog .zpl-assign{flex-basis:96px}.zpl-dialog .zpl-assign select,.zpl-dialog .zpl-assign .zpl-attendance{font-size:14px;min-height:32px}.zpl-dialog .zpl-plan-actions button,.zpl-dialog .zpl-share-actions>button{white-space:normal;overflow-wrap:break-word}.zpl-dialog .zpl-route-heading .zpl-drive{white-space:normal}.zpl-dialog .zpl-times span{font-size:14px;overflow-wrap:break-word}.zpl-dialog .zpl-times strong{font-size:22px}.zpl-dialog .zpl-selection h3{margin-top:12px}.zpl-dialog .zpl-plan-bar{flex-wrap:wrap}.zpl-dialog .zpl-check{min-width:0}.zpl-dialog .zpl-title-group{gap:7px}.zpl-dialog .zpl-route-heading .zpl-route-inline{flex-wrap:wrap} @media(max-width:440px){.zpl-dialog .zpl-times:not(.zpl-ret-times){grid-template-columns:repeat(2,minmax(0,1fr))}}';
 css.textContent+=' .zpl-dialog .zpl-plan-bar h3,.zpl-dialog .zpl-geo-title,.zpl-dialog .zpl-day .zpl-day-launch>strong{font-size:18px!important;line-height:1.25}.zpl-dialog .zpl-geo-options{display:grid;gap:7px}.zpl-dialog .zpl-geo-title{margin:0;color:#eaf5ff}.zpl-dialog .zpl-geo-options p,.zpl-dialog .zpl-geo-options .zpl-field,.zpl-dialog .zpl-geo-options a,.zpl-dialog .zpl-day-summary,.zpl-dialog .zpl-status,.zpl-dialog .zpl-warning{font-size:14px!important;line-height:1.35}.zpl-dialog .zpl-geo-options .zpl-geo-venue-name{font-size:18px;line-height:1.25;font-weight:700;overflow-wrap:break-word}.zpl-dialog .zpl-geo-options input:not([type=checkbox]),.zpl-dialog .zpl-geo-options select{font-size:16px;min-height:40px}.zpl-dialog .zpl-geo-options .zpl-field{margin:0}.zpl-dialog .zpl-geo-options .zpl-field>a{align-self:start}';
 document.head.append(css);
}
const foldState=new Map();let planScroll=0,routeDialog=null,routeDay=null,restoreRouteScroll=0;
function openRouteDay(key,review=false){
 if(!routeDialog){
  routeDialog=el('dialog','zpl-dialog zpl-day-dialog');routeDialog.setAttribute('aria-labelledby','zpl-day-title');document.body.append(routeDialog);
  routeDialog.addEventListener('close',()=>{const closed=routeDay;routeDay=null;if(dialog.open){dialog.scrollTop=restoreRouteScroll;[...dialog.querySelectorAll('[data-zpl-day-launch]')].find(x=>x.dataset.zplDayLaunch===closed)?.focus({preventScroll:true});}});
  dialog.addEventListener('close',()=>{if(routeDialog.open)routeDialog.close();});
 }
 if(!routeDialog.open)restoreRouteScroll=dialog.scrollTop;
 routeDay=key;render();if(!routeDialog.open&&!window.ZonaOKAppDialogs?.open(routeDialog,dialog))routeDialog.showModal();routeDialog.scrollTop=0;
 if(review)requestAnimationFrame(()=>routeDialog.querySelector('.zpl-gap-review')?.scrollIntoView({block:'nearest'}));
}
function mountRouteDay(day,person,body){
 const previousScroll=routeDialog.scrollTop,title=el('h2','',day);title.id='zpl-day-title';title.append(el('span','zpl-day-person',person));
 const close=btn('✕',()=>routeDialog.close(),'zpl-close');close.setAttribute('aria-label','Tanca el trajecte');close.autofocus=true;
 const head=el('div','zpl-head');head.append(title,close);routeDialog.replaceChildren(head,body);routeDialog.scrollTop=previousScroll;
}
function openShare(){planScroll=dialog.scrollTop;foldState.delete('share-image');includeHome=false;sharePreview=true;render();dialog.scrollTop=0;}
function backToPlan(){sharePreview=false;includeHome=false;render();dialog.scrollTop=planScroll;}
function foldBox(key,label,defaultOpen=false,cls='zpl-box'){const box=el('details',cls);box.open=foldState.has(key)?foldState.get(key):defaultOpen;box.addEventListener('toggle',()=>{if(box.isConnected)foldState.set(key,box.open);});const summary=el('summary','zpl-summary');summary.append(el('strong','',label));box.append(summary);return {box,summary};}
async function open(mode){
 ensure();const token=++openSequence;pickerEpoch++;foldState.clear();
 if(!calculating){
  const found=await recoverPlanning();if(openSequence!==token)return;
  storageProblem=found.problem;restoreMessage=found.restore;
  if(found.value){state=found.value;keepLocalBackup(state);}
 }
 items=collect();view=mode;if(mode==='prefs')prefsTab='itinerary';sharePreview=false;includeHome=false;savedNotice='';render();if(!dialog.open&&!window.ZonaOKAppDialogs?.open(dialog))dialog.showModal();
}
function render(){
 if(imageURL){URL.revokeObjectURL(imageURL);imageURL='';}
 dialog.replaceChildren();const head=el('div','zpl-head');const title=el('h2','',sharePreview?'Compartir planning':view==='prefs'?'Preferències':view==='picker'?'Afegir partits':'Planning familiar');title.id='zpl-title';const titleGroup=el('div','zpl-title-group');if(sharePreview||view==='picker'){const back=btn('←',view==='picker'?closePicker:backToPlan,'zpl-share-back');back.title='Torna al planning';back.setAttribute('aria-label','Torna al planning');titleGroup.append(back,title);}else {titleGroup.append(title);if(view!=='prefs')titleGroup.append(el('span','zpl-beta','En proves'));}head.append(titleGroup,btn('✕',()=>dialog.close(),'zpl-close'));dialog.append(head);
 if(storageProblem)dialog.append(paragraph('Ara no es poden llegir les dades desades. No es tornaran a desar fins que es puguin llegir. Tanca i torna a obrir el Planning.','zpl-warning'));
 else if(storageError)dialog.append(paragraph('No s’han pogut desar les dades al dispositiu.','zpl-warning'));
 if(restoreMessage)dialog.append(paragraph(restoreMessage,'zpl-muted'));
 if(sharePreview){renderShare(calculate(items,state));return;}
 if(view==='prefs'){
 window.dispatchEvent(new Event('zonaok:preferences-opened'));
 const tabs=el('div','zps-tabs');tabs.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:7px 0';tabs.setAttribute('role','tablist');
 for(const [tab,label] of [['itinerary','Itinerari'],['profile','Connectar dispositius']]){
  const b=btn(label,async()=>{if(tab==='itinerary'&&prefsTab==='profile'){const current=await recoverPlanning();if(current.value){state=current.value;keepLocalBackup(state);}}prefsTab=tab;render();});b.type='button';b.classList.add('zps-tab');b.replaceChildren();
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'26',height:'26',fill:'none',stroke:'#fbc252','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))icon.setAttribute(k,v);
  icon.innerHTML=tab==='itinerary'?'<path d="M8 19 3 21V5l6-3 6 3 6-3v11M9 2v12M15 5v4"/><circle cx="10" cy="17" r="2"/><circle cx="20" cy="19" r="2"/><path d="M12 17h3a2 2 0 0 1 2 2h1"/>':'<rect x="2" y="3" width="13" height="12" rx="1.5"/><path d="M6 19h5M8.5 15v4"/><rect x="16" y="8" width="6" height="13" rx="1.6"/><path d="M18.5 18.5h1"/>';
  b.append(icon,el('span','',label));
  b.style.cssText='display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:66px;padding:7px 4px;min-width:0;font-size:14px;line-height:1.15;text-align:center;'+(prefsTab===tab?'border-color:#ffc76f;color:#ffc76f;font-weight:800':'');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(prefsTab===tab));tabs.append(b);
 }
 dialog.append(tabs);
 if(prefsTab==='profile'){const box=el('div','zps-panel');dialog.append(box);if(window.ZonaOKProfileSync?.mount)window.ZonaOKProfileSync.mount(box);else box.append(paragraph('Perfil privat no disponible. Les dades es mantenen al dispositiu.'));}else renderPrefs();
 return;
}
 if(view==='picker'){renderPicker();return;}
 renderPlan();
}
function prefIcon(node,kind){
 const paths={lock:'M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4 M12 15v2',person:'M4 21v-2a8 8 0 0 1 16 0v2 M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8',route:'M4 5h12a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h12 M16 15l4 4-4 4 M4 2v3l3 3',home:'M3 11 12 3l9 8 M5 10v11h14V10 M10 21v-7h4v7',pin:'M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13z M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6',car:'M3 10l2-5h14l2 5 M2 10h20v8H2z M5 18v3 M19 18v3 M5 14h3 M16 14h3',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l4 2',shower:'M3 7l4-4 5 5 M8 12l8-8 4 4-8 8z M13 19l-1 1 M17 15l-1 1 M20 12l-1 1 M19 21l-1 1 M22 17l-1 1',meal:'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12 M2 3v7h4V3 M4 10v11 M22 3l-2 7h2v11',check:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M7 12l3.5 3.5L17 9',warning:'M12 3 2 21h20L12 3z M12 9v5 M12 17v.5',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6'};
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({width:'15',height:'15',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'zpl-pref-icon'}))svg.setAttribute(k,v);
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',paths[kind]);svg.append(path);node.prepend(svg);return node;
}
function renderPrefs(){
 const panel=el('div','zpl-prefs');dialog.append(panel);
 const privacy=el('details','zpl-box zpl-prefs-help zpl-prefs-privacy');privacy.append(prefIcon(el('summary','','Privadesa'),'lock'),paragraph('Les preferències no es publiquen. Si actives el perfil privat, se sincronitzen xifrades entre els dispositius vinculats. En prémer Calcular, les ubicacions necessàries s’envien a Geoapify; els noms de les persones i convocatòries no.'));panel.append(privacy);
 const peopleBox=el('section','zpl-box zpl-prefs-role');
 peopleBox.append(prefIcon(el('h3','','Persones'),'person'));
 const people=el('div','zpl-grid zpl-prefs-grid');
 for(let i=0;i<4;i++){const nameField=field('Nom '+(i+1)+(i>=2?' (opcional)':''),'text',state.people[i],v=>{state.people[i]=clean(v)||(i===0?'Pare':i===1?'Mare':'');save();});people.append(nameField);}
 peopleBox.append(people);panel.append(peopleBox);
 const placesBox=el('section','zpl-box zpl-prefs-role');
 placesBox.append(prefIcon(el('h3','','Desplaçaments'),'route'));
 const places=el('div','zpl-grid zpl-prefs-grid');
 const origin=field('Ubicació de casa','text',state.origin,v=>{state.origin=clean(v);save();});prefIcon(origin.querySelector('span'),'home');origin.querySelector('input').placeholder='Ex. Sant Celoni, carrer Major…';
 const destination=field('Retorn (opcional)','text',state.destination,v=>{state.destination=clean(v);save();});prefIcon(destination.querySelector('span'),'pin');destination.querySelector('input').placeholder='Igual que casa';places.append(origin,destination);placesBox.append(places);panel.append(placesBox);
 const routesHead=el('div','zpl-prefs-section-head');routesHead.append(prefIcon(el('h3','','Horaris i rutes'),'car'));
 if(sharedGeoKey())routesHead.append(el('span','zpl-ok','✓ Disponible'));
 panel.append(routesHead);
 if(!sharedGeoKey()){
 const keyField=field('Clau Geoapify (gratuïta)','password',state.geoKey,v=>{state.geoKey=clean(v);save();});keyField.querySelector('input').autocomplete='off';panel.append(keyField);
 const signup=el('a','zpl-map','Obtén una clau gratuïta ↗');signup.href='https://myprojects.geoapify.com/';signup.target='_blank';signup.rel='noopener noreferrer';const keyHelp=el('details','zpl-prefs-help');keyHelp.append(el('summary','','Com configurar la clau'),paragraph('Configura-la una vegada al dispositiu. Limita la clau a l’origen d’aquesta web a MyProjects. No es desa a GitHub. Pots utilitzar una plaça o el centre del poble en comptes de la teva adreça.'));panel.append(signup,keyHelp);
 }
 const roleBox=(title,icon,fields)=>{
  const box=el('section','zpl-box zpl-prefs-role'),grid=el('div','zpl-grid zpl-prefs-grid zpl-prefs-numbers');
  box.append(prefIcon(el('h3','',title),icon));
  for(const [label,k,min,max,base,fieldIcon] of fields){const input=field(label,'number',state[k],v=>{state[k]=limit(v,min,max,base);save();},min,max);prefIcon(input.querySelector('span'),fieldIcon);input.querySelector('input').inputMode='numeric';grid.append(input);}
  box.append(grid);return box;
 };
 const playerBox=roleBox('Com a jugador','person',[['Convocatòria (min)','call',0,180,75,'clock'],['Durada partit + dutxa (min)','duration',30,240,120,'shower'],['Marge trajecte (min)','margin',0,60,15,'car']]);
 const coachBox=roleBox('Com a entrenador','person',[['Antelació (min)','coachCall',0,180,45,'clock'],['Durada partit (min)','coachDuration',30,240,90,'clock'],['Marge trajecte (min)','coachMargin',0,60,15,'car']]);
 const spectatorBox=roleBox('Com a espectador','eye',[['Antelació (min)','spectatorCall',0,60,30,'clock'],['Durada partit (min)','spectatorDuration',30,240,90,'clock'],['Marge trajecte (min)','spectatorMargin',0,60,15,'car']]);
 const commonBox=roleBox('Organització familiar','home',[['Dinar (min)','lunch',15,180,60,'meal'],['Temps lliure a casa (min)','homeMin',0,240,45,'home']]);
 const help=el('p','zpl-prefs-min-help zpl-prefs-common-help','Si entre dos partits tens com a mínim aquest temps lliure a casa, ZonaOK et proposa tornar-hi.');help.id='zpl-home-min-help';commonBox.querySelectorAll('input')[1].setAttribute('aria-describedby',help.id);commonBox.append(help);
 const details=el('details','zpl-prefs-help');details.append(el('summary','','Com es calculen els horaris?'),paragraph('El punt d’arribada buit equival al de sortida. La durada del jugador inclou la dutxa. L’espectador i l’entrenador arriben amb l’antelació indicada, sense afegir dutxa. Els entrenaments comencen a l’hora indicada, sense convocatòria addicional. El mínim a casa determina quan es recomana tornar-hi entre partits.'));
 panel.append(playerBox,coachBox,spectatorBox,commonBox,details,btn('Desa i obre Planning',()=>{save();items=collect();foldState.set('selection',true);view='plan';render();},'zpl-primary zpl-prefs-save'));
}
function selected(r){return state.assign[r.id]?.selected===true;}
function update(r,patch){const old=state.assign[r.id]||{selected:false,people:[]};state.assign[r.id]={...old,...patch};save();}
function openPicker(){
 if(calculating)return;
 planScroll=dialog.scrollTop;pickerQuery='';pickerDay='';pickerShowExisting=false;pickerLimit=40;pickerNotice='';pickerLoading=true;view='picker';const epoch=++pickerEpoch;
 render();dialog.scrollTop=0;
 Promise.resolve().then(()=>window.ZonaOKLoadPlanningAgenda?.()).then(ok=>{if(epoch===pickerEpoch&&ok===false)pickerNotice='No s’ha pogut carregar tota l’agenda. Es mostren els partits disponibles.';}).catch(()=>{if(epoch===pickerEpoch)pickerNotice='No s’ha pogut carregar tota l’agenda.';}).finally(()=>{if(epoch!==pickerEpoch||view!=='picker'||!dialog.open)return;pickerLoading=false;items=collect();refreshPicker();});
}
function closePicker(){pickerEpoch++;pickerLoading=false;view='plan';foldState.set('selection',true);items=collect();render();dialog.scrollTop=planScroll;}
function renderPicker(){
 const box=el('div','zpl-box zpl-picker'),filter=el('div','zpl-picker-filters');
 const search=el('input');search.type='search';search.placeholder='Cerca equip, categoria o pavelló';search.setAttribute('aria-label','Cerca partits');search.value=pickerQuery;
 search.addEventListener('input',()=>{pickerQuery=search.value;pickerLimit=40;refreshPicker();});
 const day=el('select');day.setAttribute('aria-label','Dia del partit');const all=el('option','','Tots els dies');all.value='';day.append(all);
 const range=planningWeek();for(let i=0;i<7;i++){const d=new Date(range.start+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+i);const iso=d.toISOString().slice(0,10),o=el('option','',dateLabel(iso));o.value=iso;day.append(o);}
 day.value=pickerDay;day.onchange=()=>{pickerDay=day.value;pickerLimit=40;refreshPicker();};const show=el('label','zpl-check zpl-picker-existing-toggle'),check=el('input');check.type='checkbox';check.checked=pickerShowExisting;check.onchange=()=>{pickerShowExisting=check.checked;pickerLimit=40;refreshPicker();};show.append(check,el('span','','Mostra els partits ja inclosos'));filter.append(search,day,show);
 const status=el('p','zpl-muted');status.id='zpl-picker-status';status.setAttribute('role','status');
 const list=el('div');list.id='zpl-picker-results';box.append(filter,status,list);dialog.append(box);refreshPicker();
}
function pickerAvailability(rows,existing=[...items,...favoriteRows(true)]){
 const ids=new Set(existing.map(r=>r.id)),keys=new Set(existing.map(matchKey));
 return rows.map(r=>({r,exists:ids.has(r.id)||keys.has(matchKey(r))||selected(r)}));
}
function refreshPicker(){
 const host=document.getElementById('zpl-picker-results'),status=document.getElementById('zpl-picker-status');if(!host||!status)return;
 const q=searchKey(pickerQuery).split(/\s+/).filter(Boolean),matches=pickerAvailability(agendaCatalog().filter(r=>(!pickerDay||r.date===pickerDay)&&q.every(w=>searchKey([r.title,r.category,r.venue,r.federation].join(' ')).includes(w)))),rows=pickerShowExisting?matches:matches.filter(x=>!x.exists);
 status.textContent=pickerLoading?'Carregant l’agenda…':(pickerNotice?pickerNotice+' · ':'')+rows.length+' partits';
 host.replaceChildren();let date='';
 for(const {r,exists} of rows.slice(0,pickerLimit)){
  if(r.date!==date){date=r.date;host.append(el('h3','',dateLabel(date)));}
  const row=el('div','zpl-select-row zpl-picker-row'),label=el('div','zpl-select-label'),title=el('strong','',r.time+' · '+r.title);title.title=title.textContent;
  label.append(title,el('span','zpl-muted',[r.federation,r.category,displayVenue(r.venue)].filter(Boolean).join(' · ')));
  const add=btn(exists?'':'＋',()=>{if(!exists&&appendExtra(r))refreshPicker();},exists?'zpl-picker-added':'zpl-primary zpl-picker-add');
  if(exists)prefIcon(add,'check');add.disabled=exists;add.title=exists?'Ja inclòs al planning o a favorits':'Afegir al planning';add.setAttribute('aria-label',add.title+': '+r.title);row.append(label,add);host.append(row);
 }
 if(!rows.length&&!pickerLoading)host.append(paragraph(matches.length?'Tots aquests partits ja són al planning o a favorits.':'No s’han trobat partits amb aquests filtres.'));
 if(rows.length>pickerLimit)host.append(btn('Mostra més partits',()=>{pickerLimit+=40;refreshPicker();},'zpl-picker-more'));
}
function renderPlan(){
 const tools=el('div','zpl-actions zpl-compact-actions');tools.append(btn('⚙ Preferències',()=>{view='prefs';render();}),btn('↻ Actualitza partits',()=>{items=collect();render();}));dialog.append(tools);
 const selectedCount=items.filter(selected).length;const selection=foldBox('selection','Partits convocats · '+selectedCount+'/'+items.length,true,'zpl-box zpl-selection');dialog.append(selection.box);
 const addMatch=btn('＋ Afegir partit',openPicker,'zpl-add-match');addMatch.disabled=calculating;selection.box.append(addMatch);
 if(!items.length)selection.box.append(paragraph('No hi ha partits seleccionables aquesta setmana.','zpl-warning'));
 let date='';
 for(const r of items){
  if(date!==r.date){date=r.date;selection.box.append(el('h3','',dateLabel(date)));}
  const box=el('div','zpl-select-row');const l=el('label','zpl-check');const check=el('input');check.type='checkbox';check.checked=selected(r);
  check.onchange=()=>{foldState.set('selection',true);update(r,{selected:check.checked});sharePreview=false;render();};
  const label=el('div','zpl-select-label');const title=el('strong','',r.time+' · '+r.title);title.title=title.textContent;label.append(title,el('span','zpl-muted',[r.category,r.stale?'Horari desat · comprova l’agenda':''].filter(Boolean).join(' · ')));l.append(check,label);box.append(l);
  if(selected(r)){
   const line=el('div','zpl-assign');const select=el('select');select.setAttribute('aria-label','Persona assignada a '+r.title);select.title='Qui hi va?';
   const options=[['','Qui hi va?'],...state.people.map((p,i)=>[String(i),p]).filter(x=>x[1]),['all','Totes les persones']];
   for(const [val,label] of options){const o=el('option','',label);o.value=val;select.append(o);}
   const p=(state.assign[r.id]?.people||[]).filter(i=>state.people[i]);select.value=p.length>1?'all':p.length===1?String(p[0]):'';
   select.onchange=()=>{update(r,{people:select.value==='all'?state.people.map((name,i)=>name?i:-1).filter(i=>i>=0):select.value===''?[]:[Number(select.value)]});sharePreview=false;render();};
   line.append(select);
   if(r.kind!=='training'){const mode=el('select','zpl-attendance');mode.title='Jugador, entrenador o espectador';mode.setAttribute('aria-label','Tipus d’assistència a '+r.title);for(const [v,name] of [['player','Jugador'],['coach','Entrenador'],['spectator','Espectador']]){const o=el('option','',name);o.value=v;mode.append(o);}mode.value=attendanceMode(r,state);mode.classList.toggle('is-spectator',mode.value==='spectator');mode.classList.toggle('is-coach',mode.value==='coach');mode.onchange=()=>{update(r,{mode:mode.value});sharePreview=false;render();};line.append(mode);}
   box.append(line);
  }
  if(r.extra){const remove=btn('×',()=>removeExtra(r),'zpl-remove-extra');remove.disabled=calculating;remove.title='Treu el partit afegit';remove.setAttribute('aria-label','Treu '+r.title+' del planning');box.append(remove);}
  selection.box.append(box);
 }
 const plan=calculate(items,state),count=items.filter(selected).length;
 if(!count){dialog.append(paragraph('Selecciona com a mínim una activitat per veure el planning.'));if(state.saved[weekKey()])dialog.append(btn('Recupera selecció guardada',restorePlanning));return;}
 const heading=el('div','zpl-plan-bar');heading.append(el('h3','','Horaris i recorregut'));
 const calc=btn(calculating?'Calculant…':'Calcular trajectes',()=>void calculateRoutes(),'zpl-primary');calc.disabled=calculating;heading.append(calc);dialog.append(heading);
 if(plan.unassigned.length)dialog.append(paragraph(plan.unassigned.length+' activitat(s) sense persona assignada.','zpl-warning'));
 if(!state.origin)dialog.append(paragraph('Indica el punt de sortida a Preferències.','zpl-warning'));
 const info=foldBox('route-info','Ubicacions a Geoapify · Privadesa',false,'zpl-info');info.box.append(paragraph('Temps estimats per carretera, sense trànsit en directe. En calcular, només s’envien les ubicacions a Geoapify; les preferències i el planning es desen al dispositiu i, si has activat el perfil privat, també xifrats al núvol.'));
 const status=paragraph(calcStatus,calcStatus?'zpl-status':'zpl-muted');status.id='zpl-calc-status';dialog.append(status);
 if(geoOptions.size)renderGeoOptions(plan);
 for(const [idx,d] of plan.days.entries()){
  const ret=d.returnLeg,first=d.legs[0],key='day-'+d.date+'-'+d.p,dayTitle=dateLabel(d.date)+' · '+state.people[d.p];
  const card=el('section','zpl-box zpl-day'),launch=btn('',()=>openRouteDay(key),'zpl-day-launch');launch.dataset.zplDayLaunch=key;launch.setAttribute('aria-haspopup','dialog');launch.append(el('strong','',dayTitle));card.append(launch);
  const summary=el('div','zpl-day-summary'),schedule=el('span','',d.legs.length+' '+(d.legs.length===1?'partit':'partits')+' · '+hhmm(first.depart)+'–'+hhmm(ret.arrival));
  if(d.legs.some(l=>l.stop?.kind==='home')){const home=prefIcon(el('span','zpl-day-home'),'home');home.title='Pas per casa';home.setAttribute('role','img');home.setAttribute('aria-label','Pas per casa');schedule.append(home);}
  const compatibility=d.unknown?el('span','zpl-warning','Pendent'):d.issues.length?prefIcon(el('span','zpl-warning','Conflicte'),'warning'):prefIcon(el('span','zpl-compatible'),'check');
  if(!d.unknown&&!d.issues.length){compatibility.title='Compatible';compatibility.setAttribute('role','img');compatibility.setAttribute('aria-label','Compatible');}
  summary.append(schedule,compatibility);launch.append(summary);
  const box=el('div','zpl-day-dialog-body');
  const proposals=d.legs.filter(l=>l.gap?.mode==='auto'&&l.gap.recommended==='home');
  if(proposals.length){
   const review=el('div','zpl-review-strip'),label=proposals.length===1?'Proposta: passar per casa · '+proposals[0].stop.free+' min': proposals.length+' propostes de pas per casa';
   const openReview=btn('Revisa / confirma',()=>openRouteDay(key,true));
   openReview.setAttribute('aria-label','Revisa, confirma o canvia la proposta de passar per casa');
   review.append(prefIcon(el('span','',label),'home'),openReview);card.append(review);
  }else if(d.legs.some(l=>l.gap?.mode==='home'))card.append(prefIcon(el('div','zpl-home-confirmed','Pas per casa seleccionat'),'home'));
  dialog.append(card);
  if(routeDay!==key||!routeDialog)continue;
  for(const [i,leg] of d.legs.entries()){
   if(leg.gap)box.append(renderBetween(leg));
   const event=el('section','zpl-leg zpl-day-leg');event.dataset.tone=String(i%4);event.append(el('div','zpl-route-label','Trajecte '+(i+1)),routeHeading(publicRoute(leg,i===0),leg.from,leg.to,leg.travel),el('div','zpl-match-title',leg.r.title),el('div','zpl-muted',displayVenue(leg.to)));
   const times=el('div','zpl-times');
   for(const [label,value] of [['Sortida',leg.depart],[attendanceLabel(leg),leg.call],['Partit',leg.start],['Final est.',leg.end]]){const cell=el('div');cell.append(el('span','',label),el('strong','',hhmm(value)));times.append(cell);}
   event.append(times);box.append(event);
  }
  const returning=el('section','zpl-leg zpl-day-leg is-return');returning.append(el('div','zpl-route-label','Retorn'),routeHeading('↩ '+publicRoute(ret,false,true),ret.from,ret.to,ret.travel));const times=el('div','zpl-times zpl-ret-times');for(const [label,value] of [['Sortida',ret.depart],['Arribada',ret.arrival]]){const cell=el('div');cell.append(el('span','',label),el('strong','',hhmm(value)));times.append(cell);}returning.append(times);box.append(returning);
  for(const issue of d.issues)box.append(prefIcon(paragraph(issue,'zpl-warning'),'warning'));
  if(d.lunch)box.append(prefIcon(paragraph('Dinar '+hhmm(d.lunch[0])+'–'+hhmm(d.lunch[1]),'zpl-ok'),'meal'));
  else box.append(prefIcon(paragraph(d.unknown?'Dinar pendent':'Sense marge de dinar de '+state.lunch+' min','zpl-warning'),'meal'));
  mountRouteDay(dateLabel(d.date),state.people[d.p],box);
 }
 const small=el('div','zpl-provider');small.append(info.box);
 const attr=el('p','zpl-muted');const a=el('a','','Geoapify');a.href='https://www.geoapify.com/';a.target='_blank';a.rel='noopener';const osm=el('a','','© OpenStreetMap');osm.href='https://www.openstreetmap.org/copyright';osm.target='_blank';osm.rel='noopener';attr.append(a,' · ',osm);small.append(attr);dialog.append(small);
 if(count){
  const snap=state.saved[weekKey()],actions=el('div','zpl-actions zpl-plan-actions');
  const share=btn('Compartir',openShare,'zpl-primary');share.title='Compartir planning';share.setAttribute('aria-label','Compartir planning');
  const restore=btn('Recuperar',restorePlanning);restore.title='Recupera selecció guardada';restore.setAttribute('aria-label','Recupera selecció guardada');restore.disabled=!snap;
  actions.append(btn('Guardar',()=>savePlanning(plan),'zpl-primary'),share,restore);dialog.append(actions);
  if(snap)dialog.append(paragraph(savedNotice||'Guardat: '+new Date(snap.at).toLocaleString('ca-ES')));else if(savedNotice)dialog.append(paragraph(savedNotice,'zpl-warning'));

 }
}
function renderShare(plan){
   const box=el('div','zpl-box');box.id='zpl-share';const l=el('label','zpl-check');const c=el('input');c.type='checkbox';c.checked=includeHome;c.onchange=()=>{includeHome=c.checked;render();};l.append(c,el('span','','Inclou les adreces privades de casa i retorn'));box.append(l);
   const msg=shareText(plan,includeHome),ta=el('textarea');ta.readOnly=true;ta.value=msg;ta.hidden=true;ta.setAttribute('aria-label','Text del planning per a WhatsApp');
   const pic=el('img','zpl-preview');pic.alt='Planning familiar en format esquemàtic';const preview=foldBox('share-image','Veure previsualització',true,'zpl-share-preview'),figure=el('div','zpl-share-map-layer');figure.append(pic);preview.box.append(figure);
   const actions=el('div','zpl-actions zpl-share-actions'),status=paragraph('Preparant la foto i el PDF…');
   let file=null,pdfFile=null;
   const shareFile=async(doc,label)=>{if(!doc)return;try{if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[doc]}))){await navigator.share({files:[doc],title:'Planning ZonaOK'});return;}}catch(e){if(e.name==='AbortError')return;}try{downloadImage(doc);status.textContent=label+' desat. Comparteix-lo des de Fitxers.';}catch(_){status.textContent='No s’ha pogut compartir '+label+'.';}};
   const shareImage=shareBtn('Foto','Compartir foto',()=>shareFile(file,'Imatge'),'zpl-primary');
   const pdf=shareBtn('PDF','Compartir PDF',()=>shareFile(pdfFile,'PDF'));shareImage.disabled=pdf.disabled=true;
   const shareFormatted=shareBtn('Text','Copia el planning per a WhatsApp',async()=>{
    try{
     if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
     await navigator.clipboard.writeText(msg);
     status.textContent='Text copiat. Ja el pots enganxar a WhatsApp.';
    }catch(_){
     ta.hidden=false;ta.focus();ta.select();ta.setSelectionRange(0,ta.value.length);
     status.textContent='Copia el text seleccionat i enganxa’l a WhatsApp.';
    }
   });
   actions.append(shareImage,pdf,shareFormatted);box.append(actions,status,ta,preview.box);
   dialog.append(box);
   Promise.allSettled([
    makePlanningImage(plan,includeHome,true).then(async canvas=>{
     const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Imatge no disponible')),'image/png'));
     if(!box.isConnected)return;file=new File([blob],'ZonaOK-Planning-'+weekKey()+'.png',{type:'image/png'});imageURL=URL.createObjectURL(blob);
     pic.addEventListener('load',()=>{
      for(const pin of canvas.zplLinks||[]){
       const a=el('a','zpl-share-map-pin');a.href=pin.url;a.target='_blank';a.rel='noopener noreferrer';
       a.setAttribute('aria-label','Obre a Google Maps: '+pin.label);
       Object.assign(a.style,{left:pin.x/canvas.width*100+'%',top:pin.y/canvas.height*100+'%',width:pin.w/canvas.width*100+'%',height:pin.h/canvas.height*100+'%'});
       figure.append(a);
      }
     },{once:true});
     pic.src=imageURL;shareImage.disabled=false;
    }),
    makePlanningPDF(plan,includeHome).then(doc=>{if(!box.isConnected)return;pdfFile=doc;pdf.disabled=false;})
   ]).then(results=>{if(!box.isConnected)return;const errors=results.map((r,i)=>r.status==='rejected'?(i===0?'Foto':'PDF'):'').filter(Boolean);status.textContent=errors.length?'No s’ha pogut preparar: '+errors.join(', ')+'.':'';});
}
function gapLabel(o){
 if(o.free==null)return 'Pendent de calcular';
 if(o.free<0)return 'Falten '+(-o.free)+' min';
 return o.free+' min lliures';
}
function renderBetween(leg){
 const gap=leg.gap,review=gap.mode==='auto'&&gap.recommended==='home',box=el('div','zpl-gap zpl-day-between'+(review?' zpl-gap-review':'')),options=el('div','zpl-gap-options');
 for(const [mode,label] of [['direct','Directe'],['home','Passar per casa'],...(gap.other?[['other','Altra parada']]:[])]){
  const opt=gap.options[mode],card=el('div');card.append(el('strong','',label),el('span',opt.free==null||opt.free<0?'zpl-warning':'zpl-ok',gapLabel(opt)));
  const total=opt.stop?(opt.stop.travel==null||opt.travel==null?null:opt.stop.travel+opt.travel):opt.travel;
  if(total!=null)card.append(el('div','zpl-muted',total+' min de cotxe'));
  options.append(card);
 }
 box.append(el('strong','','Entre partits'),options);
 const selector=el('label','zpl-field zpl-gap-choice');selector.append(prefIcon(el('span','','Recorregut'),'route'));
 const select=el('select');select.disabled=calculating;
 const recommendation=gap.recommended==='home'?'Casa':gap.options.direct.free==null||gap.options.home.free==null?'Directe (provisional)':'Directe';
 for(const [value,label] of [['auto','Automàtic · '+recommendation],['direct','Directe'],['home','Passar per casa'],['other','Altra parada']]){
  const o=el('option','',label);o.value=value;select.append(o);
 }
 select.value=gap.mode;select.onchange=()=>{state.stops[gap.key]={mode:select.value,other:gap.other};save();render();};selector.append(select);box.append(selector);
 if(review){const confirm=btn('✓ Confirma pas per casa',()=>{state.stops[gap.key]={mode:'home',other:gap.other};save();render();},'zpl-confirm-home');confirm.disabled=calculating;box.append(confirm);}
 if(gap.mode==='other'){
  const f=field('Població o adreça de la parada','text',gap.other,v=>{state.stops[gap.key]={mode:'other',other:clean(v)};save();render();});f.querySelector('input').disabled=calculating;box.append(f);
 }
 if(gap.options.direct.free==null||gap.options.home.free==null||(gap.mode==='other'&&gap.options.other.free==null)){const calc=btn('↻ Calcula alternatives',()=>void calculateRoutes());calc.disabled=calculating;box.append(calc);}
 if(leg.stop){
  const stop=leg.stop;
  const stopCard=el('section','zpl-leg zpl-day-leg is-stop');stopCard.append(el('div','zpl-route-label','Pas intermedi'),routeHeading(publicRoute(stop,false,true),stop.from,stop.to,stop.travel));
  const times=el('div','zpl-times zpl-ret-times');
  for(const [label,value] of [['Arribada a la parada',stop.arrival],['Sortida de la parada',stop.leave]]){const cell=el('div');cell.append(el('span','',label),el('strong','',hhmm(value)));times.append(cell);}
  stopCard.append(times,paragraph(gapLabel(gap.selected),stop.free==null||stop.free<0?'zpl-warning':'zpl-ok'));box.append(stopCard);
 }
 return box;
}
function routeHeading(label,from,to,val){const head=el('div','zpl-route-heading');head.append(el('h3','',label),routeField(from,to,val));return head;}
function routeField(from,to,val){
 const row=el('div','zpl-route zpl-route-inline');const key=routeKey(from,to),meta=state.routeMeta[key];
 const first=el('div','zpl-drive');
 const input=el('input');input.type='number';input.inputMode='numeric';input.min=0;input.max=1440;input.value=val??'';input.setAttribute('aria-label','Ajusta minuts del trajecte');input.title='Ajusta minuts';
 input.disabled=!from||!to||norm(from)===norm(to);
 input.addEventListener('change',()=>{const n=limit(input.value,0,1440,null);if(n==null)delete state.routes[key];else state.routes[key]=n;if(n==null)delete state.routeMeta[key];else state.routeMeta[key]={provider:'manual'};save();render();});
 first.append(input,el('span','','min'+(meta&&Number.isFinite(meta.km)?' · '+meta.km.toFixed(1)+' km':'')));row.append(first);const a=link(from,to);if(a&&norm(from)!==norm(to))row.append(a);return row;
}
function townLabel(name,privatePoint=false){
 const cached=state.geo[norm(name)];
 if(cached?.town)return cached.town;
 if(cached&&['city','town','village','municipality','locality'].includes(cached.kind))return clean(cached.label.split(',')[0]);
 if(!privatePoint){
  const alias=venueAliases.find(a=>a[0].some(v=>venueFold(v)===venueFold(name)));if(alias)return alias[3].split(', ').at(-1);
  if(cached?.source==='catalogue'){
   if(cached.label.includes(' · '))return clean(cached.label.split(' · ')[1]);
   if(cached.label.includes(', '))return clean(cached.label.split(', ').at(-1));
  }
  return window.ZonaOKVenueLabel?.(name)||name||'Pavelló pendent';
 }
 // Never expose a street/house number unless the user explicitly includes private addresses.
 return 'Casa';
}
function stopPlace(stop,privateAddresses=false){
 if(privateAddresses)return stop.to||'Parada';
 if(stop.kind==='home')return townLabel(stop.to,true);
 return clean(state.geo[norm(stop.to)]?.town)||'Parada';
}
function publicRoute(l,first=false,returning=false){
 return (l.stop?stopPlace(l.stop):townLabel(l.from,first))+' → '+(l.kind==='other'?stopPlace(l):townLabel(l.to,returning));
}
function displayVenue(name){return window.ZonaOKVenueLabel?.(name)||name||'Pavelló pendent';}
function travelLabel(l){const m=state.routeMeta[routeKey(l.from,l.to)];return l.travel==null?'Trajecte pendent':l.travel+' min'+(Number.isFinite(m?.km)?' · '+m.km.toFixed(1)+' km':'');}
function shareText(plan,privateAddresses){
 const lines=['🏑 *PLANNING ZONAOK*'];
 const indent='   ',divider='─────────────────';
 // Keep user text on one line and neutralize WhatsApp delimiter characters.
 const plain=v=>String(v??'').replace(/\s+/g,' ').replace(/[*_~`]/g,c=>({'*':'∗','_':'＿','~':'∼','`':'ʼ'}[c])).trim();
 const bold=v=>'*'+plain(v)+'*',italic=v=>'_'+plain(v)+'_';
 const sub=v=>lines.push(indent+plain(v));
 const time=(label,value)=>lines.push(indent+bold(label+':')+' '+hhmm(value));
 const weekdays=['DIUMENGE','DILLUNS','DIMARTS','DIMECRES','DIJOUS','DIVENDRES','DISSABTE'];
 const dateLabel=date=>{const d=new Date(date+'T12:00:00Z');return weekdays[d.getUTCDay()]+' '+date.slice(8,10)+'/'+date.slice(5,7);};
 if(plan.unassigned.length)lines.push('','⚠️ '+bold(plan.unassigned.length+' sense assignar'));
 for(const d of plan.days){
  const person=plain(state.people[d.p]).toLocaleUpperCase('ca');
  if(person)lines.push('',bold(person));
  lines.push('','📅 '+bold(dateLabel(d.date)));
  for(let i=0;i<d.legs.length;i++){
   const l=d.legs[i];
   if(i)lines.push('');
   if(l.stop){
    const stop=l.stop;
    lines.push((stop.kind==='home'?'🏠 ':'📍 ')+bold((stop.kind==='home'?'Pas per casa':'Parada')+' · '+stopPlace(stop,privateAddresses)));
    sub(publicRoute(stop,false,true));sub(travelLabel(stop));time('Arribada',stop.arrival);time('Sortida',stop.leave);
    sub(stop.free==null?'Temps pendent':stop.free<0?'⚠️ Falten '+(-stop.free)+' min':stop.free+' min a la parada');
    lines.push('');
   }
   lines.push(bold(plain(l.r.title).toLocaleUpperCase('ca')));
   if(l.mode==='spectator'||l.mode==='coach')lines.push(indent+italic(l.mode==='spectator'?'Espectador':'Entrenador'));
   lines.push('🚗 '+bold(publicRoute(l,i===0)));sub(travelLabel(l));
   lines.push('📍 '+italic(displayVenue(l.to)));
   if(privateAddresses&&i===0&&l.from)sub('Sortida des de: '+l.from);
   lines.push('');
   time('Sortida',l.depart);time(attendanceLabel(l),l.call);
   time(l.r.kind==='training'?'Entrenament':'Partit',l.start);time('Final previst',l.end);
  }
  const r=d.returnLeg;
  lines.push('','🏠 '+bold('Retorn a '+townLabel(r.to,true)));sub(travelLabel(r));
  if(privateAddresses&&r.to)sub('Adreça: '+r.to);
  time('Sortida',r.depart);time('Arribada',r.arrival);
  if(d.lunch)lines.push('','🍽️ '+bold('Dinar:')+' '+italic(hhmm(d.lunch[0])+'–'+hhmm(d.lunch[1])));
  else lines.push('','⚠️ '+bold('Dinar:')+' '+italic(d.unknown?'pendent':'sense marge'));
  for(const issue of d.issues)lines.push('⚠️ '+plain(issue));
  if(d.unknown)lines.push('⚠️ Trajectes pendents');
  lines.push('',divider);
 }
 return lines.join('\n');
}

function weekKey(){return window.ZonaOKCurrentWeek?.()||items[0]?.date||new Date().toISOString().slice(0,10);}
function savePlanning(plan){
 const rows=items.filter(selected),assign={},routes={},routeMeta={},stops={};
 for(const r of rows)assign[r.id]=JSON.parse(JSON.stringify(state.assign[r.id]));
 for(const d of plan.days)for(const l of d.legs)if(l.gap)stops[l.gap.key]={mode:l.gap.mode,other:l.gap.other};
 for(const [key,[from,to]] of pairsFor(plan)){const travel=routeMinutes(state,from,to);if(travel!=null)routes[key]=travel;if(state.routeMeta[key])routeMeta[key]=state.routeMeta[key];}
 state.saved[weekKey()]={at:new Date().toISOString(),rows,assign,routes,routeMeta,stops,extra:JSON.parse(JSON.stringify(extrasForWeek()))};
 const keys=Object.keys(state.saved).sort();while(keys.length>52)delete state.saved[keys.shift()];
 save();savedNotice=storageError?'No s’ha pogut guardar el planning.':'Planning guardat al dispositiu · '+new Date().toLocaleTimeString('ca-ES',{hour:'2-digit',minute:'2-digit'});render();
}
function restorePlanning(){
 const snap=state.saved[weekKey()];if(!snap)return;
 if(snap.extra){state.extra[planningWeek().start]=JSON.parse(JSON.stringify(snap.extra));items=collect();}
 for(const r of items){if(snap.assign[r.id])state.assign[r.id]=JSON.parse(JSON.stringify(snap.assign[r.id]));else if(state.assign[r.id])state.assign[r.id].selected=false;}
 for(const d of calculate(items,state).days)for(const l of d.legs)if(l.gap)delete state.stops[l.gap.key];
 Object.assign(state.stops,snap.stops||{});
 Object.assign(state.routes,snap.routes||{});Object.assign(state.routeMeta,snap.routeMeta||{});
 const missing=(snap.rows||[]).filter(r=>!items.some(i=>i.id===r.id)).length;
 save();sharePreview=false;savedNotice='Selecció recuperada amb els horaris actuals.'+(missing?' '+missing+' activitat(s) ja no es mostren al planning.':'');render();
}
function calcMessage(text){calcStatus=text;const p=document.getElementById('zpl-calc-status');if(p)p.textContent=text;}
function pairsFor(plan){
 const pairs=new Map(),add=l=>{if(l?.from&&l.to&&norm(l.from)!==norm(l.to))pairs.set(routeKey(l.from,l.to),[l.from,l.to]);};
 for(const d of plan.days)for(const l of [...d.legs,d.returnLeg]){add(l);if(l.gap){for(const mode of ['direct','home',...(l.gap.other?['other']:[])]){const opt=l.gap.options[mode];add(opt);add(opt.stop);}}}
 return pairs;
}
const coordsOK=x=>x&&Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&Math.abs(x.lat)<=90&&Math.abs(x.lon)<=180;
function setGeo(name,value){
 const k=norm(name);if(!coordsOK(value))return;state.geo[k]=value;
 for(const key of Object.keys(state.routeMeta)){try{if(JSON.parse(key).includes(k)){delete state.routes[key];delete state.routeMeta[key];}}catch(_){}}
 save();
}
function renderGeoOptions(plan){
 const needed=new Set([...pairsFor(plan).values()].flat().map(norm));
 const entries=[...geoOptions.entries()].filter(([k])=>needed.has(k)&&!coordsOK(state.geo[k]));
 if(!entries.length)return;
 const box=el('section','zpl-box zpl-geo-options');box.append(el('h3','zpl-geo-title','Comprova les ubicacions'),paragraph('Només cal confirmar les ubicacions que no s’han pogut identificar amb prou confiança. Cerca el pavelló al mapa i copia’n l’adreça si cal.'));
 for(const [k,{name,candidates}] of entries){
  const fieldset=el('div','zpl-field');fieldset.append(el('span','zpl-geo-venue-name',window.ZonaOKVenueLabel?.(name)||name));
  const select=el('select');select.setAttribute('aria-label','Ubicació de '+name);
  const placeholder=el('option','','Tria una ubicació…');placeholder.value='';select.append(placeholder);
  candidates.forEach((c,i)=>{const o=el('option','',c.label);o.value=String(i);select.append(o);});
  const current=state.geo[k];const idx=candidates.findIndex(c=>current&&c.lat===current.lat&&c.lon===current.lon);
  select.value=idx>=0?String(idx):'';select.disabled=calculating;
  select.onchange=()=>{if(select.value!=='')setGeo(name,{...candidates[Number(select.value)],manual:true});sharePreview=false;render();};
  fieldset.append(select);const search=el('a','','Cerca al mapa ↗');search.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([name,venueAddressHints[venueFold(name)]].filter(Boolean).join(', '));search.target='_blank';search.rel='noopener';fieldset.append(search);box.append(fieldset);
  {
   const hint=venueAddressHints[venueFold(name)];if(hint)box.append(paragraph('Adreça de referència: '+hint));
   const f=field('Cerca més concreta (població i carrer)','text',state.geoOverride[k]||name,v=>{state.geoOverride[k]=clean(v);delete state.geo[k];for(const key of Object.keys(state.routeMeta)){try{if(JSON.parse(key).includes(k)){delete state.routes[key];delete state.routeMeta[key];}}catch(_){}}save();});
   box.append(f);
  }
 }
 dialog.append(box);
}
async function callGeo(path,params,key){
 const url=new URL('https://api.geoapify.com/v1/'+path);for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));url.searchParams.set('apiKey',key);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{const response=await fetch(url.href,{signal:controller.signal,cache:'no-store',credentials:'omit'});
 if(!response.ok){if(response.status===401||response.status===403)throw Error('Clau Geoapify no vàlida o origen no autoritzat.');if(response.status===429)throw Error('Límit de consultes assolit. Torna-ho a provar més tard.');throw Error('El servei de rutes no ha pogut respondre ('+response.status+').');}
 return await response.json();}finally{clearTimeout(timer);}
}
// Public sports venue catalogue; never stores home addresses or family data.
const venueFold=v=>norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\bst\.?\b/g,'sant').replace(/\bsta\.?\b/g,'santa').replace(/\bmpal\b/g,'municipal').replace(/\bpabell[oó]n\b/g,'pavello').replace(/\bpolideportivo\b/g,'poliesportiu').replace(/[^a-z0-9]+/g,' ').trim();
const genericVenueWords=new Set('pavello pavelo pabelo poliesportiu poliesportiva esportiu esportiva esports esport sport municipal complex centre centro deportivo deportiva pista pistes camp zona ze de del dels d la les el els l i y en a hoquei hockey patins club cp ch ce c p pav cem'.split(' '));
const venueTokens=v=>venueFold(v).split(' ').filter(x=>x&&!genericVenueWords.has(x));
const isVenue=v=>/pavell?|pabel|poliesport|polideport|pista|arena|stadium|hall|palau|esportiu|deportivo|patinatge|patinaje/i.test(v);
const venueAliases=[
 [['POLIESPORTIU MUNICIPAL DE CALAFELL','PAVELLÓ MUNICIPAL JOAN ORTOLL'],41.194059,1.570363,'Pavelló Municipal Joan Ortoll, Calafell'],
 [['PAVELLÓ MUNICIPAL CAPELLADES','PAVELLÓ POLIESPORTIU DE CAPELLADES'],41.527294,1.684324,'Pavelló Poliesportiu, Capellades'],
 [['PAVELLO RIUDEBITLLES','PAVELLÓ MUNICIPAL RIUDEBITLLES'],41.449016,1.699663,'Pavelló Municipal, Sant Pere de Riudebitlles'],
 [['PAVELLÓ CAN BADELL','POLIESPORTIU MUNICIPAL BIGUES I RIELLS'],41.675334,2.211774,'Pavelló Municipal Can Badell, Bigues i Riells del Fai']
];
let cataloguePromise,agendaAliases={},venueAddressHints={};
async function getVenueCatalogue(){
 if(!cataloguePromise)cataloguePromise=fetch('zonaok-planning-venues.json?v=20261217-hc3',{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('catalogue');return r.json();}).then(r=>{agendaAliases=Object.fromEntries(Object.entries(r.agendaAliases||{}).map(([k,v])=>[venueFold(k),v]));venueAddressHints=Object.fromEntries(Object.entries(r.venueAddressHints||{}).map(([k,v])=>[venueFold(k),v[0]]));return Array.isArray(r.venues)?r.venues:[];}).catch(()=>{cataloguePromise=null;return [];});
 return cataloguePromise;
}
function venueCatalogueMatches(name,rows){
 const n=venueFold(name),tokens=venueTokens(name);
 const known=venueAliases.find(a=>a[0].some(alias=>venueFold(alias)===n));
 if(known)return [{lat:known[1],lon:known[2],label:known[3],town:known[3].split(', ').at(-1),source:'catalogue',kind:'venue',confidence:1,score:100}];
 const alias=agendaAliases[n];if(alias&&coordsOK({lat:alias[0],lon:alias[1]}))return [{lat:alias[0],lon:alias[1],label:alias[2],town:alias[3]||alias[2].split(' · ').at(-1),source:'catalogue',kind:'venue',confidence:1,score:100}];
 if(!tokens.length)return [];
 const type=/pista/i.test(n)?'Pista':/pavello|poliesportiu|palau/.test(n)?'Pavelló':'';
 const result=[];
 for(const a of rows){
  const [label,town,address,lat,lon,kind,hockey]=a;
  if(!coordsOK({lat,lon}))continue;
  const named=venueTokens(label),townTokens=venueTokens(town),all=new Set([...named,...townTokens]);
  if(!tokens.every(t=>all.has(t)))continue;
  const distinctive=tokens.filter(t=>named.includes(t)&&!townTokens.includes(t));
  const exact=venueFold(label)===n;
  // Pure locality names never resolve to a venue automatically unless a suitable hockey facility is identified.
  if(type&&type!==kind&&!hockey&&!exact)continue;
  const score=(exact&&distinctive.length?12:0)+distinctive.length*5+(type===kind?2:0)+(hockey?3:0)+(tokens.every(t=>townTokens.includes(t))?1:0);
  result.push({lat,lon,label:label+' · '+town+(address?' · '+address:''),town,source:'catalogue',kind:'venue',confidence:1,score,distinctive:distinctive.length,hockey:!!hockey,exact});
 }
 result.sort((a,b)=>b.score-a.score);
 return result.filter((c,i)=>!result.slice(0,i).some(p=>Math.hypot(c.lat-p.lat,c.lon-p.lon)<0.0015)).slice(0,8);
}
function chooseCatalogue(c){
 const a=c[0],b=c[1];
 if(!a)return null;
 // A municipality alone can have multiple venues; don't silently pick one.
 if(a.score===100)return a;
 if(!a.hockey&&(!a.distinctive||(!a.exact&&a.distinctive<2)))return null;
 if(!b||a.score-b.score>=5)return a;
 return null;
}
function candidateFrom(r,name){
 return {lat:r.lat==null?NaN:Number(r.lat),lon:r.lon==null?NaN:Number(r.lon),label:clean(r.formatted||r.name||name),confidence:Number(r.rank?.confidence),kind:clean(r.result_type),town:clean(r.city||r.town||r.village||r.municipality||''),source:'geoapify',matchName:clean(r.name||'')};
}
function chooseGeocode(candidates,query,venue){
 const broad=['country','state','county','city','postcode','district','suburb','locality'];
 const tokens=venueTokens(query);
 const ranked=candidates.filter(c=>!['country','state','county'].includes(c.kind)&&(!venue||!broad.includes(c.kind)&&c.kind!=='street')).map(c=>{
  const labelTokens=new Set(venueTokens(c.label+' '+c.matchName));
  const ownTokens=new Set(venueTokens(c.matchName));const match=tokens.length>0&&tokens.every(t=>labelTokens.has(t));const venueMatch=match&&tokens.some(t=>ownTokens.has(t))&&(tokens.length>1||venueFold(c.matchName)===venueFold(query));
  return {...c,match,venueMatch,score:(Number.isFinite(c.confidence)?c.confidence:0)+(match?0.35:0)};
 }).sort((a,b)=>b.score-a.score);
 const first=ranked[0],second=ranked.find(c=>first&&Math.hypot(first.lat-c.lat,first.lon-c.lon)>=0.002);
 if(first&&(venue?(first.venueMatch&&first.confidence>=0.75):(first.confidence>=0.95||first.match&&first.confidence>=0.65))&&(!second||first.score-second.score>=0.08))return first;
 return null;
}
async function lookupGeo(name,key,venueNames=new Set()){
 const k=norm(name),override=state.geoOverride[k],cached=state.geo[k],venue=venueNames.has(k)||isVenue(name);
 if(coordsOK(cached)&&cached.manual)return cached;
 if(venue&&!override&&!cached){const equivalent=Object.entries(state.geo).find(([other,g])=>venueFold(other)===venueFold(name)&&g.manual&&coordsOK(g));if(equivalent){setGeo(name,{...equivalent[1]});return equivalent[1];}}
 if(venue&&!override){
  const catalogue=venueCatalogueMatches(name,await getVenueCatalogue()),selected=chooseCatalogue(catalogue);
  if(selected){if(!coordsOK(cached)||cached.lat!==selected.lat||cached.lon!==selected.lon)setGeo(name,selected);else if(!cached.town&&selected.town){state.geo[k]={...cached,town:selected.town};save();}return selected;}
  if(catalogue.length)geoOptions.set(k,{name,candidates:catalogue});
 }
 if(coordsOK(cached))return cached;
 const query=override||name;
 const shown=window.ZonaOKVenueLabel?.(query)||query;
 const expanded=shown.replace(/\bST\.?\s+/gi,'Sant ').replace(/\bSTA\.?\s+/gi,'Santa ').replace(/\bMPAL\.?\b/gi,'Municipal');
 const spanish=expanded.replace(/pavell[oó]/gi,'Pabellón').replace(/poliesportiu/gi,'Polideportivo');
 const hint=venue&&!override?venueAddressHints[venueFold(name)]:'';
 const variants=[...new Set([hint?expanded+', '+hint:'',query,expanded,spanish].map(clean).filter(Boolean))].filter((v,i,a)=>a.findIndex(x=>norm(x)===norm(v))===i);
 let found=geoOptions.get(k)?.candidates||[];
 for(const variant of variants){
  const response=await callGeo('geocode/search',{text:variant,format:'json',limit:8,lang:'ca'},key);
  const candidates=(response.results||[]).map(r=>candidateFrom(r,name)).filter(coordsOK);
  for(const c of candidates)if(!found.some(a=>Math.hypot(a.lat-c.lat,a.lon-c.lon)<0.0005))found.push(c);
  const explicitAddress=override&&/\d|carrer|avinguda|passeig|calle|avenida/i.test(override);const chosen=explicitAddress?chooseGeocode(candidates.filter(c=>['building','amenity','street'].includes(c.kind)),query,false):chooseGeocode(candidates,query,venue);
  if(chosen){setGeo(name,chosen);return chosen;}
 }
 geoOptions.set(k,{name,candidates:found});
 return null;
}
async function calculateRoutes(){
 if(calculating)return;
 const key=effectiveGeoKey();if(!key){view='prefs';render();return;}
 const plan=calculate(items,state),pairs=pairsFor(plan);
 if(!pairs.size){calcMessage('Assigna els partits i indica el punt de sortida i els pavellons.');return;}
 calculating=true;sharePreview=false;calcStatus='Preparant ubicacions…';render();
 const failed=[],locations=new Map();
 try{
  let done=0;const venueNames=new Set(items.map(r=>norm(r.venue)));const unique=new Map([...pairs.values()].flat().map(n=>[norm(n),n]));
  for(const [k,name] of unique){
   calcMessage('Buscant ubicacions '+(++done)+' / '+unique.size+'…');
   try{locations.set(k,await lookupGeo(name,key,venueNames));}catch(e){if(/Clau|Límit/.test(e.message))throw e;locations.set(k,null);geoOptions.set(k,{name,candidates:geoOptions.get(k)?.candidates||[]});failed.push('cerca no disponible');}
  }
  let n=0,ok=0;
  for(const [rk,[from,to]] of pairs){
   calcMessage('Calculant trajecte '+(++n)+' / '+pairs.size+'…');
   if(state.routeMeta[rk]?.provider==='manual'&&routeMinutes(state,from,to)!=null){ok++;continue;}
   const a=locations.get(norm(from)),b=locations.get(norm(to));
   if(!a||!b){failed.push('ubicació pendent');continue;}
   try{
    const response=await callGeo('routing',{waypoints:a.lat+','+a.lon+'|'+b.lat+','+b.lon,mode:'drive',format:'geojson',lang:'ca'},key);
    const p=response.features?.[0]?.properties;
    if(!p||!Number.isFinite(p.time)||p.time<0||!Number.isFinite(p.distance)||p.distance<0)throw Error('Trajecte no disponible.');
    state.routes[rk]=Math.ceil(p.time/60);state.routeMeta[rk]={km:p.distance/1000,at:new Date().toISOString(),provider:'Geoapify'};save();ok++;
   }catch(e){failed.push(e.message||'Trajecte no disponible');if(/Clau|Límit/.test(e.message))throw e;}
  }
  const pending=[...locations].filter(([k,v])=>!v).length;calcStatus=ok+' de '+pairs.size+' trajectes calculats.'+(pending?' '+pending+' ubicació(ns) pendent(s) de confirmar.':'')+(failed.some(x=>x!=='ubicació pendent')?' Alguns càlculs no han respost; pots tornar-ho a provar.':'');
 }catch(e){calcStatus=e.name==='AbortError'?'Temps d’espera esgotat. Torna-ho a provar.':e.message||'No s’ha pogut contactar amb Geoapify.';}
 finally{calculating=false;save();if(dialog?.open)render();}
}
function downloadImage(file){
 const url=URL.createObjectURL(file),a=el('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function makePlanningImage(plan,privateAddresses,returnCanvas=false){
 return new Promise((resolve,reject)=>{
  try{
   const width=960,pad=44,cardW=width-pad*2,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas no disponible');
   const font=(size,bold=false)=> (bold?'700 ':'400 ')+size+'px Arial, sans-serif';
   const wrap=(value,max,size,bold)=>{ctx.font=font(size,bold);const words=String(value||'').split(/\s+/),lines=[];let line='';for(const word of words){
    const tryLine=line?line+' '+word:word;if(ctx.measureText(tryLine).width>max&&line){lines.push(line);line=word;}else line=tryLine;
    if(ctx.measureText(line).width>max){let part='';for(const c of line){if(part&&ctx.measureText(part+c).width>max){lines.push(part);part=c;}else part+=c;}line=part;}
   }if(line)lines.push(line);return lines.length?lines:[''];};
   const fitRoute=(value,max)=>{let label=String(value||'').replace(/\s+/g,' ').trim(),size=36;ctx.font=font(size,true);while(size>32&&ctx.measureText(label).width>max)ctx.font=font(--size,true);if(ctx.measureText(label).width>max){const chars=Array.from(label);while(chars.length&&ctx.measureText(chars.join('').trimEnd()+'…').width>max)chars.pop();label=chars.join('').trimEnd()+'…';}return {label,size};};
   const inner=cardW-64,pinSize=70;
   const blocks=plan.days.map(d=>{
    const personMax=Math.floor(inner*0.34),person=wrap(String(state.people[d.p]||'').toLocaleUpperCase('ca'),personMax-26,22,true);
    ctx.font=font(22,true);const chipW=person.some(Boolean)?Math.max(...person.map(l=>ctx.measureText(l).width))+26:0;
    const heading=wrap(dateLabel(d.date).toLocaleUpperCase('ca'),inner-chipW-18,30,true),headingH=Math.max(heading.length*36,person.length*30);
    const events=d.legs.map((l,i)=>{
     const label=String(l.r.venue||l.to||'').trim();
     const maps=label&&!/^(pavell[oó] pendent|sense pista|pendent|per confirmar|no informat)/i.test(label)?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(label):'';
     const space=maps?pinSize+14:0,route=fitRoute(publicRoute(l,i===0),inner-50-space),title=wrap(l.r.title+(l.mode==='spectator'?' · ESPECTADOR':l.mode==='coach'?' · ENTRENADOR':''),inner-48-space,21,false);
     const travel=wrap(travelLabel(l),inner-202,25,false);
     const origin=privateAddresses&&i===0?wrap('Adreça de sortida: '+(l.from||'Casa'),inner,24,false):[];
     const lead=Math.max(43+title.length*36,maps?pinSize:0),last=i===d.legs.length-1;
     const travelH=26+travel.length*31;
     const timeH=[l.depart,l.call,l.start,l.end,...(last?[d.returnLeg.arrival]:[])].some(v=>hhmm(v).includes(' '))?84:66;
     const eventGap=i>0?40:0,stop=l.stop;
     const stopTitle=stop?wrap((stop.kind==='home'?'PAS PER CASA':'PARADA')+' · '+stopPlace(stop,privateAddresses),inner-74,26,true):[];
     const stopDetails=stop?wrap(publicRoute(stop,false,true)+' · '+travelLabel(stop),inner-28,24,false):[];
     const stopTimes=stop?wrap('Arribada '+hhmm(stop.arrival)+' · Sortida '+hhmm(stop.leave)+' · '+(stop.free==null?'Pendent':stop.free<0?'Falten '+(-stop.free)+' min':stop.free+' min lliures'),inner-28,24,true):[];
     const stopH=stop?24+stopTitle.length*33+(stopDetails.length+stopTimes.length)*30+12:0;
     return {l,route,title,travel,origin,lead,maps,label,last,travelH,timeH,eventGap,stopTitle,stopDetails,stopTimes,stopH,h:14+eventGap+stopH+lead+origin.length*32+travelH+timeH+19};
    });
    const notices=[...(d.issues||[]),...(d.unknown?['Trajectes pendents: horari provisional.']:[])].flatMap(t=>wrap(t,inner-36,24,false));
    const r=d.returnLeg,retTravel=wrap(travelLabel(r),inner-202,25,false);
    const retAddress=privateAddresses?wrap(r.to||'Retorn a casa',inner-54,23,false):[];
    const returnH=26+retTravel.length*31+retAddress.length*29;
    const meal=d.lunch?{kind:'meal',label:'Hi ha temps per dinar',color:'#176e51'}:d.unknown?{kind:'clock',label:'Dinar pendent de calcular',color:'#516579'}:{kind:'sandwich',label:'Avui toca bocata al cotxe!',color:'#ad2836'};
    const h=57+headingH+events.reduce((sum,e)=>sum+e.h,0)+returnH+42+(notices.length?18+notices.length*31:0);
    return {d,events,notices,retTravel,retAddress,returnH,h,heading,person,meal,chipW,headingH};
   });
   const extra=plan.unassigned.length?52:0,total=150+extra+blocks.reduce((sum,b)=>sum+b.h+22,0)+72;
   if(total>14000)throw Error('Planning massa llarg per a una imatge.');
   canvas.width=width;canvas.height=total;const g=canvas.getContext('2d');
   const rect=(x,y,w,h,r,color)=>{g.fillStyle=color;g.beginPath();if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h);g.fill();};
   const text=(v,x,y,size,color,bold=false)=>{g.font=font(size,bold);g.fillStyle=color;g.textBaseline='top';g.fillText(String(v),x,y);};
   function pictogram(kind,x,y,size,color){
    g.save();g.translate(x,y);g.scale(size/24,size/24);g.strokeStyle=color;g.fillStyle=color;g.lineWidth=1.8;g.lineCap='round';g.lineJoin='round';
    const line=(...p)=>{g.beginPath();g.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.stroke();};
    const circle=(a,b,r)=>{g.beginPath();g.arc(a,b,r,0,Math.PI*2);g.stroke();};
    if(kind==='route'){circle(5,5,3);circle(19,19,3);g.beginPath();g.moveTo(8,5);g.lineTo(17,5);g.quadraticCurveTo(23,5,23,10);g.quadraticCurveTo(23,14,17,14);g.lineTo(7,14);g.quadraticCurveTo(1,14,1,18);g.quadraticCurveTo(1,20,7,20);g.lineTo(15,20);g.stroke();}
    if(kind==='car'){line(3,10,5,5,19,5,21,10,23,12,23,18,1,18,1,12,3,10,21,10);line(4,18,4,21,7,21,7,18);line(17,18,17,21,20,21,20,18);line(5,14,8,14);line(16,14,19,14);}
    if(kind==='home'){line(2,11,12,2,22,11);line(5,10,5,22,19,22,19,10);line(10,22,10,15,14,15,14,22);}
    if(kind==='meal'){circle(12,12,6);line(2,3,2,10,5,10,5,3);line(3.5,10,3.5,22);line(22,3,19,10,19,13,22,13,22,22);}
    if(kind==='sandwich'){g.beginPath();g.moveTo(2,10);g.quadraticCurveTo(2,3,12,3);g.quadraticCurveTo(22,3,22,10);g.lineTo(2,10);g.stroke();line(2,14,5,12,8,14,11,12,14,14,17,12,20,14,22,12);line(2,18,3,21,21,21,22,18,2,18);line(9,6,9,7);line(15,6,15,7);}
    if(kind==='clock'){circle(12,12,9);line(12,6,12,12,16,14);}
    if(kind==='pin'){circle(12,9,3);g.beginPath();g.moveTo(12,23);g.quadraticCurveTo(4,15,4,9);g.arc(12,9,8,Math.PI,0);g.quadraticCurveTo(20,15,12,23);g.stroke();}
    g.restore();
   }
   g.fillStyle='#09263b';g.fillRect(0,0,width,total);
   text('ZONA',pad,34,41,'#ffffff',true);g.font=font(41,true);text('OK',pad+g.measureText('ZONA').width,34,41,'#fbc252',true);
   text('Planning familiar',pad,93,30,'#d7e9f4',true);rect(width-pad-104,24,104,104,25,'#173b58');pictogram('route',width-pad-82,45,60,'#fbc252');
   const breaks=[],links=[];let y=150;if(plan.unassigned.length){text('⚠ '+plan.unassigned.length+' activitat(s) sense assignar',pad,y,24,'#fbc252',true);y+=extra;}
   const colors=['#24618c','#a13f6c','#895f13','#176e51'],chipColors=['#bad6ee','#fbe2ec','#ffedbe','#d5f0e5'],ink='#102e48',muted='#48566a',routeInk='#24618c',warning='#965a0b',x=pad+32;
   const time=(value,left,top,w,accent)=>{
    const [main,...qualifier]=hhmm(value).split(' ');
    const centered=(v,top,size,color,bold)=>{g.font=font(size,bold);text(v,left+(w-g.measureText(v).width)/2,top,size,color,bold);};
    centered(main,top,main==='Pendent'?24:32,ink,true);
    if(qualifier.length)centered(qualifier.join(' '),top+35,16,muted,false);
   };
   const travelRow=(kind,label,lines,top,col)=>{
    g.font=font(23,true);const labelW=g.measureText(label).width;
    g.font=font(25,false);const detailsW=Math.max(0,...lines.map(l=>g.measureText(l).width));
    const groupW=26+12+labelW+18+detailsW,left=x+Math.max(14,(inner-groupW)/2),detailsX=left+26+12+labelW+18;
    pictogram(kind,left,top+14,26,col);text(label,left+38,top+14,23,col,true);
    lines.forEach((l,i)=>text(l,detailsX,top+12+i*31,25,muted));
   };
   for(const b of blocks){
    const {d,events,notices,retTravel,retAddress,meal}=b,col=colors[d.p%colors.length],chip=chipColors[d.p%chipColors.length];
    rect(pad,y,cardW,b.h,24,'#e0e7ed');
    g.save();g.beginPath();if(g.roundRect)g.roundRect(pad,y,cardW,b.h,24);else g.rect(pad,y,cardW,b.h);g.clip();g.fillStyle=chip;g.fillRect(pad,y,cardW,b.headingH+32);g.restore();
    rect(pad,y,8,b.h,4,col);
    let at=y+19;
    if(b.chipW){const chipTop=at+(b.headingH-b.person.length*30)/2;rect(x,chipTop,b.chipW,b.person.length*30,11,col);b.person.forEach((l,i)=>text(l,x+13,chipTop+4+i*30,22,'#ffffff',true));}
    b.heading.forEach((l,i)=>{g.font=font(30,true);text(l,x+inner-g.measureText(l).width,at+(b.headingH-b.heading.length*36)/2+2+i*36,30,col,true);});
    at+=b.headingH+9;
    for(const e of events){
     const l=e.l;at+=e.eventGap/2;if(e.eventGap){g.fillStyle=col;g.fillRect(x,at,inner,4);}at+=14+e.eventGap/2;
     if(l.stop){
      rect(x,at,inner,e.stopH-12,12,chip);pictogram(l.stop.kind==='home'?'home':'pin',x+14,at+11,30,col);
      let sy=at+10;for(const line of e.stopTitle){text(line,x+54,sy,26,col,true);sy+=33;}
      for(const line of e.stopDetails){text(line,x+14,sy,24,ink);sy+=30;}
      for(const line of e.stopTimes){text(line,x+14,sy,24,l.stop.free==null?muted:l.stop.free<0?'#ad2836':'#176e51',true);sy+=30;}
      at+=e.stopH;
     }
     const eventTop=at;
     if(e.maps){
      const pinX=x+inner-pinSize;rect(pinX,at,pinSize,pinSize,16,'#c2d9ea');
      pictogram('pin',pinX+17,at+17,36,routeInk);
      links.push({x:pinX,y:at,w:pinSize,h:pinSize,url:e.maps,label:e.label});
     }
     pictogram('route',x,at+8,33,routeInk);
     text(e.route.label,x+48,at,e.route.size,ink,true);at+=43;
     for(const line of e.title){text(line,x+48,at+4,21,'#41576b',false);at+=36;}
     at=eventTop+e.lead;
     for(const line of e.origin){text(line,x,at,24,muted);at+=32;}
     rect(x,at,inner,e.travelH,14,'#cdd9e3');
     travelRow('car','ANADA',e.travel,at,col);
     at+=e.travelH;
     const cols=[['SORTIDA',l.depart],[attendanceLabel(l).toLocaleUpperCase('ca'),l.call],[l.r.kind==='training'?'ENTRENAMENT':'PARTIT',l.start],['SORTIDA',l.end]];
     if(e.last)cols.push(['ARRIBADA',d.returnLeg.arrival]);
     const gap=8,w=(inner-gap*(cols.length-1))/cols.length;
     cols.forEach(([label,value],i)=>{
      const left=x+i*(w+gap),accent=i===0||i===2||i===4;
      rect(left,at+7,w,e.timeH,12,accent?'#ffe2a1':'#cbd9e5');
      let size=17;g.font=font(size,true);
      while(size>14&&g.measureText(label).width>w-14)g.font=font(--size,true);
      text(label,left+(w-g.measureText(label).width)/2,at+13,size,muted,true);
      time(value,left,at+30,w,accent);
     });
     at+=e.timeH+19;
    }
    rect(x,at,inner,b.returnH,14,'#cdd9e3');
    travelRow('home','RETORN',retTravel,at,col);
    let ry=at+12+retTravel.length*31;
    for(const line of retAddress){g.font=font(23,false);text(line,x+(inner-g.measureText(line).width)/2,ry,23,muted);ry+=29;}
    at+=b.returnH;
    g.font=font(24,true);const mealX=x+inner-14-g.measureText(meal.label).width;
    if(meal.kind==='sandwich'){pictogram('sandwich',mealX-70,at+10,26,meal.color);pictogram('car',mealX-36,at+10,26,meal.color);}
    else pictogram(meal.kind,mealX-36,at+10,26,meal.color);
    text(meal.label,mealX,at+11,24,meal.color,true);
    at+=42;
    if(notices.length){at+=12;text('!',x+6,at,24,warning,true);for(const line of notices){text(line,x+36,at,24,warning);at+=31;}}
    y+=b.h+22;breaks.push(y);
   }
   text('Temps estimats · Geoapify / © OpenStreetMap contributors',pad,y+15,18,'#bcd2e2');
   if(returnCanvas){canvas.zplBreaks=breaks;canvas.zplLinks=links;resolve(canvas);return;}
   canvas.toBlob(b=>b?resolve(b):reject(Error('Imatge no disponible')),'image/png');
  }catch(e){reject(e);}
 });
}

// Create a local A4 PDF from the same visual plan. No third-party PDF service.
async function makePlanningPDF(plan,privateAddresses){
 const canvas=await makePlanningImage(plan,privateAddresses,true),pw=595.28,ph=841.89,margin=24,usableW=pw-2*margin,scale=usableW/canvas.width,maxHeight=Math.floor((ph-2*margin)/scale);
 const bounds=canvas.zplBreaks||[],pages=[];
 let start=0;
 while(start<canvas.height){
  const limit=Math.min(start+maxHeight,canvas.height);
  const fitting=bounds.filter(b=>b>start+250&&b<=limit-40);
  const end=limit===canvas.height?limit:(fitting.length?fitting.at(-1):limit);
  const part=document.createElement('canvas');part.width=canvas.width;part.height=end-start;const g=part.getContext('2d');if(!g)throw Error('Canvas no disponible');
  g.drawImage(canvas,0,start,canvas.width,part.height,0,0,part.width,part.height);
  const image=await new Promise((resolve,reject)=>part.toBlob(b=>b?resolve(b):reject(Error('PDF no disponible')),'image/jpeg',0.94));
  const links=(canvas.zplLinks||[]).filter(p=>p.y<end&&p.y+p.h>start).map(p=>({...p,top:Math.max(p.y,start)-start,bottom:Math.min(p.y+p.h,end)-start}));
  pages.push({width:part.width,height:part.height,jpeg:new Uint8Array(await image.arrayBuffer()),links});start=end;
 }
 // Minimal PDF 1.4 writer: JPEG XObjects, page tree and byte-accurate xref.
 const chunks=[],offsets=[0],encoder=new TextEncoder();let length=0;
 const bytes=v=>typeof v==='string'?encoder.encode(v):v;
 const append=v=>{const b=bytes(v);chunks.push(b);length+=b.length;};
 const obj=(n,body)=>{offsets[n]=length;append(n+' 0 obj\n');for(const v of body)append(v);append('\nendobj\n');};
 append('%PDF-1.4\n%');append(new Uint8Array([0xe2,0xe3,0xcf,0xd3]));append('\n');
 obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);obj(2,['<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>']);
 let nextObject=3+3*pages.length;
 const pdfString=s=>String(s).replace(/[\\()]/g,ch=>'\\'+ch);
 pages.forEach((p,i)=>{
  const page=3+i*3,image=page+1,content=page+2,drawH=(p.height*scale).toFixed(3);
  const annotations=p.links.map(()=>nextObject++);
  obj(page,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 '+image+' 0 R >> >> /Contents '+content+' 0 R'+(annotations.length?' /Annots ['+annotations.map(n=>n+' 0 R').join(' ')+']':'')+' >>']);
  p.links.forEach((l,j)=>{
   const bounds=[margin+l.x*scale,ph-margin-l.bottom*scale,margin+(l.x+l.w)*scale,ph-margin-l.top*scale].map(n=>n.toFixed(3));
   obj(annotations[j],['<< /Type /Annot /Subtype /Link /Rect ['+bounds.join(' ')+'] /Border [0 0 0] /A << /S /URI /URI ('+pdfString(l.url)+') >> >>']);
  });
  obj(image,['<< /Type /XObject /Subtype /Image /Width '+p.width+' /Height '+p.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+p.jpeg.length+' >>\nstream\n',p.jpeg,'\nendstream']);
  const draw='q\n'+usableW.toFixed(3)+' 0 0 '+drawH+' '+margin+' '+(ph-margin-Number(drawH)).toFixed(3)+' cm\n/Im0 Do\nQ\n';
  obj(content,['<< /Length '+bytes(draw).length+' >>\nstream\n',draw,'endstream']);
 });
 const xref=length;append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new File(chunks,'ZonaOK-Planning-'+weekKey()+'.pdf',{type:'application/pdf'});
}

function init(){
 ensure();
 const count=document.getElementById('home-count');
 if(count){
  const syncCount=()=>{const digits=count.textContent.match(/\d+/)?.[0]||'0';count.dataset.count=digits;count.setAttribute('aria-label',digits+' partits');count.title=digits+' partits';};
  syncCount();new MutationObserver(syncCount).observe(count,{childList:true,characterData:true,subtree:true});
 }dialog.addEventListener('close',()=>{if(imageURL){URL.revokeObjectURL(imageURL);imageURL='';}});
 document.getElementById('zok-planning-open')?.addEventListener('click',()=>open('plan'));
 document.getElementById('zok-planning-prefs')?.addEventListener('click',()=>open('prefs'));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();