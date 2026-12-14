const assert=require('node:assert/strict');
const {test}=require('node:test');
const K=require('../zonaok-porters.js'),A=require('../zonaok-acta-fitxa.js');
const p=(playerId,side='home',more={})=>({playerId,side,position:'goalkeeper',...more});
const scores=[6,1],id='HC|4789|152567',row={actaUrl:'https://www.hoqueipatins.fecapa.cat/?liga=4789&vista=calendar&partido=152567',leagueId:'4789',matchId:'152567',homeScore:6,awayScore:1,status:'FINAL'};
const player=(playerId,side)=>({...p(playerId,side),leagueId:'4789',matchId:'152567'});
const keeperState={matches:{'4789|152567':{status:'verified',details:{source:'FECAPA'},fingerprint:JSON.stringify([...scores,'final','available',row.actaUrl])}}};
const master={source:'FECAPA',players:{h:{name:'Home'},v:{name:'Visitor'}},matchAppearances:{h:player('h','home'),v:player('v','away')}};
test('assigns opposite score to singleton, with explicit zero for clean sheet',()=>{
 const a=K.automatic('HC',scores,{home:[p('h')],away:[p('v','away')]});
 assert.deepEqual(K.attributed(null,a,scores,'home','h'),{goals:1,unassigned:0,automatic:true});
 assert.equal(K.attributed(null,a,scores,'away','v').goals,6);
 const b=K.automatic('HC',[3,0],{home:[p('h')],away:[]});
 assert.equal(K.attributed(null,b,[3,0],'home','h').goals,0);
});
test('does not guess between two, or with a disputed identity or a collision',()=>{
 assert.equal(K.automatic('HC',scores,{home:[p('h'),p('h2')],away:[]}),null);
 assert.equal(K.automatic('HC',scores,{home:[p('h','home',{identityDisputed:true})],away:[]}),null);
 assert.equal(K.automatic('HC',scores,{home:[p('h')],away:[p('h','away')]}),null);
});
test('manual annotations take precedence, including empty net and unresolved entries',()=>{
 const a=K.automatic('HC',scores,{home:[p('h')],away:[]});
 assert.deepEqual(K.attributed({scores,home:{goals:['@empty'],played:['h']}},a,scores,'home','h'),{goals:0,unassigned:0});
 assert.deepEqual(K.attributed({scores,home:{goals:[''],played:['h']}},a,scores,'home','h'),{goals:0,unassigned:1});
 assert.equal(K.attributed({scores,home:{goals:['@empty'],played:[]}},a,scores,'home','h'),null);
});
test('HC only derives from a current verified acta and matching final',()=>{
 const model=A.matchData(A.identity(row.actaUrl),row,{matches:[row]},master,keeperState);
 assert.equal(model.keeperRoster.home.length,1);
 const result=A.buildKeeperIndex(K,'HC',{matches:[row]},master,keeperState);
 assert.ok(result.get(id));
 K.useDefaults('HC',result);
 const note={...player('h','home'),fixture:row};
 assert.deepEqual(K.summary('HC','h',[note,note],{}),{goals:1,matches:1,complete:1});
 assert.equal(K.matchNote('HC','h',{...note,fixture:{...row,awayScore:2}},{}),null);
 assert.equal(A.buildKeeperIndex(K,'HC',{matches:[{...row,status:'En joc'}]},master,keeperState).size,0);
 assert.equal(A.buildKeeperIndex(K,'HC',{matches:[row]},master,{matches:{}}).size,0);
 const disputed={...master,matchAppearances:{...master.matchAppearances,h:{...master.matchAppearances.h,actaName:'Nom diferent'}}};
 assert.equal(A.buildKeeperIndex(K,'HC',{matches:[row]},disputed,keeperState).get(id).home,null);
});
test('HE/WS require a validated report and both score checks',()=>{
 const report={validated:true,scoreCheck:{home:{matches:true,teamScore:2},away:{matches:true,teamScore:0}},rows:[p('h'),p('v','away')]};
 assert.ok(A.buildKeeperIndex(K,'HE',{source:'RFEP',rows:[{leagueId:'3568',matchId:'1234',officialValidated:true,official:report}]}).get('HE|3568|1234'));
 assert.equal(A.buildKeeperIndex(K,'HE',{source:'RFEP',rows:[{leagueId:'3568',matchId:'1234',officialValidated:false,official:report}]}).size,0);
 assert.ok(A.buildKeeperIndex(K,'WS',{source:'WSE',rows:[{leagueId:'351',matchId:'1234',report}]}).get('WS|351|1234'));
 const broken={...report,scoreCheck:{...report.scoreCheck,away:{matches:false,teamScore:0}}};
 assert.equal(A.buildKeeperIndex(K,'WS',{source:'WSE',rows:[{leagueId:'351',matchId:'1234',report:broken}]}).size,0);
});
