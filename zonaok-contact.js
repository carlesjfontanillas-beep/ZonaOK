/* ZonaOK: one-way private feedback. All reads and management are server-authorized. */
(()=>{
'use strict';
const API='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/contact';
const keyName='zonaok.training.publisher.v1',schema='zonaok-contact-v1';
const make=(tag,label,cls)=>{const n=document.createElement(tag);if(label!=null)n.textContent=label;if(cls)n.className=cls;return n};
const button=(label,fn,cls)=>{const b=make('button',label,cls);b.type='button';b.onclick=fn;return b};
let unread=0,admin=false,checkedKey='',refreshing=null,dialog=null,instance=0,view='form',offset=0;
const key=()=>{try{const k=localStorage.getItem(keyName)||'';return /^[A-Za-z0-9_-]{43}$/.test(k)?k:''}catch{return ''}};
function setCount(n,ok,k){
 const next=ok&&Number.isInteger(n)&&n>=0?n:0;
 const changed=next!==unread||admin!==ok;unread=next;admin=ok;checkedKey=ok?k:'';
 if(changed)window.dispatchEvent(new Event('zonaok:contact-count'));
}
async function request(payload,token=''){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const r=await fetch(API,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(payload)});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.schema!==schema){const e=new Error(d.error==='rate_limited'?'Has enviat diversos missatges. Torna-ho a provar més tard.':d.error==='invalid_fields'?'Revisa el nom, el telèfon i el missatge.':d.error==='permission'?'Aquest dispositiu no té accés a la bústia.':'No s’ha pogut confirmar l’operació. Torna-ho a provar.');e.code=d.error;throw e;}return d;
 }finally{clearTimeout(timer)}
}
function refresh(){
 const k=key();if(!k){setCount(0,false,'');return Promise.resolve(false)}
 if(refreshing)return refreshing;
 refreshing=(async()=>{try{const d=await request({action:'count'},k);if(k!==key())return false;setCount(d.unread,true,k);return true;}catch(e){if(k===key()&&e.code==='permission')setCount(0,false,'');return false}finally{refreshing=null;}})();return refreshing;
}
function ensure(){
 if(dialog)return;
 dialog=make('dialog',null,'zok-contact-dialog');dialog.setAttribute('aria-labelledby','zok-contact-title');
 dialog.addEventListener('close',()=>{instance++;dialog.replaceChildren();checkedKey=admin?key():'';});
 document.body.append(dialog);
}
function heading(title){
 dialog.replaceChildren();const head=make('header',null,'zok-contact-head'),h=make('h2',title);h.id='zok-contact-title';
 const close=button('←',()=>dialog.close(),'zok-contact-back');close.title='Torna enrere';close.setAttribute('aria-label','Torna enrere');
 head.append(h,close);dialog.append(head);
}
function tabs(){
 if(!admin||checkedKey!==key())return;
 const nav=make('div',null,'zok-contact-tabs');
 const form=button('Envia un missatge',()=>{view='form';renderForm();});
 const inbox=button('Bústia privada'+(unread?' ('+unread+')':''),()=>{view='inbox';offset=0;renderInbox();});
 form.setAttribute('aria-pressed',String(view==='form'));inbox.setAttribute('aria-pressed',String(view==='inbox'));
 nav.append(form,inbox);dialog.append(nav);
}
function field(form,label,type,name,max,placeholder){
 const wrap=make('label',label,'zok-contact-field'),input=make(type==='textarea'?'textarea':'input');
 if(type!=='textarea')input.type=type;
 input.name=name;input.required=true;input.maxLength=max;input.placeholder=placeholder;
 if(name==='name'){input.autocomplete='name';input.minLength=2;}
 if(name==='phone'){input.autocomplete='tel';input.inputMode='tel';}
 if(name==='message'){input.rows=5;input.minLength=3;}
 wrap.append(input);form.append(wrap);return input;
}
function renderForm(){
 const generation=++instance;heading('Contacte');tabs();
 const form=make('form',null,'zok-contact-form'),name=field(form,'Nom','text','name',100,'Nom i cognoms'),phone=field(form,'Telèfon','tel','phone',32,'Telèfon de contacte'),message=field(form,'Missatge','textarea','message',2000,'Suggeriment o dubte…');
 const trap=make('input');trap.name='website';trap.tabIndex=-1;trap.autocomplete='off';trap.hidden=true;form.append(trap);
 const info=make('p','El teu nom, telèfon i missatge s’enviaran només a l’administrador de ZonaOK per respondre’t. No són públics. Evita incloure dades de tercers. Es conservaran a la bústia privada fins que l’administrador els elimini.','zok-contact-privacy');
 const feedback=make('p',null,'zok-contact-status');feedback.setAttribute('role','status');
 const send=make('button','Envia missatge','zok-contact-send');send.type='submit';form.append(info,send,feedback);dialog.append(form);
 let last='',id='';
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(send.disabled)return;
  const value={name:name.value.trim(),phone:phone.value.trim(),message:message.value.trim(),website:trap.value};
  const digits=value.phone.replace(/\D/g,'').length;
  if(value.name.length<2||digits<7||digits>15||!/^\+?[0-9 ()-]+$/.test(value.phone)||value.message.length<3){feedback.textContent='Revisa el nom, el telèfon i el missatge.';return;}
  const snapshot=JSON.stringify(value);if(snapshot!==last){id=crypto.randomUUID();last=snapshot;}
  send.disabled=true;feedback.textContent='Enviant…';
  try{const res=await request({action:'send',id,...value});if(!res.confirmed||res.id!==id)throw Error('No s’ha pogut confirmar l’enviament.');
   if(generation!==instance||!dialog.open)return;
   form.replaceChildren(make('p','Missatge enviat. Gràcies per ajudar-nos a millorar ZonaOK!','zok-contact-success'),button('Torna enrere',()=>dialog.close(),'zok-contact-send'));refresh();
  }catch(e){if(generation===instance&&dialog.open)feedback.textContent=e.name==='AbortError'?'No s’ha pogut confirmar l’enviament. Torna-ho a provar.':e.message||'No s’ha pogut enviar el missatge.';}
  finally{send.disabled=false;}
 });
 // Add the authorized admin tab if verification completed while opening; don't erase a draft.
 if(!admin&&key()){refresh().then(ok=>{if(ok&&generation===instance&&dialog.open&&!dialog.querySelector('.zok-contact-tabs')){const old=dialog.firstElementChild;tabs();const nav=dialog.querySelector('.zok-contact-tabs');if(nav)old.after(nav);}});}
}
async function renderInbox(){
 const generation=++instance;heading('Contacte');tabs();
 const status=make('p','Carregant la bústia…','zok-contact-status');status.setAttribute('role','status');dialog.append(status);
 const k=key();if(!k){setCount(0,false,'');status.textContent='Aquest dispositiu no té el permís de publicació de l’administrador.';return;}
 try{
  const d=await request({action:'list',offset},k);
  if(generation!==instance||!dialog.open||key()!==k)return;
  setCount(d.unread,true,k);status.textContent=d.total?d.total+' missatges · '+d.unread+' pendents de llegir':'Encara no hi ha cap missatge.';
  const nav=dialog.querySelector('.zok-contact-tabs');if(nav){nav.remove();tabs();dialog.firstElementChild.after(dialog.querySelector('.zok-contact-tabs'));}
  for(const row of d.rows||[]){
   const card=make('article',null,'zok-contact-item');if(!row.read)card.classList.add('zok-contact-unread');
   const head=make('div',null,'zok-contact-item-head');head.append(make('strong',row.name),make('time',new Date(row.created).toLocaleString('ca-ES',{dateStyle:'short',timeStyle:'short'})));
   const phone=make('p',row.phone,'zok-contact-phone'),msg=make('p',row.message,'zok-contact-message'),actions=make('div',null,'zok-contact-actions');
   const perform=async(action,b)=>{if(action==='delete'&&!confirm('Eliminar definitivament aquest missatge privat?'))return;b.disabled=true;
    try{const res=await request({action,id:row.id},k);if(!res.confirmed)throw Error('No s’ha confirmat.');if(generation!==instance||key()!==k)return;setCount(res.unread,true,k);if(action==='delete'&&d.rows.length===1&&offset)offset=Math.max(0,offset-50);renderInbox();}
    catch(e){if(generation===instance){status.textContent=e.message;b.disabled=false;}}};
   if(!row.read){const b=button('Marca com llegit',()=>perform('read',b));actions.append(b);}
   const del=button('Elimina',()=>perform('delete',del));actions.append(del);card.append(head,phone,msg,actions);dialog.append(card);
  }
  const pager=make('div',null,'zok-contact-actions');
  if(offset>0)pager.append(button('Anterior',()=>{offset=Math.max(0,offset-50);renderInbox();}));
  if(offset+50<d.total)pager.append(button('Més missatges',()=>{offset+=50;renderInbox();}));
  if(pager.childNodes.length)dialog.append(pager);
 }catch(e){if(generation===instance){if(e.code==='permission')setCount(0,false,'');status.textContent=e.message;status.append(button('Torna-ho a provar',renderInbox));}}
}
function open(){
 ensure();view=admin&&checkedKey===key()?'inbox':'form';offset=0;
 // Connect the dialog before asynchronous callbacks try to paint it.
 heading('Contacte');if(!dialog.open&&!window.ZonaOKAppDialogs?.open(dialog))dialog.showModal();
 if(view==='inbox')renderInbox();else renderForm();
}
window.ZonaOKContact={open,refresh,count:()=>key()===checkedKey?unread:0};
window.addEventListener('pageshow',refresh);window.addEventListener('focus',refresh);
window.addEventListener('storage',e=>{if(e.key===keyName){setCount(0,false,'');if(dialog?.open&&view==='inbox'){view='form';renderForm();}refresh();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
window.addEventListener('zonaok:profile-menu-built',refresh);
setInterval(()=>{if(!document.hidden&&key())refresh()},90000);
refresh();
})();
