const {test}=require('node:test');
const assert=require('node:assert/strict');
const K=require('../zonaok-porters.js');
const Z=require('../zonaok-amistosos.js');
const scores=[4,2], roster={home:[{id:'P21'},{id:'P89'}],away:[{id:'P17'}]};
const match={position:'goalkeeper',side:'home',leagueId:'4789',matchId:'152206',fixture:{homeScore:4,awayScore:2}};
test('reparteix els dos gols, incorpora cada porter una vegada i separa HC, HE i WS',()=>{
 const entry=K.makeRecord(scores,{home:{goals:['P21','P89'],played:[]}},'HC',roster);
 const key=K.recordKey('HC',4789,152206),db={[key]:entry};
 assert.deepEqual(K.matchNote('HC','P21',match,db),{goals:1,unassigned:0});
 assert.deepEqual(K.matchNote('HC','P89',match,db),{goals:1,unassigned:0});
 assert.deepEqual(K.summary('HC','P21',[match,match],db),{goals:1,matches:1,complete:1});
 assert.equal(K.matchNote('HE','HE:P21',match,db),null);
 assert.equal(K.matchNote('HC','HE:P21',match,db),null);
 assert.equal(K.matchNote('HC','P21',{...match,fixture:{homeScore:5,awayScore:2}},db),null);
 assert.throws(()=>K.makeRecord(scores,{home:{goals:['from-away','P89'],played:[]}},'HC',roster));
});
test('un gol sense atribuir no es compta i la porteria buida no va a cap porter',()=>{
 const entry=K.makeRecord(scores,{home:{goals:['@empty',''],played:['P21']}},'HC',roster);
 assert.deepEqual(K.individual(entry,scores,'home','P21'),{goals:0,unassigned:1});
 assert.equal(K.individual(entry,scores,'home','P89'),null);
});
test('entrenament de tot el dia: sense hora inventada i compatible amb l’anterior format',()=>{
 const base={id:'training-example-012',type:'Selecció catalana',venue:'Pavelló Prova',category:'Aleví',date:'2026-12-20'};
 const day=Z.cleanTraining({...base,allDay:true,time:''});
 assert.deepEqual(Z.decodeTraining(Z.encodeTraining([day]))[0],day);
 assert.equal(day.allDay,true);assert.equal(day.time,'');
 assert.throws(()=>Z.cleanTraining({...base,time:''}));
 assert.throws(()=>Z.cleanTraining({...base,allDay:true,time:'18:00'}));
 const hour=Z.cleanTraining({...base,time:'00:00'});
 assert.equal(hour.time,'00:00');assert.equal(hour.allDay,undefined);
});

test('una banda amb un sol porter queda amagada i no perd anotacions anteriors',()=>{
 const old=K.makeRecord(scores,{away:{goals:['P17','P17','',''],played:[]}},'HC',roster);
 const n=K.mergeNotes(old,scores,{home:{goals:['P21','P89'],played:[]}},'HC',roster);
 assert.deepEqual(n.away,old.away);
 assert.deepEqual(K.individual(n,scores,'away','P17'),{goals:2,unassigned:2});
 assert.equal(K.mergeNotes(old,[5,2],{home:{goals:['P21','P89'],played:[]}},'HC',roster).away,null);
});

test('la publicació conté només identificadors dels porters, resultat i revisió',()=>{
 const p=K.publicationPayload('HC','HC|4789|152206',scores,{home:{goals:['P21','P89'],played:[]}},roster,{revision:14});
 assert.deepEqual(p,{match:'HC|4789|152206',scores:[4,2],revision:14,sides:{home:{goals:['P21','P89'],played:['P21','P89']}}});
});

test('la visualització diferencia zero confirmat, partial i absència de publicació',()=>{
 assert.equal(K.displayGoalkeeper({goals:0,unassigned:0}).value,'0');
 assert.equal(K.displayGoalkeeper({goals:2,unassigned:1}).value,'2*');
 assert.equal(K.displayGoalkeeper(null).value,'—');
});
