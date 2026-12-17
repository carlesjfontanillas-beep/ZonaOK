'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

class Node {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.handlers={};this.isConnected=true;}
 get childElementCount(){return this.children.length;}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 addEventListener(type,fn){this.handlers[type]=fn;}
 setAttribute(){}
 focus(){this.handlers.focus?.();}
 remove(){this.parent.children=this.parent.children.filter(x=>x!==this);}
}

// Run the actual editor, without mounting unrelated app sections and network refreshes.
function setup(roster){
 const source=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
 const start=source.indexOf('function statsEditor('),end=source.indexOf('function dateTimeFields(',start);
 assert.ok(start>=0&&end>start);
 const make=(tag,cls,label)=>Object.assign(new Node(tag),{className:cls,textContent:label});
 return vm.runInNewContext(source.slice(start,end)+'; statsEditor',{
   make,button:(label)=>make('button','',label),root:{ZonaOKFriendlyRoster:roster},
   STAT_GROUPS:[['homeScorers','Golejadors locals','home',false],['homeKeepers','Porters locals','home',true],['awayScorers','Golejadors visitants','away',false],['awayKeepers','Porters visitants','away',true]],
   teamKey:t=>t.name,norm:t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()
 });
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const group=(editor,key)=>editor.box.children.at(-1).children.find(x=>x.dataset.statsKey===key);
const add=(editor,key)=>{
 const g=group(editor,key);g.children.at(-1).onclick();
 const row=g.children.at(-2).children.at(-1);
 return [row.children[0],row.children[3]];
};
test('carrega automàticament en obrir i suggereix només porters de l’equip',async()=>{
 const requested=[];
 const edit=setup(async t=>{requested.push(t.name);return t.name==='Local'?
   [{name:'Magí Porter',goalkeeper:true,playerId:'101'},{name:'Magí Jugador',goalkeeper:false,playerId:'102'}]:
   [{name:'Magí Visitant',goalkeeper:true,playerId:'103'}];})(null,side=>({name:side==='home'?'Local':'Visitant'}));
 assert.deepEqual(requested,[]);
 edit.box.open=true;edit.box.handlers.toggle();
 const [input,list]=add(edit,'homeKeepers');input.value='magi';input.handlers.input();
 await tick();
 assert.deepEqual(requested,['Local','Visitant']);
 assert.deepEqual(list.children.map(x=>x.textContent),['Magí Porter']);
 list.children[0].onclick();
 assert.equal(edit.collect().homeKeepers[0].playerId,'101');
 assert.equal(edit.collect().homeKeepers[0].goals,0);
 const [scorer,scorers]=add(edit,'homeScorers');scorer.value='jug';scorer.handlers.input();
 assert.deepEqual(scorers.children.map(x=>x.textContent),['Magí Jugador']);
});
test('canviar equip no barreja respostes antigues i un error és reintentable',async()=>{
 let home={name:'Antic'},release;const old=new Promise(resolve=>{release=resolve;});let fail=true;
 const edit=setup(async t=>t.name==='Antic'?old:t.name==='Nou'?[{name:'Porter nou',goalkeeper:true,playerId:'225'}]:fail?Promise.reject(Error('HTTP 503')):[])(null,side=>side==='home'?home:{name:'Visitant'});
 edit.box.open=true;edit.box.handlers.toggle();
 const [,list]=add(edit,'homeKeepers');
 home={name:'Nou'};edit.resetRoster();await tick();
 assert.deepEqual(list.children.map(x=>x.textContent),['Porter nou']);
 release([{name:'Porter antic',goalkeeper:true,playerId:'226'}]);await tick();
 assert.deepEqual(list.children.map(x=>x.textContent),['Porter nou']);
 const retry=edit.box.children.at(-3);assert.equal(retry.hidden,false);
 fail=false;retry.onclick();await tick();assert.equal(retry.hidden,true);
});
