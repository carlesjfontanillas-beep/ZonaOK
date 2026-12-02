/* Dades HE parcials a la pàgina habitual de Jugadors. No s'inventen fitxes ni posicions. */
(()=>{
'use strict';
const F=window.ZonaOKFederacions;if(!F)return;
let panel,query,body,packet=null,token=0;
const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=String(value).replace(/RFEP/gi,'HE');return n};
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
function render(){
 if(!panel)return;body.replaceChildren();
 if(!packet){body.append(el('p','zok-jp-note',F.failed('jugadors-parcial')?'No s’han pogut llegir els jugadors HE.':'Carregant jugadors HE…'));return}
 const q=norm(query.value).trim(),rows=packet.rows.filter(p=>norm(p.name+' '+p.teamName).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'ca'));
 body.append(el('p','zok-jp-note',rows.length+' jugadors · Cobertura parcial · No hi ha fitxes individuals ni posicions validades.'));
 for(const p of rows){const row=el('div','zok-he-player-row');row.append(el('strong','',p.name),el('small','',p.teamName||'Equip no informat'));const stat=el('small','','');stat.textContent='PJ: '+(Number.isInteger(p.sports?.played)?p.sports.played:'—')+' · Gols registrats: '+(Number.isInteger(p.sports?.goals)?p.sports.goals:'—');row.append(stat);body.append(row)}
}
async function sync(force=false){
 if(!panel)return;
 const mode=F.mode;panel.hidden=mode==='cat';document.body.classList.toggle('zok-he-players-only',mode==='esp');
 if(mode==='cat')return;
 const n=++token;render();const p=await F.load('jugadors-parcial',force===true);if(n===token&&F.mode!=='cat'){packet=p;render()}
}
function mount(){
 const root=document.querySelector('main.zok-jp-app');if(!root||document.documentElement.classList.contains('zok-scorers-frame'))return;
 panel=el('section','section zok-he-player-section');panel.hidden=true;panel.append(el('div','overline','HE · JUGADORS'),el('h2','','Jugadors d’hoquei estatal'));
 query=el('input','zok-he-player-search');query.type='search';query.placeholder='Cerca jugador o equip…';query.setAttribute('aria-label','Cerca jugador estatal');query.addEventListener('input',render);body=el('div','zok-he-player-list');panel.append(query,body);root.append(panel);
 window.addEventListener('zonaok:federacio-canvi',()=>sync());
 const refresh=window.ZonaOKRefreshPlayers;window.ZonaOKRefreshPlayers=async()=>{if(F.mode==='esp'){await sync(true);return !!packet}const out=await Promise.all([refresh?.(),F.mode==='all'?sync(true):null]);return out[0]};sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
