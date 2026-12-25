const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../zonaok-ranking.js'), 'utf8');
const footer = source.lastIndexOf('})();');
assert.notEqual(footer, -1, 'No s’ha trobat el tancament del mòdul de pronòstic');
const exportsLine = 'window.forecastTest = { buildFavoriteRanking, simulatePreferent, copaGeneralitatCandidates, nationalYouthSlotCount, otherRule };\n';
const context = { window: {} };
vm.runInNewContext(source.slice(0, footer) + exportsLine + source.slice(footer), context);
const { buildFavoriteRanking, simulatePreferent, copaGeneralitatCandidates, nationalYouthSlotCount, otherRule } = context.window.forecastTest;

const leagueId = '4786';
const favorite = { team: 'CP SANT CELONI B', category: 'INFANTIL OR 10' };
function fixture() {
  const capturedAt = '2026-12-14T08:00:00Z';
  const competitions = Object.fromEntries(Array.from({ length: 10 }, (_, i) => {
    const group = i + 1;
    return [leagueId + ':' + group, {
      leagueId, name: 'INFANTIL OR ' + group, competition: 'INFANTIL OR', category: 'INFANTIL', standingsAt: capturedAt,
      standings: Array.from({ length: 7 }, (_, j) => ({
        team: group === 10 && j === 0 ? favorite.team : 'Equip ' + group + '-' + (j + 1),
        pos: j + 1, played: 10, points: 29 - j * 4 - (i % 3), gf: 51 - j * 5 + i, ga: 13 + j * 3,
      })),
    }];
  }));
  return { capturedAt, competitions };
}
function project(data) {
  const r = buildFavoriteRanking(data, leagueId, favorite);
  const sim = simulatePreferent(r.rows, r.prefRule);
  assert.ok(sim);
  assert.equal(sim.groups.length, 4);
  assert.ok(sim.groups.every(group => group.rows.length === 6));
  const groups = Array.from(sim.groups, group => ({
    number: group.number,
    mean: group.mean,
    teams: Array.from(group.rows, row => [row.team, row.groupId, row.position, row.rank, row.coef]),
  }));
  const difficultyOrder = groups.slice().sort((a, b) => b.mean - a.mean || a.number - b.number).map(g => g.number);
  return { groups, difficultyOrder, favoriteRank: r.rows.find(row => row.favorite)?.rank };
}

test('reimportar el mateix Infantil OR un altre dia no altera el pronòstic', () => {
  const monday = fixture();
  const tuesday = structuredClone(monday);
  tuesday.capturedAt = '2026-12-15T08:00:00Z';
  tuesday.competitions = Object.fromEntries(Object.entries(tuesday.competitions).reverse());
  for (const group of Object.values(tuesday.competitions)) {
    group.standingsAt = tuesday.capturedAt;
    group.standings.reverse();
  }
  assert.deepEqual(project(tuesday), project(monday));
});

test('una actualització d’una altra competició no altera Infantil OR', () => {
  const before = fixture();
  const after = structuredClone(before);
  after.competitions['4789:1'] = {
    leagueId: '4789', name: 'ALEVÍ OR 1', competition: 'ALEVÍ OR', category: 'ALEVÍ',
    standings: [{ team: favorite.team, pos: 1, played: 12, points: 36, gf: 50, ga: 9 }],
  };
  assert.deepEqual(project(after), project(before));
});

test('una dada esportiva rellevant sí que es reflecteix al pronòstic', () => {
  const before = fixture();
  const after = structuredClone(before);
  after.competitions['4786:10'].standings[0].points = 30;
  assert.notDeepEqual(project(after), project(before));
});

