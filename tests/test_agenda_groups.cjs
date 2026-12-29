'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
const {tournamentProjection,personalTournamentRows}=require('../zonaok-amistosos.js');
const begin=source.indexOf('const campusGroupKey='),end=source.indexOf('function downloadGroupCalendar(',begin);
const api=vm.runInNewContext(source.slice(begin,end)+';({homeEntryGroups,groupPlanningRow,groupDateLabel,groupTimeLabel})',{
 provisionalBracket:r=>!!r.tournament?.bracket&&!r.tournament.finished&&(!r.tournament.homeResolved||!r.tournament.awayResolved),
 officialTrainingLabel:r=>r.campusName||r.type,trainingOfficialMeta:()=>null,officialTrainingDuration:r=>r.durationMinutes
});
const asJSON=x=>JSON.parse(JSON.stringify(x));
const campus='campus-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const session=(date,id,other={})=>({id,kind:'training',type:'Campus',campusId:campus,campusName:'OKACADEMY',visibility:'private',date,time:'08:45',durationMinutes:540,venue:'SEK-Catalunya',category:'Aleví',...other});
test('un campus de sis dies, tres aquesta setmana i tres la vinent; no es fusionen altres campus o entrenaments',()=>{
 const rows=['2026-12-28','2026-12-29','2026-12-30','2027-01-04','2027-01-05','2027-01-06'].map((d,i)=>session(d,'campus-session-'+i));
 const week=rows.slice(0,3),more=[session('2026-12-28','altre',{campusId:'campus-bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'}),session('2026-12-28','public',{visibility:'public'}),{...session('2026-12-28','normal'),type:'Tecnificació'}];
 const groups=api.homeEntryGroups([...week,...more],{allTrainings:[...rows,...more]});
 assert.equal(groups.length,4);assert.equal(groups[0].rows.length,3);assert.equal(groups[0].total,6);assert.equal(groups[0].name,'OKACADEMY');
 assert.equal(api.groupTimeLabel(groups[0].rows),'08:45–17:45 h');
 assert.deepEqual(asJSON(groups[0].rows.map(api.groupPlanningRow).map(x=>[x.date,x.time,x.duration])),week.map(x=>[x.date,x.time,540]));
 assert.equal(groups[3].row.id,'normal');
 const future=api.homeEntryGroups(rows.slice(3),{allTrainings:rows})[0];
 assert.equal(future.total,6);assert.equal(future.rows.length,3);assert.notEqual(future.id,groups[0].id);
});
test('Horta Aleví Barça: dues cites confirmades i cinc alternatives, classificació i favorits intactes',()=>{
 const programs=require('../zonaok-torneigs-publics.json').tournaments;
 const selected={programs:[{programId:'vi-nadal-horta-2027',categoryId:'a',teamName:'BARÇA'}]};
 const week=personalTournamentRows(tournamentProjection(programs),'2026-12-29T08:45',selected).filter(r=>r.date>='2026-12-28'&&r.date<='2027-01-03');
 const groups=api.homeEntryGroups(week,{selected});
 assert.equal(groups.length,1);const g=groups[0];assert.equal(g.rows.length,7);assert.equal(g.possible,5);
 assert.deepEqual(asJSON(g.categories),['Aleví · BARÇA']);
 assert.deepEqual(asJSON(g.rows.map(api.groupPlanningRow).filter(Boolean).map(r=>r.time)),['09:00','10:30']);
 assert.equal(new Set(g.rows.map(r=>r.id)).size,7);
});
test('Planning conserva cites de la targeta plegada i no duplica les desplegades; durada 9h no es retalla',()=>{
 const p=fs.readFileSync(require.resolve('../zonaok-planning.js'),'utf8');
 const start=p.indexOf('function normalizeRow('),end=p.indexOf('function planningWeek()',start);
 const r=api.groupPlanningRow(session('2026-12-28','one')),r2=api.groupPlanningRow(session('2026-12-30','two'));
 const cards=[{dataset:{zokPlanningList:JSON.stringify([r,r2])}},{dataset:{zokPlanning:JSON.stringify(r)}},{dataset:{zokPlanning:JSON.stringify(r2)}}].map(c=>({...c,classList:{contains:()=>false}}));
 const favoriteRows=vm.runInNewContext(p.slice(start,end)+';favoriteRows',{
 document:{querySelectorAll:()=>cards},minute:v=>v==='08:45'?525:null,clean:v=>String(v||''),limit:(v,a,b,d)=>Number.isFinite(v)?Math.min(b,Math.max(a,v)):d
 });
 const actual=favoriteRows();assert.equal(actual.length,2);assert.equal(actual[0].duration,540);assert.equal(actual[1].duration,540);
});

test('les dates del campus mostren el nom complet del mes, inclòs el canvi d’any',()=>{
 assert.equal(api.groupDateLabel(['2026-12-22','2026-12-23'],true),'22, 23 Desembre');
 assert.equal(api.groupDateLabel(['2026-12-31','2027-01-01'],true),'31 Desembre · 1 Gener');
 assert.equal(api.groupDateLabel(['2026-12-22','2026-12-23']),'22, 23 des.');
});
