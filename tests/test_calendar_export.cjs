const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync(require.resolve('../zonaok-calendar-export.js'),'utf8');
const data='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:synthetic\r\nDTSTART:20261229T080000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
function setup(userAgent,platform,maxTouchPoints,shareMode){
 const shares=[],downloads=[],nodes=[];
 class FakeElement{
  constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.hidden=false;}
  setAttribute(){}
  append(...children){this.children.push(...children);}
  addEventListener(name,fn){this.handlers[name]=fn;}
  showModal(){this.open=true;}
  close(){this.open=false;this.handlers.close?.();}
  click(){if(this.tagName==='a')downloads.push(this.download);else this.onclick?.();}
  remove(){this.removed=true;}
 }
 const nav={userAgent,platform,maxTouchPoints,
  ...(shareMode==='unsupported'?{}:{canShare:()=>shareMode!=='cant-share',share:async input=>{shares.push(input);if(shareMode==='cancel')throw Object.assign(Error('cancel'),{name:'AbortError'});if(shareMode==='failure')throw Object.assign(Error('failure'),{name:'NotAllowedError'});}})};
 const root={navigator:nav,File,Blob,URL:{createObjectURL:()=> 'blob:synthetic',revokeObjectURL(){}},setTimeout(){},document:{createElement:tag=>new FakeElement(tag),body:{append:node=>nodes.push(node)}}};
 vm.runInNewContext(source,{window:root,TextEncoder,Intl,Date});
 return {root,shares,downloads,nodes,export:root.ZonaOKCalendarExport.export};
}
test('iPhone and iPad share the .ics synchronously; do not download blob in standalone',async()=>{
 for(const [ua,platform,touch] of [['iPhone','iPhone',5],['Macintosh','MacIntel',5]]){
  const c=setup(ua,platform,touch,'success');assert.equal(await c.export(data,'ZonaOK-week.ics'),'shared');
  assert.equal(c.downloads.length,0);assert.equal(c.shares.length,1);const f=c.shares[0].files[0];
  assert.equal(f.name,'ZonaOK-week.ics');assert.equal(f.type,'text/calendar');assert.equal(await f.text(),data);
  assert.deepEqual(Object.keys(c.shares[0]),['files']);
 }
});
test('iPhone cancelled share is quiet; unsupported or failed share shows a local fallback',async()=>{
 for(const mode of ['cancel','unsupported','cant-share','failure']){
  const c=setup('iPhone','iPhone',5,mode);assert.equal(await c.export(data,'ZonaOK-week.ics'),mode==='cancel'?'cancelled':'fallback');
  assert.equal(c.downloads.length,0);
  assert.equal(c.nodes.some(x=>x.tagName==='dialog'&&x.open),mode!=='cancel');
 }
});
test('desktop preserves ordinary local calendar download and sanitizes filename',async()=>{
 const c=setup('Macintosh','MacIntel',0,'success');assert.equal(await c.export(data,'../../bad.ics'),'downloaded');assert.deepEqual(c.downloads,['ZonaOK-calendari.ics']);assert.equal(c.shares.length,0);
});
test('a grouped calendar has complete VEVENT delimiters, selected dates and no hypothetical tournament game',()=>{
 const api=require('../zonaok-amistosos.js');
 const rows=['2026-12-28','2026-12-30'].map((date,i)=>({kind:'training',id:'synthetic-campus-day-'+i,type:'Campus',campusId:'campus-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',campusName:'CAMPUS DE PROVA',date,time:'09:00',venue:'Pista sintètica',category:'Aleví',durationMinutes:540}));
 const hypothetical={kind:'friendly',id:'placeholder',time:'13:30',tournament:{bracket:true,homeResolved:false,awayResolved:false}};
 const out=api.groupCalendarData([...rows,hypothetical]);
 assert.equal(out.match(/BEGIN:VEVENT/g).length,2);assert.equal(out.match(/END:VEVENT/g).length,2);
 assert.match(out,/DTSTART:20261228T080000Z/);assert.match(out,/DTEND:20261228T170000Z/);assert.match(out,/DTSTART:20261230T080000Z/);
 assert.doesNotMatch(out,/placeholder/);assert.ok(out.endsWith('END:VCALENDAR\r\n'));
});
test('Horta Aleví 3 de gener: format de partit, hora Madrid, pista i identificador estable',()=>{
 const {tournamentProjection,friendlyCalendar,groupCalendarData}=require('../zonaok-amistosos.js');
 const {matchICS,matchFilename}=require('../zonaok-calendar-export.js');
 const program=require('../torneig-horta-2027.json'),rows=tournamentProjection([program]);
 const row=rows.find(r=>r.id==='amistos-horta-20270103-0900-toda');assert.ok(row);
 const data=friendlyCalendar(row,new Date('2027-01-01T10:00:00Z'));
 assert.match(data,/METHOD:PUBLISH\r\nBEGIN:VEVENT/);assert.match(data,/DTSTART:20270103T080000Z/);assert.match(data,/DTEND:20270103T093000Z/);
 assert.match(data,/SUMMARY:UNIÓ ESPORTIVA D’HORTA B - BARÇA/);assert.match(data,/LOCATION:CEM Horta · Pista Eduard Toda/);
 assert.match(data,/UID:zonaok-amistos-amistos-horta-20270103-0900-toda@zonaok.local/);
 const plain=data.replace(/\r\n /g,'');assert.match(plain,/VI Torneig de Nadal/i);assert.match(plain,/Google Maps:/);
 assert.equal(matchFilename(row),'ZonaOK-2027-01-03-0900.ics');
 const hypothetical=rows.find(r=>r.tournament.bracket&&!r.tournament.homeResolved);assert.throws(()=>friendlyCalendar(hypothetical),/confirmats/);
 assert.equal(groupCalendarData([row,hypothetical]).match(/BEGIN:VEVENT/g).length,1);
 const league={date:'2027-07-01',time:'23:30',home:'A',away:'B',category:'Aleví',venue:'Pista',uid:'test@zonaok.local',source:'Agenda FECAPA'};
 const leagueData=matchICS(league);assert.match(leagueData,/DTSTART:20270701T213000Z/);assert.match(leagueData,/DTEND:20270701T230000Z/);assert.match(leagueData,/METHOD:PUBLISH/);
 assert.throws(()=>matchICS({...league,date:'2027-02-29'}));assert.throws(()=>matchICS({...league,date:'2027-03-28',time:'02:30'}));
 assert.ok(data.split('\r\n').every(l=>Buffer.byteLength(l,'utf8')<=75));
});
test('pulsació del botó Calendari del partit del torneig obre el mateix share de lliga',async()=>{
 const {tournamentProjection}=require('../zonaok-amistosos.js');const row=tournamentProjection([require('../torneig-horta-2027.json')]).find(r=>r.id==='amistos-horta-20270103-0900-toda');
 const c=setup('iPhone','iPhone',5,'success'),code=readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
 const fragment=(start,end)=>code.slice(code.indexOf(start),code.indexOf(end,code.indexOf(start)));
 const node=(tag,cls,label)=>({tag,cls,label,append(){},setAttribute(){},replaceChildren(){},classList:{add(){}}});
 const actions=[];const ctx={root:c.root,homeStatus:{},isDay:s=>/^\d{4}-\d{2}-\d{2}$/.test(s),provisionalBracket:r=>!!r.tournament?.bracket&&!r.tournament.finished&&(!r.tournament.homeResolved||!r.tournament.awayResolved),make:node,button:(label,cls)=>{const b=node('button',cls,label);actions.push(b);return b;},document:{createTextNode:s=>s}};
 vm.runInNewContext(fragment('function tournamentCalendarMatch(', 'function entryCalendar(')+fragment('function downloadEntryCalendar(', 'function homeDuration(')+fragment('function friendlyActions(', 'function friendlyDetailData(')+';this.friendlyActions=friendlyActions;',ctx);
 ctx.friendlyActions(row);const calendar=actions.find(a=>a.cls==='zok-calendar-btn');assert.ok(calendar&&!calendar.disabled);calendar.onclick({stopPropagation(){}});
 assert.equal(c.shares.length,1);const file=c.shares[0].files[0];assert.equal(file.name,'ZonaOK-2027-01-03-0900.ics');assert.match(await file.text(),/DTSTART:20270103T080000Z/);assert.equal(c.downloads.length,0);
 const league={date:'2027-01-03',time:'09:00',home:'A',away:'B',category:'Aleví',venue:'Pista',uid:'league@zonaok.local',source:'Agenda FECAPA'};
 await c.root.ZonaOKCalendarExport.exportMatch(league);assert.equal(c.shares.length,2);assert.equal(c.shares[1].files[0].name,file.name);assert.match(await c.shares[1].files[0].text(),/METHOD:PUBLISH/);
});
