const {test}=require('node:test');
const assert=require('node:assert/strict');
const map=require('../zonaok-torneig-equips.json');
const {tournamentProjection,tournamentFollowed,tournamentDisplayName}=require('../zonaok-amistosos.js');
const programs=['reus-deportiu-2026','geieg-la-bola-2026','horta-2027'].map(id=>require('../torneig-'+id+'.json'));
test('Reus Barça is exactly the Aleví team from the club catalog',()=>{
 const rows=tournamentProjection(programs,[],[],null,new Set(),map);
 const match=rows.find(r=>r.tournament.id==='reus-deportiu-2026'&&r.category==='Aleví'&&r.home.name==='FC Barcelona');
 assert.ok(match);
 assert.equal(match.home.catalog.teamId,'11173');assert.equal(match.home.catalog.category,'ALEVÍ OR 3');
 assert.equal(tournamentDisplayName(match.home.name,match.home.catalog,match.category),'Barça Aleví');
 assert.equal(tournamentFollowed(match,{teams:['TEAM|BARCA|ALEVI OR 3']}),true);
 assert.equal(tournamentFollowed(match,{teams:['TEAM|BARCA|ALEVI OR 4']}),false);
 assert.equal(tournamentFollowed(match,{teams:['TEAM|BARCA|JUVENIL OR 1']}),false);
});
test('Invited or ambiguous teams are not linked to another catalog team',()=>{
 const rows=tournamentProjection(programs,[],[],null,new Set(),map);
 const invited=rows.find(r=>[r.home.name,r.away.name].includes('AACD Alcobacense'));
 assert.ok(invited);
 const visitor=[invited.home,invited.away].find(t=>t.name==='AACD Alcobacense');
 assert.equal(visitor.catalog,undefined);
 assert.equal(tournamentDisplayName(visitor.name,visitor.catalog,invited.category),visitor.name);
});
