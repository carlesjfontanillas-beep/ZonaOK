/* ZonaOK — seguiment d'incidències publicades de Nacional Catalana. */
(function(){
'use strict';
const el=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const keys=['iso','time','competition','home','away'];
function select(packet,row,league,mid){
 if(packet?.schema!=='zonaok-live-incidents-v1'||packet.season!=='2026/2027')return null;
 const matches=Object.values(packet.matches||{}).filter(m=>String(m.fixture?.leagueId)===league);
 if(mid)return matches.find(m=>String(m.fixture?.matchId)===mid)||null;
 const exact=matches.filter(m=>keys.every(k=>norm(row[k])&&norm(row[k])===norm(m.fixture[k])));
 return exact.length===1?exact[0]:null;
}
function officialId(row,raw){
 try{const u=new URL(raw);if(u.protocol==='https:'&&/^(www\.)?hoqueipatins\.fecapa\.cat$/.test(u.hostname)){const id=u.searchParams.get('partido');if(/^\d{4,10}$/.test(id||''))return id;}}catch(_){}
 return /^\d{4,10}$/.test(String(row.matchId||''))?String(row.matchId):'';
}
function team(name,logo){const t=el('div','zok-af-team');if(/^https:\/\/sidgad\.cloud\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(String(logo||''))){const img=el('img');img.src=logo;img.alt='';t.append(img)}t.append(el('strong','',name||'—'));return t}
function style(){if(document.getElementById('zok-live-incidents-style'))return;const s=el('style');s.id='zok-live-incidents-style';s.textContent=`
.zok-li-dialog.zok-af-dialog{--li-top:max(60px,calc(env(safe-area-inset-top,0px) + 14px));--li-bottom:max(24px,calc(env(safe-area-inset-bottom,0px) + 10px));inset:var(--li-top) 0 var(--li-bottom);height:min(950px,calc(100vh - var(--li-top) - var(--li-bottom)));height:min(950px,calc(100dvh - var(--li-top) - var(--li-bottom)));max-height:calc(100dvh - var(--li-top) - var(--li-bottom))}
@media(min-width:701px) and (min-height:501px){.zok-li-dialog.zok-af-dialog{--li-top:24px;--li-bottom:24px}}
@media(max-height:500px) and (orientation:landscape){.zok-li-dialog.zok-af-dialog{--li-top:18px;--li-bottom:12px}}
.zok-li-dialog .zok-af-header{padding:9px;gap:6px}.zok-li-dialog .zok-af-official{font-size:11px;padding:8px 6px}.zok-li-dialog .zok-af-body{padding:10px}
.zok-li-dialog .zok-af-top h2{font-size:15px}.zok-li-dialog .zok-af-score{margin:6px 0;padding:8px 5px}.zok-li-dialog .zok-af-score>b{color:#7ee0a4;font-size:26px}.zok-li-dialog .zok-af-team img{width:32px;height:32px}
.zok-li-tools{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0}.zok-li-tools strong{color:#fbc252;font-size:14px}.zok-li-refresh{border:1px solid #7597b0;border-radius:8px;background:#183d5b;color:#fff;padding:6px 9px;font-size:12px}.zok-li-refresh:disabled{opacity:.5}
.zok-li-list{display:grid;gap:5px}.zok-li-event{display:grid;grid-template-columns:48px minmax(0,1fr) auto;gap:7px;align-items:center;border:1px solid #45627a;border-radius:9px;background:#173950;padding:8px;font-size:12px}
.zok-li-clock{color:#c8dfef;font-size:11px;white-space:nowrap}.zok-li-event strong,.zok-li-event small{display:block;overflow-wrap:anywhere}.zok-li-event small{font-size:11px;color:#b9cddd;margin-top:3px}.zok-li-event b{color:#fbc252;white-space:nowrap;font-size:14px}.zok-li-event .zok-li-kind{color:#ecf5ff;font-size:11px;font-weight:800}.zok-li-event[data-kind=goal]{border-left:3px solid #67bf91}.zok-li-event[data-kind=card]{border-left:3px solid #8296b0}.zok-li-event[data-card=yellow]{border-left-color:#fbc252}.zok-li-event[data-card=blue]{border-left-color:#3893f5}.zok-li-event[data-card=red]{border-left-color:#ed5353}
`;document.head.append(s)}
let active;
function open(row,raw,league){
 league=String(league);if(!['4774','4775'].includes(league))return false;
 style();if(active?.open)active.close();
 let mid=officialId(row,raw),last=null,busy=false,timer;
 const d=el('dialog','zok-af-dialog zok-li-dialog'),head=el('header','zok-af-header'),title=el('div');
 title.append(el('small','','ZONAOK · FECAPA'),el('strong','','INCIDÈNCIES'));
 const link=el('a','zok-af-official','FECAPA ↗');link.target='_blank';link.rel='noopener noreferrer';
 function setLink(){link.href=mid?'https://www.hoqueipatins.fecapa.cat/?partido='+encodeURIComponent(mid):'https://www.hoqueipatins.fecapa.cat/?liga='+league+'&vista=calendar'}
 setLink();const close=el('button','zok-af-close','×');close.type='button';close.setAttribute('aria-label','Tancar incidències');close.onclick=()=>d.close();head.append(title,link,close);
 const body=el('div','zok-af-body'),top=el('div','zok-af-top');
 top.append(el('h2','',row.competition||'Nacional Catalana'),el('p','zok-af-muted',[row.iso,row.time].filter(Boolean).join(' · ')));
 const score=el('div','zok-af-score'),scoreLabel=el('b','',row.homeScore!=null&&row.homeScore!==''&&row.awayScore!=null&&row.awayScore!==''?row.homeScore+' : '+row.awayScore:'— : —');score.append(team(row.home,row.homeLogo),scoreLabel,team(row.away,row.awayLogo));top.append(score,el('p','zok-af-muted','Marcador publicat en obrir l’acta.'));
 const tools=el('div','zok-li-tools'),count=el('strong','','Incidències del partit'),refresh=el('button','zok-li-refresh','↻ Actualitza');refresh.type='button';tools.append(count,refresh);
 const status=el('p','zok-af-muted','Carregant incidències publicades…');status.setAttribute('role','status');
 const list=el('div','zok-li-list');body.append(top,tools,status,list,el('p','zok-af-muted','Font: FECAPA · Ordre de la lectura oficial. El minut i període es mostren tal com els publica FECAPA.'));d.append(head,body);d.setAttribute('aria-label','Incidències de '+row.home+' – '+row.away);document.body.append(d);active=d;
 function draw(m){last=m;const events=Array.isArray(m.incidents)?m.incidents:[];count.textContent=events.length+' incidències';list.replaceChildren();if(m.fixture?.matchId){mid=String(m.fixture.matchId);setLink()}
 const date=new Date(m.observedAt);status.textContent='Última lectura FECAPA: '+(isNaN(date.getTime())?'—':date.toLocaleString('ca-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}))+(events.length?'':' · Encara no hi ha incidències publicades en aquesta lectura.');
 for(const e of events){const kind=e.event==='goal'?'⚽ Gol':e.event==='directFoul'?'Falta directa':e.cardType==='blue'?'Targeta blava':e.cardType==='red'?'Targeta vermella':e.cardType==='yellow'?'Targeta groga':'Targeta';const item=el('div','zok-li-event');item.dataset.kind=e.event;item.dataset.card=e.cardType||'';const who=el('div');who.append(el('strong','zok-li-kind',kind),el('strong','',e.team||'Equip no informat'));if(e.player)who.append(el('small','',e.player));item.append(el('span','zok-li-clock',[e.period,e.matchClock].filter(Boolean).join(' ')),who,el('b','',e.score||''));list.append(item)}
 }
 async function load(){if(busy||!d.open)return;busy=true;refresh.disabled=true;try{const r=await fetch('zonaok-live-incidents.json',{cache:'no-cache'});if(r.status===404){if(!last)status.textContent='Encara no s’ha publicat el registre d’incidències. Pots consultar FECAPA amb el botó superior.';return}if(!r.ok)throw Error('HTTP '+r.status);const m=select(await r.json(),row,league,mid);if(!d.open)return;if(m)draw(m);else if(!last)status.textContent='Pendent de la primera lectura d’aquest partit. Les incidències apareixeran quan es publiquin.';}catch(_){if(d.open)status.textContent=last?'No s’ha pogut actualitzar. Es conserva l’última lectura.':'No s’ha pogut carregar el registre. Torna-ho a provar o obre FECAPA.';}finally{busy=false;refresh.disabled=false}}
 refresh.onclick=load;d.addEventListener('close',()=>{clearInterval(timer);d.remove();if(active===d)active=null},{once:true});d.showModal();load();timer=setInterval(load,30000);return true;
}
window.ZonaOKLiveIncidents={open};
})();
