'use strict';
// Player-card lookup: only official public roster observations. Memberships are
// directory entries, not evidence that a player appeared or earned zero cards.
function createLookup(fed,season,source,asOf){
 const players=new Map(),teams=[],ref=new Map();
 function team(rec,side){
  const k=rec.teams[side]+'|'+rec.competition;
  if(!ref.has(k)){ref.set(k,teams.length);teams.push([rec.teams[side],side?rec.away:rec.home,rec.competition,rec.category]);}
  return ref.get(k);
 }
 function member(pid,name,rec,side){
  if(!pid||!name||!rec?.teams?.[side]||!rec.competition)return null;
  let p=players.get(pid);if(!p){p=[String(pid),String(name),new Map()];players.set(pid,p);}
  const t=team(rec,side);
  if(!p[2].has(t))p[2].set(t,[t,0,0,0,0,0,0,0]);
  return p[2].get(t);
 }
 // [team ref, sum yellow/blue/red, verified rows yellow/blue/red, listed rows]
 function appearance(pid,name,rec,side,y,b,r){
  const a=member(pid,name,rec,side);if(!a)return;
  a[7]++;
  [y,b,r].forEach((v,i)=>{if(Number.isInteger(v)&&v>=0){a[i+1]+=v;a[i+4]++;}});
 }
 return {member,appearance,finish(){return {schema:'zonaok-cards-lookup-v1',federacio:fed,season,source,asOf,teams,players:[...players.values()].map(([id,name,m])=>[id,name,[...m.values()]])};}};
}
module.exports={createLookup};
