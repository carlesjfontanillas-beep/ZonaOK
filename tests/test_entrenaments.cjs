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
