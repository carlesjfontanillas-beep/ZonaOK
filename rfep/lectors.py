"""RFEP frozen copies of selected FECAPA DOM parsers and validation helpers.
No network navigation, file writes, production config or FECAPA imports.
Source snapshots:
zonaok_fecapa_unificat.py 2e28bd154077c49c770f4f357b5dea87bc7e0088
zonaok_classificacions_auto.py 37b7fce2e1a1a38ed8a47365324fc36d0f633791
zonaok_jugadors_auto.py abfc776266fbc16bb06728d10493443bdfe5b672
zonaok_actes_jugadors_probe.py 954ba0e7edeabe823cf3545533e580f9220ca7c5
zonaok_push_live_incidents.py 85f6b2fb9f2ede696a552865c1218b97e212ead5
"""
from __future__ import annotations
import re, unicodedata, hashlib
from collections import Counter
from datetime import datetime, timezone
from types import SimpleNamespace

JS_CALENDAR = r"""(league) => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim();
  const T=x=>C(x?.innerText||x?.textContent||'');
  const N=x=>C(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const parsed=x=>{let m;const text=C(x);let iso='';
    if(m=text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/))iso=m[0];
    else if(m=text.match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](20\d\d)\b/))iso=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    else if(m=text.match(/\b(\d{1,2})[\/.](\d{1,2})\b/))iso=(+m[2]>=7?'2026':'2027')+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    const d=new Date(iso+'T12:00:00Z');return ((iso>='2026-07-01'&&iso<='2027-06-30')||iso==='2027-10-08')&&!Number.isNaN(+d)&&d.toISOString().slice(0,10)===iso?iso:'';};
  const clock=x=>{const m=C(x).match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);return m?m[1].padStart(2,'0')+':'+m[2]:'';};
  const score=x=>{const m=C(x).match(/\b(\d{1,3})\s*[-–:]\s*(\d{1,3})\b/);return m?[+m[1],+m[2]]:[null,null];};
  // IDs ONLY from the fixture element, never from the page's ?liga= route.
  const idsFromFixture=el=>{
    const pairs=new Set();
    for(const node of [el,...el.querySelectorAll('[data-liga],[data-league-id],[data-idp],[data-partido-id],[onclick],a[href]')]){
      const ds=node.dataset||{},lid=ds.liga||ds.leagueId||ds.ligaId||'',mid=ds.idp||ds.partidoId||ds.partido||ds.idPartido||ds.matchId||'';
      if(/^\d{4,6}$/.test(lid)&&/^\d{4,10}$/.test(mid))pairs.add(lid+':'+mid);
      for(const k of ['href','onclick','data-url','data-href']){
        const raw=node.getAttribute?.(k)||'';
        const li=raw.match(/[?&]liga=(\d{4,6})\b/i),mi=raw.match(/(?:[?&]partido=|[?&]idp=|(?:fep|rfep)_gr_)(\d{4,10})(?:\b|_)/i);
        if(li&&mi)pairs.add(li[1]+':'+mi[1]);
        try{const u=new URL(raw,location.href);if(u.protocol==='https:'&&/^(?:www\.)?hockeypatines\.fep\.es$/i.test(u.hostname)){
          const l=u.searchParams.get('liga')||'',m=u.searchParams.get('partido')||'';
          if(/^\d{4,6}$/.test(l)&&/^\d{4,10}$/.test(m))pairs.add(l+':'+m);
        }}catch(_){}
      }
    }
    if(pairs.size!==1)return {leagueId:'',matchId:'',ambiguous:pairs.size>1};
    const [leagueId,matchId]=[...pairs][0].split(':');
    return {leagueId,matchId,ambiguous:false};
  };
  const clubLogo=side=>{
    const src=side?.querySelector('img[src]')?.getAttribute('src')||'';
    try{const u=new URL(src,location.href);return u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&
      /^\/(?:fep|rfep)\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(u.pathname)?u.href:'';}catch(_){return '';}
  };
  // Match-specific public video links only; generic channels are not replays.
  const allowedVideo=(raw,kind='')=>{
    const v=C(raw);
    if(kind==='youtube' && /^[A-Za-z0-9_-]{11}$/.test(v))return 'https://www.youtube.com/watch?v='+v;
    if(!/^https:\/\//i.test(v)||/[\s\\]/.test(v))return '';
    try{
      const u=new URL(v);
      if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!/^https:\/\/[a-z0-9.-]+(?:\/|$)/i.test(v))return '';
      const h=u.hostname,p=u.pathname,q=u.search;
      // Exact observed providers and paths. No arbitrary redirects or channels.
      if(/^(?:www\.)?okliga\.tv$/.test(h)&&/^\/player\/\d+$/.test(p)&&!q)return 'https://www.okliga.tv'+p;
      if(h==='www.youtube.com'&&((p==='/watch'&&/^\?v=[A-Za-z0-9_-]{11}$/.test(q))||(/^\/live\/[A-Za-z0-9_-]{11}$/.test(p)&&!q)))return u.href;
      if(q)return '';
      if(h==='www.siroko.com'&&/^\/tv\/es\/video\/[a-z0-9-]+$/.test(p))return u.href;
      if(h==='tiivii.tv'&&/^\/(?:player\/\d+|videodetail\/\d+(?:\/[a-z0-9-]+)?)$/.test(p))return u.href;
      if(h==='laxarxames.cat'&&/^\/movie-details\/\d+$/.test(p))return u.href;
      if(h==='www.esportplus.tv'&&/^\/stream\/\d+$/.test(p))return u.href;
      if(h==='sites.google.com'&&/^\/view\/chp-tv\/player\/[^/]+$/.test(p)&&/^[\p{L}\p{N}-]+$/u.test(decodeURIComponent(p.split('/').pop())))return u.href;
    }catch(_){}
    return '';
  };
  const videoFromFixture=el=>{
    const urls=new Set();
    for(const node of [el,...el.querySelectorAll('*')]){
      const raw=node.getAttribute?.('data-video-url'),kind=C(node.getAttribute?.('data-video-type')).toLowerCase();
      if(raw&&['youtube','ott','enlace'].includes(kind)){
        const url=allowedVideo(raw,kind);if(url)urls.add(url);
      }
      // Legacy explicit OTT links in fixture attributes remain supported.
      for(const attr of node.attributes||[]){
        const v=allowedVideo(attr.value);
        if(v&&v.startsWith('https://www.okliga.tv/player/'))urls.add(v);
        for(const m of attr.value.matchAll(/(?:^|[\s"'(])(https:\/\/(?:www\.)?okliga\.tv\/player\/\d+)(?=$|[\s"')])/gi)){
          const url=allowedVideo(m[1]);if(url)urls.add(url);
        }
      }
    }
    return urls.size===1?[...urls][0]:'';
  };
  const rows=[],discarded=[];let examined=0,invalid=0,ambiguousIds=0;
  const leaguesFound=new Set();
  // El calendari REAL es troba a sidgad-calendario-table. En directe és
  // un mòdul global amb sidgad-partido-fila que sovint és ocult.
  const calendarRows=[...document.querySelectorAll('table.sidgad-calendario-table tr')]
    .filter(r=>r.matches('.sidgad-calendario-partido')||r.querySelector('button.sidgad-calendario-action-details[data-match-id],button[data-calendar-action="details"][data-match-id]'));
  let phase='',round='';
  // Process headers and fixture rows in document order, not all headers first.
  const fixtureSet=new Set(calendarRows);
  const nodes=[...document.querySelectorAll('.sidgad-calendario-fase,table.sidgad-calendario-table tr')];
  const provisionalDates=String(league)==='3568'?{'25':'2027-04-21','26':'2027-04-28'}:{};
  for(const node of nodes){
    if(!fixtureSet.has(node)){
      const m=T(node).match(/^\s*(?:JORNADA|JORNADA DE LLIGA)\s+(\d{1,2})\s*$/i);
      if(m)round=m[1];
      else if(node.matches('.sidgad-calendario-fase')){phase=T(node);round='';}
      continue;
    }
    examined++;
    const homeSide=node.querySelector('.sidgad-col-equipo-home');
    const awaySide=node.querySelector('.sidgad-col-equipo-away');
    const home=T(homeSide), away=T(awaySide);
    const homeLogo=clubLogo(node.querySelector('.sidgad-col-logo-home'))||clubLogo(homeSide), awayLogo=clubLogo(node.querySelector('.sidgad-col-logo-away'))||clubLogo(awaySide);
    const rawDate=T(node.querySelector('.sidgad-col-dia')),rawTime=T(node.querySelector('.sidgad-col-hora'));
    const officialDate=parsed(rawDate),officialTime=clock(rawTime);
    const empty=v=>!v||/^(?:[-–—]+|PENDIENTE|PENDENT|POR CONFIRMAR|A CONFIRMAR)$/i.test(v);
    if(!home||!away||N(home)===N(away)){
      invalid++;discarded.push({round,home,away,rawDate,rawTime,reason:!home||!away?'missing-team':'duplicate-team'});continue;
    }
    const dateError=!officialDate&&!empty(rawDate),timeError=!officialTime&&!empty(rawTime);
    // Only the specifically reviewed fixture gets an inferred year; all other
    // invalid dates are retained with no invented official date.
    const reviewedYearError=String(league)==='3568'&&round==='22'&&N(home)==='CE NOIA FREIXENET'&&N(away)==='ADISS HOCKEY RIVAS'&&rawDate==='03/04/2026';
    const date=officialDate||(reviewedYearError?'2027-04-03':!dateError?provisionalDates[round]:null)||null;
    const time=officialTime||'00:00';
    const scheduleIssue=dateError?'rfep-date-error':timeError?'rfep-time-error':!officialDate||!officialTime?'pending-schedule':null;
    const dateProvisional=!officialDate&&!!date;
    const timeProvisional=!officialTime;
    const scheduleConfirmed=!!officialDate&&!!officialTime;
    // Lliga independent del paràmetre de la pàgina: dos links dels equips
    // dins de la mateixa fila. L'IDP surt del botó de detalls de la fila.
    const teamLinks=[...node.querySelectorAll('.sidgad-col-equipo-home a[href],.sidgad-col-equipo-away a[href]')];
    const linkedLeagues=new Set();
    for(const a of teamLinks){
      try{
        const u=new URL(a.getAttribute('href'),document.baseURI);
        if(u.protocol==='https:'&&/^(?:www\.)?hockeypatines\.fep\.es$/i.test(u.hostname)&&
            /^\d{4,6}$/.test(u.searchParams.get('liga')||''))linkedLeagues.add(u.searchParams.get('liga'));
      }catch(_){}
    }
    // SIDGAD can expose the official match ID on different row controls
    // (details button, data-idp, or an official per-row URL).
    const rowIds=[];
    for(const x of [node,...node.querySelectorAll('[data-match-id],[data-idp],[data-partido-id],[data-partido],[data-id-partido],a[href],[onclick]')]){
      const d=x.dataset||{};
      for(const v of [d.matchId,d.idp,d.partidoId,d.partido,d.idPartido]){
        if(/^\d{4,10}$/.test(v||''))rowIds.push(v);
      }
    }
    const meta=idsFromFixture(node);
    if(meta.matchId)rowIds.push(meta.matchId);
    const matchIds=[...new Set(rowIds)];
    if(linkedLeagues.size>1||matchIds.length>1)ambiguousIds++;
    // This packet is collected from the official FECAPA calendar URL scoped
    // to the requested National league; a row-local official ID can therefore
    // safely inherit that league when team links omit ?liga=.
    const scopedLeague=/^3568$/.test(String(league))?String(league):'';
    // A row-local explicit official liga+IDP is valid even when team
    // links are missing. Contradictory or ambiguous row evidence is not.
    const linked=linkedLeagues.size===1&&teamLinks.length>=2?[...linkedLeagues][0]:'';
    const conflict=meta.ambiguous||linkedLeagues.size>1||matchIds.length>1||
      (meta.leagueId&&linkedLeagues.size===1&&!linkedLeagues.has(meta.leagueId));
    const leagueId=conflict?'':(meta.leagueId||linked||scopedLeague);
    const matchId=!conflict&&matchIds.length===1?matchIds[0]:'';
    const actaUrls=new Set();
    if(leagueId&&matchId)for(const a of node.querySelectorAll('a[href]')){
      try{const u=new URL(a.getAttribute('href'),document.baseURI);
        if(u.protocol==='https:'&&/^(?:www\.)?hockeypatines\.fep\.es$/i.test(u.hostname)&&
           u.searchParams.get('liga')===leagueId&&u.searchParams.get('partido')===matchId)actaUrls.add(u.href);
      }catch(_){}
    }
    const actaUrl=actaUrls.size===1?[...actaUrls][0]:'';
    if(leagueId)leaguesFound.add(leagueId);
    const sc=score(T(node.querySelector('.sidgad-col-resultado')));
    const competition=phase||T(document.querySelector('.sidgad-calendario-fase'))||'';
    const status=T(node.querySelector('.sidgad-status-tag'));
    rows.push({iso:date,time,home,away,competition,leagueId,matchId,round,officialDate:officialDate||null,officialTime:officialTime||null,rawDate,rawTime,dateProvisional,timeProvisional,scheduleConfirmed,scheduleIssue,
      homeScore:sc[0],awayScore:sc[1],actaUrl,status,videoUrl:videoFromFixture(node),
      homeLogo,awayLogo,venue:T(node.querySelector('.sidgad-col-pista'))});
  }
  // Compatibilitat amb calendaris de format antic, només quan no hi ha
  // taules del calendari real. Mai agafem targetes globals ocultes.
  if(!calendarRows.length){
    for(const el of document.querySelectorAll('.sidgad-partido-fila')){
      const css=getComputedStyle(el),box=el.getBoundingClientRect();
      if(css.display==='none'||css.visibility==='hidden'||box.width<1||box.height<1)continue;
      examined++;
      const home=T(el.querySelector('.sidgad-local .sidgad-equipo-nombre'));
      const away=T(el.querySelector('.sidgad-visitante .sidgad-equipo-nombre'));
      const sub=T(el.querySelector('.sidgad-local .sidgad-equipo-sub'));
      const date=parsed(sub),time=clock(sub);
      if(!home||!away||N(home)===N(away)){invalid++;discarded.push({home,away,rawDate:sub,reason:!home||!away?'missing-team':'duplicate-team'});continue;}
      const meta=idsFromFixture(el);
      if(meta.ambiguous)ambiguousIds++;
      if(meta.leagueId)leaguesFound.add(meta.leagueId);
      const sc=score(T(el.querySelector('.sidgad-resultado-texto')));
      const comp=T(el.closest('.sidgad-liga-grupo')?.querySelector('.sidgad-liga-header-separador'))||T(document.querySelector('h1,h2'));
      rows.push({iso:date||null,time:time||'00:00',home,away,competition:comp,leagueId:meta.leagueId,matchId:meta.matchId,officialDate:date||null,officialTime:time||null,rawDate:sub,rawTime:sub,dateProvisional:false,timeProvisional:!time,scheduleConfirmed:!!date&&!!time,scheduleIssue:date&&time?null:'pending-or-invalid-schedule',
        homeScore:sc[0],awayScore:sc[1],actaUrl:'',status:'',venue:'',videoUrl:videoFromFixture(el)});
    }
  }
  return {rows,count:rows.length,examined,invalid,discarded,provisional:rows.filter(r=>r.scheduleConfirmed===false).length,ambiguousIds,leaguesFound:[...leaguesFound],requestedLeague:league};
}"""

