const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const assets=new Map();
async function load(fed){
 const cached=assets.get(fed);if(cached&&Date.now()-cached.at<180000)return cached.promise;
 const url=new URL('./jugadors-blocs/cards-lookup-'+fed.toLowerCase()+'.json',import.meta.url);
 const pending=(async()=>{
  let p;
  if(typeof DecompressionStream==='function')try{
   const r=await fetch(url+'.gz',{cache:'no-cache'});if(r.ok)p=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
  }catch{}
  if(!p){const r=await fetch(url,{cache:'no-cache'});if(!r.ok)throw Error('No disponible');p=await r.json();}
  if(p.schema!=='zonaok-cards-lookup-v1'||p.federacio!==fed||!Array.isArray(p.players)||!Array.isArray(p.teams))throw Error('Dades no vàlides');
  return p.players.map(([pid,name,rows])=>({pid,name,fed,rows,teams:p.teams,search:norm(name)}));
 })();
 assets.set(fed,{at:Date.now(),promise:pending});try{return await pending;}catch(e){if(assets.get(fed)?.promise===pending)assets.delete(fed);throw e;}
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function allowed(fed){return fed==='all'||fed==='TOTS'||fed==='Totes'?['HC','HE']:['HC','HE'].includes(fed)?[fed]:[];}
function canonical(v){const f=String(v||'all').toUpperCase();return ['HC','HE','WS'].includes(f)?f:'all';}
function style(){
 if(document.getElementById('zonaok-alert-player-style'))return;
 const s=el('style');s.id='zonaok-alert-player-style';s.textContent=`
.zok-player-lookup{min-width:0;display:grid;gap:7px;position:relative;font-size:14px;line-height:1.35;color:inherit}
.zok-player-inputrow{display:flex;align-items:center;gap:7px;min-width:0}
.zok-player-lookup input{font:inherit;font-size:16px;flex:1;min-width:0;box-sizing:border-box;width:100%;height:44px;padding:7px 10px;color:inherit;background:#173d59;border:1px solid #7194ad;border-radius:8px}
.zok-player-lookup input::-webkit-search-cancel-button{-webkit-appearance:none;display:none}
.zok-player-lookup button{font:inherit;color:inherit;cursor:pointer}
.zok-player-clear{flex:0 0 40px;height:40px;border:1px solid #806c3f;background:#101e32;border-radius:8px;color:#edc879!important;font-size:20px!important}
.zok-player-options{display:grid;gap:3px;max-height:min(38vh,320px);overflow-y:auto;overscroll-behavior:contain}
.zok-player-options[hidden],.zok-player-clear[hidden],.zok-player-result[hidden]{display:none}
.zok-player-option{padding:9px 10px;text-align:left;border:1px solid #527b9b;border-radius:7px;background:#173d59;min-width:0;display:grid;gap:3px;font-size:14px}
html body .zok-alerts-dialog .zok-player-lookup .zok-player-options{grid-auto-rows:max-content;align-content:start}
html body .zok-alerts-dialog .zok-player-lookup .zok-player-option{display:flex!important;flex-direction:column;justify-content:center;align-items:flex-start;box-sizing:border-box;width:100%!important;height:auto!important;min-height:48px!important;max-height:none!important;min-width:0;flex:none;white-space:normal!important;text-align:left!important;overflow-wrap:anywhere;line-height:1.3!important;padding:9px 10px!important;gap:3px}
html body .zok-alerts-dialog .zok-player-lookup .zok-player-option :is(strong,small){display:block;max-width:100%;width:100%;white-space:normal!important;overflow-wrap:anywhere;line-height:1.3!important}

.zok-player-option[aria-selected=true],.zok-player-option:focus-visible{outline:2px solid #e8c369;outline-offset:-2px}
.zok-player-option small,.zok-player-note{font-size:14px;opacity:.85}
.zok-player-result{display:grid;gap:7px;min-width:0}
.zok-player-result h3{margin:0;font-size:18px;color:#edc879;overflow-wrap:anywhere}
.zok-player-team{border:1px solid #527b9b;border-radius:8px;padding:9px;display:grid;gap:7px;min-width:0}
.zok-player-team strong{font-size:16px;overflow-wrap:anywhere}
.zok-player-meta{font-size:14px;overflow-wrap:anywhere}
.zok-player-cardstats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
.zok-player-stat{border:1px solid #527b9b;border-radius:6px;min-width:0;padding:7px 3px;text-align:center;display:grid;gap:3px;justify-items:center;font-size:14px}
.zok-player-stat i{display:inline-block;width:12px;height:16px;border-radius:2px}
.zok-player-stat b{font-size:18px;color:inherit}
.zok-player-sanction{font-weight:bold;color:#edc879}
`;document.head.append(s);
}
export function mountAlertPlayerLookup(host,{federation='all',alerts=[],onSelectionChange=()=>{}}={}){
 style();let fed=canonical(federation),rows=[],chosen=null,active=-1,options=[],generation=0,dead=false,loading=false,failed=[],loaded=false;
 const outer=el('div','zok-player-lookup'),line=el('div','zok-player-inputrow'),search=el('input'),clear=el('button','zok-player-clear','×'),status=el('div','zok-player-note'),list=el('div','zok-player-options'),result=el('div','zok-player-result');
 const token='zok-alert-players-'+Math.random().toString(36).slice(2);
 search.type='text';search.inputMode='search';search.placeholder='Cerca jugador';search.autocomplete='off';search.setAttribute('aria-label','Selecciona un jugador');search.setAttribute('role','combobox');search.setAttribute('aria-autocomplete','list');search.setAttribute('aria-controls',token);search.setAttribute('aria-expanded','false');
 list.id=token;list.setAttribute('role','listbox');list.hidden=true;status.setAttribute('aria-live','polite');clear.type='button';clear.setAttribute('aria-label','Esborra la selecció');clear.hidden=true;result.hidden=true;
 line.append(search,clear);outer.append(line,status,list,result);host.replaceChildren(outer);
 function popup(show){list.hidden=!show;search.setAttribute('aria-expanded',String(show));if(!show){active=-1;search.removeAttribute('aria-activedescendant');}}
 function describe(p){return [...new Set(p.rows.map(r=>p.teams[r[0]]?.[1]+' · '+p.teams[r[0]]?.[2]))].filter(Boolean).join(' / ');}
 function drawResult(){
  result.replaceChildren();result.hidden=!chosen;if(!chosen)return;
  result.append(el('h3','',chosen.name+' · '+chosen.fed));
  for(const a of chosen.rows){
   const t=chosen.teams[a[0]];if(!t)continue;
   const box=el('section','zok-player-team');box.append(el('strong','',t[1]),el('div','zok-player-meta',t[2]));
   const stats=el('div','zok-player-cardstats');for(const [i,label,color] of [[0,'Grogues','#e8c369'],[1,'Blaves','#4c9cff'],[2,'Vermelles','#ec5d62']]){
    const cell=el('div','zok-player-stat'),icon=el('i');icon.style.background=color;icon.setAttribute('aria-hidden','true');
    const value=a[4+i]>0?String(a[1+i]):'—';cell.append(icon,el('b','',value),el('span','',label));stats.append(cell);
   }box.append(stats);
   box.append(el('div','zok-player-note',a[7]?a.slice(4,7).every(n=>n===a[7])?a[7]+' actes del jugador consultades':a[7]+' actes consultades · dades parcials':'Sense actes verificades del jugador'));
   result.append(box);
  }
  const exact=(Array.isArray(alerts)?alerts:[]).filter(a=>String(a.pid)===chosen.pid&&a.fed===chosen.fed&&!a.old&&!a.expired&&!['near'].includes(a.kind));
  result.append(el('div','zok-player-sanction',exact.length?exact.length+' '+(exact.length===1?'avís de possible sanció':'avisos de possible sanció'):'Cap avís detectat a les dades disponibles'));
  
 }
 function reset(){chosen=null;search.value='';clear.hidden=true;drawResult();onSelectionChange(null);}
 function select(p){chosen=p;search.value=p.name;clear.hidden=false;popup(false);status.textContent='';drawResult();search.blur();onSelectionChange({pid:p.pid,fed:p.fed});}
 function highlight(n){if(!options.length)return;active=(n+options.length)%options.length;Array.from(list.children).forEach((b,i)=>b.setAttribute('aria-selected',String(i===active)));const b=list.children[active];search.setAttribute('aria-activedescendant',b.id);b.scrollIntoView({block:'nearest'});}
 function draw(){
  if(dead)return;const q=norm(search.value),parts=q.split(' ').filter(Boolean);
  clear.hidden=!search.value&&!chosen;
  if(chosen){popup(false);return;}
  if(loading){status.textContent='Carregant jugadors…';popup(false);return;}
  if(!allowed(fed).length){status.textContent='WS: sense cobertura de targetes validada.';popup(false);return;}
  if(!loaded){status.textContent='';popup(false);return;}
  const suffix=failed.map(f=>f+': dades no disponibles').join(' · ');
  status.textContent=suffix;
  if(q.length<2){popup(false);return;}
  options=rows.filter(p=>parts.every(word=>p.search.includes(word))).sort((a,b)=>Number(b.search.startsWith(q))-Number(a.search.startsWith(q))||a.name.localeCompare(b.name,'ca')).slice(0,30);
  list.replaceChildren();active=-1;
  for(const [i,p] of options.entries()){
   const b=el('button','zok-player-option');b.type='button';b.id=token+'-'+i;b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.append(el('strong','',p.name),el('small','',p.fed+' · '+describe(p)));b.addEventListener('click',()=>select(p));list.append(b);
  }popup(options.length>0);
  if(!options.length)status.textContent=['Cap jugador trobat',suffix].filter(Boolean).join(' · ');
 }
 async function ensure(){
  if(loaded||loading||!allowed(fed).length){draw();return;}
  loading=true;const g=++generation;draw();const feds=allowed(fed),all=await Promise.allSettled(feds.map(load));
  if(dead||g!==generation)return;rows=all.flatMap(x=>x.status==='fulfilled'?x.value:[]);failed=feds.filter((_,i)=>all[i].status==='rejected');loading=false;loaded=true;draw();
 }
 const viewport=window.visualViewport;
 function revealSearch(){if(dead||document.activeElement!==search)return;const rect=search.getBoundingClientRect(),top=viewport?.offsetTop||0,bottom=top+(viewport?.height||window.innerHeight);if(rect.top<top+8||rect.bottom>bottom-95)search.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});}
 search.addEventListener('focus',()=>{ensure();requestAnimationFrame(revealSearch);});
 viewport?.addEventListener('resize',revealSearch);
 search.addEventListener('input',()=>{if(chosen){chosen=null;drawResult();onSelectionChange(null);}draw();ensure();});
 search.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&!list.hidden){e.preventDefault();highlight(active+1);}else if(e.key==='ArrowUp'&&!list.hidden){e.preventDefault();highlight(active<0?options.length-1:active-1);}else if(e.key==='Enter'&&!list.hidden&&active>=0){e.preventDefault();select(options[active]);}else if(e.key==='Escape'){popup(false);}});
 clear.addEventListener('click',()=>{reset();draw();search.focus();});
 draw();
 return {setFederation(v){const next=canonical(v);if(next===fed)return;fed=next;generation++;loaded=false;loading=false;rows=[];failed=[];popup(false);if(chosen&&!allowed(fed).includes(chosen.fed))reset();if(chosen){drawResult();status.textContent='';}else if(search.value)ensure();else draw();},setAlerts(v){alerts=v;drawResult();},destroy(){dead=true;generation++;viewport?.removeEventListener('resize',revealSearch);host.replaceChildren();}};
}
