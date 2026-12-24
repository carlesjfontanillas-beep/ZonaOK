/* Shared display/filter key. This does not alter match identities or disciplinary rules. */
const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const youth=[['ESCOLETA','ESCOLETA',0],['INICIACIO','INICIACIÓ',1],['PREBENJAMI','PREBENJAMÍ',2],['MINIFEM','MINIFEM',3],['BENJAMI','BENJAMÍ',4],['FEM 11','FEM 11',5],['ALEVI','ALEVÍ',6],['FEM 13','FEM 13',7],['INFANTIL','INFANTIL',8],['FEM 15','FEM 15',9],['JUVENIL','JUVENIL',10],['FEM 17','FEM 17',11],['JUNIOR','JÚNIOR',12],['FEM 19','FEM 19',13]];
export function alertCategory(fed,category,competition){
 const c=normalize(category),n=normalize(competition),name=String(category||competition||'').trim().toLocaleUpperCase('ca');
 for(const [k,label,age] of youth){
  const re=new RegExp('(?:^| )'+k+'(?: |$)');
  if(re.test(c)||re.test(n)){
   const tier=/\bPLATA BRONZE\b/.test(n)?'PLATA-BRONZE':/\bOR\b/.test(n)?'OR':/\bPLATA\b/.test(n)?'PLATA':/\bBRONZE\b/.test(n)?'BRONZE':'';
   return {label:label+(tier?' '+tier:''),age,tier:['OR','PLATA','PLATA-BRONZE','BRONZE',''].indexOf(tier)};
  }
 }
 if(/\bMASTER\b/.test(c+' '+n))return {label:'MÀSTER 50',age:26,tier:0};
 if(/\b(VETERANS?|LCV)\b/.test(c+' '+n))return {label:'VETERANS',age:25,tier:0};
 let label=(fed==='HC'&&c==='SENIOR'?String(competition).replace(/\s+GRUP\s+[A-Z0-9]+$/i,''):fed!=='HC'?String(competition||category):name).trim().toLocaleUpperCase('ca');
 if(fed==='HC'){
  const division=normalize(label).match(/^([123]) CATALANA( FEMENINA)?$/);
  if(division)label=division[1]+' CATALANA'+(division[2]||'');
  if(c==='ALTRES COMPETICIONS'&&/^FASES FINALS/.test(n))label='FASE FINAL · '+String(competition).toLocaleUpperCase('ca');
 }
 const normalized=normalize(label);
 const order=/^OK LIGA (MASCULINA|IBERDROLA)$/.test(normalized)?15:/^OK LIGA PLATA/.test(normalized)?16:/^OK LIGA BRONCE/.test(normalized)?17:/^NACIONAL/.test(normalized)?18:/^1 CATALANA/.test(normalized)?19:/^2 CATALANA/.test(normalized)?20:/^3 CATALANA/.test(normalized)?21:22;
 return {label,age:order,tier:0};
}
export function alertCategoryOptions(items){
 const unique=new Map();
 for(const x of items){const k=normalize(x.label);if(k&&!unique.has(k))unique.set(k,x)}
 return [...unique.values()].sort((a,b)=>a.age-b.age||a.tier-b.tier||a.label.localeCompare(b.label,'ca',{numeric:true,sensitivity:'base'})).map(x=>x.label);
}

