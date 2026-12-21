/* Invitacions privades: el fragment no es transmet al servidor. Còpies exclusivament locals. */
((root)=>{
'use strict';
const prefix='#compartir-zok=', storeKey='zonaok.invitacions.privades.v1', schema='zonaok-invitacio-v1', max=4096, limit=500;
const invalid=()=>Error('Aquest enllaç de ZonaOK no és vàlid.');
const str=(v,n)=>{if(typeof v!=='string'||v.length>n||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v))throw invalid();return v.trim();};
const shape=(o,keys)=>{if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!keys.includes(k)))throw invalid();};
const fields=['category','venue','date','time','durationMinutes'];
const team=o=>({name:str(o?.name,120),category:str(o?.category,100),scope:str(o?.scope,2)});
function snapshot(kind,r){
 if(!['friendly','training'].includes(kind))throw invalid();
 const row={category:str(r.category,100),venue:str(r.venue,160),date:str(r.date,10),time:str(r.time,5)};
 if(r.durationMinutes!=null){if(!Number.isInteger(r.durationMinutes)||r.durationMinutes<30||r.durationMinutes>720||r.durationMinutes%30)throw invalid();row.durationMinutes=r.durationMinutes;}
 if(kind==='training'){row.type=str(r.type,60);if(r.allDay===true)row.allDay=true;}
 else{row.home=team(r.home);row.away=team(r.away);}
 return {schema,kind,row};
}
function verify(raw,clean){
 shape(raw,['schema','kind','row']);if(raw.schema!==schema)throw invalid();
 const {kind,row}=raw;
 shape(row,[...fields,...(kind==='friendly'?['home','away']:['type','allDay'])]);
 if(kind==='friendly')for(const s of ['home','away'])shape(row[s],['name','category','scope']);
 if(Object.hasOwn(row,'allDay')&&row.allDay!==true)throw invalid();
 const cleanPacket=snapshot(kind,row);clean(cleanPacket.kind,{...cleanPacket.row,id:'invite-validate'});
 return cleanPacket;
}
function encode(p){return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(p)))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');}
function decode(s,clean){
 if(typeof s!=='string'||s.length>max||!/^[a-zA-Z0-9_-]+$/.test(s)||s.length%4===1)throw invalid();
 return verify(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)))),clean);
}
function landing(location){return new URL('index.html',location.href);}
function link(kind,r,location){const url=landing(location);url.hash=prefix+encode(snapshot(kind,r));if(url.hash.length>max+prefix.length)throw invalid();return url.href;}
function parseLink(value,location,clean){
 if(typeof value!=='string'||value.length>max+512)throw invalid();
 const url=new URL(value.trim()), target=landing(location);
 if(!['https:','http:'].includes(url.protocol)||url.origin!==target.origin||
   ![target.pathname,target.pathname.replace(/index\.html$/,'')].includes(url.pathname)||
   url.username||url.password||!url.hash.startsWith(prefix))throw invalid();
 return decode(url.hash.slice(prefix.length),clean);
}
function read(storage){
 const data=JSON.parse(storage.getItem(storeKey)||'[]');
 if(!Array.isArray(data)||data.length>limit)throw Error('No s’han pogut llegir les invitacions desades.');
 return data;
}
function rows(storage,clean,kind){
 try{return read(storage).filter(x=>x?.packet?.kind===kind&&/^invite-[0-9a-f]{48}$/.test(x.id)).flatMap(x=>{
  try{return [{...clean(kind,{...verify(x.packet,clean).row,id:x.id}),visibility:'private',invitation:true}];}catch{return [];}
 });}catch{return [];}
}
async function add(storage,packet,crypto,clean){
 const checked=verify(packet,clean);
 const sha=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(checked)));
 const id='invite-'+Array.from(new Uint8Array(sha).slice(0,24),x=>x.toString(16).padStart(2,'0')).join('');
 const list=read(storage);if(list.some(x=>x.id===id))return false;
 if(list.length>=limit)throw Error('Has arribat al límit d’invitacions desades.');
 storage.setItem(storeKey,JSON.stringify([...list,{id,packet:checked}]));return true;
}
function remove(storage,id){
 const list=read(storage);storage.setItem(storeKey,JSON.stringify(list.filter(x=>x.id!==id)));
}
function makeUI({win,clean,make,button,pane,paint,durationLabel,trainingLabel}){
 const describe=p=>{
  const r=p.row,d=new Intl.DateTimeFormat('ca-ES',{dateStyle:'long',timeZone:'UTC'}).format(new Date(r.date+'T12:00:00Z'));
  return [
   p.kind==='training'?'Entrenament · '+trainingLabel(r.type):r.home.name+' – '+r.away.name,
   [d,r.time||'Tot el dia',r.durationMinutes&&durationLabel(r.durationMinutes)].filter(Boolean).join(' · '),
   [r.category,r.venue].filter(Boolean).join(' · ')
  ];
 };
 const details=(d,p)=>{const [name,date,venue]=describe(p);d.append(make('strong','',name),make('p','',date));if(venue)d.append(make('p','',venue));};
 const foot=d=>{const box=make('div','zok-friendly-line');box.style.flexWrap='wrap';d.append(box);return box;};
 const notice=(d,message='')=>{const n=make('p','zok-friendly-status',message);n.setAttribute('role','status');d.append(n);return n;};
 const inputBox=(caption,initial,readonly,maxLength)=>{const label=make('label','zok-friendly-field',caption),field=make('input');
   field.type='text';field.maxLength=maxLength;field.readOnly=readonly;field.autocapitalize='none';field.autocomplete='off';field.spellcheck=false;field.value=initial;label.append(field);return {label,field};};
 function share(kind,row){
  const d=pane('Comparteix una còpia privada');
  try{
   const p=verify(snapshot(kind,row),clean),url=link(kind,row,win.location);
   details(d,p);d.append(make('p','','Qualsevol persona amb l’enllaç podrà afegir-ne una còpia privada. No es publicarà, no s’actualitzarà si l’edites i l’enllaç no es pot revocar.'));
   const {label,field}=inputBox('Enllaç d’invitació',url,true,max+512);d.append(label);field.onclick=()=>field.select();
   const action=foot(d),copy=button('Copia l’enllaç','zok-friendly-primary');action.append(copy);const status=notice(d);
   copy.onclick=async()=>{try{await win.navigator.clipboard.writeText(url);status.textContent='Enllaç copiat.';}catch{field.focus();field.select();status.textContent='Copia manualment l’enllaç seleccionat.';}};
   if(typeof win.navigator.share==='function'){
    const send=button('Comparteix al dispositiu');action.append(send);
    send.onclick=async()=>{try{await win.navigator.share({title:'Invitació de ZonaOK',url});}catch(e){if(e.name!=='AbortError')status.textContent='No s’ha pogut obrir el menú de compartir. Pots copiar l’enllaç.';}};
   }
  }catch{notice(d,'No es pot compartir aquesta entrada amb l’enllaç.');}
 }
 function preview(p,fromLink=false){
  const d=pane('Invitació de ZonaOK');details(d,p);
  d.append(make('p','','Això és una còpia compartida, no un partit oficial. Només es desarà en aquesta app o navegador. No es publicarà ni es sincronitzarà amb qui t’ho ha enviat. La veuràs a Totes, a la data indicada.'));
  if(fromLink)d.append(make('p','','Si estàs a Safari i fas servir l’app instal·lada a l’iPhone, també pots enganxar-hi l’enllaç des de + → Importa una invitació.'));
  const actions=foot(d),save=button('Afegeix a ZonaOK','zok-friendly-primary'),status=notice(d);actions.append(save);
  const show=button('Veure a Totes');show.hidden=true;
  show.onclick=()=>{d.close();win.ZonaOKShowInvitationDate(p.row.date);};actions.append(show);
  let accepted=false;
  save.onclick=async()=>{
   if(accepted){d.close();return;}
   save.disabled=true;
   try{
    const added=await add(win.localStorage,p,win.crypto,clean);paint();accepted=true;
    status.textContent=added?'Còpia privada afegida.':'Aquesta còpia ja és en aquest dispositiu.';
    save.textContent='Fet';show.hidden=typeof win.ZonaOKShowInvitationDate!=='function';
   }catch{status.textContent='No s’ha pogut desar la còpia en aquest dispositiu.';}
   finally{save.disabled=false;}
  };
 }
 function paste(){
  const d=pane('Importa una invitació'), form=make('form','zok-friendly-form'), {label,field}=inputBox('Enganxa-hi l’enllaç','',false,max+512);
  const go=make('button','zok-friendly-primary','Previsualitza');go.type='submit';form.append(label,go);d.append(form);const status=notice(d);
  form.onsubmit=e=>{e.preventDefault();try{preview(parseLink(field.value,win.location,clean));}catch{status.textContent='Aquest enllaç d’invitació no és vàlid.';}};
 }
 function handoff(){
  const {hash}=win.location;if(!hash.startsWith(prefix))return false;
  try{const cleanURL=new URL(win.location.href);cleanURL.hash='';win.history.replaceState(win.history.state,'',cleanURL); }catch{}
  try{preview(decode(hash.slice(prefix.length),clean),true);}
  catch{notice(pane('Invitació de ZonaOK'),'Aquest enllaç d’invitació no és vàlid.');}
  return true;
 }
 function menu(kind,row,edit){
  const d=pane(row.invitation?'Còpia privada compartida':kind==='training'?'Opcions de l’entrenament':'Opcions de l’amistós');
  if(row.invitation){
   details(d,snapshot(kind,row));d.append(make('p','','Només en aquest dispositiu. Esborrar-la no afecta qui te l’ha enviat.'));
   const actions=foot(d),del=button('Elimina aquesta còpia'),status=notice(d);actions.append(del);
   del.onclick=()=>{try{remove(win.localStorage,row.id);paint();d.close();}catch{status.textContent='No s’ha pogut eliminar la còpia.';}};
   return;
  }
  const actions=foot(d),editing=button(kind==='training'?'Edita l’entrenament':'Edita partit','zok-friendly-primary');
  editing.onclick=()=>{d.close();void edit();};
  const sharing=button('Comparteix');sharing.onclick=()=>share(kind,row);actions.append(editing,sharing);
  if(kind==='training'){
   const header=d.firstElementChild,heading=header?.querySelector('h2'),close=header?.querySelector('button');
   if(!heading||!close)return;
   header.classList.add('zok-training-options-head');
   actions.className='zok-training-options-actions';
   const glyph=(key)=>{
    const svg=win.document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=win.document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',{close:'M6 6l12 12M18 6L6 18',edit:'M13.5 6.5l4 4M5 19l4.6-.9L19 8.7a2.8 2.8 0 0 0-4-4L5.7 14.1 5 19z',share:'M12 15V3m-4 4 4-4 4 4M7 11H5v10h14V11h-2'}[key]);
    svg.append(path);return svg;
   };
   close.setAttribute('aria-label','Tanca');close.title='Tanca';
   close.replaceChildren(glyph('close'));
   editing.setAttribute('aria-label','Edita l’entrenament');
   editing.replaceChildren(glyph('edit'),make('span','','Edita'));
   sharing.prepend(glyph('share'));
   heading.tabIndex=-1;heading.focus({preventScroll:true});
  }
 }
 return {menu,paste,handoff};
}
const api={prefix,storeKey,snapshot,verify,encode,decode,link,parseLink,rows,add,remove,makeUI};
if(typeof module!=='undefined')module.exports=api;
if(root)root.ZonaOKPrivateInvites=api;
})(typeof window==='undefined'?null:window);