const matchModule = fs.readFileSync(require.resolve('../zonaok-pronostic.js'), 'utf8');
const upcoming = {iso:'2026-12-19',time:'13:00',competition:'ALEVÍ OR 3',home:'CALAFELL C',away:'BARÇA'};
const historyRows = Array.from({length:6},(_,i)=>({iso:'2026-11-0'+(i+1),time:'13:00',competition:upcoming.competition,home:i<3?'CALAFELL C':'BARÇA',away:'EQUIP '+i,homeScore:i,awayScore:1}));
function matchRuntime(window, fetch=()=>{throw Error('unexpected network')}) {
  const script=matchModule.replace(/(root\.ZonaOKPrediction=\{[^}]+)(\};)/, (_, fields, end)=>fields+',data'+end);
  assert.notEqual(script,matchModule,'El test ha de trobar l’export del model');
  vm.runInNewContext(script,{window,fetch});
  return window.ZonaOKPrediction;
}
test('Inici espera l’històric complet i comparteix la precàrrega amb el clic',async()=>{
  let calls=0,resolve;
  const waiting=new Promise(r=>resolve=r);
  const api=matchRuntime({ZonaOKFullAgendaRows:[historyRows[0],historyRows[3]],ZonaOKAgendaCoverage:{full:false},ZonaOKReadAgendaPacket:()=>{calls++;return waiting}});
  const warm=api.data(upcoming), click=api.data(upcoming);
  assert.equal(warm,click);
  let settled=false;click.then(()=>settled=true);
  await Promise.resolve();
  assert.equal(calls,1);assert.equal(settled,false);
  resolve({schema:'zonaok-all-v1',kind:'agenda',rows:historyRows});
  const result=api.predict(upcoming,await click,'2026-12-17');
  assert.equal(result.ok,true);assert.equal(result.nHome,3);assert.equal(result.nAway,3);
});
test('la temporada que ja s’ha carregat des d’un favorit es reutilitza',async()=>{
  const api=matchRuntime({ZonaOKFullAgendaRows:historyRows,ZonaOKAgendaCoverage:{full:true}});
  assert.equal(await api.data(upcoming),historyRows);
});
test('un error de càrrega no accepta una agenda curta i el següent clic reintenta',async()=>{
  let calls=0;
  const api=matchRuntime({},async url=>{
    assert.equal(url,'zonaok-tots-partits.json');
    let partial=++calls===1;
    return {ok:true,json:async()=>({schema:'zonaok-partits-total-v1',matches:historyRows,...(partial?{coverage:{start:'2026-12-07'}}:{})})};
  });
  await assert.rejects(api.data(upcoming),/Històric HC/);
  assert.equal(await api.data(upcoming),historyRows);assert.equal(calls,2);
});
test('HE continua llegint RFEP sense demanar l’històric d’HC',async()=>{
  const rfep={leagueId:'3568',status:'FINAL'};
  const api=matchRuntime({ZonaOKReadAgendaPacket:()=>{throw Error('HC no disponible')}},async url=>{
    assert.equal(url,'esp/resultats.json');
    return {ok:true,json:async()=>({source:'RFEP',rows:[rfep]})};
  });
  const result=await api.data({...upcoming,federation:'HE',leagueId:'3568'});
  assert.equal(result.length,1);assert.equal(result[0],rfep);
});

test('Circular 08: la Copa Generalitat talla a la primera volta, no al playoff d’ascens',()=>{
  const rows=Array.from({length:16},(_,i)=>({team:'Equip '+(i+1),position:i+1,pj:13}));
  assert.deepEqual(Array.from(copaGeneralitatCandidates(rows.slice().reverse()),x=>x.team),['Equip 1','Equip 2','Equip 3','Equip 4']);
  const later=rows.map((r,i)=>i===0?{...r,pj:16}:r);
  assert.equal(copaGeneralitatCandidates(later).length,0);
  assert.equal(copaGeneralitatCandidates(rows.slice(1)).length,0);
  assert.equal(copaGeneralitatCandidates(rows.map((r,i)=>i===0?{...r,pj:0}:r)).length,0);
  assert.equal(copaGeneralitatCandidates(rows.map((r,i)=>i===0?{...r,team:'Equip 2'}:r)).length,0);
});
test('Circular 09: les places nacionals es defineixen per categoria i no per posició catalana',()=>{
  for(const league of ['4789','4790','4791'])assert.equal(nationalYouthSlotCount({league}),4);
  for(const league of ['4804','4805'])assert.equal(nationalYouthSlotCount({league}),2);
  assert.equal(nationalYouthSlotCount({league:'4786'}),0);
});
test('Bronze i MiniFem ofereixen consulta de fase sense inventar destinacions',()=>{
  for(const league of ['4788','4791'])assert.equal(otherRule(league).confirmed,false);
  assert.equal(otherRule('4808').confirmed,true);
  assert.equal(otherRule('4789'),null);
});
