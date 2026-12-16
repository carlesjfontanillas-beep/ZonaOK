const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const js = fs.readFileSync(require('node:path').join(__dirname, '../jugadors.js'), 'utf8');
const read = (a,b) => js.slice(js.indexOf(a),js.indexOf(b));
function run(annotation, scores=[0,1,2]) {
  const tiles = [];
  let note;
  const node = () => ({textContent:'', setAttribute(){}, append(){}, isConnected:true});
  const sandbox = { Set, document:{}, window:{ZonaOKKeepers:{recordKey:(_s,l,m)=>l+'|'+m,summary:()=>annotation},addEventListener(){}},
    el:(tag)=>{ const n=node(); if(tag==='p'&&!note)note=n; return n;},
    stat:(label,text)=>{const b={textContent:text??'—'}; return {label,b,querySelector:()=>b};},
    decimal:(n)=>n.toFixed(2).replace('.',','),
    loadKeeperCounts:()=>Promise.resolve(),
  };
  vm.runInNewContext(read('function teamScore(', 'function playerTeamGoalLabel(')+read('function individualKeeperBlocks(', 'function individualMatchNote(')+'; this.render=individualKeeperBlocks; this.team=keeperStats;',sandbox);
  const match=scores.map((n,i)=>({matchId:String(i+1),leagueId:'4789',side:'home',position:'goalkeeper',fixture:{homeScore:5,awayScore:n}}));
  sandbox.render(node(),{prepend:(...nodes)=>tiles.push(...nodes)},'70071','Magí','HC',[],match,sandbox.team(match));
  return tiles.map(x=>x.b.textContent);
}
test('three verified personal goals and team goals include the clean sheet',()=>assert.deepEqual(run({goals:3,matches:3,complete:3}),['3/3','1,00','1,00']));
test('one known clean sheet does not turn two unknown matches into zero',()=>assert.deepEqual(run({goals:0,matches:1,complete:1}),['—/3*','—','1,00']));
test('partial goals remain visible and complete zero remains a real zero',()=>{
  assert.deepEqual(run({goals:1,matches:2,complete:1}),['1/3*','—','1,00']);
  assert.deepEqual(run({goals:0,matches:1,complete:1},[0]),['0/0','0,00','0,00']);
});
test('keeper summary no longer renders confirmed participation',()=>assert.doesNotMatch(read('function keeperBlock(', 'const keeperRankHelp='),/Participació confirmada/));
test('team season includes matches without the keeper but not other teams, groups or live matches',()=>{
 const context={};vm.runInNewContext(read('function teamScore(', 'function playerTeamGoalLabel(')+'; this.season=keeperTeamSeason;',context);
 const base={leagueId:'4789',competition:'Aleví OR 3',iso:'2026-10-10',status:'FINAL',homeScore:3,awayScore:1,home:'Barça',away:'Rival'};
 const members=[{leagueId:'4789',teamFilterId:'11173',teamName:'BARÇA',groupName:'ALEVÍ OR 3'}];
 const fixtures=[
  {...base,matchId:'1'},{...base,matchId:'1'},{...base,matchId:'2',home:'Rival',away:'BARÇA',homeScore:0,awayScore:7},
  {...base,matchId:'3',competition:'Aleví OR 4'},{...base,matchId:'4',status:'En joc'},
  {...base,matchId:'5',competition:'Amistós'},{...base,matchId:'7',home:'Barça B'},
  {...base,matchId:'8',homeTeamId:'11174'}, {...base,matchId:'9',status:'Ajornat',homeScore:0,awayScore:0},
  {...base,matchId:'10',status:'',scoreSource:'Agenda',scoreUpdatedAt:'2026-10-10T12:00:00Z'},
 ];
 const x=context.season('HC',members,fixtures,'2026-12-16');
 assert.deepEqual([x.n,x.gf,x.gc,x.diff,x.clean],[3,13,2,11,1]);
});
test('HE and WS season use scoped team IDs without requiring an acta',()=>{
 const context={};vm.runInNewContext(read('function teamScore(', 'function playerTeamGoalLabel(')+'; this.season=keeperTeamSeason;',context);
 for(const scope of ['HE','WS']){
  const x=context.season(scope,[{leagueId:'11',teamId:'12',teamName:'Nom curt'}],[{leagueId:scope+':11',iso:'2026-10-10',status:'FINAL',matchId:'9',homeTeamId:scope+':12',home:'Nom oficial',away:'Rival',homeScore:4,awayScore:0}],'2026-12-16');
  assert.deepEqual([x.n,x.gf,x.gc],[1,4,0]);
 }
});
