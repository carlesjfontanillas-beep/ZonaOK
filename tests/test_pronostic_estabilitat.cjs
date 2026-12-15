const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../zonaok-ranking.js'), 'utf8');
const footer = source.lastIndexOf('})();');
assert.notEqual(footer, -1, 'No s’ha trobat el tancament del mòdul de pronòstic');
const exportsLine = 'window.forecastTest = { buildFavoriteRanking, simulatePreferent };\n';
const context = { window: {} };
vm.runInNewContext(source.slice(0, footer) + exportsLine + source.slice(footer), context);
const { buildFavoriteRanking, simulatePreferent } = context.window.forecastTest;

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
