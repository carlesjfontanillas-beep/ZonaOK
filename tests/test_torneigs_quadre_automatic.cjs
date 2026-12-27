'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tournamentProjection,tournamentMatchId,encode,decode}=require('../zonaok-amistosos.js');
const {resolve,addBracket}=require('../torneigs.js');
const read=f=>JSON.parse(fs.readFileSync(require.resolve('../'+f),'utf-8'));
const get=(rows,p,c,id)=>rows.find(r=>r.id===tournamentMatchId(p.id,c.id,id));
function groupRows(p,c,options={}){
 const init=tournamentProjection([p]);
 return c.fixtures.filter(f=>/^Grup [AB]$/.test(f.phase)).map(f=>{
  const rank=c.groups[f.phase.at(-1)];
  const win=rank.indexOf(f.home)<rank.indexOf(f.away);
  const x={...get(init,p,c,f.id),homeScore:win?2:0,awayScore:win?0:2};
  if(options.reverseA&&f.phase==='Grup A')return {...x,homeScore:x.awayScore,awayScore:x.homeScore};
  return x;
 });
}
test('La Bola: primers de cada grup arriben a la final, sense crear semifinals inexistents',()=>{
 const p=read('torneig-geieg-la-bola-2026.json'), c=p.categories.find(x=>x.id==='prebenjami'), rows=groupRows(p,c);
 const full=get(tournamentProjection([p],[],rows),p,c,'pos-3');
 assert.deepEqual([full.home.name,full.away.name], [c.groups.A[0],c.groups.B[0]]);
 assert.equal(c.fixtures.some(f=>/^Semifinal/.test(f.phase)),false);
 const partial=get(tournamentProjection([p],[],rows.slice(1)),p,c,'pos-3');assert.equal(partial.home.name,'1r del grup A');
 const interrupted=[{...rows[0],matchLog:[{kind:'first',team:null,minute:0,at:1}]},...rows.slice(1)];
 assert.equal(get(tournamentProjection([p],[],interrupted),p,c,'pos-3').home.name,'1r del grup A');
 const independentFeed=new Map(rows.map(r=>[r.tournament.fixtureId,r]));
 assert.deepEqual([resolve(c,independentFeed).find(r=>r.id==='pos-3').home,resolve(c,independentFeed).find(r=>r.id==='pos-3').away],[full.home.name,full.away.name]);
});
test('Reus i Horta: els classificats passen a semifinals, i el desempat confirmat a la final',()=>{
 for(const [path,cat] of [['torneig-reus-deportiu-2026.json','benjami'],['torneig-horta-2027.json','a']]){
  const p=read(path),c=p.categories.find(x=>x.id===cat),rounds=groupRows(p,c);
  const semis=c.fixtures.filter(f=>/^Semifinal/.test(f.phase)),final=c.fixtures.find(f=>f.phase==='Final');
  const phase=tournamentProjection([p],[],rounds);const s1=get(phase,p,c,semis[0].id),s2=get(phase,p,c,semis[1].id);
  assert.deepEqual([s1.home.name,s1.away.name,s2.home.name,s2.away.name],[c.groups.A[0],c.groups.B[1],c.groups.B[0],c.groups.A[1]]);
  const mark=[...rounds,{...s1,homeScore:4,awayScore:4},{...s2,homeScore:2,awayScore:0}];
  const pending=get(tournamentProjection([p],[],mark),p,c,final.id);assert.equal(pending.tournament.pending,true);
  mark[mark.length-2].tournamentWinner='away';
  const after=get(tournamentProjection([p],[],decode(encode(mark))),p,c,final.id);
  assert.deepEqual([after.home.name,after.away.name],[s1.away.name,s2.home.name]);
  // Corrections of group scores invalidate a bound semifinal result with different participants.
  const replaced=[...groupRows(p,c,{reverseA:true}),...mark.slice(-2)];
  const newS1=get(tournamentProjection([p],[],replaced),p,c,semis[0].id);
  assert.equal(newS1.home.name,c.groups.A.at(-1));assert.equal(newS1.homeScore,null);
 }
});
test('un empat de punts no assigna una plaça sense desempat',()=>{
 const p=read('torneig-geieg-la-bola-2026.json'),c=p.categories[0],rows=groupRows(p,c).map(r=>({...r,homeScore:0,awayScore:0}));
 const q=get(tournamentProjection([p],[],rows),p,c,'pos-3');assert.ok(q.tournament.pending);assert.equal(q.home.name,'1r del grup A');
});
test('el quadre nou d’un grup vincula el primer i el guanyador de la semifinal 2n–3r',()=>{
 const c={groups:{A:['A','B','C'],B:[]},fixtures:[]};
 const q=addBracket(c,'Pista');assert.equal(q.length,2);
 assert.deepEqual(q.map(x=>[x.home,x.away]),[['@A2','@A3'],['@A1','@guany:sf1']]);
});
test('el directori ordena per data d’inici descendent i deixa els que no tenen data al final',()=>{
 const {tournamentDirectoryOrder}=require('../torneigs.js');
 const rows=[{id:'bola',startDate:'2026-08-29'},{id:'sense'},{id:'horta',startDate:'2027-01-02'},{id:'reus',startDate:'2026-09-03'}];
 assert.deepEqual(rows.sort(tournamentDirectoryOrder).map(x=>x.id),['horta','reus','bola','sense']);
});

test('Els esquemes situen 5è–6è i 7è–8è junts, i 3r–4t sol sota',()=>{
 const {diagramPlacementRows}=require('../torneigs.js');
 const f=[{id:'34',phase:'3r i 4t lloc'},{id:'56',phase:'5è i 6è lloc'},{id:'78',phase:'7è i 8è lloc'}];
 assert.deepEqual(diagramPlacementRows(f).map(row=>row.map(x=>x.id)),[['56','78'],['34']]);
 assert.deepEqual(diagramPlacementRows(f.slice(0,2)).map(row=>row.map(x=>x.id)),[['56'],['34']]);
 assert.deepEqual(diagramPlacementRows([f[0]]),[[f[0]]]);
});
