import test from 'node:test';
import assert from 'node:assert/strict';
import { makeClubResolver,makeHcClubResolver } from '../zonaok-club-catalog.mjs';
const crest=(i)=>'https://sidgad.cloud/fecapa/images/logos_clubes/'+i+'.png';
const packet={season:'2026/2027',clubAliases:{251:['UE D’HORTA']},clubLogos:{'UEH VETERANS':crest('251_1'),'UNIÓ ESPORTIVA D’HORTA':crest('251_1')}};
const hc=makeHcClubResolver(packet);
test('Horta veterans, youth and variants share the Favorites label even without a crest',()=>{
 const favorites=makeClubResolver([],packet.clubLogos);
 for(const team of ['UEH VETERANS','UEH VETERANS 50','UNIÓ ESPORTIVA D\'HORTA A','UE D’HORTA']){
  assert.equal(hc(team)?.id,'251');
  assert.equal(hc(team)?.name,favorites({team:'UEH VETERANS'}));
 }
});
test('CPI Espanyol uses the official competition, never an ambiguous alias alone',()=>{
 assert.equal(hc('CPI ESPANYOL','','','4799'),null);
 assert.equal(hc('CPI ESPANYOL','','','HC:4776')?.id,'398');
 assert.equal(hc('CPI ESPANYOL','','','4782')?.id,'572');
 assert.equal(hc('CPI ESPANYOL',crest('572'))?.id,'572');
 assert.equal(hc('CPI ESPANYOL','','398')?.id,'398');
});
test('different club IDs stay different even if they share a place name',()=>{
 assert.equal(hc('CLUB PATI CUBELLES')?.id,'360');
 assert.equal(hc('HOQUEI CLUB VETERANS CUBELLES')?.id,'621');
 assert.notEqual(hc('CLUB PATI CUBELLES')?.id,hc('HOQUEI CLUB VETERANS CUBELLES')?.id);
});
test('verified labels ignore a contradictory crest and do not infer unknown names or later seasons',()=>{
 assert.equal(hc('UEH VETERANS',crest('281'))?.id,'251');
 assert.equal(hc('DESCONegut'),null);
 assert.equal(makeHcClubResolver({...packet,season:'2027/2028'})('UEH VETERANS'),null);
});
