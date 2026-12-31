import assert from 'node:assert/strict';
import {computeAlerts} from '../zonaok-alerts.js';
import projector from '../scripts/zonaok_alerts_cards.cjs';
const date=n=>'2026-10-'+String(n).padStart(2,'0');
let pid='123';
function game(n,b=0,r=0,{t='HC:ALEVI:1',category='ALEVI',phase='regular',phaseEnded=false,final=true,y=0,who=pid}={}){
 return {id:'1|'+n+'|'+t,league:'1',match:String(n),date:date(n),time:'10:00',competition:phase==='short'?'COPA '+category:category+' OR 1',category,home:'CLUB A',away:'CLUB B',clubs:['CLUB','CLUB B'],teams:[t,'opponent:'+t],final,covered:true,state:final?'available':'',...(final?{presence:[[],[]]}:{}),phase,phaseKey:phase,phaseEnded,cards:b||r?[[who,0,b,r,y]]:[]};
}
function calc(fed,matches){return computeAlerts({schema:'zonaok-cards-'+fed.toLowerCase()+'-v1',names:{'123':'Prova','HE:123':'Prova HE'},matches},fed,'2026-10-25')}
let g=[game(1,1),game(2,1),game(3,1),game(4,1),game(5),game(6,1),game(7,1),game(8,1),game(9,0,0,{final:false})];
let a=calc('HC',g),cycles=a.filter(x=>x.kind==='cycle');
assert.equal(cycles.length,2);assert.equal(cycles.find(x=>x.cycle===1).count,4);assert.equal(cycles.find(x=>x.cycle===2).count,3);assert.equal(cycles.find(x=>x.cycle===1).old,true);assert.equal(cycles.find(x=>x.cycle===2).old,false);assert.equal(cycles.find(x=>x.cycle===2).next.date,date(9));
a=calc('HC',[game(1,2),game(2,2,0,{t:'HC:ALEVI:2'})]);assert.equal(a.filter(x=>x.kind==='cycle').length,0);
a=calc('HC',[game(1,3,1),game(2,1),game(3,1),game(4,1)]);assert.equal(a.filter(x=>x.kind==='triple').length,1);assert.equal(a.filter(x=>x.kind==='cycle').length,0);assert.equal(a.filter(x=>x.kind==='near').length,1);
a=calc('HC',[game(1,0,1),game(2,0,1,{y:2}),game(3)]);assert.equal(a.filter(x=>x.kind==='red').length,1);assert.equal(a.filter(x=>x.kind==='red_review').length,1);
a=calc('HC',[game(1,2),game(2,2),game(3,2,0,{category:'INFANTIL',t:'HC:INFANTIL:1'}),game(4,2,0,{category:'INFANTIL',t:'HC:INFANTIL:1'}),game(5,2,0,{category:'INFANTIL',t:'HC:INFANTIL:1'})]);assert.equal(a.filter(x=>x.kind==='general').length,1);assert.equal(a.filter(x=>x.kind==='cycle').length,2);
a=calc('HC',[game(1,2),game(2,1),game(3,2,0,{t:'HC:short:COPA:A',phase:'short',phaseEnded:true}),game(4,1,0,{t:'HC:short:COPA:A',phase:'short',phaseEnded:true}),game(5,1)]);assert.equal(a.filter(x=>x.kind==='cycle').length,2);assert.equal(a.find(x=>x.match.phase==='short').expired,true);assert.equal(a.find(x=>x.match.phase==='regular').count,4);
pid='HE:123';
a=calc('HE',[game(1,3,1),game(2,2),game(3),game(4,2),game(5,2)]);assert.equal(a.filter(x=>x.kind==='triple'||x.kind==='red').length,0);assert.equal(a.filter(x=>x.kind==='cycle').length,2);assert.equal(a.find(x=>x.cycle===1).count,5);assert.equal(a.find(x=>x.cycle===2).count,4);
a=calc('HE',[game(1,2),game(2,3,1),game(3,2),game(4,2,0,{phase:'playoff'}),game(5,2,0,{phase:'playoff'})]);assert.equal(a.filter(x=>x.kind==='cycle').length,2);assert.equal(a.find(x=>x.cycle===2).match.date,date(5));assert.equal(a.find(x=>x.cycle===2).history.length,2);
a=calc('HE',[game(1,2),game(2,2),game(3,0,0,{phase:'playoff',final:false})]);assert.equal(a.filter(x=>x.kind==='near').length,0);
assert.equal(projector.category('ALEVÍ OR 3'),'ALEVI');assert.equal(projector.category('CAMPIONAT CATALUNYA ALEVI'),'');assert.equal(projector.category('INFANTIL PREFERENT 2'),'INFANTIL');assert.equal(projector.category('ELIMINATORIA ASCENS 2ª CATALANA'),'2 CATALANA');
console.log('PASS FCP team separation, 4/3 cycles, red types, multicategory, cup expiry, RFEP 5/4, playoff reset, no extra RFEP triple red');
