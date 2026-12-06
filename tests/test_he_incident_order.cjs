const assert=require('node:assert/strict');
const {orderHEEvents}=require('../zonaok-live-incidents.js');
const rows=[{period:'P2',matchClock:'20:34',score:'3-0'},{period:'P1',matchClock:'00:01'},{period:'P2',matchClock:'07:50',score:'4-1'},{period:'P2',matchClock:'16:43',score:'4-0'}];
assert.deepEqual(orderHEEvents(rows).map(r=>r.score),['4-1','4-0','3-0',undefined]);
assert.equal(rows[0].score,'3-0');
