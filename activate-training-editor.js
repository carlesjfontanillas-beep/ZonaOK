(async()=>{
 const status=document.getElementById('status'), key=location.hash.slice(1);
 if(!key){status.textContent='Obre l’enllaç privat d’activació en aquest dispositiu.';return;}
 history.replaceState(null,'',location.pathname);
 if(!/^[A-Za-z0-9_-]{43}$/.test(key)){status.textContent='L’enllaç no és vàlid.';return;}
 try{
   const r=await fetch('https://zonaok-trainings.carles-j-fontanillas.workers.dev/v1/trainings',{
     method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
     headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({action:'verify'})});
   const confirmation=r.ok?await r.json():null;
   if(confirmation?.confirmed!==true||confirmation.action!=='verify')throw Error('activation');
   localStorage.setItem('zonaok.training.publisher.v1',key);
   status.textContent='Ja pots publicar entrenaments amb «Desa» des d’aquest dispositiu.';
 }catch{status.textContent='No s’ha pogut activar la publicació. No s’ha canviat cap dada.';}
})();
