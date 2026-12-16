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
