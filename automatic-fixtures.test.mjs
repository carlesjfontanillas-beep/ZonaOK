import test from 'node:test';
import assert from 'node:assert/strict';
import { activeFixtures, automaticFixtures } from './automatic-fixtures.mjs';
function d(rows){return {schema:'zonaok-partits-total-v1',coverage:{start:'2026-12-13',end:'2026-12-26'},matches:rows};}
const now=Date.parse('2026-12-19T08:20:00Z'),base={iso:'2026-12-19',time:'09:00',home:'PALAU B',away:'VILA-SANA B',competition:'FEM 13 OR'};
test('HC senior/base use catalogue even without FECAPA id',async()=>{
 const rows=await activeFixtures(d([base]),now);assert.equal(rows.length,1);
 assert.match(rows[0].id,/^HC:A:20261219:[a-f0-9]{32}$/);
 assert.equal(rows[0].open,Date.parse('2026-12-19T08:00:00Z'));
 assert.equal(rows[0].close,Date.parse('2026-12-19T10:00:00Z'));
 assert.deepEqual(rows[0].rosters,{home:{},away:{}});
});
test('retains the same community ID when official identifiers arrive',async()=>{
 const [a]=await activeFixtures(d([base]),now);
 const [b]=await activeFixtures(d([{...base,matchId:'158500',leagueId:'5001'}]),now);assert.equal(a.id,b.id);
});
test('does not open Nacional Catalana, HE, WS or friendlies',async()=>{
 const r=[{...base,competition:'Nacional Catalana Femenina'},{...base,federation:'HE'},{...base,federation:'WS'},{...base,friendly:true},{...base,competition:'Amistós'}];
 assert.deepEqual(await activeFixtures(d(r),now),[]);
});
test('blocks unstarted, expired, postponed, cancelled and final fixtures',async()=>{
 for(const r of [{...base,time:'11:00'},{...base,time:'07:00'},{...base,status:'AJORNAT'},{...base,status:'CANCEL·LAT'},{...base,status:'FINAL'},{...base,homeScore:0,awayScore:0}])assert.deepEqual(await activeFixtures(d([r]),now),[]);
});
test('keeps in-play official scores editable without changing their authority',async()=>{
 assert.equal((await activeFixtures(d([{...base,status:'EN JOC',homeScore:2,awayScore:1}]),now)).length,1);
});
test('ignores an ambiguous duplicate and does not mix categories',async()=>{
 assert.deepEqual(await activeFixtures(d([base,{...base,matchId:'1234'}]),now),[]);
 const rows=await activeFixtures(d([base,{...base,competition:'FEM 13 PLATA'}]),now);
 assert.equal(rows.length,2);assert.notEqual(rows[0].id,rows[1].id);
});
test('stale or malformed catalogues fail closed',async()=>{
 await assert.rejects(activeFixtures({},now),/catalogue/);
 await assert.rejects(activeFixtures({...d([base]),coverage:{start:'2026-11-02',end:'2026-11-09'}},now),/coverage/);
});
test('uses the right time zone across midnight and summer',async()=>{
 assert.equal((await activeFixtures(d([{...base,iso:'2026-12-18',time:'23:30'}]),Date.parse('2026-12-19T00:00:00Z'))).length,1);
 const summer={...base,iso:'2027-05-01',time:'09:00'};
 assert.equal((await activeFixtures({...d([summer]),coverage:{start:'2027-04-25',end:'2027-05-03'}},Date.parse('2027-05-01T07:10:00Z')))[0].open,Date.parse('2027-05-01T07:00:00Z'));
});
test('keeps automatic discovery off unless the HC-only switch is enabled',async()=>{
 assert.deepEqual(await automaticFixtures({COMMUNITY_HC_AUTO:'no',REAL_WRITES_ENABLED:'yes'},now),[]);
 assert.deepEqual(await automaticFixtures({COMMUNITY_HC_AUTO:'yes',REAL_WRITES_ENABLED:'no'},now),[]);
});