JS_DIRECTE = r"""(territory) => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim(),T=x=>C(x?.innerText||x?.textContent||'');
  const N=x=>C(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const root=document.querySelector('#sidgad-seccion-partidos');
  const seasonText=T(document.querySelector('#sidgad-season-selector')?.selectedOptions?.[0]);
  const m=seasonText.match(/(20\d{2})\s*[\/-]\s*(20\d{2})/);
  if(!root)return {rows:[],errors:['No apareix la secció En directe'],seasonText};
  if(!m||m[1]!=='2026'||m[2]!=='2027')return {rows:[],errors:['Temporada no verificada: '+seasonText],seasonText};
  const logo=side=>{const src=side?.querySelector('img[src]')?.getAttribute('src')||'';try{const u=new URL(src,location.href);return u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&/^\/(?:fep|rfep)\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(u.pathname)?u.href:'';}catch(_){return '';}};
  // Match-specific public video links only; generic channels are not replays.
  const allowedVideo=(raw,kind='')=>{
    const v=C(raw);
    if(kind==='youtube' && /^[A-Za-z0-9_-]{11}$/.test(v))return 'https://www.youtube.com/watch?v='+v;
    if(!/^https:\/\//i.test(v)||/[\s\\]/.test(v))return '';
    try{
      const u=new URL(v);
      if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!/^https:\/\/[a-z0-9.-]+(?:\/|$)/i.test(v))return '';
      const h=u.hostname,p=u.pathname,q=u.search;
      // Exact observed providers and paths. No arbitrary redirects or channels.
      if(/^(?:www\.)?okliga\.tv$/.test(h)&&/^\/player\/\d+$/.test(p)&&!q)return 'https://www.okliga.tv'+p;
      if(h==='www.youtube.com'&&((p==='/watch'&&/^\?v=[A-Za-z0-9_-]{11}$/.test(q))||(/^\/live\/[A-Za-z0-9_-]{11}$/.test(p)&&!q)))return u.href;
      if(q)return '';
      if(h==='www.siroko.com'&&/^\/tv\/es\/video\/[a-z0-9-]+$/.test(p))return u.href;
      if(h==='tiivii.tv'&&/^\/(?:player\/\d+|videodetail\/\d+(?:\/[a-z0-9-]+)?)$/.test(p))return u.href;
      if(h==='laxarxames.cat'&&/^\/movie-details\/\d+$/.test(p))return u.href;
      if(h==='www.esportplus.tv'&&/^\/stream\/\d+$/.test(p))return u.href;
      if(h==='sites.google.com'&&/^\/view\/chp-tv\/player\/[^/]+$/.test(p)&&/^[\p{L}\p{N}-]+$/u.test(decodeURIComponent(p.split('/').pop())))return u.href;
    }catch(_){}
    return '';
  };
  const videoFromFixture=el=>{
    const urls=new Set();
    for(const node of [el,...el.querySelectorAll('*')]){
      const raw=node.getAttribute?.('data-video-url'),kind=C(node.getAttribute?.('data-video-type')).toLowerCase();
      if(raw&&['youtube','ott','enlace'].includes(kind)){
        const url=allowedVideo(raw,kind);if(url)urls.add(url);
      }
      // Legacy explicit OTT links in fixture attributes remain supported.
      for(const attr of node.attributes||[]){
        const v=allowedVideo(attr.value);
        if(v&&v.startsWith('https://www.okliga.tv/player/'))urls.add(v);
        for(const m of attr.value.matchAll(/(?:^|[\s"'(])(https:\/\/(?:www\.)?okliga\.tv\/player\/\d+)(?=$|[\s"')])/gi)){
          const url=allowedVideo(m[1]);if(url)urls.add(url);
        }
      }
    }
    return urls.size===1?[...urls][0]:'';
  };
  const rows=[],errors=[],headers=new Set(),scoreFormats=new Set();let examined=0,invalid=0,territoryMatched=0;
  const aliases={BARCELONA:['BARCELONA','BCN'],LLEIDA:['LLEIDA','LERIDA'],TARRAGONA:['TARRAGONA'],GIRONA:['GIRONA','GERONA']};
  const regionWords=aliases[territory]||[];
  for(const el of root.querySelectorAll('.sidgad-partido-fila')){
    const groupHeader=el.closest('.sidgad-liga-grupo')?.querySelector('.sidgad-liga-header-separador');
    if(groupHeader)headers.add(T(groupHeader));
    // The full header may include a territorial badge. Its absence is
    // not evidence that the official sidebar row is from another region.
    if(territory){
      const label=' '+N([...(groupHeader?.childNodes||[])].map(n=>n.textContent).join(' ')||T(groupHeader))+' ';
      // The selected territory can contain groups without its name in
      // their heading (e.g. PREBENJAMÍ PLATA-BRONZE F1). Keep every official
      // sidebar row; use the heading only as diagnostic evidence.
      if(regionWords.some(word=>label.includes(' '+word+' ')||label.includes(' '+word+word+' ')))territoryMatched++;
    }
    examined++;
    const h=el.querySelector('.sidgad-local'),a=el.querySelector('.sidgad-visitante');
    const home=T(h?.querySelector('.sidgad-equipo-nombre')),away=T(a?.querySelector('.sidgad-equipo-nombre'));
    const dt=T(h?.querySelector('.sidgad-equipo-sub')).match(/^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):([0-5]\d)$/);
    if(!home||!away||!dt||+dt[1]>31||+dt[2]>12||+dt[3]>23){invalid++;continue;}
    const y=+dt[2]>=7?'2026':'2027',iso=`${y}-${dt[2].padStart(2,'0')}-${dt[1].padStart(2,'0')}`;
    const d=new Date(iso+'T12:00:00Z');if(Number.isNaN(+d)||d.toISOString().slice(0,10)!==iso){invalid++;continue;}
    const raw=T(el.querySelector('.sidgad-resultado-texto'));
    const sm=raw.match(/^(\d{1,3})\s*[-–:]\s*(\d{1,3})$/);
    if(raw&&!sm&&scoreFormats.size<20)scoreFormats.add(raw.slice(0,80));
    const header=el.closest('.sidgad-liga-grupo')?.querySelector('.sidgad-liga-header-separador');
    const competition=C([...header?.childNodes||[]].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' '))||T(header);
    let matchId='',leagueId='',actaUrl='';
    const ids=new Set(),leagues=new Set(),urls=new Set();
    for(const node of [el,...el.querySelectorAll('[data-match-id],[data-idp],[data-partido-id],[data-id-partido],[data-liga],[data-league-id],[data-partido],[data-partit-id],[onclick],a[href]')]){
      const ds=node.dataset||{};
      for(const v of [ds.matchId,ds.idp,ds.partidoId,ds.idPartido,ds.partido,ds.partitId])if(/^\d{4,10}$/.test(v||''))ids.add(String(v));
      for(const v of [ds.liga,ds.leagueId,ds.ligaId])if(/^\d{4,6}$/.test(v||''))leagues.add(String(v));
      for(const attr of ['href','onclick','data-href','data-url']){
        const raw=node.getAttribute(attr)||'';
        const m=raw.match(/(?:[?&](?:partido|idp)=|(?:fep|rfep)_gr_)(\d{4,10})(?:\b|_)/i);
        if(m)ids.add(m[1]);
        try{const u=new URL(raw,location.href);if(u.protocol!=='https:'||!/^(?:www\.)?hockeypatines\.fep\.es$/i.test(u.hostname))continue;
          const lid=u.searchParams.get('liga'),mid=u.searchParams.get('partido');
          if(/^\d{4,6}$/.test(lid||''))leagues.add(lid);
          if(/^\d{4,10}$/.test(mid||'')){ids.add(mid);urls.add(u.href);}
        }catch(_){}
      }
    }
    if(ids.size===1&&leagues.size<=1){
      matchId=[...ids][0];leagueId=leagues.size===1?[...leagues][0]:'';
      if(urls.size===1)actaUrl=[...urls][0];
    }
    // Real NC live cards use sidgad-estado-directo, not the preview/final tag.
    // Only explicit official period/interval states are treated as live.
    const liveState=T(el.querySelector('.sidgad-estado-directo'));
    const tag=T(el.querySelector('.sidgad-status-tag'));
    const suspended=[tag,liveState,raw].find(v=>/AJORN|APLAZ|SUSP|CANCEL|ANUL/i.test(N(v)));
    const status=suspended||(/^(PERIODE [12]|PERIODO [12]|DESCANS|DESCANSO)$/.test(N(liveState))?'EN JOC':(tag||liveState));
    rows.push({iso,time:dt[3].padStart(2,'0')+':'+dt[4],competition,home,away,
      homeScore:sm?+sm[1]:null,awayScore:sm?+sm[2]:null,
      homeLogo:logo(h),awayLogo:logo(a),matchId,leagueId,actaUrl,venue:'',videoUrl:videoFromFixture(el),
      round:T(a?.querySelector('.sidgad-equipo-sub')),status:status});
  }
  return {rows,counts:{examined,invalid,exported:rows.length,territoryMatched},errors,seasonText,headers:[...headers].slice(0,40),scoreFormats:[...scoreFormats]};
}"""

