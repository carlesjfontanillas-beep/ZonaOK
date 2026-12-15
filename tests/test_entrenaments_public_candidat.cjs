const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {savePublicTraining}=require('../zonaok-amistosos.js');
const key='A'.repeat(43), id='test-training-001';
const row={id,type:'Selecció catalana',category:'Aleví',date:'2026-12-22',time:'18:00',venue:'Pista sintètica'};
test('public save waits for the server and rejects a different or unavailable confirmation',async()=>{
 let msg;
 const request=async(url,options)=>{msg=JSON.parse(options.body);return Response.json({action:'upsert',confirmed:true,id,training:row});};
 assert.deepEqual(await savePublicTraining(request,key,row),row);
 assert.deepEqual(msg,{action:'upsert',training:row});
 await assert.rejects(savePublicTraining(async()=>Response.json({action:'upsert',confirmed:true,id,training:{...row,time:'19:00'}}),key,row));
 await assert.rejects(savePublicTraining(async()=>new Response(null,{status:503}),key,row));
 await assert.rejects(savePublicTraining(request,'',row));
});
test('public form waits, keeps failed form open, and never writes a local private training',async()=>{
 const src=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
 const start=src.indexOf('form.onsubmit=',src.indexOf('async function openTraining('));
 const handler=src.slice(start,src.indexOf('d.replaceChildren(titleBar(title),form)',start));
 for(const scenario of [{pub:true,ok:true,closed:1,writes:0},{pub:true,ok:false,closed:0,writes:0},{pub:false,ok:true,closed:1,writes:1}]){
   const form={}, status={}, save={}, homeStatus={}; let writes=0,closes=0,publishes=0;
   vm.runInNewContext(handler,{form,status,save,homeStatus,shared:false,visibility:{isPublic:scenario.pub},token:1,openingId:1,
     draftId:id, duplicate:false, record:null, eventCategory:()=>row.category, publicTrainings:[], uploadedTrainings:[], legacyTrainings:[], trainingRevision:0, editorState:{training:new Set()}, trainingWriteKey:'scoped',
     root:{fetch(){},localStorage:{getItem:()=>key}},readTrainings:()=>({rows:[]}),writeTrainings:()=>{writes++;},
     cleanTraining:()=>row,type:{value:row.type},date:{value:row.date},time:{value:row.time},duration:{value:"90"},color:{value:"purple"},
     venue:{by:new Map()},category:{by:new Map()},withoutDuplicates:(a,b)=>a.concat(b),trainingKey:r=>r.id,paint(){},d:{open:true,close(){closes++;}},
     savePublicTraining:async()=>{publishes++;assert.equal(closes,0);if(!scenario.ok)throw Error('server error');return row;}});
   await form.onsubmit({preventDefault(){}});
   assert.equal(writes,scenario.writes);assert.equal(closes,scenario.closed);assert.equal(publishes,Number(scenario.pub));
 }
});

