/* ZonaOK encrypted, opt-in multi-device profile. No publisher, recovery-backup,
   push, provisioning or app-admin credentials are ever included in sync data. */
(()=>{
'use strict';
const root=globalThis, API='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/profile-sync';
const SCHEMA='zonaok-profile-document-v1', ORIGIN_KEY='["meta","origin"]', te=new TextEncoder(),td=new TextDecoder('utf-8',{fatal:true});
const crypto=root.crypto,hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''),rand=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const fromHex=h=>Uint8Array.from(h.match(/../g),x=>parseInt(x,16));
const b64=b=>{let s='';b=new Uint8Array(b);for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',te.encode(s)));
const verifier=(p,kind,id,s)=>sha('ZonaOK profile v1:'+p+':'+kind+':'+id+':'+s);
const proof=(p,kind,id,s)=>sha('ZonaOK profile proof v1:'+p+':'+kind+':'+id+':'+s);
const derive=async(p,kind,id,s)=>fromHex(await sha('ZonaOK profile secret v1:'+p+':'+kind+':'+id+':'+s));
const key=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
async function seal(raw,aad,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return {iv:b64(iv),ciphertext:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(aad)},await key(raw),te.encode(JSON.stringify(value))))};
}
async function unseal(raw,aad,p){
 return JSON.parse(td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(p.iv),additionalData:te.encode(aad)},await key(raw),un64(p.ciphertext))));
}
const rsa={name:'RSA-OAEP',hash:'SHA-256'};
async function rsaPair(){const p=await crypto.subtle.generateKey({...rsa,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']);return {pub:b64(await crypto.subtle.exportKey('spki',p.publicKey)),priv:b64(await crypto.subtle.exportKey('pkcs8',p.privateKey))};}
async function wrap(pub,raw){return b64(await crypto.subtle.encrypt({name:'RSA-OAEP'},await crypto.subtle.importKey('spki',un64(pub),rsa,false,['encrypt']),raw));}
async function unwrap(priv,w){return new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},await crypto.subtle.importKey('pkcs8',un64(priv),rsa,false,['decrypt']),un64(w)));}
const aad=(p,epoch)=>SCHEMA+':'+p+':'+epoch;
const record=v=>({v});
const tomb={deleted:true};
const stable=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const equal=(a,b)=>a===b||stable(a)===stable(b);
const own=(o,k)=>Object.hasOwn(o,k);
function merge(base,local,remote,resolutions={}){
 const merged=Object.create(null), conflicts=[];
 for(const k of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
  const b=base[k],l=own(local,k)?local[k]:(own(base,k)?tomb:undefined),r=remote[k];
  const lc=!equal(l,b);
  // The acknowledged base intentionally contains only live records. A
  // historical remote tombstone and an absent base therefore describe the
  // same state, not two competing edits. Otherwise selecting a previously
  // removed favourite is immediately undone by the next automatic sync.
  const rc=!equal(r,b)&&!(b===undefined&&r?.deleted===true);
  if(lc&&rc&&!equal(l,r)){
   if(!own(resolutions,k)){conflicts.push({key:k,local:l,remote:r});continue;}
   merged[k]=resolutions[k]==='remote'?r:l;
  }else if(lc)merged[k]=l;else merged[k]=r;
  if(merged[k]===undefined)delete merged[k];
 }
 return {merged,conflicts};
}
function live(doc){return Object.fromEntries(Object.entries(doc).filter(([,v])=>v&&!v.deleted));}
function personalData(doc){return Object.fromEntries(Object.entries(doc).filter(([k])=>k!==ORIGIN_KEY));}
function originOf(doc){return doc[ORIGIN_KEY]?.v||'';}
function resolveAutomatically(base,local,remote){const first=merge(base,local,remote),decisions=Object.fromEntries(first.conflicts.map(x=>[x.key,'remote']));return merge(base,local,remote,decisions).merged;}
function adoptOrMerge(session,local,remote,replace=false){const data=personalData(remote);return replace||session.adopt||originOf(remote)!==(session.originGeneration||'')?data:resolveAutomatically(session.base,local,data);}
let extendedAvailable=false;
const FAV='ZONAOK_FAVORITS_V1',PLAN='ZONAOK_PLANNING_PRIVATE_V1',NAV='ZONAOK_NAV_ORDER_V1',MENU='ZONAOK_PROFILE_ORDER_V1';
const PLAYERS=['zonaok.jugadors.preferences.v1','ZONAOK_HE_JUGADORS_FAVORITS_V1','ZONAOK_WS_JUGADORS_FAVORITS_V1'];
const favSets=['clubs','teams','categories','competitions','trainingTypes'];
const favMaps=['teamNames','clubLogoUrls','teamLogoUrls','clubColors','teamColors','teamLeagueIds','playerIds'];
const planFields=['people','origin','destination','call','duration','spectatorCall','spectatorDuration','spectatorMargin','spectatorDefaultsV2','coachCall','coachDuration','coachMargin','margin','lunch','homeMin','extra','stops','assign','routes','routeMeta','geo','geoOverride','saved'];
const encPath=(...a)=>JSON.stringify(a);
function getJSON(k){const raw=localStorage.getItem(k);return raw===null?null:JSON.parse(raw);}
function put(out,path,v){out[encPath(...path)]=record(v);}
function splitFav(out,v){
 if(!v)return;
 for(const f of favSets)for(const x of (Array.isArray(v[f])?v[f]:[]))if(typeof x==='string')put(out,['fav',f,x],true);
 for(const f of favMaps)for(const [k,x] of Object.entries(v[f]||{}))put(out,['fav',f,k],x);
 if(Array.isArray(v.programs))for(const x of v.programs)if(x&&typeof x==='object')put(out,['fav','programs',stable(x)],x);
}
function decodePath(k){const p=JSON.parse(k);if(!Array.isArray(p)||p.some(x=>typeof x!=='string'||x==='__proto__'||x==='constructor'||x==='prototype'))throw Error('Ruta de dades no vàlida.');return p;}
function validPath(k){
 const [group,field,id,...rest]=decodePath(k);if(rest.length)return false;
 return group==='fav'&&typeof id==='string'&&[...favSets,...favMaps,'programs'].includes(field) ||
 group==='plan'&&id===undefined&&planFields.includes(field) ||
 group==='order'&&id===undefined&&['nav','menu'].includes(field) ||
 group==='events'&&['friendlies','trainings'].includes(field)&&typeof id==='string'&&/^[a-zA-Z0-9-]{12,60}$/.test(id) ||
 group==='invites'&&field==='private'&&typeof id==='string'&&/^invite-[0-9a-f]{48}$/.test(id) ||
 group==='notes'&&field==='trainings'&&typeof id==='string'&&/^[a-zA-Z0-9-]{12,60}$/.test(id) ||
 group==='photos'&&field==='trainings'&&typeof id==='string'&&/^[a-zA-Z0-9-]{12,60}$/.test(id) ||
 group==='meta'&&field==='origin'&&id===undefined ||
 group==='players'&&['cat','esp','ws','teamPlayers'].includes(field)&&typeof id==='string';
}
function validateDoc(doc){
 if(!doc||doc.schema!==SCHEMA||!doc.data||typeof doc.data!=='object'||Array.isArray(doc.data)||Object.keys(doc.data).length>12000)throw Error('Perfil xifrat no vàlid.');
 for(const [k,v] of Object.entries(doc.data)){
  if(!validPath(k)||!v||typeof v!=='object'||!(Object.keys(v).length===1&&(own(v,'v')||v.deleted===true)))throw Error('Perfil xifrat no vàlid.');
  if(k===ORIGIN_KEY&&(!v.v||typeof v.v!=='string'||!/^[a-f0-9]{32}$/.test(v.v)))throw Error('Origen del perfil no vàlid.');
 }
 return doc.data;
}
async function snapshot(base={},allowMissing=false){
 if(!root.ZonaOKProfileEvents)throw Error('Espera que el registre privat estigui disponible.');
 const events=await root.ZonaOKProfileEvents.snapshot({includePhotos:extendedAvailable}),out=Object.create(null),missing=[];
 const absent=(predicate,message)=>{if(Object.keys(base).some(k=>predicate(decodePath(k)))){if(!allowMissing)throw Error(message);missing.push(predicate);}};
 const fav=getJSON(FAV),plan=getJSON(PLAN),nav=getJSON(NAV),menu=getJSON(MENU),players=PLAYERS.map(getJSON);
 // A missing whole store is not evidence that the user deleted its records.
 for(const [name,value] of [['fav',fav],['plan',plan]])if(value===null)absent(p=>p[0]===name,'Falten dades locals; recupera les dades que faltin abans de sincronitzar.');
 for(const [field,value] of [['nav',nav],['menu',menu]])if(value===null)absent(p=>p[0]==='order'&&p[1]===field,'Falta l’ordre local; recupera les dades que faltin.');
 splitFav(out,fav);
 for(const [idx,scope] of ['cat','esp','ws'].entries()){
  const v=players[idx];
  if(v===null)absent(p=>p[0]==='players'&&(p[1]===scope||(scope==='cat'&&p[1]==='teamPlayers')),'Falten els jugadors favorits locals; recupera les dades que faltin.');
  for(const id of (idx===0?v?.favorites:v)||[])if(typeof id==='string')put(out,['players',scope,id],true);
 }
 for(const [team,id] of Object.entries(players[0]?.teamPlayers||{}))if(typeof id==='string')put(out,['players','teamPlayers',team],id);
 if(plan)for(const f of planFields)if(own(plan,f))put(out,['plan',f],plan[f]);
 if(nav!==null)put(out,['order','nav'],nav);if(menu!==null)put(out,['order','menu'],menu);
 for(const kind of ['friendlies','trainings']){
  if(events[kind].raw===null)absent(p=>['events','notes'].includes(p[0])&&p[1]===kind,'Falta el registre privat local; recupera les dades que faltin.');
  for(const row of events[kind].rows){
   put(out,['events',kind,row.id],row);
   if(kind==='trainings'&&events[kind].notes?.[row.id])put(out,['notes',kind,row.id],events[kind].notes[row.id]);
  }
 }
 if(extendedAvailable)for(const [id,picture] of Object.entries(events.photos||{}))put(out,['photos','trainings',id],picture);
 if(events.invites?.raw===null)absent(p=>p[0]==='invites','Falten les invitacions privades locals; recupera les dades que faltin.');
 for(const row of events.invites?.rows||[])put(out,['invites','private',row.id],row);
 return {data:out,events,missing,original:{fav,plan,nav,menu,players}};
}
function assemble(s,doc,replace=false){
 const fav={...(s.original.fav||{})},plan={...(s.original.plan||{})},rows={friendlies:[],trainings:[]},notes=Object.create(null),photos=Object.create(null),invites=[],players=[{...(s.original.players[0]||{}),favorites:[],teamPlayers:Object.create(null)},[],[]],orders={nav:null,menu:null};
 for(const f of [...favSets,'programs'])fav[f]=[];
 for(const f of favMaps)fav[f]=Object.create(null);
 for(const f of planFields)delete plan[f];
 for(const [k,{v}] of Object.entries(live(doc))){
  const [g,f,id]=decodePath(k);
  if(g==='fav'){if(favSets.includes(f))fav[f].push(id);else if(f==='programs')fav[f].push(v);else fav[f][id]=v;}
  else if(g==='plan')plan[f]=v;else if(g==='order')orders[f]=v;
  else if(g==='events'){if(v?.id!==id)throw Error('ID privat no vàlid.');rows[f].push(v);}
  else if(g==='invites'){if(v?.id!==id)throw Error('Invitació no vàlida.');invites.push(v);}
  else if(g==='notes'){if(typeof v!=='string'||v.length>240)throw Error('Nota no vàlida.');notes[id]=v;}
  else if(g==='photos'){if(!v||typeof v!=='object')throw Error('Foto no vàlida.');photos[id]=v;}
  else if(g==='players'){if(f==='teamPlayers')players[0].teamPlayers[id]=v;else if(v===true)(f==='cat'?players[0].favorites:players[f==='esp'?1:2]).push(id);}
 }
 return {fav:s.original.fav===null&&!Object.keys(live(doc)).some(k=>decodePath(k)[0]==='fav')?null:fav,plan:s.original.plan===null&&!Object.keys(live(doc)).some(k=>decodePath(k)[0]==='plan')?null:plan,rows,orders,notes,photos,players,invites};
}
async function apply(s,doc,replace=false){
 const result=assemble(s,doc,replace),check=await snapshot();
 if(!equal(check.data,s.data))throw Error('Les dades locals han canviat. Torna a sincronitzar.');
 await root.ZonaOKProfileEvents.apply(s.events,result.rows,result.notes,result.invites,extendedAvailable?result.photos:null);
 for(const [k,v,before] of [[FAV,result.fav,s.original.fav],[PLAN,result.plan,s.original.plan],[NAV,result.orders.nav,s.original.nav],[MENU,result.orders.menu,s.original.menu],...PLAYERS.map((k,i)=>[k,result.players[i],s.original.players[i]])]){
  if(equal(v,before)||(before===null&&PLAYERS.includes(k)&&(Array.isArray(v)?v.length===0:!v.favorites.length&&!Object.keys(v.teamPlayers).length)))continue;
  if(v===null&&!replace&&k!==NAV&&k!==MENU)continue;
  if(!equal(getJSON(k),before))throw Error('Les preferències han canviat. Torna a sincronitzar.');
  if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));
 }
 root.dispatchEvent(new CustomEvent('zonaok:favorites-updated'));root.dispatchEvent(new Event('zonaok:jugadors-preferences'));
 root.dispatchEvent(new CustomEvent('zonaok:private-profile-updated'));
}
async function routeOnce(action,p,extra={},device){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
 let res,data;
 try{res=await fetch(API,{signal:controller.signal,method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json',...(device?{Authorization:'Bearer '+device.id+'.'+device.secret}:{})},body:JSON.stringify({action,profile:p,chunked:true,...extra})});data=await res.json().catch(()=>({}));}
 catch{const e=Error('No hi ha connexió amb el perfil. Les dades locals es mantenen.');e.code='network';throw e;}
 finally{clearTimeout(timer);}
 if(!res.ok||data.schema!=='zonaok-profile-sync-v1'){
  const messages={permission:'Accés no vàlid o dispositiu desvinculat.',not_enabled:'El servei encara no està activat.',conflict:'El perfil ha canviat. Torna-ho a provar.',upgrade_required:'Actualitza ZonaOK a tots els dispositius.',rate:'Massa intents seguits. Espera un minut i torna-ho a provar.',storage_unavailable:'El servidor no ha pogut llegir o desar el perfil. Les dades locals es mantenen.'};
  const e=Error(messages[data.error]||'No s’ha pogut confirmar la connexió (HTTP '+res.status+').');e.code=data.error;e.status=res.status;throw e;
 }if(action==='availability')extendedAvailable=data.chunked===true;return data;
}
async function route(action,p,extra={},device){
 // Only repeat reads that cannot create, revoke, overwrite or consume a code.
 // Do not retry quota/permission failures or uncertain writes automatically.
 try{return await routeOnce(action,p,extra,device);}catch(e){
  if(!['availability','read'].includes(action)||!(e.code==='network'||[502,503,504].includes(e.status)))throw e;
  await new Promise(resolve=>setTimeout(resolve,800));return routeOnce(action,p,extra,device);
 }
}
// Distinct local installation identity and last acknowledged base; never uploaded.
function idb(mode,value,field='state'){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('zonaok-profile-sync-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('local');req.onerror=()=>reject(Error('No es pot llegir el perfil local.'));
  req.onsuccess=()=>{const db=req.result,tx=db.transaction('local',mode==='read'?'readonly':'readwrite'),st=tx.objectStore('local'),r=mode==='read'?st.get(field):value===null?st.delete(field):st.put(value,field);tx.oncomplete=()=>{db.close();resolve(r.result||null)};tx.onerror=tx.onabort=()=>{db.close();reject(Error('No es pot desar el perfil local.'));};};
 });
}
async function identity(p,raw){
 const pair=await rsaPair(),id=rand(16),secret=rand(32),hash=await verifier(p,'device',id,secret);
 return {local:{id,secret,priv:pair.priv},wire:{id,hash,pub:pair.pub,wrap:await wrap(pair.pub,raw)}};
}
let status='';let lastConflicts=[],busy=null,listeners=new Set();
function note(s){status=s;for(const f of listeners)f();}
const serialized=fn=>{const task=(busy||Promise.resolve()).catch(()=>{}).then(()=>root.navigator?.locks?root.navigator.locks.request('zonaok-profile-sync-v1',fn):fn());busy=task;return task.finally(()=>{if(busy===task)busy=null;});};
async function create(){
 await route('availability','00000000000000000000000000000000');
 if(await idb('read'))throw Error('Aquest dispositiu ja està vinculat.');
 const initial=await snapshot(),p=rand(16),raw=crypto.getRandomValues(new Uint8Array(32)),device=await identity(p,raw),rec=await rsaPair(),secret=rand(32);
 const recoverRaw=await derive(p,'recovery','',secret);
 const recovery={hash:await verifier(p,'recovery','',await proof(p,'recovery','',secret)),pub:rec.pub,wrap:await wrap(rec.pub,raw),sealed:await seal(recoverRaw,'recovery:'+p,rec.priv)};
 // Store a pending record before network creation so an interrupted response cannot orphan this device.
 const recoveryCode='ZOK-R1.'+p+'.'+secret;
 const packet=await checkedPacket(raw,p,1,initial.data);
 const session={profile:p,device:device.local,base:initial.data,pending:true,recoveryCode,originGeneration:'',rev:0,epoch:1};
 await idb('write',session);
 const data=await route('create',p,{device:device.wire,recovery,packet});
 await idb('write',{...session,pending:false,rev:data.rev,epoch:data.epoch});
 note('Perfil privat creat.');return recoveryCode;
}
async function readProfile(s,conditional=false){
 const r=await route('read',s.profile,conditional&&s.rev?{ifRev:s.rev,ifEpoch:s.epoch}:{},s.device);
 if(r.unchanged===true){
  if(!conditional||r.rev!==s.rev||r.epoch!==s.epoch)throw Error('Resposta del perfil no vàlida.');
  return r;
 }
 const raw=await unwrap(s.device.priv,r.wrap),data=validateDoc(await unseal(raw,aad(s.profile,r.epoch),r.packet));
 return {...r,raw,data};
}
const checkedPacket=async(raw,p,epoch,data)=>{
 if(Object.keys(data).some(k=>k===ORIGIN_KEY||decodePath(k)[0]==='photos')){const cap=await route('availability','00000000000000000000000000000000');if(cap.chunked!==true)throw Error('El servei de fotos privades encara no està actualitzat. No s’ha modificat res.');}
 const packet=await seal(raw,aad(p,epoch),{schema:SCHEMA,data});
 if(packet.ciphertext.length>10000000)throw Error('El perfil supera el límit segur de fotos i dades. No s’ha modificat res.');
 return packet;
};
async function sync(_resolutions={},restoreMissing=true){
 const session=await idb('read');if(!session)return null;
 await route('availability','00000000000000000000000000000000');
 if(!extendedAvailable&&Object.keys(session.base).some(k=>decodePath(k)[0]==='photos'))throw Error('El servei de fotos està pendent. Les dades locals es mantenen.');
 const local=await snapshot(session.base,restoreMissing),input={...local.data};
 for(const [k,v] of Object.entries(session.base))if(!own(input,k)&&local.missing.some(pred=>pred(decodePath(k))))input[k]=v;
 // Fast path: unchanged local data and revision means no photo payload transfer.
 const conditional=!session.pending&&!session.adopt&&!local.missing.length&&equal(input,session.base);
 const remote=await readProfile(session,conditional);
 if(remote.unchanged){note((extendedAvailable?'Sincronitzat':'Dades sincronitzades · Fotos pendents')+' · '+new Date().toLocaleTimeString('ca-ES',{hour:'2-digit',minute:'2-digit'}));return {rev:remote.rev,epoch:remote.epoch,conflicts:[]};}
 const generation=originOf(remote.data),adopting=!!session.adopt||generation!==(session.originGeneration||'');
 const merged=adoptOrMerge(session,input,remote.data),document={...merged,...(generation?{[ORIGIN_KEY]:record(generation)}:{})};
 let savedRev=remote.rev;
 if(adopting){
  // The receiving device never writes its prior content to the shared profile.
  // Keep a device-only safety copy until the replacement has been confirmed.
  if(!session.adoptBackup){await idb('write',{at:Date.now(),data:local.data},'before-origin');await idb('write',{...session,adoptBackup:true});}
 }else if(!equal(document,remote.data)){
  savedRev=(await route('write',session.profile,{rev:remote.rev,epoch:remote.epoch,packet:await checkedPacket(remote.raw,session.profile,remote.epoch,document)},session.device)).rev;
 }
 if(adopting||!equal(live(merged),local.data))await apply(local,merged,adopting);
 const verified=await snapshot();
 if(!equal(verified.data,live(merged)))throw Error('La còpia encara no s’ha pogut verificar. Torna a sincronitzar.');
 const next={...session,pending:false,base:live(merged),originGeneration:generation,rev:savedRev,epoch:remote.epoch};
 delete next.adopt;delete next.adoptBackup;
 await idb('write',next);lastConflicts=[];
 note((extendedAvailable?'Sincronitzat':'Dades sincronitzades · Fotos pendents')+' · '+new Date().toLocaleTimeString('ca-ES',{hour:'2-digit',minute:'2-digit'}));return {rev:savedRev,epoch:remote.epoch,conflicts:[]};
}
async function publishOrigin(){
 const s=await idb('read');if(!s||s.pending||s.adopt)throw Error('Acaba de vincular el dispositiu primer.');
 const local=await snapshot(s.base,false),r=await readProfile(s),generation=rand(16);
 // One explicit action selects the authoritative installation for existing links.
 await idb('write',{at:Date.now(),data:personalData(r.data)},'before-origin');
 const doc={...local.data,[ORIGIN_KEY]:record(generation)},packet=await checkedPacket(r.raw,s.profile,r.epoch,doc);
 const saved=await route('write',s.profile,{rev:r.rev,epoch:r.epoch,packet},s.device);
 await idb('write',{...s,base:local.data,originGeneration:generation,rev:saved.rev,epoch:saved.epoch,pending:false});
 note('Dispositiu d’origen sincronitzat.');
}
async function invite(){
 const s=await idb('read');if(!s)throw Error('Crea un perfil primer.');
 // Finish uploading the origin's changes before issuing the temporary code.
 await sync();
 const confirmed=await idb('read'),r=await readProfile(confirmed,true);
 // The just-confirmed revision needs only its authenticated key wrap and
 // metadata. Do not fetch/decrypt all the photos a second time on mobile.
 if(r.rev!==confirmed.rev||r.epoch!==confirmed.epoch)throw Error('El perfil ha canviat. Torna-ho a provar.');
 const master=r.raw||await unwrap(confirmed.device.priv,r.wrap),id=rand(16),secret=rand(32),raw=await derive(confirmed.profile,'invite',id,secret);
 await route('invite',confirmed.profile,{rev:r.rev,epoch:r.epoch,invite:id,hash:await verifier(confirmed.profile,'invite',id,await proof(confirmed.profile,'invite',id,secret)),sealed:await seal(raw,'invite:'+confirmed.profile+':'+id,b64(master))},confirmed.device);
 return 'ZOK-I1.'+confirmed.profile+'.'+id+'.'+secret;
}
async function link(code){
 await route('availability','00000000000000000000000000000000');
 if(await idb('read'))throw Error('Aquest dispositiu ja està vinculat.');
 const c=String(code).trim(),i=/^ZOK-I1\.([a-f0-9]{32})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(c),r=/^ZOK-R1\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(c);
 if(!i&&!r)throw Error('Codi no vàlid.');
 const p=(i||r)[1],secret=i?i[3]:r[2],kind=i?'invite':'recover',fields={secret:await proof(p,i?'invite':'recovery',i?i[2]:'',secret),...(i?{invite:i[2]}:{})};
 const remote=await route(kind+'-read',p,fields);
 const raw=i?un64(await unseal(await derive(p,'invite',i[2],secret),'invite:'+p+':'+i[2],remote.sealed)):await unwrap(await unseal(await derive(p,'recovery','',secret),'recovery:'+p,remote.sealed),remote.wrap);
 const device=await identity(p,raw),session={profile:p,device:device.local,base:{},pending:true,adopt:true};
 await idb('write',session);
 await route(i?'join':'recover',p,{...fields,rev:remote.rev,epoch:remote.epoch,device:device.wire});
 // Persist the adoption flag through a failed download so retry is read-only.
 return sync();
}
async function revoke(target){
 const s=await idb('read'),r=await readProfile(s);
 if(!r.devices.some(d=>d.id===target))throw Error('Dispositiu no vàlid.');
 const raw=crypto.getRandomValues(new Uint8Array(32)),wraps={};
 for(const d of r.devices)if(d.id!==target)wraps[d.id]=await wrap(d.pub,raw);
 await route('revoke',s.profile,{rev:r.rev,epoch:r.epoch,target,wraps,recoveryWrap:await wrap(r.recoveryPub,raw),packet:await checkedPacket(raw,s.profile,r.epoch+1,r.data)},s.device);
 if(target===s.device.id){await idb('write',null);note('Dispositiu desvinculat. Es mantenen les seves dades locals.');}
 else note('Dispositiu desvinculat. La clau de xifratge s’ha renovat.');
}
async function rotateRecovery(){
 const s=await idb('read'),r=await readProfile(s),raw=crypto.getRandomValues(new Uint8Array(32)),pair=await rsaPair(),secret=rand(32),wraps={};
 for(const d of r.devices)wraps[d.id]=await wrap(d.pub,raw);
 const recoveryCode='ZOK-R1.'+s.profile+'.'+secret;
 const recovery={hash:await verifier(s.profile,'recovery','',await proof(s.profile,'recovery','',secret)),pub:pair.pub,wrap:await wrap(pair.pub,raw),sealed:await seal(await derive(s.profile,'recovery','',secret),'recovery:'+s.profile,pair.priv)};
 // Keep the new code even if the request is interrupted, and explicitly verify before displaying it as active.
 await idb('write',{...s,pendingRecovery:recoveryCode});
 await route('rotate-recovery',s.profile,{rev:r.rev,epoch:r.epoch,wraps,recovery,packet:await checkedPacket(raw,s.profile,r.epoch+1,r.data)},s.device);
 const confirmed={...s,recoveryCode};delete confirmed.pendingRecovery;await idb('write',confirmed);
 note('Clau de recuperació renovada. Desa la nova clau.');
}
const api={create:()=>serialized(create),sync:r=>serialized(()=>sync(r)),restoreMissing:()=>serialized(()=>sync({},true)),publishOrigin:()=>serialized(publishOrigin),invite:()=>serialized(invite),link:c=>serialized(()=>link(c)),revoke:t=>serialized(()=>revoke(t)),rotateRecovery:()=>serialized(rotateRecovery),local:async()=>{const s=await idb('read');return s?{pending:!!s.pending,recoveryCode:s.recoveryCode||'',pendingRecovery:s.pendingRecovery||''}:null;},devices:async()=>{const s=await idb('read');if(!s)return [];return (await readProfile(s,true)).devices.map(d=>({...d,current:d.id===s.device.id}));},dismissRecovery:()=>serialized(async()=>{const s=await idb('read');if(s){delete s.recoveryCode;await idb('write',s);}}),forgetLocal:()=>serialized(async()=>{await idb('write',null);note('Perfil desconnectat en aquest dispositiu.');}),availability:()=>route('availability','00000000000000000000000000000000'),status:()=>status,conflicts:()=>lastConflicts,listen:f=>{listeners.add(f);return()=>listeners.delete(f);}};
if(typeof module!=='undefined'&&module.exports){module.exports={merge,live,validateDoc,seal,unseal,rsaPair,wrap,unwrap,derive,verifier,proof,splitFav,assemble,stable,record,tomb,adoptOrMerge,personalData,originOf,resolveAutomatically};return;}
root.ZonaOKProfileSync=api;
const cssText='.zps-tabs{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:7px 0}.zps-tabs button{font-size:14px;min-height:44px}.zps-tabs button[aria-selected="true"]{border:1px solid #ffc76f;color:#ffc76f;background:#24394f;font-weight:800}.zps-panel{display:grid;gap:7px;padding:7px 0;font-size:14px;line-height:1.4}.zps-panel h3{margin:0;color:#ffca76;font-size:18px}.zps-panel p{margin:0}.zps-panel input,.zps-panel textarea{width:100%;font-size:16px;box-sizing:border-box;padding:8px;border-radius:7px}.zps-panel textarea{min-height:80px;overflow-wrap:anywhere;white-space:pre-wrap}.zps-panel button{min-height:42px;font-size:14px}.zps-panel section{border:1px solid #7092ac55;background:#1a3043;border-radius:8px;padding:10px;display:grid;gap:7px}.zps-row{display:flex;align-items:center;justify-content:space-between;gap:7px}.zps-row span{min-width:0;overflow-wrap:anywhere}.zps-status{color:#ffd18d;font-weight:700}.zps-conflict{overflow-wrap:anywhere}.zps-conflict pre{white-space:pre-wrap;font-size:14px;max-height:120px;overflow:auto;margin:2px 0}.zps-panel [hidden]{display:none!important}.zps-heading{display:flex;align-items:center;justify-content:space-between;gap:7px}.zps-panel .zps-more{color:#ffc76f;width:36px;height:36px;min-height:36px;flex:0 0 36px;padding:0;border:1px solid #668da9;border-radius:9px;font-size:23px;background:#1f425e}.zps-explain{font-size:14px;line-height:1.45;color:#d9e7f2}.zps-panel section .zps-heading h3{margin:0}';
function node(tag,text,cls){const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
function mount(panel){
 if(!document.getElementById('zps-style')){const st=node('style');st.id='zps-style';st.textContent=cssText;document.head.append(st);}
 panel.classList.add('zps-panel');let notice=node('p','Comprovant servei…','zps-status');notice.setAttribute('role','status');
 const button=(label,fn)=>{const b=node('button',label);b.type='button';b.onclick=async()=>{if(b.disabled)return;b.disabled=true;notice.textContent='Comprovant…';try{await fn();}catch(e){if(panel.isConnected)notice.textContent=e.message||'Operació no confirmada.';}finally{b.disabled=false;}};return b;};
 const heading=(title,explanation)=>{const head=node('div','','zps-heading'),h=node('h3',title),p=node('p',explanation,'zps-explain'),more=node('button','+','zps-more');
  head.append(h);if(explanation){p.hidden=true;more.type='button';more.setAttribute('aria-expanded','false');more.setAttribute('aria-label','Més informació: '+title);more.onclick=()=>{p.hidden=!p.hidden;more.textContent=p.hidden?'+':'−';more.setAttribute('aria-expanded',String(!p.hidden));};head.append(more);}
  return explanation?[head,p]:[head];};
 const block=(title,explanation)=>{const x=node('section');if(title)x.append(...heading(title,explanation));return x;};
 const showCode=(host,title,code,extra)=>{const box=block(title,extra),field=node('textarea');field.readOnly=true;field.value=code;field.setAttribute('aria-label',title);field.autocomplete='off';field.spellcheck=false;box.append(field,button('Copia el codi',async()=>{await navigator.clipboard.writeText(code);notice.textContent='Codi copiat.';}));host.append(box);return box;};
 async function draw(){
  if(!panel.isConnected)return;
  panel.replaceChildren(...heading('Perfil privat i dispositius','Sincronitza favorits, colors, ordre, planning, entrenaments, fotos i amistosos privats. El perfil es xifra al dispositiu; no és públic. Les claus de publicació no es comparteixen.'),notice);
  let local=await api.local().catch(()=>null);
  try{await api.availability();}catch{notice.textContent='El servei al núvol encara no està disponible. Les dades existents es mantenen al dispositiu.';return;}
  if(!panel.isConnected)return;
  notice.textContent=api.status()||(!extendedAvailable?'Fotos pendents d’activació.':'');
  if(local?.pending){
   try{await api.sync();local=await api.local();}catch(e){notice.textContent='Vinculació pendent';const box=block('Vinculació pendent','La còpia no s’ha pogut verificar encara. No s’ha enviat el contingut anterior al perfil.' );box.append(button('Torna-ho a comprovar',draw),button('Retira la vinculació local',async()=>{if(confirm('Conservar les dades locals i retirar només la vinculació pendent?')){await api.forgetLocal();await draw();}}));panel.append(box);return;}
  }
  if(!local){
   const start=block('El teu perfil','No necessites un compte. Desa la clau de recuperació en un lloc segur.');
   start.append(button('Crea el perfil privat',async()=>{await api.create();await draw();}));
   const connect=block('Vincula o recupera','Introdueix el codi de l’altre dispositiu. Es copia el perfil d’origen i les dades privades anteriors d’aquest dispositiu deixen de mostrar-se.'),input=node('textarea');input.placeholder='Enganxa el codi temporal o de recuperació';input.autocomplete='off';input.spellcheck=false;
   connect.append(input,button('Vincula el dispositiu',async()=>{if(!confirm('Vincular aquest dispositiu i substituir les seves dades privades per les del perfil d’origen?'))return;await api.link(input.value);input.value='';await draw();}));
   panel.append(start,connect);return;
  }
  if(local.pendingRecovery){const box=showCode(panel,'Clau pendent de verificar',local.pendingRecovery,'Si la connexió es va interrompre, conserva aquest codi i l’anterior fins que renovis i confirmis una nova clau.');}
  if(local.recoveryCode){const box=showCode(panel,'Clau de recuperació',local.recoveryCode,'Guarda-la fora de ZonaOK. Qui la tingui podrà recuperar el teu perfil. No la comparteixis.');box.append(button('Ja l’he guardada',async()=>{await api.dismissRecovery();await draw();}));}
  const actions=block('Sincronització','El dispositiu nou rep les dades del perfil d’origen. Els canvis posteriors es comparteixen automàticament; si coincideixen dues edicions, preval la versió ja sincronitzada.');
  actions.append(button('Sincronitza ara',async()=>{await api.sync();await draw();}),button('Vincula un altre dispositiu',async()=>{notice.textContent='Preparant codi de vinculació…';const code=await api.invite();notice.textContent='Codi preparat · vàlid durant 5 minuts.';const old=actions.querySelector('.zps-invite');old?.remove();const host=node('div','','zps-invite');actions.append(host);showCode(host,'Codi temporal · 5 min',code,'Obre ZonaOK a l’altre dispositiu i enganxa aquest codi. Caduca en 5 minuts i només es pot fer servir una vegada.');}));
  if(extendedAvailable)actions.append(button('Fes d’origen aquest dispositiu',async()=>{if(!confirm('Fer d’origen aquest dispositiu? Les seves dades i fotos substituiran les del perfil a la resta de dispositius vinculats.'))return;await api.publishOrigin();await draw();}));
  actions.append(button('Renova la clau de recuperació',async()=>{if(!confirm('La clau anterior deixarà de funcionar. Hauràs de guardar la nova.'))return;await api.rotateRecovery();await draw();}));
  panel.append(actions);
  const devices=block('Dispositius vinculats');panel.append(devices);
  try{
   for(const d of await api.devices()){
    const row=node('div','','zps-row'),name=d.current?'Aquest dispositiu':'Dispositiu · '+d.id.slice(0,6).toUpperCase();
    row.append(node('span',name+' · '+new Date(d.added).toLocaleDateString('ca-ES')));
    row.append(button(d.current?'Desvincula aquest':'Desvincula',async()=>{if(d.current&&local.recoveryCode)throw Error('Guarda la clau de recuperació abans de desvincular aquest dispositiu.');if(!confirm('Desvincular aquest dispositiu? Deixarà de rebre canvis nous; les còpies que ja tenia no s’esborren.'))return;await api.revoke(d.id);await draw();}));devices.append(row);
   }
  }catch(e){notice.textContent=e.message;devices.append(node('p','No s’han pogut comprovar els dispositius. No s’han esborrat dades locals.'));if(local.pending||e.status===401)devices.append(button('Desconnecta la vinculació local',async()=>{if(!confirm('Conservar les dades en aquest dispositiu i retirar només la vinculació?'))return;await api.forgetLocal();await draw();}));}
 }
 void draw().catch(e=>{notice.textContent=e.message||'No s’ha pogut obrir el perfil.';});
}
api.mount=mount;
let autoPending=false;
function auto(){
 if(autoPending||busy||document.hidden||document.querySelector('dialog[open]'))return;
 autoPending=true;
 void api.local().then(s=>{if(s&&!s.pending&&!lastConflicts.length)return api.sync();}).catch(e=>note(e.message||'Sincronització pendent.')).finally(()=>{autoPending=false;});
}
let editTimer;root.addEventListener('zonaok:private-profile-local-change',()=>{clearTimeout(editTimer);editTimer=setTimeout(auto,1000);});
root.addEventListener('focus',auto);root.addEventListener('online',auto);
root.addEventListener('pageshow',auto);document.addEventListener('visibilitychange',auto);
root.setInterval(auto,90000);

})();