JS_LEAGUES = r"""() => {
  const ids=new Set();
  const parse=x=>{try{const u=new URL(x,location.href);if(!/^(?:www\.)?hockeypatines\.fep\.es$/i.test(u.hostname))return;
    const id=u.searchParams.get('liga');if(/^\d{4,6}$/.test(id||''))ids.add(id);}catch(_){}};
  for(const a of document.querySelectorAll('a[href]'))parse(a.href);
  for(const s of document.querySelectorAll('select')){
    const label=((s.id||'')+' '+(s.name||'')).toLowerCase();
    for(const o of s.options){parse(o.value);if(/liga|league|competi/.test(label)&&/^\d{4,6}$/.test(o.value||''))ids.add(o.value);}
  }
  return [...ids];
}"""

JS_CLUB_LOGOS = r"""(season=null) => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim();
  const N=x=>C(x).normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const candidates=new Map(),out=Object.create(null);
  const selector=season===null?'img[src]':'button.sidgad-liga-card[data-season-id="'+String(season)+'"] .sidgad-liga-equipos img[src]';
  if(season!==null&&!/^\d+$/.test(String(season)))return out;
  for(const img of document.querySelectorAll(selector)){
    const alt=C(img.getAttribute('alt')),title=C(img.getAttribute('title'));
    const name=alt||title,src=img.getAttribute('src')||'';
    if(!name||!src||(alt&&title&&N(alt)!==N(title)))continue;
    try{
      const u=new URL(src,location.href);
      if(u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&
         /^\/(?:fep|rfep)\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(u.pathname)){
        const key=N(name);
        if(!key)continue;
        if(!candidates.has(key))candidates.set(key,{name,urls:new Set()});
        candidates.get(key).urls.add(u.href);
      }
    }catch(_){}
  }
  for(const c of candidates.values())if(c.urls.size===1)out[c.name]=[...c.urls][0];
  return out;
}"""

STANDINGS_EXTRACT = r"""(mobile=false) => {
  const clean = x => String(x ?? '').replace(/\s+/g, ' ').trim();
  const norm = x => clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const number = x => /^-?\d+$/.test(clean(x));
  const result = {groups: [], errors: [], headerTeams: []};
  const logo = img => {
    try {
      const u=new URL(img?.getAttribute('src')||'',location.href);
      return u.protocol==='https:' && u.hostname==='sidgad.cloud' && /^\/(?:fep|rfep)\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(u.pathname) ? u.pathname : '';
    } catch(_) { return ''; }
  };
  const code = s => /^[A-ZÀ-Ü0-9][A-ZÀ-Ü0-9 .-]{0,14}$/.test(s) && norm(s).replace(/ /g,'').length>=2;
  const firstTable=document.querySelector('table.sidgad-clasif-tabla');
  for(const img of document.querySelectorAll('img[src]')) {
    const key=logo(img);
    if(!key || img.closest('table') || !img.getClientRects().length)continue;
    if(firstTable && !(img.compareDocumentPosition(firstTable)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
    let node=img.parentElement;
    for(let i=0;i<4 && node;i++,node=node.parentElement) {
      if([...node.querySelectorAll('img[src]')].filter(x=>logo(x)).length!==1)break;
      const short=clean(node.innerText);
      if(code(short)) {
        result.headerTeams.push({logo:key,shortTeam:short,fullHint:clean(img.getAttribute('title')||img.getAttribute('alt'))});
        break;
      }
    }
  }
  for (const h of document.querySelectorAll('h1,h2,h3,h4')) {
    const name = clean(h.innerText || h.textContent);
    if (!name || name.length > 100 || name.includes('|') ||
        /\b20\d{2}(?:\/20\d{2})?\b/.test(name)) continue;
    let table = null, node = h;
    for (let i=0; i<5 && node && !table; i++, node=node.nextElementSibling) {
      table = node.matches?.('table') ? node :
        node.querySelector?.('table.sidgad-clasif-tabla,table');
    }
    if (!table) table = h.parentElement?.querySelector('table.sidgad-clasif-tabla');
    if (!table) continue;
    const headers = [...table.querySelectorAll('thead th')]
      .map(c => norm(c.innerText || c.textContent));
    const idx = (...keys) => headers.findIndex(v => keys.includes(v));
    const col = {
      pts: idx('PTS','PUNTS'), pj: idx('PJ','PARTITS JUGATS'),
      pg: idx('PG'), pe: idx('PE'), pp: idx('PP'),
      gf: idx('GF','GOLS A FAVOR'), gc: idx('GC','GOLS EN CONTRA'),
      dif: idx('DIF','DIFERENCIA','DIFERENCIA DE GOLS','AVG'), san:idx('SAN')
    };
    if (['pts','pj','pg','pe','pp','gf','gc','dif'].some(k=>col[k]<0)) continue;
    const rows=[]; let invalid=false;
    for (const tr of table.querySelectorAll('tbody tr')) {
      const cells = [...tr.cells];
      const cell=i=>i<0?'':clean(cells[i]?.innerText||cells[i]?.textContent||'');
      const pos=cell(0);
      const nameNode=tr.querySelector('.sidgad-clasif-nombre');
      const teamCell=nameNode?.closest('td')||cells[1];
      const team=mobile ? clean(teamCell?.innerText) :
        (clean(nameNode?.textContent)||cell(1));
      // ID d'equip explícit, mai l'ID de l'escut ni un data-id genèric.
      const ids=new Set();
      const addId=x=>{if(/^[1-9]\d*$/.test(clean(x)))ids.add(clean(x));};
      for(const el of [tr,teamCell,...(teamCell?.querySelectorAll('*')||[])]) {
        if(!el)continue;
        for(const a of el.attributes||[]) {
          if(/^(?:data-)?(?:id[-_]?equipo|equipo[-_]?id|team[-_]?id|id[-_]?team|id[-_]?equip|equip[-_]?id)$/i.test(a.name))addId(a.value);
        }
        if(el.matches?.('a[href]')) {
          try {
            const u=new URL(el.href,location.href);
            if(u.origin===location.origin)for(const k of ['equipo','id_equipo','idequipo','teamId','team_id','id_equip'])addId(u.searchParams.get(k));
          }catch(_){}
        }
      }
      const teamId=ids.size===1?[...ids][0]:'';
      const teamLogo=logo(teamCell?.querySelector('img[src]'));

      if (!/^\d{1,2}$/.test(pos)||!team) continue;
      const shifts=[...new Set([cells.length-headers.length,1,0,2,3])]
        .filter(n=>n>=0&&n<=3);
      let shift=null;
      for (const n of shifts) {
        const val=k=>cell(col[k]+n);
        if (!['pts','pj','pg','pe','pp','gf','gc','dif'].every(k=>number(val(k)))) continue;
        if (+val('pg') + +val('pe') + +val('pp') !== +val('pj')) continue;
        if (+val('gf') - +val('gc') !== +val('dif')) continue;
        shift=n;break;
      }
      if (shift===null) {
        invalid=true;result.errors.push(`${name}: ${team} té columnes incoherents`);break;
      }
      const val=k=>col[k]<0?'':cell(col[k]+shift);
      const stats={};
      headers.forEach((k,i)=>{const v=cell(i+shift);if(k&&v)stats[k]=v;});
      rows.push({pos,team,...(teamId?{teamId}:{}),...(teamLogo?{teamLogo}:{}),played:val('pj'),points:val('pts'),
        gf:val('gf'),ga:val('gc'),difference:val('dif'),stats});
    }
    if (!invalid&&rows.length>=2&&rows.length<=50&&
        (mobile ? new Set(rows.map(r=>r.pos)).size===rows.length : new Set(rows.map(r=>norm(r.team))).size===rows.length)) {
      result.groups.push({name,rows});
    }
  }
  return result;
}"""

