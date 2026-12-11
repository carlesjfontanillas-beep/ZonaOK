"""WSE scorer table parser. Pure DOM reading; no token handling or API requests."""
JS_SCORERS=r"""({league,season})=>{
 const t=e=>String(e?.innerText||e?.textContent||'').replace(/\s+/g,' ').trim();
 const norm=s=>String(s||'').trim().toUpperCase().replace(/[↑↓▲▼↕]/g,'').trim();
 const vis=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const tables=[...document.querySelectorAll('table.sidgad-stats-tabla')].filter(vis);
 const expected=['RK','JUGADOR','EQUIPO','PJ','G','G/PJ','AS','FD','FD%','PE','PE%','AZ','RJ'];
 const required=['RK','JUGADOR','EQUIPO','PJ','G'];
 const supported=tables.map(tb=>({tb,headers:[...(tb.querySelector('thead tr:last-child')?.cells||[])].map(c=>norm(t(c)))}))
  .filter(x=>required.every(k=>x.headers.includes(k))&&x.headers.every(k=>expected.includes(k))&&new Set(x.headers).size===x.headers.length);
 const result={rows:[],invalid:0,duplicates:0,inactiveRows:0,rejected:[],headers:supported.map(x=>x.headers),missingColumns:[],tableCount:tables.length,validated:false};
 if(supported.length!==1)return result;
 const {tb,headers}=supported[0],idx=k=>headers.indexOf(k),seen=new Set();
 result.missingColumns=expected.filter(k=>!headers.includes(k));
 const urlId=(a,key)=>{
   try{const u=new URL(a?.getAttribute('href')||'',document.baseURI);
     if(u.protocol!=='https:'||!/^(?:www\.)?wse\.sidgad\.com$/i.test(u.hostname)||u.searchParams.get('liga')!==String(league)||u.searchParams.get('vista')!=='estadisticas'||(u.searchParams.has('s')&&u.searchParams.get('s')!==String(season)))return null;
     const v=u.searchParams.get(key);return /^\d+$/.test(v||'')?v:null;
   }catch{return null;}
 };
 const int=v=>/^\d+$/.test(v)?Number(v):null;
 const dec=v=>/^\d+(?:[.,]\d+)?$/.test(v)?Number(v.replace(',','.')):null;
 const ratio=v=>{const m=String(v??'').match(/^(\d+)\s*\/\s*(\d+)$/);return m&&+m[1]<=+m[2]?{scored:+m[1],attempts:+m[2]}:null;};
 for(const row of tb.querySelectorAll('tbody tr')){
   if(!vis(row))continue;
   if(row.cells.length!==headers.length||[...row.cells].some(c=>c.colSpan!==1||c.rowSpan!==1)){if(!t(row)&&!row.querySelector('a[href]'))continue;result.invalid++;result.rejected.push({reason:'row-shape',cells:row.cells.length,text:t(row).slice(0,160)});continue;}
   const c=k=>row.cells[idx(k)],raw=Object.fromEntries(headers.map(k=>[k,t(c(k))]));
   const pa=c('JUGADOR').querySelector('a.sidgad-player-link[href]'),ta=c('EQUIPO').querySelector('a.sidgad-team-link[href]');
   const playerId=urlId(pa,'jugador'),teamId=urlId(ta,'equipo');
   const rank=int(raw.RK),played=int(raw.PJ),goals=int(raw.G);
   const empty=v=>/^(?:|[-–—])$/.test(String(v??''));
   const inactive=(played===0||empty(raw.PJ))&&(goals===0||empty(raw.G));
   // WSE may render a blank, unlinked table row for a roster player with no appearances.
   // It carries no official statistics, so ignore it without treating the whole ranking as partial.
   const noActivity=k=>empty(raw[k])||/^(?:0|0[.,]0+|0\/0)$/.test(raw[k]);
   const unplayedPlaceholder=!playerId&&!teamId&&!t(pa)&&inactive&&empty(raw.RK)&&['G/PJ','AS','FD','FD%','PE','PE%','AZ','RJ'].filter(k=>headers.includes(k)).every(noActivity);
   if(unplayedPlaceholder){result.inactiveRows++;continue;}
   // A linked but unnamed player with no recorded sporting activity is not a scorer row.
   const pendingIdentity=playerId&&teamId&&!t(pa)&&empty(raw.PJ)&&empty(raw.G)&&['G/PJ','AS','FD','FD%','PE','PE%','AZ','RJ'].filter(k=>headers.includes(k)).every(noActivity);
   if(pendingIdentity){result.inactiveRows++;(result.pendingIdentities??=[]).push({playerId,teamId,rank:raw.RK});continue;}
   if(!playerId||!teamId||!t(pa)||(!inactive&&(!rank||played===null||goals===null))||(!empty(raw.PJ)&&played===null)||(!empty(raw.G)&&goals===null)){
     result.invalid++;result.rejected.push({playerId,teamId,rank:raw.RK,played:raw.PJ,goals:raw.G,reason:'identity-or-numeric-fields'});continue;
   }
   if(inactive)result.inactiveRows++;
   const key=playerId+':'+teamId;
   if(seen.has(key)){result.duplicates++;continue;}seen.add(key);
   const item={playerId,teamId,leagueId:String(league),name:t(pa),shortTeam:t(ta),rank,played,goals,goalsPerGame:dec(raw['G/PJ']),assists:int(raw.AS),directFreeHits:ratio(raw.FD),directFreeHitPct:dec(raw['FD%']),penalties:ratio(raw.PE),penaltyPct:dec(raw['PE%']),blueCards:int(raw.AZ),redCards:int(raw.RJ),rawFields:Object.fromEntries(headers.filter(k=>!['JUGADOR','EQUIPO'].includes(k)).map(k=>[k,raw[k]]))};
   try{const src=ta.querySelector('img[src]')?.getAttribute('src');const u=new URL(src||'',document.baseURI);if(u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&/^\/worldskate\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif|jpe?g|webp|svg)$/i.test(u.pathname))item.teamLogo=u.href;}catch{}
   result.rows.push(item);
 }
 result.validated=!!result.rows.length&&!result.invalid&&!result.duplicates;
 return result;
}"""
