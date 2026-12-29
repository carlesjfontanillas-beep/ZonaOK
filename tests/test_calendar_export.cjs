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
 vm.runInNewContext(source,{window:root});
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