ROSTER_DISCOVER=r"""({league,season})=>{
 const out=new Map(), t=x=>(x||'').replace(/\s+/g,' ').trim();
 const add=(id,label)=>{if(/^[1-9]\d*$/.test(id||''))out.set(id,out.get(id)||t(label)||null)};
 for(const a of document.querySelectorAll('a[href]')){
  if(!a.getClientRects().length)continue;
  let u;try{u=new URL(a.getAttribute('href'),document.baseURI)}catch{continue}
  const q=u.searchParams;
  if(u.protocol==='https:'&&/^(www\.)?hockeypatines\.fep\.es$/.test(u.hostname)&&q.get('vista')==='plantillas'&&q.get('liga')===league&&!q.has('jugador')&&(!q.has('s')||q.get('s')===season))add(q.get('filtro'),a.innerText);
 }
 // V3 confirmed these actual SIDGAD selector items. Each candidate
 // still requires a roster profile link matching its league and filter.
 for(const item of document.querySelectorAll('.sidgad-liga-team-selector .sidgad-team-selector-item[data-team-id]')){
   add(item.getAttribute('data-team-id'),item.getAttribute('data-team-name')||item.querySelector('.sidgad-team-selector-name')?.textContent);
 }
 for(const s of document.querySelectorAll('select[name="filtro"],select#filtro')){
  if(!s.getClientRects().length)continue;
  for(const o of s.options)if(!o.disabled)add(o.value,o.textContent);
 }
 return [...out].map(([id,label])=>({id,label}));
}"""

ROSTER_EXTRACT=r"""({league,team,season})=>{
 const out=new Map(), t=x=>(x||'').replace(/\s+/g,' ').trim();
 let links=0,missing=0; const headerCounts={}, logoPatterns={};
 for(const a of document.querySelectorAll('.sidgad-plantillas a.sidgad-player-link[href]')){
  if(!a.getClientRects().length)continue;
  let u;try{u=new URL(a.getAttribute('href'),document.baseURI)}catch{continue}
  const q=u.searchParams,id=q.get('jugador');
  if(u.protocol!=='https:'||!/^(www\.)?hockeypatines\.fep\.es$/.test(u.hostname)||q.get('vista')!=='plantillas'||!id||q.get('liga')!==league||q.get('filtro')!==team||(q.has('s')&&q.get('s')!==season))continue;
  links++;
  const name=t(a.innerText);
  if(!/\p{L}/u.test(name)||/^(ver|veure|perfil|ficha|fitxa|estad[ií]sticas|estad[ií]stiques|detalles|detalls)$/i.test(name)){missing++;continue}
  const row=a.closest('tr'), table=row?.closest('table'), sports={};
  const norm=x=>t(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[.:\s]+/g,' ').trim();
  const fields={dorsal:'number',numero:'number',num:'number',pj:'played','partits jugats':'played','partidos jugados':'played',g:'goals',gols:'goals',goles:'goals',ta:'yellowCards',tr:'redCards',tb:'blueCards','targetes grogues':'yellowCards','tarjetas amarillas':'yellowCards','targetes vermelles':'redCards','tarjetas rojas':'redCards','targetes blaves':'blueCards','tarjetas azules':'blueCards'};
  if(row&&table){
    const h=table.querySelector('thead tr:last-child')||[...table.rows].find(r=>[...r.cells].some(c=>c.tagName==='TH'));
    if(h&&h.cells.length===row.cells.length&&[...h.cells,...row.cells].every(c=>c.colSpan===1&&c.rowSpan===1)){
      [...h.cells].forEach((c,i)=>{
        const label=norm(c.innerText), title=norm(c.title);
        // Only emit recognized sports labels and aggregate unknown counts.
        const safeLabels=/^(nom|nombre|jugador|jugadora|dorsal|numero|num|n|pj|pg|pe|pp|g|gl|gol|gols|goles|gf|gc|p|pts|pt|ta|tr|tb|tg|tv|min|mj|mp|pos|posicio|posicion|partits jugats|partidos jugados|targetes grogues|targetes vermelles|targetes blaves|tarjetas amarillas|tarjetas rojas|tarjetas azules)$/;
        const key=safeLabels.test(label)?label:safeLabels.test(title)?title:'other';
        headerCounts[key]=(headerCounts[key]||0)+1;
        const extras=[c.getAttribute('aria-label'),...Array.from(c.querySelectorAll('[title],[aria-label],img[alt]')).flatMap(e=>[e.title,e.getAttribute('aria-label'),e.getAttribute('alt')])].map(norm).filter(Boolean);
        const known=[...new Set([fields[label],fields[title],...extras.map(x=>fields[x])].filter(Boolean))];
        const field=known.length===1?known[0]:null;
        const v=t(row.cells[i].innerText);
        if(field&&/^\d{1,5}$/.test(v))sports[field]=Number(v);
      });
    }
  }
  const sel=[...document.querySelectorAll('.sidgad-liga-team-selector .sidgad-team-selector-item[data-team-id]')].find(x=>x.getAttribute('data-team-id')===team);
  const teamName=t(sel?.getAttribute('data-team-name')||sel?.querySelector('.sidgad-team-selector-name')?.textContent);
  const logo=sel?.querySelector('img[src]');let clubId=null,clubCrestId=null;
  if(logo){try{const u=new URL(logo.getAttribute('src'),document.baseURI),m=u.pathname.match(/^\/(?:fep|rfep)\/images\/logos_clubes\/([a-z0-9][a-z0-9_-]*)\.(?:png|gif)$/i);if(u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&m){clubCrestId=m[1];if(/^\d+$/.test(m[1]))clubId=m[1]}}catch{}}
  const prior=out.get(id);
  if(prior){
    // Repeated links may represent different tables. Keep fields only if
    // consistent, and never sum statistics from different rows.
    for(const [k,v] of Object.entries(sports)){
      if(k in prior.sports&&prior.sports[k]!==v){delete prior.sports[k];prior.conflicts.add(k);}
      else if(!prior.conflicts.has(k))prior.sports[k]=v;
    }
    continue;
  }
  out.set(id,{id,name,league,team,season,sports,teamName,clubId,clubCrestId,conflicts:new Set()});
 }
 const birthLabel=[...document.querySelectorAll('th,label,dt')].some(e=>/nacimiento|naixement|fecha de nacimiento|data de naixement/i.test(e.textContent||''));
 return {rows:[...out.values()].map(({conflicts,...r})=>({...r,conflictCount:conflicts.size})),links,missing,birthLabel,headerCounts};
}"""

