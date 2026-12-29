const origins=new Set(['https://carlesjfontanillas-beep.github.io','https://zonaok.github.io']);
const trainingsSchema='zonaok-entrenaments-v1';
const friendlySchema='zonaok-amistosos-v1';
const types=new Set(['Club o equip','Selecció catalana','Selecció espanyola','Selecció territorial','Tecnificació','Jornada 3x3','Altres entrenaments']);
const cats=new Set(['','Prebenjamí','Benjamí','Aleví','Infantil','Juvenil','Júnior','MiniFem','FEM 13','FEM 15','FEM 17','FEM 19','Veterans','Sènior']);
// Existing clients continue to read the scalar category field. Multi-category
// values are bounded, ordered combinations of the same original vocabulary.
function validTrainingCategory(value){
 if(typeof value!=='string'||value.length>100)return false;
 if(cats.has(value))return true;
 const selected=value.split(' · ');
 return selected.length>1&&selected.every(c=>c&&cats.has(c))&&selected.join(' · ')===Array.from(cats).filter(c=>c&&selected.includes(c)).join(' · ');
}
const cardColors=new Set(['default','blue','green','purple','rose','amber','slate']);
function options(input){
 const {cardColor,durationMinutes}=input;
 if(cardColor!==undefined&&!(typeof cardColor==='string'&&(cardColors.has(cardColor)||/^#[0-9a-f]{6}$/i.test(cardColor))))return null;
 if(durationMinutes!==undefined&&durationMinutes!==null&&
    (!Number.isInteger(durationMinutes)||durationMinutes<30||durationMinutes>720||durationMinutes%30!==0))return null;
 if(input.allDay===true&&durationMinutes!=null)return null;
 return {...(cardColor!==undefined?{cardColor:cardColor.toLowerCase()}:{}),...(durationMinutes!==undefined?{durationMinutes}:{})};
}
const keyRe=/^[A-Za-z0-9_-]{43}$/;
const idRe=/^[a-zA-Z0-9-]{12,60}$/;
const campusRe=/^campus-[a-f0-9-]{36}$/;
const normalize=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const headersFor=(origin)=>({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff',
 ...(origins.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'}:{})});
function reply(data,status,origin){return new Response(JSON.stringify(data),{status,headers:headersFor(origin)});}
function training(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const {id,type,date,time,category='',venue,allDay,campusId,campusName}=input;
 const campus=type==='Altres entrenaments'&&campusId!==undefined;
 if(Object.keys(input).some(k=>!['id','type','date','time','category','venue','allDay','cardColor','durationMinutes','campusId','campusName'].includes(k)))return null;
 const extra=options(input);if(!extra)return null;
 if(typeof id!=='string'||!idRe.test(id)||campusRe.test(id)||!types.has(type)||!validTrainingCategory(category))return null;
 if(campus&&(!campusRe.test(campusId)||typeof campusName!=='string'||campusName.length>100||!normalize(campusName)||/[<>\p{Cc}\p{Cf}]/u.test(campusName)||allDay===true))return null;
 if(!campus&&(campusId!==undefined||campusName!==undefined))return null;
 if(typeof date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(date))return null;
 const d=new Date(date+'T12:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return null;
 if(typeof time!=='string'||(allDay===true?time!=='':!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)))return null;
 if(allDay!==undefined&&typeof allDay!=='boolean')return null;
 if(typeof venue!=='string'||venue.length>160||/[<>\p{Cc}\p{Cf}]/u.test(venue)||!normalize(venue))return null;
 return {id,type,date,time,venue:venue.trim(),category,...(allDay===true?{allDay:true}:{}),...extra,...(campus?{campusId,campusName:campusName.trim()}: {})};
}
const matchPhases=new Set(['start','first','break','second','final']);
const matchEventKinds=new Set(['goal','foul','direct','penalty','yellow','blue','red','timeout']);
const publicStatGroups={homeScorers:['home',false],awayScorers:['away',false],homeKeepers:['home',true],awayKeepers:['away',true]};
const publicPlayerId=id=>typeof id==='string'&&/^[1-9][0-9]{0,15}$/.test(id);
const shape=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>fields.includes(k));
function publicDetail(d,match){
 if(!shape(d,['revision','events','stats','winner'])||!Number.isSafeInteger(d.revision)||d.revision<1||d.revision>1000000||!Array.isArray(d.events)||d.events.length>400)return null;
 const events=[];
 for(const e of d.events){
   const minute=e?.minute;
   if(minute!==null&&(!Number.isInteger(minute)||minute<0||minute>199))return null;
   if(matchPhases.has(e?.kind)){
     if(!shape(e,['team','kind','minute','at'])||e.team!==null||minute===null||!Number.isSafeInteger(e.at)||e.at<0||e.at>Date.now()+300000)return null;
     events.push({team:null,kind:e.kind,minute,at:e.at});
   }else{
     if(!shape(e,['team','kind','minute','playerId'])||!['home','away'].includes(e.team)||!matchEventKinds.has(e.kind)||(e.playerId!==undefined&&!publicPlayerId(e.playerId)))return null;
     events.push({team:e.team,kind:e.kind,minute,...(e.playerId!==undefined?{playerId:e.playerId}:{})});
   }
 }
 const stats={};
 if(d.stats!==undefined){
   if(!shape(d.stats,Object.keys(publicStatGroups)))return null;
   for(const [key,items] of Object.entries(d.stats)){
     if(!Array.isArray(items)||items.length>20)return null;
     const [side,keeper]=publicStatGroups[key],limit=match[((side==='home')!==keeper?'home':'away')+'Score'],seen=new Set();let sum=0;
     for(const x of items){
       if(!shape(x,['playerId','goals'])||!publicPlayerId(x.playerId)||seen.has(x.playerId)||!Number.isInteger(x.goals)||x.goals<(keeper?0:1)||x.goals>99)return null;
       seen.add(x.playerId);sum+=x.goals;
     }
     if(items.length&&(limit===null||sum>limit))return null;
     if(items.length)stats[key]=items.map(x=>({playerId:x.playerId,goals:x.goals}));
   }
 }
 if(d.winner!==undefined&&(!['home','away'].includes(d.winner)||match.homeScore===null||match.homeScore!==match.awayScore))return null;
 if((events.length||Object.keys(stats).length||d.winner!==undefined)&&match.date+' '+match.time>tzNow())return null;
 return {revision:d.revision,events,...(Object.keys(stats).length?{stats}:{}),...(d.winner!==undefined?{winner:d.winner}:{})};
}
function friendly(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const {id,category,home,away,venue,date,time,homeScore,awayScore}=input;
 if(Object.keys(input).some(k=>!['id','category','home','away','venue','date','time','homeScore','awayScore','cardColor','durationMinutes','detail'].includes(k)))return null;
 const extra=options(input);if(!extra)return null;
 const label=(value,length,optional=false)=>typeof value==='string'&&value.length<=length&&!/[<>\p{Cc}\p{Cf}]/u.test(value)&&(optional||!!normalize(value));
 const side=t=>t&&typeof t==='object'&&!Array.isArray(t)&&Object.keys(t).length===3&&['HC','HE','WS'].includes(t.scope)&&label(t.name,120)&&label(t.category,100);
 const tkey=t=>[t.scope,normalize(t.category),normalize(t.name)].join('|');
 if(typeof id!=='string'||!idRe.test(id)||!label(category,100)||!side(home)||!side(away)||tkey(home)===tkey(away)||!label(venue,160,true))return null;
 if(typeof date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(date)||typeof time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))return null;
 const d=new Date(date+'T12:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return null;
 if(!(homeScore===null&&awayScore===null)&&![homeScore,awayScore].every(s=>Number.isInteger(s)&&s>=0&&s<=99))return null;
 if(homeScore!==null&&date+' '+time>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(new Date()))return null;
 const match={id,category,home:{name:home.name,category:home.category,scope:home.scope},
   away:{name:away.name,category:away.category,scope:away.scope},venue,date,time,homeScore,awayScore,...extra};
 if(Object.hasOwn(input,'detail')){const detail=publicDetail(input.detail,match);if(!detail)return null;match.detail=detail;}
 return match;
}
const signedToken=/^z1\.([A-Za-z0-9_-]{43})\.(\d{10})\.([A-Za-z0-9_-]{43})$/;
const enc=new TextEncoder();
const encode64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
const decode64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
async function importKey(secret){return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function authenticate(req,env){
 const secret=env.TRAINING_PUBLISH_KEY;
 const auth=req.headers.get('authorization')||'';
 if(typeof secret!=='string'||!keyRe.test(secret)||!auth.startsWith('Bearer '))return false;
 const supplied=auth.slice(7);
 const key=await importKey(secret);
 const m=signedToken.exec(supplied);
 if(m){
   if(Number(m[2])<=Math.floor(Date.now()/1000))return false;
   return await crypto.subtle.verify('HMAC',key,decode64(m[3]),enc.encode('ZonaOK organizer:v1:'+m[1]+'.'+m[2]))?{role:'creator',owner:m[1]}:false;
 }
 if(!keyRe.test(supplied))return false;
 const challenge=enc.encode('ZonaOK:public-training:v1');
 if(await crypto.subtle.verify('HMAC',key,await crypto.subtle.sign('HMAC',await importKey(supplied),challenge),challenge))return {role:'admin',owner:'admin',master:true};
 // A linked editor credential grants public administration only. It never
 // contains the master secret, and is bound to the approved app origin.
 if(!adminDeviceToken.test(supplied)||env.ADMIN_DEVICE_PAIRING!=='yes'||!origins.has(req.headers.get('origin')||'')||!env.TRAININGS)return false;
 try{
  const hash=await adminDeviceHash('credential',secret+':'+supplied);
  const rec=await env.TRAININGS.prepare('SELECT id FROM zonaok_admin_devices_v1 WHERE token_hash=? AND origin=? AND expires>?').bind(hash,req.headers.get('origin'),Math.floor(Date.now()/1000)).first();
  return rec?{role:'admin',owner:'admin',device:true,deviceId:rec.id}:false;
 }catch{return false;}
}
async function body(req,limit=2048){
 const reader=req.body?.getReader();if(!reader)return null;
 const chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();return null;}chunks.push(value);}
   const raw=new Uint8Array(total);let at=0;for(const c of chunks){raw.set(c,at);at+=c.length;}
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return null;}
}

// Encrypted device snapshots, deliberately separate from public D1 rows.
// The credential is a Worker secret scoped to Contents read/write of ZonaOK-Dades.
const backupRepo='carlesjfontanillas-beep/ZonaOK-Dades';
const backupSchema='zonaok-private-backup-v1';
const backupLimit=700000;
const backupHash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const backupPacket=p=>p&&Object.keys(p).length===3&&p.schema===backupSchema&&typeof p.iv==='string'&&/^[A-Za-z0-9+/]{16}$/.test(p.iv)&&typeof p.ciphertext==='string'&&p.ciphertext.length>=24&&p.ciphertext.length<=backupLimit&&p.ciphertext.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(p.ciphertext);

// Bound the cost of the unauthenticated device-registration surface.
// The existing D1 binding stores only expiring counters, not event contents.
async function privateBackupQuota(req,env){
 const db=env.TRAININGS;
 if(!db)return false;
 const now=Date.now(),minute=Math.floor(now/60000),day=Math.floor(now/86400000);
 const ip=req.headers.get('CF-Connecting-IP')||'unknown';
 const ipKey=await backupHash('ZonaOK quota v1:'+env.PRIVATE_BACKUP_GITHUB_TOKEN+':'+ip);
 await db.prepare('CREATE TABLE IF NOT EXISTS private_backup_quota (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL)').run();
 // The conditional update is atomic, including concurrent invocations.
 async function use(bucket,expires,limit){
   const result=await db.prepare('INSERT INTO private_backup_quota (bucket,expires,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,expires,limit).run();
   return result.meta?.changes>0;
 }
 if(!await use('ip:'+minute+':'+ipKey,(minute+2)*60000,30))return false;
 if(!await use('global:'+minute,(minute+2)*60000,120))return false;
 if(!await use('day:'+day,(day+2)*86400000,1500))return false;
 await db.prepare('DELETE FROM private_backup_quota WHERE expires<?').bind(now).run();
 return true;
}

async function privateBackup(req,env,origin,kind){
 const err=(error,status)=>reply({error},status,origin);
 if(!origins.has(origin))return err('origin',403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headersFor(origin)});
 if(!['GET','POST'].includes(req.method))return err('method',405);
 const m=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization')||'');
 if(!m)return err('permission',401);
 const token=String(env.PRIVATE_BACKUP_GITHUB_TOKEN||'').trim();
 if(!token)return err('backup_not_configured',503);
 if(!/^github_pat_[A-Za-z0-9_]+$/.test(token))return err('backup_token_format',503);
 let stage='quota';
 try{
   if(!await privateBackupQuota(req,env))return err('backup_rate_limited',429);
   stage='device_hash';
   const device=await backupHash('ZonaOK storage v1:'+m[1]);
   const path='private-event-backups/v1/'+device+'/'+kind+'.json';
   const url='https://api.github.com/repos/'+backupRepo+'/contents/'+path;
   const headers={'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'ZonaOK-private-backup'};
   const gh=(method,body)=>fetch(url,{method,headers:{...headers,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'manual',signal:AbortSignal.timeout(10000)});
   // Read first for both methods. A caller cannot supply a path or write another installation's file.
   stage='github_fetch';
   const get=await gh('GET');
   stage='github_response';
   if(get.status!==404&&!get.ok)return reply({error:'backup_github_read_failed',upstreamStatus:get.status},503,origin);
   const current=get.ok?await get.json():null;
   if(current&&(!/^[a-f0-9]{40}$/.test(current.sha)||current.encoding!=='base64'))return err('backup_github_response',503);
   if(req.method==='GET'){
     if(!current)return err('not_found',404);
     const packet=JSON.parse(atob(current.content.replace(/\s/g,'')));
     if(!backupPacket(packet))return err('backup_invalid',503);
     return reply({sha:current.sha,packet},200,origin);
   }
   if((req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('content_type',415);
   const reader=req.body?.getReader();if(!reader)return err('payload',400);
   const chunks=[];let total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>backupLimit+1024){await reader.cancel();return err('too_large',413);}chunks.push(value);}
   const raw=new Uint8Array(total);let at=0;for(const c of chunks){raw.set(c,at);at+=c.length;}
   let p;try{p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return err('payload',400);}
   if(!p||Object.keys(p).length!==2||!backupPacket(p.packet)||!(p.sha===null||typeof p.sha==='string'&&/^[a-f0-9]{40}$/.test(p.sha)))return err('payload',400);
   if(p.sha!==(current?.sha||null))return err('conflict',409);
   const data=JSON.stringify(p.packet);
   stage='github_write';
   const result=await gh('PUT',{message:'Update encrypted ZonaOK device backup',content:btoa(data),...(current?{sha:current.sha}:{})});
   if(result.status===409||result.status===422)return err('conflict',409);
   if(!result.ok)return reply({error:'backup_github_write_failed',upstreamStatus:result.status},503,origin);
   return reply({confirmed:true},200,origin);
 }catch(e){const msg=String(e?.message||'');const reason=/redirect/i.test(msg)?'redirect':/header/i.test(msg)?'header':/timeout|abort/i.test(msg)?'timeout':/network|fetch|connection/i.test(msg)?'network':/not supported|unsupported/i.test(msg)?'unsupported':/not defined/i.test(msg)?'not_defined':'other';return reply({error:'backup_'+stage+'_unavailable',reason},503,origin);}
}

const tournamentSchema='zonaok-torneigs-v1';
const tournamentId=/^[a-z0-9][a-z0-9-]{0,59}$/i;
const colorAlias=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/^(?:fc barcelona|bar|fcb)$/,'barca').replace(/^(?:club pati |cp )?sant celoni(?= |$)|^cpsc(?= |$)/,'sant celoni');
function tournamentColors(t,values){
 if(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length>600)return null;
 const keys=new Set([JSON.stringify([t.id,'','',''])]);
 for(const c of t.categories||[]){
  for(const name of [...Object.values(c.groups||{}).flatMap(g=>Array.isArray(g)?g:[]),...(c.fixtures||[]).flatMap(f=>[f.home,f.away])]){
   if(typeof name==='string'&&name.trim()&&!name.startsWith('@'))keys.add(JSON.stringify([t.id,c.id,'',colorAlias(name)]));
  }
  for(const f of c.fixtures||[])keys.add(JSON.stringify([t.id,c.id,f.id,'']));
 }
 const entries=Object.entries(values);
 if(entries.some(([key,val])=>!keys.has(key)||typeof val!=='string'||!/^#[0-9a-f]{6}$/i.test(val)))return null;
 return Object.fromEntries(entries.map(([k,v])=>[k,v.toLowerCase()]));
}
const tournamentDDL='CREATE TABLE IF NOT EXISTS public_tournaments (id TEXT PRIMARY KEY NOT NULL, owner TEXT NOT NULL, revision INTEGER NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL)';
const tzNow=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(new Date());
function tournament(x){
 const object=(q,keys)=>q&&typeof q==='object'&&!Array.isArray(q)&&Object.keys(q).every(k=>keys.includes(k));
 const text=(s,n,opt=false)=>typeof s==='string'&&s.length<=n&&!/[<>\p{Cc}\p{Cf}]/u.test(s)&&(opt||!!normalize(s));
 const day=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T12:00Z').toISOString().slice(0,10)===d;
 const goal=n=>Number.isInteger(n)&&n>=0&&n<=99;
 const ident=q=>typeof q==='string'&&tournamentId.test(q);
 const is3=x?.kind==='ok3x3',is4=x?.kind==='ok4x4',custom=is3||is4;
 if(!object(x,['id','name','location','categories','cardColors',...(custom?['kind']:[])])||!ident(x.id)||!text(x.name,120)||!text(x.location,160,true)||
    !Array.isArray(x.categories)||x.categories.length<1||x.categories.length>8)return null;
 let count=0;const cs=new Set();
 for(const c of x.categories){
   if(!object(c,['id','label','groups','ranks','points','fixtures',...(custom?['rosters']:[])])||!ident(c.id)||cs.has(c.id)||!text(c.label,80)||
      !object(c.groups,['A','B'])||!Array.isArray(c.fixtures)||(count+=c.fixtures.length)>100)return null;
   cs.add(c.id);
   const names=new Set();
   if(c.ranks!==undefined&&!object(c.ranks,['A','B']))return null;
   if(c.points!==undefined&&(!object(c.points,['win','draw','loss'])||!['win','draw','loss'].every(k=>goal(c.points[k])||(is4&&c.points[k]===null))))return null;
   for(const g of ['A','B']){
     const team=c.groups[g];if(!Array.isArray(team)||team.length>16)return null;
     for(const t of team){if(!text(t,120)||t.startsWith('@')||names.has(normalize(t)))return null;names.add(normalize(t));}
     const rank=c.ranks?.[g];if(rank!==undefined&&(!Array.isArray(rank)||rank.length>team.length||rank.some(t=>!team.includes(t))||new Set(rank).size!==rank.length))return null;
   }
   if(custom&&c.rosters!==undefined){
     const teams=[...c.groups.A,...c.groups.B],used=new Set();
     if(!object(c.rosters,teams)||Object.keys(c.rosters).length>32)return null;
     for(const [team,players] of Object.entries(c.rosters)){
       if(!teams.includes(team)||['__proto__','constructor','prototype'].includes(team)||
          !Array.isArray(players)||players.length>32)return null;
       for(const player of players){
         if(!object(player,['id','name','club','scope'])||typeof player.id!=='string'||
            !/^[0-9]{1,14}$/.test(player.id)||!text(player.name,120)||!text(player.club,150,true)||
            !['HC','HE','WS'].includes(player.scope))return null;
         const k=player.scope+'|'+player.id;
         if(used.has(k))return null;used.add(k);
       }
     }
   }
   const ids=new Map();
   for(const f of c.fixtures){
     if(!object(f,['id','phase','date','time','venue','home','away','homeScore','awayScore','winner','lockedSides'])||
        !ident(f.id)||ids.has(f.id)||!text(f.phase,80)||!day(f.date)||typeof f.time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(f.time)||!text(f.venue,160,true)||
        !text(f.home,130)||!text(f.away,130)||normalize(f.home)===normalize(f.away))return null;
     if(f.winner!==undefined&&!['','home','away'].includes(f.winner))return null;
     const scored=f.homeScore!=null||f.awayScore!=null;
     if(scored&&(!goal(f.homeScore)||!goal(f.awayScore)||f.date+' '+f.time>tzNow()))return null;
     if(f.lockedSides!==undefined&&(!scored||!object(f.lockedSides,['home','away'])||!text(f.lockedSides.home,120)||!text(f.lockedSides.away,120)))return null;
     ids.set(f.id,f);
   }
   const visited=new Set(),pending=new Set();
   const visit=id=>{
     if(visited.has(id))return true;
     if(!ids.has(id)||pending.has(id))return false;
     pending.add(id);
     const f=ids.get(id);
     for(const t of [f.home,f.away]){
       if(!t.startsWith('@')){if(!names.has(normalize(t)))return false;continue}
       const place=/^@([AB])([1-9]\d?)$/.exec(t);
       if(place){if(+place[2]>c.groups[place[1]].length)return false;continue}
       const dep=/^@(guany|perd):(.+)$/.exec(t);
       if(!dep||!visit(dep[2]))return false;
     }
     pending.delete(id);visited.add(id);return true;
   };
   if([...ids.keys()].some(id=>!visit(id)))return null;
 }
 if(x.cardColors!==undefined&&!tournamentColors(x,x.cardColors))return null;
 return count||is3?x:null;
}
const canonicalSchema='zonaok-torneigs-publics-v1';
const canonicalSeed='https://carlesjfontanillas-beep.github.io/ZonaOK/zonaok-torneigs-publics.json';
const canonicalDDL='CREATE TABLE IF NOT EXISTS canonical_tournaments (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL)';
const canonicalEnabled=env=>env.CANONICAL_TOURNAMENTS==='yes';
const cnObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const cnId=x=>typeof x==='string'&&tournamentId.test(x);
const cnRevision=x=>Number.isSafeInteger(x)&&x>=0&&x<1000000000;
const cnText=(x,max,empty=false)=>typeof x==='string'&&x.length<=max&&(empty||!!x.trim())&&!/[<>\p{Cc}\p{Cf}]/u.test(x);
const cnDate=x=>typeof x==='string'&&/^20\d\d-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
function cnUnique(rows,max){
 return Array.isArray(rows)&&rows.length<=max&&rows.every(r=>cnObject(r)&&cnId(r.id))&&new Set(rows.map(r=>r.id.toLowerCase())).size===rows.length;
}
function canonicalPacket(p,seed=false){
 if(!shape(p,['schema','revision','tournaments'])||p.schema!==canonicalSchema||!(seed?p.revision===undefined||p.revision===0:cnRevision(p.revision))||!cnUnique(p.tournaments,100)||!p.tournaments.length)return null;
 for(const t of p.tournaments){
  if(!cnRevision(t.revision)||(seed?t.revision!==0:t.revision>p.revision)||!cnText(t.name,180)||!cnObject(t.directory)||!cnText(t.directory.location,240)||!cnDate(t.directory.startDate)||!cnDate(t.directory.endDate)||t.directory.startDate>t.directory.endDate||!cnText(t.directory.dates,240)||!cnUnique(t.categories,40))return null;
  if(t.categories.some(c=>!cnUnique(c.fixtures,300)))return null;
  if(t.cardColors!==undefined&&!tournamentColors(t,t.cardColors))return null;
 }
 return {schema:canonicalSchema,revision:p.revision??0,tournaments:p.tournaments};
}
async function loadCanonical(db){
 try{
  const row=await db.prepare('SELECT revision,data FROM canonical_tournaments WHERE id=1').first();
  if(row){if(typeof row.data!=='string'||new TextEncoder().encode(row.data).length>600000)throw Error('canonical too large');const p=canonicalPacket(JSON.parse(row.data));if(!p||p.revision!==row.revision)throw Error('canonical corrupt');return p;}
 }catch(e){if(!/no such table: canonical_tournaments\b/i.test(String(e)))throw e;}
 const response=await fetch(canonicalSeed,{redirect:'error',signal:AbortSignal.timeout(6000)});
 if(!response.ok)throw Error('canonical seed unavailable');
 const limit=550000;
 if(Number(response.headers.get('content-length'))>limit||!response.body)throw Error('canonical seed too large');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let raw='',size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('canonical seed too large');raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
 finally{void reader.cancel().catch(()=>{});}
 const p=canonicalPacket(JSON.parse(raw),true);if(!p)throw Error('canonical seed invalid');
 return p;
}
function mergeCanonical(old,edit){
 if(!cnObject(edit)||edit.id!==old.id)return null;
 const next={...old,directory:{...old.directory}};
 for(const field of ['name','location']){
  if(Object.hasOwn(edit,field)){
   if(!cnText(edit[field],180))return null;
   next[field]=edit[field].trim();
   if(field==='location')next.directory.location=next[field];
  }
 }
 if(Object.hasOwn(edit,'directory')){
  if(!cnObject(edit.directory))return null;
  for(const field of ['startDate','endDate','dates','location']){
   if(!Object.hasOwn(edit.directory,field))continue;
   const val=edit.directory[field];
   if(!(field.endsWith('Date')?cnDate(val):cnText(val,240)))return null;
   next.directory[field]=val.trim();
   if(field.endsWith('Date')&&val!==old.directory[field])next[field]=val;
  }
 }
 if(next.directory.startDate>next.directory.endDate)return null;
 if(Object.hasOwn(edit,'categories')){
  if(!cnUnique(edit.categories,40))return null;
  const byCategory=new Map(old.categories.map(c=>[c.id,c]));
  const updates=new Map();
  for(const category of edit.categories){
   if(!byCategory.has(category.id)||!cnUnique(category.fixtures,300))return null;
   const base=byCategory.get(category.id),fixtures=new Map(base.fixtures.map(f=>[f.id,f]));
   for(const fixture of category.fixtures){
    const was=fixtures.get(fixture.id);if(!was)return null;
    const updated={...was};
    for(const field of ['date','time','venue']){
     if(!Object.hasOwn(fixture,field)||fixture[field]===was[field])continue;
     const val=fixture[field];
     if(!(field==='date'?cnDate(val):field==='time'?typeof val==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(val):cnText(val,180)))return null;
     updated[field]=val.trim();
     if(updated[field]!==was[field])updated.canonicalSchedule={...updated.canonicalSchedule,[field]:true};
    }
    fixtures.set(updated.id,updated);
   }
   updates.set(base.id,{...base,fixtures:[...fixtures.values()]});
  }
  next.categories=old.categories.map(c=>updates.get(c.id)||c);
 }
 return next;
}

const canonicalOwnerDDL='CREATE TABLE IF NOT EXISTS canonical_tournament_owners (id TEXT PRIMARY KEY NOT NULL, owner TEXT NOT NULL)';
async function canonicalOwner(db,id){
 try{return (await db.prepare('SELECT owner FROM canonical_tournament_owners WHERE id=?').bind(id).first())?.owner||'admin';}
 catch(e){if(/no such table: canonical_tournament_owners\b/i.test(String(e)))return 'admin';throw e;}
}
async function canEditProgramme(db,auth,id){return auth.role==='admin'||auth.role==='creator'&&await canonicalOwner(db,id)===auth.owner;}
const cnEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const cnGoal=n=>Number.isSafeInteger(n)&&n>=0&&n<=99;
const cnTime=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const cnFixtureKey=(t,c,f)=>{
 if(t==='vi-nadal-horta-2027'&&/^amistos-horta-[a-z0-9-]+$/.test(f))return f;
 let hash=2166136261;
 for(const ch of JSON.stringify([t,c,f]))hash=Math.imul(hash^ch.charCodeAt(0),16777619);
 return 'torneig-'+t.slice(0,30)+'-'+(hash>>>0).toString(36);
};
async function canonicalSharedMatches(db,old){
 const keys=old.categories.flatMap(c=>c.fixtures.map(f=>'friend:'+cnFixtureKey(old.id,c.id,f.id)));
 const protectedIds=new Set();
 try{
  for(let i=0;i<keys.length;i+=75){
   const part=keys.slice(i,i+75);
   const {results}=await db.prepare('SELECT id FROM public_trainings WHERE id IN ('+part.map(()=>'?').join(',')+')').bind(...part).all();
   for(const r of results)protectedIds.add(r.id);
  }
 }catch(e){if(!/no such table: public_trainings\b/i.test(String(e)))throw e;}
 return protectedIds;
}
function canonicalProtected(old,c,f,shared){
 // Once a fixture has kicked off or has a shared/official record, also protect
 // its identity and participants from a programme edit. Results stay in Acta.
 return f.resultSource!==undefined||f.homeScore!=null||f.awayScore!=null||!!f.lockedSides||!!f.winner||
  !!f.matchLog?.length||!!f.playerStats||!!f.lineups||
  (cnDate(f.date)&&cnTime(f.time)&&f.date+' '+f.time<=tzNow())||
  (old.id==='vi-nadal-horta-2027'&&(/^amistos-horta-/.test(f.id)||(old.officialResults?.rows||[]).some(r=>r.id===f.id)))||
  shared.has('friend:'+cnFixtureKey(old.id,c.id,f.id));
}
function validatedProgramme(old,edit,shared){
 if(!shape(edit,['id','name','location','directory','categories','cardColors'])||edit.id!==old.id||!cnText(edit.name,120)||!cnText(edit.location,160,true)||!cnUnique(edit.categories,40)||!edit.categories.length)return null;
 const oldCats=new Map(old.categories.map(c=>[c.id,c]));
 const updated=[];
 for(const category of edit.categories){
  const before=oldCats.get(category.id);
  if(!shape(category,['id','label','groups','points','ranks','rosters','fixtures'])||!cnText(category.label,80)||!shape(category.groups,['A','B'])||!cnUnique(category.fixtures,300))return null;
  const protectedFixtures=(before?.fixtures||[]).filter(f=>canonicalProtected(old,before,f,shared));
  const protectBracket=protectedFixtures.some(f=>[f.home,f.away].some(ref=>typeof ref==='string'&&ref.startsWith('@')));
  if(protectedFixtures.length&&before.label!==category.label)return null;
  if(protectBracket&&(!cnEqual(before.groups,category.groups)||!cnEqual(before.ranks,category.ranks)||!cnEqual(before.points,category.points)))return null;
  const names=new Set();
  for(const g of ['A','B']){
   const list=category.groups[g];
   if(!Array.isArray(list)||list.length>32)return null;
   for(const name of list){if(!cnText(name,120)||name.startsWith('@')||names.has(normalize(name)))return null;names.add(normalize(name));}
   if(category.ranks?.[g]!==undefined){
    const rank=category.ranks[g];if(!Array.isArray(rank)||rank.some(n=>!list.includes(n))||new Set(rank).size!==rank.length)return null;
   }
  }
  if(category.ranks!==undefined&&!shape(category.ranks,['A','B']))return null;
  const custom=old.kind==='ok3x3'||old.kind==='ok4x4';
  if(category.points!==undefined&&(!shape(category.points,['win','draw','loss'])||!['win','draw','loss'].every(k=>cnGoal(category.points[k])||old.kind==='ok4x4'&&category.points[k]===null)))return null;
  if(category.rosters!==undefined){
   if(!custom||!cnObject(category.rosters)||Object.keys(category.rosters).length>64)return null;
   const teams=[...category.groups.A,...category.groups.B],used=new Set();
   for(const [name,players] of Object.entries(category.rosters)){
    if(!teams.includes(name)||['__proto__','constructor','prototype'].includes(name)||!Array.isArray(players)||players.length>32)return null;
    for(const player of players){
     if(!shape(player,['id','name','club','scope'])||typeof player.id!=='string'||!/^\d{1,14}$/.test(player.id)||!cnText(player.name,120)||!cnText(player.club,150,true)||!['HC','HE','WS'].includes(player.scope))return null;
     const key=player.scope+'|'+player.id;if(used.has(key))return null;used.add(key);
    }
   }
  }
  const oldFixtures=new Map((before?.fixtures||[]).map(f=>[f.id,f]));
  const fixtures=new Map();
  for(const fixture of category.fixtures){
   if(!shape(fixture,['id','phase','date','time','venue','home','away']))return null;
   const was=oldFixtures.get(fixture.id),next={...(was||{}),id:fixture.id};
   for(const field of ['phase','date','time','venue','home','away']){
    if(!Object.hasOwn(fixture,field))return null;
    const value=fixture[field];
    // Tolerate an unchanged archived placeholder, never fabricate a value.
    if(was&&value===was[field])continue;
    if(!(field==='date'?cnDate(value):field==='time'?cnTime(value):cnText(value,field==='phase'?80:180,field==='venue')))return null;
    if(was&&canonicalProtected(old,before,was,shared)&&['phase','home','away'].includes(field))return null;
    next[field]=value;
    if(was&&['date','time','venue'].includes(field))next.canonicalSchedule={...next.canonicalSchedule,[field]:true};
   }
   if((next.home&&next.away)&&normalize(next.home)===normalize(next.away))return null;
   fixtures.set(next.id,next);
  }
  if(protectedFixtures.some(f=>!fixtures.has(f.id)))return null;
  // Do not change any already-published identity by renaming it implicitly.
  // Deleted unplayed fixtures are allowed, but no dangling or circular references.
  const visited=new Set(),pending=new Set();
  const visit=id=>{
   if(visited.has(id))return true;if(!fixtures.has(id)||pending.has(id))return false;
   pending.add(id);const f=fixtures.get(id),was=oldFixtures.get(id);
   for(const ref of [f.home,f.away]){
    if(typeof ref!=='string'||!ref){if(was&&(ref===was.home||ref===was.away))continue;return false;}
    if(!ref.startsWith('@')){
     if(!names.has(normalize(ref))&&!(was&&[was.home,was.away].includes(ref)&&cnEqual(category.groups,before.groups)))return false;continue;
    }
    const place=/^@([AB])([1-9]\d?)$/.exec(ref);
    if(place){if(+place[2]>category.groups[place[1]].length&&!(was&&[was.home,was.away].includes(ref)&&cnEqual(category.groups,before.groups)))return false;continue;}
    const dep=/^@(guany|perd):(.+)$/.exec(ref);if(!dep||!visit(dep[2]))return false;
   }
   pending.delete(id);visited.add(id);return true;
  };
  if([...fixtures.keys()].some(id=>!visit(id)))return null;
  const result={...before,id:category.id,label:category.label,groups:category.groups,fixtures:[...fixtures.values()]};
  for(const field of ['points','ranks','rosters']){if(Object.hasOwn(category,field))result[field]=category[field];else delete result[field];}
  updated.push(result);
 }
 // An existing category with an official context or already-linked fixtures
 // cannot silently disappear (stable favourite and match IDs).
 for(const c of old.categories)if(!updated.some(x=>x.id===c.id)&&(c.qualifierSlots!==undefined||c.fixtures.some(f=>canonicalProtected(old,c,f,shared))))return null;
 const next={...old,name:edit.name.trim(),location:edit.location.trim(),categories:updated,directory:{...old.directory,...(edit.location!==old.location?{location:edit.location.trim()||'Ubicació per confirmar'}:{})},canonicalProgramme:true};
 const dates=updated.flatMap(c=>c.fixtures.map(f=>f.date)).filter(cnDate).sort();
 if(dates.length){
  // Official date ranges seed the tournament; only widen if a newly scheduled
  // match falls outside them. Explicit published-date editing remains separate.
  const start=[old.directory.startDate,dates[0]].sort()[0],end=[old.directory.endDate,dates.at(-1)].sort().at(-1);
  if(start!==old.directory.startDate||end!==old.directory.endDate){
   const fmt=new Intl.DateTimeFormat('ca-ES',{dateStyle:'long',timeZone:'UTC'}),day=x=>fmt.format(new Date(x+'T00:00:00Z'));
   next.directory={...next.directory,startDate:start,endDate:end,dates:start===end?day(start):day(start)+' – '+day(end)};
   next.startDate=start;next.endDate=end;
  }
  if(next.directory.pending||next.directory.example||next.programPending||next.isExample){next.directory.pending=false;next.directory.example=false;next.programPending=false;next.isExample=false;}
 }
 if(edit.directory!==undefined){
  if(!shape(edit.directory,['startDate','endDate','dates'])||!cnDate(edit.directory.startDate)||!cnDate(edit.directory.endDate)||!cnText(edit.directory.dates,240)||edit.directory.startDate>edit.directory.endDate||dates.some(d=>d<edit.directory.startDate||d>edit.directory.endDate))return null;
  next.directory={...next.directory,...edit.directory};
  if(edit.directory.startDate!==old.directory.startDate)next.startDate=edit.directory.startDate;
  if(edit.directory.endDate!==old.directory.endDate)next.endDate=edit.directory.endDate;
 }
 const colors=tournamentColors(next,edit.cardColors??old.cardColors??{});
 if(!colors)return null;
 if(Object.hasOwn(edit,'cardColors')||Object.hasOwn(old,'cardColors'))next.cardColors=colors;
 return next;
}
async function saveCanonicalProgramme(db,p,initial,auth){
 const old=initial.tournaments.find(t=>t.id===p.id);if(!old)return {error:'not_found',status:404};
 if(!await canEditProgramme(db,auth,p.id))return {error:'permission',status:403};
 if(old.revision!==p.revision)return {error:'conflict',status:409};
 const updated=validatedProgramme(old,p.tournament,await canonicalSharedMatches(db,old));
 if(!updated)return {error:'invalid_programme',status:400};
 updated.revision++;
 const changed={...initial,revision:initial.revision+1,tournaments:initial.tournaments.map(t=>t.id===updated.id?updated:t)};
 return persistCanonical(db,initial,changed,updated,'save-canonical-programme');
}
async function saveCanonical(db,p,initial){
 const base=initial.tournaments.find(t=>t.id===p.id);if(!base)return {error:'not_found',status:404};
 if(base.revision!==p.revision)return {error:'conflict',status:409};
 const updated=mergeCanonical(base,p.tournament);if(!updated)return {error:'invalid_tournament',status:400};
 updated.revision++;
 const changed={...initial,revision:initial.revision+1,tournaments:initial.tournaments.map(t=>t.id===updated.id?updated:t)};
 return persistCanonical(db,initial,changed,updated,'save-canonical');
}
async function saveCanonicalColors(db,p,initial){
 const base=initial.tournaments.find(t=>t.id===p.id);if(!base)return {error:'not_found',status:404};
 if(base.revision!==p.revision)return {error:'conflict',status:409};
 const cardColors=tournamentColors(base,p.colors);if(!cardColors)return {error:'invalid_colors',status:400};
 const updated={...base,cardColors,revision:base.revision+1};
 const changed={...initial,revision:initial.revision+1,tournaments:initial.tournaments.map(t=>t.id===updated.id?updated:t)};
 return persistCanonical(db,initial,changed,updated,'save-canonical-colors');
}
async function createCanonical(db,p,initial,auth=null,programme=false){
 const t=tournament(p.tournament);if(!t||programme&&t.id!==t.id.toLowerCase())return {error:'invalid_tournament',status:400};
 if(initial.tournaments.some(x=>x.id.toLowerCase()===t.id.toLowerCase()))return {error:'conflict',status:409};
 // Refuse to shadow a previously shared legacy tournament. The legacy store remains untouched.
 try{if(await db.prepare('SELECT id FROM public_tournaments WHERE lower(id)=lower(?)').bind(t.id).first())return {error:'conflict',status:409};}
 catch(e){if(!/no such table: public_tournaments\b/i.test(String(e)))throw e;}
 const dates=t.categories.flatMap(c=>c.fixtures.map(f=>f.date)).sort();
 if(!dates.length)return {error:'schedule_required',status:400};
 const startDate=dates[0],endDate=dates.at(-1),loc=t.location.trim()||'Ubicació per confirmar';
 const fmt=new Intl.DateTimeFormat('ca-ES',{dateStyle:'long',timeZone:'UTC'}), day=x=>fmt.format(new Date(x+'T00:00:00Z'));
 const directory={dates:startDate===endDate?day(startDate):day(startDate)+' – '+day(endDate),startDate,endDate,location:loc};
 const created={...t,directory,revision:1,...(programme?{canonicalProgramme:true}:{})};
 const changed={...initial,revision:initial.revision+1,tournaments:[...initial.tournaments,created]};
 return persistCanonical(db,initial,changed,created,programme?'publish-programme':'create-canonical',auth?.role==='creator'?auth.owner:null);
}
async function persistCanonical(db,initial,changed,updated,action,owner=null){
 if(!canonicalPacket(changed))return {error:'invalid_tournament',status:400};
 const data=JSON.stringify(changed);if(new TextEncoder().encode(data).length>600000)return {error:'too_large',status:413};
 await db.prepare(canonicalDDL).run();
 const update=initial.revision===0?
  db.prepare('INSERT INTO canonical_tournaments(id,revision,data) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING RETURNING revision').bind(changed.revision,data):
  db.prepare('UPDATE canonical_tournaments SET revision=?,data=? WHERE id=1 AND revision=? RETURNING revision').bind(changed.revision,data,initial.revision);
 let row;
 if(owner){
  await db.prepare(canonicalOwnerDDL).run();
  const results=await db.batch([update,db.prepare('INSERT INTO canonical_tournament_owners(id,owner) SELECT ?,? WHERE changes()=1').bind(updated.id,owner)]);
  row=results[0]?.results?.[0];
 }else row=await update.first();
 return row?{confirmed:true,action,id:updated.id,revision:updated.revision}: {error:'conflict',status:409};
}
async function tournamentRoute(req,env,origin,url){
 const err=(error,status)=>reply({error},status,origin),ok=d=>reply(d,200,origin);
 const db=env.TRAININGS;
 if(req.method==='OPTIONS')return origins.has(origin)?new Response(null,{status:204,headers:headersFor(origin)}):err('origin',403);
 if(!['GET','POST'].includes(req.method))return err('method',405);
 if(!db)return err('storage',503);
 try{
  if(req.method==='GET'){
    if(url.search==='?catalogue=1')return ok(await loadCanonical(db));
    const wanted=url.searchParams.get('id');
    if([...url.searchParams.keys()].some(k=>k!=='id')||url.searchParams.getAll('id').length>1||(wanted!==null&&!tournamentId.test(wanted)))return err('query',400);
    try{
      if(wanted!==null){
        const row=await db.prepare('SELECT data,revision FROM public_tournaments WHERE id=?').bind(wanted).first();
        return row?ok({schema:tournamentSchema,tournament:JSON.parse(row.data),revision:row.revision}):err('not_found',404);
      }
      const {results}=await db.prepare("SELECT id,revision,json_extract(data,'$.name') AS name,json_extract(data,'$.location') AS location,json_extract(data,'$.kind') AS kind FROM public_tournaments ORDER BY updated DESC,id LIMIT 200").all();
      return ok({schema:tournamentSchema,capabilities:{ok3x3:true,canonicalProgramme:canonicalEnabled(env)},rows:results.map(({kind,...row})=>kind==='ok3x3'?{...row,kind}:row)});
    }catch(e){if(!/no such table: public_tournaments\b/i.test(String(e)))throw e;return wanted===null?ok({schema:tournamentSchema,capabilities:{ok3x3:true,canonicalProgramme:canonicalEnabled(env)},rows:[]}):err('not_found',404)}
  }
  if(url.search||!origins.has(origin))return err('origin_or_query',403);
  const auth=await authenticate(req,env);if(!auth)return err('permission',401);
  if((req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('content_type',415);
  const p=await body(req,160000);if(!p||typeof p!=='object'||Array.isArray(p))return err('payload',400);
  if(p.action==='publish-programme'){
    if(!canonicalEnabled(env))return err('canonical_disabled',503);
    if(!shape(p,['action','tournament'])||!cnObject(p.tournament))return err('payload',400);
    if(p.tournament.kind==='ok3x3'&&auth.role!=='admin')return err('permission',403);
    const result=await createCanonical(db,p,await loadCanonical(db),auth,true);return result.error?err(result.error,result.status):ok(result);
  }
  if(p.action==='save-canonical-programme'){
    if(!canonicalEnabled(env))return err('canonical_disabled',503);
    if(!shape(p,['action','id','revision','tournament'])||!cnId(p.id)||!cnRevision(p.revision)||!cnObject(p.tournament))return err('payload',400);
    const result=await saveCanonicalProgramme(db,p,await loadCanonical(db),auth);return result.error?err(result.error,result.status):ok(result);
  }
  if(p.action==='create-canonical'){
    if(auth.role!=='admin')return err('permission',403);
    if(!canonicalEnabled(env))return err('canonical_disabled',503);
    if(!shape(p,['action','tournament'])||!cnObject(p.tournament))return err('payload',400);
    const result=await createCanonical(db,p,await loadCanonical(db));return result.error?err(result.error,result.status):ok(result);
  }
  if(p.action==='save-canonical'){
    if(auth.role!=='admin')return err('permission',403);
    if(!canonicalEnabled(env))return err('canonical_disabled',503);
    if(!shape(p,['action','id','revision','tournament'])||!cnId(p.id)||!cnRevision(p.revision)||!cnObject(p.tournament))return err('payload',400);
    const result=await saveCanonical(db,p,await loadCanonical(db));return result.error?err(result.error,result.status):ok(result);
  }
  if(p.action==='save-canonical-colors'){
    // Canonical records have no creator ownership; only the verified admin.
    // This narrowly scoped action cannot change schedules, teams, results or permissions.
    if(auth.role!=='admin')return err('permission',403);
    if(!shape(p,['action','id','revision','colors'])||!cnId(p.id)||!cnRevision(p.revision)||!cnObject(p.colors))return err('payload',400);
    const result=await saveCanonicalColors(db,p,await loadCanonical(db));return result.error?err(result.error,result.status):ok(result);
  }
  if(p.action==='mine'&&Object.keys(p).length===1){
    const capabilities={ok3x3:auth.role==='admin',canonicalColors:auth.role==='admin'};
    let canonicalIds=[];
    if(canonicalEnabled(env)){
     try{
      const catalogue=await loadCanonical(db);
      if(auth.role==='admin'){capabilities.canonicalTournaments=true;canonicalIds=catalogue.tournaments.map(t=>t.id);}
      else canonicalIds=(await Promise.all(catalogue.tournaments.map(async t=>await canEditProgramme(db,auth,t.id)?t.id:null))).filter(Boolean);
      capabilities.canonicalProgramme=true;
     }catch{}
    }

    try{
     const {results}=await db.prepare('SELECT id FROM public_tournaments WHERE ?=1 OR owner=? ORDER BY updated DESC LIMIT 200').bind(+(auth.role==='admin'),auth.owner).all();
     return ok({confirmed:true,ids:[...new Set([...results.map(r=>r.id),...canonicalIds])],canonicalIds,capabilities});
    }catch(e){if(!/no such table: public_tournaments\b/i.test(String(e)))throw e;return ok({confirmed:true,ids:canonicalIds,canonicalIds,capabilities})}
  }
  if(p.action!=='upsert'||Object.keys(p).length!==3||!Object.hasOwn(p,'revision')||!(p.revision===null||Number.isSafeInteger(p.revision)&&p.revision>=1&&p.revision<1000000000))return err('action',400);
  if(canonicalEnabled(env))return err('canonical_required',409);
  const t=tournament(p.tournament);if(!t||(t.id==='vi-nadal-horta-2027'||t.id==='copa-ok-3x3-2027'&&t.kind!=='ok3x3'))return err('invalid_tournament',400);
  if(t.kind==='ok3x3'&&auth.role!=='admin')return err('permission',403);
  await db.prepare(tournamentDDL).run();
  if(p.revision!==null&&t.cardColors===undefined){
   const old=await db.prepare('SELECT data FROM public_tournaments WHERE id=? AND revision=? AND (?=1 OR owner=?)').bind(t.id,p.revision,+(auth.role==='admin'),auth.owner).first();
   if(old){const colors=JSON.parse(old.data).cardColors;if(colors!==undefined){const filtered=Object.fromEntries(Object.entries(colors).filter(([k,v])=>tournamentColors(t,{[k]:v})));t.cardColors=filtered;}}
  }
  const data=JSON.stringify(t),now=new Date().toISOString();
  const current=p.revision===null?
   await db.prepare('INSERT INTO public_tournaments(id,owner,revision,data,updated) VALUES(?,?,1,?,?) ON CONFLICT(id) DO NOTHING RETURNING revision').bind(t.id,auth.owner,data,now).first():
   await db.prepare("UPDATE public_tournaments SET revision=revision+1,data=?,updated=? WHERE id=? AND revision=? AND (?=1 OR owner=?) AND COALESCE(json_extract(data,'$.kind'),'')=? RETURNING revision").bind(data,now,t.id,p.revision,+(auth.role==='admin'),auth.owner,t.kind||'').first();
  return current?ok({confirmed:true,action:'upsert',id:t.id,revision:current.revision}):err('conflict_or_permission',409);
 }catch{return err('storage_unavailable',503)}
}

// Additive ZonaOK public media route. It needs only the existing D1 TRAININGS binding,
// authenticate(), origins, headersFor(), reply(), training(), idRe and loadCanonical().
// It never reads device backups or private photos. Public existence is verified per request.
const publicPhotoSchema='zonaok-public-photo-v1';
const publicPhotoDDL='CREATE TABLE IF NOT EXISTS public_event_photos (kind TEXT NOT NULL CHECK(kind IN (\'training\',\'tournament\')), id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=1), data TEXT, PRIMARY KEY(kind,id))';
const publicPhotoMissing=(e,table)=>String(e?.message||e).includes('no such table: '+table);
const publicPhotoRevision=n=>Number.isSafeInteger(n)&&n>=0&&n<1000000000;
const publicPhotoObject=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const publicPhotoId=(kind,id)=>typeof id==='string'&&(kind==='training'?idRe.test(id):kind==='tournament'&&/^[a-z0-9][a-z0-9-]{0,59}$/i.test(id));
const publicPhotoSize=(w,h)=>w>0&&h>0&&w<=8192&&h<=8192&&w*h<=50000000;
function publicPhotoRaster(v,limit){
 if(typeof v!=='string'||v.length>limit)return false;
 const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(v);
 if(!m||m[2].length%4!==0)return false;
 let b;try{b=atob(m[2]);if(btoa(b)!==m[2])return false;}catch{return false;}
 const n=b.length,a=(i)=>b.charCodeAt(i),u16=(i)=>a(i)*256+a(i+1),u32=(i)=>a(i)*16777216+a(i+1)*65536+a(i+2)*256+a(i+3),le=(i)=>a(i)+a(i+1)*256+a(i+2)*65536+a(i+3)*16777216;
 if(m[1]==='png')return n>=45&&b.slice(0,8)==='\x89PNG\r\n\x1a\n'&&u32(8)===13&&b.slice(12,16)==='IHDR'&&publicPhotoSize(u32(16),u32(20))&&u32(n-12)===0&&b.slice(n-8,n-4)==='IEND';
 if(m[1]==='webp'){
  if(n<26||b.slice(0,4)!=='RIFF'||le(4)!==n-8||b.slice(8,12)!=='WEBP')return false;
  const tag=b.slice(12,16),len=le(16);if(len<5||len+(len%2)+20>n)return false;
  if(tag==='VP8X')return len===10&&n>=30&&publicPhotoSize(1+a(24)+a(25)*256+a(26)*65536,1+a(27)+a(28)*256+a(29)*65536);
  if(tag==='VP8 ')return len>=10&&n>=30&&b.slice(23,26)==='\x9d\x01\x2a'&&publicPhotoSize((a(26)+a(27)*256)&16383,(a(28)+a(29)*256)&16383);
  if(tag==='VP8L'){
   if(a(20)!==47||n<25)return false;
   const bits=le(21);return publicPhotoSize(1+(bits&16383),1+((bits>>>14)&16383));
  }
  return false;
 }
 if(n<30||a(0)!==255||a(1)!==216||a(n-2)!==255||a(n-1)!==217)return false;
 // JPEG SOF must specify a bounded raster. Refuse a fake MIME prefix.
 let i=2;
 while(i+4<n){
  if(a(i++)!==255)return false;
  while(i<n&&a(i)===255)i++;
  const marker=a(i++),len=u16(i);
  if(marker===218||marker===217||len<2||i+len>n)return false;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return len>=8&&publicPhotoSize(u16(i+5),u16(i+3));
  i+=len;
 }
 return false;
}
function publicPhotoValue(v){
 return publicPhotoObject(v,['value','source','zoom'])&&publicPhotoRaster(v.value,350000)&&publicPhotoRaster(v.source,600000)&&typeof v.zoom==='number'&&Number.isFinite(v.zoom)&&v.zoom>=0.6&&v.zoom<=3?{value:v.value,source:v.source,zoom:v.zoom}:null;
}
async function publicPhotoBody(req){
 const limit=960000,declared=req.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit))return null;
 const reader=req.body?.getReader();if(!reader)return null;
 const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)return null;raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();return JSON.parse(raw);}catch{return null;}finally{void reader.cancel().catch(()=>{});}
}
async function publicPhotoTraining(db,id){
 try{
  const grouped=campusRe.test(id);
  const row=grouped?await db.prepare("SELECT data FROM public_trainings WHERE json_extract(data,'$.record.campusId')=? AND json_extract(data,'$.deleted') IS NULL ORDER BY id LIMIT 1").bind(id).first():await db.prepare("SELECT data FROM public_trainings WHERE id=? AND substr(id,1,7)<>'friend:' AND json_extract(data,'$.deleted') IS NULL").bind(id).first();
  if(!row)return null;
  const data=JSON.parse(row.data),record=training(data?.record||data);
  return record&&(grouped?record.campusId===id:record.id===id)?{owner:typeof data.owner==='string'?data.owner:'admin'}:null;
 }catch(e){if(publicPhotoMissing(e,'public_trainings'))return null;throw e;}
}
async function publicPhotoCanonicalRowExists(db){
 try{return !!await db.prepare('SELECT revision FROM canonical_tournaments WHERE id=1').first();}
 catch(e){if(publicPhotoMissing(e,'canonical_tournaments'))return false;throw e;}
}
async function publicPhotoCanonical(db){
 try{return await loadCanonical(db);}catch(e){
  // Never substitute seed data for an existing (possibly corrupt) authoritative row.
  if(await publicPhotoCanonicalRowExists(db))throw e;
  // Same public canonical JSON, exact repository/main URL, never caller supplied.
  const source='https://raw.githubusercontent.com/carlesjfontanillas-beep/ZonaOK/main/zonaok-torneigs-publics.json';
  const response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(6000)});
  const limit=550000;
  if(!response.ok||Number(response.headers.get('content-length'))>limit||!response.body)throw Error('canonical seed unavailable');
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('canonical seed too large');raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
  finally{void reader.cancel().catch(()=>{});}
  // If D1 was initialized during the fetch, its content takes precedence.
  if(await publicPhotoCanonicalRowExists(db))return loadCanonical(db);
  const packet=canonicalPacket(JSON.parse(raw),true);if(!packet)throw Error('canonical seed invalid');
  return packet;
 }
}
async function publicPhotoTournament(db,id){
 // Registered public records coexist with the canonical public catalogue.
 // Do not inspect device backups, drafts, or an arbitrary caller-supplied seed.
 try{
  const row=await db.prepare('SELECT data,revision FROM public_tournaments WHERE id=?').bind(id).first();
  if(row){
   const data=JSON.parse(row.data);
   if(!data||data.id!==id||data.deleted||!publicPhotoRevision(row.revision)||row.revision<1)throw Error('invalid public tournament');
   return {owner:'admin'};
  }
 }catch(e){if(!publicPhotoMissing(e,'public_tournaments'))throw e;}
 // Existing loadCanonical verifies the D1 authoritative row/schema/revision; if absent
 // it verifies the official ZonaOK publication seed. Cannot read? Fail closed (503).
 const catalogue=await publicPhotoCanonical(db);
 return catalogue.tournaments.some(t=>t.id===id)?{owner:'admin'}:null;
}
const publicPhotoEvent=(db,kind,id)=>kind==='training'?publicPhotoTraining(db,id):publicPhotoTournament(db,id);
async function publicPhotoRead(db,kind,id){
 try{
  const row=await db.prepare('SELECT revision,data FROM public_event_photos WHERE kind=? AND id=?').bind(kind,id).first();
  if(!row)return {revision:0,photo:null};
  if(!publicPhotoRevision(row.revision)||row.revision<1)throw Error('invalid photo revision');
  if(row.data===null)return {revision:row.revision,photo:null};
  if(typeof row.data!=='string'||row.data.length>951000)throw Error('invalid photo');
  const photo=publicPhotoValue(JSON.parse(row.data));if(!photo)throw Error('invalid photo');
  return {revision:row.revision,photo};
 }catch(e){if(publicPhotoMissing(e,'public_event_photos'))return {revision:0,photo:null};throw e;}
}
async function publicPhotoRoute(req,env,origin,url){
 const err=(error,status)=>reply({error},status,origin),ok=d=>reply(d,200,origin);
 const db=env.TRAININGS;
 if(req.method==='OPTIONS')return origins.has(origin)?new Response(null,{status:204,headers:headersFor(origin)}):err('origin',403);
 if(!['GET','POST'].includes(req.method))return err('method',405);
 if(req.method==='POST'&&!origins.has(origin))return err('origin',403);
 if(!db)return err('storage',503);
 try{
  if(req.method==='GET'){
   const keys=[...url.searchParams.keys()],kind=url.searchParams.get('kind'),id=url.searchParams.get('id');
   if(keys.length!==2||url.searchParams.getAll('kind').length!==1||url.searchParams.getAll('id').length!==1||!publicPhotoId(kind,id))return err('not_found',404);
   if(!await publicPhotoEvent(db,kind,id))return err('not_found',404);
   const saved=await publicPhotoRead(db,kind,id);
   // Recheck public existence after reading media. If an authoritative catalogue
   // row changed or the event was removed concurrently, never expose old bytes.
   if((kind==='training'||saved.photo!==null)&&!await publicPhotoEvent(db,kind,id))return err('not_found',404);
   return ok({schema:publicPhotoSchema,kind,id,...saved});
  }
  if(url.search)return err('query',400);
  const auth=await authenticate(req,env);if(!auth)return err('permission',401);
  if((req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('content_type',415);
  const p=await publicPhotoBody(req);
  if(!publicPhotoObject(p,['action','kind','id','revision','photo'])||p.action!=='save'||!publicPhotoRevision(p.revision)||p.revision>=999999999)return err('payload',400);
  const {kind,id,revision}=p;
  if(!publicPhotoId(kind,id))return err('not_found',404);
  if(kind==='tournament'&&auth.role!=='admin')return err('permission',403);
  const event=await publicPhotoEvent(db,kind,id);if(!event)return err('not_found',404);
  if(kind==='training'&&auth.role!=='admin'&&!(auth.role==='creator'&&auth.owner===event.owner))return err('permission',403);
  const photo=p.photo===null?null:publicPhotoValue(p.photo);if(p.photo!==null&&!photo)return err('photo',422);
  const data=photo===null?null:JSON.stringify(photo);
  await db.prepare(publicPhotoDDL).run();
  // Compare-and-swap keeps a deletion as a tombstone; revisions cannot be reset.
  // Training ownership/public existence is rechecked in the same SQL statement to
  // prevent writes to a deleted row even if removal races this request.
  const guardColumn=campusRe.test(id)?"json_extract(data,'$.record.campusId')":'id';
  const trainingGuard=kind==='training'?" AND EXISTS (SELECT 1 FROM public_trainings WHERE "+guardColumn+"=? AND json_extract(data,'$.deleted') IS NULL AND (?=1 OR json_extract(data,'$.owner')=?))":'';
  const sql='INSERT INTO public_event_photos(kind,id,revision,data) SELECT ?,?,1,? WHERE (?=0 OR EXISTS (SELECT 1 FROM public_event_photos WHERE kind=? AND id=? AND revision=?))'+trainingGuard+' ON CONFLICT(kind,id) DO UPDATE SET revision=public_event_photos.revision+1,data=excluded.data WHERE public_event_photos.revision=? RETURNING revision';
  const args=[kind,id,data,revision,kind,id,revision,...(kind==='training'?[id,+(auth.role==='admin'),auth.owner]:[]),revision];
  const saved=await db.prepare(sql).bind(...args).first();
  if(!saved)return err('conflict',409);
  return ok({schema:publicPhotoSchema,confirmed:true,action:'save',kind,id,revision:saved.revision,photo});
 }catch{return err('storage_unavailable',503);}
}

// Separate encrypted profile registry. No publisher/admin/backup credentials accepted.
// D1 stores opaque authenticated ciphertext, key wraps, credential hashes and technical metadata only.
const psId=/^[a-f0-9]{32}$/,psSecret=/^[a-f0-9]{64}$/,psHex=/^[a-f0-9]{64}$/;
const psB64=(s,min,max)=>typeof s==='string'&&s.length>=min&&s.length<=max&&s.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(s);
const psPacket=(p,max=1200000)=>p&&Object.keys(p).length===2&&psB64(p.iv,16,16)&&psB64(p.ciphertext,24,max);
const psPub=p=>psB64(p,300,800);
const psWrap=p=>psB64(p,344,344); // RSA-OAEP 2048-bit encrypted 32-byte key
const psHash=(profile,kind,id,secret)=>backupHash('ZonaOK profile v1:'+profile+':'+kind+':'+id+':'+secret);
const psDevice=(d)=>d&&psId.test(d.id)&&psHex.test(d.hash)&&psPub(d.pub)&&psWrap(d.wrap);
const psDDL='CREATE TABLE IF NOT EXISTS private_profiles_v1 (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, state TEXT NOT NULL)';
// Extended encrypted profiles: one authenticated snapshot, segmented only in storage.
// The ciphertext (including photos) is opaque; no public upload, no extra credentials.
// Every segment is committed with the profile revision in a D1 transaction.
const psMax=10000000,psChunkSize=480000,psStoreLimit=200000000;
const psChunkDDL='CREATE TABLE IF NOT EXISTS private_profile_chunks_v1 (id TEXT NOT NULL REFERENCES private_profiles_v1(id) ON DELETE CASCADE,ref TEXT NOT NULL,n INTEGER NOT NULL,bytes INTEGER NOT NULL,ciphertext TEXT NOT NULL,PRIMARY KEY(id,ref,n))';
const psIsChunk=p=>!!p&&typeof p.ref==='string';
const psNewRef=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');
const psPreparePacket=p=>{
 if(!psPacket(p,psMax))return null;
 if(p.ciphertext.length<=1200000)return {stored:p,parts:[]};
 const parts=[];for(let i=0;i<p.ciphertext.length;i+=psChunkSize)parts.push(p.ciphertext.slice(i,i+psChunkSize));
 return {stored:{iv:p.iv,ref:psNewRef(),count:parts.length,bytes:p.ciphertext.length},parts};
};
async function psPacketRead(db,id,stored){
 if(!psIsChunk(stored))return stored;
 await db.prepare(psChunkDDL).run();
 const {results}=await db.prepare('SELECT n,ciphertext FROM private_profile_chunks_v1 WHERE id=? AND ref=? ORDER BY n').bind(id,stored.ref).all();
 if(results.length!==stored.count||results.some((r,i)=>r.n!==i||r.ciphertext.length>psChunkSize))return null;
 const packet={iv:stored.iv,ciphertext:results.map(r=>r.ciphertext).join('')};
 return packet.ciphertext.length===stored.bytes&&psPacket(packet,psMax)?packet:null;
}
async function psCommit(db,id,rev,next,previousPacket){
 const packet=next.packet;
 // Only an actual newly supplied ciphertext triggers a packet replacement.
 // Existing manifest is carried forward unchanged for invites/joins.
 const prep=psIsChunk(packet)?{stored:packet,parts:[]}:psPreparePacket(packet);
 if(!prep)return null;
 const state=JSON.stringify({...next,packet:prep.stored});
 const replacing=!psIsChunk(packet)&&!!previousPacket&&psIsChunk(previousPacket);
 if(!prep.parts.length&&!replacing){
  const stmt=rev===0?
    db.prepare('INSERT INTO private_profiles_v1(id,rev,state) VALUES (?,1,?) ON CONFLICT(id) DO NOTHING RETURNING rev').bind(id,state):
    db.prepare('UPDATE private_profiles_v1 SET rev=rev+1,state=? WHERE id=? AND rev=? RETURNING rev').bind(state,id,rev);
  return (await stmt.first())?.rev||0;
 }
 await db.prepare(psChunkDDL).run();
 const ref=prep.stored.ref||null,newBytes=prep.parts.length?prep.stored.bytes:0;
 const oldBytes=psIsChunk(previousPacket)?previousPacket.bytes:0;
 // Global dedicated photo storage cap protects shared D1 storage. The sum
 // uses byte lengths only and the guard runs in the same transaction.
 const guard='COALESCE((SELECT SUM(bytes) FROM private_profile_chunks_v1),0)-?+?<=?';
 const stmt=rev===0?
  db.prepare('INSERT INTO private_profiles_v1(id,rev,state) SELECT ?,1,? WHERE '+guard+' ON CONFLICT(id) DO NOTHING').bind(id,state,oldBytes,newBytes,psStoreLimit):
  db.prepare('UPDATE private_profiles_v1 SET rev=rev+1,state=? WHERE id=? AND rev=? AND '+guard).bind(state,id,rev,oldBytes,newBytes,psStoreLimit);
 const gate='EXISTS(SELECT 1 FROM private_profiles_v1 WHERE id=? AND rev=? AND state=?)';
 const batch=[stmt];
 for(let i=0;i<prep.parts.length;i++)batch.push(db.prepare('INSERT INTO private_profile_chunks_v1 (id,ref,n,bytes,ciphertext) SELECT ?,?,?,?,? WHERE '+gate).bind(id,ref,i,prep.parts[i].length,prep.parts[i],id,rev+1,state));
 // Gate includes exact state (random reference for every segmented write).
 // A stale request cannot delete a winner's chunks even if rev now matches.
 if(replacing)batch.push(db.prepare('DELETE FROM private_profile_chunks_v1 WHERE id=? AND ref=? AND '+gate).bind(id,previousPacket.ref,id,rev+1,state));
 const result=await db.batch(batch);
 return result[0].meta?.changes?rev+1:0;
}
async function profileSyncRoute(req,env,origin,url){
 const err=(error,status)=>reply({error},status,origin),ok=x=>reply({schema:'zonaok-profile-sync-v1',...x},200,origin);
 if(!origins.has(origin)||url.search)return err('origin',403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headersFor(origin)});
 if(req.method!=='POST'||(req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('method',405);
 if(env.PROFILE_SYNC_ENABLED!=='yes'||!env.TRAININGS)return err('not_enabled',503);
 const db=env.TRAININGS;
 try{
  const p=await body(req,psMax+150000);
  const extended=p?.chunked===true, packetOK=x=>psPacket(x,extended?psMax:1200000);
  if(!p||!psId.test(p.profile)||typeof p.action!=='string')return err('payload',400);
  const a=p.action,id=p.profile,now=Date.now();
  if(a==='availability')return ok({enabled:true,chunked:true,maxCiphertext:psMax});
  // Rate-limit new transport requests before loading large profile state; independent from legacy quotas.
  if(extended){
   const ip=await backupHash('ZonaOK profile photo quota:'+String(env.TRAINING_PUBLISH_KEY||'')+':'+(req.headers.get('CF-Connecting-IP')||'unknown'));
   await db.prepare('CREATE TABLE IF NOT EXISTS private_profile_quota_v1 (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL)').run();
   const min=Math.floor(now/60000);
   for(const [bucket,max] of [['photo:'+ip+':'+min,60],['photo:global:'+min,2000]]){
    const quota=await db.prepare('INSERT INTO private_profile_quota_v1 (bucket,expires,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,(min+2)*60000,max).run();
    if(!quota.meta?.changes)return err('rate',429);
   }
   await db.prepare('DELETE FROM private_profile_quota_v1 WHERE expires<?').bind(now).run();
  }
  // Creation and unauthenticated probes are rate limited using independent quota table.
  if(['create','invite-read','join','recover-read','recover'].includes(a)){
   const ip=await backupHash('ZonaOK profile quota:'+String(env.TRAINING_PUBLISH_KEY||'')+':'+(req.headers.get('CF-Connecting-IP')||'unknown'));
   await db.prepare('CREATE TABLE IF NOT EXISTS private_profile_quota_v1 (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL)').run();
   const min=Math.floor(now/60000);
   const quota=await db.prepare('INSERT INTO private_profile_quota_v1 (bucket,expires,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<20').bind(ip+':'+min,(min+2)*60000).run();
   if(!quota.meta?.changes)return err('rate',429);
   if(a==='create'){
    const day=Math.floor(now/86400000);
    for(const [bucket,limit] of [['create:'+ip+':'+day,20],['create:global:'+day,1000]]){
     const result=await db.prepare('INSERT INTO private_profile_quota_v1 (bucket,expires,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,(day+2)*86400000,limit).run();
     if(!result.meta?.changes)return err('rate',429);
    }
   }
   await db.prepare('DELETE FROM private_profile_quota_v1 WHERE expires<?').bind(now).run();
  }
  await db.prepare(psDDL).run();
  if(a==='create'){
   const d=p.device,r=p.recovery;
   if(!psDevice(d)||!r||!psHex.test(r.hash)||!psPub(r.pub)||!psWrap(r.wrap)||!psPacket(r.sealed,12000)||!packetOK(p.packet))return err('payload',422);
   const state={epoch:1,...(extended?{transport:2}:{}),packet:p.packet,devices:{[d.id]:{hash:d.hash,pub:d.pub,wrap:d.wrap,added:now}},recovery:{hash:r.hash,pub:r.pub,wrap:r.wrap,sealed:r.sealed},invite:null};
   const created=await psCommit(db,id,0,state,null);
   return created?ok({rev:1,epoch:1}):err('conflict',409);
  }
  const row=await db.prepare('SELECT rev,state FROM private_profiles_v1 WHERE id=?').bind(id).first();
  if(!row)return err('permission',401);
  const s=JSON.parse(row.state), rev=row.rev;
  const auth=/^Bearer ([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(req.headers.get('authorization')||'');
  const hash=auth&&await psHash(id,'device',auth[1],auth[2]);
  const d=auth&&s.devices[auth[1]];
  const authorized=!!d&&d.hash===hash;
  const own=auth?.[1];
  const info=dev=>({rev,epoch:s.epoch,wrap:s.devices[dev].wrap,devices:Object.entries(s.devices).map(([id,v])=>({id,pub:v.pub,added:v.added})),recoveryPub:s.recovery.pub});
  const save=async next=>{
   const hit=await psCommit(db,id,rev,next,s.packet);
   return hit?ok({rev:hit,epoch:next.epoch}):err('conflict',409);
  };
  if(a==='invite-read'||a==='join'){
   const i=s.invite;
   if(!i||i.expires<=now||!psId.test(p.invite)||p.invite!==i.id||!psSecret.test(p.secret)||await psHash(id,'invite',i.id,p.secret)!==i.hash)return err('permission',401);
   if((s.transport===2||psIsChunk(s.packet))&&!extended)return err('upgrade_required',409);
   if(a==='invite-read')return ok({rev,epoch:s.epoch,sealed:i.sealed});
   if(p.rev!==rev||p.epoch!==s.epoch)return err('conflict',409);
   if(!psDevice(p.device)||s.devices[p.device.id]||Object.keys(s.devices).length>=12)return err('device',422);
   const n=p.device;return await save({...s,invite:null,devices:{...s.devices,[n.id]:{hash:n.hash,pub:n.pub,wrap:n.wrap,added:now}}});
  }
  if(a==='recover-read'||a==='recover'){
   if(!psSecret.test(p.secret)||await psHash(id,'recovery','',p.secret)!==s.recovery.hash)return err('permission',401);
   if((s.transport===2||psIsChunk(s.packet))&&!extended)return err('upgrade_required',409);
   if(a==='recover-read')return ok({rev,epoch:s.epoch,sealed:s.recovery.sealed,wrap:s.recovery.wrap,pub:s.recovery.pub});
   if(p.rev!==rev||p.epoch!==s.epoch)return err('conflict',409);
   if(!psDevice(p.device)||s.devices[p.device.id]||Object.keys(s.devices).length>=12)return err('device',422);
   const n=p.device;return await save({...s,invite:null,devices:{...s.devices,[n.id]:{hash:n.hash,pub:n.pub,wrap:n.wrap,added:now}}});
  }
  if(!authorized)return err('permission',401);
  if((s.transport===2||psIsChunk(s.packet))&&!extended)return err('upgrade_required',409);
  if(a==='read'){
   if(extended&&p.ifRev===rev&&p.ifEpoch===s.epoch)return ok({...info(own),unchanged:true});
   const packet=await psPacketRead(db,id,s.packet);
   return packet?ok({...info(own),packet}):err('conflict',409);
  }
  if(p.rev!==rev||p.epoch!==s.epoch)return err('conflict',409);
  if(a==='write'&&packetOK(p.packet))return await save({...s,...(extended?{transport:2}:{}),packet:p.packet});
  if(a==='invite'&&psId.test(p.invite)&&psHex.test(p.hash)&&psPacket(p.sealed,3000))return await save({...s,invite:{id:p.invite,hash:p.hash,sealed:p.sealed,expires:now+5*60000}});
  // Revocation and key rotation use one atomic revision, invalidating any pending invitation.
  if(a==='revoke'&&psId.test(p.target)&&s.devices[p.target]&&packetOK(p.packet)&&psWrap(p.recoveryWrap)){
   const remaining=Object.keys(s.devices).filter(id=>id!==p.target);
   if(!p.wraps||Object.keys(p.wraps).length!==remaining.length||!remaining.every(id=>psWrap(p.wraps[id])))return err('wraps',422);
   const devices=Object.fromEntries(remaining.map(id=>[id,{...s.devices[id],wrap:p.wraps[id]}]));
   return await save({...s,...(extended?{transport:2}:{}),epoch:s.epoch+1,devices,invite:null,packet:p.packet,recovery:{...s.recovery,wrap:p.recoveryWrap}});
  }
  if(a==='rotate-recovery'&&packetOK(p.packet)&&p.recovery&&psHex.test(p.recovery.hash)&&psPub(p.recovery.pub)&&psWrap(p.recovery.wrap)&&psPacket(p.recovery.sealed,12000)){
   const ids=Object.keys(s.devices);
   if(!p.wraps||Object.keys(p.wraps).length!==ids.length||!ids.every(id=>psWrap(p.wraps[id])))return err('wraps',422);
   const devices=Object.fromEntries(ids.map(id=>[id,{...s.devices[id],wrap:p.wraps[id]}]));
   return await save({...s,...(extended?{transport:2}:{}),epoch:s.epoch+1,devices,invite:null,packet:p.packet,recovery:{hash:p.recovery.hash,pub:p.recovery.pub,wrap:p.recovery.wrap,sealed:p.recovery.sealed}});
  }
  return err('action',400);
 }catch{return err('storage_unavailable',503);}
}

// Private feedback inbox. No public read, no GitHub projection or notification payload.
// A new contact has a device-held capability; only its SHA-256 hash is stored.
// The legacy inbox is retained. Receipt and message insertion are one D1 batch.
const contactSchema='zonaok-contact-v1';
const contactId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const contactHex=/^[a-f0-9]{64}$/;
const contactDDL='CREATE TABLE IF NOT EXISTS private_contact_v1 (id TEXT PRIMARY KEY, created INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, phone TEXT NOT NULL, message TEXT NOT NULL)';
const contactQuotaDDL='CREATE TABLE IF NOT EXISTS private_contact_quota_v1 (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL)';
const contactReceiptDDL='CREATE TABLE IF NOT EXISTS private_contact_receipts_v1 (id TEXT PRIMARY KEY REFERENCES private_contact_v1(id) ON DELETE CASCADE, receipt_hash TEXT NOT NULL, reply_id TEXT, reply_message TEXT, replied_at INTEGER, reply_read INTEGER NOT NULL DEFAULT 0)';
const contactMessage=value=>{
 if(typeof value!=='string')return null;
 const v=value.trim();
 return v.length>=3&&v.length<=2000&&!/[\p{Cc}\p{Cf}]/u.test(v.replace(/[\r\n\t]/g,''))?v:null;
};
async function contactHash(id,secret){
 const a=await crypto.subtle.digest('SHA-256',enc.encode('ZonaOK contact receipt v1:'+id+':'+secret));
 return [...new Uint8Array(a)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
// Independent read/mark-read quotas: 120 requests per minute per HMAC'd IP
// and 2,000 globally. No raw IP or receipt credential enters the quota table.
// A device polls no faster than 90 s, except when opening/marking a reply.
async function contactReceiptQuota(db,req,env){
 await db.prepare(contactQuotaDDL).run();
 const now=Date.now(),minute=Math.floor(now/60000),expires=(minute+2)*60000;
 const mac=encode64(await crypto.subtle.sign('HMAC',await importKey(env.TRAINING_PUBLISH_KEY),enc.encode('ZonaOK contact receipt quota v1:'+String(req.headers.get('CF-Connecting-IP')||'unknown'))));
 for(const [bucket,limit] of [['receipt-ip:'+mac+':'+minute,120],['receipt-global:'+minute,2000]]){
  const hit=await db.prepare('INSERT INTO private_contact_quota_v1 (bucket,expires,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,expires,limit).run();
  if(!hit.meta?.changes)return false;
 }
 await db.prepare('DELETE FROM private_contact_quota_v1 WHERE expires<?').bind(now).run();
 return true;
}
function contactCredential(c){
 return shape(c,['id','secret'])&&typeof c.id==='string'&&contactId.test(c.id)&&typeof c.secret==='string'&&contactHex.test(c.secret);
}
function contactPayload(p){
 if(!shape(p,['action','id','name','phone','message','website','receiptHash'])||p.action!=='send'||typeof p.id!=='string'||!contactId.test(p.id)||p.website!==''||
 (p.receiptHash!==undefined&&(typeof p.receiptHash!=='string'||!contactHex.test(p.receiptHash))))return null;
 if(!['name','phone','message'].every(k=>typeof p[k]==='string'))return null;
 const name=p.name.trim(),phone=p.phone.trim(),message=contactMessage(p.message);
 if(name.length<2||name.length>100||/[\p{Cc}\p{Cf}]/u.test(name)||phone.length>32||!/^\+?[0-9 ()-]+$/.test(phone)||phone.replace(/\D/g,'').length<7||phone.replace(/\D/g,'').length>15||!message)return null;
 return {id:p.id.toLowerCase(),name,phone,message,receiptHash:p.receiptHash??null};
}
async function contactRoute(req,env,origin,url){
 const err=(error,status)=>reply({schema:contactSchema,error},status,origin),ok=x=>reply({schema:contactSchema,...x},200,origin);
 if(url.search)return err('not_found',404);
 if(!origins.has(origin))return err('origin',403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headersFor(origin)});
 if(req.method!=='POST')return err('method',405);
 if(env.CONTACT_ENABLED!=='yes'||!env.TRAININGS||!keyRe.test(env.TRAINING_PUBLISH_KEY||''))return err('unavailable',503);
 if((req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('content_type',415);
 const p=await body(req,12000);
 if(!p||typeof p!=='object'||Array.isArray(p))return err('payload',400);
 const db=env.TRAININGS;
 try{
  if(p.action==='send'){
   const v=contactPayload(p);if(!v)return err('invalid_fields',422);
   await db.prepare(contactDDL).run();await db.prepare(contactReceiptDDL).run();
   // An exact retry is acknowledged without creating another entry. A legacy
   // ID can never be claimed by retroactively supplying a receipt hash.
   const priorQuery='SELECT c.name,c.phone,c.message,r.receipt_hash FROM private_contact_v1 c LEFT JOIN private_contact_receipts_v1 r ON c.id=r.id WHERE c.id=?';
   const same=x=>x&&x.name===v.name&&x.phone===v.phone&&x.message===v.message&&(x.receipt_hash??null)===v.receiptHash;
   const confirmed=()=>ok({confirmed:true,id:v.id,...(v.receiptHash?{receipt:true}:{})});
   const prior=await db.prepare(priorQuery).bind(v.id).first();
   if(prior)return same(prior)?confirmed():err('conflict',409);
   await db.prepare(contactQuotaDDL).run();
   const now=Date.now(),day=Math.floor(now/86400000),window=Math.floor(now/600000);
   const mac=encode64(await crypto.subtle.sign('HMAC',await importKey(env.TRAINING_PUBLISH_KEY),enc.encode('ZonaOK contact quota v1:'+String(req.headers.get('CF-Connecting-IP')||'unknown'))));
   for(const [bucket,expires,limit] of [['short:'+mac+':'+window,(window+2)*600000,3],['day:'+mac+':'+day,(day+2)*86400000,12],['global:'+day,(day+2)*86400000,500]]){
    const hit=await db.prepare('INSERT INTO private_contact_quota_v1 (bucket,expires,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,expires,limit).run();
    if(!hit.meta?.changes)return err('rate_limited',429);
   }
   await db.prepare('DELETE FROM private_contact_quota_v1 WHERE expires<?').bind(now).run();
   const insert=db.prepare('INSERT INTO private_contact_v1 (id,created,name,phone,message) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(v.id,now,v.name,v.phone,v.message);
   if(v.receiptHash){
    // D1 batch is transactional; changes() refers to the previous insertion.
    // If a racing legacy/new request inserted the ID first, the secret is
    // deliberately NOT attached, even if the message contents are identical.
    await db.batch([insert,db.prepare('INSERT INTO private_contact_receipts_v1 (id,receipt_hash) SELECT ?,? WHERE changes()=1').bind(v.id,v.receiptHash)]);
   }else await insert.run();
   return same(await db.prepare(priorQuery).bind(v.id).first())?confirmed():err('conflict',409);
  }
  // Capability-based sender access is independent of admin or phone identity.
  // Wrong, absent and deleted pairs are uniformly omitted. Only reply data is
  // returned; neither contact details nor receipt hashes can be fetched.
  if(p.action==='my-replies'){
   if(!shape(p,['action','receipts'])||!Array.isArray(p.receipts)||p.receipts.length<1||p.receipts.length>40||
      !p.receipts.every(contactCredential)||new Set(p.receipts.map(c=>c.id.toLowerCase())).size!==p.receipts.length)return err('invalid_fields',422);
   if(!await contactReceiptQuota(db,req,env))return err('rate_limited',429);
   await db.prepare(contactDDL).run();await db.prepare(contactReceiptDDL).run();
   const args=(await Promise.all(p.receipts.map(async c=>[c.id.toLowerCase(),await contactHash(c.id.toLowerCase(),c.secret)]))).flat();
   const where=p.receipts.map(()=>'(r.id=? AND r.receipt_hash=?)').join(' OR ');
   const {results}=await db.prepare('SELECT r.id,r.reply_id AS replyId,r.reply_message AS message,r.replied_at AS repliedAt,r.reply_read AS read FROM private_contact_receipts_v1 r INNER JOIN private_contact_v1 c ON c.id=r.id WHERE '+where).bind(...args).all();
   return ok({rows:results});
  }
  if(p.action==='reply-read'){
   if(!shape(p,['action','id','secret','replyId'])||!contactCredential({id:p.id,secret:p.secret})||typeof p.replyId!=='string'||!contactId.test(p.replyId))return err('invalid_fields',422);
   if(!await contactReceiptQuota(db,req,env))return err('rate_limited',429);
   await db.prepare(contactDDL).run();await db.prepare(contactReceiptDDL).run();
   const id=p.id.toLowerCase(),hash=await contactHash(id,p.secret);
   const hit=await db.prepare('UPDATE private_contact_receipts_v1 SET reply_read=1 WHERE id=? AND receipt_hash=? AND reply_id=? AND EXISTS(SELECT 1 FROM private_contact_v1 c WHERE c.id=private_contact_receipts_v1.id)').bind(id,hash,p.replyId.toLowerCase()).run();
   return hit.meta?.changes?ok({confirmed:true}):err('permission',403);
  }
  // Existing signed creator permissions are deliberately insufficient.
  const auth=await authenticate(req,env);if(!auth?.master)return err('permission',403);
  await db.prepare(contactDDL).run();await db.prepare(contactReceiptDDL).run();
  const counts=async()=>await db.prepare('SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN read=0 THEN 1 ELSE 0 END),0) AS unread FROM private_contact_v1').first();
  if(p.action==='count'&&shape(p,['action']))return ok(await counts());
  if(p.action==='list'&&shape(p,['action','offset'])&&Number.isInteger(p.offset)&&p.offset>=0&&p.offset<=100000){
   const {results}=await db.prepare('SELECT c.id,c.created,c.read,c.name,c.phone,c.message,CASE WHEN r.id IS NULL THEN 0 ELSE 1 END AS canReply,r.reply_id AS replyId,r.reply_message AS reply,r.replied_at AS repliedAt FROM private_contact_v1 c LEFT JOIN private_contact_receipts_v1 r ON c.id=r.id ORDER BY c.created DESC,c.id DESC LIMIT 50 OFFSET ?').bind(p.offset).all();
   return ok({rows:results,...await counts()});
  }
  if(p.action==='reply'){
   const message=contactMessage(p.message);
   if(!shape(p,['action','id','replyId','message'])||typeof p.id!=='string'||!contactId.test(p.id)||typeof p.replyId!=='string'||!contactId.test(p.replyId)||!message)return err('invalid_fields',422);
   const id=p.id.toLowerCase(),replyId=p.replyId.toLowerCase();
   // One immutable admin reply per receipt. Compare-and-set prevents duplicate
   // or overwritten replies, including a network retry after commit.
   await db.prepare('UPDATE private_contact_receipts_v1 SET reply_id=?,reply_message=?,replied_at=?,reply_read=0 WHERE id=? AND reply_id IS NULL AND EXISTS(SELECT 1 FROM private_contact_v1 c WHERE c.id=private_contact_receipts_v1.id)').bind(replyId,message,Date.now(),id).run();
   const row=await db.prepare('SELECT r.reply_id,r.reply_message,r.replied_at FROM private_contact_receipts_v1 r JOIN private_contact_v1 c ON c.id=r.id WHERE r.id=?').bind(id).first();
   if(!row)return err('no_receipt',404);
   if(row.reply_id!==replyId||row.reply_message!==message)return err('conflict',409);
   return ok({confirmed:true,id,replyId,repliedAt:row.replied_at});
  }
  if(['read','delete'].includes(p.action)&&shape(p,['action','id'])&&typeof p.id==='string'&&contactId.test(p.id)){
   const sql=p.action==='read'?'UPDATE private_contact_v1 SET read=1 WHERE id=?':'DELETE FROM private_contact_v1 WHERE id=?';
   // D1 foreign keys are enforced, so deleting the message also deletes its receipt/reply.
   const hit=await db.prepare(sql).bind(p.id.toLowerCase()).run();
   if(!hit.meta?.changes)return err('not_found',404);
   return ok({confirmed:true,...await counts()});
  }
  return err('action',400);
 }catch{return err('storage_unavailable',503);}
}

// Campus sessions use ordinary training rows and a single group photo.  A
// compare-and-swap lease covers all active and removed members. This one SQL
// statement changes the complete group or nothing, so retries cannot leave
// half a campus or resurrect an explicitly removed session.
async function campusSave(db,auth,p){
 const fail=(error,status)=>({error,status});
 if(!shape(p,['action','campusId','previous','rows'])||!campusRe.test(p.campusId||'')||!Array.isArray(p.previous)||!Array.isArray(p.rows)||p.previous.length>60||p.rows.length>60||(!p.rows.length&&!p.previous.length))return fail('invalid_campus',422);
 const cid=p.campusId,prev=p.previous.map(training),rows=p.rows.map(training);
 const valid=list=>list.every(r=>r?.campusId===cid)&&new Set(list.map(r=>r.id)).size===list.length&&new Set(list.map(r=>r.date+'T'+r.time)).size===list.length;
 if(!valid(prev)||!valid(rows))return fail('invalid_campus',422);
 if(rows.some(r=>r.campusName!==rows[0].campusName||r.venue!==rows[0].venue||r.category!==rows[0].category||r.cardColor!==rows[0].cardColor))return fail('inconsistent_campus',422);
 const {results}=await db.prepare("SELECT id,data FROM public_trainings WHERE json_extract(data,'$.record.campusId')=? OR json_extract(data,'$.campusId')=? ORDER BY id").bind(cid,cid).all();
 const parsed=results.map(x=>({...x,parsed:JSON.parse(x.data)})),active=parsed.filter(x=>!x.parsed.deleted);
 const owner=parsed[0]?.parsed.owner||auth.owner;
 if(parsed.some(x=>x.parsed.owner!==owner)||auth.role!=='admin'&&owner!==auth.owner)return fail('permission',403);
 if(parsed.length&&!active.length)return fail('removed_campus',409);
 const sort=list=>list.slice().sort((a,b)=>a.id.localeCompare(b.id));
 const current=active.map(x=>training(x.parsed.record));
 if(current.some(r=>!r)||JSON.stringify(sort(current))!==JSON.stringify(sort(prev)))return fail('conflict',409);
 if(rows.some(r=>parsed.some(x=>x.id===r.id&&x.parsed.deleted)))return fail('removed_session',409);
 const nextById=new Map(rows.map(r=>[r.id,r]));
 const records=rows.map(r=>({id:r.id,signature:'campus:'+cid+':'+r.id,day:r.date,time:r.time,data:JSON.stringify({owner,record:r})}));
 for(const r of current)if(!nextById.has(r.id))records.push({id:r.id,signature:'removed:'+r.id,day:r.date,time:r.time,data:JSON.stringify({deleted:1,owner,campusId:cid})});
 if(!records.length)return fail('invalid_campus',422);
 const lease=JSON.stringify(results.map(x=>({id:x.id,data:x.data})));
 const statement=`WITH wanted AS MATERIALIZED(SELECT json_extract(value,'$.id') id,json_extract(value,'$.signature') signature,json_extract(value,'$.day') day,json_extract(value,'$.time') time,json_extract(value,'$.data') data FROM json_each(?)),
 old AS MATERIALIZED(SELECT id,data FROM public_trainings WHERE json_extract(data,'$.record.campusId')=? OR json_extract(data,'$.campusId')=?),
 expected AS MATERIALIZED(SELECT json_extract(value,'$.id') id,json_extract(value,'$.data') data FROM json_each(?)),
 guard AS MATERIALIZED(SELECT ((SELECT COUNT(*) FROM old)=(SELECT COUNT(*) FROM expected)
 AND NOT EXISTS(SELECT 1 FROM old WHERE NOT EXISTS(SELECT 1 FROM expected WHERE expected.id=old.id AND expected.data=old.data))
 AND NOT EXISTS(SELECT 1 FROM wanted JOIN public_trainings p ON p.id=wanted.id WHERE NOT EXISTS(SELECT 1 FROM old WHERE old.id=p.id))
 AND ((SELECT COUNT(*) FROM public_trainings WHERE substr(id,1,7)<>'friend:' AND json_extract(data,'$.deleted') IS NULL)-?+?)<=500
 AND ((SELECT COUNT(*) FROM public_trainings WHERE substr(id,1,7)<>'friend:')+(SELECT COUNT(*) FROM wanted WHERE NOT EXISTS(SELECT 1 FROM old WHERE old.id=wanted.id)))<=1500) ok)
 INSERT INTO public_trainings(id,signature,day,time,data) SELECT id,signature,day,time,data FROM wanted WHERE (SELECT ok FROM guard)
 ON CONFLICT(id) DO UPDATE SET signature=excluded.signature,day=excluded.day,time=excluded.time,data=excluded.data RETURNING id`;
 const saved=await db.prepare(statement).bind(JSON.stringify(records),cid,cid,lease,current.length,rows.length).all();
 if(saved.results.length!==records.length)return fail('conflict',409);
 return {rows};
}

// A master may designate an already active new-domain device to issue codes.
// Only the master can grant/revoke that additional capability, list or revoke all devices.
// A manager can issue only public-editor codes for the new domain, never manager codes.
const adminDeviceToken=/^zd1_[A-Za-z0-9_-]{39}$/;
const adminPairCode=/^ZOK-[A-Za-z0-9_-]{22}$/;
const adminDeviceDDL='CREATE TABLE IF NOT EXISTS zonaok_admin_devices_v1 (id TEXT PRIMARY KEY, label TEXT NOT NULL, origin TEXT NOT NULL, pair_hash TEXT UNIQUE, token_hash TEXT UNIQUE, created INTEGER NOT NULL, activated INTEGER, expires INTEGER NOT NULL)';
const adminManagerDDL='CREATE TABLE IF NOT EXISTS zonaok_admin_code_managers_v1 (id TEXT PRIMARY KEY, created INTEGER NOT NULL)';
async function canIssueAdminCode(db,auth,origin,now){
 if(auth?.master)return true;
 if(!auth?.device||origin!=='https://zonaok.github.io'||!auth.deviceId)return false;
 try{
  const rec=await db.prepare('SELECT m.id FROM zonaok_admin_code_managers_v1 m JOIN zonaok_admin_devices_v1 d ON d.id=m.id WHERE m.id=? AND d.origin=? AND d.token_hash IS NOT NULL AND d.expires>?').bind(auth.deviceId,origin,now).first();
  return !!rec;
 }catch{return false;}
}
const adminDeviceQuotaDDL='CREATE TABLE IF NOT EXISTS zonaok_admin_device_quota_v1 (bucket TEXT PRIMARY KEY,expires INTEGER NOT NULL,hits INTEGER NOT NULL)';
const adminDeviceHash=(kind,value)=>backupHash('ZonaOK admin device v1:'+kind+':'+value);
async function adminDeviceQuota(db,req,env,now){
 const minute=Math.floor(now/60),ip=String(req.headers.get('CF-Connecting-IP')||'unknown');
 const ipKey=await adminDeviceHash('quota',env.TRAINING_PUBLISH_KEY+':'+ip);
 await db.prepare(adminDeviceQuotaDDL).run();
 for(const [bucket,limit] of [['ip:'+ipKey+':'+minute,12],['global:'+minute,120]]){
  const hit=await db.prepare('INSERT INTO zonaok_admin_device_quota_v1 (bucket,expires,hits) VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,(minute+2)*60,limit).run();
  if(!hit.meta?.changes)return false;
 }
 await db.prepare('DELETE FROM zonaok_admin_device_quota_v1 WHERE expires<?').bind(now).run();
 return true;
}
async function adminDeviceRoute(req,env,origin,url){
 const err=(error,status)=>reply({error},status,origin);
 if(!origins.has(origin))return err('origin',403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headersFor(origin)});
 if(req.method!=='POST'||url.search)return err('method',405);
 if(env.ADMIN_DEVICE_PAIRING!=='yes'||!env.TRAININGS||!keyRe.test(env.TRAINING_PUBLISH_KEY||''))return err('unavailable',503);
 if((req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('content_type',415);
 const p=await body(req,1024),db=env.TRAININGS,now=Math.floor(Date.now()/1000);
 if(!p||typeof p!=='object'||Array.isArray(p))return err('payload',400);
 try{
  if(p.action==='redeem'){
   if(!shape(p,['action','code'])||typeof p.code!=='string'||!adminPairCode.test(p.code))return err('payload',400);
   if(!await adminDeviceQuota(db,req,env,now))return err('rate',429);
   await db.prepare(adminDeviceDDL).run();
   const token='zd1_'+encode64(crypto.getRandomValues(new Uint8Array(29))),hash=await adminDeviceHash('credential',env.TRAINING_PUBLISH_KEY+':'+token),pair=await adminDeviceHash('pairing',env.TRAINING_PUBLISH_KEY+':'+p.code);
   const expires=now+365*86400;
   // One atomic UPDATE consumes the capability, even for simultaneous requests.
   const rec=await db.prepare('UPDATE zonaok_admin_devices_v1 SET pair_hash=NULL,token_hash=?,activated=?,expires=? WHERE pair_hash=? AND origin=? AND token_hash IS NULL AND expires>? RETURNING id').bind(hash,now,expires,pair,origin,now).first();
   if(!rec)return err('invalid_or_expired',403);
   return reply({confirmed:true,action:'redeem',role:'admin',token,expires},200,origin);
  }
  const auth=await authenticate(req,env);
  if(!auth)return err('permission',403);
  const canIssue=await canIssueAdminCode(db,auth,origin,now);
  if(p.action==='issue'&&shape(p,['action','targetOrigin','label'])&&origins.has(p.targetOrigin)&&['Mac','iPhone'].includes(p.label)){
   if(!canIssue||(!auth.master&&p.targetOrigin!=='https://zonaok.github.io'))return err('permission',403);
   await db.prepare(adminDeviceDDL).run();
   await db.prepare(adminManagerDDL).run();
   await db.prepare('DELETE FROM zonaok_admin_devices_v1 WHERE expires<=?').bind(now).run();
   const code='ZOK-'+encode64(crypto.getRandomValues(new Uint8Array(16))),hash=await adminDeviceHash('pairing',env.TRAINING_PUBLISH_KEY+':'+code),id=crypto.randomUUID(),expires=now+300;
   // Cap live grants and pending requests; no automatic removal of existing credentials.
   const rec=await db.prepare('INSERT INTO zonaok_admin_devices_v1 (id,label,origin,pair_hash,created,expires) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM zonaok_admin_devices_v1 WHERE expires>?)<12 AND (?=1 OR EXISTS(SELECT 1 FROM zonaok_admin_code_managers_v1 m JOIN zonaok_admin_devices_v1 d ON d.id=m.id WHERE d.id=? AND d.origin=? AND d.token_hash IS NOT NULL AND d.expires>?)) RETURNING id').bind(id,p.label,p.targetOrigin,hash,now,expires,now,+!!auth.master,auth.deviceId||'',origin,now).first();
   if(!rec)return err('limit',409);
   return reply({confirmed:true,action:'issue',code,expires},200,origin);
  }
  if(!auth.master)return err('permission',403);
  await db.prepare(adminDeviceDDL).run();
  await db.prepare(adminManagerDDL).run();
  if(p.action==='list'&&shape(p,['action'])){
   const {results}=await db.prepare('SELECT d.id,d.label,d.origin,d.created,d.activated,d.expires,CASE WHEN m.id IS NULL THEN 0 ELSE 1 END canIssue FROM zonaok_admin_devices_v1 d LEFT JOIN zonaok_admin_code_managers_v1 m ON m.id=d.id WHERE d.expires>? ORDER BY d.created DESC').bind(now).all();
   return reply({confirmed:true,action:'list',devices:results},200,origin);
  }
  if(p.action==='set-code-manager'&&shape(p,['action','id','enabled'])&&typeof p.id==='string'&&/^[a-f0-9-]{36}$/.test(p.id)&&typeof p.enabled==='boolean'){
   if(!p.enabled){await db.prepare('DELETE FROM zonaok_admin_code_managers_v1 WHERE id=?').bind(p.id).run();return reply({confirmed:true,action:p.action},200,origin);}
   const rec=await db.prepare("INSERT INTO zonaok_admin_code_managers_v1 (id,created) SELECT id,? FROM zonaok_admin_devices_v1 WHERE id=? AND origin='https://zonaok.github.io' AND token_hash IS NOT NULL AND expires>? ON CONFLICT(id) DO UPDATE SET created=excluded.created RETURNING id").bind(now,p.id,now).first();
   return rec?reply({confirmed:true,action:p.action},200,origin):err('not_found',404);
  }
  if(p.action==='revoke'&&shape(p,['action','id'])&&typeof p.id==='string'&&/^[a-f0-9-]{36}$/.test(p.id)){
   const rec=await db.prepare('DELETE FROM zonaok_admin_devices_v1 WHERE id=? RETURNING id').bind(p.id).first();
   if(rec)await db.prepare('DELETE FROM zonaok_admin_code_managers_v1 WHERE id=?').bind(p.id).run();
   return rec?reply({confirmed:true,action:'revoke'},200,origin):err('not_found',404);
  }
  return err('payload',400);
 }catch{return err('storage_unavailable',503);}
}

export default {async fetch(req,env){
 const origin=req.headers.get('origin')||'', url=new URL(req.url);
 const err=(error,status)=>reply({error},status,origin);
 if(url.pathname==='/v1/admin-device')return adminDeviceRoute(req,env,origin,url);
 if(url.pathname==='/v1/contact')return contactRoute(req,env,origin,url);
 if(url.pathname==='/v1/profile-sync')return profileSyncRoute(req,env,origin,url);
 if(url.pathname==='/v1/photos')return publicPhotoRoute(req,env,origin,url);
 if(url.pathname==='/v1/tournaments')return tournamentRoute(req,env,origin,url);
 const privateMatch=/^\/v1\/private-backups\/(friendlies|trainings)$/.exec(url.pathname);
 if(privateMatch&&!url.search)return privateBackup(req,env,origin,privateMatch[1]);
 const match=url.pathname==='/v1/friendlies';
 if((!match&&url.pathname!=='/v1/trainings')||url.search)return err('not_found',404);
 const schema=match?friendlySchema:trainingsSchema;
 if(req.method==='OPTIONS')return origins.has(origin)?new Response(null,{status:204,headers:headersFor(origin)}):err('origin',403);
 if(req.method==='POST'&&!origins.has(origin))return err('origin',403);
 if(!['GET','POST'].includes(req.method))return err('method',405);
 const auth=req.method==='POST'?await authenticate(req,env):null;
 if(req.method==='POST'&&!auth)return err('permission',401);
 if(!env.TRAININGS)return err('storage',503);
 try{
   if(req.method==='GET'){
     const {results}=await env.TRAININGS.prepare("SELECT id,data FROM public_trainings WHERE (substr(id,1,7)='friend:')=? ORDER BY day,time,id LIMIT 1500").bind(+match).all();
     const rows=[],removed=[];
     for(const r of results){const data=JSON.parse(r.data);if(data?.deleted)removed.push(match?r.id.slice(7):r.id);else rows.push(data?.record||data);}
     return reply({schema,rows,removed,capabilities:{cardDetails:true,...(match?{publicMatchDetail:1}:{training3x3:true,customCardColors:true,campus:true})}},200,origin);
   }
   if((req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('content_type',415);
   const payload=await body(req, match?48000:70000);
   if(!payload||typeof payload!=='object'||Array.isArray(payload))return err('payload',400);
   if(payload.action==='verify'&&Object.keys(payload).length===1){
     const canLink=env.ADMIN_DEVICE_PAIRING==='yes'&&await canIssueAdminCode(env.TRAININGS,auth,origin,Math.floor(Date.now()/1000));
     return reply({confirmed:true,action:'verify',role:auth.role,...(auth.device?{publicEditor:true}:{}),...(canLink?{canLinkAdmin:true}:{}),...(auth.master?{canManageAdminDevices:true}:{})},200,origin);
   }
   if(payload.action==='invite'&&Object.keys(payload).length===1){
     if(!auth.master)return err('permission',403);
     const owner=encode64(crypto.getRandomValues(new Uint8Array(32))),expires=Math.floor(Date.now()/1000)+180*86400;
     const proof=await crypto.subtle.sign('HMAC',await importKey(env.TRAINING_PUBLISH_KEY),enc.encode('ZonaOK organizer:v1:'+owner+'.'+expires));
     return reply({confirmed:true,action:'invite',token:'z1.'+owner+'.'+expires+'.'+encode64(proof)},200,origin);
   }
   if(payload.action==='mine'&&Object.keys(payload).length===1){
     const x=await env.TRAININGS.prepare("SELECT id FROM public_trainings WHERE json_extract(data,'$.owner')=? AND json_extract(data,'$.deleted') IS NULL LIMIT 1000").bind(auth.owner).all();
     return reply({confirmed:true,action:'mine',role:auth.role,trainingIds:x.results.map(r=>r.id).filter(id=>!id.startsWith('friend:')),friendlyIds:x.results.map(r=>r.id).filter(id=>id.startsWith('friend:')).map(id=>id.slice(7))},200,origin);
   }
   if(!match&&payload.action==='campus'){
     const changed=await campusSave(env.TRAININGS,auth,payload);
     if(changed.error)return err(changed.error,changed.status);
     return reply({confirmed:true,action:'campus',campusId:payload.campusId,rows:changed.rows},200,origin);
   }
   if(payload.action==='remove'&&Object.keys(payload).length===2&&typeof payload.id==='string'&&idRe.test(payload.id)){
     const id=(match?'friend:':'')+payload.id;
     const result=await env.TRAININGS.prepare("UPDATE public_trainings SET signature='removed:'||id,data=json_object('deleted',1,'owner',json_extract(data,'$.owner')) WHERE id=? AND json_extract(data,'$.record.campusId') IS NULL AND (?=1 OR json_extract(data,'$.owner')=?) RETURNING id").bind(id,+(auth.role==='admin'),auth.owner).first();
     if(!result)return err('permission_or_missing',403);
     return reply({confirmed:true,action:'remove',id:payload.id},200,origin);
   }
   if(payload.action!=='upsert'||Object.keys(payload).length!==2)return err('action',400);
   const event=match?friendly(payload.match):training(payload.training);
   if(!event||(!match&&event.campusId))return err(match?'friendly':'training',422);
   const sideKey=t=>[t.scope,normalize(t.category),normalize(t.name)].join('|');
   const signature=match?['friend:',sideKey(event.home),sideKey(event.away),event.date,event.time,normalize(event.category)].join('|'):
     [event.type,event.date,event.time,normalize(event.venue),normalize(event.category)].join('|');
   const storageId=(match?'friend:':'')+event.id;
   const detailRev=match?event.detail?.revision??0:0;
   // Old clients cannot silently replace a record whose shared match detail has a revision.
   // Writing details to a legacy static fixture requires an admin; an owner may update a registered fixture.
   if(match&&detailRev){
     const established=await env.TRAININGS.prepare("SELECT id FROM public_trainings WHERE id=? AND json_extract(data,'$.deleted') IS NULL AND (?=1 OR json_extract(data,'$.owner')=?)").bind(storageId,+(auth.role==='admin'),auth.owner).first();
     if(!established&&(auth.role!=='admin'||detailRev!==1))return err('permission_or_conflict',403);
   }
   const result=await env.TRAININGS.prepare(`INSERT INTO public_trainings (id,signature,day,time,data) SELECT ?,?,?,?,json_object('owner',?,'record',json(?)) WHERE EXISTS(SELECT 1 FROM public_trainings WHERE id=?) OR ((SELECT COUNT(*) FROM public_trainings WHERE (substr(id,1,7)='friend:')=? AND json_extract(data,'$.deleted') IS NULL)<500 AND (SELECT COUNT(*) FROM public_trainings WHERE (substr(id,1,7)='friend:')=?)<1500) ON CONFLICT(id) DO UPDATE SET signature=excluded.signature,day=excluded.day,time=excluded.time,data=json_object('owner',COALESCE(json_extract(public_trainings.data,'$.owner'),'admin'),'record',json_patch(json(?),json_patch(
   CASE WHEN json_type(excluded.data,'$.record.cardColor') IS NULL AND json_type(public_trainings.data,'$.record.cardColor')='text' THEN json_object('cardColor',json_extract(public_trainings.data,'$.record.cardColor')) ELSE '{}' END,
   CASE WHEN COALESCE(json_extract(excluded.data,'$.record.allDay'),0)=0 AND json_type(excluded.data,'$.record.durationMinutes') IS NULL AND json_type(public_trainings.data,'$.record.durationMinutes')='integer' THEN json_object('durationMinutes',json_extract(public_trainings.data,'$.record.durationMinutes')) ELSE '{}' END
 ))) WHERE json_extract(public_trainings.data,'$.deleted') IS NULL AND json_extract(public_trainings.data,'$.record.campusId') IS NULL AND (?=1 OR json_extract(public_trainings.data,'$.owner')=?) AND
   ((?=0 AND json_extract(public_trainings.data,'$.record.detail.revision') IS NULL) OR
    (?=1+COALESCE(json_extract(public_trainings.data,'$.record.detail.revision'),0) AND
      signature=excluded.signature)) RETURNING data`).bind(storageId,signature,event.date,event.time,auth.owner,JSON.stringify(event),storageId,+match,+match,JSON.stringify(event),+(auth.role==='admin'),auth.owner,detailRev,detailRev).first();
   if(!result)return err(detailRev?'permission_or_conflict':'permission_or_capacity',detailRev?409:403);
   return reply({confirmed:true,action:'upsert',id:event.id,[match?'match':'training']:JSON.parse(result.data).record},200,origin);
 }catch(e){if(String(e?.message).includes('UNIQUE constraint failed'))return err('duplicate',409);return err('storage',503);}
}};



