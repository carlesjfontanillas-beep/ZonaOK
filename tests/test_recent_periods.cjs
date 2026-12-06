const assert=require('node:assert/strict');
const {rowsInPeriod,mergeHELive,mergeHEPublished}=require('../zonaok-resultats-7dies.js');
const row=(iso,time,status='',competition='INFANTIL OR 10')=>({iso,time,status,competition,home:'A',away:'B'});
const now=new Date('2026-11-25T20:37:00Z'); // 21:37 a Madrid
const rows=[row('2026-11-25','21:37','FINAL'),row('2026-11-25','21:38'),row('2026-11-23','22:00','FINAL'),row('2026-11-18','21:37','FINAL'),row('2026-11-18','21:36','FINAL'),row('2026-12-02','21:37'),row('2026-12-02','21:38'),row('2026-11-26','09:00'),row('2026-11-26','08:00','AJORNAT'),row('2026-11-25','21:30','EN JOC')];
assert.deepEqual(rowsInPeriod(rows,'past',now).map(r=>r.iso+' '+r.time),['2026-11-25 21:37','2026-11-23 22:00','2026-11-18 21:37']);
assert.deepEqual(rowsInPeriod(rows,'upcoming',now).map(r=>r.iso+' '+r.time),['2026-11-25 21:38','2026-11-26 09:00','2026-12-02 21:37']);
const dst=new Date('2026-10-24T18:00:00Z');assert.equal(rowsInPeriod([row('2026-10-31','20:00'),row('2026-10-31','20:01')],'upcoming',dst).length,1);
assert.equal(rowsInPeriod([], 'upcoming',now).length,0);
console.log('Proves dels dos períodes de set dies superades');

const he={federation:'HE',leagueId:'HE:3568',officialMatchId:'',matchId:'',iso:'2026-12-05',time:'16:10',competition:'OK LIGA MASCULINA',home:'REUS DEPORTIU BRASILIA',away:'PONS LLEIDA',status:'',homeScore:null,awayScore:null};
const final={...he,leagueId:'3568',status:'FINAL',homeScore:5,awayScore:0,capturedAt:'2026-12-05T17:19:41Z'};
const packet=(rows)=>({source:'RFEP',rows});
const merged=mergeHELive([he],packet([final]))[0];
assert.equal(merged.homeScore,5);
assert.equal(merged.awayScore,0);
assert.equal(merged.matchId,'');
assert.equal(merged.status,'FINAL');
assert.equal(rowsInPeriod([merged],'past',new Date('2026-12-05T17:30:00Z')).length,1);
assert.equal(mergeHELive([he],packet([{...final,time:'16:11'}]))[0].homeScore,null);
assert.equal(mergeHELive([he],packet([final,final]))[0].homeScore,null);
assert.equal(mergeHELive([he,{...he}],packet([final]))[0].homeScore,null);
assert.equal(mergeHELive([{...he,officialMatchId:'1234'}],packet([{...final,matchId:'5678'}]))[0].homeScore,null);
assert.equal(mergeHEPublished([he],{...packet([]),finalsSenseId:[final]},packet([]))[0].homeScore,5);
assert.equal(mergeHEPublished([he],{...packet([]),finalsSenseId:[final]},packet([{...final,status:'EN JUEGO',homeScore:1}]))[0].homeScore,5);
assert.equal(mergeHELive([merged],packet([{...final,homeScore:3,capturedAt:'2026-12-05T17:00:00Z'}]))[0].homeScore,5);
console.log('HE: finals sense ID, correspondència única, persistència i protecció de marcadors validats');

// A missing marker moves out of live exactly at 180 minutes; official live stays.
const pending={...row('2026-12-06','18:45'),homeScore:null,awayScore:null};
for(const federation of ['HC','HE']){
 const p={...pending,federation};
 const before=new Date('2026-12-06T20:44:00Z'),edge=new Date('2026-12-06T20:45:00Z');
 assert.equal(rowsInPeriod([p],'live',before).length,1);
 assert.equal(rowsInPeriod([p],'past',before).length,0);
 assert.equal(rowsInPeriod([p],'live',edge).length,0);
 assert.equal(rowsInPeriod([p],'past',edge).length,1);
 assert.equal(rowsInPeriod([{...p,status:'EN JOC'}],'live',edge).length,1);
 assert.equal(rowsInPeriod([{...p,status:'AJORNAT'}],'past',edge).length,0);
 assert.equal(p.status,'');
}
