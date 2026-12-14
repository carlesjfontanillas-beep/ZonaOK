const test=require('node:test');
const assert=require('node:assert/strict');
const {cleanRow,encode,decode,mergeRows,inPeriod,catalogFrom,teamKey,isDay,localNow}=require('../zonaok-amistosos.js');
const home={name:'Club Visit de Prova',category:'ALEVÍ OR 3',scope:'HC'};
const away={name:'Club Local de Prova',category:'INFANTIL OR 3',scope:'HC'};
const fixture={id:'fixture-example-01',home,away,category:'ALEVÍ OR 3',venue:'Pavelló Exemple',date:'2026-12-20',time:'17:00',homeScore:null,awayScore:null};
test('desa l’amistós i conserva un empat a zero',()=>{
 assert.deepEqual(decode(encode([fixture])),[fixture]);
 const scored={...fixture,homeScore:0,awayScore:0};
 assert.deepEqual(decode(encode([scored])),[scored]);
});
test('rebutja dates, hores, identitats i marcadors no vàlids',()=>{
 for(const patch of [{date:'2027-02-29'},{time:'24:00'},{away:home},{away:{...away,scope:'other'}},{homeScore:2},{homeScore:1,awayScore:-1}]){
   assert.throws(()=>cleanRow({...fixture,...patch}));
 }
 assert.equal(isDay('2028-02-29'),true);
});
test('Darrers 7 dies, Temporada i Pròximament no són resultats oficials ni En joc',()=>{
 const now='2026-12-21T18:00', scored={...fixture,homeScore:3,awayScore:2};
 assert.equal(inPeriod(fixture,'past',now),false);
 assert.equal(inPeriod(scored,'past',now),true);
 assert.equal(inPeriod(scored,'past','2026-12-28T18:00'),false);
 assert.equal(inPeriod(scored,'live',now),false);
 assert.equal(inPeriod(fixture,'season',now),true);
 assert.equal(inPeriod(fixture,'upcoming','2026-12-19T08:00'),true);
 assert.equal(inPeriod(fixture,'season','2027-07-01T10:00'),false);
});
test('la còpia no sobreescriu partits locals ni duplica el mateix amistós',()=>{
 const copy=[{...fixture,homeScore:3,awayScore:2},{...fixture,id:'fixture-example-02'},{...fixture,id:'fixture-example-03',time:'18:00'}];
 assert.deepEqual(mergeRows([fixture],copy),[fixture,copy[2]]);
 assert.throws(()=>decode(encode([fixture,fixture])));
});
test('el catàleg separa equips de nom igual per categoria i no ofereix pistes pendents',()=>{
 const rows=[{home:'Barça',away:'Equip A',competition:'ALEVÍ OR 3',venue:'PAVELLÓ A'},
             {home:'Barça',away:'Equip A',competition:'INFANTIL OR 2',venue:'Pavello A'},
             {home:'Equip B',away:'Equip C',competition:'OK LIGA',venue:'Pendent'}];
 const c=catalogFrom(rows);
 assert.equal(c.venues.length,1);assert.equal(c.categories.length,3);
 assert.equal(c.teams.filter(x=>x.team.name==='Barça').length,2);
 assert.equal(c.teams.find(x=>x.team.name==='Equip B').team.scope,'HE');
 assert.notEqual(teamKey(c.teams[0].team),teamKey(c.teams[1].team));
});
test('les hores del dia es comparen en horari peninsular',()=>{
 assert.equal(localNow(new Date('2026-12-20T16:00:00Z')),'2026-12-20T17:00');
 assert.equal(localNow(new Date('2026-06-20T15:00:00Z')),'2026-06-20T17:00');
});

const {scoresOnDevice,publicationMatch}=require('../zonaok-amistosos.js');
const detail={homeScorers:[{name:'Golejador Exemple',goals:2}],homeKeepers:[{name:'Porter Exemple A',goals:0},{name:'Porter Exemple B',goals:1}],awayKeepers:[{name:'Porter Exemple C',goals:2}]};
test('desa el detall parcial i reparteix gols encaixats entre porters',()=>{
 const r=cleanRow({...fixture,homeScore:3,awayScore:1,playerStats:detail});
 assert.deepEqual(decode(encode([r]))[0].playerStats,detail);
 assert.throws(()=>cleanRow({...fixture,playerStats:detail}),/marcador/);
 assert.throws(()=>cleanRow({...r,awayScore:0}),/Porters locals/);
 assert.throws(()=>cleanRow({...r,homeScore:1}),/Golejadors locals/);
 assert.throws(()=>cleanRow({...r,playerStats:{homeKeepers:[{name:'Porter',goals:0},{name:'porter',goals:0}]}}),/repetit/);
});
test('el detall d’un amistós públic pot quedar només al dispositiu',()=>{
 const r=cleanRow({...fixture,homeScore:3,awayScore:1,playerStats:detail});const pub=publicationMatch(r,false);
 assert.equal(pub.playerStats,undefined);
 assert.deepEqual(publicationMatch(r,true).playerStats,detail);
 assert.equal(scoresOnDevice([pub],[r])[0].statsOnDevice,true);
 assert.equal(scoresOnDevice([{...pub,homeScore:4}],[r])[0].playerStats,undefined);
});