PROFILE_DIAG=r"""({league,team,season,competitionName='',matchTab=false})=>{
 const visible=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const t=x=>String(x||'').replace(/\s+/g,' ').trim();
 const norm=x=>t(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const hero=document.querySelector('.sidgad-player-hero-card');
 const name=hero?.querySelector('.sidgad-player-name-compact');
 const scope=document.querySelector('.sidgad-player-overlay-body');
 if(!visible(hero)||!visible(name)||!t(name.innerText)||!visible(scope))return {ready:false};
 const ficha=scope.querySelector('#sidgad-player-ficha');
 const activeTab=ficha?.querySelector('[data-ficha-tab][aria-selected="true"]')?.getAttribute('data-ficha-tab')||'';
 const first=t(hero.querySelector('.sidgad-player-pila')?.innerText);
 const last=t(hero.querySelector('.sidgad-player-apellidos')?.innerText);
 const clubImg=hero.querySelector('#sidgad-player-team-logo');
 const identity={name:first&&last?first+' '+last:t(name.innerText),teamName:t(clubImg?.getAttribute('alt'))||t(hero.querySelector('.sidgad-player-team-name')?.innerText)};
 try{
   const u=new URL(clubImg?.getAttribute('src')||'',document.baseURI);
   if(u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&/^\/rfep\/images\/logos_clubes\/[a-z0-9][a-z0-9_-]*\.(?:png|gif)$/i.test(u.pathname))identity.teamLogo=u.href;
 }catch{}
 const selected=[...(ficha?.querySelectorAll('select')||[])].filter(visible).map(e=>({value:t(e.value),label:t(e.selectedOptions?.[0]?.textContent)}));
 const competition=selected.length===1?selected[0]:null;
 const expected=norm(competitionName);
 const exactSelect=selected.length===1?[...(ficha.querySelectorAll('select'))].filter(visible)[0]:null;
 const matchingOptions=[...(exactSelect?.options||[])].filter(o=>expected&&norm(o.textContent)===expected);
 // campo-0 is an index, not an official league ID. Require unique exact name.
 const leagueConfirmed=!!competition&&(competition.value===String(league)||(expected&&matchingOptions.length===1&&/^campo-\d+$/.test(competition.value)&&norm(competition.label)===expected));
 const bag=new Map(), matches=new Map(), labelCounts={}, rawCards={};
 const offer=(key,v)=>{if(v===null||v===undefined)return; if(!bag.has(key))bag.set(key,new Set());bag.get(key).add(v)};
 const labels={number:/^(?:dorsal|numero de dorsal|numero de camiseta|numero de samarreta)$/,position:/^(?:posicio|posicion|rol|demarcacio|demarcacion|tipus de jugador|tipo de jugador)$/,birthYear:/^(?:any de naixement|ano de nacimiento|data de naixement|fecha de nacimiento|naixement|nacimiento)$/,played:/^(?:pj|partidos|partits|partits jugats|partidos jugados)$/,goals:/^(?:g|gols?|goles?|goles marcados|gols marcats)$/,assists:/^(?:a|as|assistencies|asistencias)$/,directFreeHits:/^(?:fd|faltas directas|faltes directes)$/,penalties:/^(?:pe|pen|penaltis|penals)$/,foulsCommitted:/^(?:f\s*[-–]?>|f\s*→|faltas cometidas|faltes comeses)$/,foulsReceived:/^(?:f\s*<[-–]?|f\s*←|faltas recibidas|faltes rebudes)$/,goalsAgainst:/^(?:goles encajados|gols encaixats)$/,saves:/^(?:paradas|aturades)$/,yellowCards:/^(?:ta|tg|amarillas|targetes grogues|tarjetas amarillas)$/,blueCards:/^(?:tb|az|azules|targetes blaves|tarjetas azules)$/,redCards:/^(?:tr|tv|rj|rojas|targetes vermelles|tarjetas rojas)$/};
 const identify=x=>Object.keys(labels).find(k=>labels[k].test(norm(x).replace(/[:.]+$/,'').trim()));
 const position=v=>/^(?:porter[ae]?|portero|portera|guarda ?metas?|goalkeeper)$/.test(norm(v))?'goalkeeper':/^(?:jugador[ae]?|jugador[ae]? de pista|jugador[ae]? de campo|pista|campo|field player)$/.test(norm(v))?'field':null;
 function read(key,value){
   const v=t(value);
   if(key==='position')return offer(key,position(v));
   if(key==='birthYear'){
     // Only retain a year when an explicit birth label exists; discard the date itself.
     const m=v.match(/^(?:\d{1,2}[\/.-]\d{1,2}[\/.-])?((?:19|20)\d{2})$|^((?:19|20)\d{2})-\d{2}-\d{2}$/);
     const y=Number(m?.[1]||m?.[2]||0);
     if(y>=1900&&y<=new Date().getFullYear())offer(key,y);
     return;
   }
   if(/^\d{1,5}$/.test(v))offer(key,Number(v));
 }
 const containers=[...new Set([...hero.querySelectorAll('.sidgad-player-meta-item,.sidgad-player-tag-list>*'),...scope.querySelectorAll('.sidgad-player-meta-item,dt,tr,li,label')])];
 for(const e of containers){
   if(!visible(e))continue;
   const raw=String(e.innerText||'').trim();
   const parts=raw.split(/\n+|:\s*/).map(t).filter(Boolean);
   if(parts.length===2){
     const k=identify(parts[0]);if(k){read(k,parts[1]);labelCounts[k]=(labelCounts[k]||0)+1;}
   }
   if(e.tagName==='DT'&&e.nextElementSibling?.tagName==='DD'&&visible(e.nextElementSibling)){
     const k=identify(raw);if(k)read(k,e.nextElementSibling.innerText);
   }
   const cells=e.tagName==='TR'?[...e.cells]:[];
   if(cells.length===2&&cells[0].tagName==='TH'){
     const k=identify(cells[0].innerText)||identify(cells[0].title);if(k)read(k,cells[1].innerText);
   }
   // Role chips may contain just the exact role label.
   if(e.closest('.sidgad-player-tag-list'))offer('position',position(raw));
 }
 for(const el of hero.querySelectorAll('[title],[aria-label]')){
   if(!visible(el))continue;
   for(const attr of ['title','aria-label']){
     const v=t(el.getAttribute(attr)); const p=v.split(/:\s*/);
     if(p.length===2){const k=identify(p[0]);if(k)read(k,p[1]);}
   }
 }
 // A summary card is an explicit label/value pair; accept only the two
 // visible leaf texts of the same small container, never nearby free text.
 // Preserve fractions such as FD 2/4 verbatim, without guessing their meaning.
 if(ficha&&visible(ficha)&&activeTab==='resumen'){
   const cardValues=new Map();
   for(const e of ficha.querySelectorAll('article.sidgad-ficha-card')){
     if(!visible(e)||e.closest('table,select,[role="tablist"]'))continue;
     const leaves=[...e.querySelectorAll('*')].filter(x=>visible(x)&&x.children.length===0&&t(x.innerText));
     if(leaves.length!==2)continue;
     const [label,value]=leaves.map(x=>t(x.innerText));
     const titleKey=identify(e.getAttribute('title')); const labelKey=identify(label);
     if(titleKey&&labelKey&&titleKey!==labelKey)continue;
     const k=titleKey||labelKey;
     if(!k||!['played','goals','assists','yellowCards','blueCards','redCards','directFreeHits','penalties','foulsCommitted','foulsReceived','goalsAgainst','saves'].includes(k)||! /^\d{1,5}(?:\s*\/\s*\d{1,5})?$/.test(value))continue;
     if(!cardValues.has(k))cardValues.set(k,new Set());
     cardValues.get(k).add(value);
   }
   for(const [k,values] of cardValues)if(values.size===1){
     const value=[...values][0];rawCards[k]=value;
     if(/^\d{1,5}$/.test(value))read(k,value);
   }
 }
 const tableInfo=[]; let matchTabLinkCount=0;
 for(const table of scope.querySelectorAll('table')){
   if(!visible(table))continue;
   const h=table.querySelector('thead tr:last-child')||[...table.rows].find(r=>[...r.cells].some(c=>c.tagName==='TH'));
   const headerKey=c=>{
     const candidates=[c.innerText,c.title,c.getAttribute('aria-label'),...Array.from(c.querySelectorAll('[title],[aria-label],img[alt]')).flatMap(e=>[e.title,e.getAttribute('aria-label'),e.getAttribute('alt')])];
     const keys=[...new Set(candidates.map(identify).filter(Boolean))];
     return keys.length===1?keys[0]:'other';
   };
   const headers=h?[...h.cells].map(headerKey):[];
   const dataRows=[...table.rows].filter(r=>r!==h&&[...r.cells].some(c=>c.tagName==='TD')&&visible(r));
   tableInfo.push({columns:headers,rows:dataRows.length});
   // Only an explicitly labelled player history, not a general team calendar.
   let section=table.parentElement;
   let playedSection=false, summarySection=false;
   for(let i=0;section&&section!==scope&&i<4;i++,section=section.parentElement){
     const heading=section.querySelector(':scope > h2,:scope > h3,:scope > h4,:scope > .sidgad-ficha-subtitulo');
     if(heading&&/^(?:partits jugats|partidos jugados|historial de partits jugats|historial de partidos jugados)(?:\s*\(\d+\))?$/.test(norm(heading.innerText)))playedSection=true;
     if(heading&&/^(?:estadistiques individuals|estadisticas individuales|resum estadistic|resumen estadistico|totals|totales)$/.test(norm(heading.innerText)))summarySection=true;
   }
   const validColumns=row=>h&&headers.length===row.cells.length&&[...h.cells,...row.cells].every(c=>c.colSpan===1&&c.rowSpan===1);
   if(summarySection&&!playedSection&&dataRows.length===1&&validColumns(dataRows[0])){
     headers.forEach((k,i)=>{if(['played','goals','yellowCards','blueCards','redCards'].includes(k))read(k,dataRows[0].cells[i].innerText);});
   }
   if(!playedSection&&!matchTab)continue;
   for(const row of dataRows){
     for(const link of row.querySelectorAll('a[href]')){
       let u;try{u=new URL(link.getAttribute('href'),document.baseURI)}catch{continue}
       const q=u.searchParams,mid=q.get('partido');
       if(u.protocol!=='https:'||!/^(www\.)?hockeypatines\.fep\.es$/.test(u.hostname)||!/^[1-9]\d*$/.test(mid||'')||q.get('liga')!==league)continue;
       if(q.has('s')&&q.get('s')!==season)continue;
       if(matchTab)matchTabLinkCount++;
       if(!playedSection)continue;
       const stats={};
       if(validColumns(row))headers.forEach((k,i)=>{
         const v=t(row.cells[i].innerText);
         if(['number','goals','yellowCards','blueCards','redCards'].includes(k)&&/^\d{1,4}$/.test(v))stats[k]=Number(v);
       });
       const existing=matches.get(mid);
       if(!existing)matches.set(mid,{matchId:mid,leagueId:league,source:'RFEP:fitxa_partits_jugats',stats});
       else if(JSON.stringify(existing.stats)!==JSON.stringify(stats))existing.stats={};
     }
   }
 }
 // Report only allowlisted field labels and structural counts, never personal values.
 const vocabulary=/^(?:dorsal|numero|num|posicio|posicion|porter|portero|portera|jugador|jugadora|naixement|nacimiento|any de naixement|ano de nacimiento|data de naixement|fecha de nacimiento|pj|g|gol|gols|goles|ta|tr|tb|tg|tv|min|minuts|minutos|titular|suplent|suplente|partits|partidos|resultat|resultado|local|visitant|visitante|competicio|competicion|equip|equipo|jornada|data|fecha|temporada|estadistiques|estadisticas|penal|penals|penaltis|faltes|faltas|assistencies|asistencias|aturades|paradas|gols encaixats|goles encajados|gols a favor|goles a favor|partits jugats|partidos jugados|targetes grogues|targetes blaves|targetes vermelles|tarjetas amarillas|tarjetas azules|tarjetas rojas)$/;
 const discoveredLabels={};let unclassifiedLabels=0;
 for(const e of [...hero.querySelectorAll('.sidgad-player-meta-item>*'),...scope.querySelectorAll('th,h2,h3,h4,dt,label,[role="tab"]')]){
   if(!visible(e))continue;
   for(const v of [e.innerText,e.title,e.getAttribute('aria-label'),...Array.from(e.querySelectorAll('[title],[aria-label],img[alt]')).flatMap(x=>[x.title,x.getAttribute('aria-label'),x.getAttribute('alt')])]){
     const k=norm(v).replace(/[:.]+$/,'').trim();
     if(!k)continue;
     if(vocabulary.test(k))discoveredLabels[k]=(discoveredLabels[k]||0)+1;
     else unclassifiedLabels++;
   }
 }
 const out={ready:true,identity,activeTab,competition,leagueConfirmed,rawCards,discoveredLabels,unclassifiedLabels,matchTab,matchTabLinkCount,team:visible(hero.querySelector('.sidgad-player-team-name')),fields:{},matches:[...matches.values()],tableInfo,labelCounts,metaItems:hero.querySelectorAll('.sidgad-player-meta-item').length,roleTags:hero.querySelectorAll('.sidgad-player-tag-list>*').length,conflicts:0};
 for(const [k,v] of bag){if(v.size===1)out.fields[k]=[...v][0];else out.conflicts++;}
 return out;
}"""

