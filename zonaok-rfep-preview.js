/* Vista RFEP experimental, local al dispositiu. Cap dada RFEP es publica ni s'envia. */
(()=>{
'use strict';
const KEY='ZONAOK_RFEP_PREVIEW_SESSION_V1',allowed=()=>window.ZonaOKAdminDevice?.allowed()===true;
const kinds=['agenda','resultats','directe','clubs','classificacions','jugadors-parcial','actes-parcials','diagnostic-reconciliacio'];
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'||typeof x==='number'?String(x):'—';
const arr=x=>Array.isArray(x)?x:[];
const labels={agenda:'Agenda',resultats:'Resultats',directe:'En directe',clubs:'Clubs',classificacions:'Classificacions','jugadors-parcial':'Jugadors','actes-parcials':'Actes'};
const headers={agenda:['Data / hora','Partit','Resultat'],resultats:['Data / hora','Partit','Resultat'],directe:['Data / hora','Partit','Resultat'],clubs:['Equip','Sigla'],classificacions:['Pos.','Equip','Pts','PJ'],'jugadors-parcial':['Jugador / equip','Gols','PJ'],'actes-parcials':['ID partit','Files del resum']};
function validate(kind,p){
 if(!kinds.includes(kind)||!obj(p)||p.source!=='RFEP')throw Error('Fitxer no identificat com a RFEP');
 if(kind==='diagnostic-reconciliacio'){if(!Number.isInteger(p.agendaRows)||!Number.isInteger(p.teams))throw Error('Diagnòstic no vàlid');return p}
 if(kind==='classificacions'){if(!obj(p.competitions)||p.schema!=='zonaok-classificacions-v2')throw Error('Classificacions no vàlides');return p}
 if(!Array.isArray(p.rows)||p.rows.length>30000||p.rows.some(r=>!obj(r)))throw Error('Files no vàlides');
 return p;
}
function parseFile(name,body){
 const kind=String(name).match(/^rfep-(.+)\.json$/)?.[1];if(!kinds.includes(kind))return null;
 return [kind,validate(kind,JSON.parse(body))];
}
function read(){
 const out={};try{const p=JSON.parse(sessionStorage.getItem(KEY)||'{}');for(const k of kinds)if(p[k])out[k]=validate(k,p[k])}catch{}return out;
}
let data={},loaded=false,panel=null,main=null,mode='cat',tab='agenda',message='';
function el(tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n}
function button(label,fn){const b=el('button','zok-rfep-control',label);b.type='button';b.addEventListener('click',fn);return b}
function score(r){return Number.isInteger(r.homeScore)&&Number.isInteger(r.awayScore)?r.homeScore+' : '+r.awayScore:'— : —'}
function rowsFor(kind,p){
 if(kind==='classificacions')return Object.values(p.competitions).flatMap(g=>arr(g.standings).map(r=>[text(r.pos??r.position),text(r.team)+' · '+text(g.name),text(r.stats?.PTS??r.points),text(r.stats?.PJ??r.played)]));
 return arr(p.rows).map(r=>{
  if(['agenda','resultats','directe'].includes(kind))return [text(r.iso)+' '+text(r.time),text(r.home)+' – '+text(r.away),score(r)];
  if(kind==='clubs')return [text(r.team),text(r.shortTeam)];
  if(kind==='jugadors-parcial')return [text(r.name)+' · '+text(r.teamName),text(r.sports?.goals),text(r.sports?.played)];
  return [text(r.matchId),String(arr(r.summary?.rows).length)];
 });
}
function clear(){
 if(!allowed())return;data={};try{sessionStorage.removeItem(KEY)}catch{}message='Captures locals eliminades.';render();
}
async function loadFiles(fileList){
 if(!allowed())return;
 const next={...data},errors=[];let count=0;
 for(const f of fileList){try{if(f.size>10000000)throw Error('Fitxer massa gran');const parsed=parseFile(f.name,await f.text());if(parsed){next[parsed[0]]=parsed[1];count++}}catch(e){errors.push(f.name+': '+e.message)}}
 if(!allowed()||mode!=='esp')return;
 if(count){data=next;try{sessionStorage.setItem(KEY,JSON.stringify(next));message=count+' fitxers RFEP carregats en aquesta sessió.'}catch{message=count+' fitxers carregats en memòria; el navegador no els ha pogut conservar en canviar de pàgina.'}}
 else message='No s’ha carregat cap fitxer RFEP reconegut.';
 if(errors.length)message+=' '+errors.join(' · ');render();
}
function render(){
 if(!panel||!allowed()||mode!=='esp')return;
 panel.replaceChildren();
 panel.append(el('div','overline','RFEP · PROVA ADMINISTRADOR'),el('h2','zok-rfep-title','Hoquei estatal'));
 panel.append(el('p','zok-rfep-note','Captures de proves, no dades en directe. Les dades FECAPA i els favorits habituals no es modifiquen.'));
 const controls=el('div','zok-rfep-actions'),picker=el('input');picker.type='file';picker.multiple=true;picker.accept='.json,application/json';picker.setAttribute('aria-label','Carregar fitxers JSON RFEP extrets dels artefactes');picker.addEventListener('change',()=>loadFiles([...picker.files]));
 const link=el('a','zok-rfep-control','Captures RFEP');link.href='https://github.com/carlesjfontanillas-beep/ZonaOK/actions/runs/46949043032';link.target='_blank';link.rel='noopener';
 const cls=el('a','zok-rfep-control','Captura classificacions');cls.href='https://github.com/carlesjfontanillas-beep/ZonaOK/actions/runs/46932750170';cls.target='_blank';cls.rel='noopener';
 controls.append(link,cls,button('Carregar JSON',()=>picker.click()),button('Esborrar captures',clear));picker.hidden=true;controls.append(picker);panel.append(controls);
 if(message)panel.append(el('p','zok-rfep-note',message));
 const nav=el('div','zok-rfep-tabs');for(const [k,l] of Object.entries(labels)){const b=button(l,()=>{tab=k;render()});b.setAttribute('aria-pressed',String(tab===k));nav.append(b)}panel.append(nav);
 const p=data[tab];
 if(!p){panel.append(el('p','zok-rfep-note','Encara no hi ha dades RFEP carregades per a '+labels[tab]+'. Descomprimeix l’artefacte de GitHub i selecciona els JSON.'));return}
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
 if(!loaded){data=read();loaded=true}
 if(!panel){panel=el('section','section zok-rfep-preview');main.append(panel)}
 main.classList.add('zok-rfep-active');document.body.classList.add('zok-rfep-preview-active');render();
}
window.ZonaOKRFEPPreview={show};
if(typeof module!=='undefined'&&module.exports)module.exports={parseFile,rowsFor,score};
})();
