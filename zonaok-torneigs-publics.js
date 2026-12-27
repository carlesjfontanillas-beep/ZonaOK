const schema='zonaok-torneigs-publics-v1';
const url=new URL('./zonaok-torneigs-publics.json?v=20261227-caldes-final1',import.meta.url);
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
 serviceLast=packet;last=packet;checkedAt=Date.now();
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
export const ZonaOKLoadPublicTournaments=()=>{
 if(inFlight)return inFlight;
 if(last&&Date.now()-checkedAt<25000)return Promise.resolve(last);
 inFlight=catalogueFetch(service,3600,true).then(packet=>{
  if(!serviceLast||packet.revision>=serviceLast.revision)serviceLast=packet;
  return catalogueFetch(url,4000,false).then(seed=>confirmedCaldes(serviceLast,seed)).catch(()=>last&&last.revision===serviceLast.revision?last:serviceLast);
 }).catch(()=>last||serviceLast||catalogueFetch(url,8000,false)).then(packet=>{
  last=packet;checkedAt=Date.now();return last;
 }).catch(error=>{if(last)return last;throw error;}).finally(()=>{inFlight=null;});
 return inFlight;
};
if(typeof window!=='undefined')window.ZonaOKLoadPublicTournaments=ZonaOKLoadPublicTournaments;
