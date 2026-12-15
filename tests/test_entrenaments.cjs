const test=require('node:test');
const assert=require('node:assert/strict');
const api=require('../zonaok-amistosos.js');
const t={id:'training-example-01',type:'Selecció catalana',date:'2026-12-20',time:'17:00',venue:'Pavelló Exemple',category:'INFANTIL OR 2'};
test('desa l’entrenament sense dades de partits ni d’alineacions',()=>{
 assert.deepEqual(api.decodeTraining(api.encodeTraining([{...t,homeScore:8,playerIds:[123]}])),[t]);
 assert.deepEqual(api.decode(api.encode([])),[]);
 assert.throws(()=>api.decode(api.encodeTraining([t])));
});
test('la data, hora, pista i tipus validats són obligatoris',()=>{
 for(const patch of [{date:'2026-02-31'},{time:'24:00'},{venue:''},{type:'no reconegut'}])assert.throws(()=>api.cleanTraining({...t,...patch}));
 assert.equal(api.cleanTraining({...t,category:''}).category,'');
 for(const type of ['Selecció espanyola','Selecció catalana','Tecnificació'])assert.equal(api.cleanTraining({...t,type}).type,type);
});
test('publicar no duplica una còpia del mateix dispositiu',()=>{
 const publicRow={...t,id:'training-example-02',visibility:'public'};
 assert.deepEqual(api.withoutDuplicates([publicRow],[t,{...t,id:'training-example-03',time:'18:00'}],api.trainingKey),[publicRow,{...t,id:'training-example-03',time:'18:00'}]);
});

test('famílies sense fase i pistes cercables per club, sense canviar el valor desat',()=>{
 const rows=[{competition:'PREBENJAMÍ OR LLEIDA F1',home:'CP Prova A',venue:'Pavelló Municipal'},{competition:'ALEVÍ OR 10',home:'CP Sant Celoni B',venue:'Pista 2'},{competition:'ALEVÍ PLATA 3',home:'CP Sant Celoni A',venue:'Pista 2'},{competition:'FEM15 GRUP A',home:'CP Prova B',venue:'Pavelló Municipal'}];
 const c=api.catalogFrom(rows);
 assert.deepEqual(c.families.map(x=>x.label),['Prebenjamí','Aleví','FEM 15']);
 const venue=c.venues.find(x=>x.id==='pista 2');assert.equal(venue.label,'CP Sant Celoni · Pista 2');assert.equal(venue.venue,'Pista 2');
 assert.ok(c.teams.some(x=>x.team.category==='ALEVÍ OR 10'&&!x.label.includes('OR 10')));
});


test('els tipus nous mantenen l’ordre i les claus de les seleccions ja desades',()=>{
 const {trainingTypeChoices}=require('../zonaok-amistosos.js');
 const choices=trainingTypeChoices();
 assert.deepEqual(choices.map(i=>i.label),['Club o equip','FECAPA - Selecció Catalana','RFEP - Selecció Espanyola','FECAPA - Selecció territorial','Tecnificació','Jornada 3x3','Altres entrenaments']);
 assert.deepEqual(choices.slice(1,4).map(i=>i.id),['Selecció catalana','Selecció espanyola','Selecció territorial']);
});
