const test=require('node:test');
const assert=require('node:assert/strict');
const {savePublicFriendly}=require('../zonaok-amistosos.js');
const key='A'.repeat(43), id='friendly-test-01';
const row={id,category:'Aleví',home:{name:'Local A',category:'Aleví',scope:'HC'},away:{name:'Visitant B',category:'Infantil',scope:'HC'},venue:'Pista sintètica',date:'2026-12-12',time:'18:00',homeScore:1,awayScore:0};
test('friendly publication needs the confirmed shared record and never sends individual details',async()=>{
 let body;
 const fetch=async(url,o)=>{assert.match(url,/\/v1\/friendlies$/);body=JSON.parse(o.body);return Response.json({action:'upsert',confirmed:true,id,match:row});};
 assert.deepEqual(await savePublicFriendly(fetch,key,{...row,playerStats:{homeScorers:[{name:'Private name',goals:1}]}}),row);
 assert.deepEqual(body,{action:'upsert',match:row});
 await assert.rejects(savePublicFriendly(fetch,'',row));
 await assert.rejects(savePublicFriendly(async()=>new Response(null,{status:503}),key,row));
 await assert.rejects(savePublicFriendly(async()=>Response.json({confirmed:true,action:'upsert',id,match:{...row,time:'17:00'}}),key,row));
});
