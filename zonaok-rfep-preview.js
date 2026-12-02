/* Vista ESP experimental: lectura de captures esportives des dels JSON estàtics. */
(()=>{
'use strict';
const allowed=()=>window.ZonaOKAdminDevice?.allowed()===true;
const kinds=['agenda','resultats','directe','clubs','classificacions','jugadors-parcial','actes-parcials','diagnostic-reconciliacio'];
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const visibleText=x=>String(x).replace(/RFEP/gi,'ESP');
const text=x=>typeof x==='string'||typeof x==='number'?visibleText(x):'—';
const arr=x=>Array.isArray(x)?x:[];
const labels={agenda:'Agenda',resultats:'Resultats',directe:'En directe',clubs:'Clubs',classificacions:'Classificacions','jugadors-parcial':'Jugadors','actes-parcials':'Actes'};
const headers={agenda:['Data / hora','Partit','Resultat'],resultats:['Data / hora','Partit','Resultat'],directe:['Data / hora','Partit','Resultat'],clubs:['Equip','Sigla'],classificacions:['Pos.','Equip','Pts','PJ'],'jugadors-parcial':['Jugador / equip','Gols','PJ'],'actes-parcials':['ID partit','Files del resum']};
function validate(kind,p){
 if(!kinds.includes(kind)||!obj(p)||p.source!=='RFEP')throw Error('Fitxer no identificat com a ESP');
 if(kind==='diagnostic-reconciliacio'){if(!Number.isInteger(p.agendaRows)||!Number.isInteger(p.teams))throw Error('Diagnòstic no vàlid');return p}
 if(kind==='classificacions'){if(!obj(p.competitions)||p.schema!=='zonaok-classificacions-v2')throw Error('Classificacions no vàlides');return p}
 if(!Array.isArray(p.rows)||p.rows.length>30000||p.rows.some(r=>!obj(r)))throw Error('Files no vàlides');
 return p;
}
const cache=new Map(),pending=new Map(),failures=new Map();
let panel=null,main=null,mode='cat',tab='agenda';
async function load(kind,force=false){
 if(!allowed()||mode!=='esp'||!kinds.includes(kind))return;
 if(pending.has(kind))return pending.get(kind);
 if(cache.has(kind)&&!force)return;
 failures.delete(kind);
 const job=Promise.resolve().then(async()=>{
  const response=await fetch(new URL('esp/'+kind+'.json',document.baseURI),{cache:'no-cache'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const packet=validate(kind,await response.json());
  if(allowed())cache.set(kind,packet);
 }).catch(()=>{failures.set(kind,'No s’ha pogut llegir el JSON d’aquesta secció.')}).finally(()=>{pending.delete(kind);if(mode==='esp'&&tab===kind&&allowed())render()});
 pending.set(kind,job);if(tab===kind)render();return job;
}
function el(tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=visibleText(value);return n}
function button(label,fn){const b=el('button','zok-rfep-control',label);b.type='button';b.addEventListener('click',fn);return b}
function score(r){return Number.isInteger(r.homeScore)&&Number.isInteger(r.awayScore)?r.homeScore+' : '+r.awayScore:'— : —'}
function rowsFor(kind,p){
 if(kind==='classificacions')return Object.values(p.competitions).flatMap(g=>arr(g.standings).map(r=>[text(r.pos??r.position),text(r.team)+' · '+text(g.name),text(r.stats?.PTS??r.points),text(r.stats?.PJ??r.played)]));
 return arr(p.rows).map(r=>{
  if(['agenda','resultats','directe'].includes(kind))return [text(r.iso)+' '+text(r.time),text(r.home)+' – '+text(r.away),score(r)];
  if(kind==='clubs')return [text(r.team),text(r.shortTeam)];
  if(kind==='jugadors-parcial')return [text(r.name)+' · '+text(r.teamName),text(r.sports?.goals),text(r.sports?.played)];
  return [text(r.matchId),String(r.summaryRowCount??arr(r.summary?.rows).length)];
 });
}
function render(){
 if(!panel||!allowed()||mode!=='esp')return;
 panel.replaceChildren();
 panel.append(el('div','overline','ESP · PROVA ADMINISTRADOR'),el('h2','zok-rfep-title','Hoquei estatal'));
 panel.append(el('p','zok-rfep-note','Captures de proves, no dades en directe. Les dades CAT i els favorits habituals no es modifiquen.'));
 const controls=el('div','zok-rfep-actions'),refresh=button('Actualitzar dades',()=>load(tab,true));refresh.disabled=pending.has(tab);controls.append(refresh);panel.append(controls);
 const nav=el('div','zok-rfep-tabs');for(const [k,l] of Object.entries(labels)){const b=button(l,()=>{tab=k;render();load(k)});b.setAttribute('aria-pressed',String(tab===k));nav.append(b)}panel.append(nav);
 const p=cache.get(tab);
 if(pending.has(tab))panel.append(el('p','zok-rfep-note','Carregant dades ESP…'));
 if(failures.has(tab))panel.append(el('p','zok-rfep-note',failures.get(tab)+(p?' Mostrant l’última lectura disponible.':' Torna a provar-ho amb Actualitzar dades.')));
 if(!p){if(!pending.has(tab)&&!failures.has(tab))panel.append(el('p','zok-rfep-note','Encara no s’ha carregat aquesta secció.'));return}
 const rows=rowsFor(tab,p),stamp=p.reconciledAt||p.capturedAt;
 panel.append(el('p','zok-rfep-note',rows.length+' registres · Captura: '+text(stamp)));
 if(tab==='jugadors-parcial'||tab==='actes-parcials')panel.append(el('p','zok-rfep-note','Cobertura parcial: fitxes i actes oficials encara no validats.'));
 if(tab==='directe')panel.append(el('p','zok-rfep-note','Instantània històrica: no representa els partits en joc ara.'));
 const wrap=el('div','zok-rfep-table-wrap'),table=el('table','zok-rfep-table'),thead=el('thead'),tr=el('tr');
 for(const label of headers[tab]){const th=el('th','',label);th.scope='col';tr.append(th)}thead.append(tr);table.append(thead);
 const body=el('tbody');for(const row of rows.slice(0,200)){const tr=el('tr');for(const cell of row)tr.append(el('td','',cell));body.append(tr)}table.append(body);wrap.append(table);panel.append(wrap);
 if(rows.length>200)panel.append(el('p','zok-rfep-note','Mostrant els primers 200 registres de la captura.'));
}
function show(next){
 mode=next;
 if(!allowed()||mode!=='esp'){main?.classList.remove('zok-rfep-active');document.body?.classList.remove('zok-rfep-preview-active');panel?.remove();panel=null;return}
 main=document.querySelector('main.app');if(!main)return;
 if(!panel){panel=el('section','section zok-rfep-preview');main.append(panel)}
 main.classList.add('zok-rfep-active');document.body.classList.add('zok-rfep-preview-active');render();load(tab);
}
window.ZonaOKRFEPPreview={show};
if(typeof module!=='undefined'&&module.exports)module.exports={validate,rowsFor,score};
})();
