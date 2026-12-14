const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

class Node{
 constructor(tag,cls='',label=''){this.tag=tag;this.className=cls;this.textContent=label;this.children=[];this.dataset={};this.isConnected=true;}
 get classList(){return {add:(...cls)=>{this.className=[this.className,...cls].filter(Boolean).join(' ');}};}
 setAttribute(){}
 append(...list){for(const node of list)this.insertBefore(node,null);}
 insertBefore(node,anchor){const i=anchor?this.children.indexOf(anchor):this.children.length;assert.ok(i>=0);this.children.splice(i,0,node);node.parent=this;}
 querySelectorAll(){return this.children.filter(n=>n.dataset.friendlyPlayer);}
 remove(){this.parent.children.splice(this.parent.children.indexOf(this),1);}
}
const document={createElement:tag=>new Node(tag),readyState:'loading',addEventListener(){}};
const window={document,addEventListener(){},setInterval(){}};
const row={id:'friendly-mock-1',date:'2026-12-10',time:'17:00',category:'Aleví',home:{name:'Equip Local A',category:'INFANTIL OR 2',scope:'HC'},away:{name:'Barça',category:'ALEVÍ PLATA 1',scope:'HC'},homeScore:2,awayScore:3};

test('la fitxa mostra targetes natives i ordena els amistosos entre les actes',()=>{
 const js=source('zonaok-amistosos.js').replace('function paint(){','root.__test={paintPlayerMatches};function paint(){');
 vm.runInNewContext(js,{window});
 const wrapper=new Node('div'),nextButton=new Node('details'),a=new Node('article'),b=new Node('article');
 a.dataset.zokPlayerTime='2026-12-12T10:00';b.dataset.zokPlayerTime='2026-12-08T10:00';
 wrapper.append(nextButton,a,b);
 const options={scope:'HC',members:[{teamName:'FC Barcelona',groupName:'ALEVÍ OR 3'}],before:nextButton};
 window.__test.paintPlayerMatches(wrapper,options,[row,{...row,id:'friendly-future-1',date:'2026-12-20'}],'2026-12-14T09:00');
 assert.equal(wrapper.children[0].dataset.friendlyPlayer,'friendly-future-1');
 assert.equal(wrapper.children[1],nextButton);
 assert.equal(wrapper.children[2],a);
 const friendly=wrapper.children[3];assert.equal(friendly.dataset.friendlyPlayer,row.id);
 assert.match(friendly.className,/zok-jp-match-card/);
 assert.equal(friendly.children[0].children[0].children[1].textContent,'Amistós');
 assert.match(friendly.children[0].children[1].textContent,/Participació no confirmada/);
 assert.equal(friendly.children[1].children[0].textContent,'2 : 3');
 assert.equal(wrapper.children[4],b);
 window.__test.paintPlayerMatches(wrapper,options,[],'2026-12-14T09:00');assert.deepEqual(wrapper.children,[nextButton,a,b]);
});

test('Resultats reutilitza la targeta compacta i no consulta actes en un amistós',()=>{
 const js=source('zonaok-resultats-7dies.js');
 const snippet=js.slice(js.indexOf('  function buildCard('),js.indexOf('\n  function',js.indexOf('  function buildCard(')+10));
 const ctx={window:{},make:(...x)=>new Node(...x),activePeriod:'upcoming',prettyDate:x=>x,validResult:()=>false,buildTeam:x=>new Node('div','side',x)};
 const build=vm.runInNewContext(snippet+';buildCard',ctx);
 const badge=new Node('span','','Amistós'),btn=new Node('button','','⋯');
 const c=build({iso:row.date,time:row.time,competition:row.category,home:row.home.name,away:row.away.name},badge,btn);
 assert.match(c.className,/zok-recent-card.*zok-friendly-card/);assert.equal(c.children.length,2);
 assert.deepEqual(c.children[0].children[3].children,[badge,btn]);assert.equal(c.children[1].children[1].children[0].textContent,'– : –');
});
