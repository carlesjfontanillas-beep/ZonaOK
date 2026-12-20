const origins=new Set(['https://carlesjfontanillas-beep.github.io','https://zonaok.github.io']);
const service='https://zonaok-trainings.carles-j-fontanillas.workers.dev';
const routes=new Set(['/v1/trainings','/v1/friendlies']);
const MAX=48000;
function reply(status,error,origin=''){
 const headers=new Headers({'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Vary':'Origin'});
 if(origins.has(origin))headers.set('Access-Control-Allow-Origin',origin);
 return new Response(JSON.stringify(error?{error}:{service:'zonaok-public-friendlies',transport:'service-binding',version:1}),{status,headers});
}
async function body(req){
 const reader=req.body?.getReader();
 if(!reader)return null;
 const decode=new TextDecoder('utf-8',{fatal:true});
 let len=0,txt='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   len+=value.byteLength;if(len>MAX){await reader.cancel();return null}
   txt+=decode.decode(value,{stream:true});
  }
  return JSON.parse(txt+decode.decode());
 }catch{return null;}
}
export default {async fetch(req,env){
 const url=new URL(req.url),path=url.pathname,origin=req.headers.get('Origin')||'';
 if(req.method==='GET'&&path==='/health'&&!url.search)return reply(env.ZONAOK_TRAININGS?200:503,env.ZONAOK_TRAININGS?'':'not_ready');
 if(!routes.has(path)||url.search)return reply(404,'route',origin);
 if(!['GET','OPTIONS','POST'].includes(req.method))return reply(405,'method',origin);
 if(req.method==='GET'&&path!=='/v1/friendlies')return reply(405,'method',origin);
 if((req.method!=='GET'||origin)&&!origins.has(origin))return reply(403,'origin',origin);
 if(!env.ZONAOK_TRAININGS)return reply(503,'not_ready',origin);
 const headers=new Headers();
 for(const h of ['Origin','Access-Control-Request-Method','Access-Control-Request-Headers']){
  const v=req.headers.get(h);if(v)headers.set(h,v);
 }
 let payload;
 if(req.method==='POST'){
  const authorization=req.headers.get('Authorization');
  if(!authorization)return reply(401,'permission',origin);
  if(req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply(415,'content_type',origin);
  const p=await body(req);
  if(!p||Array.isArray(p)||typeof p!=='object')return reply(400,'payload',origin);
  if(path==='/v1/trainings'?!['verify','mine'].includes(p.action)||Object.keys(p).length!==1
    :p.action!=='upsert'||Object.keys(p).length!==2||!p.match||typeof p.match!=='object')return reply(400,'action',origin);
  headers.set('Authorization',authorization);
  headers.set('Content-Type','application/json');
  payload=JSON.stringify(p);
 }
 try{
  // Use Cloudflare's same-account binding, never network fetch to a caller-supplied URL.
  // The existing worker authenticates and enforces ownership; this layer does not store data or keys.
  const result=await env.ZONAOK_TRAININGS.fetch(new Request(service+path,{method:req.method,headers,body:payload,redirect:'manual'}));
  if(result.status>=300&&result.status<400)return reply(502,'upstream_redirect',origin);
  const out=new Headers(result.headers);
  out.delete('Set-Cookie');out.set('Cache-Control','no-store');
  return new Response(result.body,{status:result.status,headers:out});
 }catch{return reply(503,'upstream_unavailable',origin);}
}};
