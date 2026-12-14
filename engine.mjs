export const error = (status,code) => Object.assign(new Error(code),{status});
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const isUuid = x => typeof x==='string' && uuid.test(x);
const phases = new Set(['start','first','break','second','end']);
const kinds = new Set(['goal','foul','direct','penalty','blue','red']);
export function parse(input,fixture) {
  if (!input || !isUuid(input.requestId)) throw error(400,'bad_request');
  const {requestId,op,kind,side=null,minute=null,playerId=null,eventId}=input;
  if (op==='remove' && isUuid(eventId)) return {requestId,op,eventId};
  if (op!=='add' || !(phases.has(kind) ? side===null : kinds.has(kind) && ['home','away'].includes(side)))
    throw error(400,'invalid_event');
  if (minute!==null && (!Number.isInteger(minute) || minute<0 || minute>120))
    throw error(400,'invalid_minute');
  if (playerId!==null && (typeof playerId!=='string' || !side ||
      !Object.hasOwn(fixture.rosters?.[side]??{},playerId))) throw error(400,'invalid_player');
  return {requestId,op,kind,side,minute,playerId};
}
export function ready(config,now) {return config.enabled && now>=config.open && now<config.close;}
export function empty() {return {events:[],writes:[],revision:0};}
export function view(s,config,now) {
  return {source:'community',matchId:config.id,revision:s.revision,writable:!!ready(config,now),
    events:s.events.filter(x=>x.deletedAt==null).map(({id,kind,side,minute,playerId,createdAt})=>
      ({id,kind,side,minute,playerId,createdAt})),rosters:config.rosters};
}
export function change(s,input,actor,network,config,now) {
  const prior=s.writes.find(x=>x.id===input.requestId);
  const eventId=input.eventId??input.requestId;
  if(prior) {
    if(prior.author!==actor || prior.payload!==JSON.stringify(input)) throw error(409,'id_conflict');
    return {state:s,eventId};
  }
  if(!ready(config,now)) throw error(409,'closed');
  const recent=s.writes.filter(x=>x.at>now-60000);
  if(s.writes.length>=160 || recent.length>=40 || recent.filter(x=>x.net===network).length>=12 ||
    recent.filter(x=>x.author===actor).length>=10) throw error(429,'limit');
  const events=s.events.slice();
  if(input.op==='remove') {
    const index=events.findIndex(x=>x.id===eventId);
    if(index<0) throw error(404,'unknown_event');
    if(events[index].author!==actor) throw error(403,'not_author');
    if(events[index].deletedAt!=null) throw error(409,'removed');
    events[index]={...events[index],deletedAt:now};
  } else {
    const {kind,side,minute,playerId}=input;
    events.push({id:eventId,kind,side,minute,playerId,author:actor,createdAt:now});
  }
  return {eventId,state:{revision:s.revision+1,events,writes:[...s.writes,{
    id:input.requestId,author:actor,net:network,at:now,payload:JSON.stringify(input)
  }]}};
}