ACTA_PROBE=r"""({league,match})=>{
 const visible=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const norm=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
 const known={goalkeeper:/^(?:p|porter|portero|portera)$/,captain:/^(?:c|capita|capitana|capitan)$/,number:/^(?:dorsal|num|numero|numero de dorsal|n[º°])$/,position:/^(?:posicio|posicion|rol|demarcacio|demarcacion)$/,player:/^(?:jugador|jugadora|nom|nombre|nom i cognoms|nombre y apellidos)$/,played:/^(?:pj|partits jugats|partidos jugados)$/,goals:/^(?:g|gols?|goles?)$/,assists:/^(?:a|assistencies|asistencias)$/,yellowCards:/^(?:ta|targetes grogues|tarjetas amarillas)$/,blueCards:/^(?:tb|targetes blaves|tarjetas azules)$/,redCards:/^(?:tr|targetes vermelles|tarjetas rojas)$/,minutes:/^(?:min|minuts|minutos)$/,starter:/^(?:titular|titulars|titulares)$/,substitute:/^(?:suplent|suplente|suplents|suplentes)$/,penalties:/^(?:penals|penaltis|penalties)$/,saves:/^(?:aturades|paradas)$/,role:/^(?:jugador de pista|jugador de campo)$/};
 const field=v=>Object.keys(known).find(k=>known[k].test(norm(v).replace(/[.:]+$/,'')))||null;
 const scopes=[...document.querySelectorAll('.sidgad-match-modal')].filter(visible);
 // Never treat the underlying competition roster as acta evidence.
 const scope=scopes.length===1?scopes[0]:null;
 const classes={};for(const e of document.querySelectorAll('[class*="sidgad"]'))if(visible(e))for(const c of e.classList)if(/^sidgad-[a-z-]{2,70}$/.test(c)&&/acta|partido|match|lineup|alineacio|overlay|modal/.test(c))classes[c]=(classes[c]||0)+1;
 if(!scope)return {actaScope:false,classes};
 const tables=[];
 const ids=new Set();let playerLinksTotal=0,matchContextLinks=0;
 const playerLink=a=>{
   try{const u=new URL(a.getAttribute('href'),document.baseURI),q=u.searchParams;
     if(u.protocol==='https:'&&/^(www\.)?hockeypatines\.fep\.es$/.test(u.hostname)&&/^[1-9]\d*$/.test(q.get('jugador')||''))return {id:q.get('jugador'),context:q.get('liga')===league&&/^[1-9]\d*$/.test(q.get('filtro')||'')};
   }catch{}return null;
 };
 for(const a of scope.querySelectorAll('a[href]')){
   if(!visible(a))continue;const p=playerLink(a);
   if(p){playerLinksTotal++;ids.add(p.id);if(p.context)matchContextLinks++}
 }
 const divBlocks=[];
 for(const block of scope.querySelectorAll('.sidgad-match-stats-table-like,[role="table"],[role="grid"]')){
   if(!visible(block))continue;
   const classCounts={},dataAttrCounts={},labelCounts={},rowShapes={};let numericCells=0,linkedRows=0;
   for(const e of block.querySelectorAll('*')){
     if(!visible(e))continue;
     for(const c of e.classList)if(/^sidgad-[a-z-]{2,70}$/.test(c))classCounts[c]=(classCounts[c]||0)+1;
     for(const a of e.attributes)if(/^data-[a-z-]{1,50}$/.test(a.name))dataAttrCounts[a.name]=(dataAttrCounts[a.name]||0)+1;
     if(!e.children.length&&/^\d{1,5}$/.test(norm(e.innerText)))numericCells++;
     for(const v of [e.children.length===0?e.innerText:'',e.title,e.getAttribute('aria-label'),e.getAttribute('alt')]){
       const k=field(v);if(k)labelCounts[k]=(labelCounts[k]||0)+1;
     }
   }
   const rows=[...block.querySelectorAll('[role="row"],tr,[class*="stats-row"],[class*="fila"],[class*="player-row"]')].filter(visible);
   for(const r of rows){
     const n=[...r.children].filter(visible).length;rowShapes[n]=(rowShapes[n]||0)+1;
     if([...r.querySelectorAll('a[href]')].some(a=>visible(a)&&playerLink(a)))linkedRows++;
   }
   divBlocks.push({classCounts,dataAttrCounts,labelCounts,rowShapes,numericCells,rows:rows.length,linkedRows});
 }
 const tabs=[...scope.querySelectorAll('.sidgad-modal-tab-btn')].filter(visible).map(e=>{
   const v=norm(e.innerText||e.getAttribute('aria-label'));
   return {label:/^(?:resum|resumen|estadistiques|estadisticas|acta|alineacions|alineaciones|jugadors|jugadores|incidencies|incidencias|detalls|detalles|partit|partido|fitxa|ficha|cronologia|esdeveniments|eventos)$/.test(v)?v:'other'};
 });
 const modalClassCounts={},modalDataAttributes={};
 for(const e of scope.querySelectorAll('*')){
   if(!visible(e))continue;
   for(const c of e.classList)if(/^sidgad-[a-z-]{2,70}$/.test(c))modalClassCounts[c]=(modalClassCounts[c]||0)+1;
   for(const a of e.attributes)if(/^data-[a-z-]{1,50}$/.test(a.name))modalDataAttributes[a.name]=(modalDataAttributes[a.name]||0)+1;
 }
 for(const tb of scope.querySelectorAll('table')){
   if(!visible(tb))continue;
   const h=tb.querySelector('thead tr:last-child')||[...tb.rows].find(r=>[...r.cells].some(c=>c.tagName==='TH'));
   const columns=h?[...h.cells].map(c=>{
     const values=[c.innerText,c.title,c.getAttribute('aria-label'),...Array.from(c.querySelectorAll('[title],[aria-label],img[alt]')).flatMap(e=>[e.title,e.getAttribute('aria-label'),e.getAttribute('alt')])];
     const candidates=[...new Set(values.map(field).filter(Boolean))];return candidates.length===1?candidates[0]:'unknown';
   }):[];
   const rows=[...tb.rows].filter(r=>r!==h&&[...r.cells].some(c=>c.tagName==='TD')&&visible(r));
   let playerLinks=0,linkedRows=0;const populated={},markerCoverage={},linkedMarkerCoverage={};
   for(const row of rows){
     let links=0;
     for(const a of row.querySelectorAll('a[href]')){
       try{const u=new URL(a.getAttribute('href'),document.baseURI),q=u.searchParams;
       if(u.protocol==='https:'&&/^(www\.)?hockeypatines\.fep\.es$/.test(u.hostname)&&/^[1-9]\d*$/.test(q.get('jugador')||''))links++;}catch{}
     }
     playerLinks+=links;linkedRows+=Number(links>0);
     if(columns.length===row.cells.length&&[...row.cells].every(c=>c.colSpan===1&&c.rowSpan===1))columns.forEach((k,i)=>{
       if(k==='unknown')return;const val=norm(row.cells[i].innerText);
       if(val)populated[k]=(populated[k]||0)+1;
       // User-confirmed acta conventions: P = goalkeeper, C = captain, Num = shirt number.
       // Only count an explicit marker in its own unambiguous column.
       if(!["goalkeeper","captain","number"].includes(k)||columns.filter(x=>x===k).length!==1)return;
       const marker=k==="goalkeeper"?"p":k==="captain"?"c":null;
       const status=k==="number"?(/^\d{1,3}$/.test(val)?"numeric":val?"other":"blank"):(val===marker?"marked":!val?"blank":"other");
       const bump=dest=>{const d=dest[k]||(dest[k]={});d[status]=(d[status]||0)+1};
       bump(markerCoverage);if(links===1)bump(linkedMarkerCoverage);
     });
   }
   tables.push({columns,rows:rows.length,playerLinks,linkedRows,populated,markerCoverage,linkedMarkerCoverage});
 }
 const labels={};
 for(const e of scope.querySelectorAll('th,h2,h3,h4,dt,label,[title],[aria-label]')){
   if(!visible(e))continue;
   for(const v of [e.innerText,e.title,e.getAttribute('aria-label')]){const k=field(v);if(k)labels[k]=(labels[k]||0)+1}
 }
 return {actaScope:true,classes,tabs,tables,divBlocks,labels,modalClassCounts,modalDataAttributes,playerLinks:playerLinksTotal,uniquePlayerIds:ids.size,matchContextLinks,rows:tables.reduce((n,t)=>n+t.rows,0)+divBlocks.reduce((n,t)=>n+t.rows,0)};
}"""

