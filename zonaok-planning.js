/* ZonaOK — planning familiar privat. Cap petició de xarxa ni sincronització pròpia. */
(() => {
'use strict';
const KEY='ZONAOK_PLANNING_PRIVATE_V1';
const defaults={people:['Pare','Mare'],origin:'',destination:'',call:75,duration:120,margin:10,lunch:60,assign:{},routes:{}};
const limit=(v,min,max,base)=>v!==''&&v!=null&&Number.isFinite(Number(v))?Math.min(max,Math.max(min,Math.round(Number(v)))):base;
const clean=v=>String(v??'').trim().slice(0,200);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
let state=read(),storageError=false,dialog,items=[],view='plan',sharePreview=false,includeHome=false;
function read(){
 try{const x=JSON.parse(localStorage.getItem(KEY)||'{}');
 return {...defaults,people:[clean(x.people?.[0])||'Pare',clean(x.people?.[1])||'Mare',clean(x.people?.[2]),clean(x.people?.[3])],origin:clean(x.origin),destination:clean(x.destination),
 call:limit(x.call,0,180,75),duration:limit(x.duration,30,240,120),margin:limit(x.margin,0,60,10),lunch:limit(x.lunch,15,180,60),assign:object(x.assign),routes:object(x.routes)};
 }catch(_){return {...defaults,people:[...defaults.people,'',''],assign:{},routes:{}};}
}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));storageError=false;}catch(_){storageError=true;}}
const norm=v=>clean(v).toLocaleLowerCase('ca').replace(/\s+/g,' ');
const routeKey=(a,b)=>JSON.stringify([norm(a),norm(b)]);
function routeMinutes(s,a,b){
 if(!a||!b)return null;
 if(norm(a)===norm(b))return 0;
 return limit(s.routes[routeKey(a,b)],0,1440,null);
}
const minute=v=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
const hhmm=m=>m==null?'Pendent':String(Math.floor(((m%1440)+1440)%1440/60)).padStart(2,'0')+':'+String(((m%60)+60)%60).padStart(2,'0')+(m<0?' (dia anterior)':m>=1440?' (+1 dia)':'');
const dateLabel=d=>new Intl.DateTimeFormat('ca-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
function mapURL(a,b){return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin='+encodeURIComponent(a)+'&destination='+encodeURIComponent(b);}
function normalizeRow(r){
 if(!r||! /^\d{4}-\d{2}-\d{2}$/.test(r.date)||minute(r.time)==null)return null;
 const id=clean(r.id)||[r.kind,r.date,r.time,r.title,r.category].map(clean).join('|');
 return {id,date:r.date,time:r.time,title:clean(r.title)||'Partit',category:clean(r.category),venue:clean(r.venue),duration:limit(r.duration,15,480,null),kind:clean(r.kind)};
}
function collect(){
 const result=new Map();
 for(const card of document.querySelectorAll('#home-cards > [data-zok-planning]')){
  if(card.hidden||card.classList.contains('hide'))continue;
  try{const r=normalizeRow(JSON.parse(card.dataset.zokPlanning));if(r)result.set(r.id,r);}catch(_){}
 }
 return [...result.values()].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
function calculate(rows,s){
 const days=new Map(),unassigned=[];
 for(const r of rows){
  const a=s.assign[r.id];if(!a?.selected)continue;
  const who=Array.isArray(a.people)?a.people.filter(i=>Number.isInteger(i)&&s.people[i]):[];
  if(!who.length){unassigned.push(r);continue;}
  for(const p of new Set(who)){
   const key=r.date+'|'+p;if(!days.has(key))days.set(key,{date:r.date,p,events:[]});
   days.get(key).events.push(r);
  }
 }
 const list=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.p-b.p);
 for(const d of list){
  d.events.sort((a,b)=>a.time.localeCompare(b.time));
  let prev=s.origin,previousEnd=null;d.legs=[];d.issues=[];d.free=[];d.unknown=false;
  for(const r of d.events){
   const start=minute(r.time),call=start-(r.kind==='training'?0:s.call),end=start+(r.duration||s.duration);
   const travel=routeMinutes(s,prev,r.venue),depart=travel==null?null:call-travel-(travel===0?0:s.margin);
   const leg={from:prev,to:r.venue,travel,depart,call,start,end,r};
   if(previousEnd!=null){
    if(previousEnd>call||(depart!=null&&previousEnd>depart))d.issues.push('No s’arriba a la convocatòria de '+r.title+' ('+hhmm(call)+').');
    else if(depart!=null)d.free.push([previousEnd,depart]);
   }else if(depart!=null)d.free.push([0,depart]);
   if(travel==null)d.unknown=true;
   d.legs.push(leg);prev=r.venue;previousEnd=end;
  }
  const to=s.destination||s.origin,travel=routeMinutes(s,prev,to);
  const arrival=travel==null?null:previousEnd+travel+(travel===0?0:s.margin);
  d.returnLeg={from:prev,to,travel,depart:previousEnd,arrival};
  if(arrival==null)d.unknown=true;else d.free.push([arrival,1440]);
  d.lunch=d.free.map(([a,b])=>[Math.max(a,720),Math.min(b,960)]).filter(([a,b])=>b-a>=s.lunch).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0]||null;
 }
 return {days:list,unassigned};
}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const btn=(label,action,cls='')=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',action);return b;};
const paragraph=(s,cls='zpl-muted')=>el('p',cls,s);
function link(a,b){
 if(!a||!b)return null;
 const l=el('a','zpl-map','Maps ↗');l.href=mapURL(a,b);l.target='_blank';l.rel='noopener noreferrer';l.setAttribute('aria-label','Consultar trajecte a Google Maps');return l;
}
function field(name,type,value,onChange,min,max){
 const l=el('label','zpl-field');l.append(el('span','',name));const i=el('input');i.type=type;i.value=value??'';
 if(min!=null)i.min=min;if(max!=null)i.max=max;if(type==='text')i.maxLength=200;
 i.addEventListener('change',()=>onChange(i.value));l.append(i);return l;
}
function ensure(){
 if(dialog)return;
 dialog=el('dialog','zpl-dialog');dialog.setAttribute('aria-labelledby','zpl-title');document.body.append(dialog);
 const css=el('style');css.textContent=
 '.zpl-dialog{width:min(94vw,540px);max-width:94vw;max-height:88dvh;box-sizing:border-box;overflow:auto;padding:14px;border:1px solid #6b92ad;border-radius:18px;background:#102e48;color:#eaf5ff;box-shadow:0 12px 40px #0008;font:inherit}.zpl-dialog::backdrop{background:#041323b5}.zpl-head,.zpl-row{display:flex;align-items:center;justify-content:space-between;gap:8px}.zpl-head{position:sticky;top:-14px;background:#102e48;z-index:2;padding:8px 0;border-bottom:1px solid #6b92ad66}.zpl-head h2{color:#fbc252;font-size:21px;margin:0}.zpl-dialog button,.zpl-map{border:1px solid #719cba;border-radius:9px;background:#214969;color:#ecf5ff;padding:7px 10px;min-height:36px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none;box-sizing:border-box}.zpl-dialog .zpl-primary{background:#fbc252;color:#102e48;border-color:#fbc252}.zpl-dialog .zpl-close{font-size:20px;min-width:36px}.zpl-dialog h3{font-size:15px;color:#fbc252;margin:14px 0 6px}.zpl-dialog p{margin:5px 0;line-height:1.35}.zpl-muted{color:#bdd1e1;font-size:12px}.zpl-warning{color:#fed28a;font-size:13px;font-weight:700}.zpl-box{border:1px solid #719cba55;background:#163b57;border-radius:10px;padding:9px;margin:6px 0;overflow-wrap:anywhere}.zpl-field{display:flex;flex-direction:column;gap:3px;margin:6px 0;font-size:12px;color:#dbe9f5}.zpl-dialog input:not([type=checkbox]),.zpl-dialog select,.zpl-dialog textarea{display:block;width:100%;min-width:0;box-sizing:border-box;border:1px solid #719cba;border-radius:8px;background:#0d263e;color:#eff8ff;padding:8px;font:inherit;font-size:16px;min-height:38px}.zpl-dialog input[type=checkbox]{width:19px;height:19px;accent-color:#fbc252;flex:none}.zpl-check{display:flex;gap:8px;align-items:center;font-size:14px}.zpl-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.zpl-route{display:grid;grid-template-columns:minmax(0,1fr) 76px auto;gap:6px;align-items:end;margin:7px 0}.zpl-route .zpl-field{margin:0}.zpl-route .zpl-map{min-height:38px;text-align:center;padding:8px 5px;font-size:12px}.zpl-actions{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.zpl-actions>*{flex:1}.zpl-dialog textarea{font-size:13px;min-height:145px}.zpl-plan-trigger{appearance:none;display:inline-grid;place-items:center;min-height:35px;padding:5px 8px;border:1px solid #fbc25299;border-radius:9px;background:#143d5b;color:#fbc252;font:inherit;font-size:12px;font-weight:800;white-space:nowrap;cursor:pointer}';
 document.head.append(css);
}
function open(mode){ensure();state=read();items=collect();view=mode;sharePreview=false;includeHome=false;render();if(!dialog.open)dialog.showModal();}
function render(){
 dialog.replaceChildren();const head=el('div','zpl-head');const title=el('h2','',view==='prefs'?'Preferències':'Planning familiar');title.id='zpl-title';head.append(title,btn('✕',()=>dialog.close(),'zpl-close'));dialog.append(head);
 if(storageError)dialog.append(paragraph('No s’han pogut desar les dades al dispositiu.','zpl-warning'));
 if(view==='prefs'){renderPrefs();return;}
 renderPlan();
}
function renderPrefs(){
 dialog.append(paragraph('Privat: aquestes dades es guarden únicament en aquest navegador o instal·lació de ZonaOK. No es publiquen ni es sincronitzen.'));
 dialog.append(el('h3','','Persones'));
 for(let i=0;i<4;i++)dialog.append(field('Nom '+(i+1)+(i>=2?' (opcional)':''),'text',state.people[i],v=>{state.people[i]=clean(v)||(i===0?'Pare':i===1?'Mare':'');save();}));
 dialog.append(el('h3','','Desplaçaments'),field('Punt de sortida de casa','text',state.origin,v=>{state.origin=clean(v);save();}),field('Punt d’arribada (si és diferent)','text',state.destination,v=>{state.destination=clean(v);save();}));
 const grid=el('div','zpl-grid');
 for(const [label,k,min,max,base] of [['Convocatòria (min)','call',0,180,75],['Durada partit (min)','duration',30,240,120],['Marge trajecte (min)','margin',0,60,10],['Temps per dinar (min)','lunch',15,180,60]])grid.append(field(label,'number',state[k],v=>{state[k]=limit(v,min,max,base);save();},min,max));
 dialog.append(grid,paragraph('El punt d’arribada buit equival al de sortida. Els entrenaments comencen a l’hora indicada, sense convocatòria addicional.'),btn('Desa i obre Planning',()=>{save();items=collect();view='plan';render();},'zpl-primary'));
}
function selected(r){return state.assign[r.id]?.selected===true;}
function update(r,patch){const old=state.assign[r.id]||{selected:false,people:[]};state.assign[r.id]={...old,...patch};save();}
function renderPlan(){
 const tools=el('div','zpl-actions');tools.append(btn('⚙ Preferències',()=>{view='prefs';render();}),btn('Actualitza partits',()=>{items=collect();render();}));dialog.append(tools);
 dialog.append(paragraph('Marca només els partits o entrenaments convocats. El llistat correspon als favorits visibles de la setmana seleccionada.'));
 if(!items.length)dialog.append(paragraph('No hi ha activitats amb hora confirmada als favorits visibles.','zpl-warning'));
 let date='';
 for(const r of items){
  if(date!==r.date){date=r.date;dialog.append(el('h3','',dateLabel(date)));}
  const box=el('div','zpl-box');const l=el('label','zpl-check');const check=el('input');check.type='checkbox';check.checked=selected(r);
  check.onchange=()=>{update(r,{selected:check.checked});sharePreview=false;render();};
  l.append(check,el('strong','',r.time+' · '+r.title));box.append(l,paragraph([r.category,r.venue].filter(Boolean).join(' · ')));
  if(selected(r)){
   const line=el('div','zpl-field');line.append(el('span','','Qui hi va?'));const select=el('select');select.setAttribute('aria-label','Persona assignada a '+r.title);
   const options=[['','Per assignar'],...state.people.map((p,i)=>[String(i),p]).filter(x=>x[1]),['all','Totes les persones']];
   for(const [val,label] of options){const o=el('option','',label);o.value=val;select.append(o);}
   const p=(state.assign[r.id]?.people||[]).filter(i=>state.people[i]);select.value=p.length>1?'all':p.length===1?String(p[0]):'';
   select.onchange=()=>{update(r,{people:select.value==='all'?state.people.map((name,i)=>name?i:-1).filter(i=>i>=0):select.value===''?[]:[Number(select.value)]});sharePreview=false;render();};
   line.append(select);box.append(line);
  }
  dialog.append(box);
 }
 const plan=calculate(items,state),count=items.filter(selected).length;
 if(!count){dialog.append(paragraph('Selecciona com a mínim una activitat per veure el planning.'));return;}
 dialog.append(el('h3','','Horaris i recorregut'));
 if(plan.unassigned.length)dialog.append(paragraph(plan.unassigned.length+' activitat(s) encara sense persona assignada.','zpl-warning'));
 if(!state.origin)dialog.append(paragraph('Indica el punt de sortida a Preferències per calcular el primer trajecte.','zpl-warning'));
 dialog.append(paragraph('Consulta Maps i introdueix els minuts de cada trajecte. Es recordaran localment; revisa’ls si canvia el trànsit. No hi ha estimacions automàtiques.'));
 for(const d of plan.days){
  const box=el('section','zpl-box');box.append(el('strong','',dateLabel(d.date)+' · '+state.people[d.p]));
  for(const leg of d.legs){
   box.append(el('h3','',leg.r.title),paragraph('Sortida '+hhmm(leg.depart)+' · '+(leg.r.kind==='training'?'Inici ':'Convocatòria ')+hhmm(leg.call)+' · Partit '+hhmm(leg.start)+' · Final estimat '+hhmm(leg.end),''));
   box.append(routeField(leg.from,leg.to,leg.travel));
  }
  const ret=d.returnLeg;box.append(el('h3','','Retorn'),paragraph('Sortida '+hhmm(ret.depart)+' · Arribada '+hhmm(ret.arrival),''),routeField(ret.from,ret.to,ret.travel));
  for(const issue of d.issues)box.append(paragraph('⚠ '+issue,'zpl-warning'));
  if(d.lunch)box.append(paragraph('🍽 Dinar possible: '+hhmm(d.lunch[0])+'–'+hhmm(d.lunch[1]),''));
  else box.append(paragraph(d.unknown?'🍽 Dinar: falta completar els trajectes.':'🍽 No hi ha una franja de dinar de '+state.lunch+' min entre 12:00 i 16:00.','zpl-warning'));
  if(d.unknown)box.append(paragraph('Hi ha trajectes pendents. No es pot confirmar la viabilitat.'));
  else if(!d.issues.length)box.append(paragraph('✓ Horaris compatibles amb els temps indicats.'));
  dialog.append(box);
 }
 if(plan.days.length){
  dialog.append(btn('Compartir planning',()=>{sharePreview=!sharePreview;render();if(sharePreview)dialog.querySelector('#zpl-share')?.scrollIntoView({block:'end'});},'zpl-primary'));
  if(sharePreview){
   const box=el('div','zpl-box');box.id='zpl-share';const l=el('label','zpl-check');const c=el('input');c.type='checkbox';c.checked=includeHome;c.onchange=()=>{includeHome=c.checked;render();};l.append(c,el('span','','Inclou les adreces privades de casa i retorn'));box.append(l);
   const msg=shareText(plan,includeHome),ta=el('textarea');ta.readOnly=true;ta.value=msg;box.append(ta);
   const status=paragraph('');
   box.append(btn('Compartir / copiar',async()=>{try{if(navigator.share){await navigator.share({title:'Planning ZonaOK',text:msg});}else if(navigator.clipboard){await navigator.clipboard.writeText(msg);status.textContent='Planning copiat. Enganxa’l a WhatsApp o on vulguis.';}else{ta.focus();ta.select();status.textContent='Selecciona i copia el planning.';}}catch(e){if(e.name!=='AbortError'){ta.focus();ta.select();status.textContent='Copia manualment el text seleccionat.';}}},'zpl-primary'),status);dialog.append(box);
  }
 }
}
function routeField(from,to,val){
 const row=el('div','zpl-route');row.append(paragraph((from||'Sortida no definida')+' → '+(to||'Pavelló no indicat')));
 const input=field('Minuts','number',val,v=>{if(!from||!to||norm(from)===norm(to))return;const key=routeKey(from,to);const n=limit(v,0,1440,null);if(n==null)delete state.routes[key];else state.routes[key]=n;save();render();},0,1440);
 if(!from||!to||norm(from)===norm(to))input.querySelector('input').disabled=true;
 row.append(input);const a=link(from,to);if(a&&norm(from)!==norm(to))row.append(a);return row;
}
function shareText(plan,privateAddresses){
 const lines=['🏑 Planning ZonaOK'];
 if(plan.unassigned.length)lines.push('⚠ '+plan.unassigned.length+' activitat(s) sense assignar');
 for(const d of plan.days){
  lines.push('',dateLabel(d.date)+' — '+state.people[d.p]);
  for(let i=0;i<d.legs.length;i++){
   const l=d.legs[i];lines.push('Sortida '+hhmm(l.depart)+(privateAddresses&&i===0&&l.from?' des de '+l.from:''),'Convocatòria '+hhmm(l.call)+' · Inici '+hhmm(l.start)+' · Final estimat '+hhmm(l.end),l.r.title,(l.to||'Pavelló pendent'));
   if(l.from&&l.to&&(i>0||privateAddresses)&&norm(l.from)!==norm(l.to))lines.push(mapURL(l.from,l.to));
  }
  const ret=d.returnLeg;lines.push('Retorn '+hhmm(ret.arrival)+(privateAddresses&&ret.to?' · '+ret.to:''));if(privateAddresses&&ret.from&&ret.to&&norm(ret.from)!==norm(ret.to))lines.push(mapURL(ret.from,ret.to));
  if(d.lunch)lines.push('Dinar '+hhmm(d.lunch[0])+'–'+hhmm(d.lunch[1]));
  else lines.push('Dinar: '+(d.unknown?'trajectes pendents':'sense marge suficient'));
  d.issues.forEach(i=>lines.push('⚠ '+i));if(d.unknown)lines.push('⚠ Horari parcial: falta durada de trajecte.');
 }
 return lines.join('\n');
}
function init(){
 ensure();
 document.getElementById('zok-planning-open')?.addEventListener('click',()=>open('plan'));
 document.getElementById('zok-planning-prefs')?.addEventListener('click',()=>open('prefs'));
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();