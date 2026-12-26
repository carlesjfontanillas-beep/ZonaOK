const ORIGIN = "https://carlesjfontanillas-beep.github.io";
const K = 1024;
const ALPHA = 0.7213 / (1 + 1.079 / K);
const encoder = new TextEncoder();

function response(data, status = 200, origin = ORIGIN) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "access-control-allow-origin": origin, "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization", "vary": "Origin",
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer"
  }});
}
function safe(v, max = 80) { return typeof v === "string" ? v.trim().slice(0,max).replace(/[\u0000-\u001f<>]/g, "") : ""; }
function dayString(d) { const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Madrid",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value])); return p.year+"-"+p.month+"-"+p.day; }
function range(period) {
  const today=dayString(new Date());
  const start=new Date(today+"T12:00:00Z");
  if (period === "today") {}
  else if (period === "week") { const dow = (start.getUTCDay()+6)%7; start.setUTCDate(start.getUTCDate()-dow); }
  else if (period === "month") start.setUTCDate(1);
  else if (period === "year") start.setUTCMonth(0,1);
  else if (period === "all") start.setUTCFullYear(2000,0,1);
  else return null;
  return [dayString(start), today];
}
function estimate(registers) {
  const m=registers.length; let sum=0, zeros=0;
  for (const x of registers) { sum += 2**(-x); if (!x) zeros++; }
  let e=ALPHA*m*m/sum;
  if (e <= 2.5*m && zeros) e=m*Math.log(m/zeros);
  return Math.max(0,Math.round(e));
}
async function updateSketch(db, day, deviceId) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(deviceId)));
  const n = BigInt("0x" + Array.from(digest.slice(0,8), b=>b.toString(16).padStart(2,"0")).join(""));
  const index = Number(n >> 54n);
  const tail = n & ((1n<<54n)-1n);
  let rank=1;
  while (rank <= 54 && ((tail >> BigInt(54-rank)) & 1n) === 0n) rank++;
  const row = await db.prepare("SELECT registers FROM daily_device_sketch WHERE day=?").bind(day).first();
  let regs = row ? Array.from(atob(row.registers), c=>c.charCodeAt(0)) : Array(K).fill(0);
  if (rank > regs[index]) { regs[index]=rank; const bin=String.fromCharCode(...regs); const encoded=btoa(bin);
    await db.prepare("INSERT INTO daily_device_sketch(day,registers) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET registers=excluded.registers").bind(day,encoded).run(); }
}
function auth(request, env) {
  const token=env.ADMIN_TOKEN;
  const supplied=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if (!token || supplied.length !== token.length) return false;
  let diff=0; for(let i=0;i<token.length;i++) diff |= token.charCodeAt(i)^supplied.charCodeAt(i);
  return diff===0;
}
const statsWorker = { async scheduled(controller, env) { if (!env.DB) return; await env.DB.prepare("DELETE FROM daily_opens WHERE day < date('now', '-13 months')").run(); await env.DB.prepare("DELETE FROM daily_device_sketch WHERE day < date('now', '-13 months')").run(); await env.DB.prepare("DELETE FROM daily_device_visits WHERE day < date('now', '-13 months')").run(); }, async fetch(request, env) {
  const origin=request.headers.get("origin") || "";
  if (origin && origin !== ORIGIN && origin !== "https://zonaok.github.io") return response({error:"forbidden"},403,ORIGIN);
  if (request.method === "OPTIONS") return new Response(null,{status:204,headers:{"access-control-allow-origin":ORIGIN,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type, authorization","access-control-max-age":"86400","vary":"Origin"}});
  const url=new URL(request.url);
  if (url.pathname === "/health" && request.method === "GET") return response({ok:true,service:"zonaok-stats"});
  if (url.pathname === "/collect" && request.method === "POST") {
    if (!env.DB) return response({error:"unavailable"},503);
    const length=Number(request.headers.get("content-length")||0);
    if(length>512) return response({error:"too_large"},413);
    let b; try { const raw=await request.text(); if(raw.length>512)return response({error:"too_large"},413); b=JSON.parse(raw); } catch { return response({error:"invalid"},400); }
    if (b?.consent !== true || b.consentVersion !== "daily-v3" || typeof b.deviceId !== "string" || !/^[0-9a-f-]{36}$/i.test(b.deviceId) || typeof b.pwa !== "boolean") return response({error:"consent_required"},400);
    const ua=request.headers.get("user-agent")||"";
    const tablet=/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua)&&!/Mobile/i.test(ua));
    const device=tablet?"tablet":/iPhone|iPod/i.test(ua)?"iphone":/Android/i.test(ua)?"android":"computer";
    const client=b.pwa===true?"pwa":"browser";
    const cf=request.cf||{};
    const country=safe(cf.country,2).toUpperCase()||"unknown";
    const region=safe(cf.regionCode||cf.region,60)||"unknown";
    const city=safe(cf.city,80)||"unknown";
    const day=dayString(new Date());
    await env.DB.prepare("INSERT INTO daily_opens(day,device,client,country,region,city,opens) VALUES(?,?,?,?,?,?,1) ON CONFLICT(day,device,client,country,region,city) DO UPDATE SET opens=opens+1").bind(day,device,client,country,region,city).run();
    const dailyDigest=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(b.deviceId+"|"+day)));
    const dailyHash=Array.from(dailyDigest,b=>b.toString(16).padStart(2,"0")).join("");
    await env.DB.prepare("INSERT INTO daily_device_visits(day,id_hash,device,client,consent_version) VALUES(?,?,?,?,?) ON CONFLICT(day,id_hash) DO UPDATE SET device=excluded.device,client=excluded.client,consent_version=excluded.consent_version").bind(day,dailyHash,device,client,"daily-v3").run();
    await updateSketch(env.DB,day,b.deviceId);
    return response({ok:true},202);
  }
  if (url.pathname === "/admin" && request.method === "GET") {
    if (!auth(request,env)) return response({error:"unauthorized"},401);
    if (!env.DB) return response({error:"unavailable"},503);
    const period=url.searchParams.get("period")||"today", r=range(period);
    if (!r) return response({error:"invalid_period"},400);
    const [from,to]=r;
    const rows=(await env.DB.prepare("SELECT day,device,client,country,region,city,opens FROM daily_opens WHERE day>=? AND day<=? ORDER BY day").bind(from,to).all()).results||[];
    const sketches=(await env.DB.prepare("SELECT registers FROM daily_device_sketch WHERE day>=? AND day<=?").bind(from,to).all()).results||[];
    const merged=Array(K).fill(0);
    for (const row of sketches) { const regs=Array.from(atob(row.registers),c=>c.charCodeAt(0)); for(let i=0;i<K;i++) if(regs[i]>merged[i]) merged[i]=regs[i]; }
    const exactRows=(await env.DB.prepare("SELECT day,COUNT(*) AS devices FROM daily_device_visits WHERE consent_version='daily-v3' AND day>=? AND day<=? GROUP BY day").bind(from,to).all()).results||[];
    const exactByDay=new Map(exactRows.map(x=>[x.day,x.devices]));
    const today=dayString(new Date());
    const opens=rows.reduce((n,x)=>n+x.opens,0);
    const dims={device:{},client:{}};
    for(const row of rows){dims.device[row.device]=(dims.device[row.device]||0)+row.opens;dims.client[row.client]=(dims.client[row.client]||0)+row.opens;}
    const group=(key)=>{const m=new Map();for(const x of rows){const label=x[key];m.set(label,(m.get(label)||0)+x.opens)}return [...m].filter(([,n])=>n>=5).map(([label,opens])=>({label,opens})).sort((a,b)=>b.opens-a.opens)};
    const byDay=new Map();for(const x of rows)byDay.set(x.day,(byDay.get(x.day)||0)+x.opens);
    const geography={country:group("country"),region:group("region"),city:group("city")};
    return response({period,from,to,opens,devicesEstimated:estimate(merged),devicesToday:exactByDay.get(today)||0,devicesNote:"Recompte diari exacte per dispositius amb consentiment; hash aleatori amb sal de dia. La unió del període continua sent una estimació agregada.",devicesByType:dims.device,clientTypes:dims.client,series:[...byDay].map(([day,opens])=>({day,opens,devices:exactByDay.has(day)?exactByDay.get(day):null})),geography,privacyThreshold:5});
  }
  return response({error:"not_found"},404);
}};

// Parallel deployment: only the two ZonaOK origins, preserving all handler checks and bindings.
const originalZonaOKFetch = statsWorker.fetch.bind(statsWorker);
statsWorker.fetch = async (request, env, ctx) => {
  const res = await originalZonaOKFetch(request, env, ctx);
  if (request.headers.get("Origin") !== "https://zonaok.github.io" || res.headers.get("Access-Control-Allow-Origin") !== ORIGIN) return res;
  const headers = new Headers(res.headers);
  headers.set("Access-Control-Allow-Origin", "https://zonaok.github.io");
  return new Response(res.body, {status:res.status,statusText:res.statusText,headers});
};
export default statsWorker;