ACTA_CAPTURE=r"""({league,mode})=>{
 const vis=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const norm=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[.,]/g,' ').replace(/\s+/g,' ').trim();
 const modal=[...document.querySelectorAll('.sidgad-match-modal')].filter(vis);
 if(modal.length!==1)return {rows:[],shapes:{},sideEvidence:{}};
 const scope=modal[0],text=e=>String(e?.innerText||'').replace(/\s+/g,' ').trim();
 const teams={home:text(scope.querySelector('.sidgad-modal-team.sidgad-local .sidgad-modal-team-name')),away:text(scope.querySelector('.sidgad-modal-team.sidgad-visit .sidgad-modal-team-name'))};
 const fields={startingFive:/^5i$/,playerCategory:/^cat$/,penalties:/^(pen|pe)$/,directFreeHits:/^fd$/,foulsCommitted:/^f\s*->$/,foulsReceived:/^f\s*<-$/,number:/^(num|numero|dorsal|nº)$/,goalkeeper:/^(p|porter|portero|portera)$/,captain:/^(c|capita|capitana|capitan)$/,goals:/^(g|gol|gols|goles)$/,assists:/^(a|as|assistencies|asistencias)$/,yellowCards:/^(ta|targetes grogues|tarjetas amarillas)$/,blueCards:/^(tb|targetes blaves|tarjetas azules)$/,redCards:/^(tr|targetes vermelles|tarjetas rojas)$/};
 const field=c=>{
   const values=[text(c),c.title,c.getAttribute('aria-label'),...Array.from(c.querySelectorAll('[title],[aria-label],img[alt]')).flatMap(e=>[e.title,e.getAttribute('aria-label'),e.getAttribute('alt')])];
   const iconFields={yellowCards:'.acta-hp-card.card-yellow',blueCards:'.acta-hp-card.card-blue',redCards:'.acta-hp-card.card-red'};
   const iconKeys=Object.entries(iconFields).filter(([k,selector])=>c.matches(selector)||c.querySelector(selector)).map(([k])=>k);
   const keys=[...new Set([...values.flatMap(v=>Object.keys(fields).filter(k=>fields[k].test(norm(v)))),...iconKeys])];
   return keys.length===1?keys[0]:'unknown';
 };
 const header=tb=>tb.querySelector('thead tr:last-child')||[...tb.rows].find(r=>[...r.cells].some(c=>c.tagName==='TH'));
 const expand=(row,fn)=>[...row.cells].flatMap(c=>Array(Math.max(1,c.colSpan)).fill(fn(c)));
 const get=(cols,cells,k)=>cols.filter(x=>x===k).length===1?cells[cols.indexOf(k)]:null;
 const val=c=>c===null?null:norm(text(c));
 const integer=c=>c&&/^\d{1,3}$/.test(val(c))?Number(val(c)):null;
 const shape={},sideEvidence={},out=[];
 const bump=(o,k)=>o[k]=(o[k]||0)+1;
 const sideFor=tb=>{
   // Require exact team label in a one-roster ancestor, not just table order.
   for(let p=tb.parentElement;p&&p!==scope;p=p.parentElement){
     if(p.querySelectorAll('.sidgad-roster-table').length!==1)break;
     const candidates=[...p.querySelectorAll('.sidgad-team-roster-header,.sidgad-modal-team-name,.sidgad-team-link')].filter(vis);
     const matches=Object.keys(teams).filter(k=>teams[k]&&candidates.some(e=>[e,...e.querySelectorAll('*')].some(x=>norm(text(x))===norm(teams[k]))));
     if(matches.length===1)return {side:matches[0],method:'exact_team_header'};
   }
   return {side:null,method:'unresolved'};
 };
 const tables=mode==='summary'?[...scope.querySelectorAll('.sidgad-roster-table')]:[...scope.querySelectorAll('.sidgad-acta-hoja table')];
 for(const tb of tables.filter(vis)){
   const h=header(tb);if(!h)continue;
   const cols=expand(h,field);
   if(!cols.includes('number')||!cols.includes('goalkeeper'))continue;
   const binding=mode==='summary'?sideFor(tb):{side:null,method:'official'};
   bump(sideEvidence,binding.method);
   for(const row of [...tb.rows].filter(r=>r!==h&&vis(r)&&[...r.cells].some(c=>c.tagName==='TD'))){
     const cells=expand(row,c=>c);
     bump(shape,cols.length+':'+cells.length);
     if(cells.length!==cols.length||[...row.cells].some(c=>c.rowSpan!==1))continue;
     const shirt=integer(get(cols,cells,'number'));
     if(shirt===null)continue;
     const p=val(get(cols,cells,'goalkeeper')),c=val(get(cols,cells,'captain'));
     const stats={};for(const k of ['goals','assists','yellowCards','blueCards','redCards','penalties','directFreeHits','foulsCommitted','foulsReceived']){
       const n=integer(get(cols,cells,k));if(n!==null)stats[k]=n;
     }
     const r={shirtNumber:shirt,stats};
     // Preserve exact visible cells, including blank values. Do not invent a zero.
     const raw={};const labels={number:'Núm.',goalkeeper:'P',captain:'C',startingFive:'5i',playerCategory:'Cat',goals:'G',assists:'As',penalties:'PEN',directFreeHits:'FD',foulsCommitted:'F→',foulsReceived:'F←',yellowCards:'TA',blueCards:'TB',redCards:'TR'};
     for(const [k,label] of Object.entries(labels)){const cell=get(cols,cells,k);if(cell){const value=text(cell);if(value.length<=32&&/^[\p{L}\p{N}\s.,:/+\-✓✔×]*$/u.test(value))raw[label]=value}}
     if(Object.keys(raw).length)r.rawFields=raw;
     const starting=get(cols,cells,'startingFive'),category=get(cols,cells,'playerCategory');
     if(starting&&/^(?:5i|x|1|si|sí|✓|✔)$/i.test(text(starting)))r.startingFive=true;
     else if(starting&&/^(?:0|no)$/i.test(text(starting)))r.startingFive=false;
     if(category&&/^[\p{L}\p{N} .-]{1,24}$/u.test(text(category)))r.playerCategory=text(category);
     if(p==='p'||p==='')r.position=p==='p'?'goalkeeper':'field';
     if(c==='c'||c==='')r.captain=c==='c';
     if(mode==='summary'){
       const links=[...row.querySelectorAll('a.sidgad-player-link[href]')].filter(vis).map(a=>{
         try{const u=new URL(a.getAttribute('href'),document.baseURI);const id=u.searchParams.get('jugador');
           if(u.protocol==='https:'&&/^(www\.)?hockeypatines\.fep\.es$/.test(u.hostname)&&/^[1-9]\d*$/.test(id||''))return {id,a};
         }catch{}return null;
       }).filter(Boolean);
       if(links.length!==1)continue;
       const {id,a}=links[0],last=text(a.querySelector('.sidgad-player-last')),first=text(a.querySelector('.sidgad-player-first'));
       r.playerId=id;r.name=first&&last?first+' '+last:text(a);
       r.nameKeys=[...new Set([norm(r.name),norm(text(a)),norm(last+' '+first),norm(first+' '+last),norm(a.querySelector('.sidgad-player-first')?.textContent+' '+a.querySelector('.sidgad-player-last')?.textContent)].filter(x=>x&&!x.includes('undefined')))];
       r.side=binding.side;r.teamName=binding.side?teams[binding.side]:null;
       // Captain badge is structural evidence only until its P/C meaning is confirmed.
       r.captainBadge=!!row.querySelector('.sidgad-captain-badge');
       out.push(r);
     }else{
       // Official acta has no IDs. Only match exact name cell + shirt number.
       r.nameKeys=[...new Set([...row.cells].flatMap(x=>[norm(text(x)),norm(x.textContent),norm([...x.childNodes].map(n=>n.textContent).join(' '))]).filter(x=>x&&/[a-z]/.test(x)))];
       out.push(r);
     }
   }
 }
 return {rows:out,shapes:shape,sideEvidence};
}"""

def clean(value: object) -> str:
    return re.sub(r"\s+", " ", str(value if value is not None else "")).strip()

def norm(value: object) -> str:
    return re.sub(r"[^A-Z0-9]+", " ", "".join(c for c in unicodedata.normalize("NFD", clean(value)) if unicodedata.category(c) != "Mn").upper()).strip()

def slug(value: object) -> str:
    return norm(value).lower().replace(" ", "-")

