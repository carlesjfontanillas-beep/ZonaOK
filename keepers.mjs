import {error,uuid} from './engine.mjs';
// Verified FECAPA acta 4789/152574. Community notes never change federation data.
export const keeperFixtures=Object.freeze({
  'HC|4789|152574':{scores:[4,2],roster:{home:['70071','66705']}}
});
export function keeperFixture(id) {
  const match=Object.hasOwn(keeperFixtures,id)?keeperFixtures[id]:null;
  if(!match) throw error(404,'unknown_match');
  return match;
}
const sides=['home','away'];
const has=(x,k)=>x&&typeof x==='object'&&Object.hasOwn(x,k);
export function keeperIntent(data,match) {
  if(typeof data?.requestId!=='string'||!uuid.test(data.requestId)||
     !Number.isSafeInteger(data.revision)||data.revision<0||
     !Array.isArray(data.scores)||data.scores.length!==2||
     !match.scores.every((n,i)=>n===data.scores[i])||
     !data.sides||Array.isArray(data.sides)||typeof data.sides!=='object')
    throw error(400,'invalid_assignment');
  const notes={};
  for(const [side,note] of Object.entries(data.sides)){
    const allowed=has(match.roster,side)?match.roster[side]:[];
    const sideIndex=sides.indexOf(side);
    if(sideIndex<0||allowed.length<2)throw error(400,'invalid_side');
    if(note===null){notes[side]=null;continue;}
    if(!Array.isArray(note?.goals)||note.goals.length!==match.scores[1-sideIndex]||
       note.goals.some(x=>x!==''&&x!=='@empty'&&!allowed.includes(x))||
       !Array.isArray(note.played)||note.played.length>allowed.length||note.played.some(x=>!allowed.includes(x)))
      throw error(400,'invalid_assignment');
    const played=[...new Set([...note.played,...note.goals.filter(x=>allowed.includes(x))])];
    notes[side]=played.length||note.goals.some(Boolean)?{goals:note.goals,played}:null;
  }
  if(!Object.keys(notes).length)throw error(400,'invalid_assignment');
  return {requestId:data.requestId,revision:data.revision,sides:notes};
}
export function keeperView(state,match){
  return {scores:match.scores,sides:Object.keys(match.roster),revision:state?.revision??0,notes:state?.notes??{}};
}
export function keeperChange(state,intent,actor,network,now) {
  const writes=(state?.writes??[]).filter(x=>x.at>now-86400000);
  const old=writes.find(x=>x.id===intent.requestId);
  if(old){
    if(old.actor!==actor||old.payload!==JSON.stringify(intent))throw error(409,'id_conflict');
    return state;
  }
  if(intent.revision!==(state?.revision??0))throw error(409,'stale_revision');
  if(writes.length>=180||writes.filter(x=>x.at>now-60000).length>=12||
     writes.filter(x=>x.net===network&&x.at>now-60000).length>=5)
    throw error(429,'limit');
  return {revision:intent.revision+1,notes:{...state?.notes,...intent.sides},
    writes:[...writes,{id:intent.requestId,actor,net:network,at:now,payload:JSON.stringify(intent)}]};
}
