const test=require('node:test');
const assert=require('node:assert/strict');
const {cleanTraining,cleanRow,friendlyCalendar,trainingCalendar}=require('../zonaok-amistosos.js');
const training={id:'training-pref-01',type:'Selecció catalana',category:'Aleví',date:'2026-12-22',time:'23:30',venue:'Pista sintètica'};
const friendly={id:'friendly-pref-01',category:'Aleví',home:{name:'Local A',category:'Aleví',scope:'HC'},away:{name:'Visitant B',category:'Infantil',scope:'HC'},venue:'Pista sintètica',date:training.date,time:training.time,homeScore:null,awayScore:null};
test('validated metadata and defaults preserve old entries',()=>{
 assert.equal(cleanTraining(training).cardColor,undefined);
 assert.equal(cleanRow(friendly).durationMinutes,undefined);
 for(const [clean,row] of [[cleanTraining,training],[cleanRow,friendly]]){
  assert.deepEqual(clean({...row,cardColor:'rose',durationMinutes:90}),{...row,cardColor:'rose',durationMinutes:90});
  assert.throws(()=>clean({...row,cardColor:'url(x)'}));
  assert.throws(()=>clean({...row,durationMinutes:45}));
 }
});
test('calendar uses duration across midnight in Spain, and old all-day training stays intact',()=>{
 for(const [exporter,row] of [[trainingCalendar,training],[friendlyCalendar,friendly]]){
  const ics=exporter({...row,durationMinutes:120});
  assert.match(ics,/DTSTART:20261222T223000Z/);
  assert.match(ics,/DTEND:20261223T003000Z/);
 }
 assert.match(trainingCalendar({...training,time:'',allDay:true}),/DTSTART;VALUE=DATE:20261222/);
 assert.doesNotMatch(trainingCalendar(training),/DTEND/);
});
test('native custom colors normalize and keep the Favorite light tint',()=>{
 const {cardTones}=require('../zonaok-amistosos.js');
 assert.equal(cleanTraining({...training,cardColor:'#Af005D'}).cardColor,'#af005d');
 assert.equal(cleanRow({...friendly,cardColor:'#000000'}).cardColor,'#000000');
 assert.equal(cardTones('#000000').light,'#adadad');
 assert.throws(()=>cleanTraining({...training,cardColor:'#000; background:red'}));
});
