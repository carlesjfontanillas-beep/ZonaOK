(() => {
 'use strict';
 const profile=document.querySelector('.zok-profile');
 if(!profile)return;
 const summary=profile.querySelector('summary');
 document.addEventListener('click',event=>{
  if(profile.open&&(!profile.contains(event.target)||event.target.closest('.zok-profile-action'))){
   profile.open=false;
  }
 });
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&profile.open){
   event.preventDefault();
   profile.open=false;
   summary.focus();
  }
 });
 window.addEventListener('pageshow',()=>{profile.open=false});
})();
