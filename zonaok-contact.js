/* ZonaOK: private feedback and one device-capability reply per message. */
(()=>{
'use strict';
const API='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/contact';
const keyName='zonaok.training.publisher.v1',schema='zonaok-contact-v1';
// Intentionally NOT in the cross-device sync allowlist. Only opaque IDs,
// receipt secrets and local dates are stored, never contact details or replies.
const receiptKey='zok.contact.receipts.v1',receiptLimit=40,uuidRe=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i,secretRe=/^[a-f0-9]{64}$/;
const make=(tag,label,cls)=>{const n=document.createElement(tag);if(label!=null)n.textContent=label;if(cls)n.className=cls;return n};
const button=(label,fn,cls)=>{const b=make('button',label,cls);b.type='button';b.onclick=fn;return b};
let unread=0,replyUnread=0,admin=false,checkedKey='',refreshing=null,repliesRefreshing=null,repliesVersion=0,dialog=null,instance=0,view='form',offset=0;
function receipts(){
 try{const a=JSON.parse(localStorage.getItem(receiptKey)||'[]');if(!Array.isArray(a))return [];const seen=new Set();return a.filter(x=>x&&typeof x.id==='string'&&uuidRe.test(x.id)&&typeof x.secret==='string'&&secretRe.test(x.secret)&&Number.isFinite(x.created)&&!seen.has(x.id)&&seen.add(x.id)).slice(0,receiptLimit)}catch{return []}
}
function saveReceipts(a){localStorage.setItem(receiptKey,JSON.stringify(a));}
function reserveReceipt(id){
 const a=receipts(),prior=a.find(x=>x.id===id);if(prior)return prior;
 if(a.length>=receiptLimit)throw Error('Tens '+receiptLimit+' seguiments de missatges. Retira’n un des de Respostes abans d’enviar-ne un de nou.');
 const secret=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const r={id,secret,created:Date.now()};saveReceipts([r,...a]);
 if(!receipts().some(x=>x.id===id&&x.secret===secret))throw Error('No s’ha pogut guardar l’accés privat a la resposta.');return r;
}
async function receiptHash(r){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('ZonaOK contact receipt v1:'+r.id+':'+r.secret));
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function setReplyCount(n){if(n!==replyUnread){replyUnread=n;window.dispatchEvent(new Event('zonaok:contact-count'));}}
const showTime=t=>new Date(t).toLocaleString('ca-ES',{dateStyle:'short',timeStyle:'short'});
function safeSMS(value){const s=String(value||'').trim();if(!/^\+?[0-9 ()-]+$/.test(s)||s.length>32)return null;const digits=s.replace(/\D/g,'');return digits.length>=7&&digits.length<=15?'sms:'+(s.startsWith('+')?'+':'')+digits:null;}
const key=()=>{try{const k=localStorage.getItem(keyName)||'';return /^[A-Za-z0-9_-]{43}$/.test(k)&&!k.startsWith('zd1_')?k:''}catch{return ''}};
function setCount(n,ok,k){
 const next=ok&&Number.isInteger(n)&&n>=0?n:0;
 const changed=next!==unread||admin!==ok;unread=next;admin=ok;checkedKey=ok?k:'';
 if(changed)window.dispatchEvent(new Event('zonaok:contact-count'));
}
async function request(payload,token=''){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const r=await fetch(API,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(payload)});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.schema!==schema){const e=new Error(d.error==='rate_limited'?(payload.action==='send'?'Has enviat diversos missatges. Torna-ho a provar més tard.':'Massa consultes en poc temps. Torna-ho a provar més tard.'):d.error==='invalid_fields'?'Revisa el nom, el telèfon i el missatge.':d.error==='permission'?'Aquest dispositiu no té accés a aquesta informació.':d.error==='conflict'?'Ja s’ha registrat una altra operació per a aquest missatge. Actualitza la pantalla.':d.error==='no_receipt'?'Aquest missatge antic no pot rebre una resposta dins de ZonaOK.':'No s’ha pogut confirmar l’operació. Torna-ho a provar.');e.code=d.error;throw e;}return d;
 }finally{clearTimeout(timer)}
}
function refreshReplies(force=false){
 const a=receipts(),signature=JSON.stringify(a.map(({id,secret})=>[id,secret]));
 if(!a.length){repliesVersion++;repliesRefreshing=null;setReplyCount(0);return Promise.resolve([])}
 if(!force&&repliesRefreshing?.signature===signature)return repliesRefreshing.promise;
 const sequence=++repliesVersion,requested=new Map(a.map(r=>[r.id,r.secret]));
 const promise=(async()=>{try{const d=await request({action:'my-replies',receipts:a.map(({id,secret})=>({id,secret}))});
  const current=new Map(receipts().map(x=>[x.id,x.secret]));
  const rows=(Array.isArray(d.rows)?d.rows:[]).filter(row=>requested.has(row?.id)&&current.get(row.id)===requested.get(row.id));
  if(sequence===repliesVersion&&JSON.stringify(receipts().map(({id,secret})=>[id,secret]))===signature)setReplyCount(rows.filter(row=>row.replyId&&!row.read).length);
  return rows;
 }finally{if(sequence===repliesVersion)repliesRefreshing=null}})();
 repliesRefreshing={signature,promise};return promise;
}
function refresh(){
 const old=replyUnread;void refreshReplies().then(()=>{if(old!==replyUnread&&dialog?.open){if(view==='replies')renderReplies();else retabs();}}).catch(()=>{});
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
 const nav=make('div',null,'zok-contact-tabs');
 const form=button('Envia un missatge',()=>{view='form';renderForm();});
 const replies=button('Respostes'+(replyUnread?' ('+replyUnread+')':''),()=>{view='replies';renderReplies();});
 form.setAttribute('aria-pressed',String(view==='form'));replies.setAttribute('aria-pressed',String(view==='replies'));
 nav.append(form,replies);
 if(admin&&checkedKey===key()){const inbox=button('Bústia privada'+(unread?' ('+unread+')':''),()=>{view='inbox';offset=0;renderInbox();});inbox.setAttribute('aria-pressed',String(view==='inbox'));nav.append(inbox);}
 dialog.append(nav);
}
function retabs(){const old=dialog.querySelector('.zok-contact-tabs');if(old)old.remove();tabs();dialog.firstElementChild.after(dialog.querySelector('.zok-contact-tabs'));}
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
 const info=make('p','El teu nom, telèfon i missatge s’enviaran només a l’administrador de ZonaOK per respondre’t. No són públics. Evita incloure dades de tercers. Es conservaran a la bústia privada fins que l’administrador els elimini. Si et respon, podràs llegir-ho a Respostes només en aquest dispositiu i navegador. Si n’esborres les dades, perdràs l’accés. El telèfon no verifica la teva identitat.','zok-contact-privacy');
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
  try{const cap=reserveReceipt(id),hash=await receiptHash(cap);const res=await request({action:'send',id,...value,receiptHash:hash});if(!res.confirmed||res.id!==id||res.receipt!==true)throw Error('No s’ha pogut confirmar l’enviament i l’accés a la resposta.');
   if(generation!==instance||!dialog.open)return;
   form.replaceChildren(make('p','Missatge enviat. Si reps una resposta, la trobaràs a Respostes des d’aquest dispositiu.','zok-contact-success'),button('Veure respostes',()=>{view='replies';renderReplies();},'zok-contact-send'),button('Torna enrere',()=>dialog.close()));refresh();
  }catch(e){if(generation===instance&&dialog.open)feedback.textContent=e.name==='AbortError'?'No s’ha pogut confirmar l’enviament. Torna-ho a provar.':e.message||'No s’ha pogut enviar el missatge.';}
  finally{send.disabled=false;}
 });
 // Add the authorized admin tab if verification completed while opening; don't erase a draft.
 if(!admin&&key()){refresh().then(ok=>{if(ok&&generation===instance&&dialog.open)retabs();});}
}
async function renderInbox(){
 const generation=++instance;heading('Contacte');tabs();
 const status=make('p','Carregant la bústia…','zok-contact-status');status.setAttribute('role','status');dialog.append(status);
 const k=key();if(!k){setCount(0,false,'');status.textContent='Aquest dispositiu no té el permís de publicació de l’administrador.';return;}
 try{
  const d=await request({action:'list',offset},k);
  if(generation!==instance||!dialog.open||key()!==k)return;
  setCount(d.unread,true,k);status.textContent=d.total?d.total+' missatges · '+d.unread+' pendents de llegir':'Encara no hi ha cap missatge.';
  retabs();
  for(const row of d.rows||[]){
   const card=make('article',null,'zok-contact-item');if(!row.read)card.classList.add('zok-contact-unread');
   const head=make('div',null,'zok-contact-item-head');head.append(make('strong',row.name),make('time',showTime(row.created)));
   const phone=make('p',row.phone,'zok-contact-phone'),msg=make('p',row.message,'zok-contact-message'),actions=make('div',null,'zok-contact-actions');
   const perform=async(action,b)=>{if(action==='delete'&&!confirm(row.replyId?'Eliminar definitivament aquest missatge privat? La resposta també desapareixerà per a la persona que l’ha enviat.':'Eliminar definitivament aquest missatge privat?'))return;b.disabled=true;
    try{const res=await request({action,id:row.id},k);if(!res.confirmed)throw Error('No s’ha confirmat.');if(generation!==instance||key()!==k)return;setCount(res.unread,true,k);if(action==='delete'&&d.rows.length===1&&offset)offset=Math.max(0,offset-50);renderInbox();}
    catch(e){if(generation===instance){status.textContent=e.message;b.disabled=false;}}};
   if(!row.read){const b=button('Marca com llegit',()=>perform('read',b));actions.append(b);}
   const del=button('Elimina',()=>perform('delete',del));card.append(head,phone,msg);
   if(row.replyId){const sent=make('div',null,'zok-contact-reply');sent.append(make('strong','Resposta enviada · '+showTime(row.repliedAt)),make('p',row.reply,'zok-contact-message'));card.append(sent);}
   else if(row.canReply){const respond=button('Respondre',()=>openReply(card,row,respond,generation,k),'zok-contact-reply-btn');actions.append(respond);}
   else{
    const sms=safeSMS(row.phone);
    if(sms){const link=make('a','Respondre per SMS','zok-contact-sms');link.href=sms;actions.append(link);}
    card.append(make('p','Missatge antic sense accés a respostes dins de ZonaOK. Pots obrir un SMS al telèfon facilitat i enviar-lo manualment.','zok-contact-privacy'));
   }
   actions.append(del);card.append(actions);dialog.append(card);
  }
  const pager=make('div',null,'zok-contact-actions');
  if(offset>0)pager.append(button('Anterior',()=>{offset=Math.max(0,offset-50);renderInbox();}));
  if(offset+50<d.total)pager.append(button('Més missatges',()=>{offset+=50;renderInbox();}));
  if(pager.childNodes.length)dialog.append(pager);
 }catch(e){if(generation===instance){if(e.code==='permission')setCount(0,false,'');status.textContent=e.message;status.append(button('Torna-ho a provar',renderInbox));}}
}
function openReply(card,row,source,generation,k){
 if(card.querySelector('.zok-contact-reply-form'))return;
 source.disabled=true;const form=make('form',null,'zok-contact-form zok-contact-reply-form');
 const input=field(form,'Resposta privada','textarea','reply',2000,'Escriu la resposta…');
 const note=make('p','La resposta només la pot llegir el dispositiu que va enviar el missatge. Un cop enviada no es pot editar.','zok-contact-privacy');
 const feedback=make('p',null,'zok-contact-status');feedback.setAttribute('role','status');
 const buttons=make('div',null,'zok-contact-actions'),send=make('button','Envia la resposta','zok-contact-reply-btn');send.type='submit';
 const cancel=button('Cancel·la',()=>{form.remove();source.disabled=false;source.focus();});
 buttons.append(cancel,send);form.append(note,buttons,feedback);card.append(form);input.focus();
 let last='',replyId='';
 form.addEventListener('submit',async e=>{e.preventDefault();if(send.disabled||key()!==k)return;const message=input.value.trim();
  if(message.length<3||message.length>2000){feedback.textContent='Escriu una resposta de 3 a 2.000 caràcters.';return;}
  if(last!==message){last=message;replyId=crypto.randomUUID();}
  send.disabled=cancel.disabled=input.disabled=true;feedback.textContent='Enviant…';
  try{const res=await request({action:'reply',id:row.id,replyId,message},k);if(!res.confirmed||res.id!==row.id||res.replyId!==replyId)throw Error('No s’ha pogut confirmar la resposta.');
   if(generation===instance&&dialog.open&&key()===k)renderInbox();
  }catch(e){if(generation===instance&&dialog.open&&key()===k){feedback.textContent=e.message;send.disabled=cancel.disabled=input.disabled=false;}}
 });
}
async function renderReplies(force=false){
 const generation=++instance;heading('Contacte');tabs();
 const note=make('p','Les respostes són privades i només es poden consultar des d’aquest dispositiu i navegador. Si n’esborres les dades o retires un seguiment, en perdràs l’accés.','zok-contact-privacy');
 const status=make('p','Carregant respostes…','zok-contact-status');status.setAttribute('role','status');dialog.append(note,status);
 const a=receipts();if(!a.length){setReplyCount(0);status.textContent='Encara no tens missatges amb seguiment en aquest dispositiu.';return;}
 try{
  const rows=await refreshReplies(force);if(generation!==instance||!dialog.open)return;retabs();
  const byId=new Map(rows.map(x=>[x.id,x]));status.textContent=replyUnread?replyUnread+' respostes pendents de llegir':'Respostes i missatges pendents';
  for(const cap of receipts()){
   const row=byId.get(cap.id),has=!!row?.replyId;
   const card=make('article',null,'zok-contact-item');if(has&&!row.read)card.classList.add('zok-contact-unread');
   const head=make('div',null,'zok-contact-item-head');head.append(make('strong','Missatge del '+showTime(cap.created)));card.append(head);
   if(has){card.append(make('p','Resposta de ZonaOK · '+showTime(row.repliedAt),'zok-contact-privacy'),make('p',row.message,'zok-contact-message'));}
   else card.append(make('p',row?'Pendent de resposta':'El missatge no està disponible o encara no s’ha confirmat.','zok-contact-status'));
   const actions=make('div',null,'zok-contact-actions');
   if(has&&!row.read){const mark=button('Marca com llegida',async()=>{mark.disabled=true;try{const r=await request({action:'reply-read',id:cap.id,secret:cap.secret,replyId:row.replyId});if(!r.confirmed)throw Error('No s’ha pogut confirmar.');if(generation===instance&&dialog.open)renderReplies(true);}catch(e){if(generation===instance){status.textContent=e.message;mark.disabled=false;}}});actions.append(mark);}
   const remove=button('Retira el seguiment',()=>{if(!confirm('Perdràs l’accés a aquesta resposta en aquest dispositiu. No s’eliminarà el missatge de la bústia de ZonaOK. Continuar?'))return;
    try{saveReceipts(receipts().filter(x=>x.id!==cap.id));renderReplies(true);}catch(e){status.textContent='No s’ha pogut retirar el seguiment.';}});actions.append(remove);card.append(actions);dialog.append(card);
  }
 }catch(e){if(generation===instance){status.textContent=e.message;status.append(button('Torna a provar',renderReplies));}}
}
function open(){
 ensure();view=admin&&checkedKey===key()?'inbox':replyUnread?'replies':'form';offset=0;
 // Connect the dialog before asynchronous callbacks try to paint it.
 heading('Contacte');if(!dialog.open&&!window.ZonaOKAppDialogs?.open(dialog))dialog.showModal();
 if(view==='inbox')renderInbox();else if(view==='replies')renderReplies();else renderForm();
}
window.ZonaOKContact={open,refresh,count:()=>((key()===checkedKey?unread:0)+replyUnread),adminCount:()=>key()===checkedKey?unread:0,replyCount:()=>replyUnread};
window.addEventListener('pageshow',refresh);window.addEventListener('focus',refresh);
window.addEventListener('storage',e=>{if(e.key===keyName){setCount(0,false,'');if(dialog?.open&&view==='inbox'){view='form';renderForm();}refresh();}else if(e.key===receiptKey||e.key===null){if(dialog?.open&&view==='replies')renderReplies();else refresh();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
window.addEventListener('zonaok:profile-menu-built',refresh);
setInterval(()=>{if(!document.hidden&&(key()||receipts().length))refresh()},90000);
refresh();
})();
