/* Private, local square raster crop; never submits or fetches a photo. */
(()=>{
'use strict';
const allowed=/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const el=(tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n;};
const create=({value='',state=null,compact=false,onChange=()=>{}}={})=>{
 let current=typeof value==='string'&&value.length<=350000&&allowed.test(value)?value:'', image=null, busy=false, zoom=1, serial=0;
 let original='';const retained=typeof state?.source==='string'&&state.source.length<=3000000&&allowed.test(state.source)?state.source:'';
 const element=el('div'), label=el('label','Tria una foto'), input=el('input'), canvas=el('canvas'), controls=el('div'), info=el('p');
 const buttons={}; const add=(id,name,fn)=>{const b=el('button',name);b.type='button';b.onclick=fn;controls.append(b);buttons[id]=b;
 if(compact){b.textContent={out:'−',in:'+',reset:'↺',remove:'×'}[id]||name;b.title=name;b.setAttribute('aria-label',name);b.style.cssText='box-sizing:border-box;min-width:40px!important;min-height:38px!important;width:40px!important;height:38px!important;padding:0!important;font-size:20px!important;line-height:1!important;display:grid;place-items:center;';}};
 element.style.cssText='display:grid;gap:8px;justify-items:start;min-width:0';
 canvas.width=canvas.height=384;canvas.hidden=true;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Vista prèvia del retall');canvas.style.cssText='width:min(190px,100%);height:auto;max-width:100%;border-radius:8px';
 controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px';input.type='file';input.accept='image/*';input.style.maxWidth='100%';
 label.append(input);info.setAttribute('role','status');
 let choose=null;
 canvas.style.touchAction='none';
 if(compact){
   element.style.cssText='display:grid;gap:6px;justify-items:center;min-width:0;padding:4px 0';
   canvas.style.cssText='width:min(190px,65vw);height:auto;max-width:100%;border-radius:12px;touch-action:none';
   controls.style.cssText='display:flex;flex-wrap:wrap;justify-content:center;gap:6px';
   info.style.cssText='font-size:12px;margin:0;text-align:center;min-height:0';
   input.hidden=true;input.setAttribute('aria-label','Tria una foto');
   label.textContent='';label.append(input);label.hidden=true;label.style.display='none';
   choose=el('button','Puja o ajusta la foto');choose.type='button';choose.onclick=()=>input.click();
   choose.style.cssText='width:auto!important;min-height:38px!important;padding:7px 12px!important;font-size:14px!important;font-weight:600!important;';
 }
 const sync=()=>{buttons.out.disabled=busy||!image||zoom<=.6;buttons.in.disabled=busy||!image||zoom>=3;buttons.reset.disabled=busy||!image||zoom===1;buttons.remove.disabled=!current&&!image&&!busy;
 if(compact){controls.style.display=image||current?'flex':'none';if(!image&&!current&&!busy&&!info.textContent)info.style.display='none';else info.style.display='block';}
 };
 const render=(emit=true)=>{
  const c=canvas.getContext('2d',{alpha:false}), w=image.naturalWidth||image.width,h=image.naturalHeight||image.height, side=Math.min(w,h)/zoom;
  c.fillStyle='#061d33';c.fillRect(0,0,384,384);c.drawImage(image,192-w*192/side,192-h*192/side,w*384/side,h*384/side);
  canvas.hidden=false;current=canvas.toDataURL('image/jpeg',.84);info.textContent='Zoom '+Math.round(zoom*100)+' %';sync();if(emit)onChange(current);
 };
 const setZoom=n=>{const next=Math.max(.6,Math.min(3,Math.round(n*100)/100));if(next!==zoom){zoom=next;render();}};
 const change=n=>setZoom(zoom+n);
 // A two-finger gesture adjusts the crop, not the page magnification.
 let pinch=null;
 const distance=touches=>Math.hypot(touches[1].clientX-touches[0].clientX,touches[1].clientY-touches[0].clientY);
 canvas.addEventListener('touchstart',event=>{
  if(!image||busy||event.touches.length!==2)return;
  const start=distance(event.touches);if(!start)return;
  pinch={distance:start,zoom};event.preventDefault();event.stopPropagation();
 },{passive:false});
 canvas.addEventListener('touchmove',event=>{
  if(!pinch||event.touches.length!==2||!image||busy)return;
  event.preventDefault();event.stopPropagation();setZoom(pinch.zoom*distance(event.touches)/pinch.distance);
 },{passive:false});
 const stopPinch=event=>{if(pinch&&event.touches.length<2){pinch=null;event.stopPropagation();}};
 canvas.addEventListener('touchend',stopPinch);canvas.addEventListener('touchcancel',()=>{pinch=null;});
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
 if(compact)element.append(label,canvas,choose,controls,info);
 else element.append(label,canvas,controls,info);
 sync();if(retained||current)queueMicrotask(()=>load(retained||current,false,retained&&typeof state.zoom==='number'&&Number.isFinite(state.zoom)?Math.max(.6,Math.min(3,state.zoom)):1));
 return {element,get value(){return current;},get pending(){return busy;},get state(){return original?{source:original,zoom}:null;}};
};
window.ZonaOKPhotoEditor={create};
})();
