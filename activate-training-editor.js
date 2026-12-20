(async()=>{
 const status=document.getElementById('status'), invite=document.getElementById('invite'),link=document.getElementById('invite-link');
 const keyName='zonaok.training.publisher.v1',pattern=/^(?:[A-Za-z0-9_-]{43}|z1\.[A-Za-z0-9_-]{43}\.\d{10}\.[A-Za-z0-9_-]{43})$/;
 const incoming=location.hash.slice(1);
 if(incoming)history.replaceState(null,'',location.pathname);
 let key;
 try{
   key=incoming||localStorage.getItem(keyName);
   if(!key){status.textContent='Obre l’enllaç privat d’activació en aquest dispositiu.';return;}
   if(!pattern.test(key)){status.textContent='L’enllaç no és vàlid.';return;}
   async function request(action,url){
     const r=await fetch(url,{
       signal:AbortSignal.timeout(9000),
       method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
       headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action})});
     const p=r.ok?await r.json():null;
     if(p?.confirmed!==true||p.action!==action)throw Error('activation');
     return p;
   }
   const origin='https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/trainings';
   const role=(await Promise.any([origin,'https://zonaok-publicacio.pages.dev/v1/trainings'].map(url=>request('verify',url)))).role;
   localStorage.setItem(keyName,key);
   status.textContent='Ja pots publicar, editar i eliminar entrades amb el teu permís de ZonaOK.';
   if(role==='admin'&&invite)invite.hidden=false;
   if(invite&&link)invite.onclick=async()=>{
     invite.disabled=true;
     try{
       const p=await request('invite',origin);
       if(!/^z1\.[A-Za-z0-9_-]{43}\.\d{10}\.[A-Za-z0-9_-]{43}$/.test(p.token))throw Error('invite');
       link.value=location.origin+location.pathname+'#'+p.token;
       link.hidden=false;link.focus();link.select();status.textContent='Copia i comparteix aquest enllaç privat amb la persona que podrà publicar i gestionar les seves pròpies entrades.';
     }catch{status.textContent='No s’ha pogut generar la invitació.';}
     finally{invite.disabled=false;}
   };
 }catch{status.textContent='No s’ha pogut activar la publicació. No s’ha canviat cap dada.';}
})();
