'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tournamentProjection,personalTournamentRows,tournamentCategoryTeams,showOrganizedEvents}=require('../zonaok-amistosos.js');
const read=f=>JSON.parse(fs.readFileSync(require.resolve('../'+f),'utf8'));
const program=read('torneig-horta-2027.json'),links=read('zonaok-torneig-equips.json');
const c=program.categories.find(x=>x.id==='a'),now='2026-12-21T12:00';
const prefs={clubs:['BARÇA','CP SANT CELONI'],programs:[{programId:program.id,categoryId:c.id,teamName:'BARÇA'}]};
const project=(local=[],official=null)=>tournamentProjection([program],[],local,official,new Set(),links);
const rank=place=>{const a=c.groups.A.filter(x=>x!=='BARÇA');a.splice(place-1,0,'BARÇA');return {ranks:{a:{A:a,B:c.groups.B}}};};
const only=(rows,pref=prefs)=>personalTournamentRows(rows,now,pref).filter(r=>r.tournament.categoryId===c.id);
const bracket=(rows,pref=prefs)=>only(rows,pref).filter(r=>r.tournament.bracket).map(r=>r.tournament.fixtureId);
test('els equips de cada categoria són participants reals, no posicions del quadre',()=>{
 assert.equal(tournamentCategoryTeams(c).length,6);
 assert.ok(tournamentCategoryTeams(c).includes('BARÇA'));
 assert.ok(tournamentCategoryTeams(c).every(x=>!x.startsWith('@')));
});
test('un equip favorit conserva només els seus partits de grup i camins possibles',()=>{
 assert.equal(only(project(),{programs:prefs.programs}).filter(r=>!r.tournament.bracket).length,2);
 assert.deepEqual(bracket(project()),['a-sf1','a-sf2','a-56','a-34','a-final']);
 assert.deepEqual(bracket(project([],rank(1))),['a-sf1','a-34','a-final']);
 assert.deepEqual(bracket(project([],rank(2))),['a-sf2','a-34','a-final']);
 assert.deepEqual(bracket(project([],rank(3))),['a-56']);
 const sf=project([],rank(2)).find(r=>r.tournament.fixtureId==='a-sf2');
 assert.deepEqual(bracket(project([{...sf,homeScore:0,awayScore:2}],rank(2))),['a-sf2','a-final']);
 assert.deepEqual(bracket(project([{...sf,homeScore:2,awayScore:0}],rank(2))),['a-sf2','a-34']);
});
test('una categoria sencera no es restringeix als altres favorits',()=>{
 assert.equal(bracket(project([],rank(2)),{clubs:['BARÇA'],programs:[{programId:program.id,categoryId:c.id}]}).length,5);
 assert.equal(showOrganizedEvents({ZonaOKFederacions:{mode:'cat'}}),false);
 assert.equal(showOrganizedEvents({ZonaOKFederacions:{mode:'all'}}),true);
});

test('La Picadinha segueix els cinc partits jugats, inclosa la final, sense barrejar categories',()=>{
 const programs=read('zonaok-torneigs-publics.json').tournaments;
 const caldes=programs.find(p=>p.id==='patins-de-gel-4x4-caldes-2026');
 const all=tournamentProjection(programs,[],[],null,new Set(),links);
 const selection={clubs:['BARÇA','CP SANT CELONI'],programs:[{programId:caldes.id,categoryId:'alevi',teamName:'La Picadinha'},{programId:program.id,categoryId:c.id,teamName:'BARÇA'}]};
 const rows=personalTournamentRows(all,'2026-12-27T22:28',selection).filter(r=>r.tournament?.id===caldes.id);
 assert.equal(rows.length,5);assert.ok(rows.every(r=>r.tournament.categoryId==='alevi'&&[r.home.name,r.away.name].includes('La Picadinha')));
 const final=rows.find(r=>r.tournament.fixtureId==='alevi-final');assert.deepEqual([final.homeScore,final.awayScore],[2,2]);
});
