const schema='zonaok-torneigs-publics-v1';
const url=new URL('./zonaok-torneigs-publics.json',import.meta.url);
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
  if(!res.ok)throw Error('No s’ha pogut llegir el catàleg públic de torneigs.');
  const packet=parsePublicTournaments(await res.json());
  if(remote&&(!Number.isSafeInteger(packet.revision)||packet.revision<0))throw Error('Revisió del catàleg no vàlida.');
  return packet;
 }finally{clearTimeout(timer);}
}
export const ZonaOKLoadPublicTournaments=()=>{
 if(inFlight)return inFlight;
 if(last&&Date.now()-checkedAt<25000)return Promise.resolve(last);
 inFlight=catalogueFetch(service,3600,true).then(packet=>{
  if(!serviceLast||packet.revision>=serviceLast.revision)serviceLast=packet;
  return serviceLast;
 }).catch(()=>serviceLast||catalogueFetch(url,8000,false)).then(packet=>{
  last=packet;checkedAt=Date.now();return last;
 }).catch(error=>{if(last)return last;throw error;}).finally(()=>{inFlight=null;});
 return inFlight;
};
if(typeof window!=='undefined')window.ZonaOKLoadPublicTournaments=ZonaOKLoadPublicTournaments;
