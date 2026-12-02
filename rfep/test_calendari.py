#!/usr/bin/env python3
"""RFEP calendar regression: synthetic DOM, zero external requests."""
import json,subprocess
from lectors import JS_CALENDAR
js=r"""
const assert=require('node:assert/strict');
const d=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
global.location={href:'https://www.hockeypatines.fep.es/?liga=3568&vista=calendar'};
const text=v=>({innerText:v||'',textContent:v||'',querySelector:()=>null});
function header(n){return {innerText:'JORNADA '+n,matches:()=>false,querySelector:()=>null,querySelectorAll:()=>[]}}
function match(home,away,date,time){
  const cells={'.sidgad-col-equipo-home':home,'.sidgad-col-equipo-away':away,'.sidgad-col-dia':date,'.sidgad-col-hora':time,'.sidgad-col-pista':'Pista'};
  return {innerText:[date,time,home,away].join(' '),dataset:{},
    matches:s=>s==='.sidgad-calendario-partido',
    querySelector:s=>s in cells?text(cells[s]):null,
    querySelectorAll:()=>[],getAttribute:()=>null};
}
const rows=[header(24),match('A','B','14/04/2027','21:00'),
    header(25),match('C','D','',''),match('E','F','22/04/2027',''),
    header(26),match('G','H','',''),match('I','J','28/04/2027','19:30'),
    match('K','L','invalid',''),header(27),match('M','N','',''),header(22),match('CE NOIA FREIXENET','ADISS HOCKEY RIVAS','03/04/2026','16:30'),match('O','P','04/04/2027','incorrecta'),match('','R','','')];
global.document={baseURI:location.href,querySelector:()=>null,querySelectorAll:s=>s.includes('table.sidgad-calendario-table tr')?rows:[]};
const out=new Function('return ('+d.extract+')("3568")')();
assert.equal(out.examined,10);
assert.equal(out.rows.length,9);
assert.equal(out.invalid,1);
assert.equal(out.discarded[0].reason,'missing-team');
assert.equal(out.provisional,7);
const [real,j25,partial,j26,updated,invalidDate,unknown,reviewed,invalidTime]=out.rows;
assert.equal(real.iso,'2027-04-14');assert.equal(real.time,'21:00');assert.equal(real.scheduleConfirmed,true);
assert.equal(j25.iso,'2027-04-21');assert.equal(j25.time,'00:00');assert.equal(j25.round,'25');assert.equal(j25.scheduleConfirmed,false);assert.equal(j25.dateProvisional,true);assert.equal(j25.officialDate,null);
assert.equal(partial.iso,'2027-04-22');assert.equal(partial.dateProvisional,false);assert.equal(partial.timeProvisional,true);
assert.equal(j26.iso,'2027-04-28');assert.equal(j26.time,'00:00');assert.equal(j26.round,'26');
assert.equal(updated.iso,'2027-04-28');assert.equal(updated.time,'19:30');assert.equal(updated.scheduleConfirmed,true);
assert.equal(unknown.iso,null);assert.equal(unknown.scheduleConfirmed,false);
assert.equal(invalidDate.iso,null);assert.equal(invalidDate.scheduleIssue,'rfep-date-error');assert.equal(invalidDate.rawDate,'invalid');
assert.equal(reviewed.iso,'2027-04-03');assert.equal(reviewed.rawDate,'03/04/2026');assert.equal(reviewed.time,'16:30');assert.equal(reviewed.officialDate,null);assert.equal(reviewed.scheduleConfirmed,false);assert.equal(reviewed.scheduleIssue,'rfep-date-error');
assert.equal(invalidTime.iso,'2027-04-04');assert.equal(invalidTime.time,'00:00');assert.equal(invalidTime.scheduleIssue,'rfep-time-error');
assert(out.rows.every(x=>x.leagueId==='3568'&&x.matchId===''));
console.log('Calendari RFEP: jornades 25/26, dates oficials prioritàries, files pendents i diagnòstic verificats.');
"""
subprocess.run(['node','-e',js],input=json.dumps({'extract':JS_CALENDAR}),text=True,check=True)
