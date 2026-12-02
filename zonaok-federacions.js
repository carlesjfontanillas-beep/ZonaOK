/* ZonaOK · selector experimental de federació, exclusiu del mode admin local.
   No modifica imports, preferències esportives ni filtratge de dades FECAPA. */
(()=>{
'use strict';
const KEY='ZONAOK_FEDERACIO_ADMIN_V1',choices=[['all','Totes','Totes les federacions'],['cat','CAT','FECAPA · Hoquei català'],['esp','ESP','RFEP · Hoquei estatal (prova)']];
const valid=v=>choices.some(c=>c[0]===v);
const allowed=()=>window.ZonaOKAdminDevice?.allowed()===true;
function read(){try{const v=localStorage.getItem(KEY);return valid(v)?v:'all'}catch{return 'all'}}
let current=read(),bar=null,note=null,mast=null;
function update(){
 if(!bar||!note)return;
 for(const b of bar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.federation===current));
 note.hidden=current!=='all';
 window.ZonaOKRFEPPreview?.show(current);
}
function select(v){
 if(!allowed()||!valid(v))return;
 current=v;try{localStorage.setItem(KEY,v)}catch{}
 update();
}
function sync(){
 const main=document.querySelector('main.app');mast=main?.querySelector(':scope > .mast');
 const actions=mast?.querySelector('.zok-header-actions');
 if(!allowed()){
  window.ZonaOKRFEPPreview?.show('cat');bar?.remove();note?.remove();bar=null;note=null;mast?.classList.remove('zok-fed-preview');return;
 }
 if(!actions||!main)return;
 if(!bar){
  current=read();
  bar=document.createElement('div');bar.className='zok-fed-switch';bar.setAttribute('role','group');bar.setAttribute('aria-label','Federació · mode de proves administrador');
  for(const [v,label,title] of choices){
   const b=document.createElement('button');b.type='button';b.dataset.federation=v;b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.addEventListener('click',()=>select(v));bar.append(b);
  }
  actions.prepend(bar);mast.classList.add('zok-fed-preview');
  note=document.createElement('p');note.className='zok-fed-preview-note';note.setAttribute('role','status');note.textContent='Totes · De moment només dades FECAPA. La combinació amb RFEP està en preparació.';
  mast.after(note);
 }
 update();
}
function setup(){sync();new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['class']});window.addEventListener('pageshow',sync);window.addEventListener('storage',e=>{if(e.key===KEY){current=read();update()}else sync()})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