def category_name(name: str) -> str:
    return re.sub(r"\s+GRUP\s+[A-Z0-9]+\b", "", re.sub(r"\s+(?:OR|PLATA|BRONZE)\s+\d+\b", "", name, flags=re.I), flags=re.I).strip()

def competition_name(name: str) -> str:
    return re.sub(r"\s+GRUP\s+[A-Z0-9]+\b", "", re.sub(r"\s+(OR|PLATA|BRONZE)\s+\d+\b", r" \1", name, flags=re.I), flags=re.I).strip()

def pair_mobile_names(wide, mobile):
    """Només relacionar files del mateix grup amb posició i estadístiques iguals."""
    narrow={}
    for group in mobile:
        narrow.setdefault(norm(group.get('name')),[]).append(group)
    pairs=0
    for group in wide:
        candidates=narrow.get(norm(group.get('name')),[])
        if len(candidates)!=1:continue
        rows=group.get('rows',[])
        short_rows=candidates[0].get('rows',[])
        if len(rows)!=len(short_rows):continue
        short_by_pos={str(r.get('pos')):r for r in short_rows}
        if len(short_by_pos)!=len(rows):continue
        fields=('played','points','gf','ga','difference')
        if any(str(r.get('pos')) not in short_by_pos or
               any(str(r.get(k))!=str(short_by_pos[str(r['pos'])].get(k)) for k in fields) or
               any(str(r.get('stats',{}).get(k))!=str(short_by_pos[str(r['pos'])].get('stats',{}).get(k)) for k in ('PTS','PJ','PG','PE','PP','GF','GC','DIF','SAN')) or
               (r.get('teamId') and short_by_pos[str(r['pos'])].get('teamId') and r['teamId']!=short_by_pos[str(r['pos'])]['teamId']) for r in rows):continue
        for r in rows:
            other=short_by_pos[str(r['pos'])]
            if not r.get('teamId') and other.get('teamId'):r['teamId']=other['teamId']
            short=clean(other.get('team'))
            if norm(short)!=norm(r.get('team')) and re.fullmatch(r'[A-ZÀ-Ü0-9][A-ZÀ-Ü0-9 .-]{0,14}',short) and len(norm(short).replace(' ',''))>=2:
                r['shortTeam']=short
                r['shortTeamSource']='RFEP-classificacions-vertical'
                pairs+=1
    return pairs

def pair_header_names(groups, header):
    """Use exact official logo path; shared logos require an explicit full-name hint."""
    rows=[r for g in groups for r in g.get('rows',[])]
    count=0
    for r in rows:
        key=r.get('teamLogo')
        if not key:continue
        same_rows=[x for x in rows if x.get('teamLogo')==key]
        candidates=[x for x in header if x.get('logo')==key]
        # A header title/alt that explicitly names the team can disambiguate.
        named=[x for x in candidates if norm(x.get('fullHint'))==norm(r.get('team'))]
        if len(same_rows)>1:
            if len([x for x in same_rows if norm(x.get('team'))==norm(r.get('team'))])!=1:continue
            candidates=named
        elif named:
            candidates=named
        codes={norm(x.get('shortTeam')):clean(x.get('shortTeam')) for x in candidates
               if norm(x.get('shortTeam')) and norm(x.get('shortTeam'))!=norm(r.get('team'))}
        if len(codes)!=1:continue
        short=next(iter(codes.values()))
        if r.get('shortTeam') and norm(r['shortTeam'])!=norm(short):
            r.pop('shortTeam',None)
            r.pop('shortTeamSource',None)
            continue
        if not r.get('shortTeam'):
            r['shortTeam']=short
            r['shortTeamSource']='RFEP-classificacions-capcalera'
            count+=1
    return count

def check_row(row: dict) -> None:
    if not isinstance(row,dict) or not clean(row.get("team")):
        raise ValueError("Fila sense equip")
    stats=row.get("stats") or {}
    def num(key, alias):
        value=clean(row.get(key) if key else stats.get(alias))
        if not re.fullmatch(r"-?\d+",value):
            raise ValueError("Camp numèric absent: "+(key or alias))
        return int(value)
    played=num("played", "PJ")
    gf=num("gf", "GF")
    ga=num("ga", "GC")
    diff=num("difference", "DIF")
    num("points", "PTS")
    wins = num(None,"PG");ties=num(None,"PE");loss=num(None,"PP")
    if played != wins+ties+loss or gf-ga != diff:
        raise ValueError("Estadístiques incoherents per a "+clean(row.get("team")))

TIME = re.compile(r"^(?:P([12])\s*)?(\d{1,2}:\d{2})$", re.I)
PERIOD_HEADER = re.compile(r"^PERIO(?:DE|DO)\s*([12])$", re.I)

def incident_norm(value):
    return " ".join("".join(c for c in unicodedata.normalize("NFD", str(value or "")) if unicodedata.category(c) != "Mn").upper().split())

def incident_id(season, fixture, item):
    values = [season, fixture.get("internalId") or (fixture.get("leagueId") and fixture.get("matchId") and (str(fixture["leagueId"]) + "|" + str(fixture["matchId"]))) or internal_match_id(season, fixture), item["event"], item["period"], item["matchClock"], item["team"], item["player"], item["score"], str(item["ordinal"])]
    material = "|".join(incident_norm(v).replace("|", "/") for v in values)
    return hashlib.sha256(material.encode()).hexdigest()

def parse_incidents(text, fixture, *, season="2026/2027", observed_at=None):
    lines = [re.sub(r"\s+", " ", line).strip() for line in str(text or "").splitlines()]
    incidence_markers = {"INCIDENCIES", "INCIDENTS", "INCIDENCIAS", "PLAY BY PLAY", "JUGADA A JUGADA"}
    start = next((i for i, line in enumerate(lines) if incident_norm(line) in incidence_markers), None)
    if start is None: return []
    blocks, current = [], None
    current_period = ""
    for line in lines[start + 1:]:
        normalized = incident_norm(line)
        period_header = PERIOD_HEADER.match(normalized)
        if period_header:
            current_period = period_header.group(1)
        stamp = TIME.match(normalized)
        if stamp:
            if current: blocks.append(current)
            period = stamp.group(1) or current_period
            if not period:
                current = None
                continue
            current = {"period": "P" + period, "matchClock": stamp.group(2), "lines": []}
        elif current: current["lines"].append(line)
    if current: blocks.append(current)
    output, counts = [], Counter()
    for block in blocks:
        event_prefix = r"^(GOL|GOAL|TARGETA|TARJETA|YELLOW CARD|BLUE CARD|RED CARD|CARD|FALTA DIRECTA|DIRECT FOUL|DIRECT FREE HIT)\b"
        desc = next((line for line in block["lines"] if re.match(event_prefix, incident_norm(line))), "")
        label = incident_norm(desc)
        if label.startswith(("FALTA DIRECTA", "DIRECT FOUL", "DIRECT FREE HIT")): event = "directFoul"
        elif label.startswith(("TARGETA", "TARJETA", "YELLOW CARD", "BLUE CARD", "RED CARD", "CARD")): event = "card"
        elif label.startswith(("GOL", "GOAL")) and not any(x in label for x in ("ANUL", "ANUL·LAT", "NO VALID", "VOID")): event = "goal"
        else: continue
        team = re.sub(r"^(?:FALTA DIRECTA(?: PER A| PARA)?|DIRECT FOUL|DIRECT FREE HIT|TARGETA(?: GROGA| BLAVA| VERMELLA)?|TARJETA(?: AMARILLA| AZUL| ROJA)?|YELLOW CARD|BLUE CARD|RED CARD|CARD|GOL|GOAL)\s*", "", desc, flags=re.I).strip()
        player = next((line.strip() for line in block["lines"] if re.match(r"^#\s*\d+\b", line)), "")
        score = next((re.sub(r"\s+", "", line) for line in block["lines"] if re.fullmatch(r"\s*\d{1,2}\s*[-–:]\s*\d{1,2}\s*", line)), "")
        signature = (event, block["period"], block["matchClock"], incident_norm(team), incident_norm(player), score)
        counts[signature] += 1
        item = {"event": event, "period": block["period"], "matchClock": block["matchClock"], "team": team[:100], "player": player[:100], "score": score[:10], "ordinal": counts[signature]}
        # Conservar la descripció oficial i el color sense alterar l'ID del push.
        item["description"] = desc[:180]
        if event == "card":
            item["cardType"] = ("blue" if any(v in label for v in ("BLAVA", "AZUL", "BLUE")) else
                                "red" if any(v in label for v in ("VERMELLA", "ROJA", "RED")) else
                                "yellow" if any(v in label for v in ("GROGA", "AMARILLA", "YELLOW")) else "")
        item["eventId"] = incident_id(season, fixture, item)
        item["observedAt"] = observed_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        output.append(item)
    return output

def internal_match_id(season, fixture):
    identity = [season] + [incident_norm(fixture.get(k)) for k in ("iso", "time", "competition", "home", "away")]
    if not all(identity[1:]): return ""
    digest = hashlib.sha256("|".join(identity).encode()).hexdigest()
    return "rfep:" + digest

matches=SimpleNamespace(JS_CALENDAR=JS_CALENDAR,JS_DIRECTE=JS_DIRECTE,JS_LEAGUES=JS_LEAGUES,JS_CLUB_LOGOS=JS_CLUB_LOGOS)
standings=SimpleNamespace(JS_EXTRACT=STANDINGS_EXTRACT,clean=clean,norm=norm,slug=slug,category_name=category_name,competition_name=competition_name,pair_mobile_names=pair_mobile_names,pair_header_names=pair_header_names,check_row=check_row)
players=SimpleNamespace(DISCOVER=ROSTER_DISCOVER,EXTRACT=ROSTER_EXTRACT,PROFILE_DIAG=PROFILE_DIAG)
acta=SimpleNamespace(PROBE=ACTA_PROBE,CAPTURE=ACTA_CAPTURE)