// iOS renders a native select with only a few options. Use an app-owned, tall
// list for the two Alertes category selectors, preserving their value/change API.
let pickerSerial=0;
export function mountAlertCategoryPicker(select){
 const doc=select.ownerDocument,id='za-cat-picker-'+(++pickerSerial);
 if(!doc.getElementById('za-category-picker-css')){
  const style=doc.createElement('style');style.id='za-category-picker-css';style.textContent=`
html body .zok-alerts-dialog .za-category-control{min-width:0;width:100%;display:block}
html body .zok-alerts-dialog button.za-category-trigger{display:flex!important;align-items:center;justify-content:space-between;gap:7px;box-sizing:border-box;width:100%;min-width:0;height:44px;min-height:44px;padding:7px 10px!important;border:1px solid #7194ad!important;border-radius:9px!important;background:#173d59!important;color:#edf6ff!important;font:400 16px system-ui!important;text-align:left}
.za-category-trigger span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.za-category-trigger::after{content:'';flex:none;border:5px solid transparent;border-top-color:#fbc252;transform:translateY(3px)}
html body dialog.za-category-picker{position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(540px,calc(100vw - 22px));max-width:calc(100vw - 22px);max-height:min(83vh,720px);max-height:min(83dvh,720px);height:auto;padding:7px;background:#102e48;color:#edf6ff;border:1px solid #7194ad;border-radius:12px;overflow:hidden;font:400 16px/1.2 system-ui}
html body dialog.za-category-picker[open]{display:flex;flex-direction:column}
html body dialog.za-category-picker:not([open]){display:none!important}
.za-category-picker::backdrop{background:rgba(1,9,18,.74)}
.za-category-picker .za-category-head{display:flex;justify-content:space-between;align-items:center;gap:7px;flex:none;border-bottom:1px solid #fbc25277;padding:0 3px 4px;color:#fbc252;font-weight:800;font-size:18px}
html body .za-category-picker button.za-category-dismiss{min-width:40px;width:40px;height:40px;min-height:40px;padding:0!important;font-size:22px;border:1px solid #7194ad;border-radius:8px;color:#fbc252;background:#214969}
.za-category-picker .za-category-list{min-height:0;overflow-y:auto;overscroll-behavior:contain}
html body dialog.za-category-picker .za-category-list button{display:flex!important;align-items:center;justify-content:flex-start;gap:7px;width:100%;height:auto!important;min-height:36px!important;box-sizing:border-box;padding:7px 5px!important;border:0!important;border-bottom:1px solid #7194ad40!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;color:#edf6ff!important;font:400 16px/1.15 system-ui!important;text-align:left;white-space:normal;overflow-wrap:normal}
.za-category-list button .za-category-tick{flex:0 0 17px;width:17px;color:#fbc252;font-weight:800}
html body dialog.za-category-picker .za-category-list button[aria-selected=true]{color:#fbc252!important;font-weight:700!important}
html body dialog.za-category-picker .za-category-list button:focus-visible{outline:2px solid #fbc252;outline-offset:-2px}
`;doc.head.append(style);
 }
 const make=(tag,cls,text)=>{const a=doc.createElement(tag);if(cls)a.className=cls;if(text!=null)a.textContent=text;return a};
 const wrap=make('div','za-category-control'),trigger=make('button','za-category-trigger'),label=make('span'),dlg=make('dialog','za-category-picker'),head=make('div','za-category-head'),title=make('span',null,'Categoria'),dismiss=make('button','za-category-dismiss','×'),list=make('div','za-category-list');
 trigger.type=dismiss.type='button';trigger.setAttribute('aria-label','Categoria');trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',id);trigger.setAttribute('aria-expanded','false');trigger.append(label);
 dlg.id=id;dlg.setAttribute('aria-label','Tria la categoria');dismiss.setAttribute('aria-label','Tanca categories');head.append(title,dismiss);list.setAttribute('role','listbox');list.setAttribute('aria-label','Categories');dlg.append(head,list);wrap.append(trigger,dlg);select.replaceWith(wrap);
 const close=()=>{if(dlg.open)dlg.close()};
 function sync(){label.textContent=select.selectedOptions[0]?.textContent||'Categoria: totes';trigger.title=label.textContent;trigger.disabled=select.disabled;if(dlg.open)close()}
 trigger.onclick=()=>{
  list.replaceChildren();let current=null;
  for(const opt of select.options){
   if(opt.disabled)continue;
   const b=make('button'),tick=make('span','za-category-tick',opt.selected?'✓':''),name=make('span',null,opt.textContent);b.type='button';b.setAttribute('role','option');b.setAttribute('aria-selected',String(opt.selected));b.append(tick,name);
   b.onclick=()=>{select.value=opt.value;close();sync();select.dispatchEvent(new Event('change',{bubbles:true}))};list.append(b);if(opt.selected)current=b;
  }
  dlg.showModal();trigger.setAttribute('aria-expanded','true');(current||dismiss).focus({preventScroll:true});if(current)current.scrollIntoView({block:'nearest'});
 };
 dismiss.onclick=close;
 dlg.addEventListener('click',e=>{if(e.target!==dlg)return;const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()});
 dlg.addEventListener('cancel',e=>{e.preventDefault();e.stopPropagation();close()});
 dlg.addEventListener('close',()=>{trigger.setAttribute('aria-expanded','false');if(trigger.isConnected)trigger.focus({preventScroll:true})});
 list.addEventListener('keydown',e=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();const rows=Array.from(list.children),i=rows.indexOf(doc.activeElement),n=e.key==='Home'?0:e.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,i+(e.key==='ArrowDown'?1:-1)));rows[n]?.focus()});
 select.addEventListener('change',sync);sync();return {sync};
}
