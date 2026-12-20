'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tournamentProjection,entryColor,tournamentMatchId,decode,inPeriod}=require('../zonaok-amistosos.js');
const read=f=>JSON.parse(fs.readFileSync(require.resolve('../'+f),'utf-8'));
const programs=['torneig-horta-2027.json','torneig-geieg-la-bola-2026.json','torneig-reus-deportiu-2026.json'].map(read);
const publicFeed=decode(JSON.stringify(read('zonaok-amistosos-publics.json'))).map(x=>({...x,visibility:'public'}));
const now='2026-12-29T10:00';
test('all published cups are distinct from friendlies and keep stable IDs',()=>{
 const rows=tournamentProjection(programs,publicFeed);
 assert.equal(rows.filter(x=>x.tournament).length,148);
 assert.equal(rows.filter(x=>!x.tournament).length,1);
 assert.equal(rows.filter(x=>x.tournament?.shared).length,24);
 assert.equal(new Set(rows.map(x=>x.id)).size,rows.length);
 assert.equal(entryColor(rows.find(x=>x.tournament)), '#e5b34d');
 assert.equal(entryColor(rows.find(x=>!x.tournament)),'#444444');
 const same=rows.filter(x=>x.id==='amistos-horta-20270102-0900-toda');assert.equal(same.length,1);assert.equal(same[0].away.category,'INFANTIL OR  1');
 assert.ok(rows.some(x=>x.tournament?.pending&&!x.time&&x.date==='2026-09-05'));
 assert.ok(rows.some(x=>x.tournament?.phase==='Final'&&x.tournament.pending));
 assert.equal(rows.filter(r=>r.tournament&&inPeriod(r,'upcoming',now)).length,40);
});
test('local edits preserve the official tournament and are never published as friendlies',()=>{
 const all=tournamentProjection(programs,publicFeed), r=all.find(x=>x.tournament?.id==='reus-deportiu-2026'&&x.home.name==='Reus Deportiu A'&&x.time);
 const local={...r,homeScore:2,awayScore:1,cardColor:'#dbefff'};
 const shadow=tournamentProjection(programs,publicFeed,[local]).find(x=>x.id===r.id);
 assert.deepEqual([shadow.homeScore,shadow.awayScore,entryColor(shadow)],[2,1,'#dbefff']);
 assert.ok(shadow.tournament.localEdit);assert.equal(shadow.tournament.shared,false);
 assert.equal(tournamentProjection(programs,publicFeed).find(x=>x.id===r.id).homeScore,null);
 // An unregistered public record must not take control of a future published archive fixture.
 const malicious=tournamentProjection(programs,[...publicFeed,{...local,category:'Fake'}]).find(x=>x.id===r.id);
 assert.equal(malicious.category,r.category);assert.equal(malicious.homeScore,null);
});
test('eliminations retain placeholders; a completed semifinal can populate the final',()=>{
 const p={id:'demo-torneig',name:'Demo',location:'Pista 1',categories:[{id:'a',label:'Aleví',fixtures:[
   {id:'sf1',home:'A',away:'B',homeScore:2,awayScore:1,date:'2027-01-02',time:'10:00',phase:'Semifinal 1'},
   {id:'f',home:'@guany:sf1',away:'@B1',date:'2027-01-02',time:'11:00',phase:'Final'}]}]};
 const r=tournamentProjection([p]).find(x=>x.id===tournamentMatchId('demo-torneig','a','f'));assert.equal(r.home.name,'A');assert.equal(r.away.name,'1r del grup B');assert.equal(r.homeScore,null);
});
test('removing a former friendly entry leaves the public tournament schedule intact',()=>{
 const id='amistos-horta-20270102-0900-toda';
 const q=tournamentProjection(programs,publicFeed,[],null,new Set([id]));
 const r=q.find(x=>x.id===id);assert.equal(r.tournament.id,'vi-nadal-horta-2027');
 assert.equal(r.tournament.shared,false);assert.equal(r.homeScore,null);
});
test('a tournament match requires a matching followed team, club, or competition',()=>{
 const {tournamentFollowed}=require('../zonaok-amistosos.js');
 const rows=tournamentProjection(programs,publicFeed);
 const h=rows.find(x=>x.id==='amistos-horta-20270102-0900-toda');
 const f=rows.find(x=>!x.tournament);
 assert.equal(tournamentFollowed(f,{}),true);
 assert.equal(tournamentFollowed(h,{}),false);
 assert.equal(tournamentFollowed(h,{teams:['TEAM|FC BARCELONA|INFANTIL OR 1']}),true);
 assert.equal(tournamentFollowed(h,{teams:['TEAM|BARÇA|ALEVÍ OR 3']}),false);
 assert.equal(tournamentFollowed(h,{teams:['TEAM|BARÇA|INFANTIL OR 10']}),false);
 assert.equal(tournamentFollowed(h,{clubs:['UE HORTA'],teams:['TEAM|BARÇA|ALEVÍ OR 3']}),true);
 assert.equal(tournamentFollowed(h,{clubs:['CP CALAFELL']}),false);
 assert.equal(tournamentFollowed(h,{categories:['INFANTIL OR 1']}),true);
 assert.equal(tournamentFollowed(h,{competitions:['INFANTIL OR']}),true);
 assert.equal(tournamentFollowed(h,{competitions:['ALEVÍ OR']}),false);
 assert.equal(tournamentFollowed(h,{competitions:[h.tournament.name]}),true);
 const s=rows.find(r=>r.tournament?.id==='reus-deportiu-2026'&&r.category==='Juvenil'&&r.away.name==='FC Barcelona');
 assert.ok(s);assert.equal(tournamentFollowed(s,{teams:['TEAM|BARÇA|JUVENIL OR 3']}),true);
 assert.equal(tournamentFollowed(s,{teams:['HE|BARÇA|JUVENIL OR 3']}),false);
 const placeholder=rows.find(r=>r.tournament?.id==='vi-nadal-horta-2027'&&r.tournament.pending);
 assert.equal(tournamentFollowed(placeholder,{clubs:['UE HORTA']}),false);
 assert.equal(tournamentFollowed(placeholder,{competitions:[placeholder.tournament.name]}),true);
});
