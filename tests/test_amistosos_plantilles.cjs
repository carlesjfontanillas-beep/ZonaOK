'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {cleanRow}=require('../zonaok-amistosos.js');

class Node {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.handlers={};}
 get childElementCount(){return this.children.length;}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 addEventListener(type,fn){this.handlers[type]=fn;}
 setAttribute(){}
 focus(){this.handlers.focus?.();}
 remove(){this.parent.children=this.parent.children.filter(x=>x!==this);}
}
class Option {constructor(text,value){this.textContent=text;this.value=value;}}
const tags=[
 ['homeScorers','Golejadors locals','home',false],['awayScorers','Golejadors visitants','away',false],
 ['homeKeepers','Porters locals','home',true],['awayKeepers','Porters visitants','away',true]
];
function setup(roster){
 const source=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
 const start=source.indexOf('function statsEditor('),end=source.indexOf('function dateTimeFields(',start);
 assert.ok(start>=0&&end>start);
 const make=(tag,cls,label)=>Object.assign(new Node(tag),{className:cls,textContent:label});
 return vm.runInNewContext(source.slice(start,end)+'; statsEditor',{
   make,button:(label)=>make('button','',label),root:{ZonaOKFriendlyRoster:roster},Option,
   STAT_GROUPS:tags,teamKey:t=>t.name,norm:t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()
 });
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const grp=(editor,key)=>editor.box.children.at(-1).children.find(x=>x.dataset.statsKey===key);
function add(editor,key){
 const g=grp(editor,key);g.children.at(-1).onclick();
 const row=g.children.at(-2).children.at(-1),[picker,name]=row.children[0].children;
 const goals=row.children[1];
 return {picker,name,goals,choose(value){picker.value=value;picker.handlers.change();}};
}
function open(editor){editor.box.open=true;editor.box.handlers.toggle();}
const team=name=>({name,scope:'HC',category:'ALEVÍ OR 3'});
test('el desplegable separa els equips, filtra porters i desa un 6–5 amb dos porters',async()=>{
 const requested=[];
 const edit=setup(async t=>{requested.push(t.name);return t.name==='Barça'?
   [{name:'Magí',goalkeeper:true,playerId:'70071'},{name:'Bruno',goalkeeper:true,playerId:'222'},{name:'Jugador de pista',goalkeeper:false,playerId:'333'}]:
   [{name:'Porter visitant',goalkeeper:true,playerId:'444'}];})(null,side=>team(side==='home'?'Barça':'Visitant'));
 assert.deepEqual(requested,[]);open(edit);await tick();assert.deepEqual(requested,['Barça','Visitant']);
 assert.match(grp(edit,'homeKeepers').children[0].textContent,/Barça/);
 const m=add(edit,'homeKeepers'),b=add(edit,'homeKeepers'),a=add(edit,'awayKeepers');add(edit,'homeKeepers');
 assert.equal(m.picker.hidden,false);assert.equal(m.name.hidden,true);
 assert.deepEqual(m.picker.children.map(x=>x.textContent),['Tria un porter…','Magí','Bruno','Escriu un altre nom…']);
 assert.deepEqual(a.picker.children.map(x=>x.textContent),['Tria un porter…','Porter visitant','Escriu un altre nom…']);
 m.choose('0');m.goals.value='1';b.choose('1');b.goals.value='4';a.choose('0');
 const r=cleanRow({id:'amistos-test-6-5',category:'ALEVÍ OR 3',home:team('Barça'),away:team('Visitant'),date:'2026-12-17',time:'10:00',homeScore:6,awayScore:5,playerStats:edit.collect()});
 assert.deepEqual(r.playerStats.homeKeepers,[{name:'Magí',goals:1,playerId:'70071'},{name:'Bruno',goals:4,playerId:'222'}]);
 assert.equal(r.playerStats.awayKeepers[0].goals,0);
});
test('un nom manual no es vincula a una fitxa i un error d’un equip es pot reintentar',async()=>{
 let home=team('Antic'),release;const old=new Promise(resolve=>{release=resolve;});let fail=true;
 const edit=setup(async t=>t.name==='Antic'?old:t.name==='Nou'?[{name:'Porter nou',goalkeeper:true,playerId:'225'}]:fail?Promise.reject(Error('HTTP 503')):[])(null,side=>side==='home'?home:team('Visitant'));
 open(edit);const m=add(edit,'homeKeepers');home=team('Nou');edit.resetRoster();await tick();
 assert.deepEqual(m.picker.children.map(x=>x.textContent),['Tria un porter…','Porter nou','Escriu un altre nom…']);
 release([{name:'Porter antic',goalkeeper:true,playerId:'226'}]);await tick();
 assert.equal(m.picker.children[1].textContent,'Porter nou');
 m.choose('manual');m.name.value='Porter nou';m.name.handlers.input();assert.equal(m.name.hidden,false);
 assert.equal(edit.collect().homeKeepers[0].playerId,undefined);
 const retry=edit.box.children.at(-3);assert.equal(retry.hidden,false);
 fail=false;retry.onclick();await tick();assert.equal(retry.hidden,true);
});
