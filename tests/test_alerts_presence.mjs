import assert from 'node:assert/strict';
import {computeAlerts,nextActaPresence} from '../zonaok-alerts.js';
import projector from '../scripts/zonaok_alerts_cards.cjs';
const m=(id,day,home='A',away='B',extra={})=>({id:'4789|'+id,league:'4789',match:String(id),date:day,time:'12:00',category:'ALEVI',competition:'ALEVÍ OR 3',home,away,teams:[home,away],final:true,state:'available',covered:true,cards:[],...extra});
const first=m(1,'2026-12-01'),n=m(2,'2026-12-10','B','A',{presence:[[],['3']]});
const a={pid:'2',kind:'cycle',match:first,side:0,next:n};
const check=(x,y)=>assert.equal(nextActaPresence({...a,...x},'2026-12-24')?.state,y);
check({},'absent');check({pid:'3'},'present');
check({next:{...n,presence:undefined}},'pending');
check({next:{...n,state:'partial'}},'pending');
check({next:{...n,state:'administrative'}},'pending');
check({next:{...n,presence:[['2'],[]]}},'pending');
check({next:{...n,presence:[[],[2]]}},'pending');
check({next:{...n,teams:['C','D']}},'pending');
check({next:{...n,final:false,date:'2027-01-03'}},'pending');
assert.equal(nextActaPresence({...a,kind:'near'}),null);
assert.equal(nextActaPresence({...a,expired:true}),null);
// Full verified FCP snapshot: all IDs have official/summary evidence,
// including players with no cards. Absence can only use exact revision.
const fixture=(id,date)=>({leagueId:'4789',matchId:String(id),iso:date,time:'12:00',competition:'ALEVÍ OR 3',home:'A',away:'B',homeScore:2,awayScore:1,status:'FINAL',actaState:'available',actaUrl:'https://www.hoqueipatins.fecapa.cat/?liga=4789&partido='+id});
const f1=fixture(1,'2026-12-01'),f2=fixture(2,'2026-12-10');
const app=(f,pid,side,b)=>({seasonId:'41',leagueId:'4789',matchId:f.matchId,playerId:pid,side,participation:'listed',source:'FECAPA:acta_oficial',actaUrl:f.actaUrl,teamName:side==='home'?'A':'B',fecapaFields:{summary:{TB:String(b),TR:'0',TA:'0'},official:{Fitxa:'1'}}});
const players=Object.fromEntries(['2','3','4','5'].map(id=>[id,{playerId:id,name:'Test '+id}]));
const appearances=[app(f1,'2','home',1),app(f1,'3','home',1),app(f1,'4','away',0),app(f2,'3','home',0),app(f2,'5','home',0),app(f2,'4','away',0)];
const master={schema:'zonaok-jugadors-v1',source:'FECAPA',seasonId:'41',players,matchAppearances:Object.fromEntries(appearances.map((x,i)=>[i,x])),memberships:{}};
const catalog={season:'2026/2027',matches:[f1,f2]};
const verified=f=>({status:'verified',checkedAt:'2026-12-11T00:00:00Z',fingerprint:JSON.stringify([f.homeScore,f.awayScore,'FINAL',f.actaState,f.actaUrl])});
const state={matches:{'4789|1':verified(f1),'4789|2':verified(f2)}};
const packet=projector.build(master,catalog,null,state);
assert.deepEqual(packet.matches[1].presence,[['3'],[]]); // no zero-card-only IDs
assert.equal(projector.build(master,catalog).matches[1].presence,undefined);
assert.equal(projector.build(master,catalog,null,{matches:{'4789|2':{...verified(f2),status:'pending'}}}).matches[1].presence,undefined);
const changed={...f2,homeScore:3};assert.equal(projector.build(master,{...catalog,matches:[f1,changed]},null,state).matches[1].presence,undefined);
const incomplete=structuredClone(master);incomplete.matchAppearances[3].fecapaFields.official={};assert.equal(projector.build(incomplete,catalog,null,state).matches[1].presence,undefined);
console.log('PASS next verified acta: absent, present, pending, exact side; verified-roster projection excludes non-candidates');
