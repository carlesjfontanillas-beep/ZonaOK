const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');
const Totals = require('../zonaok-player-totals.js');
const js = fs.readFileSync(require.resolve('../jugadors.js'), 'utf8');
const read = (a,b) => js.slice(js.indexOf(a),js.indexOf(b));
const key = m => (m.statsLeagueId || m.leagueId) + '|' + m.teamFilterId;
const ctx = {Totals,key};
vm.runInNewContext(read('function rankingPosition(', 'function renderCategoryRanking(') +
 read('function teamScore(', 'function playerTeamGoalLabel(') +
 ';this.role=rankingPosition;this.season=keeperTeamSeason;',ctx);
const a = {leagueId:'4789',teamFilterId:'11173',teamName:'BARÇA',groupName:'ALEVÍ OR 3',position:'goalkeeper',seasonId:'41'};
const b = {leagueId:'4786',teamFilterId:'22222',teamName:'BARÇA',groupName:'INFANTIL OR 1',seasonId:'41'};
const acts = [{leagueId:a.leagueId,teamFilterId:a.teamFilterId,matchId:'1',position:'goalkeeper',seasonId:'41'}];
const fixtures = [
 {leagueId:a.leagueId,competition:a.groupName,matchId:'1',iso:'2026-10-10',status:'FINAL',home:'BARÇA',away:'RIVAL',homeScore:5,awayScore:0},
 {leagueId:b.leagueId,competition:b.groupName,matchId:'2',iso:'2026-10-11',status:'FINAL',home:'BARÇA',away:'RIVAL',homeScore:2,awayScore:1}
];
test('Una vinculació sense actes no transforma un porter en jugador de pista',()=>{
 assert.equal(ctx.role([b],[a,b],acts).isKeeper,true);
 assert.equal(Totals.groupActs([b],acts,[a,b]).length,0);
 assert.equal(ctx.role([{...b,position:'field'}],[a,{...b,position:'field'}],acts).isKeeper,false);
 assert.match(js,/keeperRows=selected\.filter\(x=>rankingPosition\(\[x\],rows,allMatches\)\.isKeeper\)/);
});
test('Els resultats d’equip són de la vinculació seleccionada o de totes, fins i tot sense actes personals',()=>{
 const season = selected => ctx.season('HC',selected,fixtures,'2026-12-17');
 for(const [selected,expected] of [[[a],[1,5,0]],[[b],[1,2,1]],[[a,b],[2,7,1]]]){
  const s=season(selected);
  assert.deepEqual([s.n,s.gf,s.gc],expected);
 }
 assert.match(js,/if\(tab==='Resum'&&keeper\)\{\s*const season=keeperTeamSeason\('HC',selected,D\.seasonFixtures\)/);
 for(const scope of ['HE','WS'])assert.ok(js.includes("season=keeper?keeperTeamSeason('"+scope+"',selected,"));
});
