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
 assert.deepEqual(choices.map(i=>i.label),['Club o equip','FECAPA - Selecció Catalana','RFEP - Selecció Espanyola','FECAPA - Selecció territorial','Tecnificació','Jornada 3x3','Campus','Altres entrenaments']);
 assert.deepEqual(choices.slice(1,4).map(i=>i.id),['Selecció catalana','Selecció espanyola','Selecció territorial']);
});
test('campus sessions keep individual calendar IDs, 9 h durations and shared photo identity',()=>{
 const api=require('../zonaok-amistosos.js');
 const rows=['2026-12-28','2026-12-29','2027-01-04'].map((date,i)=>({id:'synthetic-campus-day-'+i,type:'Campus',campusId:'campus-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',campusName:'CAMPUS DE PROVA',date,time:'08:45',venue:'Pista sintètica',category:'Aleví',durationMinutes:540,cardColor:'default'}));
 const clean=api.validateCampusRows(rows,rows[0].campusId);
 assert.deepEqual(api.decodeTraining(api.encodeTraining(clean)),clean);
 assert.equal(JSON.parse(api.encodeTraining(clean)).rows[0].type,'Campus');
 assert.equal(api.trainingWire(clean[0]).type,'Altres entrenaments');
 assert.equal(api.trainingPictureId(clean[0]),api.trainingPictureId(clean[1]));
 assert.equal(api.entryColor(clean[0]),'#ede1fc');
 assert.equal(api.followedTrainingRows(clean,[],[],{trainingTypes:['Campus']}).length,3);
 assert.match(api.trainingCalendar(clean[0]),/SUMMARY:Campus · CAMPUS DE PROVA/);
 assert.match(api.trainingCalendar(clean[0]),/UID:zonaok-entrenament-synthetic-campus-day-0@zonaok.local/);
 assert.match(api.trainingCalendar(clean[0]),/DTEND:20261228T164500Z/);
 assert.throws(()=>api.validateCampusRows([clean[0],{...clean[1],date:clean[0].date}],clean[0].campusId));
});

test('campus favorites are scoped to a real campus, and only its defined categories',()=>{
 const id='campus-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', other='campus-bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
 const make=(campusId,category,i)=>({...t,id:'synthetic-campus-day-'+i,type:'Campus',campusId,campusName:'Campus '+campusId[7],date:'2027-01-0'+(i+1),category});
 const a=make(id,'Aleví',1),b=make(id,'Infantil',2),c=make(other,'Juvenil',3),privateRow=make(id,'Aleví',4);
 const key=api.campusChoiceKey;
 const catalog=api.campusFavoriteCatalog([a,b,c],[privateRow]);
 assert.equal(catalog.length,3);
 assert.deepEqual(catalog.find(g=>g.id===id&&g.scope==='p').categories.map(c=>c.id),['alevi','infantil']);
 assert.deepEqual(catalog.find(g=>g.id===id&&g.scope==='l').categories.map(c=>c.id),['alevi']);
 const fav={trainingTypes:[key('p',id,'alevi'),'Tecnificació']};
 assert.deepEqual(api.followedTrainingRows([a,b,c],[privateRow],[],fav).map(x=>x.id),[a.id,privateRow.id]);
 assert.deepEqual(api.followedTrainingRows([a,b,c],[privateRow],[],{trainingTypes:['Campus',key('p',id,'infantil'),key('l',id,'none')]}).map(x=>x.id),[b.id,c.id]);
 assert.deepEqual(api.followedTrainingRows([a,b,c],[privateRow],[],{trainingTypes:[key('p',id,'all')]}).map(x=>x.id),[a.id,b.id,privateRow.id]);
 assert.deepEqual(api.followedTrainingRows([a,b,c],[privateRow],[],{trainingTypes:['Campus|alevi']}).map(x=>x.id),[a.id,privateRow.id]);
 assert.deepEqual(api.trainingFavoriteTypes({trainingTypes:[key('p',id,'alevi'),key('l',id,'none'),'Campus|fake|all','Club o equip']}),['Club o equip',key('l',id,'none'),key('p',id,'alevi')]);
});

test('campus dates refine categories independently and retain existing selections and private events',()=>{
 const id='campus-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',other='campus-bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
 const make=(campusId,date,category,i)=>({...t,id:'synthetic-date-session-'+i,type:'Campus',campusId,campusName:'Campus '+campusId[7],date,category});
 const a=make(id,'2026-12-22','Aleví',1),b=make(id,'2026-12-23','Infantil',2),c=make(id,'2026-12-28','Aleví',3),d=make(id,'2026-12-29','Aleví',4),e=make(other,'2026-12-29','Infantil',5);
 const own1={...make(id,'2026-12-28','Aleví',6),time:'18:00'},own2=make(id,'2026-12-30','Aleví',7),ownOrdinary={...t,id:'ordinary-local'};
 const p=x=>api.campusChoiceKey('p',id,x),l=x=>api.campusChoiceKey('l',id,x);
 const rows=[a,b,c,d,e],own=[own1,own2,ownOrdinary];
 const found=(...trainingTypes)=>api.followedTrainingRows(rows,own,[],{trainingTypes}).map(x=>x.id);
 assert.deepEqual(api.campusFavoriteCatalog(rows,own)[0].dates,['2026-12-29']);
 assert.deepEqual(api.campusFavoriteCatalog(rows,own).find(g=>g.id===id&&g.scope==='p').dates,['2026-12-22','2026-12-23','2026-12-28','2026-12-29']);
 assert.deepEqual(found('Campus',p('day-2026-12-28')),[c.id,e.id,own1.id,own2.id,ownOrdinary.id]);
 assert.deepEqual(found(p('alevi'),p('day-2026-12-23'),p('day-2026-12-29'),l('day-2026-12-30')),[d.id,own2.id,ownOrdinary.id]);
 assert.deepEqual(found(p('all'),p('day-none')),[own1.id,own2.id,ownOrdinary.id]);
 assert.deepEqual(found(p('all')),[a.id,b.id,c.id,d.id,own1.id,own2.id,ownOrdinary.id]);
 assert.deepEqual(found('Campus|alevi'),[a.id,c.id,d.id,own1.id,own2.id,ownOrdinary.id]);
 assert.deepEqual(api.trainingFavoriteTypes({trainingTypes:[p('day-2026-02-31'),p('day-2026-12-29'),p('alevi'),p('day-all')]}),[p('alevi'),p('day-2026-12-29')]);
 assert.equal(api.campusCategoryFollowed(a,'alevi',[p('day-2026-12-22'),'Campus']),true);
});
