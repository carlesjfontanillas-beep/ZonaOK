import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from './worker.mjs';
const store=new DatabaseSync(':memory:');
const env={TRAINING_PUBLISH_KEY:'A'.repeat(43),TRAININGS:{prepare(sql){
 const stmt=store.prepare(sql); const q=(args)=>({run:()=>({meta:{changes:Number(stmt.run(...args).changes)}}),first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})});
 return {...q([]),bind:(...args)=>q(args)};
}}};
const origin='https://carlesjfontanillas-beep.github.io';
function req(path='/v1/tournaments',method='GET',payload,token,host=origin){
 return worker.fetch(new Request('https://worker.example'+path,{method,headers:{Origin:host,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:payload===undefined?undefined:JSON.stringify(payload)}),env);
}
const admin=env.TRAINING_PUBLISH_KEY;
const invite=async()=>{const r=await req('/v1/friendlies','POST',{action:'invite'},admin);assert.equal(r.status,200);return (await r.json()).token};
const alice=await invite(), bob=await invite();
const data={id:'torneig-hoquei-01',name:'Torneig de prova',location:'Pista 1',categories:[{id:'juv',label:'Juvenil',groups:{A:['Equip Blau','Equip Verd'],B:[]},points:{win:3,draw:1,loss:0},fixtures:[{id:'p1',phase:'Grup A',date:'2027-01-03',time:'13:00',venue:'Pista 1',home:'Equip Blau',away:'Equip Verd'}]}]};
const pub=(t=data,rev=null,by=alice,host=origin)=>req('/v1/tournaments','POST',{action:'upsert',revision:rev,tournament:t},by,host);
assert.deepEqual((await (await req()).json()).rows,[]);
assert.equal((await req('/v1/tournaments?id=torneig-hoquei-01')).status,404);
assert.equal((await pub(data,null,'X'.repeat(43))).status,401);
assert.equal((await pub(data,null,alice,'https://other.invalid')).status,403);
assert.equal((await pub({...data,playerName:'No és un camp del torneig'})).status,400);
assert.equal((await pub({...data,id:'vi-nadal-horta-2027'})).status,400);
let bad=structuredClone(data);bad.categories[0].fixtures[0].home='@guany:p1';
assert.equal((await pub(bad)).status,400);
bad=structuredClone(data); Object.assign(bad.categories[0].fixtures[0],{date:'2099-01-01',homeScore:1,awayScore:0});
assert.equal((await pub(bad)).status,400);
let r=await pub();assert.equal(r.status,200);assert.equal((await r.json()).revision,1);
r=await req('/v1/tournaments?id=torneig-hoquei-01');let packet=await r.json();assert.deepEqual(packet.tournament,data);assert.equal(packet.owner,undefined);
assert.equal((await pub(data,null,bob)).status,409);
assert.equal((await pub(data,1,bob)).status,409);
assert.equal((await pub({...data,name:'Nou nom'},1,alice)).status,200);
assert.equal((await pub(data,1,alice)).status,409);
assert.equal((await pub({...data,name:'Nom definitiu'},2,admin)).status,200);
assert.deepEqual((await (await req('/v1/tournaments','POST',{action:'mine'},alice)).json()).ids,[data.id]);
assert.deepEqual((await (await req('/v1/tournaments','POST',{action:'mine'},bob)).json()).ids,[]);
assert.equal((await (await req()).json()).rows[0].name,'Nom definitiu');
assert.equal((await req('/v1/friendlies','POST',{action:'verify'},alice)).status,200);
assert.equal((await req('/v1/trainings','POST',{action:'verify'},alice)).status,200);
console.log('20 proves: lectura pública, creació, actualització, permisos i revisió, validació de quadres i compatibilitat.');
const three=structuredClone(data);three.id='prova-ok-3x3';three.kind='ok3x3';
three.categories[0].rosters={'Equip Blau':[{id:'10101',name:'Participant A',club:'Club A',scope:'HC'},{id:'10102',name:'Participant B',club:'Club B',scope:'HC'}]};
assert.equal((await pub(three,null,alice)).status,403);
assert.equal((await pub(three,null,admin)).status,200);
const read3=await (await req('/v1/tournaments?id=prova-ok-3x3')).json();
assert.deepEqual(read3.tournament,three);
const page=await (await req()).json();
assert.equal(page.capabilities.ok3x3,true);
assert.equal(page.rows.find(x=>x.id===three.id).kind,'ok3x3');
assert.equal(page.rows.find(x=>x.id===data.id).kind,undefined);
const ordinary=structuredClone(three);delete ordinary.kind;delete ordinary.categories[0].rosters;
assert.equal((await pub(ordinary,1,admin)).status,409);
for(const mutate of [
 t=>t.categories[0].rosters['Equip Fals']=[],
 t=>t.categories[0].rosters['Equip Verd']=[t.categories[0].rosters['Equip Blau'][0]],
 t=>t.categories[0].rosters['Equip Blau'][0].name='<b>Nom</b>',
 t=>t.categories[0].rosters['Equip Blau'][0].id='XXX',
 t=>t.categories[0].rosters['Equip Blau'][0].email='private@example.com',
 t=>t.categories[0].rosters['Equip Blau'][0].scope='ANY',
]){const bad=structuredClone(three);mutate(bad);assert.equal((await pub(bad,1,admin)).status,400)}
three.categories[0].rosters['Equip Verd']=[{id:'10222',name:'Participant C',club:'Club C',scope:'HC'}];
assert.equal((await pub(three,1,admin)).status,200);
assert.deepEqual((await (await req('/v1/tournaments?id=prova-ok-3x3')).json()).tournament,three);
console.log('OK 3x3: autenticació d’administrador, equips mixtos, esquema, persistència de plantilla i separació de torneigs.');

const seeded=structuredClone(three);seeded.id='copa-ok-3x3-2027';seeded.categories[0].fixtures=[];
assert.equal((await pub(seeded,null,alice)).status,403);
assert.equal((await pub({...data,id:seeded.id},null,admin)).status,400);
assert.equal((await pub(seeded,null,admin)).status,200);
assert.deepEqual((await (await req('/v1/tournaments?id='+seeded.id)).json()).tournament,seeded);
assert.equal((await (await req('/v1/tournaments','POST',{action:'mine'},admin)).json()).capabilities.ok3x3,true);
assert.equal((await (await req('/v1/tournaments','POST',{action:'mine'},alice)).json()).capabilities.ok3x3,false);
seeded.name='Copa editada';assert.equal((await pub(seeded,1,admin)).status,200);
assert.equal((await (await req('/v1/tournaments?id='+seeded.id)).json()).revision,2);
console.log('Registre de la mateixa Copa, autorització i actualització sense partits.');
