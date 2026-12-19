'use strict';
const KEY='ZONAOK_TORNEIG_ESBORRANYS_V1';
const side=r=>typeof r==='string'?r:r?.name;
const canon=x=>String(x??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const same=(a,b)=>!!a&&!!b&&canon(a)===canon(b);
const goals=x=>Number.isSafeInteger(x)&&x>=0&&x<=99;
const score=r=>goals(r?.homeScore)&&goals(r?.awayScore);
const groupOf=f=>/^Grup ([AB])$/.exec(f.phase)?.[1];
function confirmedRanks(c,group,feed){
 const teams=c.groups[group]||[], input=c.ranks?.[group];
 if(teams.length>1&&input?.length===teams.length&&teams.every(t=>input.filter(x=>same(x,t)).length===1))return input;
 if(!c.points||teams.length<2)return [];
 const pairs=new Set(), totals=new Map(teams.map(t=>[canon(t),0]));
 const matches=c.fixtures.filter(f=>groupOf(f)===group);
 for(const f of matches){
  const h=canon(f.home),a=canon(f.away),pair=[h,a].sort().join('|');
  const r=result(f,f.home,f.away,feed);
  if(!totals.has(h)||!totals.has(a)||h===a||pairs.has(pair)||!score(r))return [];
  pairs.add(pair);
  const p=c.points;
  totals.set(h,totals.get(h)+(r.homeScore===r.awayScore?p.draw:r.homeScore>r.awayScore?p.win:p.loss));
  totals.set(a,totals.get(a)+(r.homeScore===r.awayScore?p.draw:r.awayScore>r.homeScore?p.win:p.loss));
 }
 if(pairs.size!==teams.length*(teams.length-1)/2)return [];
 const sorted=teams.slice().sort((a,b)=>totals.get(canon(b))-totals.get(canon(a)));
 return sorted.map(t=>[...totals.values()].filter(p=>p===totals.get(canon(t))).length===1?t:null);
}
function result(f,h,a,feed){
 if(!h||!a)return null;
 const r=feed.get(f.id);
 if(r&&(r.home||r.away)&&(!same(side(r.home),h)||!same(side(r.away),a)))return null;
 if(!r&&f.lockedSides&&(!same(f.lockedSides.home,h)||!same(f.lockedSides.away,a)))return null;
 return r||f;
}
function resolve(c,feed=new Map()){
 const done=new Map(), queue=new Set();
 const ranks={A:confirmedRanks(c,'A',feed),B:confirmedRanks(c,'B',feed)};
 const lookup=new Map(c.fixtures.map(f=>[f.id,f]));
 function get(id){
  if(done.has(id))return done.get(id);
  const f=lookup.get(id);
  if(!f||queue.has(id))return null;
  queue.add(id);
  const read=s=>{
   if(!s?.startsWith('@'))return s||null;
   const rank=/^@([AB])([1-9]\d*)$/.exec(s);
   if(rank)return ranks[rank[1]][+rank[2]-1]||null;
   const pred=/^@(guany|perd):(.+)$/.exec(s);
   const p=pred&&get(pred[2]);
   return p?.winner?(pred[1]==='guany'?p.winner:p.loser):null;
  };
  const home=read(f.home),away=read(f.away);
  const r=!same(home,away)&&result(f,home,away,feed);
  let winner=null,loser=null;
  if(score(r)){
   const h=r.homeScore,a=r.awayScore;
   winner=h>a?home:a>h?away:r.winner==='home'?home:r.winner==='away'?away:null;
   if(winner)loser=winner===home?away:home;
  }
  const x={...f,home,away,homeRef:f.home,awayRef:f.away,result:score(r)?r:null,winner,loser};
  done.set(id,x);queue.delete(id);return x;
 }
 return c.fixtures.map(f=>get(f.id));
}
function label(s){
 const rank=/^@([AB])(\d+)$/.exec(s||'');
 if(rank)return (['','1r','2n','3r','4t'][+rank[2]]||rank[2]+'è')+' del grup '+rank[1];
 const pred=/^@(guany|perd):(.+)$/.exec(s||'');
 return pred?(pred[1]==='guany'?'Guanyador ':'Perdedor ')+pred[2].split('-').at(-1).toUpperCase():s||'Per confirmar';
}
if(typeof module!=='undefined')module.exports={resolve,confirmedRanks};
if(typeof document!=='undefined')(()=>{
 const $=s=>document.getElementById(s);
 const elt=(tag,text,cls)=>{let n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
 const form=$('form'), ed=$('categories'), status=$('notice');
 let base=null, feed=new Map(), draft=null;
 const id=()=>crypto.randomUUID().slice(0,12);
 const dateLabel=x=>x?.split('-').reverse().join('/')||'Dia per confirmar';
 const order=(x,y)=>(x.date+' '+x.time).localeCompare(y.date+' '+y.time);
 function draw(host,categories,results){
  host.replaceChildren();
  for(const c of categories){
   const el=elt('section',null,'category');el.append(elt('h3',c.label||'Categoria'));
   for(const f of resolve(c,results).sort(order)){
    const row=elt('div',null,'match'), dt=elt('div',null,'detail'), duel=elt('div',null,'duel');
    dt.append(elt('span',f.phase,'phase'),elt('small',[dateLabel(f.date),f.time,f.venue].filter(Boolean).join(' · ')));
    duel.append(elt('strong',f.home||label(f.homeRef)),document.createTextNode(f.result?' '+f.result.homeScore+'–'+f.result.awayScore+' ':' – '),elt('strong',f.away||label(f.awayRef)));
    if(f.result&&f.winner&&f.result.homeScore===f.result.awayScore)duel.append(elt('small','Desempat: '+f.winner));
    else if(!f.home||!f.away)duel.append(elt('small','Pendent de la classificació o del desempat'));
    row.append(dt,duel);el.append(row);
   }
   host.append(el);
  }
 }
 const pull=async u=>{let r=await fetch(u,{cache:'no-store'});if(!r.ok)throw Error('No disponible');return r.json()};
 async function publicView(){
  try{
   if(!base)base=await pull('torneig-horta-2027.json');
   const [manifest,worker,resultats]=await Promise.allSettled([pull('zonaok-amistosos-publics.json'),pull('https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/friendlies'),pull('torneig-horta-2027-resultats.json')]);
   if(manifest.status==='fulfilled'||worker.status==='fulfilled'){
    feed=new Map([...(manifest.value?.rows||[]),...(worker.value?.rows||[])].map(r=>[r.id,r]));
    for(const id of worker.value?.removed||[])feed.delete(id);
   }
   for(const r of resultats.value?.rows||[])if(score(r)&&r.home&&r.away)feed.set(r.id,r);
   $('title').textContent=base.name;$('venue').textContent=base.location;$('rules').textContent=base.rules;
   const cs=base.categories.map(c=>({...c,ranks:resultats.value?.ranks?.[c.id]}));
   draw($('bracket'),cs,feed);
  }catch{status.textContent='Ara no s’ha pogut carregar el programa públic.';}
 }
 function readDrafts(){const d=JSON.parse(localStorage.getItem(KEY)||'[]');if(!Array.isArray(d))throw Error('No s’ha pogut llegir el registre privat. No s’ha modificat.');return d;}
 function showDrafts(){try{const list=readDrafts();$('drafts').replaceChildren();for(const d of list){const o=elt('option',d.name);o.value=d.id;$('drafts').append(o)} $('open').hidden=$('draft-pick').hidden=!list.length;}catch{status.textContent='Els esborranys no es poden llegir en aquest dispositiu.'}}
 function category(){return {id:id(),label:'',groups:{A:[],B:[]},points:{win:3,draw:1,loss:0},fixtures:[]}}
 const teamList=s=>[...new Set(s.split(';').map(s=>s.trim()).filter(Boolean))];
 function field(container,title,type,value,update,opts={}){
  const l=elt('label',title,opts.wide?'wide':null),x=document.createElement(opts.items?'select':'input');l.append(x);container.append(l);
  if(opts.items)for(const [v,t] of opts.items){let o=elt('option',t);o.value=v;x.append(o)}
  else{x.type=type;if(type==='number'){x.min='0';x.max='99'}if(opts.placeholder)x.placeholder=opts.placeholder;if(type==='text')x.maxLength=160}
  x.value=value??'';x.required=!!opts.required;
  x.addEventListener('change',()=>{update(type==='number'?(x.value===''?null:+x.value):x.value);preview()});
  return x;
 }
 function preview(){draw($('preview'),draft.categories,new Map())}
 function renderEdit(){
  ed.replaceChildren();
  for(const c of draft.categories){
   const box=elt('section',null,'category'),bar=elt('div',null,'bar');box.append(bar);ed.append(box);
   field(bar,'Categoria','text',c.label,v=>c.label=v,{required:true});
   const remove=elt('button','Treu categoria');remove.type='button';remove.onclick=()=>{if(draft.categories.length<=1)return;draft.categories=draft.categories.filter(x=>x!==c);renderEdit()};bar.append(remove);
   const groups=elt('div',null,'bar');box.append(groups);
   for(const key of ['A','B']){
    field(groups,'Equips del grup '+key+' (separa’ls amb ;)','text',c.groups[key].join('; '),v=>{c.groups[key]=teamList(v);queueMicrotask(renderEdit)},{placeholder:'Equip 1; Equip 2'});
    field(groups,'Ordre oficial '+key+' (opcional, mateix separador)','text',c.ranks?.[key]?.join('; '),v=>{c.ranks??={};c.ranks[key]=teamList(v)});
   }
   if(c.points){const p=elt('div',null,'bar');box.append(p);for(const [key,t] of [['win','Victòria'],['draw','Empat'],['loss','Derrota']])field(p,'Punts · '+t,'number',c.points[key],v=>c.points[key]=v,{required:true});}
   const hint=elt('small','A cada partit pots triar un equip, una posició de grup o el guanyador o perdedor d’un altre partit. Un desempat no confirmat queda pendent.');box.append(hint);
   for(const f of c.fixtures){
    const row=elt('div',null,'editrow');box.append(row);
    const set=k=>v=>{f[k]=v;if(k==='homeScore'||k==='awayScore'||k==='winner')delete f.lockedSides};
    field(row,'Codi de partit','text',f.id,set('id'),{required:true});
    field(row,'Fase','text',f.phase,set('phase'),{placeholder:'Grup A, Grup B, Final…',required:true});
    for(const [k,t] of [['date','Dia'],['time','Hora'],['venue','Pista']])
     field(row,t,k==='date'?'date':k==='time'?'time':'text',f[k],set(k),{required:true,wide:k==='venue'});
    for(const [k,title] of [['home','Local'],['away','Visitant']]){
     const pickItems=()=>{
      const values=new Map([['','Tria equip o creuament']]);
      for(const t of [...c.groups.A,...c.groups.B])values.set(t,t);
      for(const g of ['A','B'])for(let n=1;n<=c.groups[g].length;n++){const ref='@'+g+n;values.set(ref,label(ref))}
      for(const other of c.fixtures)if(other!==f&&other.id)for(const [ref,text] of [['guany','Guanyador'],['perd','Perdedor']])values.set('@'+ref+':'+other.id,text+' · '+(other.phase||other.id)+' ('+other.id+')');
      if(f[k]&&!values.has(f[k]))values.set(f[k],label(f[k]));
      return values;
     };
     const picker=field(row,title,'text',f[k],set(k),{items:pickItems(),required:true,wide:true});
     picker.addEventListener('focus',()=>{picker.replaceChildren();for(const [val,txt] of pickItems()){const o=elt('option',txt);o.value=val;picker.append(o)}picker.value=f[k]||'';});
    }
    field(row,'Gols local','number',f.homeScore,set('homeScore'));
    field(row,'Gols visitant','number',f.awayScore,set('awayScore'));
    field(row,'Guanyador si empat','text',f.winner,set('winner'),{items:[['','Pendent'],['home','Local'],['away','Visitant']]});
    const del=elt('button','Treu partit');del.type='button';del.onclick=()=>{c.fixtures=c.fixtures.filter(x=>x!==f);renderEdit()};row.append(del);
   }
   const add=elt('button','+ Partit');add.type='button';add.onclick=()=>{c.fixtures.push({id:'p'+(c.fixtures.length+1),phase:'Grup A',date:c.fixtures.at(-1)?.date||'',time:'',venue:draft.location||'',home:'',away:''});renderEdit()};box.append(add);
  }
  preview();
 }
 function open(d){draft=d;$('browse').hidden=true;$('setup').hidden=false;$('name').value=d.name||'';$('venue-edit').value=d.location||'';renderEdit();$('name').focus()}
 $('new').onclick=()=>open({id:id(),name:'',location:'',categories:[category()]});
 showDrafts();$('open').onclick=()=>{try{const d=readDrafts().find(d=>d.id===$('drafts').value);if(d)open(d)}catch{status.textContent='No s’ha pogut obrir l’esborrany.'}};
 $('close').onclick=()=>{$('browse').hidden=false;$('setup').hidden=true;showDrafts()};
 $('addcat').onclick=()=>{draft.categories.push(category());renderEdit()};
 form.onsubmit=e=>{
  e.preventDefault();draft.name=$('name').value.trim();draft.location=$('venue-edit').value.trim();
  try{
   if(!draft.name)throw Error('Posa un nom al torneig.');
   for(const c of draft.categories){
    const ids=new Set(c.fixtures.map(f=>f.id));
    if(ids.size!==c.fixtures.length)throw Error('Els codis de partit no es poden repetir dins una categoria.');
    if(c.fixtures.some(f=>(f.homeScore!=null||f.awayScore!=null)&&!score(f)))throw Error('Posa els dos gols o deixa els dos camps buits.');
    const deps=new Map(c.fixtures.map(f=>[f.id,[f.home,f.away].map(x=>/^@(guany|perd):(.+)$/.exec(x)?.[2]).filter(Boolean)]));
    function check(k,path=new Set()){if(path.has(k)||!deps.has(k))throw Error('Revisa els creuaments: hi ha un codi absent o circular.');for(const n of deps.get(k))check(n,new Set([...path,k]));}
    for(const k of ids)check(k);
    for(const v of resolve(c)){const f=c.fixtures.find(x=>x.id===v.id);if(!score(f)||f.lockedSides)continue;if(!v.home||!v.away||same(v.home,v.away))throw Error('No es pot donar un resultat per final amb equips pendents.');f.lockedSides={home:v.home,away:v.away};}
   }
   const previous=readDrafts();localStorage.setItem(KEY,JSON.stringify([...previous.filter(d=>d.id!==draft.id),draft]));showDrafts();
   status.textContent='Esborrany desat en aquest dispositiu. No s’ha publicat.';preview();
  }catch(err){status.textContent=err.message||'No s’ha pogut desar l’esborrany.'}
 };
 if(location.hash==='#nou')$('new').onclick();
 void publicView();setInterval(()=>{if(!document.hidden)void publicView()},60000);
})();
