'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tournamentProjection}=require('../zonaok-amistosos.js');
const {resolve}=require('../torneigs.js');
const seed=require('../zonaok-torneigs-publics.json');
const id='vi-nadal-horta-2027',get=p=>p.tournaments.find(t=>t.id===id);
const script=fs.readFileSync(require.resolve('../zonaok-torneigs-publics.js'),'utf8').replace(/export /g,'').replace(/import\.meta\.url/g,'"https://example.test/reader.js"');
const mock=()=>({schema:'zonaok-torneig-resultats-v1',ranks:{a:{A:['BARÇA','IGUALADA HC','UNIÓ ESPORTIVA D’HORTA B'],B:['CH CALDES','CERDANYOLA CH','UNIÓ ESPORTIVA D’HORTA A']}},rows:[
 {id:'a-sf1',home:'BARÇA',away:'CERDANYOLA CH',homeScore:2,awayScore:2,winner:'home'},
 {id:'a-sf2',home:'CH CALDES',away:'IGUALADA HC',homeScore:3,awayScore:0},
 {id:'amistos-horta-20270103-0900-toda',home:'UNIÓ ESPORTIVA D’HORTA B',away:'BARÇA',homeScore:1,awayScore:4}
]});
const load=(feed,requests=[],remote=seed)=>new Function('fetch',script+';return {ZonaOKLoadPublicTournaments,readTournamentService,confirmedHorta};')(async url=>{
 const u=String(url);requests.push(u);
 return {ok:true,json:async()=>u.includes('catalogue=1')?{...remote,revision:2}:u.includes('resultats.json')?feed:seed};
});
const proj=t=>tournamentProjection([t],[],[],t.officialResults);
const match=(rows,id)=>rows.find(r=>r.tournament.fixtureId===id);
test('The shared reader fetches organizer ranks and scores, preserving the Caldes overlay',async()=>{
 const requests=[],p=load(mock(),requests),merged=await p.ZonaOKLoadPublicTournaments(),t=get(merged);
 assert.ok(requests.some(u=>u.endsWith('/torneig-horta-2027-resultats.json')));
 assert.equal(t.officialResults.ranks.a.A[0],'BARÇA');
 const r=proj(t),sf=match(r,'a-sf1'),f=match(r,'a-final');
 assert.deepEqual([sf.home.name,sf.away.name,sf.homeScore,sf.awayScore,sf.winner],['BARÇA','CERDANYOLA CH',2,2,'BARÇA']);
 assert.deepEqual([f.home.name,f.away.name],['BARÇA','CH CALDES']);
 const c=t.categories.find(c=>c.id==='a'),bracket=resolve({...c,ranks:t.officialResults.ranks.a},new Map(t.officialResults.rows.map(r=>[r.id,r])));
 assert.equal(bracket.find(x=>x.id==='a-final').home,'BARÇA');
 assert.equal(merged.tournaments.find(t=>t.id==='patins-de-gel-4x4-caldes-2026').categories.find(c=>c.id==='alevi').fixtures.find(f=>f.id==='alevi-final').winner,'away');
});
test('Do not resolve a tie without an official winner, or accept incorrect or duplicate participants',()=>{
 const feed=mock();delete feed.rows[0].winner;
 let p=load(feed),t=get(p.confirmedHorta(seed,seed,feed));
 assert.notEqual(match(proj(t),'a-final').home.name,'BARÇA');
 feed.ranks.a.A=['BARÇA','BARÇA','IGUALADA HC'];t=get(p.confirmedHorta(seed,seed,feed));assert.equal(t.officialResults.ranks.a?.A,undefined);
 assert.ok(!t.officialResults.rows.some(r=>r.id==='a-sf1'));
 const duplicate=mock();duplicate.rows.push({...duplicate.rows[0]});
 assert.ok(!get(p.confirmedHorta(seed,seed,duplicate)).officialResults.rows.some(r=>r.id==='a-sf1'));
});
test('Keep the canonical programme and reject scores attached to a changed fixture',()=>{
 const feed=mock(),p=load(feed),remote=structuredClone(seed),f=get(remote).categories.find(c=>c.id==='a').fixtures.find(x=>x.id==='a-sf1');f.time='14:00';
 const t=get(p.confirmedHorta(remote,seed,feed));
 assert.equal(t.categories.find(c=>c.id==='a').fixtures.find(x=>x.id==='a-sf1').time,'14:00');
 assert.ok(!t.officialResults.rows.some(r=>r.id==='a-sf1'));
});
