import test from 'node:test';
import assert from 'node:assert/strict';
import {federatedFixtures as verify} from './federated-fixtures.mjs';
const date='2026-12-20',stamp=date+'T15:40:00Z',now=Date.parse(date+'T15:41:00Z');
const base={iso:date,time:'16:30',officialDate:date,officialTime:'16:30',home:'Local',away:'Visitant',competition:'OK LIGA',leagueId:'3568',matchId:'34491',homeTeamId:'12',awayTeamId:'13',round:'11',scheduleConfirmed:true,dateProvisional:false,timeProvisional:false};
function fixture(fed='HE',a={},l={},rs=[],review={}){
 const row={...base,...(fed==='WS'?{leagueId:'339',matchId:'3521',federation:'WS',time:'15:30',officialTime:'15:30'}:{}),...a};
 const p=r=>({source:fed==='HE'?'RFEP':'WSE',...(fed==='WS'?{federation:'WS'}:{}),capturedAt:stamp,rows:r});
 const packets={agenda:p([row]),live:p([{...row,status:'EN JUEGO',homeScore:1,awayScore:0,...l}]),results:p(rs)};
 const config=[{...row,id:fed+':'+row.leagueId+':'+row.matchId,timeZone:fed==='WS'?'Europe/Lisbon':'Europe/Madrid',kickoffUTC:date+'T15:30:00Z',...review}];
 return {row,packets,config};
}
const run=(fed,f,enabled=true)=>verify(fed,f.packets,f.config,now,enabled);
test('HE and WS admit only their exact canonical IDs, independent UTC zones and no scoreboard',()=>{
 for(const tag of ['HE','WS']){
  const f=fixture(tag),r=run(tag,f);
  assert.equal(r.rows.length,1);const c=r.rows[0];
  assert.equal(c.id,f.config[0].id);assert.deepEqual(c.rosters,{home:{},away:{}});assert.ok(!('homeScore' in c)&&!('awayScore' in c));
  assert.equal(c.open,Date.parse(date+'T15:30:00Z'));
 }
});
test('refuses disabled state, wrong source, missing/duplicate IDs, namespace and swapped teams',()=>{
 let f=fixture();
 assert.equal(run('HE',f,false).denied.disabled,1);
 f.packets.results.source='WSE';assert.equal(run('HE',f).denied.source_unavailable,1);
 f=fixture('HE',{}, {matchId:''});assert.equal(run('HE',f).rows.length,0);
 f=fixture();f.packets.agenda.rows.push({...f.row});assert.equal(run('HE',f).rows.length,0);
 f=fixture('HE',{}, {home:base.away,away:base.home});assert.equal(run('HE',f).denied.identity_or_scope_mismatch,1);
 f=fixture('HE',{}, {},[],{id:'WS:3568:34491'});assert.equal(run('HE',f).rows.length,0);
 f=fixture();f.config.push(f.config[0]);assert.equal(run('HE',f).rows.length,0);
});
test('final and postponements close writes even if live is still in play, including result with blank status',()=>{
 for(const status of ['FINAL','APLAZADO','SUSPÈS','ABANDONAT']){
  let f=fixture('HE',{}, {status}); assert.equal(run('HE',f).denied.final_or_stopped,1);
 }
 const f=fixture('HE',{}, {},[{...base,status:'',homeScore:3,awayScore:2}]);assert.equal(run('HE',f).denied.final_or_stopped,1);
});
test('rejects premature, stale and provisional records, plus missing or fabricated timezone',()=>{
 let f=fixture('HE',{scheduleConfirmed:false});
 assert.equal(run('HE',f).denied.unconfirmed_calendar_slot,1);
 f=fixture('WS',{}, {},[],{timeZone:'Europe/Madrid'});assert.equal(run('WS',f).denied.unverified_timezone,1);
 f=fixture('WS',{}, {},[],{timeZone:''});assert.equal(run('WS',f).denied.unverified_timezone,1);
 f=fixture('HE',{}, {capturedAt:date+'T15:05:00Z'});assert.equal(run('HE',f).denied.no_fresh_in_play_confirmation,1);
 f=fixture('HE',{}, {status:'PREVIA',homeScore:null,awayScore:null});assert.equal(run('HE',f).denied.no_fresh_in_play_confirmation,1);
 f=fixture();f.packets.results.leagueCapturedAt={'3568':date+'T14:00:00Z'};assert.equal(run('HE',f).denied.no_fresh_in_play_confirmation,1);
 assert.equal(verify('HE',f.packets,f.config,Date.parse(date+'T13:30:00Z'),true).denied.outside_edit_window,1);
});
test('identities never accept alternate kickoff, mixed federation or friendlies',()=>{
 for(const suspect of [{time:'16:35'},{federation:'WS'},{friendly:true},{competition:'Nacional Catalana'}, {homeTeamId:'99'}]){
  assert.equal(run('HE',fixture('HE',{},suspect)).rows.length,0);
 }
});
test('fixed-origin adapter uses GET only, independent opt-in, no request for unreviewed fixtures or off switch',async()=>{
 const {publishedFederatedFixtures}=await import('./federated-fixtures.mjs');
 const f=fixture('WS'), seen=[];
 const mock=async (u,o)=>{
   const m=/^https:\/\/carlesjfontanillas-beep\.github\.io\/ZonaOK\/ws\/(agenda|directe|resultats)\.json$/.exec(u);
   assert.ok(m);assert.equal(o.method,'GET');assert.equal(o.redirect,'error');assert.equal(o.credentials,'omit');
   seen.push(m[1]);return Response.json(f.packets[({agenda:'agenda',directe:'live',resultats:'results'})[m[1]]]);
 };
 const v=await publishedFederatedFixtures('WS',{COMMUNITY_ELIGIBLE_HE_WRITES:'yes'},f.config,mock,now);
 assert.equal(v.rows.length,0);assert.equal(seen.length,0);
 assert.equal((await publishedFederatedFixtures('WS',{COMMUNITY_ELIGIBLE_WS_WRITES:'yes'},[],mock,now)).rows.length,0);
 assert.equal(seen.length,0);
 assert.equal((await publishedFederatedFixtures('WS',{COMMUNITY_ELIGIBLE_WS_WRITES:'yes'},f.config,mock,now)).rows.length,1);
 assert.deepEqual(seen.sort(),['agenda','directe','resultats']);
});
