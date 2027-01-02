/* Read-only data from the public, unsigned acta of VI Torneig de Nadal UE Horta.
   Names are kept exactly as abbreviated by the organizer; no federation player linking. */
const FEED=new URL('./torneig-horta-2027-detalls.json',import.meta.url);
const elt=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==null&&value!==undefined)e.textContent=String(value);if(cls)e.className=cls;return e};
const teamKey=x=>String(x??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]/gi,'').toLowerCase();
const validScore=x=>Number.isInteger(x?.homeScore)&&x.homeScore>=0&&Number.isInteger(x?.awayScore)&&x.awayScore>=0;
const isSource=url=>typeof url==='string'&&/^https:\/\/torneig-nadal-ueh\.vercel\.app\/ca\/partit\/[0-9a-f-]{36}$/.test(url);
export async function readHortaPacket(){
 const r=await fetch(FEED,{cache:'no-store'});if(!r.ok)throw Error('No disponible');
 const p=await r.json();if(p?.schema!=='zonaok-horta-details-v1'||!Array.isArray(p.rows)||!Array.isArray(p.live))throw Error('Format inesperat');
 return p;
}
export function hortaLiveState(packet,id,home,away,now=Date.now()){
 const row=packet?.live?.find(x=>x.id===id);
 if(!row||packet.rows?.some(x=>x.id===id&&x.actaRead===true)||row.status!=='live'||!isSource(row.sourceUrl)||!validScore(row)||!Number.isFinite(Date.parse(row.checkedAt)))return null;
 const age=now-Date.parse(row.checkedAt);
 if(age < -120000||age>35*60000||teamKey(row.home)!==teamKey(home)||teamKey(row.away)!==teamKey(away))return null;
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date(now));
 if(row.date!==day||new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(now))<row.time)return null;
 return row;
}
const css='.zok-horta-detail{background:#102f49;color:#ecf5ff;border:1px solid #6488a6;border-radius:14px;width:min(760px,calc(100% - 16px));max-width:100%;max-height:calc(100dvh - 16px);padding:12px;box-sizing:border-box;overflow:auto;line-height:1.35;font:inherit;font-size:14px}.zok-horta-detail::backdrop{background:#051726b0}.zok-horta-detail h2,.zok-horta-detail h3{margin:8px 0;color:#ffbf48;font-size:18px}.zok-horta-detail header{position:sticky;top:-12px;background:#102f49;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;z-index:2}.zok-horta-detail button,.zok-horta-detail a.action{color:#ecf5ff;background:#204969;border:1px solid #6c94b5;border-radius:8px;padding:9px 10px;min-height:36px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}.zok-horta-detail .horta-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:12px 0}.zok-horta-detail .horta-tabs button{font-size:14px;padding:7px 3px;white-space:nowrap;min-width:0}.zok-horta-detail button[aria-pressed=true]{background:#ffbf48;color:#102f49}.zok-horta-detail .horta-score{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:7px;background:#173c58;border-radius:12px;padding:14px 8px;text-align:center}.zok-horta-detail .horta-score strong{font-size:clamp(23px,6vw,36px);color:#ffbf48}.zok-horta-detail .horta-score b{overflow-wrap:anywhere;text-transform:uppercase;font-size:14px}.zok-horta-detail .horta-muted{color:#aac9dd;margin:7px 0}.zok-horta-detail .horta-live{color:#087b3b;background:#e2f5e8;border-radius:999px;padding:4px 8px;display:inline-block;font-weight:850}.zok-horta-detail.horta-playing .horta-score strong{color:#79e0a2}.zok-horta-detail .horta-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.zok-horta-detail section{margin:8px 0;border:1px solid #6488a678;border-radius:10px;padding:9px;min-width:0;background:#153853}.zok-horta-detail section h3{font-size:16px}.zok-horta-detail table{width:100%;border-collapse:collapse;table-layout:auto;font-size:14px}.zok-horta-detail th,.zok-horta-detail td{padding:7px 3px;text-align:left;border-bottom:1px solid #6488a655;overflow-wrap:anywhere}.zok-horta-detail th{color:#ffbf48}.zok-horta-detail .horta-stats td:first-child,.zok-horta-detail .horta-stats th:first-child,.zok-horta-detail .horta-stats td:last-child,.zok-horta-detail .horta-stats th:last-child{text-align:center}.zok-horta-detail .horta-actions{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}.zok-horta-detail .horta-timeline td:first-child{white-space:nowrap}.zok-horta-detail .horta-team{font-weight:750}.zok-horta-detail p{margin:5px 0}@media(max-width:500px){.zok-horta-detail{padding:9px}.zok-horta-detail header{top:-9px}.zok-horta-detail .horta-grid{grid-template-columns:1fr}.zok-horta-detail .horta-tabs button{font-size:12px;min-height:40px}.zok-horta-detail .horta-timeline{font-size:12px}.zok-horta-detail .horta-score{padding:10px 5px}}';
function setupStyle(){if(document.getElementById('zok-horta-detail-style'))return;const s=elt('style',css);s.id='zok-horta-detail-style';document.head.append(s);}
function safeLink(label,url){try{const u=new URL(url,import.meta.url);if(u.protocol!=='https:'||u.username||u.password)return null;const a=elt('a',label,'action');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a;}catch{return null;}}
function table(headers,rows,cls=''){const t=elt('table',null,cls),thead=elt('thead'),tr=elt('tr');for(const h of headers)tr.append(elt('th',h));thead.append(tr);t.append(thead);const body=elt('tbody');for(const row of rows){const line=elt('tr');for(const v of row)line.append(elt('td',v??'—'));body.append(line);}t.append(body);return t;}
function section(label,child){const s=elt('section');s.append(elt('h3',label));if(child)s.append(child);return s;}
function listRows(data,side){const p=data.lineups?.[side]||[];return p.map(x=>[x.number,x.name,x.role?(x.role.includes('P')?'P':'')+(x.role.includes('C')?' C':''):'',x.goals??'—']);}
export async function openHortaDetail(id,expected={},restore=null){
 setupStyle();
 const old=document.querySelector('dialog.zok-horta-detail[open]');if(old)old.close();
 const d=elt('dialog',null,'zok-horta-detail'),header=elt('header'),title=elt('h2','Detall del partit'),close=elt('button','Tanca');close.type='button';close.onclick=()=>d.close();
 header.append(title,close);const content=elt('div','Carregant el detall…');d.append(header,content);d.setAttribute('aria-label','Detall del partit del Torneig de Nadal UE Horta');
 document.body.append(d);d.addEventListener('close',()=>{d.remove();restore?.focus?.({preventScroll:true});},{once:true});d.showModal();
 try{
  const p=await readHortaPacket();if(!d.open)return;
  const found=p.rows.find(x=>x.id===id),live=p.live.find(x=>x.id===id);
  const x=found||live||null;
  if(x&&((expected.home&&teamKey(expected.home)!==teamKey(x.home))||(expected.away&&teamKey(expected.away)!==teamKey(x.away))))throw Error('Els equips de la fitxa no coincideixen.');
  const home=x?.home||expected.home||'Local',away=x?.away||expected.away||'Visitant',current=found?null:hortaLiveState(p,id,home,away);
  const info=x||{},score=found?found:current,detail=found||current;
  content.replaceChildren();const stamp=info.checkedAt?new Date(info.checkedAt).toLocaleString('ca-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',day:'numeric',month:'numeric'}):'';
  content.append(elt('p',[info.category||expected.category,info.phase||expected.phase,info.date||expected.date,info.time||expected.time,info.venue||expected.venue].filter(Boolean).join(' · '),'horta-muted'));
  const box=elt('div',null,'horta-score');box.append(elt('b',home),elt('strong',validScore(score)?score.homeScore+'–'+score.awayScore:'– : –'),elt('b',away));content.append(box);
  d.classList.toggle('horta-playing',!!current);
  const state=elt('p',found?'Final':current?'En joc · '+(current.phaseLabel||'Marcador provisional'):'Detall encara pendent de publicar',current?'horta-live':'horta-muted');content.append(state);
  if(stamp)content.append(elt('p','Font: organització UE Horta · Control '+stamp,'horta-muted'));
  if(info.referees)content.append(elt('p','Àrbitres: '+info.referees));
  const tabs=elt('nav',null,'horta-tabs'),body=elt('div');content.append(tabs,body);
  const actions=elt('div',null,'horta-actions'),source=isSource(info.sourceUrl)?safeLink('Web oficial ↗',info.sourceUrl):null;
  if(source)actions.append(source);content.append(actions);
  const teamLabel=side=>side==='home'?home:side==='away'?away:'';
  function view(mode){
   body.replaceChildren();for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
   if(mode==='partit'){
     if(!detail){body.append(elt('p','El detall definitiu i l’acta s’incorporaran quan els publiqui l’organització.'));return;}
     if(!found)body.append(elt('p','Incidències i alineacions provisionals · darrer control, no marcador en temps real.','horta-muted'));
     const grid=elt('div',null,'horta-grid');
     for(const side of ['home','away']){
       const s=section(teamLabel(side),table(['Núm.','Jugador/a','P/C','G'],listRows(detail,side)));
       if(detail.staff?.[side]?.length){s.append(elt('h3','Cos tècnic'),table(['Nom','Funció'],detail.staff[side].map(x=>[x.name,x.role])));}
       grid.append(s);
     }
     body.append(grid);
     if(detail.events?.length)body.append(section('Cronologia · temps de rellotge',table(['Part','Temps','Equip','Incidència'],detail.events.map(e=>[e.part,e.clock,teamLabel(e.team),[e.type,e.number!=null?e.number+' · '+(e.name||''):''].filter(Boolean).join(' · ')]),'horta-timeline')));
     else body.append(elt('p','Cronologia pendent de verificar.'));
   }else if(mode==='stats'){
     const rows=[[found?.homeScore??current?.homeScore,'Gols',found?.awayScore??current?.awayScore],...(found?.periods||[]).map(x=>[x.home,x.label,x.away]),...(detail?.stats||[]).map(x=>[x.home,x.label,x.away])];
     body.append(section('Estadístiques',table([home,'',away],rows,'horta-stats')));
     if(found?.scorers?.length)body.append(section('Golejadors',table(['Núm.','Jugador/a','Equip','Gols'],found.scorers.map(p=>[p.number,p.name,teamLabel(p.team),p.goals]))));
     if(!found)body.append(elt('p','Estadístiques provisionals · les definitives es contrastaran amb l’acta.'));
   }else if(mode==='acta'){
     const s=section('Acta del partit');
     s.append(elt('p',found?.actaRead?'Dades extretes de l’acta pública de l’organització, sense signatures.':found?.actaAvailable?'Acta pública disponible, pendent de lectura.':'Acta encara no publicada.'));
     if(found?.actaCode)s.append(elt('p','Codi de l’acta: '+found.actaCode));
     if(found?.periods?.length)s.append(table(['Part','Local','Visitant'],found.periods.map(p=>[p.label,p.home,p.away])));
     if(found?.observations!=null)s.append(elt('p','Observacions: '+found.observations));
     const pdf=found?.actaPath&&/^actes-horta-2027\/[a-z0-9-]+\.pdf$/.test(found.actaPath)?safeLink('Descarrega l’acta oficial (PDF)', './'+found.actaPath):null;
     const official=isSource(info.sourceUrl)?safeLink('Acta a la web oficial ↗',info.sourceUrl):null;
     const links=elt('div',null,'horta-actions');if(pdf)links.append(pdf);if(official)links.append(official);s.append(links);if(!pdf&&official)s.append(elt('p','Obre la pestanya Acta al web de l’organització per descarregar el PDF.','horta-muted'));body.append(s);
   }else{
     const s=section('Vídeo'),link=info.videoUrl?safeLink('Veure el vídeo del partit ↗',info.videoUrl):null;
     if(link)s.append(link);else s.append(elt('p',info.videoCheckedAt?'L’organització encara no ha publicat cap vídeo.':'Vídeo pendent de comprovar.'));body.append(s);
   }
  }
  for(const [mode,label] of [['partit','Partit'],['stats','Estadístiques'],['acta','Acta'],['video','Vídeo']]){const b=elt('button',label);b.type='button';b.dataset.mode=mode;b.onclick=()=>view(mode);tabs.append(b);}view('partit');
 }catch(e){if(d.open)content.textContent='Ara no s’ha pogut carregar el detall oficial. Torna-ho a provar més tard.';}
 return d;
}
