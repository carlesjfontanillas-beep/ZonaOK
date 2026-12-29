/* Exportació local i privada: cap cita s'envia a cap servidor. */
(function(root){
 'use strict';
 const MIME='text/calendar';
 function isMobileApple(nav){
  return /iPhone|iPad|iPod/.test(nav?.userAgent||'')||(/Macintosh|MacIntel/.test((nav?.userAgent||'')+' '+(nav?.platform||''))&&Number(nav?.maxTouchPoints)>1);
 }
 function shareableFile(data,name,nav,FileClass){
  if(typeof nav?.share!=='function'||typeof FileClass!=='function')return null;
  try{
   const file=new FileClass([data],name,{type:MIME});
   return typeof nav.canShare!=='function'||nav.canShare({files:[file]})?file:null;
  }catch{return null;}
 }
 function ordinaryDownload(data,name){
  const link=root.document.createElement('a'),url=root.URL.createObjectURL(new root.Blob([data],{type:MIME+';charset=utf-8'}));
  link.href=url;link.download=name;root.document.body.append(link);link.click();link.remove();
  root.setTimeout(()=>root.URL.revokeObjectURL(url),60000);
 }
 let panel=null;
 function fallback(data,name,file,notify){
  if(panel?.open)panel.close();
  const dialog=root.document.createElement('dialog');panel=dialog;
  dialog.className='zok-calendar-export-dialog';dialog.setAttribute('aria-label','Afegeix al calendari');
  const el=(tag,text='',cls='')=>{const x=root.document.createElement(tag);x.textContent=text;if(cls)x.className=cls;return x;};
  const head=el('div','','zok-calendar-export-head'),title=el('h2','Calendari'),close=el('button','×');
  close.type='button';close.setAttribute('aria-label','Tanca');close.onclick=()=>dialog.close();head.append(title,close);
  const info=el('p','El calendari és un fitxer .ics. Comparteix-lo o desa-te’l per obrir-lo amb el teu calendari.');
  const desc=el('p','Si no apareix Calendari al menú, pots desar el fitxer a Fitxers o enviar-te’l per correu.');
  const status=el('p','','zok-calendar-export-status');status.setAttribute('role','status');
  const actions=el('div','','zok-calendar-export-actions');
  if(file){
   const share=el('button','Comparteix calendari');share.type='button';
   share.onclick=async()=>{if(share.disabled)return;share.disabled=true;try{await root.navigator.share({files:[file]});dialog.close();}catch(e){if(e?.name!=='AbortError')status.textContent='No s’ha pogut obrir el menú de compartir. Pots copiar el fitxer.';}finally{share.disabled=false;}};
   actions.append(share);
  }
  // An installed iPhone PWA can fail on blob downloads. Never automatically
  // repeat the failing action; offer a local copy rather than a second popup.
  if(!isMobileApple(root.navigator)){const download=el('button','Descarrega .ics');download.type='button';download.onclick=()=>ordinaryDownload(data,name);actions.append(download);}
  const copy=el('button','Copia el fitxer .ics');copy.type='button';
  const raw=el('textarea');raw.readOnly=true;raw.hidden=true;raw.value=data;raw.setAttribute('aria-label','Contingut del fitxer de calendari');
  copy.onclick=async()=>{
   try{if(!root.navigator.clipboard?.writeText)throw Error('clipboard');await root.navigator.clipboard.writeText(data);status.textContent='Fitxer copiat. Desa el contingut com a '+name+'.';}
   catch{raw.hidden=false;raw.focus();raw.select();status.textContent='Selecciona i copia el contingut del fitxer.';}
  };actions.append(copy);
  dialog.append(head,info,desc,actions,status,raw);
  const cleanup=()=>{dialog.remove();if(panel===dialog)panel=null;};
  dialog.addEventListener('close',cleanup,{once:true});root.document.body.append(dialog);
  if(typeof dialog.showModal==='function')dialog.showModal();else{dialog.setAttribute('open','');close.onclick=cleanup;}
  notify?.('Calendari preparat.');
 }
 // Share must start synchronously inside the actual click, before awaits.
 // Only the file is supplied (no URL/text combination that can fail on iOS).
 async function exportCalendar(data,name,{notify}={}){
  if(typeof data!=='string'||!data.includes('BEGIN:VCALENDAR')||!data.includes('BEGIN:VEVENT'))return 'empty';
  if(!/^[A-Za-z0-9._-]+\.ics$/.test(name))name='ZonaOK-calendari.ics';
  const nav=root.navigator||{},mobile=isMobileApple(nav)||/Android/.test(nav.userAgent||''),file=shareableFile(data,name,nav,root.File);
  if(mobile){
   if(file){try{await nav.share({files:[file]});return 'shared';}catch(e){if(e?.name==='AbortError')return 'cancelled';}}
   fallback(data,name,file,notify);return 'fallback';
  }
  try{ordinaryDownload(data,name);return 'downloaded';}catch{fallback(data,name,file,notify);return 'fallback';}
 }
 if(typeof module==='object'&&module.exports)module.exports={isMobileApple,shareableFile,exportCalendar};
 else root.ZonaOKCalendarExport={export:exportCalendar};
})(typeof window==='object'?window:globalThis);
