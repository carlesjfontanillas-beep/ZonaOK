import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from './worker.mjs';
const seed=JSON.parse(readFileSync(new URL('../../zonaok-torneigs-publics.json',import.meta.url)));
globalThis.fetch=async()=>new Response(JSON.stringify(seed));
const db=new DatabaseSync(':memory:');
const admin='A'.repeat(43),env={TRAINING_PUBLISH_KEY:admin,CANONICAL_TOURNAMENTS:'yes',TRAININGS:{
 prepare(sql){const stmt=db.prepare(sql);const q=args=>({run:()=>({meta:{changes:Number(stmt.run(...args).changes)}}),first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),batchRun:()=>{const result=stmt.columns().length?stmt.all(...args):[];if(!stmt.columns().length)stmt.run(...args);return {results:result};}});return {...q([]),bind:(...args)=>q(args)};},
 async batch(stmts){db.exec('BEGIN');try{const results=stmts.map(stmt=>stmt.batchRun());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}
}};
const path='/v1/tournaments',origin='https://zonaok.github.io';
const request=(url,method='GET',body,token=admin,host=origin)=>worker.fetch(new Request('https://worker.example'+url,{method,headers:{Origin:host,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);
const get=async()=>{const r=await request(path+'?catalogue=1');assert.equal(r.status,200);return r.json();};
const mine=async token=>(await request(path,'POST',{action:'mine'},token)).json();
const save=async (old,payload,token=admin,host=origin)=>request(path,'POST',{action:'save-canonical-programme',id:old.id,revision:old.revision,tournament:payload},token,host);
const create=async (t,token=admin,host=origin)=>request(path,'POST',{action:'publish-programme',tournament:t},token,host);
const byId=async id=>(await get()).tournaments.find(t=>t.id===id);
const payload=t=>({id:t.id,name:t.name,location:t.location,cardColors:t.cardColors||{},categories:t.categories.map(c=>{
 const out={id:c.id,label:c.label,groups:c.groups,fixtures:c.fixtures.map(f=>Object.fromEntries(['id','phase','date','time','venue','home','away'].map(k=>[k,f[k]??''])))};
 for(const k of ['points','ranks','rosters'])if(Object.hasOwn(c,k))out[k]=c[k];return out;
})});
assert.equal((await get()).tournaments.length,5);
const creator=(await (await request('/v1/friendlies','POST',{action:'invite'},admin)).json()).token;
const creator2=(await (await request('/v1/friendlies','POST',{action:'invite'},admin)).json()).token;
assert.equal((await mine(admin)).capabilities.canonicalProgramme,true);
assert.equal((await mine(creator)).capabilities.canonicalProgramme,true);
assert.deepEqual((await mine(creator)).canonicalIds,[]);
for(const original of seed.tournaments){
 let t=await byId(original.id),p=payload(structuredClone(t));
 p.name=t.name+' (Prova)';
 const r=await save(t,p);
 assert.equal(r.status,200,original.id+' '+JSON.stringify(await r.clone().json()));
 const verified=await byId(t.id);
 assert.deepEqual(verified.categories,t.categories,original.id+' programme identity');
 assert.deepEqual(verified.officialResults,t.officialResults);
 assert.deepEqual(verified.regulation,t.regulation);
 assert.equal(verified.name,p.name);
 assert.equal(verified.revision,t.revision+1);
}
let caldes=await byId('patins-de-gel-4x4-caldes-2026'),p=payload(structuredClone(caldes));
const cat=p.categories[0],fixture={id:'test-final',phase:'Final',date:'2026-12-27',time:'18:00',venue:'Pista 1',home:cat.groups.A[0],away:cat.groups.A[1]};
cat.fixtures.push(fixture);
assert.equal((await save(caldes,p,creator)).status,403);
assert.equal((await save(caldes,p,admin,'https://evil.invalid')).status,403);
let res=await Promise.all([save(caldes,p),save(caldes,p)]);assert.deepEqual(res.map(r=>r.status).sort(),[200,409]);
assert.deepEqual((await byId(caldes.id)).categories[0].fixtures.at(-1),fixture);
caldes=await byId(caldes.id);p=payload(structuredClone(caldes));p.categories[0].fixtures.at(-1).away='@guany:test-final';
assert.equal((await save(caldes,p)).status,400);
p=payload(structuredClone(caldes));p.categories[0].fixtures.at(-1).home='Unknown';assert.equal((await save(caldes,p)).status,400);
p=payload(structuredClone(caldes));p.categories[0].fixtures.at(-1).homeScore=99;assert.equal((await save(caldes,p)).status,400);
const reus=await byId('reus-deportiu-2026'),r=payload(structuredClone(reus));r.categories.find(c=>c.id==='ok-lliga').fixtures[0].away='Altres';
assert.equal((await save(reus,r)).status,400);
const horta=await byId('vi-nadal-horta-2027'),h=payload(structuredClone(horta));h.categories[0].fixtures.shift();assert.equal((await save(horta,h)).status,400);
let copa=await byId('copa-ok-3x3-2027'),c=payload(structuredClone(copa));c.categories[0].groups.A=['Equip Blau','Equip Verd'];c.categories[0].fixtures=[{id:'p1',phase:'Grup A',date:'2027-02-06',time:'10:00',venue:'Navarcles',home:'Equip Blau',away:'Equip Verd'}];
assert.equal((await save(copa,c)).status,200);copa=await byId(copa.id);assert.equal(copa.categories[0].fixtures.length,1);assert.equal(copa.directory.example,false);assert.deepEqual(copa.categories[0].qualifierSlots,seed.tournaments.find(t=>t.id===copa.id).categories[0].qualifierSlots);
const newT={id:'created-4x4',kind:'ok4x4',name:'4x4 de prova',location:'Pista',categories:[{id:'a',label:'Aleví',groups:{A:['Equip Blau','Equip Verd'],B:[]},points:{win:null,draw:null,loss:null},rosters:{'Equip Blau':[{id:'12',name:'Prova',club:'Prova',scope:'HC'}]},fixtures:[{...fixture,id:'p1',date:'2027-01-03',home:'Equip Blau',away:'Equip Verd'}]}]};
res=await Promise.all([create(newT,creator),create(newT,creator2)]);assert.deepEqual(res.map(r=>r.status).sort(),[200,409]);
const winner=res[0].ok?creator:creator2,other=res[0].ok?creator2:creator;
const exact=await byId(newT.id);assert.equal(exact.kind,'ok4x4');assert.equal(Object.hasOwn(exact,'owner'),false);assert.equal((await mine(winner)).canonicalIds.includes(newT.id),true);assert.equal((await mine(other)).canonicalIds.includes(newT.id),false);
let e=payload(structuredClone(exact));e.name='4x4 edició';
assert.equal((await save(exact,e,other)).status,403);assert.equal((await save(exact,e,winner)).status,200);
assert.equal((await request(path,'POST',{action:'upsert',revision:null,tournament:newT},admin)).status,409);
assert.equal((await get()).tournaments.length,6);assert.equal(db.prepare('SELECT count(*) n FROM canonical_tournaments').get().n,1);
env.CANONICAL_TOURNAMENTS='no';assert.equal((await create({...newT,id:'no'})).status,503);assert.equal((await save(await byId(newT.id),e)).status,503);
console.log('PASS every existing format, stable identity, official records, colors, fixtures/rosters, first Copa programme, CAS, private owner, same canonical row, permissions and flag');

// Exercise the real JavaScript function invoked by the public Save button,
// with a D1/SQLite worker and a simulated independent anonymous read back.
env.CANONICAL_TOURNAMENTS='yes';
const frontend=readFileSync(new URL('../../torneigs.js',import.meta.url),'utf8');
const handler=frontend.slice(frontend.indexOf('function programmePayload(t)'),frontend.indexOf(' form.onsubmit=async e=>{',frontend.indexOf('function programmePayload(t)')));
for(const scenario of [{confirm:false,fail:false},{confirm:true,fail:true},{confirm:true,fail:false}]){
 const current=await byId('patins-de-gel-4x4-caldes-2026'),draft=structuredClone(current);
 draft.name=current.name+' UI';
 const saveButton={},closeButton={disabled:false,click(){closes++;}},status={};let posts=0,closes=0,photoWrites=0,refresh=0;
 const ctx={form:{querySelector:()=>saveButton},canonicalBase:current,draft,canonicalDateFields:null,programmeSaving:false,verifiedMine:{},draftPhoto:null,
  colors:{key:(...a)=>JSON.stringify(a)},confirm:()=>scenario.confirm,syncPublishButton(){},$:()=>closeButton,status,structuredClone,
  post:async data=>{posts++;if(scenario.fail)throw Error('Network failed');const r=await request(path,'POST',data,admin);if(!r.ok)throw Error('HTTP '+r.status);return r.json();},
  tournamentReader:async()=>({readTournamentService:get}),saveTournamentPhoto:async()=>{photoWrites++;},publicView:async()=>{refresh++;},
  window:{},Event:class{}};
 vm.runInNewContext(handler,ctx);await ctx.publishExistingProgramme();
 assert.equal(posts,Number(scenario.confirm));
 assert.equal(closes,Number(scenario.confirm&&!scenario.fail));
 assert.equal(photoWrites,Number(scenario.confirm&&!scenario.fail));
 assert.equal(refresh,Number(scenario.confirm&&!scenario.fail));
 if(scenario.confirm&&!scenario.fail){assert.equal((await byId(current.id)).name,draft.name);assert.equal(status.textContent,'Programa públic desat i verificat.');}
 if(scenario.fail)assert.equal(status.textContent,'Network failed');
}
console.log('PASS actual save button handler: cancel, failed POST remains open, verified public readback before closing.');
