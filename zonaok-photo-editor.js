/* Private, local square raster crop; never submits or fetches a photo. */
(()=>{
'use strict';
const allowed=/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const el=(tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n;};
const create=({value='',state=null,onChange=()=>{}}={})=>{
 let current=typeof value==='string'&&value.length<=350000&&allowed.test(value)?value:'', image=null, busy=false, zoom=1, serial=0;
 let original='';const retained=typeof state?.source==='string'&&state.source.length<=3000000&&allowed.test(state.source)?state.source:'';
 const element=el('div'), label=el('label','Tria una foto'), input=el('input'), canvas=el('canvas'), controls=el('div'), info=el('p');
 const buttons={}; const add=(id,name,fn)=>{const b=el('button',name);b.type='button';b.onclick=fn;controls.append(b);buttons[id]=b;};
 element.style.cssText='display:grid;gap:8px;justify-items:start;min-width:0';
 canvas.width=canvas.height=384;canvas.hidden=true;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Vista prèvia del retall');canvas.style.cssText='width:min(190px,100%);height:auto;max-width:100%;border-radius:8px';
 controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px';input.type='file';input.accept='image/*';input.style.maxWidth='100%';
 label.append(input);info.setAttribute('role','status');
 const sync=()=>{buttons.out.disabled=busy||!image||zoom<=.6;buttons.in.disabled=busy||!image||zoom>=3;buttons.reset.disabled=busy||!image||zoom===1;buttons.remove.disabled=!current&&!image&&!busy;};
 const render=(emit=true)=>{
  const c=canvas.getContext('2d',{alpha:false}), w=image.naturalWidth||image.width,h=image.naturalHeight||image.height, side=Math.min(w,h)/zoom;
  c.fillStyle='#061d33';c.fillRect(0,0,384,384);c.drawImage(image,192-w*192/side,192-h*192/side,w*384/side,h*384/side);
  canvas.hidden=false;current=canvas.toDataURL('image/jpeg',.84);info.textContent='Zoom '+Math.round(zoom*100)+' %';sync();if(emit)onChange(current);
 };
 const change=n=>{zoom=Math.max(.6,Math.min(3,Math.round((zoom+n)*100)/100));render();};
 add('out','− Allunya',()=>change(-.2));add('in','+ Apropa',()=>change(.2));add('reset','Restableix el zoom',()=>{zoom=1;render();});
 add('remove','Treu la foto',()=>{serial++;busy=false;image=null;current='';original='';zoom=1;canvas.hidden=true;info.textContent='Foto eliminada de la previsualització.';sync();onChange('');});
 async function load(src,file=false,retainedZoom=1){
  const token=++serial;busy=true;sync();onChange(current);
  try{
   const next=new Image();next.src=src;await next.decode();
   if(token!==serial)return;
   if(!next.naturalWidth||!next.naturalHeight||next.naturalWidth*next.naturalHeight>50000000)throw Error('La imatge és massa gran.');
   if(file){
    const norm=el('canvas'), scale=Math.min(1,1280/Math.max(next.naturalWidth,next.naturalHeight));
    norm.width=Math.max(1,Math.round(next.naturalWidth*scale));norm.height=Math.max(1,Math.round(next.naturalHeight*scale));
    const c=norm.getContext('2d',{alpha:false});c.fillStyle='#061d33';c.fillRect(0,0,norm.width,norm.height);c.drawImage(next,0,0,norm.width,norm.height);
    original=norm.toDataURL('image/jpeg',.84);
    if(original.length>3000000)throw Error('Imatge massa gran.');
    image=norm;
   }else{image=next;original=src;}
   zoom=retainedZoom;render(false);
  }catch{if(token===serial)info.textContent=file?'No s’ha pogut obrir aquesta imatge. Tria una foto més petita.':'No s’ha pogut obrir la foto desada.';}
  finally{if(token===serial){busy=false;sync();onChange(current);}}
 }
 input.onchange=async()=>{
  const f=input.files[0];input.value='';if(!f)return;
  if(f.size>15000000||!/^image\/(?!svg)/i.test(f.type)){info.textContent='Tria una imatge de fins a 15 MB, sense SVG.';return;}
  const url=URL.createObjectURL(f);try{await load(url,true);}finally{URL.revokeObjectURL(url);}
 };
 element.append(label,canvas,controls,info);sync();if(retained||current)queueMicrotask(()=>load(retained||current,false,retained&&typeof state.zoom==='number'&&Number.isFinite(state.zoom)?Math.max(.6,Math.min(3,state.zoom)):1));
 return {element,get value(){return current;},get pending(){return busy;},get state(){return original?{source:original,zoom}:null;}};
};
window.ZonaOKPhotoEditor={create};
})();
