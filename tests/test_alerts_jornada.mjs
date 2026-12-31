import assert from 'node:assert/strict';
import {computeAlerts,nextActaPresence} from '../zonaok-alerts.js';
const date=n=>'2026-12-'+String(n).padStart(2,'0');
const p='123';
let serial=100;
function match(n,category='INFANTIL',b=0,extra={}){
 let id=String(++serial),t='HC:'+category+':1';
 return {id:'1|'+id,league:'1',match:id,date:date(n),time:'10:00',category,competition:category+' OR 1',home:'EQUIP '+category,away:'RIVAL '+category,teams:[t,'RIVAL:'+t],final:true,covered:true,state:'available',presence:[[],[]],phase:'regular',phaseKey:'regular',cards:b?[[p,0,b,0,0]]:[],...extra};
}
function run(matches){return computeAlerts({schema:'zonaok-cards-hc-v1',names:{[p]:'Prova'},matches},'HC','2026-12-31')}
const check=a=>nextActaPresence(a,'2026-12-31')?.state;
const cards=[match(1,'INFANTIL',2),match(2,'INFANTIL',2),match(3,'INFANTIL',2),match(4,'ALEVI',2),match(5,'ALEVI',2)];
const first=match(6,'ALEVI'),second=match(13,'ALEVI');
let a=run([...cards,first,second]);
let general=a.find(x=>x.kind==='general'),cycle=a.find(x=>x.kind==='cycle'&&x.category==='ALEVI'),independent=a.find(x=>x.kind==='cycle'&&x.category==='INFANTIL');
assert(general&&cycle&&independent);
assert.equal(general.next.id,first.id);assert.equal(check(general),'pending');assert.equal(general.old,false);
assert.equal(cycle.next,null);assert.equal(check(cycle),'pending');assert.equal(cycle.old,false);
assert.equal(check(independent),'absent');assert.equal(independent.old,true);
assert.equal(a.filter(x=>x.next?.id===first.id&&check(x)==='absent').length,0);
// Same date or absent time cannot establish an eligible next jornada.
a=run([...cards,{...first,time:''},{...second,date:first.date,time:''}]);
assert.equal(check(a.find(x=>x.kind==='general')),'pending');assert.equal(a.find(x=>x.kind==='general').next,null);
assert.equal(check(a.find(x=>x.kind==='cycle'&&x.category==='ALEVI')),'pending');
// A partial final remains visible in active sanctions (not a green check).
let single=[match(1,'INFANTIL',2),match(2,'INFANTIL',2)];
a=run([...single,match(3,'INFANTIL',0,{state:'partial',presence:undefined})]);
assert.equal(check(a[0]),'pending');assert.equal(a[0].old,false);
// Administrative outcome is preserved as an unresolved historical record,
// never treated as proof, nor as an indefinitely active badge.
a=run([...single,match(3,'INFANTIL',0,{state:'administrative',presence:undefined})]);
assert.equal(check(a[0]),'pending');assert.equal(a[0].old,true);
a=run([match(1,'INFANTIL',2,{state:'administrative'}),match(2,'INFANTIL',2)]);
assert.equal(a.filter(x=>x.kind==='cycle').length,0);
// Normal single-team suspension still has exact red/green roster evidence.
a=run([...single,match(3,'INFANTIL',0,{presence:[[p],[]]})]);
assert.equal(check(a[0]),'present');assert.equal(a[0].old,true);
a=run([...single,match(3,'INFANTIL')]);assert.equal(check(a[0]),'absent');
// Uncertain red combined with the team cycle cannot show two greens.
a=run([match(1,'INFANTIL',2),match(2,'INFANTIL',2,{cards:[[p,0,2,1,2]]}),match(3,'INFANTIL')]);
assert.equal(a.filter(x=>check(x)==='absent').length,1);
assert.equal(check(a.find(x=>x.kind==='red_review')),'pending');
console.log('PASS FCP consecutive-jornada collision, independent cycle, ambiguous schedule, partial & administrative final, normal roster checks');
