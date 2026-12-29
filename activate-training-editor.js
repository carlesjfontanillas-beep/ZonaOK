(async()=>{
 const status=document.getElementById('status'),invite=document.getElementById('invite'),link=document.getElementById('invite-link');
 const form=document.getElementById('activate-form'),field=document.getElementById('activation-key'),activate=document.getElementById('activate');
 const pair=document.getElementById('admin-pair'),pairCode=document.getElementById('pair-code'),pairCopy=document.getElementById('pair-copy'),pairIssue=document.getElementById('pair-issue'),devices=document.getElementById('pair-devices');
 const pairPattern=/^ZOK-[A-Za-z0-9_-]{22}$/;
 const keyName='zonaok.training.publisher.v1',pattern=/^(?:[A-Za-z0-9_-]{43}|z1\.[A-Za-z0-9_-]{43}\.\d{10}\.[A-Za-z0-9_-]{43})$/;
 const approved={'https://carlesjfontanillas-beep.github.io':'/ZonaOK/activate-training-editor.html','https://zonaok.github.io':'/activate-training-editor.html'};
 const inputKey=value=>{
  const input=value.trim();if(pattern.test(input))return input;
  try{const u=new URL(input),key=u.hash.slice(1);return Object.hasOwn(approved,location.origin)&&Object.hasOwn(approved,u.origin)&&approved[u.origin]===u.pathname&&!u.username&&!u.password&&!u.search&&pattern.test(key)?key:'';}catch{return '';}
 };
 const incoming=location.hash.slice(1);if(incoming)history.replaceState(null,'',location.pathname);
 const authority='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/trainings';
 let verifiedKey='',busy=false,pairTimer,canManageDevices=false;
 const pairUrl=authority.replace('/trainings','/admin-device');
 async function request(key,action,url){
  const r=await fetch(url,{signal:AbortSignal.timeout(9000),method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action})});
  const p=r.ok?await r.json():null;if(p?.confirmed!==true||p.action!==action)throw Error('activation');return p;
 }
 async function pairRequest(action,data={},key=''){
  const r=await fetch(pairUrl,{signal:AbortSignal.timeout(9000),method:'POST',credentials:'omit',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json',...(key?{'Authorization':'Bearer '+key}:{})},body:JSON.stringify({action,...data})});
  const p=r.ok?await r.json():null;if(!p?.confirmed||p.action!==action)throw Error('pairing');return p;
 }
 async function refreshDevices(){
  if(!verifiedKey||pair.hidden||!canManageDevices)return;
  try{
   const {devices:rows}=await pairRequest('list',{},verifiedKey);devices.replaceChildren();
   if(!rows.length)devices.textContent='Encara no hi ha dispositius vinculats amb codi.';
   for(const row of rows){
    const box=document.createElement('div'),label=document.createElement('span'),del=document.createElement('button');box.className='device';
    label.textContent=row.label+' · '+(row.origin==='https://zonaok.github.io'?'web nou':'web original')+' · '+(row.activated?'Actiu':'Codi pendent');
    del.type='button';del.textContent='Revoca';del.onclick=async()=>{if(!confirm('Vols revocar el permís d’aquest dispositiu?'))return;del.disabled=true;try{await pairRequest('revoke',{id:row.id},verifiedKey);await refreshDevices();}catch{status.textContent='No s’ha pogut revocar el permís.';del.disabled=false;}};
    box.append(label,del);
    if(row.origin==='https://zonaok.github.io'&&row.activated){
     const manager=document.createElement('button');manager.type='button';manager.textContent=row.canIssue?'Treu permís de codis':'Permet crear codis';
     manager.onclick=async()=>{if(!confirm(row.canIssue?'Revocar només el permís de crear codis d’aquest dispositiu?':'Permetre que aquest '+row.label+' del web nou generi codis d’edició pública? No podrà donar a altres dispositius el permís de crear codis ni accedir als missatges privats.'))return;manager.disabled=true;try{await pairRequest('set-code-manager',{id:row.id,enabled:!row.canIssue},verifiedKey);await refreshDevices();}catch{status.textContent='No s’ha pogut canviar el permís de codis.';manager.disabled=false;}};
     box.append(manager);
    }
    devices.append(box);
   }
  }catch{devices.textContent='No s’han pogut comprovar els dispositius.';}
 }
 pairIssue.onclick=async()=>{
  if(!verifiedKey||pair.hidden)return;pairIssue.disabled=true;pairCode.hidden=pairCopy.hidden=true;pairCode.value='';clearTimeout(pairTimer);
  try{
   const p=await pairRequest('issue',{label:document.getElementById('pair-device').value,targetOrigin:document.getElementById('pair-origin').value},verifiedKey);
   if(!pairPattern.test(p.code))throw Error('invalid');
   pairCode.value=p.code;pairCode.hidden=pairCopy.hidden=false;status.textContent='Codi vàlid durant 5 minuts i per a un únic dispositiu. Enganxa’l a la pantalla de permís de publicació de l’altre dispositiu.';
   pairTimer=setTimeout(()=>{pairCode.value='';pairCode.hidden=pairCopy.hidden=true;void refreshDevices();},Math.max(0,p.expires*1000-Date.now()));void refreshDevices();
  }catch{status.textContent='No s’ha pogut generar el codi. Torna-ho a provar.';}
  finally{pairIssue.disabled=false;}
 };
 pairCopy.onclick=async()=>{try{await navigator.clipboard.writeText(pairCode.value);status.textContent='Codi copiat. Caduca al cap de cinc minuts.';}catch{pairCode.focus();pairCode.select();}};
 async function verify(key){
  if(busy)return;busy=true;activate.disabled=true;invite.hidden=true;pair.hidden=true;link.hidden=true;link.value='';
  status.textContent='Comprovant el permís…';
  try{
   if(!pattern.test(key))throw Error('invalid');
   const {role,canLinkAdmin,publicEditor,canManageAdminDevices}=await Promise.any([authority,'https://zonaok-publicacio.pages.dev/v1/trainings'].map(url=>request(key,'verify',url)));
   if(!['admin','creator'].includes(role))throw Error('role');
   // Only a successful server verification can change this device’s key.
   localStorage.setItem(keyName,key);verifiedKey=key;field.value='';
   status.textContent=role==='admin'?'Administrador verificat. Ja pots crear, editar i eliminar les entrades públiques de ZonaOK.':'Organitzador verificat. Pots publicar i editar les teves entrades.';
   invite.hidden=role!=='admin'||publicEditor===true;pair.hidden=canLinkAdmin!==true;form.hidden=role==='admin';
   canManageDevices=canManageAdminDevices===true;document.getElementById('pair-device-list').hidden=!canManageDevices;
   if(!canManageDevices){const select=document.getElementById('pair-origin');select.value='https://zonaok.github.io';for(const option of select.options)option.disabled=option.value!=='https://zonaok.github.io';}
   if(!pair.hidden)void refreshDevices();
  }catch{field.value='';verifiedKey='';status.textContent='No s’ha pogut activar el permís. Comprova l’enllaç privat i torna-ho a provar. No s’ha modificat cap dada.';form.hidden=false;}
  finally{busy=false;activate.disabled=false;}
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  const raw=field.value.trim();
  if(pairPattern.test(raw)){
   if(busy)return;busy=true;activate.disabled=true;field.value='';status.textContent='Activant el dispositiu…';
   try{const p=await pairRequest('redeem',{code:raw});if(!pattern.test(p.token)||p.role!=='admin')throw Error('invalid');busy=false;await verify(p.token);}
   catch{status.textContent='Codi incorrecte, caducat, ja utilitzat o corresponent a l’altre web.';}
   finally{busy=false;activate.disabled=false;}return;
  }
  const key=inputKey(raw);if(!key){field.value='';status.textContent='Enllaç no vàlid. Utilitza l’enllaç privat original de ZonaOK.';return;}await verify(key);
 };
 invite.onclick=async()=>{
  if(!verifiedKey)return;invite.disabled=true;
  try{
   const p=await request(verifiedKey,'invite',authority);
   if(!/^z1\.[A-Za-z0-9_-]{43}\.\d{10}\.[A-Za-z0-9_-]{43}$/.test(p.token))throw Error('invite');
   link.value=location.origin+location.pathname+'#'+p.token;link.hidden=false;link.focus();link.select();status.textContent='Copia i comparteix aquest enllaç privat amb la persona que podrà publicar i gestionar les seves pròpies entrades.';
  }catch{status.textContent='No s’ha pogut generar la invitació.';}
  finally{invite.disabled=false;}
 };
 try{const key=incoming||localStorage.getItem(keyName);if(key)await verify(key);else{status.textContent='Enganxa l’enllaç privat o el codi temporal generat al Mac.';form.hidden=false;}}
 catch{status.textContent='No s’ha pogut comprovar el permís d’aquest dispositiu.';form.hidden=false;}
})();
