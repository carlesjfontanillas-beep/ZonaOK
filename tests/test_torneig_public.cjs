const {test}=require('node:test'),assert=require('node:assert/strict');
const {tournamentProjection,tournamentMatchId,tournamentPublicScoreRow,tournamentScoreSnapshot,confirmTournamentPublicScore}=require('../zonaok-amistosos.js');
const p=require('../torneig-geieg-la-bola-2026.json'), cat=p.categories.find(x=>x.id==='alevi');
const project=(remote=[],local=[])=>tournamentProjection([p],remote,local);
const eligible=project().filter(x=>x.tournament.categoryId===cat.id&&x.tournament.phase==='Grup B');
const match=eligible.find(x=>x.tournament.fixtureId==='b2');
function score(row,h,a){return {...row,homeScore:h,awayScore:a};}
const remote=eligible.map(row=>tournamentPublicScoreRow(row,score(row,0,1),row));
test('A second session sees all public Aleví group scores and the Barça final',()=>{
 const rows=project(remote);const f=rows.find(x=>x.tournament.categoryId==='alevi'&&x.tournament.phase==='Final');
 assert.equal(f.away.name,'Barça'); assert.equal(f.home.name,'1r del grup A');
 assert.equal(rows.find(x=>x.id===match.id).homeScore,0);
 assert.equal(rows.find(x=>x.id===match.id).tournament.publicScore,true);
 assert.equal(rows.filter(x=>x.id===match.id).length,1);
 const snapshot=tournamentScoreSnapshot(rows);
 assert.equal(snapshot.find(r=>r.id==='pos-3'&&r.category==='alevi').away,'Barça');
});
test('Published score cannot be displaced by old IndexedDB or a row with wrong teams',()=>{
 const old=score(match,10,1);
 let row=project(remote,[old]).find(x=>x.id===match.id);
 assert.equal(row.homeScore,0); assert.equal(row.tournament.localEdit,false);
 const wrong={...remote.find(x=>x.id===match.id),away:{name:'Un altre club',category:'Aleví',scope:'HC'}};
 row=project([wrong]).find(x=>x.id===match.id);
 assert.equal(row.homeScore,null);assert.equal(row.tournament.publicScore,false);
 assert.equal(project([{...wrong,id:'torneig-not-in-the-program'}]).some(x=>x.id==='torneig-not-in-the-program'),false);
});
test('Publication contains no notes, private roster, local card options or manual tiebreak',()=>{
 const row=tournamentPublicScoreRow(match,{...score(match,1,1),matchLog:[{kind:'final',team:null,minute:30,at:1}],playerStats:{private:true},tournamentWinner:'home',cardColor:'#abcdef'},match);
 assert.deepEqual(Object.keys(row).sort(),['id','category','home','away','venue','date','time','homeScore','awayScore'].sort());
 assert.throws(()=>tournamentPublicScoreRow(match,{...score(match,0,1),matchLog:[{kind:'start',team:null,minute:0,at:1}]},match),/finalitzat/);
 assert.throws(()=>tournamentPublicScoreRow(match,score(match,0,1),{...match,time:'17:00'}),/programa públic/);
});
test('Verification requires exact fixture and scores in an independent public GET',async()=>{
 const expected=remote.find(x=>x.id===match.id);
 const fetcher=row=>async(_url,options)=>{assert.equal(options.cache,'no-store');assert.equal(options.credentials,'omit');return new Response(JSON.stringify({schema:'zonaok-amistosos-v1',rows:[row]}));};
 assert.equal(await confirmTournamentPublicScore(fetcher(expected),expected),true);
 assert.equal(await confirmTournamentPublicScore(fetcher({...expected,awayScore:2}),expected),false);
});
