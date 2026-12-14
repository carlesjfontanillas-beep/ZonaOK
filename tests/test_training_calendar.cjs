const assert=require('node:assert/strict');
const {test}=require('node:test');
const {trainingCalendar}=require('../zonaok-amistosos.js');
const row={id:'training-test-1',type:'Selecció catalana',date:'2026-12-22',time:'18:00',venue:'COL·LEGI INTERNACIONAL SEK-CATALUNYA',category:'Aleví'};
test('exports the scheduled Madrid time as UTC with no invented duration',()=>{
 const winter=trainingCalendar(row);
 assert.match(winter,/\r\nDTSTART:20261222T170000Z\r\n/);
 assert.match(winter,/\r\nLOCATION:COL·LEGI INTERNACIONAL SEK-CATALUNYA\r\n/);
 assert.match(winter,/\r\nDESCRIPTION:Categoria: Aleví\r\n/);
 assert.doesNotMatch(winter,/DTEND:|DURATION:|ORGANIZER|ATTENDEE/);
 assert.match(trainingCalendar({...row,date:'2027-07-12'}),/DTSTART:20270712T160000Z/);
});
test('true all-day date, with no midnight timestamp',()=>{
 assert.match(trainingCalendar({...row,allDay:true,time:''}),/\r\nDTSTART;VALUE=DATE:20261222\r\n/);
 assert.throws(()=>trainingCalendar({...row,date:'2027-03-28',time:'02:30'}),/canvi d’hora/);
});
test('escapes text and folds multibyte lines to at most 75 octets',()=>{
 const calendars=trainingCalendar({...row,venue:'Pista, club; '+ 'é'.repeat(65)});
 for(const line of calendars.split('\r\n'))assert.ok(Buffer.byteLength(line)<76);
 assert.match(calendars.replaceAll('\r\n ',''),/LOCATION:Pista\\, club\\;/);
});
