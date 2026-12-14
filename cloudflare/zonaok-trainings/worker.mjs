const origins=new Set(['https://carlesjfontanillas-beep.github.io','https://zonaok.github.io']);
const schema='zonaok-entrenaments-v1', route='/v1/trainings';
const types=new Set(['Club o equip','Selecció catalana','Selecció espanyola','Selecció territorial','Tecnificació','Altres entrenaments']);
const cats=new Set(['','Prebenjamí','Benjamí','Aleví','Infantil','Juvenil','Júnior','MiniFem','FEM 13','FEM 15','FEM 17','FEM 19','Veterans','Sènior']);
const keyRe=/^[A-Za-z0-9_-]{43}$/;
const idRe=/^[a-zA-Z0-9-]{12,60}$/;
const normalize=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const headersFor=(origin)=>({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff',
 ...(origins.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'}:{})});
function reply(data,status,origin){return new Response(JSON.stringify(data),{status,headers:headersFor(origin)});}
function training(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const {id,type,date,time,category='',venue,allDay}=input;
 if(Object.keys(input).some(k=>!['id','type','date','time','category','venue','allDay'].includes(k)))return null;
 if(typeof id!=='string'||!idRe.test(id)||!types.has(type)||!cats.has(category))return null;
 if(typeof date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(date))return null;
 const d=new Date(date+'T12:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return null;
 if(typeof time!=='string'||(allDay===true?time!=='':!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)))return null;
 if(allDay!==undefined&&typeof allDay!=='boolean')return null;
 if(typeof venue!=='string'||venue.length>160||/[<>\p{Cc}\p{Cf}]/u.test(venue)||!normalize(venue))return null;
 return {id,type,date,time,venue:venue.trim(),category,...(allDay===true?{allDay:true}:{})};
}
async function authenticate(req,env){
 const secret=env.TRAINING_PUBLISH_KEY;
 const auth=req.headers.get('authorization')||'';
 if(typeof secret!=='string'||!keyRe.test(secret)||!auth.startsWith('Bearer '))return false;
 const supplied=auth.slice(7);
 if(!keyRe.test(supplied))return false;
 const encoder=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const challenge=encoder.encode('ZonaOK:public-training:v1');
 const otherKey=await crypto.subtle.importKey('raw',encoder.encode(supplied),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return await crypto.subtle.verify('HMAC',key,await crypto.subtle.sign('HMAC',otherKey,challenge),challenge);
}
async function body(req){
 const reader=req.body?.getReader();if(!reader)return null;
 const chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>2048){await reader.cancel();return null;}chunks.push(value);}
   const raw=new Uint8Array(total);let at=0;for(const c of chunks){raw.set(c,at);at+=c.length;}
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return null;}
}
export default {async fetch(req,env){
 const origin=req.headers.get('origin')||'', url=new URL(req.url);
 const err=(error,status)=>reply({error},status,origin);
 if(url.pathname!==route||url.search)return err('not_found',404);
 if(req.method==='OPTIONS')return origins.has(origin)?new Response(null,{status:204,headers:headersFor(origin)}):err('origin',403);
 if(req.method==='POST'&&!origins.has(origin))return err('origin',403);
 if(!['GET','POST'].includes(req.method))return err('method',405);
 if(req.method==='POST'&&!await authenticate(req,env))return err('permission',401);
 if(!env.TRAININGS)return err('storage',503);
 try{
   if(req.method==='GET'){
     const {results}=await env.TRAININGS.prepare('SELECT data FROM public_trainings ORDER BY day,time,id LIMIT 500').all();
     return reply({schema,rows:results.map(r=>JSON.parse(r.data))},200,origin);
   }
   if((req.headers.get('content-type')||'').split(';')[0]!=='application/json')return err('content_type',415);
   const payload=await body(req);
   if(!payload||typeof payload!=='object'||Array.isArray(payload))return err('payload',400);
   if(payload.action==='verify'&&Object.keys(payload).length===1)return reply({confirmed:true,action:'verify'},200,origin);
   if(payload.action!=='upsert'||Object.keys(payload).length!==2)return err('action',400);
   const event=training(payload.training);
   if(!event)return err('training',422);
   const signature=[event.type,event.date,event.time,normalize(event.venue),normalize(event.category)].join('|');
   const data=JSON.stringify(event);
   const result=await env.TRAININGS.prepare('INSERT INTO public_trainings (id,signature,day,time,data) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM public_trainings WHERE id=?) OR (SELECT COUNT(*) FROM public_trainings)<500 ON CONFLICT(id) DO UPDATE SET signature=excluded.signature,day=excluded.day,time=excluded.time,data=excluded.data RETURNING data').bind(event.id,signature,event.date,event.time,data,event.id).first();
   if(!result)return err('capacity',409);
   return reply({confirmed:true,action:'upsert',id:event.id,training:JSON.parse(result.data)},200,origin);
 }catch(e){if(String(e?.message).includes('UNIQUE constraint failed'))return err('duplicate',409);return err('storage',503);}
}};
