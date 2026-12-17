'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {encode,inPeriod}=require('../zonaok-amistosos.js');
const now='2026-12-18T00:29';
const base={category:'Aleví',home:{name:'Equip A',category:'Aleví OR 3',scope:'HC'},away:{name:'Equip B',category:'Aleví OR 3',scope:'HC'},time:'17:00',homeScore:null,awayScore:null,venue:'Pista fictícia'};
const recent={...base,id:'private-recent-test',date:'2026-12-17'};
const old={...base,id:'private-older-test',date:'2026-11-17'};
const upcoming={...base,id:'private-future-test',date:'2026-12-20'};
const publicCopy={...base,id:'public-fixture-test',date:'2026-12-16'};
test('els amistosos privats sense marcador són consultables després de l’hora del partit',()=>{
 assert.equal(inPeriod(recent,'past',now),true);
 assert.equal(inPeriod(recent,'upcoming',now),false);
 assert.equal(inPeriod({...recent,visibility:'public'},'past',now),false);
 assert.equal(inPeriod(old,'past',now),false);
 assert.equal(inPeriod(upcoming,'upcoming',now),true);
});
test('el menú + obre els amistosos locals sense filtres i no escriu ni publica res',async()=>{
 class Node{
   constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){},add(){}};}
   get childElementCount(){return this.children.length;}
   append(...xs){this.children.push(...xs);}
   prepend(...xs){this.children.unshift(...xs);}
   replaceChildren(...xs){this.children=xs;}
   setAttribute(){}
   querySelectorAll(){return [];}
   showModal(){this.open=true;}
 }
 const body=new Node('body'), controls=new Node('div'),raw=encode([recent,old,upcoming,publicCopy]);
 let writes=0,loads=0;
 const document={body,readyState:'complete',createElement:t=>new Node(t),addEventListener(){},querySelector:s=>s==='#zok-friendly-controls'?controls:null};
 const window={document,location:{hash:''},ZonaOKFederacions:{mode:'ws'},addEventListener(){},setInterval(){},
  localStorage:{getItem:k=>k==='ZONAOK_AMISTOSOS_V1'?raw:null,setItem(){writes++;}},
  async fetch(u,o){if(o.method&&o.method!=='GET')writes++;loads++;return {ok:true,text:async()=>encode([publicCopy])};}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8'),{window,document,Intl,Date});
 await new Promise(resolve=>setImmediate(resolve));
 const button=controls.children[0].children[1].children.find(n=>n.textContent==='Amistosos privats');
 assert(button);button.onclick();
 const modal=body.children[0];assert(modal.open);
 assert.deepEqual(modal.children[1].children.map(n=>n.dataset.friendlyId),[upcoming.id,recent.id,old.id]);
 assert(loads>0);assert.equal(writes,0);
});
