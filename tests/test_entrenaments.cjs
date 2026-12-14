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

test('un desament públic sense servei no modifica la còpia privada ni tanca el formulari',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const js=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
 const start=js.indexOf('form.onsubmit=',js.indexOf('async function openTraining('));
 const handler=js.slice(start,js.indexOf('d.replaceChildren(titleBar(record?',start));
 for(const scenario of [{shared:false,isPublic:true,writes:0},{shared:true,isPublic:false,writes:0},{shared:false,isPublic:false,writes:1}]){
   let writes=0,closes=0; const form={},status={};
   vm.runInNewContext(handler,{form,status,shared:scenario.shared,visibility:{isPublic:scenario.isPublic},
    readTrainings:()=>({rows:[]}),writeTrainings:()=>{writes++;},draftId:'test-training-0001',
    cleanTraining:x=>x,type:{value:'Selecció catalana'},date:{value:'2026-12-22'},time:{value:'18:00'},allDay:{checked:false},
    venue:{by:new Map()},category:{by:new Map()},publicTrainings:[],homeStatus:{},d:{close(){closes++;}}});
   form.onsubmit({preventDefault(){}});
   assert.equal(writes,scenario.writes);assert.equal(closes,scenario.writes);
   if(!scenario.writes)assert.match(status.textContent,/No s’ha pogut publicar/);
 }
});
