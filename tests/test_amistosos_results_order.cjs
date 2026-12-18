'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
class Node{
 constructor(tag,cls='',text=''){this.tag=tag;this.cls=cls;this.text=text;this.children=[];this.dataset={};this.classList={toggle(){}};}
 insertBefore(n,before){const i=before?this.children.indexOf(before):this.children.length;assert(i>=0);this.children.splice(i,0,n);n.parent=this;}
 remove(){const i=this.parent.children.indexOf(this);this.parent.children.splice(i,1);}
 querySelectorAll(selector){
  assert(selector.includes('data-friendly-id'));
  return this.children.filter(n=>n.dataset.friendlyId||n.dataset.friendlyDay);
 }
 querySelector(){return this.children.find(x=>x.dataset.zokSeasonNext)||null;}
}
const make=(...args)=>new Node(...args);
const card=(iso,kind)=>{const a=make('article',kind);a.dataset.zokAgendaTime=iso;return a;};
const head=date=>{const a=make('h3','zok-season-day');a.dataset.zokSeasonDay=date;return a;};
const row=(date,time,id)=>({date,time,id});
const ctx={make,drawCard:()=>make('article','friendly'),drawTraining:()=>make('article','training'),applyEntryColor:a=>a,shortDay:{format:d=>d.toISOString().slice(0,10)},localNow:()=> '2026-12-18T11:00'};
const start=source.indexOf('function integrate('),end=source.indexOf('\nasync function refreshPublic',start);
const integrate=vm.runInNewContext(source.slice(start,end)+';integrate',ctx);
const render=()=>make('article','zok-friendly-results-card');
test('tres repintats d’Acabats mantenen una targeta per amistós, entre els oficials',()=>{
 const host=make('div'),counter=make('span'),a=card('2026-12-17T20:45','official'),b=card('2026-12-17T18:00','official');
 host.insertBefore(a);host.insertBefore(b);
 for(let i=0;i<3;i++)integrate(host,[row('2026-12-17','19:30','middle'),row('2026-12-16','13:25','older')],true,counter,null,2,render);
 assert.deepEqual(host.children.map(x=>x.dataset.friendlyId||x.dataset.zokAgendaTime),['2026-12-17T20:45','middle','2026-12-17T18:00','older']);
 assert.equal(counter.textContent,'4 partits');
});
test('Temporada manté els amistosos del seu tram i els ordena sota el dia correcte',()=>{
 const host=make('div'),prev=make('button'),next=make('button');next.dataset.zokSeasonNext='1';
 const h13=head('2026-12-13'),h16=head('2026-12-16');
 for(const n of [prev,h13,card('2026-12-13T19:00','official'),h16,card('2026-12-16T19:20','official'),next])host.insertBefore(n);
 const rows=[row('2026-08-29','17:30','agost'),row('2026-12-13','10:00','matí'),row('2026-12-13','20:00','vespre'),row('2026-12-14','12:00','sol'),row('2026-12-17','12:00','fora')];
 for(let i=0;i<3;i++)integrate(host,rows,false,null,{hasPrevious:true,hasNext:true},2,render);
 assert.deepEqual(host.children.map(n=>n===prev?'prev':n===next?'next':n.dataset.friendlyDay||n.dataset.zokSeasonDay||n.dataset.friendlyId||n.dataset.zokAgendaTime),['prev','2026-12-13','matí','2026-12-13T19:00','vespre','2026-12-14','sol','2026-12-16','2026-12-16T19:20','next']);
 integrate(host,rows,false,null,{hasPrevious:false,hasNext:true},2,render);
 assert.equal(host.children[1].dataset.friendlyDay,'2026-08-29');
 assert.equal(host.children[2].dataset.friendlyId,'agost');
});
