const schema='zonaok-torneigs-publics-v1';
const url=new URL('./zonaok-torneigs-publics.json?v=20261227-horta-feed1',import.meta.url);
const idPattern=/^[a-z0-9][a-z0-9-]{0,59}$/i;
let last=null,inFlight=null,checkedAt=0;

export function parsePublicTournaments(data){
 if(data?.schema!==schema||!Array.isArray(data.tournaments))throw Error('Catàleg públic de torneigs no vàlid.');
 const ids=new Set();
 for(const program of data.tournaments){
  if(!program||typeof program.id!=='string'||!idPattern.test(program.id)||ids.has(program.id)||
     typeof program.name!=='string'||!program.name.trim()||typeof program.location!=='string'||
     !program.directory||!Number.isSafeInteger(program.revision)||program.revision<0||
     !Array.isArray(program.categories)||program.categories.some(c=>!c||typeof c.id!=='string'||!Array.isArray(c.fixtures)))throw Error('Programa públic de torneig no vàlid.');
  ids.add(program.id);
 }
 return data;
}

const service='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/tournaments?catalogue=1';
let serviceLast=null;
async function catalogueFetch(src,timeout,remote){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
 try{
  const res=await fetch(src,{cache:'no-store',credentials:'omit',signal:ctrl.signal});
  if(!res.ok)throw Object.assign(Error('No s’ha pogut llegir el catàleg públic de torneigs.'),{legacy:remote&&[400,404].includes(res.status)});
  const raw=await res.json();
  if(remote&&raw?.schema==='zonaok-torneigs-v1')throw Object.assign(Error('El servei encara no ofereix el catàleg canònic.'),{legacy:true});
  const packet=parsePublicTournaments(raw);
  if(remote&&(!Number.isSafeInteger(packet.revision)||packet.revision<0))throw Error('Revisió del catàleg no vàlida.');
  return packet;
 }finally{clearTimeout(timer);}
}
export async function readTournamentService(){
 const packet=await catalogueFetch(service,8000,true);
 if(serviceLast&&packet.revision<serviceLast.revision)throw Error('No es pot verificar l’última revisió del programa públic.');
 serviceLast=packet;checkedAt=0;
 return packet;
}
export function invalidateTournamentCatalogue(){checkedAt=0;}
// Imported scoreboard results are authoritative for matching fixtures only. The D1 catalogue
// remains the sole editable programme; the published seed supplies confirmed official scores.
function confirmedCaldes(packet,seed){
 const id='patins-de-gel-4x4-caldes-2026',source=seed?.tournaments?.find(t=>t.id===id);
 if(!source)return packet;
 const fields=['homeScore','awayScore','homePoints','awayPoints','directWinner','homeDirect','awayDirect','winner','confirmedScore','scoreSource','lockedSides'];
 return {...packet,tournaments:packet.tournaments.map(t=>{
  if(t.id!==id)return t;
  const categories=t.categories.map(c=>{
   const official=source.categories.find(x=>x.id===c.id);
   if(!official)return c;
   const byId=new Map(official.fixtures.filter(f=>f.confirmedScore===true||f.confirmedPairing===true).map(f=>[f.id,f]));
   const teams=[...(c.groups?.A||[]),...(c.groups?.B||[])],ranks={...(c.ranks||{})};
   for(const g of ['A','B']){
    const r=official.ranks?.[g],group=c.groups?.[g];
    if(Array.isArray(r)&&Array.isArray(group)&&r.length===group.length&&new Set(r).size===r.length&&r.every(n=>group.includes(n)))ranks[g]=r;
   }
   return {...c,points:official.points,...(Object.keys(ranks).length?{ranks}:{}),fixtures:c.fixtures.map(f=>{
    const v=byId.get(f.id);
    if(!v||v.date!==f.date||v.time!==f.time||v.phase!==f.phase)return f;
    const pairing=v.confirmedPairing===true&&teams.includes(v.home)&&teams.includes(v.away)&&v.home!==v.away&&!/^Grup /i.test(f.phase)&&
      ((f.home?.startsWith('@')&&f.away?.startsWith('@'))||(v.home===f.home&&v.away===f.away));
    if(!pairing&&(v.home!==f.home||v.away!==f.away))return f;
    return {...f,...(pairing?{home:v.home,away:v.away,confirmedPairing:true,pairingSource:v.pairingSource}:{}),...(v.confirmedScore===true?Object.fromEntries(fields.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]])):{})};
   })};
  });
  const regulation=t.regulation&&source.regulation?{...t.regulation,sections:t.regulation.sections.map(section=>section.title==='Format i classificació'?{...section,items:section.items.map(item=>item.startsWith('Puntuació, desempats,')?source.regulation.sections.find(s=>s.title===section.title).items[2]:item)}:section)}:t.regulation;
  return {...t,categories,regulation};
 })};
}
// Horta results come from the organizer's verified import, not from editable programme storage.
const hortaURL=new URL('./torneig-horta-2027-resultats.json',import.meta.url);
let seedLast=null,hortaLast=null;
async function hortaFetch(){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),3000);
 try{
  const res=await fetch(hortaURL,{cache:'no-store',credentials:'omit',signal:ctrl.signal});
  if(!res.ok)throw Error('Resultats Horta no disponibles.');
  const raw=await res.json();
  if(raw?.schema!=='zonaok-torneig-resultats-v1'||!Array.isArray(raw.rows)||!raw.ranks||typeof raw.ranks!=='object'||Array.isArray(raw.ranks))throw Error('Resultats Horta no vàlids.');
  return raw;
 }finally{clearTimeout(timer);}
}
function confirmedHorta(packet,seed,feed){
 const id='vi-nadal-horta-2027',source=seed?.tournaments?.find(t=>t.id===id);
 if(!source||feed?.schema!=='zonaok-torneig-resultats-v1'||!Array.isArray(feed.rows)||!feed.ranks||typeof feed.ranks!=='object'||Array.isArray(feed.ranks))return packet;
 const perm=(r,g)=>Array.isArray(r)&&Array.isArray(g)&&g.length>1&&r.length===g.length&&new Set(r).size===r.length&&r.every(n=>g.includes(n));
 const score=r=>r&&[r.homeScore,r.awayScore].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99);
 return {...packet,tournaments:packet.tournaments.map(t=>{
  if(t.id!==id)return t;
  const previous=t.officialResults?.schema==='zonaok-torneig-resultats-v1'?t.officialResults:{ranks:{},rows:[]};
  const ranks={...(previous.ranks||{})},rows=new Map((previous.rows||[]).map(r=>[r.id,r]));
  const counts=new Map();
  for(const r of feed.rows)if(typeof r?.id==='string')counts.set(r.id,(counts.get(r.id)||0)+1);
  const incoming=new Map(feed.rows.filter(r=>r&&counts.get(r.id)===1&&score(r)&&typeof r.home==='string'&&typeof r.away==='string'&&r.home!==r.away&&(!Object.hasOwn(r,'winner')||['home','away'].includes(r.winner))).map(r=>[r.id,r]));
  for(const c of t.categories){
   const b=source.categories.find(x=>x.id===c.id);
   if(!b)continue;
   const teams=[...(c.groups?.A||[]),...(c.groups?.B||[])],confirmed={...(ranks[c.id]||{})};
   for(const g of ['A','B']){
    const r=feed.ranks?.[c.id]?.[g],group=c.groups?.[g];
    if(perm(group,b.groups?.[g])&&perm(r,group))confirmed[g]=r;
   }
   if(Object.keys(confirmed).length)ranks[c.id]=confirmed;
   const fixtures=new Map(c.fixtures.map(f=>[f.id,f])),original=new Map(b.fixtures.map(f=>[f.id,f]));
   const resolved=new Map(),resolving=new Set();
   function resolve(f){
    if(!f||resolving.has(f.id))return null;
    if(resolved.has(f.id))return resolved.get(f.id);
    resolving.add(f.id);
    const team=ref=>{
     if(typeof ref!=='string')return null;
     if(!ref.startsWith('@'))return teams.includes(ref)?ref:null;
     const gr=/^@([AB])([1-9]\d*)$/.exec(ref);
     if(gr)return perm(confirmed[gr[1]],c.groups?.[gr[1]])?confirmed[gr[1]][+gr[2]-1]||null:null;
     const ko=/^@(guany|perd):(.+)$/.exec(ref),prior=ko&&resolve(fixtures.get(ko[2]));
     return prior?.winner?(ko[1]==='guany'?prior.winner:prior.loser):null;
    };
    const h=team(f.home),a=team(f.away),r=incoming.get(f.id),old=original.get(f.id);
    // A changed fixture is not the same organizer fixture. Keep it editable and do not attach stale scores.
    const sameFixture=old&&['date','time','venue','phase','home','away'].every(k=>old[k]===f[k]);
    if(sameFixture&&h&&a&&h!==a&&r?.home===h&&r.away===a){
     const result={id:f.id,home:h,away:a,homeScore:r.homeScore,awayScore:r.awayScore};
     if(r.homeScore===r.awayScore&&['home','away'].includes(r.winner))result.winner=r.winner;
     rows.set(f.id,result);
    }
    const candidate=rows.get(f.id);
    const result=f.confirmedScore===true&&score(f)&&(!f.lockedSides||f.lockedSides.home===h&&f.lockedSides.away===a)?f:
      h&&a&&h!==a&&candidate?.home===h&&candidate.away===a&&score(candidate)?candidate:null;
    const winner=result?(result.homeScore>result.awayScore?h:result.homeScore<result.awayScore?a:result.winner==='home'?h:result.winner==='away'?a:null):null;
    const x={winner,loser:winner===h?a:winner===a?h:null};
    resolving.delete(f.id);resolved.set(f.id,x);return x;
   }
   for(const f of c.fixtures)resolve(f);
  }
  return {...t,officialResults:{schema:'zonaok-torneig-resultats-v1',ranks,rows:[...rows.values()]}};
 })};
}
export const ZonaOKLoadPublicTournaments=()=>{
 if(inFlight)return inFlight;
 if(last&&Date.now()-checkedAt<25000)return Promise.resolve(last);
 inFlight=Promise.allSettled([catalogueFetch(service,3600,true),catalogueFetch(url,4000,false),hortaFetch()]).then(([remote,seed,horta])=>{
  if(remote.status==='fulfilled'&&(!serviceLast||remote.value.revision>=serviceLast.revision))serviceLast=remote.value;
  if(seed.status==='fulfilled')seedLast=seed.value;
  if(horta.status==='fulfilled')hortaLast=horta.value;
  const packet=serviceLast||seedLast||last;
  if(!packet)throw remote.reason||seed.reason||Error('Catàleg no disponible.');
  return confirmedHorta(confirmedCaldes(packet,seedLast),seedLast,hortaLast);
 }).then(packet=>{
  last=packet;checkedAt=Date.now();return last;
 }).catch(error=>{if(last)return last;throw error;}).finally(()=>{inFlight=null;});
 return inFlight;
};
if(typeof window!=='undefined')window.ZonaOKLoadPublicTournaments=ZonaOKLoadPublicTournaments;
