#!/usr/bin/env python3
"""ZonaOK: capturadors independents FECAPA via Chromium/Playwright.

  collect --mode {agenda,directe,actes} --capture ... --report ...
  merge   --mode {agenda,directe,actes} --capture ... --output ...

No depèn de Safari ni API privada. Genera enllaços oficials com a candidats,
mai afirma que una acta estigui publicada sense verificar-la.
Publicació explícita i separada per GitHub Actions, amb diagnòstics.
"""
from __future__ import annotations

import argparse
from functools import lru_cache
import asyncio
import json
import os
import re
import sys
import subprocess
import unicodedata
from datetime import datetime, timezone, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from urllib.parse import parse_qs, urlparse

ROOT = 'https://www.hoqueipatins.fecapa.cat/'
CANONICAL = Path('zonaok-tots-partits.json')
AGENDA_URL = ROOT+'ag/'
SEASON = '2026/2027'
SEASON_FROM, SEASON_TO = '2026-07-01', '2027-06-30'
VALID_HOSTS = {'www.hoqueipatins.fecapa.cat', 'hoqueipatins.fecapa.cat'}
LOOKBACK_DAYS = 7
DIRECTE_LOOKAHEAD_DAYS = 2
FAVOURITE_LEAGUES = ('4789','4786','4784')
# Mateix màxim que admet el lector d'index.html. Permet tota la temporada.
MAX_LEGACY_ACTA_FIXTURES = 20000


def local_today():
    return datetime.now(ZoneInfo('Europe/Madrid')).date()


def recent_start():
    return (local_today()-timedelta(days=LOOKBACK_DAYS)).isoformat()


def in_recent_window(row):
    return recent_start() <= clean(row.get('iso')) <= (local_today()+timedelta(days=DIRECTE_LOOKAHEAD_DAYS)).isoformat()


def archived_complete(row):
    # Només es congela un partit quan el marcador és numèric i l'acta
    # ha estat verificada realment. Un simple enllaç NO és una acta.
    return (clean(row.get('iso')) < recent_start() and score_tuple(row)
            and row.get('actaState')=='available')


def parse_integer(text, name):
    try:
        n=int(str(text))
    except ValueError as exc:
        raise ValueError(f'{name} ha de ser un enter') from exc
    if n < 0:raise ValueError(f'{name} no pot ser negatiu')
    return n


def select_league_batch(ids, args, previous, diagnostic):
    ids=sorted(set(ids),key=int)
    if args.scope=='full':
        old_state=previous.get('sources',{}).get('agenda',{})
        # The V2 cursor was advanced even for generic, unverified 532-row
        # pages. Do not trust that historical cursor without V3 verification.
        trustworthy='pendingLeagueIds' in old_state or 'verifiedLeagues' in old_state
        offset=(int(old_state.get('nextFullOffset') or 0) if trustworthy else 0) if args.offset=='auto' else parse_integer(args.offset,'offset')
        if offset>=len(ids) and args.offset=='auto':
            pending=[x for x in old_state.get('pendingLeagueIds',[]) if x in ids]
            selected=pending[:args.limit] if args.limit else pending
            cursor=offset
            retry_pending=True
        else:
            selected=ids[offset:offset+args.limit] if args.limit else ids[offset:]
            cursor=min(len(ids),offset+len(selected))
            retry_pending=False
        meta={'scope':'full','offset':offset,'selectedLeagueIds':selected,'catalogueLeagues':len(ids),
              'nextFullOffset':cursor,'fullCompleted':False,'retryPending':retry_pending}
    else:
        open_ids={clean(r.get('leagueId')) for r in previous.get('matches',[])
                  if clean(r.get('iso')) >= recent_start()}
        active=[x for x in ids if x in open_ids]
        other=[x for x in ids if x not in open_ids]
        # Els finals sense IDP són els pendents prioritaris: tornar a llegir
        # aquestes lligues permet descobrir l'ID només al calendari oficial.
        pending_idp={}
        for row in previous.get('matches',[]):
            if not isinstance(row,dict):continue
            lid=clean(row.get('leagueId'))
            status=clean(row.get('status'))
            is_final=bool(re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',status,re.I))
            if (lid in ids and not clean(row.get('matchId')) and score_tuple(row)
                    and is_final and clean(row.get('iso'))<=local_today().isoformat()):
                pending_idp[lid]=max(clean(row.get('iso')),pending_idp.get(lid,''))
        idp_priority=[lid for lid,_ in sorted(pending_idp.items(),key=lambda item:item[1],reverse=True)]
        pinned=idp_priority+[x for x in FAVOURITE_LEAGUES if x in ids and x not in idp_priority]
        pool=[x for x in active+other if x not in pinned]
        offset=int(previous.get('sources',{}).get('agenda',{}).get('nextFastOffset') or 0)
        if pool:offset%=len(pool)
        take=max(0,args.limit-len(pinned)) if args.limit else len(pool)
        selected=pinned+(pool[offset:offset+take] + pool[:max(0,offset+take-len(pool))]
                         if pool and take else [])
        next_offset=(offset+take)%len(pool) if pool else 0
        meta={'scope':'fast','offset':offset,'selectedLeagueIds':selected,
              'catalogueLeagues':len(ids),'nextFastOffset':next_offset,
              'activeLeagues':len(active)}
    diagnostic['selection']=meta
    return selected,meta


def clean(s):
    return re.sub(r'\s+', ' ', str(s or '')).strip()


def norm(s):
    return re.sub(r'[^A-Z0-9]+', ' ', ''.join(ch for ch in unicodedata.normalize('NFD',clean(s)) if unicodedata.category(ch)!='Mn').upper()).strip()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')


def check_when(s):
    if not isinstance(s, str): raise ValueError('capturedAt absent')
    try:
        d = datetime.fromisoformat(s.replace('Z','+00:00'))
        if d.utcoffset() is None: raise ValueError('capturedAt sense zona horària')
        return d
    except (ValueError, TypeError): raise ValueError('capturedAt invàlid') from None


def check_iso(d):
    try:
        v=datetime.fromisoformat(d).date()
        return v.isoformat()==d and (SEASON_FROM<=d<=SEASON_TO or d=='2027-10-08')  # Data explícita FECAPA confirmada 28/11/2026
    except (TypeError, ValueError): return False


def check_time(t):
    return isinstance(t,str) and bool(re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', t))


def valid_url(value):
    try:
        parsed=urlparse(str(value))
        return parsed.scheme=='https' and parsed.hostname in VALID_HOSTS
    except Exception: return False


def make_match_url(league, matchid):
    if not re.fullmatch(r'\d{4,6}',str(league)) or not re.fullmatch(r'\d{4,10}',str(matchid)):
        return ''
    # Ruta ja usada per ZonaOK amb FECAPA; la presència no prova que hi hagi acta.
    return ROOT+f'?liga={league}&vista=calendar&partido={matchid}'


def official_match_url(url, league='', matchid=''):
    if not valid_url(url):return False
    parsed=urlparse(url)
    q=parse_qs(parsed.query)
    if not re.fullmatch(r'\d{4,10}', str(q.get('partido',[''])[0])): return False
    if not re.fullmatch(r'\d{4,6}', str(q.get('liga',[''])[0])): return False
    if league and q.get('liga',[''])[0]!=str(league):return False
    if matchid and q.get('partido',[''])[0]!=str(matchid):return False
    return True


# DOM de /ag/. Inspirat en el lector real de la drecera de ZonaOK; no fa cap
# suposició sobre la quantitat de clubs, ni sobre la posició de les columnes.
JS_AGENDA = r"""() => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim();
  const N=x=>C(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const txt=x=>C(x?.innerText||x?.textContent||'');
  const clubLogos=Object.create(null);
  const addClubLogo=(name,src)=>{
    const label=C(name);if(!label||!src)return;
    try{
      const u=new URL(src,location.href);
      if(u.protocol!=='https:'||u.hostname!=='sidgad.cloud'||
         !/^\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(u.pathname))return;
      clubLogos[label]=u.href;
    }catch(_){}
  };
  // FECAPA relaciona els escuts amb els noms complets als atributs alt/title.
  for(const img of document.querySelectorAll('img[src]'))
    addClubLogo(img.getAttribute('alt')||img.getAttribute('title'),img.getAttribute('src'));
  const isoDate=v=>{
    v=C(v); let m, iso='';
    if(m=v.match(/\b(20\d{2})-(\d\d)-(\d\d)\b/))iso=m[0];
    else if(m=v.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](20\d{2})\b/))iso=`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    else if(m=v.match(/\b(\d{1,2})[/.\-](\d{1,2})\b/)){
      const y=+m[2]>=7?'2026':'2027';
      iso=`${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    }
    const d=new Date(iso+'T12:00:00Z');
    return !Number.isNaN(+d) && d.toISOString().slice(0,10)===iso &&
      ((iso>='2026-07-01' && iso<='2027-06-30') || iso==='2027-10-08')?iso:'';
  };
  const time=v=>{const m=C(v).match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);return m?m[1].padStart(2,'0')+':'+m[2]:'';};
  const score=v=>{const m=C(v).match(/(?:^|\s)(\d{1,3})\s*[-–:]\s*(\d{1,3})(?:\s|$)/);return m?[+m[1],+m[2]]:[null,null];};
  // La taula /ag/ té capçaleres amb colspan: "Local" i "Visitant"
  // ocupen dues cel·les cadascun (logo buit + nom). Indexar les 7
  // capçaleres com si fossin 7 <td> desplaça totes les dades.
  const headerColumns=tr=>{
    let start=0;
    return [...tr.querySelectorAll(':scope > th, :scope > td')].map(h=>{
      const span=Math.max(1,Number(h.colSpan)||1);
      const item={header:N(txt(h)),start,end:start+span};start+=span;return item;
    });
  };
  const rowColumns=tr=>{
    const values=[];
    for(const cell of tr.querySelectorAll(':scope > th, :scope > td')){
      const span=Math.max(1,Number(cell.colSpan)||1);
      values.push(cell);
      // Les cel·les combinades del cos es repeteixen per cobrir l'índex visual.
      for(let j=1;j<span;j++)values.push(cell);
    }
    return values;
  };
  const choose=(cells,header)=>{
    if(!header)return '';
    const contents=cells.slice(header.start,header.end).map(txt).filter(Boolean);
    // En grups logo+nom, no prenem el <td> buit de la imatge.
    return contents.length?contents[contents.length-1]:'';
  };
  const logo=(cells,header)=>{
    if(!header)return '';
    const src=cells.slice(header.start,header.end).map(x=>x?.querySelector('img[src]')?.getAttribute('src')).find(Boolean)||'';
    try{const u=new URL(src,location.href);return u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&
      /^\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(u.pathname)?u.href:'';}catch(_){return '';}
  };
  // /ag/ és ÚNICAMENT la font d'horaris, equips, pista i marcadors.
  // No es llegeixen IDP, lliga ni actes de cap URL, atribut o clic d'aquesta taula.
  // Per fer-ho s'usen EXCLUSIVAMENT les vistes de calendari de competició.
  const rows=[],sampleValidAttributes=[];
  let recognized=0,examined=0,invalid=0,invalidDate=0,invalidTeams=0;
  for(const table of document.querySelectorAll('table')){
    const trs=[...table.querySelectorAll('tr')];
    const head=table.querySelector('thead tr')||trs.find(tr=>tr.querySelector('th'));
    if(!head)continue;
    const h=headerColumns(head),find=re=>h.find(v=>re.test(v.header));
    const date=find(/^(DATA|DIA|DATE|FECHA)/),hour=find(/^(HORA|HOUR)/);
    const home=find(/(^| )(EQUIP LOCAL|EQUIPO LOCAL|LOCAL|CASA|HOME)( |$)/);
    const away=find(/VISITANT|VISITANTE|VISITOR|AWAY/);
    const comp=find(/COMPET|CATEG|LLIGA|LIGA/),result=find(/RESULT|MARCADOR|SCORE/);
    const venue=find(/PISTA|PAVELL|INSTAL|LLOC|SEU|PABELL/),status=find(/ESTAT|ESTADO|STATUS/);
    if(!home||!away||!date||!hour)continue;
    recognized++;
    const group=txt(table.closest('.sidgad-liga-grupo,section')?.querySelector('h2,h3,.sidgad-liga-header-separador')||table.caption);
    for(const tr of trs.slice(trs.indexOf(head)+1)){
      const cells=rowColumns(tr);if(!cells.length)continue;
      examined++;
      const homeName=choose(cells,home),awayName=choose(cells,away);
      // A club may share its name with the venue (e.g. Vendrell).
      // A structurally incomplete row must never shift the venue into a team column.
      if(cells.length<h[h.length-1].end){invalid++;invalidTeams++;continue;}
      const invalidTeam=name=>!N(name)||/^(?:PAVELLO|PABELLON|POLIESPORTIU|POLIDEPORTIVO|PISTA|MUNICIPAL D ESPORTS)(?: |$)/.test(N(name))||/^(?:DESCANSA|DESCANS|VACANT|VACANTE|BAIXA|RETIRAT|RETIRADO)$/.test(N(name));
      if(invalidTeam(homeName)||invalidTeam(awayName)||N(homeName)===N(awayName)){invalid++;invalidTeams++;continue;}
      const iso=isoDate(choose(cells,date)),start=time(choose(cells,hour));
      if(!iso||!start){invalid++;invalidDate++;continue;}
      const s=score(choose(cells,result));
      if(sampleValidAttributes.length<8)sampleValidAttributes.push({
        iso,competition:choose(cells,comp)||group,
        param_game:C(tr.getAttribute('param_game')).slice(0,120),
        fecha:C(tr.getAttribute('fecha')).slice(0,80),
        hasOnclick:tr.hasAttribute('onclick')
      });
      const homeLogo=logo(cells,home),awayLogo=logo(cells,away);
      addClubLogo(homeName,homeLogo);addClubLogo(awayName,awayLogo);
      rows.push({iso,time:start,competition:choose(cells,comp)||group,
        home:homeName,away:awayName,homeScore:s[0],awayScore:s[1],
        venue:choose(cells,venue),homeLogo,awayLogo,
        leagueId:'',matchId:'',actaUrl:'',status:choose(cells,status)||(/AJORN|APLAZ|SUSP|CANCEL|ANUL/i.test(choose(cells,result))?choose(cells,result):'')});
    }
  }
  return {rows,clubLogos,counts:{tables:document.querySelectorAll('table').length,
    recognizedTables:recognized,examined,invalid,invalidDate,invalidTeams,
    exported:rows.length,withReliableIDs:0,sampleValidAttributes}};
}"""

JS_CLUB_LOGOS = r"""() => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim();
  const out=Object.create(null);
  for(const img of document.querySelectorAll('img[src]')){
    const name=C(img.getAttribute('alt')||img.getAttribute('title')||'');
    const src=img.getAttribute('src')||'';
    if(!name||!src)continue;
    try{
      const u=new URL(src,location.href);
      if(u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&
         /^\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(u.pathname))
        out[name]=u.href;
    }catch(_){}
  }
  return out;
}"""


JS_DIRECTE = r"""(territory) => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim(),T=x=>C(x?.innerText||x?.textContent||'');
  const N=x=>C(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const root=document.querySelector('#sidgad-seccion-partidos');
  const seasonText=T(document.querySelector('#sidgad-season-selector')?.selectedOptions?.[0]);
  const m=seasonText.match(/(20\d{2})\s*[\/-]\s*(20\d{2})/);
  if(!root)return {rows:[],errors:['No apareix la secció En directe'],seasonText};
  if(!m||m[1]!=='2026'||m[2]!=='2027')return {rows:[],errors:['Temporada no verificada: '+seasonText],seasonText};
  const logo=side=>{const src=side?.querySelector('img[src]')?.getAttribute('src')||'';try{const u=new URL(src,location.href);return u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&/^\/fecapa\/images\/logos_clubes\/\d+\.png$/i.test(u.pathname)?u.href:'';}catch(_){return '';}};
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
    for(const attr of ['idp','partidoId','partitId'])if(/^\d{4,10}$/.test(el.dataset?.[attr]||''))matchId=el.dataset[attr];
    for(const anchor of el.querySelectorAll('a[href]')){
      const raw=anchor.getAttribute('href')||'';
      const match=raw.match(/fecapa_gr_(\d{4,10})_|(?:idp|partido|partit|match)(?:=|\/|_)(\d{4,10})/i);
      if(match&&!matchId)matchId=match[1]||match[2];
      try{const u=new URL(raw,location.href);if(u.protocol!=='https:'||!/^(?:www\.)?hoqueipatins\.fecapa\.cat$/i.test(u.hostname))continue;
        if(/^\d{4,6}$/.test(u.searchParams.get('liga')||''))leagueId=u.searchParams.get('liga');
        if(/^\d{4,10}$/.test(u.searchParams.get('partido')||'')&&/^\d{4,6}$/.test(u.searchParams.get('liga')||''))actaUrl=u.href;
      }catch(_){}
    }
    // Real NC live cards use sidgad-estado-directo, not the preview/final tag.
    // Only explicit official period/interval states are treated as live.
    const liveState=T(el.querySelector('.sidgad-estado-directo'));
    const tag=T(el.querySelector('.sidgad-status-tag'));
    const suspended=[tag,liveState,raw].find(v=>/AJORN|APLAZ|SUSP|CANCEL|ANUL/i.test(N(v)));
    const status=suspended||(/^(PERIODE [12]|PERIODO [12]|DESCANS|DESCANSO)$/.test(N(liveState))?'EN JOC':(tag||liveState));
    rows.push({iso,time:dt[3].padStart(2,'0')+':'+dt[4],competition,home,away,
      homeScore:sm?+sm[1]:null,awayScore:sm?+sm[2]:null,
      homeLogo:logo(h),awayLogo:logo(a),matchId,leagueId,actaUrl,venue:'',
      round:T(a?.querySelector('.sidgad-equipo-sub')),status:status});
  }
  return {rows,counts:{examined,invalid,exported:rows.length,territoryMatched},errors,seasonText,headers:[...headers].slice(0,40),scoreFormats:[...scoreFormats]};
}"""

# A calendari recuperem ÚNICAMENT URLs reals que el DOM de FECAPA enllaça;
# no generem links amb IDs trobats a scripts ni suposem que un partit té acta.
JS_ACTES = r"""() => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim();
  const out=[];
  for(const a of document.querySelectorAll('a[href]')){
    try {
      const u=new URL(a.getAttribute('href')||'',location.href);
      if(u.protocol!=='https:'||!/^(?:www\.)?hoqueipatins\.fecapa\.cat$/i.test(u.hostname))continue;
      const league=u.searchParams.get('liga')||'',id=u.searchParams.get('partido')||'';
      if(!/^\d{4,6}$/.test(league)||!/^\d{4,10}$/.test(id))continue;
      const tr=a.closest('tr,.sidgad-partido-fila,.sidgad-partido');
      const cells=tr?[...tr.querySelectorAll('td')].map(x=>C(x.innerText||x.textContent)):[];
      out.push({league,id,url:u.href,context:C(tr?.innerText||'').slice(0,350),cells});
    }catch(_){}
  }
  return {rows:out};
}"""

JS_LEAGUES = r"""() => {
  const ids=new Set();
  const parse=x=>{try{const u=new URL(x,location.href);if(!/^(?:www\.)?hoqueipatins\.fecapa\.cat$/i.test(u.hostname))return;
    const id=u.searchParams.get('liga');if(/^\d{4,6}$/.test(id||''))ids.add(id);}catch(_){}};
  for(const a of document.querySelectorAll('a[href]'))parse(a.href);
  for(const s of document.querySelectorAll('select')){
    const label=((s.id||'')+' '+(s.name||'')).toLowerCase();
    for(const o of s.options){parse(o.value);if(/liga|league|competi/.test(label)&&/^\d{4,6}$/.test(o.value||''))ids.add(o.value);}
  }
  return [...ids];
}"""


# Vista de calendari individual: suport per files SIDGAD i taules HTML.
# Si la pàgina no mostra partits, el diagnòstic ho indica i no inventa dades.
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
        const li=raw.match(/[?&]liga=(\d{4,6})\b/i),mi=raw.match(/(?:[?&]partido=|[?&]idp=|fecapa_gr_)(\d{4,10})(?:\b|_)/i);
        if(li&&mi)pairs.add(li[1]+':'+mi[1]);
        try{const u=new URL(raw,location.href);if(u.protocol==='https:'&&/^(?:www\.)?hoqueipatins\.fecapa\.cat$/i.test(u.hostname)){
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
      /^\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(u.pathname)?u.href:'';}catch(_){return '';}
  };
  const rows=[];let examined=0,invalid=0,ambiguousIds=0;
  const leaguesFound=new Set();
  // El calendari REAL es troba a sidgad-calendario-table. En directe és
  // un mòdul global amb sidgad-partido-fila que sovint és ocult.
  const calendarRows=[...document.querySelectorAll('table.sidgad-calendario-table tr')]
    .filter(r=>r.matches('.sidgad-calendario-partido')||r.querySelector('button.sidgad-calendario-action-details[data-match-id],button[data-calendar-action="details"][data-match-id]'));
  let phase='';
  const phases=[...document.querySelectorAll('.sidgad-calendario-fase')];
  for(const node of [...phases,...calendarRows]){
    if(node.matches('.sidgad-calendario-fase')){phase=T(node);continue;}
    examined++;
    const homeSide=node.querySelector('.sidgad-col-equipo-home');
    const awaySide=node.querySelector('.sidgad-col-equipo-away');
    const home=T(homeSide), away=T(awaySide);
    const homeLogo=clubLogo(homeSide), awayLogo=clubLogo(awaySide);
    const date=parsed(T(node.querySelector('.sidgad-col-dia')));
    const time=clock(T(node.querySelector('.sidgad-col-hora')));
    if(!home||!away||N(home)===N(away)||!date||!time){invalid++;continue;}
    // Lliga independent del paràmetre de la pàgina: dos links dels equips
    // dins de la mateixa fila. L'IDP surt del botó de detalls de la fila.
    const teamLinks=[...node.querySelectorAll('.sidgad-col-equipo-home a[href],.sidgad-col-equipo-away a[href]')];
    const linkedLeagues=new Set();
    for(const a of teamLinks){
      try{
        const u=new URL(a.getAttribute('href'),document.baseURI);
        if(u.protocol==='https:'&&/^(?:www\.)?hoqueipatins\.fecapa\.cat$/i.test(u.hostname)&&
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
    const scopedLeague=/^477[45]$/.test(String(league))?String(league):'';
    // A row-local explicit official liga+IDP is valid even when team
    // links are missing. Contradictory or ambiguous row evidence is not.
    const linked=linkedLeagues.size===1&&teamLinks.length>=2?[...linkedLeagues][0]:'';
    const conflict=meta.ambiguous||linkedLeagues.size>1||matchIds.length>1||
      (meta.leagueId&&linkedLeagues.size===1&&!linkedLeagues.has(meta.leagueId));
    const leagueId=conflict?'':(meta.leagueId||linked||(matchIds.length===1?scopedLeague:''));
    const matchId=!conflict&&matchIds.length===1?matchIds[0]:'';
    const actaUrls=new Set();
    if(leagueId&&matchId)for(const a of node.querySelectorAll('a[href]')){
      try{const u=new URL(a.getAttribute('href'),document.baseURI);
        if(u.protocol==='https:'&&/^(?:www\\.)?hoqueipatins\\.fecapa\\.cat$/i.test(u.hostname)&&
           u.searchParams.get('liga')===leagueId&&u.searchParams.get('partido')===matchId)actaUrls.add(u.href);
      }catch(_){}
    }
    const actaUrl=actaUrls.size===1?[...actaUrls][0]:'';
    if(leagueId)leaguesFound.add(leagueId);
    const sc=score(T(node.querySelector('.sidgad-col-resultado')));
    const competition=phase||T(document.querySelector('.sidgad-calendario-fase'))||'';
    const status=T(node.querySelector('.sidgad-status-tag'));
    rows.push({iso:date,time,home,away,competition,leagueId,matchId,
      homeScore:sc[0],awayScore:sc[1],actaUrl,status,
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
      if(!home||!away||N(home)===N(away)||!date||!time){invalid++;continue;}
      const meta=idsFromFixture(el);
      if(meta.ambiguous)ambiguousIds++;
      if(meta.leagueId)leaguesFound.add(meta.leagueId);
      const sc=score(T(el.querySelector('.sidgad-resultado-texto')));
      const comp=T(el.closest('.sidgad-liga-grupo')?.querySelector('.sidgad-liga-header-separador'))||T(document.querySelector('h1,h2'));
      rows.push({iso:date,time,home,away,competition:comp,leagueId:meta.leagueId,matchId:meta.matchId,
        homeScore:sc[0],awayScore:sc[1],actaUrl:'',status:'',venue:''});
    }
  }
  return {rows,count:rows.length,examined,invalid,ambiguousIds,leaguesFound:[...leaguesFound],requestedLeague:league};
}"""


# Captura forense mínima del DOM de FECAPA: útil quan la web canvia de
# components (taules en lloc de targetes), sense guardar el contingut complet.
JS_DOM_DIAGNOSTIC = r"""() => {
  const C=x=>String(x??'').replace(/\s+/g,' ').trim();
  const short=(x,n=300)=>C(x).slice(0,n);
  const tables=[...document.querySelectorAll('table')];
  const cards=[...document.querySelectorAll('.sidgad-partido-fila')];
  const tableBrief=t=>({
    headers:[...t.querySelectorAll('thead tr:first-child th,thead tr:first-child td')].map(x=>short(x.textContent,60)).slice(0,16),
    rows:t.querySelectorAll('tr').length,
    sample:[...t.querySelectorAll('tr')].slice(0,3).map(tr=>({text:short(tr.innerText||tr.textContent,300),
      html:short(tr.outerHTML,1800)}))
  });
  const anchors=[...document.querySelectorAll('a[href]')]
    .filter(a=>/partido|liga=|fecapa_gr_|acta/i.test((a.getAttribute('href')||'')+' '+(a.getAttribute('onclick')||'')))
    .slice(0,12).map(a=>({text:short(a.textContent,80),href:short(a.getAttribute('href'),240),onclick:short(a.getAttribute('onclick'),180)}));
  const onclicks=[...document.querySelectorAll('[onclick]')].slice(0,8)
    .map(a=>({tag:a.tagName,onclick:short(a.getAttribute('onclick'),180)}));
  return {url:location.href,title:short(document.title,140),ready:document.readyState,
    headings:[...document.querySelectorAll('h1,h2,h3,.sidgad-liga-header-separador')].slice(0,10).map(x=>short(x.textContent,120)),
    tables:tables.length,firstTables:tables.slice(0,2).map(tableBrief),cards:cards.length,
    firstCards:cards.slice(0,2).map(x=>short(x.outerHTML,1800)),anchors,onclicks,
    selectors:[...document.querySelectorAll('select')].slice(0,6).map(s=>({id:s.id,name:s.name,value:s.value,selected:short(s.selectedOptions?.[0]?.textContent,120)})),
    bodyPreview:short(document.body?.innerText,360)};
}"""


def verified_league_rows(league_id, card_rows, table_rows):
    """Fail-closed: accept a per-league match only with BOTH official IDs in
    the fixture itself. A generic match list must never be relabelled with the
    requested league merely because its page URL contains ?liga=... .

    The result distinguishes safe rows from foreign or unlinked rows and
    whether the returned DOM is actually scoped to the requested league.
    """
    seen_leagues=set()
    accepted=[]
    missing=foreign=0
    for row in list(card_rows)+list(table_rows):
        if not isinstance(row,dict):continue
        lid=clean(row.get('leagueId'));mid=clean(row.get('matchId'))
        if lid and re.fullmatch(r'\d{4,6}',lid):seen_leagues.add(lid)
        if not mid or not lid:
            missing+=1
            continue
        if lid!=str(league_id):
            foreign+=1
            continue
        copied=dict(row)
        if validate_row(copied,'agenda'):
            if not copied.get('actaUrl'):
                copied['actaUrl']=make_match_url(lid,mid)
            accepted.append(copied)
    # A generic multi-league listing may contain correct matches, but it is
    # never proof that we have traversed the whole league calendar.
    mixed=bool(seen_leagues-{str(league_id)}) or bool(foreign)
    # A specific league has been fully verified only when EVERY extracted
    # fixture can be identified; one tagged match among 532 generic rows is
    # not a league-wide calendar.
    verified=bool(accepted) and not mixed and not missing
    status=('verified' if verified else 'mixed-league-list' if mixed
            else 'partial-identifiers' if accepted else 'unverified')
    return accepted,{'verified':verified,'withIDs':len(accepted),'withoutIDs':missing,
                     'foreignRows':foreign,'seenLeagueIds':sorted(seen_leagues,key=int),
                     'status':status}


def finalize_agenda_selection(selection, checked, previous_sources):
    """Persist a scan cursor AND a separate backlog of unverified leagues.

    Scanning an ID is not the same as verifying a league. We can progress to
    later IDs without silently claiming completeness, and retry unresolved
    IDs after the initial catalogue scan.
    """
    verified={x['leagueId'] for x in checked if x.get('verified')}
    attempted={x['leagueId'] for x in checked}
    previous_pending={str(x) for x in previous_sources.get('pendingLeagueIds',[])
                      if re.fullmatch(r'\d{4,6}',str(x))}
    pending=(previous_pending-verified)|(attempted-verified)
    selection['verifiedLeagueIds']=sorted(verified,key=int)
    selection['failedLeagueIds']=sorted(attempted-verified,key=int)
    selection['pendingLeagueIds']=sorted(pending,key=int)
    selection['verifiedLeagues']=len(verified)
    selection['unverifiedLeagues']=len(attempted-verified)
    if selection.get('scope')=='full':
        selection['fullCompleted']=(selection.get('nextFullOffset',0)>=selection.get('catalogueLeagues',0)
                                     and not pending)
    return selection

def record_key(row):
    mid=clean(row.get('matchId'))
    lid=clean(row.get('leagueId'))
    if mid and lid: return 'ID:'+lid+':'+mid
    return '|'.join([row.get('iso',''),row.get('time',''),norm(row.get('competition')),norm(row.get('home')),norm(row.get('away'))])


def invalid_fixture_team(row):
    """A blank/withdrawn side is not a match; a sports venue is not a team."""
    # A legitimate club may have the same normalized name as its rink.
    for side in ('home','away'):
        name=norm(row.get(side))
        if not name or re.fullmatch(r'DESCANSA|DESCANS|VACANT|VACANTE|BAIXA|RETIRAT|RETIRADO',name):
            return True
        if re.match(r'^(?:PAVELLO|PABELLON|POLIESPORTIU|POLIDEPORTIVO|PISTA|MUNICIPAL D ESPORTS)(?: |$)',name):
            return True
    return False


def validate_row(row, mode):
    if not isinstance(row,dict):return False
    if invalid_fixture_team(row):return False
    if not check_iso(row.get('iso')) or not check_time(row.get('time')): return False
    if not clean(row.get('home')) or not clean(row.get('away')) or (mode!='directe' and norm(row['home'])==norm(row['away'])):return False
    for k in ('homeScore','awayScore'):
        n=row.get(k)
        if n is not None and (not isinstance(n,int) or isinstance(n,bool) or not 0<=n<=199):return False
    if (row.get('homeScore') is None)!=(row.get('awayScore') is None):return False
    # No rebutgem un partit perquè FECAPA publica un enllaç parcial o extern.
    # Es descarta només aquest enllaç; la fila continua sent aprofitable.
    if row.get('actaUrl') and not official_match_url(row['actaUrl'],str(row.get('leagueId') or ''),str(row.get('matchId') or '')):row['actaUrl']=''
    if row.get('leagueId') and not re.fullmatch(r'\d{4,6}',str(row['leagueId'])):return False
    if row.get('matchId') and not re.fullmatch(r'\d{4,10}',str(row['matchId'])):return False
    return True


def unique_rows(rows, mode):
    out={}
    for r in rows:
        if not validate_row(r,mode):continue
        key=record_key(r)
        if mode=='directe' and not (r.get('leagueId') and r.get('matchId')):
            key+='|'+clean(r.get('homeLogo'))+'|'+clean(r.get('awayLogo'))
        old=out.get(key)
        if not old or (r.get('matchId') and not old.get('matchId')) or (r.get('homeScore') is not None and old.get('homeScore') is None):out[key]=r
    return sorted(out.values(),key=lambda r:(r['iso'],r['time'],norm(r.get('competition')),norm(r['home'])))


async def chromium_context(p):
    import os
    engine=os.environ.get('ZONAOK_BROWSER','chromium')
    if engine=='webkit':
        browser=await p.webkit.launch(headless=True)
    elif engine=='chromium':
        browser=await p.chromium.launch(headless=False,args=['--no-sandbox'])
    else:
        raise ValueError('Motor de navegador desconegut: '+engine)
    print('Motor de navegador: '+engine,flush=True)
    ctx=await browser.new_context(locale='ca-ES',timezone_id='Europe/Madrid',viewport={'width':1420,'height':960})
    ctx.set_default_timeout(12000)
    return browser,ctx


async def page_ready(page,selector,ms=18000):
    try:await page.wait_for_selector(selector,timeout=ms)
    except Exception:pass
    await page.wait_for_timeout(1400)


async def set_agenda_filters(page,diagnostic,scope='full'):
    # Mai establim un filtre d'un club concret: només TOTAL/TODOS/TOTS.
    # Si el formulari del portal canvia, cal provar-lo: NO s'inventa cap opció.
    filters=[]
    try:
        sels=await page.locator('select').all()
        for select in sels[:25]:
            info=await select.evaluate('s=>({name:(s.id+" "+s.name+" "+(s.getAttribute("aria-label")||"")),options:[...s.options].map(o=>({value:o.value,text:o.textContent}))})')
            name=norm(info['name'])
            if not re.search(r'CLUB|EQUIP|EQUIPO|TEAM',name):continue
            opts=[x for x in info['options'] if re.search(r'^(TOTS|TODOS|TODAS|ALL|TOTES|TOTS ELS CLUBS)$',norm(x['text']))]
            if opts:
                await select.select_option(value=opts[0]['value']);filters.append('select '+info['name']+'=TOTS')
    except Exception as e:diagnostic['warnings'].append('No es pot modificar el selector de clubs: '+str(e)[:130])
    # Només dates explícitament reconeixibles; no fem clic a cap selector ambigu.
    try:
        for inp in await page.locator('input[type=date]').all():
            info=await inp.evaluate('e=>({name:(e.id+" "+e.name+" "+(e.getAttribute("placeholder")||"") ).toLowerCase()})')
            name=info['name']
            value=(recent_start() if scope=='fast' else SEASON_FROM) if re.search('desde|from|inici|desde|start',name) else SEASON_TO if re.search('hasta|to|fi|end',name) else ''
            if value:
                await inp.fill(value)
                filters.append('date '+name+'='+value)
    except Exception as e:diagnostic['warnings'].append('Dates de /ag/ no configurables: '+str(e)[:130])
    diagnostic['filters']=filters
    if filters:
        # Intentem el botó de recerca només quan hem canviat filtres explícits.
        for name in ('Buscar','Cercar','Filtrar','Consultar','Aplicar','Ver partidos'):
            b=page.get_by_role('button',name=re.compile('^'+name+'$',re.I))
            if await b.count():
                try:await b.first.click(timeout=1800)
                except Exception:pass
                break
        await page.wait_for_timeout(1200)


async def next_page(page):
    selectors=["a[rel='next']",'.paginate_button.next:not(.disabled)',
               "button[aria-label='Next']","a[aria-label='Next']",
               "button[aria-label='Següent']", "a[aria-label='Siguiente']"]
    for css in selectors:
        loc=page.locator(css)
        if await loc.count():
            el=loc.first
            try:
                if await el.is_visible() and await el.is_enabled():
                    await el.click(timeout=2500);await page.wait_for_timeout(1000);return True
            except Exception:pass
    return False


async def collect_agenda(ctx,args,diagnostic):
    """Llegeix /ag/ i un lot de calendaris. A full, el cursor es desa
    al JSON publicat; a fast, només guardem partits recents/futurs.
    """
    page=await ctx.new_page();rows=[];counts=[];errors=[];club_logos={}
    try:
        catalogue=set(league_ids_from_files())
        # Els escuts i els noms s'extreuen del catàleg oficial FECAPA,
        # tal com apareixen associats a la pàgina de competicions.
        try:
            await page.goto(ROOT,wait_until='domcontentloaded',timeout=30000)
            await page_ready(page,'img[src*="logos_clubes"]',12000)
            club_logos.update(await page.evaluate(JS_CLUB_LOGOS))
        except Exception as exc:
            diagnostic['warnings'].append('Catàleg d’escuts FECAPA no disponible: '+str(exc)[:120])
        try:
            await page.goto(AGENDA_URL,wait_until='domcontentloaded',timeout=40000)
            await page_ready(page,'table',19000)
            diagnostic.setdefault('domEvidence',{})['agenda'] = await page.evaluate(JS_DOM_DIAGNOSTIC)
            # Inspecció no destructiva d'una fila existent (després de parsejar
            # la taula es provarà un clic per veure si SIDGAD exposa liga+IDP).
            # No convertim mai el valor param_game en IDP: és un token intern.
            # IDs de selectors i enllaços de l'Agenda REAL, no d'XHR genèrics.
            catalogue.update(await page.evaluate(JS_LEAGUES))
            await set_agenda_filters(page,diagnostic,args.scope)
            catalogue.update(await page.evaluate(JS_LEAGUES))
            seen=set()
            for ix in range(args.pages):
                data=await page.evaluate(JS_AGENDA)
                signature=tuple(record_key(r) for r in data['rows'][:3])+(str(len(data['rows'])),)
                if signature in seen:break
                seen.add(signature)
                chunk=data['rows']
                if args.scope=='fast':chunk=[r for r in chunk if clean(r.get('iso'))>=recent_start()]
                club_logos.update(data.get('clubLogos',{}));rows.extend(chunk);counts.append(data['counts'])
                if not await next_page(page):break
        except Exception as exc:
            errors.append('Agenda /ag/: '+str(exc)[:160])
        # No fem clic ni busquem actes/IDP a /ag/. Només captura horaris.
        prev=load_unified(CANONICAL)
        ids=[lid for lid in catalogue if re.fullmatch(r'\d{4,6}',str(lid))]
        leagues,meta=select_league_batch(ids,args,prev,diagnostic)
        checked=[]
        for lid in leagues:
            try:
                await page.goto(ROOT+f'?liga={lid}&vista=calendar',wait_until='domcontentloaded',timeout=28000)
                # Esperem les files reals de calendari, mai les targetes ocultes.
                await page_ready(page,'tr.sidgad-calendario-partido',20000)
                data=await page.evaluate(JS_CALENDAR,lid)
                if len(diagnostic.setdefault('domEvidence',{}).get('leagues',[])) < 5:
                    diagnostic['domEvidence'].setdefault('leagues',[]).append({
                        'leagueId':lid, **(await page.evaluate(JS_DOM_DIAGNOSTIC))})
                # IDs/actes provenen NOMÉS de les targetes del calendari de lliga.
                # Mai no fem servir la taula de l'Agenda general com a substitut.
                accepted,status=verified_league_rows(lid,data['rows'],[])
                status.update({'leagueId':lid,'rows':len(accepted),'rawRows':data['count'],
                               'tableRows':0,
                               'examined':data.get('examined',0),
                               'ambiguousIds':data.get('ambiguousIds',0),
                               'pageUrl':page.url})
                if args.scope=='fast':accepted=[r for r in accepted if clean(r.get('iso'))>=recent_start()]
                rows.extend(accepted)
                checked.append(status)
                if not status['verified']:
                    diagnostic['warnings'].append(f'Lliga {lid}: no verificada ({status["status"]}); '+
                        f'files {data["count"]}, amb IDs fiables {status["withIDs"]}, '+
                        f'altres lligues {status["foreignRows"]}. No s\'atribueix cap fila genèrica.')
            except Exception as exc:
                errors.append('Lliga '+lid+': '+str(exc)[:100])
                checked.append({'leagueId':lid,'verified':False,'rows':0,'rawRows':0,
                                'tableRows':0,'status':'navigation-error','error':str(exc)[:160]})
        finalize_agenda_selection(meta,checked,prev.get('sources',{}).get('agenda',{}))
        rows=unique_rows(rows,'agenda')
        diagnostic['sourceUrl']=AGENDA_URL
        diagnostic['clubLogos']=club_logos
        diagnostic['idpSources']=['competicio-calendar']
        diagnostic['checkedLeagues']=checked
        diagnostic['warnings'].extend(errors)
        diagnostic['counts']={'agendaTables':sum(x.get('recognizedTables',0) for x in counts),
                              'checkedLeagues':len(checked),'verifiedLeagues':meta['verifiedLeagues'],
                              'unverifiedLeagues':meta['unverifiedLeagues'],
                              'validRows':len(rows),
                              'withIDs':sum(bool(r.get('matchId') and r.get('leagueId')) for r in rows),
                              'genericAgendaRows':sum(x.get('exported',0) for x in counts)}
        diagnostic['coverage']='La taula /ag/ només aporta agenda; no s’hi busquen ni IDP ni actes. Les actes es busquen a calendaris de lliga.'
        # A full schedule can be published independently of acta identification.
        # IDP coverage is NOT a precondition to capture genuine /ag/ fixtures.
        generic_count=sum(x.get('exported',0) for x in counts)
        diagnostic['publishSafe']=bool(generic_count or meta['verifiedLeagues'])
        diagnostic['agendaVerified']=bool(generic_count)
        diagnostic['actaIdCoverageVerified']=bool(meta['verifiedLeagues'])
        if generic_count and not meta['verifiedLeagues']:
            diagnostic['warnings'].append('Agenda general llegida sense IDP (correcte). Les actes s’han de vincular des dels calendaris per lliga.')
        if not rows:
            diagnostic['errors'].append('Cap partit vàlid recuperat de /ag/ ni calendaris FECAPA')
            diagnostic['publishSafe']=False
        return rows
    finally:await page.close()

def base_category(value):
    return bool(re.search(r'\b(?:PREBENJAMI|BENJAMI|PB INICIACIO|PRE BENJAMI)\b',norm(value)))


def base_fixture_key(row, competition=None):
    comp=competition or row.get('competition')
    return (row.get('iso'),row.get('time'),fixture_team_key(row.get('home'),comp),fixture_team_key(row.get('away'),comp))


def base_calendar_targets(rows,now,standings=None,days=1,*,all_categories=False,include_scored_identity=False):
    """Only existing, overdue fixtures; infer a league solely from an exact,
    unique competition-to-official-ID relation in the published catalog."""
    local=now.astimezone(ZoneInfo('Europe/Madrid'))
    by_comp={}
    for r in rows:
        lid=clean(r.get('leagueId'));mid=clean(r.get('matchId'))
        if lid and mid and (all_categories or base_category(r.get('competition'))):
            by_comp.setdefault(norm(r.get('competition')),set()).add(lid)
    # Exact official standings group + both teams can identify a missing liga
    # without guessing or treating the route itself as fixture evidence.
    groups=(standings or {}).get('competitions',{})
    known_groups={}
    for g in groups.values():
        lid=clean(g.get('leagueId'))
        if not re.fullmatch(r'\d{4,6}',lid) or not (all_categories or base_category(g.get('name'))):continue
        known_groups.setdefault(norm(g.get('name')),[]).append((lid,{fixture_team_key(t.get('team'),g.get('name')) for t in g.get('standings',[])}))
    pending={}
    for r in rows:
        if (not all_categories and not base_category(r.get('competition'))):continue
        if score_tuple(r) and not (include_scored_identity and not clean(r.get('matchId'))):continue
        if all_categories and norm(r.get('competition')).startswith('OK LIGA'):continue
        if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL|EN JOC|EN DIRECT|LIVE|PLAYING',norm(r.get('status'))):continue
        try:kickoff=datetime.strptime(r['iso']+' '+r['time'],'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
        except (KeyError,ValueError,TypeError):continue
        if not local.date()-timedelta(days=days)<=kickoff.date()<=local.date() or local-kickoff<timedelta(minutes=120):continue
        name=norm(r.get('competition'))
        lids=by_comp.get(name,set())
        if not lids:
            teams={fixture_team_key(r.get('home'),r.get('competition')),fixture_team_key(r.get('away'),r.get('competition'))}
            lids={lid for lid,members in known_groups.get(name,[]) if len(teams)==2 and teams<=members}
        lid=clean(r.get('leagueId'))
        if lid and lids and lid not in lids:continue
        if not lid:
            if len(lids)!=1:continue
            lid=next(iter(lids))
        if not re.fullmatch(r'\d{4,6}',lid):continue
        pending.setdefault(lid,[]).append(r)
    return pending


def base_calendar_scores(targets,accepted,all_fixtures):
    """Require the official pair, exact date/time/teams and no ambiguity.
    Keep the catalog competition label, which may be more precise than the
    calendar phase. No final status is fabricated from a numeric score."""
    out=[]
    for old in targets:
        if score_tuple(old):continue  # a scored fixture needs only its IDP; never overwrite its result
        key=base_fixture_key(old)
        if sum(base_fixture_key(r)==key for r in all_fixtures)!=1:continue
        found=[r for r in accepted if base_fixture_key(r,old.get('competition'))==key and score_tuple(r)
               and (not old.get('leagueId') or clean(old['leagueId'])==clean(r.get('leagueId')))
               and (not old.get('matchId') or clean(old['matchId'])==clean(r.get('matchId')))]
        if len(found)!=1:continue
        r=found[0]
        if not r.get('leagueId') or not r.get('matchId'):continue
        if any(base_fixture_key(x)!=key and clean(x.get('leagueId'))==clean(r['leagueId'])
               and clean(x.get('matchId'))==clean(r['matchId']) for x in all_fixtures):continue
        status=norm(r.get('status'))
        if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL|EN JOC|EN DIRECT|LIVE|PLAYING|PREVIA',status):continue
        final=bool(re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME|ACTA TANCADA|ACTA CERRADA)\b',status))
        out.append({**r,'competition':old['competition'],'home':old['home'],'away':old['away'],
                    'status':'FINAL' if final else '', 'calendarFallback':True})
    return out



def base_calendar_identities(targets, accepted, all_fixtures):
    """Attach ONLY the official liga+IDP to a uniquely verified known fixture.

    Never infer a score/final from a calendar ID. Existing direct scores must
    remain untouched; new IDP is also useful if an acta appears later.
    """
    out=[]
    for old in targets:
        if clean(old.get('matchId')) or old.get('actaState')=='available':continue
        key=base_fixture_key(old)
        if sum(base_fixture_key(x)==key for x in all_fixtures)!=1:continue
        candidates=[r for r in accepted
                    if clean(r.get('leagueId')) and clean(r.get('matchId'))
                    and base_fixture_key(r,old.get('competition'))==key
                    and (not clean(old.get('leagueId')) or clean(old['leagueId'])==clean(r['leagueId']))]
        if len(candidates)!=1:continue
        official=candidates[0]
        lid,mid=clean(official['leagueId']),clean(official['matchId'])
        if any(x is not old and clean(x.get('leagueId'))==lid and clean(x.get('matchId'))==mid for x in all_fixtures):
            continue
        if not score_tuple(old) and score_tuple(official):
            continue  # base_calendar_scores handles this scored case instead
        out.append({**official,'competition':old['competition'],'home':old['home'],'away':old['away'],
                    'homeScore':None,'awayScore':None,'status':'','calendarIdentityOnly':True})
    return out


def calendar_schedule_changes(targets, accepted, all_fixtures, now):
    """Only unplayed, uniquely identified fixtures from a verified calendar."""
    def pair(r, comp=None):
        comp=comp or r.get('competition')
        return (fixture_team_key(r.get('home'),comp),fixture_team_key(r.get('away'),comp))
    out=[]
    for old in targets:
        if score_tuple(old) or old.get('actaState')=='available' or re.search(r'FINAL|ACABAT|ACABADO|FINISHED|EN JOC|EN DIRECT|LIVE|PLAYING',norm(old.get('status'))):continue
        lid,mid=clean(old.get('leagueId')),clean(old.get('matchId'))
        candidates=[r for r in accepted if pair(r,old.get('competition'))==pair(old) and (not lid or clean(r.get('leagueId'))==lid) and (not mid or clean(r.get('matchId'))==mid)]
        if len(candidates)!=1:continue
        r=candidates[0]
        if not mid and sum(norm(x.get('competition'))==norm(old.get('competition')) and pair(x)==pair(old) for x in all_fixtures)!=1:continue
        if not r.get('leagueId') or not r.get('matchId') or score_tuple(r) or r.get('time')=='00:00':continue
        if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL|FINAL|ACABAT|ACABADO|EN JOC|EN DIRECT|LIVE|PLAYING',norm(r.get('status'))):continue
        if (r['iso'],r['time'])==(old['iso'],old['time']):continue
        try:new=datetime.strptime(r['iso']+' '+r['time'],'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
        except (ValueError,TypeError,KeyError):continue
        if new<=now:continue
        if any(x is not old and ((clean(x.get('leagueId')),clean(x.get('matchId')))==(clean(r['leagueId']),clean(r['matchId'])) or (base_fixture_key(x)==base_fixture_key(r,old.get('competition')))) for x in all_fixtures):continue
        out.append({**r,'competition':old['competition'],'home':old['home'],'away':old['away'],
                    'calendarScheduleChange':{'previousIso':old['iso'],'previousTime':old['time'],'proof':'exact' if mid and lid else 'unique-season-pair'}})
    return out



def calendar_anonymous_schedule_changes(targets, official_rows, catalog, now, league):
    """Future reschedule from a UNIQUE official league-calendar pair without IDP.

    A route-only league is never treated as a match ID. Both complete club names
    must form a single ordered pair in the whole catalog AND in the observed
    calendar; group-family must agree even if the group number changes.
    """
    def pair(r):
        return (norm(r.get('home')),norm(r.get('away')))
    def family(v):
        return re.sub(r'\\s+\\d+
    """Bounded rotating calendar scan in the existing En directe cycle.
    Never block a valid general/territorial capture on a calendar error."""
    rows=load_unified(CANONICAL)['matches']
    now=datetime.now(ZoneInfo('Europe/Madrid'))
    try:standings=json.loads(Path('zonaok-classificacions.json').read_text(encoding='utf-8'))
    except (OSError,ValueError):standings={}
    urgent=os.environ.get('ZONAOK_URGENT_LIVE')=='1'
    # Do not revisit a fixture already resolved by this same primary capture.
    resolved={base_fixture_key(r) for r in primary_rows if score_tuple(r) and re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO)\b',norm(r.get('status')))}
    targets=base_calendar_targets(rows,now,standings,days=0 if urgent else 7,all_categories=True,include_scored_identity=True)
    targets={lid:[r for r in pending if base_fixture_key(r) not in resolved or not clean(r.get('matchId'))] for lid,pending in targets.items()}
    targets={lid:pending for lid,pending in targets.items() if pending}
    ids=sorted(targets,key=lambda k:(-len(targets[k]),int(k)))
    if not ids:return []
    # Rotate through all candidate leagues, with at most four requests per
    # cycle. A persistent failure cannot monopolise the calendar scan.
    # Prioritize the territories whose sidebar did not provide coverage, but
    # keep rotation within the priority set and reserve one slot for others.
    regions=set(diagnostic.get('territoriesNeedingRecovery',[]))
    priority=[lid for lid in ids if any(re.search(r'\b'+region+r'\b',norm(r.get('competition'))) for region in regions for r in targets[lid])]
    others=[lid for lid in ids if lid not in priority]
    def rotate(pool,n):
        if not pool:return []
        # Match the five-minute Live cadence; advance the bounded batch on each turn.
        offset=(int(now.timestamp())//300*max(n,1))%len(pool)
        return (pool+pool)[offset:offset+min(n,len(pool))]
    limit=2 if urgent else 4
    # Today's overdue anonymous fixtures take the first slots. Repeated
    # failures rotate to another league on the next five-minute tick.
    today=now.date().isoformat()
    needs_score=[lid for lid in ids if any(r.get('iso')==today and not clean(r.get('matchId')) and not score_tuple(r) for r in targets[lid])]
    needs_identity=[lid for lid in ids if lid not in needs_score and any(r.get('iso')==today and not clean(r.get('matchId')) for r in targets[lid])]
    selected=rotate(needs_score,limit)
    selected+=rotate(needs_identity,limit-len(selected))
    for pool in (priority,others):
        remaining=[lid for lid in pool if lid not in selected]
        selected+=rotate(remaining,limit-len(selected))
    reports={}
    async def read_one(lid):
        page=await ctx.new_page()
        try:
            response=await page.goto(ROOT+f'?liga={lid}&vista=calendar',wait_until='domcontentloaded',timeout=12000)
            if response and response.status>=400:
                reports[lid]={'status':'http_'+str(response.status),'pending':len(targets[lid])};return []
            await page.wait_for_selector('table.sidgad-calendario-table tr.sidgad-calendario-partido:visible, table.sidgad-calendario-table button.sidgad-calendario-action-details:visible',timeout=10000)
            data=await page.evaluate(JS_CALENDAR,lid)
            accepted,meta=verified_league_rows(lid,data['rows'],[])
            recovered=base_calendar_scores(targets[lid],accepted,rows)
            recovered.extend(base_calendar_identities(targets[lid],accepted,rows))
            # A stable official ID permits a fixture-level schedule update even
            # if unrelated rows lack IDs. For anonymous fixtures, require full
            # calendar coverage or an unambiguous pair among ALL extracted rows.
            if not meta['foreignRows'] and meta['seenLeagueIds']==[str(lid)]:
                def pair_key(r, comp):
                    return (fixture_team_key(r.get('home'),comp),fixture_team_key(r.get('away'),comp))
                schedule_targets=[old for old in targets[lid] if old.get('matchId') or meta['verified'] or sum(pair_key(raw,old.get('competition'))==pair_key(old,old.get('competition')) for raw in data['rows'])==1]
                recovered.extend(calendar_schedule_changes(schedule_targets,accepted,rows,now))
                recovered.extend(calendar_anonymous_schedule_changes(targets[lid],data['rows'],rows,now,lid))
            # Report only the relevant fixture evidence, not the whole calendar.
            target_evidence=[]
            for old in targets[lid]:
                comp=old.get('competition')
                def same_pair(raw):
                    return all(fixture_team_key(raw.get(side),comp)==fixture_team_key(old.get(side),comp) for side in ('home','away'))
                target_evidence.append({'target':{k:old.get(k) for k in ('iso','time','competition','home','away','leagueId','matchId')},
                    'calendarCandidates':[{k:raw.get(k) for k in ('iso','time','competition','home','away','leagueId','matchId','status','homeScore','awayScore')} for raw in data['rows'] if same_pair(raw)][:8]})
            reports[lid]={'targetEvidence':target_evidence,'status':meta['status'],'pending':len(targets[lid]),'officialRows':len(accepted),
                'rawRows':len(data['rows']),'recovered':len(recovered),'explicitFinals':sum(r['status']=='FINAL' for r in recovered)}
            if not recovered:
                info=await page.evaluate(JS_DOM_DIAGNOSTIC)
                reports[lid]['dom']={k:info.get(k) for k in ('url','headings','tables','firstTables','anchors')}
            return recovered
        except Exception as exc:
            reports[lid]={'status':type(exc).__name__,'pending':len(targets[lid])}
            try:
                info=await page.evaluate(JS_DOM_DIAGNOSTIC)
                reports[lid]['dom']={k:info.get(k) for k in ('url','headings','tables','firstTables','anchors')}
            except Exception:pass
            return []
        finally:await page.close()
    found=await asyncio.gather(*(read_one(lid) for lid in selected),return_exceptions=True)
    recovered=[r for batch in found if isinstance(batch,list) for r in batch]
    diagnostic['baseCalendarFallback']={'pendingLeagues':len(ids),'pendingFixtures':sum(map(len,targets.values())),
        'selected':selected,'checks':reports,'recovered':len(recovered)}
    return recovered


# The official territorial navigation has an explicit all-categories
# button and separate category buttons (as on the FECAPA competition page).
# Only the unique visible navigation control is clicked, never a marker badge.
TERRITORIAL_CATEGORY_FILTERS = (
    ('TOTES', r'^(?:TOTES LES CATEGORIES|TODAS LAS CATEGOR[IÍ]AS)$'),
    ('BENJAMI', r'^BENJAM[IÍ]$'),
    ('PREBENJAMI', r'^PRE\s?BENJAM[IÍ]$'),
    ('INICIACIO', r'^(?:INICIACI[OÓ]N?|PB[- ]?INICIACI[OÓ]N?)$'),
)

async def territorial_navigation_control(page, pattern):
    candidates=[]
    for item in await page.get_by_text(re.compile(pattern,re.I)).all():
        if await item.is_visible() and await item.evaluate(
                "e=>!e.closest('#sidgad-seccion-partidos,.sidgad-liga-grupo')"):
            candidates.append(item)
    return candidates[0] if len(candidates)==1 else None

def sidebar_fixture_signature(probe):
    """Use fixture identities, not changing scores, to detect navigation."""
    return frozenset((r.get('iso'),r.get('time'),norm(r.get('competition')),
                      norm(r.get('home')),norm(r.get('away')))
                     for r in probe.get('rows',[]) if validate_row(r,'directe'))

def sidebar_capture(probe, previous=frozenset()):
    """All season-verified rows are official; coverage is a separate question."""
    if probe.get('errors') or not probe.get('seasonText') or not probe.get('counts'):
        return [],'unverified_or_empty'
    rows=probe.get('rows',[])
    if not rows:return [],'unverified_or_empty'
    # A regional tab showing exclusively state-league rows is not evidence
    # of regional navigation. Do not mix those rows into HC territory counts.
    if all(state_competition(r.get('competition')) for r in rows):return [],'unverified_or_empty'
    if probe['counts'].get('territoryMatched'):
        return rows,'verified'
    if previous and sidebar_fixture_signature(probe)!=previous:
        return rows,'changed_without_territorial_header'
    return rows,'unchanged_without_territorial_header'

async def territorial_category_captures(page, territory, previous=frozenset()):
    """Read each real category filter; reject stale rows from another region."""
    rows=[]; reports={}
    for label,pattern in TERRITORIAL_CATEGORY_FILTERS:
        control=await territorial_navigation_control(page,pattern)
        if control is None:
            reports[label]={'status':'control_unavailable','exported':0}
            continue
        try:
            await control.click(timeout=2000)
            await page.wait_for_timeout(1200)
            probe=await page.evaluate(JS_DIRECTE,territory)
            batch,status=sidebar_capture(probe,previous)
            rows.extend(batch)
            if batch:previous=sidebar_fixture_signature(probe)
            reports[label]={'status':status,'exported':len(batch),
                'withScores':sum(score_tuple(r) for r in batch),
                'observedHeaders':probe.get('headers',[]),'scoreFormats':probe.get('scoreFormats',[])}
        except Exception as exc:
            reports[label]={'status':type(exc).__name__,'exported':0}
    return rows,reports

def directe_access_denials(diagnostic):
    """Distinguish a refused essential portal resource from a slow selector.

    Never attempt to work around an HTTP denial or mark an unverified capture
    as successful. An unrelated image or stylesheet is not a data denial.
    """
    denied=[]
    for item in diagnostic.get('networkEvidence',[]):
        if item.get('kind')!='http' or item.get('status') not in (401,403,429):
            continue
        url=urlparse(item.get('url',''))
        essential=(item.get('resource')=='document' and url.hostname in VALID_HOSTS)
        essential |= (item.get('resource')=='script' and
            url.hostname=='www.server2.sidgad.es' and
            url.path in ('/new_portal/assets/js/sidgad-core.js',
                         '/new_portal/assets/js/sidgad-router.js',
                         '/new_portal/assets/js/sidgad-portada.js'))
        if essential:
            denied.append({'url':item['url'],'status':item['status']})
    return denied


def require_directe_access(diagnostic):
    denied=directe_access_denials(diagnostic)
    if denied:
        diagnostic['accessDenied']=denied
        diagnostic['publishSafe']=False
        raise PermissionError('FECAPA: recurs essencial rebutjat HTTP '+str(denied[0]['status'])+
                              '; captura aturada sense modificar resultats')


REGIONAL_TABS = ('BARCELONA','LLEIDA','TARRAGONA','GIRONA')

def pending_regional_tabs(fixtures, general_rows, now):
    """Skip a region only when every unresolved target can be safely routed.
    A verified exact final in the general capture needs no second lookup.
    Unknown region, ambiguous identity or missing catalogue: retain all tabs.
    """
    from zonaok_match_cycle import hc_capture_due
    if not fixtures:
        return REGIONAL_TABS
    due = [r for r in fixtures if hc_capture_due([r],now)[0]]
    needed = set()
    for r in due:
        # Exact official identifiers are the only evidence for skipping a
        # pending target already satisfied by the general scoreboard.
        lid,mid=clean(r.get('leagueId')),clean(r.get('matchId'))
        if lid and mid:
            found=[v for v in general_rows if clean(v.get('leagueId'))==lid and clean(v.get('matchId'))==mid]
            if len(found)==1 and re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO)\b',norm(found[0].get('status'))) and score_tuple(found[0]):
                continue
        label=norm(r.get('competition'))
        regions={region for region in REGIONAL_TABS if re.search(r'\b'+region+r'\b',label)}
        if len(regions)!=1:
            return REGIONAL_TABS
        needed.update(regions)
    return tuple(region for region in REGIONAL_TABS if region in needed)


async def collect_directe(ctx,args,diagnostic):
    page=await ctx.new_page()
    try:
        await page.goto(ROOT,wait_until='domcontentloaded',timeout=40000)
        await page_ready(page,'#sidgad-seccion-partidos',20000)
        require_directe_access(diagnostic)
        # La pestanya En directe pot estar tancada; fem clic només si cal.
        if not await page.locator('#sidgad-seccion-partidos .sidgad-partido-fila').count():
            for name in ('EN DIRECTO','EN DIRECTE','DIRECTO'):
                found=page.get_by_text(name,exact=True)
                if await found.count():
                    try:await found.first.click(timeout=2400);break
                    except Exception:pass
        # The season control can appear after the match list. Retry a
        # verified read, never accept an empty or wrong season.
        data={}
        for attempt in range(3):
            require_directe_access(diagnostic)
            season=page.locator('#sidgad-season-selector')
            try:
                await season.wait_for(state='attached',timeout=12000)
                await page.wait_for_function(
                    """() => [...(document.querySelector('#sidgad-season-selector')?.options||[])].some(o=>/2026\\s*[/-]\\s*2027/.test(o.textContent||''))""",
                    timeout=12000)
                for o in await season.locator('option').all():
                    if re.search(r'2026\s*[/-]\s*2027',clean(await o.inner_text())):
                        value=await o.get_attribute('value')
                        if await season.input_value()!=value:
                            await season.select_option(value=value)
                        break
                await page_ready(page,'#sidgad-seccion-partidos .sidgad-partido-fila',12000)
                data=await page.evaluate(JS_DIRECTE)
                if not data.get('errors') and data.get('seasonText') and data.get('counts'):
                    break
            except Exception as exc:
                diagnostic['warnings'].append(f'Temporada, intent {attempt+1}: {type(exc).__name__}')
            require_directe_access(diagnostic)
            if attempt<2:
                await page.reload(wait_until='domcontentloaded',timeout=35000)
                await page.wait_for_timeout(1500)
        if not data:
            try:
                diagnostic['failureDOM']=await page.evaluate("""() => ({title:document.title,ready:document.readyState,season:!!document.querySelector('#sidgad-season-selector'),tables:document.querySelectorAll('table').length,body:(document.body?.innerText||'').slice(0,500)})""")
            except Exception as exc:
                diagnostic['warnings'].append('DOM: '+type(exc).__name__)
            data={'errors':['Temporada no verificada després de tres intents']}
        diagnostic['counts']=data.get('counts',{})
        diagnostic['warnings'].extend(data.get('errors',[]))
        diagnostic['seasonText']=data.get('seasonText','')
        if data.get('errors') or not data.get('seasonText') or not data.get('counts'):
            raise ValueError('Captura En directe no verificable: '+str(data.get('errors',[])))
        all_rows=list(data.get('rows',[]))
        territories={'GENERAL':{'status':'verified',**data['counts']}}
        # One browser and one publication; the four official regional tabs
        # expose Benjamí/Prebenjamí omitted by the general federation tab.
        selected_regions=REGIONAL_TABS
        if os.environ.get('ZONAOK_URGENT_LIVE')=='1':
            try:
                catalog=load_unified(CANONICAL)
                selected_regions=pending_regional_tabs(catalog['matches'],all_rows,datetime.now(ZoneInfo('Europe/Madrid')))
            except (OSError,ValueError,TypeError,KeyError,ImportError) as exc:
                diagnostic['warnings'].append('Filtre territorial: '+type(exc).__name__)
        diagnostic['regionalSelection']={'selected':list(selected_regions),'skipped':[r for r in REGIONAL_TABS if r not in selected_regions]}
        for territory in selected_regions:
            try:
                # Match the visible navigation label, not a badge in the match list.
                tabs=[]
                for candidate in await page.get_by_text(re.compile(r'^'+territory+r'$',re.I)).all():
                    if await candidate.is_visible() and await candidate.evaluate(
                        "e=>!e.closest('#sidgad-seccion-partidos,.sidgad-liga-grupo')"):
                        tabs.append(candidate)
                if len(tabs)!=1:
                    raise ValueError(f'Pestanya no identificada de manera única: {len(tabs)}')
                before=await page.evaluate(JS_DIRECTE)
                previous=sidebar_fixture_signature(before)
                await tabs[0].click(timeout=5000)
                # FECAPA exposes the lateral scoreboard beside LLIGUES.
                # Select that real view so all category controls are available.
                leagues=await territorial_navigation_control(page,r'^(LLIGUES|LIGAS)$')
                if leagues is not None:
                    try:await leagues.click(timeout=2000)
                    except Exception:pass
                probe={};initial=[];initial_status='unverified_or_empty'
                for attempt in range(8):
                    await page.wait_for_timeout(1200)
                    probe=await page.evaluate(JS_DIRECTE,territory)
                    initial,initial_status=sidebar_capture(probe,previous)
                    if initial_status in ('verified','changed_without_territorial_header'):break
                # Read every category in the official side panel. A missing
                # territorial badge never suppresses a valid score.
                extra,filters=await territorial_category_captures(page,territory,
                    sidebar_fixture_signature(probe) if initial else previous)
                regional_rows=unique_rows(initial+extra,'directe')
                territorial_headers=sorted(set(h for report in filters.values()
                    for h in report.get('observedHeaders',[])))
                verified=(initial_status=='verified' or any(report.get('status')=='verified' for report in filters.values()))
                changed=(initial_status=='changed_without_territorial_header' or any(report.get('status')=='changed_without_territorial_header' for report in filters.values()))
                status='verified' if verified else 'changed_without_territorial_header' if changed else 'unverified_or_empty'
                territories[territory]={'status':status,'initialStatus':initial_status,
                    'exported':len(regional_rows),'initialRows':len(initial),
                    'withScores':sum(score_tuple(r) for r in regional_rows),
                    'categoryFilters':filters,
                    'observedHeaders':sorted(set(probe.get('headers',[])+territorial_headers)),
                    'scoreFormats':probe.get('scoreFormats',[])}
                if status!='verified':
                    diagnostic['warnings'].append(f'{territory}: cobertura territorial pendent de verificar ({status})')
                all_rows.extend(regional_rows)
            except Exception as exc:
                territories[territory]={'status':'error','exported':0}
                diagnostic['warnings'].append(f'{territory}: {type(exc).__name__}: {str(exc)[:160]}')
        rows=unique_rows(all_rows,'directe')
        now=datetime.now(ZoneInfo('Europe/Madrid'))
        diagnostic['selectionWindow']={'checkedAt':now.isoformat(),'uniqueRows':len(rows),
            'dates':sorted(set(r['iso'] for r in rows)),
            'withScores':sum(score_tuple(r) for r in rows)}
        rows=[r for r in rows if direct_live_window(r,now)]
        if os.environ.get('ZONAOK_URGENT_LIVE')=='1':
            rows=[r for r in rows if urgent_scoreboard_row(r,now)]
        diagnostic['selectionWindow']['accepted']=len(rows)
        diagnostic['selectionWindow']['acceptedWithScores']=sum(score_tuple(r) for r in rows)
        diagnostic['territoriesNeedingRecovery']=[k for k in selected_regions if territories.get(k,{}).get('status')!='verified']
        require_directe_access(diagnostic)
        try:
            # Keep the primary capture intact; calendar fallback only fills
            # unresolved exact fixtures and is never allowed to replace a score.
            rows.extend(await asyncio.wait_for(collect_base_calendar_fallback(ctx,diagnostic,rows),timeout=25 if os.environ.get('ZONAOK_URGENT_LIVE')=='1' else 35))
        except Exception as exc:
            diagnostic['warnings'].append('Calendaris base: '+type(exc).__name__)
        require_directe_access(diagnostic)
        diagnostic['territories']=territories
        diagnostic['counts']['territoriesVerified']=sum(x['status']=='verified' for x in territories.values())
        diagnostic['counts']['territorialRows']=sum(x.get('exported',0) for k,x in territories.items() if k!='GENERAL')
        diagnostic['counts']['validRows']=len(rows)
        diagnostic['sourceUrl']=page.url
        return rows
    finally:await page.close()


def league_ids_from_files():
    ids=set()
    for path in (Path('zonaok-classificacions.json'),CANONICAL):
        if not path.exists():continue
        try:
            doc=json.loads(path.read_text(encoding='utf-8'))
            if 'classificacions' in path.name:
                for value in doc.get('competitions',{}).values():
                    if isinstance(value,dict):ids.add(str(value.get('leagueId','')))
            else:
                for row in doc.get('matches',doc.get('rows',[])):
                    if isinstance(row,dict):ids.add(str(row.get('leagueId') or row.get('league') or ''))
        except (ValueError,TypeError):continue
    return sorted((x for x in ids if re.fullmatch(r'\d{4,6}',x)),key=int)


def eligible_acta(row,scope,now=None):
    """Pendent: reintentar menys sovint com més antic sigui; verificat: congelar.
    El mode full permet una passada històrica, sense tornar a obrir les verificades.
    """
    if not make_match_url(row.get('leagueId',''),row.get('matchId','')):return False
    if not clean(row.get('iso')) or clean(row.get('iso'))>local_today().isoformat():return False
    if archived_complete(row):return False
    if scope=='full':return True
    last=row.get('actaCheckedAt')
    if not last:return True
    try:delta=(now or datetime.now(timezone.utc))-check_when(last)
    except ValueError:return True
    if row.get('actaState')=='available':return delta>=timedelta(days=1)
    if clean(row.get('iso'))>=recent_start() and score_tuple(row):
        cadence=timedelta(minutes=5)
    else:
        cadence=timedelta(days=1 if clean(row.get('iso'))>=recent_start() else 7)
    return delta>=cadence


async def collect_actes(ctx,args,diagnostic):
    doc=load_unified(CANONICAL)
    all_rows=[r for r in doc.get('matches',[]) if eligible_acta(r,args.scope)]
    if args.scope=='full':
        # Cursor per clau estable; així no saltem files quan una acta
        # passa a 'available' i desapareix de la cua pendent.
        key=lambda r:(r.get('iso') or '',str(r.get('leagueId')),str(r.get('matchId')))
        all_rows.sort(key=key)
        last=doc.get('sources',{}).get('actes',{}).get('nextFullKey') or []
        if args.offset=='auto' and len(last)==3:
            offset=next((i for i,r in enumerate(all_rows) if key(r)>tuple(last)),len(all_rows))
        elif args.offset=='auto':offset=0
        else:offset=parse_integer(args.offset,'offset')
        rows=all_rows[offset:offset+args.limit] if args.limit else all_rows[offset:]
        completed=offset+len(rows)>=len(all_rows)
        diagnostic['selection']={'scope':'full','offset':offset,'candidates':len(all_rows),
            'nextFullOffset':min(len(all_rows),offset+len(rows)),
            'nextFullKey':list(key(rows[-1])) if rows else last,
            'fullCompleted':completed}
    else:
        all_rows.sort(key=lambda r:(not (in_recent_window(r) and score_tuple(r)),r.get('actaCheckedAt') or '',r.get('iso') or ''))
        rows=all_rows[:args.limit] if args.limit else all_rows
        diagnostic['selection']={'scope':'fast','candidates':len(all_rows)}
    diag=[];out=[];page=await ctx.new_page()
    try:
        for i,row in enumerate(rows,1):
            league=clean(row['leagueId']);mid=clean(row['matchId']);url=make_match_url(league,mid)
            item={'leagueId':league,'matchId':mid,'actaUrl':url,'actaState':'pending','actaCheckedAt':utc_now()}
            try:
                res=await page.goto(url,wait_until='domcontentloaded',timeout=14000)
                await page.wait_for_timeout(650)
                info=await page.evaluate("""() => ({
                    urls:[...document.querySelectorAll('a[href],iframe[src]')].map(a=>a.href||a.src||''),
                    text:(document.querySelector('main,#sidgad-contenido,.sidgad-contenedor')?.innerText||'').slice(0,1500)
                })""")
                has_report=any(re.search(r'fecapa_gr_'+re.escape(mid)+r'_|/acta(?:/|\?|$)',x,re.I) for x in info['urls'])
                if res and res.status==200 and has_report:item['actaState']='available'
                diag.append({'liga':league,'idp':mid,'http':res.status if res else None,'estat':item['actaState']})
            except Exception as exc:
                diag.append({'liga':league,'idp':mid,'error':str(exc)[:100]})
            out.append(item)
            if i%10==0:print(f'Actes [{i}/{len(rows)}] revisades',flush=True)
    finally:await page.close()
    diagnostic['counts']={'candidates':len(all_rows),'checked':len(rows),
                          'available':sum(x['actaState']=='available' for x in out),
                          'pending':sum(x['actaState']!='available' for x in out)}
    diagnostic['checks']=diag
    return out

async def collect(args):
    from playwright.async_api import async_playwright
    diagnostic={'mode':args.mode,'source':'FECAPA-PLAYWRIGHT','checkedAt':utc_now(),
                'season':SEASON,'warnings':[],'errors':[], 'version':6,'scope':args.scope}
    async with async_playwright() as p:
        browser,ctx=await chromium_context(p)
        network=[]
        diagnostic['networkEvidence']=network
        def record(kind, url, **details):
            # Never record query strings, cookies, headers or request bodies.
            if len(network)<250:
                network.append({'kind':kind,'url':url.split('?')[0].split('#')[0],**details})
        def observe(page):
            page.on('response',lambda res:record('http',res.url,status=res.status,resource=res.request.resource_type))
            page.on('requestfailed',lambda req:record('requestfailed',req.url,resource=req.resource_type,error=str(req.failure)[:160]))
            page.on('pageerror',lambda exc:record('javascript',page.url,error=type(exc).__name__))
        ctx.on('page',observe)
        try:
            if args.mode=='agenda':rows=await collect_agenda(ctx,args,diagnostic)
            elif args.mode=='directe':rows=await collect_directe(ctx,args,diagnostic)
            else:rows=await collect_actes(ctx,args,diagnostic)
        except Exception as exc:
            diagnostic['errors'].append(str(exc)[:500])
            Path(args.report).write_text(json.dumps(diagnostic,ensure_ascii=False,indent=2)+'\\n',encoding='utf-8')
            print(json.dumps(diagnostic,ensure_ascii=False,indent=2),flush=True)
            raise
        finally:
            await ctx.close();await browser.close()
    packet={'schema':'zonaok-captura-v1',
            'kind':args.mode,'season':SEASON,'source':'FECAPA-PLAYWRIGHT',
            'capturedAt':utc_now(), 'sourceUrl':diagnostic.get('sourceUrl',AGENDA_URL),
            'counts':diagnostic.get('counts',{}), 'scope':args.scope,
            'clubLogos':diagnostic.get('clubLogos',{}),
            'selection':diagnostic.get('selection',{}), 'rows':rows}
    return packet,diagnostic


def load_unified(path):
    if path.exists():
        doc=json.loads(path.read_text(encoding='utf-8'))
        if doc.get('schema')!='zonaok-partits-total-v1' or not isinstance(doc.get('matches'),list):
            raise ValueError('JSON unificat preexistent incompatible: es conserva sense modificar')
        return doc
    # Primera execució: recuperar tota l'Agenda publicada (evitar pèrdua de dades).
    old=Path('zonaok-tots-agenda.json')
    rows=[]
    if old.exists():
        doc=json.loads(old.read_text(encoding='utf-8'))
        if not isinstance(doc.get('rows'),list):raise ValueError('Agenda existent no reconeguda; no sobreescriure')
        rows=[dict(x) for x in doc['rows'] if isinstance(x,dict)]
    return {'schema':'zonaok-partits-total-v1','season':SEASON,'updatedAt':'',
            'sources':{},'matches':rows}


def score_tuple(r):
    a=r.get('homeScore');b=r.get('awayScore')
    return a is not None and b is not None and all(isinstance(x,int) and not isinstance(x,bool) for x in (a,b))


def fixture_team_key(value, competition):
    """Explicit user-confirmed alias scoped to FEM11 Plata, not other teams."""
    name=norm(value)
    if norm(competition)=='FEM 11 PLATA' and name=='ESC IGUALADA FEMENI HCP':
        return 'IGUALADA FEMENI HCP'
    return name


def same_fixture(a,b):
    return a.get('iso')==b.get('iso') and a.get('time')==b.get('time') and \
        fixture_team_key(a.get('home'),a.get('competition'))==fixture_team_key(b.get('home'),b.get('competition')) and fixture_team_key(a.get('away'),a.get('competition'))==fixture_team_key(b.get('away'),b.get('competition')) and \
        (not a.get('competition') or not b.get('competition') or norm(a['competition'])==norm(b['competition']))


def canonicalize(r):
    row=dict(r)
    if row.get('league') and not row.get('leagueId'):row['leagueId']=str(row['league'])
    if row.get('id') and not row.get('matchId'):row['matchId']=str(row['id'])
    row['leagueId']=clean(row.get('leagueId'))
    row['matchId']=clean(row.get('matchId'))
    if row['leagueId'] and row['matchId']:
        if not row.get('actaUrl'):row['actaUrl']=make_match_url(row['leagueId'],row['matchId'])
        row.setdefault('actaState','pending')
    return row


# Equivalències explícites revisades. No es creen sigles per inicials.
DIRECTE_CONFIRMED_ALIASES = {
    'BARCA': {'BAR','FCB'}, 'FC BARCELONA': {'BAR','FCB','BARCA'},
    'FC BARCELONA VETERANS': {'FCBETRANS','FCBETERANS','FCBV'},
    'CP SANT CELONI': {'CPSC'}, 'CP SANT CELONI A': {'CPSCA'},
    'CP SANT CELONI B': {'CPSCB'},
    'HOQUEI CLUB CASTELLAR': {'HCC'}, 'HC VALLS': {'HCV'},
}


@lru_cache(maxsize=1)
def load_equivalence_catalog():
    path=Path(__file__).resolve().parents[1]/'zonaok-equivalencies-equips.json'
    try:
        doc=json.loads(path.read_text(encoding='utf-8'))
        if doc.get('schema')=='zonaok-equivalencies-equips-v1' and doc.get('season')==SEASON:
            return doc
    except (OSError,ValueError,TypeError):
        pass
    return {}


@lru_cache(maxsize=1)
def catalog_manual_aliases():
    result={name:set(codes) for name,codes in DIRECTE_CONFIRMED_ALIASES.items()}
    for row in load_equivalence_catalog().get('manualAliases',[]):
        if not isinstance(row,dict):continue
        name=norm(row.get('team'))
        if name:
            result.setdefault(name,set()).update(norm(code).replace(' ','') for code in row.get('shortTeams',[]) if norm(code))
    return result


def official_logo_id(url):
    # L'identificador d'escut és evidència oficial de club, no ID d'equip.
    m=re.fullmatch(r'https://sidgad\.cloud/fecapa/images/logos_clubes/([1-9]\d*)(?:_\d+)?\.(?:png|gif)',clean(url),re.I)
    return m[1] if m else ''


def build_club_alias_table(previous, packet):
    """Catàleg acumulatiu. Una sigla amb més d'un escut no es resol sola."""
    entries={}
    def add(label, club):
        label=clean(label)
        if not label or not re.fullmatch(r'[1-9]\d*',str(club)):return
        entries.setdefault(str(club),set()).add(label)
    prior=previous.get('clubAliases',{})
    if isinstance(prior,dict):
        for club,labels in prior.items():
            if isinstance(labels,list):
                for label in labels:
                    if isinstance(label,str):add(label,club)
    for doc in (previous,packet):
        logos=doc.get('clubLogos',{})
        if isinstance(logos,dict):
            for label,url in logos.items():add(label,official_logo_id(url))
        for row in doc.get('matches',doc.get('rows',[])):
            if not isinstance(row,dict):continue
            for side in ('home','away'):
                add(row.get(side),official_logo_id(row.get(side+'Logo')))
    return {club:sorted(labels,key=lambda x:(norm(x),x)) for club,labels in sorted(entries.items(),key=lambda x:int(x[0]))}


def club_alias_index(table):
    index={}
    for club,labels in table.items():
        for label in labels:index.setdefault(norm(label),set()).add(club)
    return index


def directe_team_alias(full, short, index=None):
    """Equivalència explícita o mateix escut oficial inequívoc."""
    a,b=norm(full),norm(short)
    if a==b:return bool(a)
    if not a or not b:return False
    compact=b.replace(' ','')
    confirmed=catalog_manual_aliases()
    if compact in confirmed.get(a,set()):return True
    # Si una sigla revisada pertany a un altre equip, no la reinterpretis.
    owners={name for name,aliases in confirmed.items() if compact in aliases}
    if owners and a not in owners:return False
    index=index or {}
    aa,bb=index.get(a,set()),index.get(b,set())
    return len(aa)==len(bb)==1 and aa==bb


@lru_cache(maxsize=1)
def catalog_scoped_aliases():
    """Correspondències oficials del catàleg compartit."""
    pairs={}
    for r in load_equivalence_catalog().get('teamAliases',[]):
        if not isinstance(r,dict) or r.get('source') not in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera'):continue
        a,b=norm(r.get('team')),norm(r.get('shortTeam'))
        lid=clean(r.get('leagueId'))
        if a and b and a!=b and re.fullmatch(r'\d{4,6}',lid):
            pairs.setdefault((a,b),set()).add(lid)
    return pairs


def load_standings_aliases(path=Path('zonaok-classificacions.json')):
    pairs={k:set(v) for k,v in catalog_scoped_aliases().items()}
    try:
        doc=json.loads(path.read_text(encoding='utf-8'))
    except (OSError,ValueError):return pairs
    for g in doc.get('competitions',{}).values():
        if not isinstance(g,dict):continue
        lid=clean(g.get('leagueId'))
        if not re.fullmatch(r'\d{4,6}',lid):continue
        for r in g.get('standings',[]):
            if not isinstance(r,dict) or r.get('shortTeamSource') not in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera'):continue
            a,b=norm(r.get('team')),norm(r.get('shortTeam'))
            if a and b and a!=b:pairs.setdefault((a,b),set()).add(lid)
    return pairs


@lru_cache(maxsize=1)
def catalog_group_aliases():
    result={}
    for r in load_equivalence_catalog().get('teamAliases',[]):
        if not isinstance(r,dict) or r.get('source') not in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera'):continue
        lid,group=clean(r.get('leagueId')),norm(r.get('group'))
        a,b=norm(r.get('team')),norm(r.get('shortTeam'))
        if lid and group and a and b and a!=b:
            result.setdefault(group,{}).setdefault(lid,{}).setdefault((a,b),set()).add(lid)
    return result


def group_alias_pairs(competition,league=''):
    """An exact group is stronger than a league containing multiple groups."""
    groups=catalog_group_aliases().get(norm(competition),{})
    if league:return groups.get(league)
    if len(groups)==1:return next(iter(groups.values()))
    return None


def scoped_team_equivalent(a,b,league='',pairs=None):
    """Symmetric name/code equivalence only when the code has a single owner."""
    a,b=norm(a),norm(b)
    if a and a==b:return True
    pairs=catalog_scoped_aliases() if pairs is None else pairs
    for full,short in ((a,b),(b,a)):
        owners={name for (name,code),leagues in pairs.items()
                if code==short and (not league or league in leagues)}
        if owners=={full}:return True
    return False


def state_competition(value):
    name=norm(value)
    names={'OK LIGA':'OK LIGA MASCULINA','OK LIGA FEMENINA':'OK LIGA IBERDROLA',
           'OK LIGA BRONCE NORTE':'OK LIGA BRONCE MASCULINA NORTE',
           'OK LIGA BRONCE SUR':'OK LIGA BRONCE MASCULINA SUR'}
    return names.get(name,name) if name.startswith('OK LIGA') else ''


@lru_cache(maxsize=1)
def state_alias_index():
    result={}
    for r in load_equivalence_catalog().get('stateAliases',[]):
        if not isinstance(r,dict):continue
        comp=state_competition(r.get('competition'))
        full,short=norm(r.get('team')),norm(r.get('shortTeam'))
        if comp and full and short and short!='DES':
            result.setdefault(comp,{}).setdefault(short,set()).add(full)
    return result


def state_team_names(team,competition):
    value=norm(team)
    return state_alias_index().get(state_competition(competition),{}).get(value,{value}) if value else set()


def state_team_key(team,competition):
    names=state_team_names(team,competition)
    return next(iter(names)) if len(names)==1 else norm(team)


def competition_compatible(left,right):
    a,b=norm(left),norm(right)
    if not a or not b:return False
    if a==b:return True
    if state_competition(a) or state_competition(b):return bool(state_competition(a) and state_competition(a)==state_competition(b))
    def base(s):
        return re.sub(r'\s+GRUP\s+[A-Z0-9]+$','',re.sub(r'(\s+(?:OR|PLATA|BRONZE))\s+\d+$',r'\1',s))
    return (base(a)==b or base(b)==a or (base(a)==base(b) and (a==base(a) or b==base(b))))


def direct_schedule_hold(r):
    # Explicit suspension or the federation's unplayed midnight placeholder.
    # This is schedule metadata, not a result or proof that a match started.
    return (not score_tuple(r) and
            (bool(re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT',norm(r.get('status'))))
             or r.get('time')=='00:00'))


def urgent_scoreboard_row(r,now):
    if direct_schedule_hold(r):return False
    try:start=datetime.strptime(f"{r.get('iso','')} {r.get('time','')}",'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
    except (ValueError,TypeError):return False
    elapsed=now-start
    status=norm(r.get('status'))
    if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL',status):return False
    if re.search(r'EN JOC|EN DIRECT|LIVE|PLAYING|PERIODE|PERIODO|DESCANS',status):
        return timedelta(0)<=elapsed<=timedelta(hours=6)
    return timedelta(0)<=elapsed<=timedelta(minutes=180) and bool(score_tuple(r))

def direct_live_window(r,now=None):
    now=(now or datetime.now(ZoneInfo('Europe/Madrid'))).astimezone(ZoneInfo('Europe/Madrid'))
    try:
        start=datetime.strptime(f"{r.get('iso','')} {r.get('time','')}",'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
    except (ValueError,TypeError):return False
    status=clean(r.get('status'))
    if direct_schedule_hold(r):
        return now.date()-timedelta(days=LOOKBACK_DAYS)<=start.date()<=now.date()+timedelta(days=1)
    if re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL',status,re.I):return False
    if start.date()==now.date():
        return now-start>=-timedelta(minutes=30)
    if start.date()==now.date()-timedelta(days=1) and start.hour>=20 and now.hour<4:
        return True
    # Recover missed official scores within the same seven-day window as
    # Results. Never revive an old live state or accept future results.
    return (now.date()-timedelta(days=LOOKBACK_DAYS)<=start.date()<now.date()
            and score_tuple(r)
            and not re.search(r'EN JOC|EN DIRECT|LIVE|PLAYING|PER[IÍ]OD|DESCANS',status,re.I))


def match_index(rows,incoming,mode,alias_index=None,standing_aliases=None):
    lid=clean(incoming.get('leagueId'));mid=clean(incoming.get('matchId'))
    if lid and mid:
        exact=[i for i,r in enumerate(rows) if clean(r.get('leagueId'))==lid and clean(r.get('matchId'))==mid]
        if len(exact)==1:return exact[0]
        if len(exact)>1:return None
    def compatible_id(r):
        return ((not mid or not r.get('matchId') or clean(r.get('matchId'))==mid) and
                (not lid or not r.get('leagueId') or clean(r.get('leagueId'))==lid))
    candidates=[i for i,r in enumerate(rows) if same_fixture(r,incoming) and compatible_id(r)]
    if len(candidates)==1:return candidates[0]
    if not candidates and (mid or lid):
        # Lliga/calendari poden tenir noms diferents per a la mateixa categoria.
        # L'única equivalència permesa sense nom de competició és un partit
        # ÚNIC amb data/hora/equips exactament iguals i cap ID contradictori.
        weak=[i for i,r in enumerate(rows) if compatible_id(r) and
              r.get('iso')==incoming.get('iso') and r.get('time')==incoming.get('time')
              and norm(r.get('home'))==norm(incoming.get('home'))
              and norm(r.get('away'))==norm(incoming.get('away'))]
        if len(weak)==1:return weak[0]
        if len(weak)>1:return None
    # State leagues have an independently sourced, competition-scoped alias
    # table. Never use a code from a different competition or guess an ID.
    if not candidates and state_competition(incoming.get('competition')):
        category=state_competition(incoming.get('competition'))
        possible=[]
        for i,r in enumerate(rows):
            if not compatible_id(r) or state_competition(r.get('competition'))!=category or r.get('iso')!=incoming.get('iso') or r.get('time')!=incoming.get('time'):continue
            compatible=True
            for side in ('home','away'):
                a,b=official_logo_id(r.get(side+'Logo')),official_logo_id(incoming.get(side+'Logo'))
                if a and b and a!=b:compatible=False;break
                if not state_team_names(r.get(side),category)&state_team_names(incoming.get(side),category):
                    compatible=False;break
            if compatible:possible.append(i)
        return possible[0] if len(possible)==1 else None
    if not candidates and mode in ('agenda','actes'):
        pairs=catalog_scoped_aliases() if standing_aliases is None else standing_aliases
        if pairs:
            aliases=[i for i,r in enumerate(rows) if compatible_id(r)
                     and r.get('iso')==incoming.get('iso') and r.get('time')==incoming.get('time')
                     and norm(r.get('competition'))==norm(incoming.get('competition'))
                     and all(scoped_team_equivalent(r.get(side),incoming.get(side),clean(r.get('leagueId')) or lid,group_alias_pairs(r.get('competition'),clean(r.get('leagueId')) or lid) or pairs) for side in ('home','away'))]
            if len(aliases)==1:return aliases[0]
            if len(aliases)>1:return None
    if mode=='directe' and not candidates and direct_schedule_hold(incoming):
        # The clock may have changed to 00:00. Never choose by one club or
        # by a fuzzy competition alone; require same date and exact group,
        # both team names/official group aliases, and unique fixture.
        pairs=catalog_scoped_aliases() if standing_aliases is None else standing_aliases
        holds=[]
        for i,r in enumerate(rows):
            if not compatible_id(r) or r.get('iso')!=incoming.get('iso') or norm(r.get('competition'))!=norm(incoming.get('competition')):continue
            league=clean(r.get('leagueId')) or lid
            gp=group_alias_pairs(r.get('competition'),league) or pairs
            if any(official_logo_id(r.get(side+'Logo')) and official_logo_id(incoming.get(side+'Logo')) and official_logo_id(r.get(side+'Logo'))!=official_logo_id(incoming.get(side+'Logo')) for side in ('home','away')):continue
            if all(norm(r.get(side))==norm(incoming.get(side)) or scoped_team_equivalent(r.get(side),incoming.get(side),league,gp) for side in ('home','away')):
                holds.append(i)
        if len(holds)==1:return holds[0]
        if len(holds)>1:return None
    if mode=='directe' and not candidates:
        pairs=catalog_scoped_aliases() if standing_aliases is None else standing_aliases
        def evidence(r,side):
            full,short=r.get(side),incoming.get(side)
            a,b=norm(full),norm(short)
            left_logo=official_logo_id(r.get(side+'Logo'))
            right_logo=official_logo_id(incoming.get(side+'Logo'))
            if left_logo and right_logo and left_logo!=right_logo:return -1
            if a and a==b:return 2
            league=clean(r.get('leagueId')) or lid
            group_pairs=group_alias_pairs(r.get('competition'),league)
            group_known=group_pairs is not None and any(name==a for name,_ in group_pairs)
            active_pairs=group_pairs if group_known else pairs
            owners={name for (name,code),leagues in active_pairs.items()
                    if code==b and (not league or league in leagues)}
            if owners:
                if a in owners:
                    if len(owners)==1:return 2
                    if left_logo and right_logo and left_logo==right_logo:return 2
                    if group_known:return 1
                    return -1
                # Codi oficial d'un altre equip: contradicció.
                if b.replace(' ','') not in catalog_manual_aliases().get(a,set()):return -1
            if b.replace(' ','') in catalog_manual_aliases().get(a,set()):return 2
            if left_logo and right_logo and left_logo==right_logo:return 1
            if directe_team_alias(full,short,alias_index):return 1
            # Una sigla desconeguda pot quedar pendent si l'altra banda i el
            # context identifiquen un únic partit; un nom conegut incompatible no.
            known={name for (name,code),leagues in active_pairs.items() if not league or league in leagues}
            if b in known:return -1
            return 0
        ranked=[]
        for i,r in enumerate(rows):
            if not compatible_id(r) or r.get('iso')!=incoming.get('iso') or r.get('time')!=incoming.get('time'):continue
            category=competition_compatible(r.get('competition'),incoming.get('competition'))
            e=(evidence(r,'home'),evidence(r,'away'))
            if min(e)<0:continue
            if min(e)>0:
                ranked.append((i,3 if category else 2))
            elif max(e)>=2 and category:
                ranked.append((i,1))
        if ranked:
            best=max(rank for _,rank in ranked)
            winners=[i for i,rank in ranked if rank==best]
            if len(winners)==1:return winners[0]
    return None


def register_state_final_fixtures(packet, previous):
    """State leagues are missing from the general Agenda. Register only visible
    official finals with known competition-scoped codes, then merge the score
    through the normal direct reader. Never infer an ID or pick a colliding club.
    No general fixture creation, no replacement of existing fixtures."""
    if (packet.get('schema')!='zonaok-captura-v1' or packet.get('kind')!='directe'
            or packet.get('season')!=SEASON or previous.get('schema')!='zonaok-partits-total-v1'
            or previous.get('season')!=SEASON):
        raise ValueError('Captura estatal incompatible')
    timestamp=check_when(packet.get('capturedAt'))
    local=timestamp.astimezone(ZoneInfo('Europe/Madrid'))
    rows=list(previous['matches'])
    catalog=state_alias_index()
    def overlap(a,b):
        comp=state_competition(a.get('competition'))
        return bool(comp and comp==state_competition(b.get('competition')) and
                    all(state_team_names(a.get(side),comp)&state_team_names(b.get(side),comp)
                        for side in ('home','away')))
    state_rows=[r for r in packet.get('rows',[]) if isinstance(r,dict)
                and state_competition(r.get('competition')) in catalog]
    existing=[r for r in rows if state_competition(r.get('competition'))]
    registered=[]
    for raw in state_rows:
        r=dict(raw)
        comp=state_competition(r.get('competition'))
        if (not validate_row(r,'directe') or not score_tuple(r)
                or norm(r.get('status'))!='FINAL' or r.get('calendarFallback')
                or any(clean(r.get(k)) for k in ('leagueId','matchId','actaUrl'))
                or norm(r['home'])==norm(r['away'])):
            continue
        if not (all(norm(r[side]) in catalog[comp] for side in ('home','away'))
                and local.date()-timedelta(days=LOOKBACK_DAYS)<=datetime.fromisoformat(r['iso']).date()<=local.date()):
            continue
        kickoff=datetime.strptime(r['iso']+' '+r['time'],'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
        if kickoff>local:continue
        # A possible matching fixture with a different time or unresolved date
        # must not become a duplicate. Existing final rows on other days may
        # legitimately belong to earlier rounds.
        if any(overlap(r,x) and (r['iso']==x.get('iso') or not score_tuple(x)) for x in existing):
            continue
        # A second possibly identical source row is not independent evidence.
        if sum(overlap(r,x) and r['iso']==x.get('iso') for x in state_rows)!=1:
            continue
        identities={side:sorted(catalog[comp][norm(r[side])]) for side in ('home','away')}
        # Keep the actual FECAPA abbreviations (as existing state fixtures do).
        # Candidate names are informational: a collision is never resolved by guess.
        seed=canonicalize({k:r.get(k,'') for k in ('iso','time','competition','home','away','homeLogo','awayLogo','round','venue')})
        seed.update(homeScore=None,awayScore=None,status='',actaUrl='',
                    stateFixtureSource='FECAPA:En directe (competició estatal fora de l’Agenda)',
                    stateIdentityCandidates=identities)
        rows.append(seed);existing.append(seed)
        registered.append({**{k:r[k] for k in ('iso','time','competition','home','away','homeScore','awayScore')},
                           'identityPending':[side for side,names in identities.items() if len(names)!=1]})
    return {**previous,'matches':rows},registered


def merge_unified(packet,previous,mode):
    if packet.get('schema')!='zonaok-captura-v1' or packet.get('kind')!=mode or packet.get('season')!=SEASON:
        raise ValueError('Captura incompatible: no publicar')
    timestamp=check_when(packet.get('capturedAt'))
    incoming=packet.get('rows')
    if not isinstance(incoming,list):raise ValueError('Captura no reconeguda')
    if mode=='agenda' and packet.get('scope')=='full' and not (
        packet.get('counts',{}).get('genericAgendaRows',0)>0
        or packet.get('selection',{}).get('verifiedLeagues',0)>0
    ):
        raise ValueError('Ni Agenda general amb partits ni calendaris de lliga verificats: publicació bloquejada')
    if not incoming and packet.get('scope')!='fast':raise ValueError('Captura buida en mode full: no publicar')
    if previous.get('schema')!='zonaok-partits-total-v1':raise ValueError('Esquema unificat desconegut')
    if previous.get('season')!=SEASON:raise ValueError('Temporada inesperada al JSON')
    if not incoming:
        return previous,{'new':0,'updated':0,'unmatched':0,'unchanged':0,
                         'ambiguousOrInvalid':0,'skipEmpty':True}
    alias_table=build_club_alias_table(previous,packet)
    alias_index=club_alias_index(alias_table)
    standing_aliases=load_standings_aliases() if mode=='directe' else catalog_scoped_aliases()
    rows=[canonicalize(r) for r in previous['matches']]
    counts={'new':0,'updated':0,'unmatched':0,'ambiguousOrInvalid':0,'unchanged':0}
    unmatched_details=[]
    for raw in incoming:
        if not isinstance(raw,dict):counts['ambiguousOrInvalid']+=1;continue
        r=dict(raw)
        if mode!='actes' and not validate_row(r,mode):counts['ambiguousOrInvalid']+=1;continue
        # Un calendari de lliga només és font d'Agenda amb liga+IDP verificats.
        # Les files genèriques de /ag/ no porten cap d'aquests identificadors.
        # No tornar a introduir targetes globals amb una lliga atribuïda per la URL.
        if mode=='agenda' and clean(r.get('leagueId')) and not clean(r.get('matchId')):
            counts['ambiguousOrInvalid']+=1;continue
        if mode=='actes':
            lid=clean(r.get('leagueId'));mid=clean(r.get('matchId'))
            if not official_match_url(r.get('actaUrl',''),lid,mid):counts['ambiguousOrInvalid']+=1;continue
            indexes=[i for i,x in enumerate(rows) if clean(x.get('leagueId'))==lid and clean(x.get('matchId'))==mid]
            if len(indexes)!=1:counts['unmatched']+=1;continue
            idx=indexes[0];old=rows[idx]
            previous_time=old.get('actaCheckedAt')
            if previous_time and check_when(previous_time)>timestamp:counts['unchanged']+=1;continue
            old['actaUrl']=r['actaUrl']
            if old.get('actaState')!='available' or r.get('actaState')=='available':
                old['actaState']='available' if r.get('actaState')=='available' else 'pending'
            old['actaCheckedAt']=r['actaCheckedAt'];counts['updated']+=1
            continue
        change=r.get('calendarScheduleChange') if mode=='directe' else None
        if change and r.get('calendarAnonSchedule'):
            old_slot={**r,'iso':change['previousIso'],'time':change['previousTime']}
            candidates=[i for i,x in enumerate(rows) if same_fixture(x,old_slot)]
            if len(candidates)!=1:counts['unchanged']+=1;continue
            idx=candidates[0];old=rows[idx]
            if (clean(old.get('matchId')) or score_tuple(old) or old.get('actaState')=='available'
                    or re.search(r'FINAL|ACABAT|ACABADO|FINISHED|EN JOC|EN DIRECT|LIVE|PLAYING|AJORN|APLAZ|SUSP|CANCEL|ANUL',norm(old.get('status')))
                    or sum((norm(x.get('home')),norm(x.get('away')))==(norm(old.get('home')),norm(old.get('away'))) for x in rows)!=1
                    or any(x is not old and (x.get('iso'),x.get('time'),norm(x.get('home')),norm(x.get('away')))==
                           (r.get('iso'),r.get('time'),norm(r.get('home')),norm(r.get('away'))) for x in rows)
                    or not re.fullmatch(r'\\d{4,6}',str(change.get('officialLeagueId','')))):
                counts['unchanged']+=1;continue
            try:new=datetime.strptime(r['iso']+' '+r['time'],'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
            except (KeyError,ValueError,TypeError):counts['unchanged']+=1;continue
            if new<=timestamp.astimezone(ZoneInfo('Europe/Madrid')):
                counts['unchanged']+=1;continue
            old.update(iso=r['iso'],time=r['time'],lastAgendaAt=packet['capturedAt'],
                       lastDirecteAt=packet['capturedAt'],directScheduleHoldAt=packet['capturedAt'],
                       directSchedulePrevious={'iso':change['previousIso'],'time':change['previousTime']},
                       agendaScheduleChange={**change,'capturedAt':packet['capturedAt']})
            rows[idx]=canonicalize(old);counts['updated']+=1
            continue
        if change:
            old_slot={**r,'iso':change['previousIso'],'time':change['previousTime']}
            candidates=[i for i,x in enumerate(rows) if same_fixture(x,old_slot) and all(not clean(x.get(k)) or clean(x.get(k))==clean(r.get(k)) for k in ('leagueId','matchId'))]
            if len(candidates)!=1:counts['unchanged']+=1;continue
            idx=candidates[0];old=rows[idx]
            if score_tuple(old) or old.get('actaState')=='available' or re.search(r'FINAL|ACABAT|ACABADO|FINISHED|EN JOC|EN DIRECT|LIVE|PLAYING',norm(old.get('status'))):counts['unchanged']+=1;continue
            if any(old.get(k) and check_when(old[k])>timestamp for k in ('lastAgendaAt','lastDirecteAt','directScheduleHoldAt')):counts['unchanged']+=1;continue
            if len(calendar_schedule_changes([old],[r],rows,timestamp))!=1:counts['unchanged']+=1;continue
            old.update(iso=r['iso'],time=r['time'],leagueId=r['leagueId'],matchId=r['matchId'],status=clean(r.get('status')),lastAgendaAt=packet['capturedAt'],agendaScheduleChange={**change,'capturedAt':packet['capturedAt']})
            rows[idx]=canonicalize(old);counts['updated']+=1;continue
        idx=match_index(rows,r,mode,alias_index,standing_aliases)
        if idx is None:
            if mode!='agenda':
                counts['unmatched']+=1
                if mode=='directe':
                    possible=[{k:x.get(k) for k in ('iso','time','competition','home','away','leagueId','matchId')} for x in rows if x.get('iso')==r.get('iso') and x.get('time')==r.get('time')]
                    unmatched_details.append({'reason':'no_unique_fixture','fecapa':{k:r.get(k) for k in ('iso','time','competition','home','away','homeScore','awayScore','homeLogo','awayLogo','leagueId','matchId','status')},'sameTimeCandidates':possible[:30]})
                continue
            rows.append(canonicalize(r));counts['new']+=1;continue
        old=rows[idx]
        if mode=='directe' and r.get('calendarIdentityOnly'):
            # No fixture identity guess: same kickoff, both team names, and a
            # unique match in this catalog. Never rewrite a score or status.
            lid,mid=clean(r.get('leagueId')),clean(r.get('matchId'))
            if (not lid or not mid or clean(old.get('matchId'))
                    or base_fixture_key(old)!=base_fixture_key(r)
                    or (clean(old.get('leagueId')) and clean(old['leagueId'])!=lid)
                    or any(x is not old and clean(x.get('leagueId'))==lid
                           and clean(x.get('matchId'))==mid for x in rows)):
                counts['unchanged']+=1;continue
            old.update(leagueId=lid,matchId=mid,lastDirecteAt=packet['capturedAt'])
            rows[idx]=canonicalize(old);counts['updated']+=1
            continue
        if mode=='directe' and os.environ.get('ZONAOK_URGENT_LIVE')=='1' and re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',norm(old.get('status'))) and score_tuple(old):
            from zonaok_live_finals import just_finished
            if not just_finished(old,timestamp) and score_tuple(old)==score_tuple(r):
                counts['unchanged']+=1;continue
        if mode=='directe' and r.get('calendarFallback'):
            if score_tuple(old) or base_fixture_key(old)!=base_fixture_key(r) or not score_tuple(r) or any(clean(old.get(k)) and clean(old.get(k))!=clean(r.get(k)) for k in ('leagueId','matchId')):
                counts['unchanged']+=1;continue
        # A confirmed official acta cannot be overwritten by agenda or live scores.
        if old.get("scoreSource")=="FECAPA:acta_oficial" and old.get("actaState")=="available" and score_tuple(old):
            counts["unchanged"]+=1;continue
        if archived_complete(old):
            counts['unchanged']+=1
            continue
        prop='lastAgendaAt' if mode=='agenda' else 'lastDirecteAt'
        previous_time=old.get(prop)
        if previous_time and check_when(previous_time)>timestamp:counts['unchanged']+=1;continue
        if mode=='agenda':
            if old.get('directScheduleHoldAt') and check_when(old['directScheduleHoldAt'])>timestamp:
                counts['unchanged']+=1;continue
            for field in ('iso','time','competition','home','away','venue','homeLogo','awayLogo','matchId','leagueId','round'):
                if field=='time' and score_tuple(old) and not score_tuple(r) and old.get('iso')==r.get('iso'):
                    continue  # conservar hora del registre amb marcador, no l'hora de la fitxa buida
                if r.get(field) not in (None,''):old[field]=r[field]
            if score_tuple(r) and not (old.get('lastDirecteAt') or old.get('directeUpdatedAt') or
                                           norm(old.get('scoreSource')) in ('EN DIRECTE','DIRECTE')):
                old['homeScore']=r['homeScore'];old['awayScore']=r['awayScore']
                old['scoreSource']='Agenda';old['scoreUpdatedAt']=packet['capturedAt']
            # Agenda és autoritat per ajornaments/cancel·lacions i reprogramacions.
            excluded=lambda x:bool(re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL|HORARI PENDENT',clean(x),re.I))
            old_final=bool(re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',clean(old.get('status')),re.I)) and score_tuple(old)
            if r.get('status') and not old_final and (excluded(r['status']) or excluded(old.get('status')) or not (old.get('lastDirecteAt') or old.get('directeUpdatedAt'))):
                old['status']=r['status']
        else:
            # Official suspensions and the 00:00 placeholder invalidate an
            # old kickoff, but cannot overwrite completed/started fixtures.
            if direct_schedule_hold(r):
                if score_tuple(old) or old.get('actaState')=='available' or re.search(r'FINAL|ACABAT|ACABADO|FINISHED|FULL TIME|EN JOC|EN DIRECT|LIVE|PLAYING|PERIODE|PERIODO|DESCANS',norm(old.get('status'))):
                    counts['unchanged']+=1;continue
                if (old.get('iso'),old.get('time'))!=(r.get('iso'),r.get('time')):
                    old['directSchedulePrevious']={'iso':old.get('iso'),'time':old.get('time')}
                old['iso'],old['time']=r['iso'],r['time']
                label=clean(r.get('status'))
                if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL',norm(label)):
                    old['status']=label
                elif not re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL',norm(old.get('status'))):
                    old['status']='HORARI PENDENT'
                old['lastDirecteAt']=packet['capturedAt']
                old['directeUpdatedAt']=packet['capturedAt']
                old['directScheduleHoldAt']=packet['capturedAt']
                for field in ('leagueId','matchId'):
                    if not old.get(field) and r.get(field):old[field]=r[field]
                rows[idx]=canonicalize(old);counts['updated']+=1
                continue
            # Marcadors només sobre partits coneguts i amb identificació inequívoca.
            if re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL|HORARI PENDENT',clean(old.get('status')),re.I):
                counts['unchanged']+=1;continue
            if re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',clean(old.get('status')),re.I) and score_tuple(old) and not re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',clean(r.get('status')),re.I):
                counts['unchanged']+=1;continue
            for field in ('leagueId','matchId'):
                if not old.get(field) and r.get(field):old[field]=r[field]
            if score_tuple(r):
                final_rx=r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME|ACTA TANCADA|ACTA CERRADA)\b'
                if re.search(final_rx,clean(r.get('status')),re.I) and (not old.get('finalDetectedAt') or score_tuple(old)!=score_tuple(r) or not re.search(final_rx,clean(old.get('status')),re.I)):
                    old['finalDetectedAt']=packet['capturedAt']
                old['homeScore']=r['homeScore'];old['awayScore']=r['awayScore']
                old['scoreSource']='FECAPA:calendari' if r.get('calendarFallback') else 'En directe';old['scoreUpdatedAt']=packet['capturedAt']
            if r.get('status') and not re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL',clean(r['status']),re.I):old['status']=r['status']
            old['directeUpdatedAt']=packet['capturedAt']
        old[prop]=packet['capturedAt']
        rows[idx]=canonicalize(old);counts['updated']+=1
    for i,row in enumerate(rows):rows[i]=canonicalize(row)
    rows.sort(key=lambda r:(r.get('iso',''),r.get('time',''),norm(r.get('competition')),norm(r.get('home'))))
    sources=dict(previous.get('sources',{}))
    prev_mode=dict(sources.get(mode,{}))
    selection=packet.get('selection',{})
    progress={k:selection[k] for k in ('nextFullOffset','nextFullKey','nextFastOffset','fullCompleted',
                                       'catalogueLeagues','pendingLeagueIds','verifiedLeagueIds',
                                       'failedLeagueIds','verifiedLeagues','unverifiedLeagues')
              if k in selection}
    sources[mode]={**prev_mode,'capturedAt':packet['capturedAt'],'mergedAt':utc_now(),**counts,**progress}
    # Full per lots: reiniciar només quan realment s'ha acabat el catàleg.
    # El cursor viatja al JSON final, no a un fitxer de control extern.
    club_logos=dict(previous.get('clubLogos') or {})
    raw_logos=packet.get('clubLogos')
    if isinstance(raw_logos,dict):
        for name,url in raw_logos.items():
            if (clean(name) and isinstance(url,str) and
                re.fullmatch(r'https://sidgad\.cloud/fecapa/images/logos_clubes/\d+(?:_\d+)?\.(?:png|gif)',url,re.I)):
                club_logos[clean(name)]=url
    result={**previous,'schema':'zonaok-partits-total-v1','season':SEASON,'updatedAt':utc_now(),
            'sources':sources,'matches':rows,'clubLogos':club_logos,'clubAliases':alias_table,'stats':{'total':len(rows),'withScores':sum(score_tuple(x) for x in rows),
                      'withActaLinks':sum(bool(x.get('actaUrl')) for x in rows),
                      'verifiedActes':sum(x.get('actaState')=='available' for x in rows)}}
    if mode=='directe':counts['unmatchedDetails']=unmatched_details
    return result,counts


def write_compatibility(doc):
    """Derivats de resultats i actes; el catàleg HC és l’única agenda operativa."""
    rows=doc['matches'];now=utc_now()
    base={'schema':'zonaok-all-v1','season':SEASON,'publishedAt':now,'source':'FECAPA-PLAYWRIGHT'}
    # No regenerar el mirall complet d’agenda: els lectors utilitzen CANONICAL.
    today_local=datetime.now(ZoneInfo('Europe/Madrid'))
    cutoff=(today_local-timedelta(days=7)).strftime('%Y-%m-%d')
    today=today_local.strftime('%Y-%m-%d')
    done=[r for r in rows if cutoff<=r.get('iso','')<=today and score_tuple(r) and \
          not re.search(r'EN JOC|EN DIRECTE|PLAYING|LIVE|IN PROGRESS',clean(r.get('status')),re.I)]
    results={**base,'kind':'resultats-7dies','agendaCount':len(rows),'rows':done}
    Path('zonaok-tots-resultats-7dies.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    # Mirall compatible amb index.html (l'aplicació admet fins a 20.000 fitxes).
    # El JSON unificat continua sent la font completa, sense límit de 1.200.
    fixtures=[]
    for r in rows:
        if not (check_iso(r.get('iso')) and check_time(r.get('time')) and r.get('home') and r.get('away')):continue
        lid=clean(r.get('leagueId'));mid=clean(r.get('matchId'))
        url=make_match_url(lid,mid)
        if url:fixtures.append({'league':lid,'id':mid,'iso':r['iso'],'time':r['time'],
                                'home':r['home'],'away':r['away'],'actaUrl':url})
    prior=Path('zonaok-actes.json')
    if prior.exists():
        try:
            old=json.loads(prior.read_text(encoding='utf-8'))
            if old.get('version')==1 and isinstance(old.get('fixtures'),list):
                by_id={(x['league'],x['id']):x for x in fixtures}
                for x in old['fixtures']:
                    if isinstance(x,dict) and x.get('league') and x.get('id') and (x['league'],x['id']) not in by_id:by_id[(x['league'],x['id'])]=x
                fixtures=list(by_id.values())
            else:return {'legacyActes':'Esquema antic desconegut; conservat'}
        except (ValueError,KeyError):return {'legacyActes':'Fitxer antic malformat; conservat'}
    if len(fixtures)>MAX_LEGACY_ACTA_FIXTURES:return {'legacyActes':f'Conservat: {len(fixtures)} supera límit de {MAX_LEGACY_ACTA_FIXTURES}'}
    prior.write_text(json.dumps({'version':1,'generatedAt':now,'source':'FECAPA-PLAYWRIGHT',
                                 'fixtures':fixtures},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    return {'legacyActes':len(fixtures),'resultsLast7Days':len(done)}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='command',required=True)
    a=sub.add_parser('collect');a.add_argument('--mode',choices=['agenda','directe','actes'],required=True)
    a.add_argument('--scope',choices=['fast','full'],default='fast',help='fast=actualitzacio rapida; full=històric per lots')
    a.add_argument('--offset',default='auto',help='full: desplacament de lot, o auto (cursor guardat al JSON)')
    a.add_argument('--pages',type=int,default=10,help='Nombre maxim de pagines de /ag/')
    a.add_argument('--limit',type=int,default=20,help='Agenda: lligues; Actes: partits; Directe: ignorat. 0=totes.')
    a.add_argument('--capture',required=True);a.add_argument('--report',required=True)
    v=sub.add_parser('validate',help='Verificar que no es perden partits davant del HEAD de GitHub')
    v.add_argument('--output',default=str(CANONICAL))
    b=sub.add_parser('merge');b.add_argument('--mode',choices=['agenda','directe','actes'],required=True)
    b.add_argument('--capture',required=True);b.add_argument('--output',default=str(CANONICAL));b.add_argument('--report',required=True)
    b.add_argument('--compat',action='store_true',help='Generar miralls dels JSON que encara usa l’app')
    b.add_argument('--register-state-finals',action='store_true',help='Alta separada de finals estatals que no consten a Agenda')
    args=parser.parse_args()
    if args.command=='validate':
        new=load_unified(Path(args.output))
        count=len(new['matches'])
        try:
            text=subprocess.check_output(['git','show',f'HEAD:{args.output}'],stderr=subprocess.DEVNULL)
            old=json.loads(text)
            if old.get('schema')!='zonaok-partits-total-v1':raise ValueError('HEAD: esquema desconegut')
            if count<len(old.get('matches',[])):
                raise ValueError(f'ERROR: {count} partits nous, {len(old["matches"])} antics: no publicar')
        except subprocess.CalledProcessError:
            pass   # Primera publicació sense JSON anterior.
        print('Validació correcta: ',count,'partits conservats')
        return 0
    if args.command=='collect':
        if args.limit<0 or args.pages<1 or args.pages>100:parser.error('limit >= 0 i pages entre 1 i 100')
        packet,diag=asyncio.run(collect(args))
        Path(args.capture).write_text(json.dumps(packet,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        Path(args.report).write_text(json.dumps(diag,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(json.dumps(diag,ensure_ascii=False,indent=2))
        if args.mode=='agenda' and (not packet['rows'] or not diag.get('publishSafe',True)):
            print('ERROR: Agenda no publicable; revisar registres de liga+IDP. Diagnòstic DESAT a '+args.report,file=sys.stderr)
            return 2
        return 0
    packet=json.loads(Path(args.capture).read_text(encoding='utf-8'))
    previous=load_unified(Path(args.output))
    registered=[]
    if args.register_state_finals:
        if args.mode!='directe':parser.error('Alta estatal només amb la captura En directe')
        previous,registered=register_state_final_fixtures(packet,previous)
    doc,diagnostic=merge_unified(packet,previous,args.mode)
    if args.register_state_finals:
        diagnostic['stateRegistered']=len(registered)
        diagnostic['stateRegistrationDetails']=registered
        if not diagnostic.get('skipEmpty'):
            doc['sources']['directe']['stateRegistered']=len(registered)
    if not diagnostic.get('skipEmpty'):
        Path(args.output).write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        if args.compat:diagnostic.update(write_compatibility(doc))
    Path(args.report).write_text(json.dumps(diagnostic,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(diagnostic,ensure_ascii=False,indent=2));return 0

if __name__=='__main__':
    try:sys.exit(main())
    except Exception as exc:sys.exit('ERROR ZonaOK AUTO (no publicat): '+str(exc))
,'',norm(v))
    local_now=now.astimezone(ZoneInfo('Europe/Madrid'))
    out=[]
    for old in targets:
        if (clean(old.get('matchId')) or score_tuple(old) or old.get('actaState')=='available'
                or re.search(r'FINAL|ACABAT|ACABADO|FINISHED|EN JOC|EN DIRECT|LIVE|PLAYING|AJORN|APLAZ|SUSP|CANCEL|ANUL',norm(old.get('status')))):
            continue
        if sum(pair(x)==pair(old) for x in catalog)!=1:continue
        found=[x for x in official_rows if pair(x)==pair(old)]
        if len(found)!=1:continue
        current=found[0]
        if (clean(current.get('leagueId'))!=str(league) or clean(current.get('matchId'))
                or score_tuple(current) or not family(old.get('competition'))
                or family(old.get('competition'))!=family(current.get('competition'))
                or not check_iso(current.get('iso')) or not check_time(current.get('time'))
                or current.get('time')=='00:00'
                or re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL|EN JOC|EN DIRECT|LIVE|PLAYING',norm(current.get('status')))):
            continue
        if (current['iso'],current['time'])==(old.get('iso'),old.get('time')):continue
        try:
            new=datetime.strptime(current['iso']+' '+current['time'],'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
        except (ValueError,TypeError):continue
        if new<=local_now:continue
        if any(x is not old and (x.get('iso'),x.get('time'))==(current['iso'],current['time'])
               and pair(x)==pair(old) for x in catalog):continue
        out.append({**old,'iso':current['iso'],'time':current['time'],
                    'calendarAnonSchedule':True,
                    'calendarScheduleChange':{'previousIso':old['iso'],'previousTime':old['time'],
                        'proof':'unique-official-calendar-pair-no-idp',
                        'officialLeagueId':str(league),'officialCompetition':current['competition']}})
    return out


async def collect_base_calendar_fallback(ctx,diagnostic,primary_rows=()):
    """Bounded rotating calendar scan in the existing En directe cycle.
    Never block a valid general/territorial capture on a calendar error."""
    rows=load_unified(CANONICAL)['matches']
    now=datetime.now(ZoneInfo('Europe/Madrid'))
    try:standings=json.loads(Path('zonaok-classificacions.json').read_text(encoding='utf-8'))
    except (OSError,ValueError):standings={}
    urgent=os.environ.get('ZONAOK_URGENT_LIVE')=='1'
    # Do not revisit a fixture already resolved by this same primary capture.
    resolved={base_fixture_key(r) for r in primary_rows if score_tuple(r) and re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO)\b',norm(r.get('status')))}
    targets=base_calendar_targets(rows,now,standings,days=0 if urgent else 7,all_categories=True,include_scored_identity=True)
    targets={lid:[r for r in pending if base_fixture_key(r) not in resolved or not clean(r.get('matchId'))] for lid,pending in targets.items()}
    targets={lid:pending for lid,pending in targets.items() if pending}
    ids=sorted(targets,key=lambda k:(-len(targets[k]),int(k)))
    if not ids:return []
    # Rotate through all candidate leagues, with at most four requests per
    # cycle. A persistent failure cannot monopolise the calendar scan.
    # Prioritize the territories whose sidebar did not provide coverage, but
    # keep rotation within the priority set and reserve one slot for others.
    regions=set(diagnostic.get('territoriesNeedingRecovery',[]))
    priority=[lid for lid in ids if any(re.search(r'\b'+region+r'\b',norm(r.get('competition'))) for region in regions for r in targets[lid])]
    others=[lid for lid in ids if lid not in priority]
    def rotate(pool,n):
        if not pool:return []
        # Match the five-minute Live cadence; advance the bounded batch on each turn.
        offset=(int(now.timestamp())//300*max(n,1))%len(pool)
        return (pool+pool)[offset:offset+min(n,len(pool))]
    limit=2 if urgent else 4
    # Today's overdue anonymous fixtures take the first slots. Repeated
    # failures rotate to another league on the next five-minute tick.
    today=now.date().isoformat()
    needs_score=[lid for lid in ids if any(r.get('iso')==today and not clean(r.get('matchId')) and not score_tuple(r) for r in targets[lid])]
    needs_identity=[lid for lid in ids if lid not in needs_score and any(r.get('iso')==today and not clean(r.get('matchId')) for r in targets[lid])]
    selected=rotate(needs_score,limit)
    selected+=rotate(needs_identity,limit-len(selected))
    for pool in (priority,others):
        remaining=[lid for lid in pool if lid not in selected]
        selected+=rotate(remaining,limit-len(selected))
    reports={}
    async def read_one(lid):
        page=await ctx.new_page()
        try:
            response=await page.goto(ROOT+f'?liga={lid}&vista=calendar',wait_until='domcontentloaded',timeout=12000)
            if response and response.status>=400:
                reports[lid]={'status':'http_'+str(response.status),'pending':len(targets[lid])};return []
            await page.wait_for_selector('table.sidgad-calendario-table tr.sidgad-calendario-partido:visible, table.sidgad-calendario-table button.sidgad-calendario-action-details:visible',timeout=10000)
            data=await page.evaluate(JS_CALENDAR,lid)
            accepted,meta=verified_league_rows(lid,data['rows'],[])
            recovered=base_calendar_scores(targets[lid],accepted,rows)
            recovered.extend(base_calendar_identities(targets[lid],accepted,rows))
            # A stable official ID permits a fixture-level schedule update even
            # if unrelated rows lack IDs. For anonymous fixtures, require full
            # calendar coverage or an unambiguous pair among ALL extracted rows.
            if not meta['foreignRows'] and meta['seenLeagueIds']==[str(lid)]:
                def pair_key(r, comp):
                    return (fixture_team_key(r.get('home'),comp),fixture_team_key(r.get('away'),comp))
                schedule_targets=[old for old in targets[lid] if old.get('matchId') or meta['verified'] or sum(pair_key(raw,old.get('competition'))==pair_key(old,old.get('competition')) for raw in data['rows'])==1]
                recovered.extend(calendar_schedule_changes(schedule_targets,accepted,rows,now))
            # Report only the relevant fixture evidence, not the whole calendar.
            target_evidence=[]
            for old in targets[lid]:
                comp=old.get('competition')
                def same_pair(raw):
                    return all(fixture_team_key(raw.get(side),comp)==fixture_team_key(old.get(side),comp) for side in ('home','away'))
                target_evidence.append({'target':{k:old.get(k) for k in ('iso','time','competition','home','away','leagueId','matchId')},
                    'calendarCandidates':[{k:raw.get(k) for k in ('iso','time','competition','home','away','leagueId','matchId','status','homeScore','awayScore')} for raw in data['rows'] if same_pair(raw)][:8]})
            reports[lid]={'targetEvidence':target_evidence,'status':meta['status'],'pending':len(targets[lid]),'officialRows':len(accepted),
                'rawRows':len(data['rows']),'recovered':len(recovered),'explicitFinals':sum(r['status']=='FINAL' for r in recovered)}
            if not recovered:
                info=await page.evaluate(JS_DOM_DIAGNOSTIC)
                reports[lid]['dom']={k:info.get(k) for k in ('url','headings','tables','firstTables','anchors')}
            return recovered
        except Exception as exc:
            reports[lid]={'status':type(exc).__name__,'pending':len(targets[lid])}
            try:
                info=await page.evaluate(JS_DOM_DIAGNOSTIC)
                reports[lid]['dom']={k:info.get(k) for k in ('url','headings','tables','firstTables','anchors')}
            except Exception:pass
            return []
        finally:await page.close()
    found=await asyncio.gather(*(read_one(lid) for lid in selected),return_exceptions=True)
    recovered=[r for batch in found if isinstance(batch,list) for r in batch]
    diagnostic['baseCalendarFallback']={'pendingLeagues':len(ids),'pendingFixtures':sum(map(len,targets.values())),
        'selected':selected,'checks':reports,'recovered':len(recovered)}
    return recovered


# The official territorial navigation has an explicit all-categories
# button and separate category buttons (as on the FECAPA competition page).
# Only the unique visible navigation control is clicked, never a marker badge.
TERRITORIAL_CATEGORY_FILTERS = (
    ('TOTES', r'^(?:TOTES LES CATEGORIES|TODAS LAS CATEGOR[IÍ]AS)$'),
    ('BENJAMI', r'^BENJAM[IÍ]$'),
    ('PREBENJAMI', r'^PRE\s?BENJAM[IÍ]$'),
    ('INICIACIO', r'^(?:INICIACI[OÓ]N?|PB[- ]?INICIACI[OÓ]N?)$'),
)

async def territorial_navigation_control(page, pattern):
    candidates=[]
    for item in await page.get_by_text(re.compile(pattern,re.I)).all():
        if await item.is_visible() and await item.evaluate(
                "e=>!e.closest('#sidgad-seccion-partidos,.sidgad-liga-grupo')"):
            candidates.append(item)
    return candidates[0] if len(candidates)==1 else None

def sidebar_fixture_signature(probe):
    """Use fixture identities, not changing scores, to detect navigation."""
    return frozenset((r.get('iso'),r.get('time'),norm(r.get('competition')),
                      norm(r.get('home')),norm(r.get('away')))
                     for r in probe.get('rows',[]) if validate_row(r,'directe'))

def sidebar_capture(probe, previous=frozenset()):
    """All season-verified rows are official; coverage is a separate question."""
    if probe.get('errors') or not probe.get('seasonText') or not probe.get('counts'):
        return [],'unverified_or_empty'
    rows=probe.get('rows',[])
    if not rows:return [],'unverified_or_empty'
    # A regional tab showing exclusively state-league rows is not evidence
    # of regional navigation. Do not mix those rows into HC territory counts.
    if all(state_competition(r.get('competition')) for r in rows):return [],'unverified_or_empty'
    if probe['counts'].get('territoryMatched'):
        return rows,'verified'
    if previous and sidebar_fixture_signature(probe)!=previous:
        return rows,'changed_without_territorial_header'
    return rows,'unchanged_without_territorial_header'

async def territorial_category_captures(page, territory, previous=frozenset()):
    """Read each real category filter; reject stale rows from another region."""
    rows=[]; reports={}
    for label,pattern in TERRITORIAL_CATEGORY_FILTERS:
        control=await territorial_navigation_control(page,pattern)
        if control is None:
            reports[label]={'status':'control_unavailable','exported':0}
            continue
        try:
            await control.click(timeout=2000)
            await page.wait_for_timeout(1200)
            probe=await page.evaluate(JS_DIRECTE,territory)
            batch,status=sidebar_capture(probe,previous)
            rows.extend(batch)
            if batch:previous=sidebar_fixture_signature(probe)
            reports[label]={'status':status,'exported':len(batch),
                'withScores':sum(score_tuple(r) for r in batch),
                'observedHeaders':probe.get('headers',[]),'scoreFormats':probe.get('scoreFormats',[])}
        except Exception as exc:
            reports[label]={'status':type(exc).__name__,'exported':0}
    return rows,reports

def directe_access_denials(diagnostic):
    """Distinguish a refused essential portal resource from a slow selector.

    Never attempt to work around an HTTP denial or mark an unverified capture
    as successful. An unrelated image or stylesheet is not a data denial.
    """
    denied=[]
    for item in diagnostic.get('networkEvidence',[]):
        if item.get('kind')!='http' or item.get('status') not in (401,403,429):
            continue
        url=urlparse(item.get('url',''))
        essential=(item.get('resource')=='document' and url.hostname in VALID_HOSTS)
        essential |= (item.get('resource')=='script' and
            url.hostname=='www.server2.sidgad.es' and
            url.path in ('/new_portal/assets/js/sidgad-core.js',
                         '/new_portal/assets/js/sidgad-router.js',
                         '/new_portal/assets/js/sidgad-portada.js'))
        if essential:
            denied.append({'url':item['url'],'status':item['status']})
    return denied


def require_directe_access(diagnostic):
    denied=directe_access_denials(diagnostic)
    if denied:
        diagnostic['accessDenied']=denied
        diagnostic['publishSafe']=False
        raise PermissionError('FECAPA: recurs essencial rebutjat HTTP '+str(denied[0]['status'])+
                              '; captura aturada sense modificar resultats')


REGIONAL_TABS = ('BARCELONA','LLEIDA','TARRAGONA','GIRONA')

def pending_regional_tabs(fixtures, general_rows, now):
    """Skip a region only when every unresolved target can be safely routed.
    A verified exact final in the general capture needs no second lookup.
    Unknown region, ambiguous identity or missing catalogue: retain all tabs.
    """
    from zonaok_match_cycle import hc_capture_due
    if not fixtures:
        return REGIONAL_TABS
    due = [r for r in fixtures if hc_capture_due([r],now)[0]]
    needed = set()
    for r in due:
        # Exact official identifiers are the only evidence for skipping a
        # pending target already satisfied by the general scoreboard.
        lid,mid=clean(r.get('leagueId')),clean(r.get('matchId'))
        if lid and mid:
            found=[v for v in general_rows if clean(v.get('leagueId'))==lid and clean(v.get('matchId'))==mid]
            if len(found)==1 and re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO)\b',norm(found[0].get('status'))) and score_tuple(found[0]):
                continue
        label=norm(r.get('competition'))
        regions={region for region in REGIONAL_TABS if re.search(r'\b'+region+r'\b',label)}
        if len(regions)!=1:
            return REGIONAL_TABS
        needed.update(regions)
    return tuple(region for region in REGIONAL_TABS if region in needed)


async def collect_directe(ctx,args,diagnostic):
    page=await ctx.new_page()
    try:
        await page.goto(ROOT,wait_until='domcontentloaded',timeout=40000)
        await page_ready(page,'#sidgad-seccion-partidos',20000)
        require_directe_access(diagnostic)
        # La pestanya En directe pot estar tancada; fem clic només si cal.
        if not await page.locator('#sidgad-seccion-partidos .sidgad-partido-fila').count():
            for name in ('EN DIRECTO','EN DIRECTE','DIRECTO'):
                found=page.get_by_text(name,exact=True)
                if await found.count():
                    try:await found.first.click(timeout=2400);break
                    except Exception:pass
        # The season control can appear after the match list. Retry a
        # verified read, never accept an empty or wrong season.
        data={}
        for attempt in range(3):
            require_directe_access(diagnostic)
            season=page.locator('#sidgad-season-selector')
            try:
                await season.wait_for(state='attached',timeout=12000)
                await page.wait_for_function(
                    """() => [...(document.querySelector('#sidgad-season-selector')?.options||[])].some(o=>/2026\\s*[/-]\\s*2027/.test(o.textContent||''))""",
                    timeout=12000)
                for o in await season.locator('option').all():
                    if re.search(r'2026\s*[/-]\s*2027',clean(await o.inner_text())):
                        value=await o.get_attribute('value')
                        if await season.input_value()!=value:
                            await season.select_option(value=value)
                        break
                await page_ready(page,'#sidgad-seccion-partidos .sidgad-partido-fila',12000)
                data=await page.evaluate(JS_DIRECTE)
                if not data.get('errors') and data.get('seasonText') and data.get('counts'):
                    break
            except Exception as exc:
                diagnostic['warnings'].append(f'Temporada, intent {attempt+1}: {type(exc).__name__}')
            require_directe_access(diagnostic)
            if attempt<2:
                await page.reload(wait_until='domcontentloaded',timeout=35000)
                await page.wait_for_timeout(1500)
        if not data:
            try:
                diagnostic['failureDOM']=await page.evaluate("""() => ({title:document.title,ready:document.readyState,season:!!document.querySelector('#sidgad-season-selector'),tables:document.querySelectorAll('table').length,body:(document.body?.innerText||'').slice(0,500)})""")
            except Exception as exc:
                diagnostic['warnings'].append('DOM: '+type(exc).__name__)
            data={'errors':['Temporada no verificada després de tres intents']}
        diagnostic['counts']=data.get('counts',{})
        diagnostic['warnings'].extend(data.get('errors',[]))
        diagnostic['seasonText']=data.get('seasonText','')
        if data.get('errors') or not data.get('seasonText') or not data.get('counts'):
            raise ValueError('Captura En directe no verificable: '+str(data.get('errors',[])))
        all_rows=list(data.get('rows',[]))
        territories={'GENERAL':{'status':'verified',**data['counts']}}
        # One browser and one publication; the four official regional tabs
        # expose Benjamí/Prebenjamí omitted by the general federation tab.
        selected_regions=REGIONAL_TABS
        if os.environ.get('ZONAOK_URGENT_LIVE')=='1':
            try:
                catalog=load_unified(CANONICAL)
                selected_regions=pending_regional_tabs(catalog['matches'],all_rows,datetime.now(ZoneInfo('Europe/Madrid')))
            except (OSError,ValueError,TypeError,KeyError,ImportError) as exc:
                diagnostic['warnings'].append('Filtre territorial: '+type(exc).__name__)
        diagnostic['regionalSelection']={'selected':list(selected_regions),'skipped':[r for r in REGIONAL_TABS if r not in selected_regions]}
        for territory in selected_regions:
            try:
                # Match the visible navigation label, not a badge in the match list.
                tabs=[]
                for candidate in await page.get_by_text(re.compile(r'^'+territory+r'$',re.I)).all():
                    if await candidate.is_visible() and await candidate.evaluate(
                        "e=>!e.closest('#sidgad-seccion-partidos,.sidgad-liga-grupo')"):
                        tabs.append(candidate)
                if len(tabs)!=1:
                    raise ValueError(f'Pestanya no identificada de manera única: {len(tabs)}')
                before=await page.evaluate(JS_DIRECTE)
                previous=sidebar_fixture_signature(before)
                await tabs[0].click(timeout=5000)
                # FECAPA exposes the lateral scoreboard beside LLIGUES.
                # Select that real view so all category controls are available.
                leagues=await territorial_navigation_control(page,r'^(LLIGUES|LIGAS)$')
                if leagues is not None:
                    try:await leagues.click(timeout=2000)
                    except Exception:pass
                probe={};initial=[];initial_status='unverified_or_empty'
                for attempt in range(8):
                    await page.wait_for_timeout(1200)
                    probe=await page.evaluate(JS_DIRECTE,territory)
                    initial,initial_status=sidebar_capture(probe,previous)
                    if initial_status in ('verified','changed_without_territorial_header'):break
                # Read every category in the official side panel. A missing
                # territorial badge never suppresses a valid score.
                extra,filters=await territorial_category_captures(page,territory,
                    sidebar_fixture_signature(probe) if initial else previous)
                regional_rows=unique_rows(initial+extra,'directe')
                territorial_headers=sorted(set(h for report in filters.values()
                    for h in report.get('observedHeaders',[])))
                verified=(initial_status=='verified' or any(report.get('status')=='verified' for report in filters.values()))
                changed=(initial_status=='changed_without_territorial_header' or any(report.get('status')=='changed_without_territorial_header' for report in filters.values()))
                status='verified' if verified else 'changed_without_territorial_header' if changed else 'unverified_or_empty'
                territories[territory]={'status':status,'initialStatus':initial_status,
                    'exported':len(regional_rows),'initialRows':len(initial),
                    'withScores':sum(score_tuple(r) for r in regional_rows),
                    'categoryFilters':filters,
                    'observedHeaders':sorted(set(probe.get('headers',[])+territorial_headers)),
                    'scoreFormats':probe.get('scoreFormats',[])}
                if status!='verified':
                    diagnostic['warnings'].append(f'{territory}: cobertura territorial pendent de verificar ({status})')
                all_rows.extend(regional_rows)
            except Exception as exc:
                territories[territory]={'status':'error','exported':0}
                diagnostic['warnings'].append(f'{territory}: {type(exc).__name__}: {str(exc)[:160]}')
        rows=unique_rows(all_rows,'directe')
        now=datetime.now(ZoneInfo('Europe/Madrid'))
        diagnostic['selectionWindow']={'checkedAt':now.isoformat(),'uniqueRows':len(rows),
            'dates':sorted(set(r['iso'] for r in rows)),
            'withScores':sum(score_tuple(r) for r in rows)}
        rows=[r for r in rows if direct_live_window(r,now)]
        if os.environ.get('ZONAOK_URGENT_LIVE')=='1':
            rows=[r for r in rows if urgent_scoreboard_row(r,now)]
        diagnostic['selectionWindow']['accepted']=len(rows)
        diagnostic['selectionWindow']['acceptedWithScores']=sum(score_tuple(r) for r in rows)
        diagnostic['territoriesNeedingRecovery']=[k for k in selected_regions if territories.get(k,{}).get('status')!='verified']
        require_directe_access(diagnostic)
        try:
            # Keep the primary capture intact; calendar fallback only fills
            # unresolved exact fixtures and is never allowed to replace a score.
            rows.extend(await asyncio.wait_for(collect_base_calendar_fallback(ctx,diagnostic,rows),timeout=25 if os.environ.get('ZONAOK_URGENT_LIVE')=='1' else 35))
        except Exception as exc:
            diagnostic['warnings'].append('Calendaris base: '+type(exc).__name__)
        require_directe_access(diagnostic)
        diagnostic['territories']=territories
        diagnostic['counts']['territoriesVerified']=sum(x['status']=='verified' for x in territories.values())
        diagnostic['counts']['territorialRows']=sum(x.get('exported',0) for k,x in territories.items() if k!='GENERAL')
        diagnostic['counts']['validRows']=len(rows)
        diagnostic['sourceUrl']=page.url
        return rows
    finally:await page.close()


def league_ids_from_files():
    ids=set()
    for path in (Path('zonaok-classificacions.json'),CANONICAL):
        if not path.exists():continue
        try:
            doc=json.loads(path.read_text(encoding='utf-8'))
            if 'classificacions' in path.name:
                for value in doc.get('competitions',{}).values():
                    if isinstance(value,dict):ids.add(str(value.get('leagueId','')))
            else:
                for row in doc.get('matches',doc.get('rows',[])):
                    if isinstance(row,dict):ids.add(str(row.get('leagueId') or row.get('league') or ''))
        except (ValueError,TypeError):continue
    return sorted((x for x in ids if re.fullmatch(r'\d{4,6}',x)),key=int)


def eligible_acta(row,scope,now=None):
    """Pendent: reintentar menys sovint com més antic sigui; verificat: congelar.
    El mode full permet una passada històrica, sense tornar a obrir les verificades.
    """
    if not make_match_url(row.get('leagueId',''),row.get('matchId','')):return False
    if not clean(row.get('iso')) or clean(row.get('iso'))>local_today().isoformat():return False
    if archived_complete(row):return False
    if scope=='full':return True
    last=row.get('actaCheckedAt')
    if not last:return True
    try:delta=(now or datetime.now(timezone.utc))-check_when(last)
    except ValueError:return True
    if row.get('actaState')=='available':return delta>=timedelta(days=1)
    if clean(row.get('iso'))>=recent_start() and score_tuple(row):
        cadence=timedelta(minutes=5)
    else:
        cadence=timedelta(days=1 if clean(row.get('iso'))>=recent_start() else 7)
    return delta>=cadence


async def collect_actes(ctx,args,diagnostic):
    doc=load_unified(CANONICAL)
    all_rows=[r for r in doc.get('matches',[]) if eligible_acta(r,args.scope)]
    if args.scope=='full':
        # Cursor per clau estable; així no saltem files quan una acta
        # passa a 'available' i desapareix de la cua pendent.
        key=lambda r:(r.get('iso') or '',str(r.get('leagueId')),str(r.get('matchId')))
        all_rows.sort(key=key)
        last=doc.get('sources',{}).get('actes',{}).get('nextFullKey') or []
        if args.offset=='auto' and len(last)==3:
            offset=next((i for i,r in enumerate(all_rows) if key(r)>tuple(last)),len(all_rows))
        elif args.offset=='auto':offset=0
        else:offset=parse_integer(args.offset,'offset')
        rows=all_rows[offset:offset+args.limit] if args.limit else all_rows[offset:]
        completed=offset+len(rows)>=len(all_rows)
        diagnostic['selection']={'scope':'full','offset':offset,'candidates':len(all_rows),
            'nextFullOffset':min(len(all_rows),offset+len(rows)),
            'nextFullKey':list(key(rows[-1])) if rows else last,
            'fullCompleted':completed}
    else:
        all_rows.sort(key=lambda r:(not (in_recent_window(r) and score_tuple(r)),r.get('actaCheckedAt') or '',r.get('iso') or ''))
        rows=all_rows[:args.limit] if args.limit else all_rows
        diagnostic['selection']={'scope':'fast','candidates':len(all_rows)}
    diag=[];out=[];page=await ctx.new_page()
    try:
        for i,row in enumerate(rows,1):
            league=clean(row['leagueId']);mid=clean(row['matchId']);url=make_match_url(league,mid)
            item={'leagueId':league,'matchId':mid,'actaUrl':url,'actaState':'pending','actaCheckedAt':utc_now()}
            try:
                res=await page.goto(url,wait_until='domcontentloaded',timeout=14000)
                await page.wait_for_timeout(650)
                info=await page.evaluate("""() => ({
                    urls:[...document.querySelectorAll('a[href],iframe[src]')].map(a=>a.href||a.src||''),
                    text:(document.querySelector('main,#sidgad-contenido,.sidgad-contenedor')?.innerText||'').slice(0,1500)
                })""")
                has_report=any(re.search(r'fecapa_gr_'+re.escape(mid)+r'_|/acta(?:/|\?|$)',x,re.I) for x in info['urls'])
                if res and res.status==200 and has_report:item['actaState']='available'
                diag.append({'liga':league,'idp':mid,'http':res.status if res else None,'estat':item['actaState']})
            except Exception as exc:
                diag.append({'liga':league,'idp':mid,'error':str(exc)[:100]})
            out.append(item)
            if i%10==0:print(f'Actes [{i}/{len(rows)}] revisades',flush=True)
    finally:await page.close()
    diagnostic['counts']={'candidates':len(all_rows),'checked':len(rows),
                          'available':sum(x['actaState']=='available' for x in out),
                          'pending':sum(x['actaState']!='available' for x in out)}
    diagnostic['checks']=diag
    return out

async def collect(args):
    from playwright.async_api import async_playwright
    diagnostic={'mode':args.mode,'source':'FECAPA-PLAYWRIGHT','checkedAt':utc_now(),
                'season':SEASON,'warnings':[],'errors':[], 'version':6,'scope':args.scope}
    async with async_playwright() as p:
        browser,ctx=await chromium_context(p)
        network=[]
        diagnostic['networkEvidence']=network
        def record(kind, url, **details):
            # Never record query strings, cookies, headers or request bodies.
            if len(network)<250:
                network.append({'kind':kind,'url':url.split('?')[0].split('#')[0],**details})
        def observe(page):
            page.on('response',lambda res:record('http',res.url,status=res.status,resource=res.request.resource_type))
            page.on('requestfailed',lambda req:record('requestfailed',req.url,resource=req.resource_type,error=str(req.failure)[:160]))
            page.on('pageerror',lambda exc:record('javascript',page.url,error=type(exc).__name__))
        ctx.on('page',observe)
        try:
            if args.mode=='agenda':rows=await collect_agenda(ctx,args,diagnostic)
            elif args.mode=='directe':rows=await collect_directe(ctx,args,diagnostic)
            else:rows=await collect_actes(ctx,args,diagnostic)
        except Exception as exc:
            diagnostic['errors'].append(str(exc)[:500])
            Path(args.report).write_text(json.dumps(diagnostic,ensure_ascii=False,indent=2)+'\\n',encoding='utf-8')
            print(json.dumps(diagnostic,ensure_ascii=False,indent=2),flush=True)
            raise
        finally:
            await ctx.close();await browser.close()
    packet={'schema':'zonaok-captura-v1',
            'kind':args.mode,'season':SEASON,'source':'FECAPA-PLAYWRIGHT',
            'capturedAt':utc_now(), 'sourceUrl':diagnostic.get('sourceUrl',AGENDA_URL),
            'counts':diagnostic.get('counts',{}), 'scope':args.scope,
            'clubLogos':diagnostic.get('clubLogos',{}),
            'selection':diagnostic.get('selection',{}), 'rows':rows}
    return packet,diagnostic


def load_unified(path):
    if path.exists():
        doc=json.loads(path.read_text(encoding='utf-8'))
        if doc.get('schema')!='zonaok-partits-total-v1' or not isinstance(doc.get('matches'),list):
            raise ValueError('JSON unificat preexistent incompatible: es conserva sense modificar')
        return doc
    # Primera execució: recuperar tota l'Agenda publicada (evitar pèrdua de dades).
    old=Path('zonaok-tots-agenda.json')
    rows=[]
    if old.exists():
        doc=json.loads(old.read_text(encoding='utf-8'))
        if not isinstance(doc.get('rows'),list):raise ValueError('Agenda existent no reconeguda; no sobreescriure')
        rows=[dict(x) for x in doc['rows'] if isinstance(x,dict)]
    return {'schema':'zonaok-partits-total-v1','season':SEASON,'updatedAt':'',
            'sources':{},'matches':rows}


def score_tuple(r):
    a=r.get('homeScore');b=r.get('awayScore')
    return a is not None and b is not None and all(isinstance(x,int) and not isinstance(x,bool) for x in (a,b))


def fixture_team_key(value, competition):
    """Explicit user-confirmed alias scoped to FEM11 Plata, not other teams."""
    name=norm(value)
    if norm(competition)=='FEM 11 PLATA' and name=='ESC IGUALADA FEMENI HCP':
        return 'IGUALADA FEMENI HCP'
    return name


def same_fixture(a,b):
    return a.get('iso')==b.get('iso') and a.get('time')==b.get('time') and \
        fixture_team_key(a.get('home'),a.get('competition'))==fixture_team_key(b.get('home'),b.get('competition')) and fixture_team_key(a.get('away'),a.get('competition'))==fixture_team_key(b.get('away'),b.get('competition')) and \
        (not a.get('competition') or not b.get('competition') or norm(a['competition'])==norm(b['competition']))


def canonicalize(r):
    row=dict(r)
    if row.get('league') and not row.get('leagueId'):row['leagueId']=str(row['league'])
    if row.get('id') and not row.get('matchId'):row['matchId']=str(row['id'])
    row['leagueId']=clean(row.get('leagueId'))
    row['matchId']=clean(row.get('matchId'))
    if row['leagueId'] and row['matchId']:
        if not row.get('actaUrl'):row['actaUrl']=make_match_url(row['leagueId'],row['matchId'])
        row.setdefault('actaState','pending')
    return row


# Equivalències explícites revisades. No es creen sigles per inicials.
DIRECTE_CONFIRMED_ALIASES = {
    'BARCA': {'BAR','FCB'}, 'FC BARCELONA': {'BAR','FCB','BARCA'},
    'FC BARCELONA VETERANS': {'FCBETRANS','FCBETERANS','FCBV'},
    'CP SANT CELONI': {'CPSC'}, 'CP SANT CELONI A': {'CPSCA'},
    'CP SANT CELONI B': {'CPSCB'},
    'HOQUEI CLUB CASTELLAR': {'HCC'}, 'HC VALLS': {'HCV'},
}


@lru_cache(maxsize=1)
def load_equivalence_catalog():
    path=Path(__file__).resolve().parents[1]/'zonaok-equivalencies-equips.json'
    try:
        doc=json.loads(path.read_text(encoding='utf-8'))
        if doc.get('schema')=='zonaok-equivalencies-equips-v1' and doc.get('season')==SEASON:
            return doc
    except (OSError,ValueError,TypeError):
        pass
    return {}


@lru_cache(maxsize=1)
def catalog_manual_aliases():
    result={name:set(codes) for name,codes in DIRECTE_CONFIRMED_ALIASES.items()}
    for row in load_equivalence_catalog().get('manualAliases',[]):
        if not isinstance(row,dict):continue
        name=norm(row.get('team'))
        if name:
            result.setdefault(name,set()).update(norm(code).replace(' ','') for code in row.get('shortTeams',[]) if norm(code))
    return result


def official_logo_id(url):
    # L'identificador d'escut és evidència oficial de club, no ID d'equip.
    m=re.fullmatch(r'https://sidgad\.cloud/fecapa/images/logos_clubes/([1-9]\d*)(?:_\d+)?\.(?:png|gif)',clean(url),re.I)
    return m[1] if m else ''


def build_club_alias_table(previous, packet):
    """Catàleg acumulatiu. Una sigla amb més d'un escut no es resol sola."""
    entries={}
    def add(label, club):
        label=clean(label)
        if not label or not re.fullmatch(r'[1-9]\d*',str(club)):return
        entries.setdefault(str(club),set()).add(label)
    prior=previous.get('clubAliases',{})
    if isinstance(prior,dict):
        for club,labels in prior.items():
            if isinstance(labels,list):
                for label in labels:
                    if isinstance(label,str):add(label,club)
    for doc in (previous,packet):
        logos=doc.get('clubLogos',{})
        if isinstance(logos,dict):
            for label,url in logos.items():add(label,official_logo_id(url))
        for row in doc.get('matches',doc.get('rows',[])):
            if not isinstance(row,dict):continue
            for side in ('home','away'):
                add(row.get(side),official_logo_id(row.get(side+'Logo')))
    return {club:sorted(labels,key=lambda x:(norm(x),x)) for club,labels in sorted(entries.items(),key=lambda x:int(x[0]))}


def club_alias_index(table):
    index={}
    for club,labels in table.items():
        for label in labels:index.setdefault(norm(label),set()).add(club)
    return index


def directe_team_alias(full, short, index=None):
    """Equivalència explícita o mateix escut oficial inequívoc."""
    a,b=norm(full),norm(short)
    if a==b:return bool(a)
    if not a or not b:return False
    compact=b.replace(' ','')
    confirmed=catalog_manual_aliases()
    if compact in confirmed.get(a,set()):return True
    # Si una sigla revisada pertany a un altre equip, no la reinterpretis.
    owners={name for name,aliases in confirmed.items() if compact in aliases}
    if owners and a not in owners:return False
    index=index or {}
    aa,bb=index.get(a,set()),index.get(b,set())
    return len(aa)==len(bb)==1 and aa==bb


@lru_cache(maxsize=1)
def catalog_scoped_aliases():
    """Correspondències oficials del catàleg compartit."""
    pairs={}
    for r in load_equivalence_catalog().get('teamAliases',[]):
        if not isinstance(r,dict) or r.get('source') not in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera'):continue
        a,b=norm(r.get('team')),norm(r.get('shortTeam'))
        lid=clean(r.get('leagueId'))
        if a and b and a!=b and re.fullmatch(r'\d{4,6}',lid):
            pairs.setdefault((a,b),set()).add(lid)
    return pairs


def load_standings_aliases(path=Path('zonaok-classificacions.json')):
    pairs={k:set(v) for k,v in catalog_scoped_aliases().items()}
    try:
        doc=json.loads(path.read_text(encoding='utf-8'))
    except (OSError,ValueError):return pairs
    for g in doc.get('competitions',{}).values():
        if not isinstance(g,dict):continue
        lid=clean(g.get('leagueId'))
        if not re.fullmatch(r'\d{4,6}',lid):continue
        for r in g.get('standings',[]):
            if not isinstance(r,dict) or r.get('shortTeamSource') not in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera'):continue
            a,b=norm(r.get('team')),norm(r.get('shortTeam'))
            if a and b and a!=b:pairs.setdefault((a,b),set()).add(lid)
    return pairs


@lru_cache(maxsize=1)
def catalog_group_aliases():
    result={}
    for r in load_equivalence_catalog().get('teamAliases',[]):
        if not isinstance(r,dict) or r.get('source') not in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera'):continue
        lid,group=clean(r.get('leagueId')),norm(r.get('group'))
        a,b=norm(r.get('team')),norm(r.get('shortTeam'))
        if lid and group and a and b and a!=b:
            result.setdefault(group,{}).setdefault(lid,{}).setdefault((a,b),set()).add(lid)
    return result


def group_alias_pairs(competition,league=''):
    """An exact group is stronger than a league containing multiple groups."""
    groups=catalog_group_aliases().get(norm(competition),{})
    if league:return groups.get(league)
    if len(groups)==1:return next(iter(groups.values()))
    return None


def scoped_team_equivalent(a,b,league='',pairs=None):
    """Symmetric name/code equivalence only when the code has a single owner."""
    a,b=norm(a),norm(b)
    if a and a==b:return True
    pairs=catalog_scoped_aliases() if pairs is None else pairs
    for full,short in ((a,b),(b,a)):
        owners={name for (name,code),leagues in pairs.items()
                if code==short and (not league or league in leagues)}
        if owners=={full}:return True
    return False


def state_competition(value):
    name=norm(value)
    names={'OK LIGA':'OK LIGA MASCULINA','OK LIGA FEMENINA':'OK LIGA IBERDROLA',
           'OK LIGA BRONCE NORTE':'OK LIGA BRONCE MASCULINA NORTE',
           'OK LIGA BRONCE SUR':'OK LIGA BRONCE MASCULINA SUR'}
    return names.get(name,name) if name.startswith('OK LIGA') else ''


@lru_cache(maxsize=1)
def state_alias_index():
    result={}
    for r in load_equivalence_catalog().get('stateAliases',[]):
        if not isinstance(r,dict):continue
        comp=state_competition(r.get('competition'))
        full,short=norm(r.get('team')),norm(r.get('shortTeam'))
        if comp and full and short and short!='DES':
            result.setdefault(comp,{}).setdefault(short,set()).add(full)
    return result


def state_team_names(team,competition):
    value=norm(team)
    return state_alias_index().get(state_competition(competition),{}).get(value,{value}) if value else set()


def state_team_key(team,competition):
    names=state_team_names(team,competition)
    return next(iter(names)) if len(names)==1 else norm(team)


def competition_compatible(left,right):
    a,b=norm(left),norm(right)
    if not a or not b:return False
    if a==b:return True
    if state_competition(a) or state_competition(b):return bool(state_competition(a) and state_competition(a)==state_competition(b))
    def base(s):
        return re.sub(r'\s+GRUP\s+[A-Z0-9]+$','',re.sub(r'(\s+(?:OR|PLATA|BRONZE))\s+\d+$',r'\1',s))
    return (base(a)==b or base(b)==a or (base(a)==base(b) and (a==base(a) or b==base(b))))


def direct_schedule_hold(r):
    # Explicit suspension or the federation's unplayed midnight placeholder.
    # This is schedule metadata, not a result or proof that a match started.
    return (not score_tuple(r) and
            (bool(re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT',norm(r.get('status'))))
             or r.get('time')=='00:00'))


def urgent_scoreboard_row(r,now):
    if direct_schedule_hold(r):return False
    try:start=datetime.strptime(f"{r.get('iso','')} {r.get('time','')}",'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
    except (ValueError,TypeError):return False
    elapsed=now-start
    status=norm(r.get('status'))
    if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL',status):return False
    if re.search(r'EN JOC|EN DIRECT|LIVE|PLAYING|PERIODE|PERIODO|DESCANS',status):
        return timedelta(0)<=elapsed<=timedelta(hours=6)
    return timedelta(0)<=elapsed<=timedelta(minutes=180) and bool(score_tuple(r))

def direct_live_window(r,now=None):
    now=(now or datetime.now(ZoneInfo('Europe/Madrid'))).astimezone(ZoneInfo('Europe/Madrid'))
    try:
        start=datetime.strptime(f"{r.get('iso','')} {r.get('time','')}",'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
    except (ValueError,TypeError):return False
    status=clean(r.get('status'))
    if direct_schedule_hold(r):
        return now.date()-timedelta(days=LOOKBACK_DAYS)<=start.date()<=now.date()+timedelta(days=1)
    if re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL',status,re.I):return False
    if start.date()==now.date():
        return now-start>=-timedelta(minutes=30)
    if start.date()==now.date()-timedelta(days=1) and start.hour>=20 and now.hour<4:
        return True
    # Recover missed official scores within the same seven-day window as
    # Results. Never revive an old live state or accept future results.
    return (now.date()-timedelta(days=LOOKBACK_DAYS)<=start.date()<now.date()
            and score_tuple(r)
            and not re.search(r'EN JOC|EN DIRECT|LIVE|PLAYING|PER[IÍ]OD|DESCANS',status,re.I))


def match_index(rows,incoming,mode,alias_index=None,standing_aliases=None):
    lid=clean(incoming.get('leagueId'));mid=clean(incoming.get('matchId'))
    if lid and mid:
        exact=[i for i,r in enumerate(rows) if clean(r.get('leagueId'))==lid and clean(r.get('matchId'))==mid]
        if len(exact)==1:return exact[0]
        if len(exact)>1:return None
    def compatible_id(r):
        return ((not mid or not r.get('matchId') or clean(r.get('matchId'))==mid) and
                (not lid or not r.get('leagueId') or clean(r.get('leagueId'))==lid))
    candidates=[i for i,r in enumerate(rows) if same_fixture(r,incoming) and compatible_id(r)]
    if len(candidates)==1:return candidates[0]
    if not candidates and (mid or lid):
        # Lliga/calendari poden tenir noms diferents per a la mateixa categoria.
        # L'única equivalència permesa sense nom de competició és un partit
        # ÚNIC amb data/hora/equips exactament iguals i cap ID contradictori.
        weak=[i for i,r in enumerate(rows) if compatible_id(r) and
              r.get('iso')==incoming.get('iso') and r.get('time')==incoming.get('time')
              and norm(r.get('home'))==norm(incoming.get('home'))
              and norm(r.get('away'))==norm(incoming.get('away'))]
        if len(weak)==1:return weak[0]
        if len(weak)>1:return None
    # State leagues have an independently sourced, competition-scoped alias
    # table. Never use a code from a different competition or guess an ID.
    if not candidates and state_competition(incoming.get('competition')):
        category=state_competition(incoming.get('competition'))
        possible=[]
        for i,r in enumerate(rows):
            if not compatible_id(r) or state_competition(r.get('competition'))!=category or r.get('iso')!=incoming.get('iso') or r.get('time')!=incoming.get('time'):continue
            compatible=True
            for side in ('home','away'):
                a,b=official_logo_id(r.get(side+'Logo')),official_logo_id(incoming.get(side+'Logo'))
                if a and b and a!=b:compatible=False;break
                if not state_team_names(r.get(side),category)&state_team_names(incoming.get(side),category):
                    compatible=False;break
            if compatible:possible.append(i)
        return possible[0] if len(possible)==1 else None
    if not candidates and mode in ('agenda','actes'):
        pairs=catalog_scoped_aliases() if standing_aliases is None else standing_aliases
        if pairs:
            aliases=[i for i,r in enumerate(rows) if compatible_id(r)
                     and r.get('iso')==incoming.get('iso') and r.get('time')==incoming.get('time')
                     and norm(r.get('competition'))==norm(incoming.get('competition'))
                     and all(scoped_team_equivalent(r.get(side),incoming.get(side),clean(r.get('leagueId')) or lid,group_alias_pairs(r.get('competition'),clean(r.get('leagueId')) or lid) or pairs) for side in ('home','away'))]
            if len(aliases)==1:return aliases[0]
            if len(aliases)>1:return None
    if mode=='directe' and not candidates and direct_schedule_hold(incoming):
        # The clock may have changed to 00:00. Never choose by one club or
        # by a fuzzy competition alone; require same date and exact group,
        # both team names/official group aliases, and unique fixture.
        pairs=catalog_scoped_aliases() if standing_aliases is None else standing_aliases
        holds=[]
        for i,r in enumerate(rows):
            if not compatible_id(r) or r.get('iso')!=incoming.get('iso') or norm(r.get('competition'))!=norm(incoming.get('competition')):continue
            league=clean(r.get('leagueId')) or lid
            gp=group_alias_pairs(r.get('competition'),league) or pairs
            if any(official_logo_id(r.get(side+'Logo')) and official_logo_id(incoming.get(side+'Logo')) and official_logo_id(r.get(side+'Logo'))!=official_logo_id(incoming.get(side+'Logo')) for side in ('home','away')):continue
            if all(norm(r.get(side))==norm(incoming.get(side)) or scoped_team_equivalent(r.get(side),incoming.get(side),league,gp) for side in ('home','away')):
                holds.append(i)
        if len(holds)==1:return holds[0]
        if len(holds)>1:return None
    if mode=='directe' and not candidates:
        pairs=catalog_scoped_aliases() if standing_aliases is None else standing_aliases
        def evidence(r,side):
            full,short=r.get(side),incoming.get(side)
            a,b=norm(full),norm(short)
            left_logo=official_logo_id(r.get(side+'Logo'))
            right_logo=official_logo_id(incoming.get(side+'Logo'))
            if left_logo and right_logo and left_logo!=right_logo:return -1
            if a and a==b:return 2
            league=clean(r.get('leagueId')) or lid
            group_pairs=group_alias_pairs(r.get('competition'),league)
            group_known=group_pairs is not None and any(name==a for name,_ in group_pairs)
            active_pairs=group_pairs if group_known else pairs
            owners={name for (name,code),leagues in active_pairs.items()
                    if code==b and (not league or league in leagues)}
            if owners:
                if a in owners:
                    if len(owners)==1:return 2
                    if left_logo and right_logo and left_logo==right_logo:return 2
                    if group_known:return 1
                    return -1
                # Codi oficial d'un altre equip: contradicció.
                if b.replace(' ','') not in catalog_manual_aliases().get(a,set()):return -1
            if b.replace(' ','') in catalog_manual_aliases().get(a,set()):return 2
            if left_logo and right_logo and left_logo==right_logo:return 1
            if directe_team_alias(full,short,alias_index):return 1
            # Una sigla desconeguda pot quedar pendent si l'altra banda i el
            # context identifiquen un únic partit; un nom conegut incompatible no.
            known={name for (name,code),leagues in active_pairs.items() if not league or league in leagues}
            if b in known:return -1
            return 0
        ranked=[]
        for i,r in enumerate(rows):
            if not compatible_id(r) or r.get('iso')!=incoming.get('iso') or r.get('time')!=incoming.get('time'):continue
            category=competition_compatible(r.get('competition'),incoming.get('competition'))
            e=(evidence(r,'home'),evidence(r,'away'))
            if min(e)<0:continue
            if min(e)>0:
                ranked.append((i,3 if category else 2))
            elif max(e)>=2 and category:
                ranked.append((i,1))
        if ranked:
            best=max(rank for _,rank in ranked)
            winners=[i for i,rank in ranked if rank==best]
            if len(winners)==1:return winners[0]
    return None


def register_state_final_fixtures(packet, previous):
    """State leagues are missing from the general Agenda. Register only visible
    official finals with known competition-scoped codes, then merge the score
    through the normal direct reader. Never infer an ID or pick a colliding club.
    No general fixture creation, no replacement of existing fixtures."""
    if (packet.get('schema')!='zonaok-captura-v1' or packet.get('kind')!='directe'
            or packet.get('season')!=SEASON or previous.get('schema')!='zonaok-partits-total-v1'
            or previous.get('season')!=SEASON):
        raise ValueError('Captura estatal incompatible')
    timestamp=check_when(packet.get('capturedAt'))
    local=timestamp.astimezone(ZoneInfo('Europe/Madrid'))
    rows=list(previous['matches'])
    catalog=state_alias_index()
    def overlap(a,b):
        comp=state_competition(a.get('competition'))
        return bool(comp and comp==state_competition(b.get('competition')) and
                    all(state_team_names(a.get(side),comp)&state_team_names(b.get(side),comp)
                        for side in ('home','away')))
    state_rows=[r for r in packet.get('rows',[]) if isinstance(r,dict)
                and state_competition(r.get('competition')) in catalog]
    existing=[r for r in rows if state_competition(r.get('competition'))]
    registered=[]
    for raw in state_rows:
        r=dict(raw)
        comp=state_competition(r.get('competition'))
        if (not validate_row(r,'directe') or not score_tuple(r)
                or norm(r.get('status'))!='FINAL' or r.get('calendarFallback')
                or any(clean(r.get(k)) for k in ('leagueId','matchId','actaUrl'))
                or norm(r['home'])==norm(r['away'])):
            continue
        if not (all(norm(r[side]) in catalog[comp] for side in ('home','away'))
                and local.date()-timedelta(days=LOOKBACK_DAYS)<=datetime.fromisoformat(r['iso']).date()<=local.date()):
            continue
        kickoff=datetime.strptime(r['iso']+' '+r['time'],'%Y-%m-%d %H:%M').replace(tzinfo=ZoneInfo('Europe/Madrid'))
        if kickoff>local:continue
        # A possible matching fixture with a different time or unresolved date
        # must not become a duplicate. Existing final rows on other days may
        # legitimately belong to earlier rounds.
        if any(overlap(r,x) and (r['iso']==x.get('iso') or not score_tuple(x)) for x in existing):
            continue
        # A second possibly identical source row is not independent evidence.
        if sum(overlap(r,x) and r['iso']==x.get('iso') for x in state_rows)!=1:
            continue
        identities={side:sorted(catalog[comp][norm(r[side])]) for side in ('home','away')}
        # Keep the actual FECAPA abbreviations (as existing state fixtures do).
        # Candidate names are informational: a collision is never resolved by guess.
        seed=canonicalize({k:r.get(k,'') for k in ('iso','time','competition','home','away','homeLogo','awayLogo','round','venue')})
        seed.update(homeScore=None,awayScore=None,status='',actaUrl='',
                    stateFixtureSource='FECAPA:En directe (competició estatal fora de l’Agenda)',
                    stateIdentityCandidates=identities)
        rows.append(seed);existing.append(seed)
        registered.append({**{k:r[k] for k in ('iso','time','competition','home','away','homeScore','awayScore')},
                           'identityPending':[side for side,names in identities.items() if len(names)!=1]})
    return {**previous,'matches':rows},registered


def merge_unified(packet,previous,mode):
    if packet.get('schema')!='zonaok-captura-v1' or packet.get('kind')!=mode or packet.get('season')!=SEASON:
        raise ValueError('Captura incompatible: no publicar')
    timestamp=check_when(packet.get('capturedAt'))
    incoming=packet.get('rows')
    if not isinstance(incoming,list):raise ValueError('Captura no reconeguda')
    if mode=='agenda' and packet.get('scope')=='full' and not (
        packet.get('counts',{}).get('genericAgendaRows',0)>0
        or packet.get('selection',{}).get('verifiedLeagues',0)>0
    ):
        raise ValueError('Ni Agenda general amb partits ni calendaris de lliga verificats: publicació bloquejada')
    if not incoming and packet.get('scope')!='fast':raise ValueError('Captura buida en mode full: no publicar')
    if previous.get('schema')!='zonaok-partits-total-v1':raise ValueError('Esquema unificat desconegut')
    if previous.get('season')!=SEASON:raise ValueError('Temporada inesperada al JSON')
    if not incoming:
        return previous,{'new':0,'updated':0,'unmatched':0,'unchanged':0,
                         'ambiguousOrInvalid':0,'skipEmpty':True}
    alias_table=build_club_alias_table(previous,packet)
    alias_index=club_alias_index(alias_table)
    standing_aliases=load_standings_aliases() if mode=='directe' else catalog_scoped_aliases()
    rows=[canonicalize(r) for r in previous['matches']]
    counts={'new':0,'updated':0,'unmatched':0,'ambiguousOrInvalid':0,'unchanged':0}
    unmatched_details=[]
    for raw in incoming:
        if not isinstance(raw,dict):counts['ambiguousOrInvalid']+=1;continue
        r=dict(raw)
        if mode!='actes' and not validate_row(r,mode):counts['ambiguousOrInvalid']+=1;continue
        # Un calendari de lliga només és font d'Agenda amb liga+IDP verificats.
        # Les files genèriques de /ag/ no porten cap d'aquests identificadors.
        # No tornar a introduir targetes globals amb una lliga atribuïda per la URL.
        if mode=='agenda' and clean(r.get('leagueId')) and not clean(r.get('matchId')):
            counts['ambiguousOrInvalid']+=1;continue
        if mode=='actes':
            lid=clean(r.get('leagueId'));mid=clean(r.get('matchId'))
            if not official_match_url(r.get('actaUrl',''),lid,mid):counts['ambiguousOrInvalid']+=1;continue
            indexes=[i for i,x in enumerate(rows) if clean(x.get('leagueId'))==lid and clean(x.get('matchId'))==mid]
            if len(indexes)!=1:counts['unmatched']+=1;continue
            idx=indexes[0];old=rows[idx]
            previous_time=old.get('actaCheckedAt')
            if previous_time and check_when(previous_time)>timestamp:counts['unchanged']+=1;continue
            old['actaUrl']=r['actaUrl']
            if old.get('actaState')!='available' or r.get('actaState')=='available':
                old['actaState']='available' if r.get('actaState')=='available' else 'pending'
            old['actaCheckedAt']=r['actaCheckedAt'];counts['updated']+=1
            continue
        change=r.get('calendarScheduleChange') if mode=='directe' else None
        if change:
            old_slot={**r,'iso':change['previousIso'],'time':change['previousTime']}
            candidates=[i for i,x in enumerate(rows) if same_fixture(x,old_slot) and all(not clean(x.get(k)) or clean(x.get(k))==clean(r.get(k)) for k in ('leagueId','matchId'))]
            if len(candidates)!=1:counts['unchanged']+=1;continue
            idx=candidates[0];old=rows[idx]
            if score_tuple(old) or old.get('actaState')=='available' or re.search(r'FINAL|ACABAT|ACABADO|FINISHED|EN JOC|EN DIRECT|LIVE|PLAYING',norm(old.get('status'))):counts['unchanged']+=1;continue
            if any(old.get(k) and check_when(old[k])>timestamp for k in ('lastAgendaAt','lastDirecteAt','directScheduleHoldAt')):counts['unchanged']+=1;continue
            if len(calendar_schedule_changes([old],[r],rows,timestamp))!=1:counts['unchanged']+=1;continue
            old.update(iso=r['iso'],time=r['time'],leagueId=r['leagueId'],matchId=r['matchId'],status=clean(r.get('status')),lastAgendaAt=packet['capturedAt'],agendaScheduleChange={**change,'capturedAt':packet['capturedAt']})
            rows[idx]=canonicalize(old);counts['updated']+=1;continue
        idx=match_index(rows,r,mode,alias_index,standing_aliases)
        if idx is None:
            if mode!='agenda':
                counts['unmatched']+=1
                if mode=='directe':
                    possible=[{k:x.get(k) for k in ('iso','time','competition','home','away','leagueId','matchId')} for x in rows if x.get('iso')==r.get('iso') and x.get('time')==r.get('time')]
                    unmatched_details.append({'reason':'no_unique_fixture','fecapa':{k:r.get(k) for k in ('iso','time','competition','home','away','homeScore','awayScore','homeLogo','awayLogo','leagueId','matchId','status')},'sameTimeCandidates':possible[:30]})
                continue
            rows.append(canonicalize(r));counts['new']+=1;continue
        old=rows[idx]
        if mode=='directe' and r.get('calendarIdentityOnly'):
            # No fixture identity guess: same kickoff, both team names, and a
            # unique match in this catalog. Never rewrite a score or status.
            lid,mid=clean(r.get('leagueId')),clean(r.get('matchId'))
            if (not lid or not mid or clean(old.get('matchId'))
                    or base_fixture_key(old)!=base_fixture_key(r)
                    or (clean(old.get('leagueId')) and clean(old['leagueId'])!=lid)
                    or any(x is not old and clean(x.get('leagueId'))==lid
                           and clean(x.get('matchId'))==mid for x in rows)):
                counts['unchanged']+=1;continue
            old.update(leagueId=lid,matchId=mid,lastDirecteAt=packet['capturedAt'])
            rows[idx]=canonicalize(old);counts['updated']+=1
            continue
        if mode=='directe' and os.environ.get('ZONAOK_URGENT_LIVE')=='1' and re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',norm(old.get('status'))) and score_tuple(old):
            from zonaok_live_finals import just_finished
            if not just_finished(old,timestamp) and score_tuple(old)==score_tuple(r):
                counts['unchanged']+=1;continue
        if mode=='directe' and r.get('calendarFallback'):
            if score_tuple(old) or base_fixture_key(old)!=base_fixture_key(r) or not score_tuple(r) or any(clean(old.get(k)) and clean(old.get(k))!=clean(r.get(k)) for k in ('leagueId','matchId')):
                counts['unchanged']+=1;continue
        # A confirmed official acta cannot be overwritten by agenda or live scores.
        if old.get("scoreSource")=="FECAPA:acta_oficial" and old.get("actaState")=="available" and score_tuple(old):
            counts["unchanged"]+=1;continue
        if archived_complete(old):
            counts['unchanged']+=1
            continue
        prop='lastAgendaAt' if mode=='agenda' else 'lastDirecteAt'
        previous_time=old.get(prop)
        if previous_time and check_when(previous_time)>timestamp:counts['unchanged']+=1;continue
        if mode=='agenda':
            if old.get('directScheduleHoldAt') and check_when(old['directScheduleHoldAt'])>timestamp:
                counts['unchanged']+=1;continue
            for field in ('iso','time','competition','home','away','venue','homeLogo','awayLogo','matchId','leagueId','round'):
                if field=='time' and score_tuple(old) and not score_tuple(r) and old.get('iso')==r.get('iso'):
                    continue  # conservar hora del registre amb marcador, no l'hora de la fitxa buida
                if r.get(field) not in (None,''):old[field]=r[field]
            if score_tuple(r) and not (old.get('lastDirecteAt') or old.get('directeUpdatedAt') or
                                           norm(old.get('scoreSource')) in ('EN DIRECTE','DIRECTE')):
                old['homeScore']=r['homeScore'];old['awayScore']=r['awayScore']
                old['scoreSource']='Agenda';old['scoreUpdatedAt']=packet['capturedAt']
            # Agenda és autoritat per ajornaments/cancel·lacions i reprogramacions.
            excluded=lambda x:bool(re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL|HORARI PENDENT',clean(x),re.I))
            old_final=bool(re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',clean(old.get('status')),re.I)) and score_tuple(old)
            if r.get('status') and not old_final and (excluded(r['status']) or excluded(old.get('status')) or not (old.get('lastDirecteAt') or old.get('directeUpdatedAt'))):
                old['status']=r['status']
        else:
            # Official suspensions and the 00:00 placeholder invalidate an
            # old kickoff, but cannot overwrite completed/started fixtures.
            if direct_schedule_hold(r):
                if score_tuple(old) or old.get('actaState')=='available' or re.search(r'FINAL|ACABAT|ACABADO|FINISHED|FULL TIME|EN JOC|EN DIRECT|LIVE|PLAYING|PERIODE|PERIODO|DESCANS',norm(old.get('status'))):
                    counts['unchanged']+=1;continue
                if (old.get('iso'),old.get('time'))!=(r.get('iso'),r.get('time')):
                    old['directSchedulePrevious']={'iso':old.get('iso'),'time':old.get('time')}
                old['iso'],old['time']=r['iso'],r['time']
                label=clean(r.get('status'))
                if re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL',norm(label)):
                    old['status']=label
                elif not re.search(r'AJORN|APLAZ|SUSP|CANCEL|ANUL',norm(old.get('status'))):
                    old['status']='HORARI PENDENT'
                old['lastDirecteAt']=packet['capturedAt']
                old['directeUpdatedAt']=packet['capturedAt']
                old['directScheduleHoldAt']=packet['capturedAt']
                for field in ('leagueId','matchId'):
                    if not old.get(field) and r.get(field):old[field]=r[field]
                rows[idx]=canonicalize(old);counts['updated']+=1
                continue
            # Marcadors només sobre partits coneguts i amb identificació inequívoca.
            if re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL|HORARI PENDENT',clean(old.get('status')),re.I):
                counts['unchanged']+=1;continue
            if re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',clean(old.get('status')),re.I) and score_tuple(old) and not re.search(r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b',clean(r.get('status')),re.I):
                counts['unchanged']+=1;continue
            for field in ('leagueId','matchId'):
                if not old.get(field) and r.get(field):old[field]=r[field]
            if score_tuple(r):
                final_rx=r'\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME|ACTA TANCADA|ACTA CERRADA)\b'
                if re.search(final_rx,clean(r.get('status')),re.I) and (not old.get('finalDetectedAt') or score_tuple(old)!=score_tuple(r) or not re.search(final_rx,clean(old.get('status')),re.I)):
                    old['finalDetectedAt']=packet['capturedAt']
                old['homeScore']=r['homeScore'];old['awayScore']=r['awayScore']
                old['scoreSource']='FECAPA:calendari' if r.get('calendarFallback') else 'En directe';old['scoreUpdatedAt']=packet['capturedAt']
            if r.get('status') and not re.search(r'AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL',clean(r['status']),re.I):old['status']=r['status']
            old['directeUpdatedAt']=packet['capturedAt']
        old[prop]=packet['capturedAt']
        rows[idx]=canonicalize(old);counts['updated']+=1
    for i,row in enumerate(rows):rows[i]=canonicalize(row)
    rows.sort(key=lambda r:(r.get('iso',''),r.get('time',''),norm(r.get('competition')),norm(r.get('home'))))
    sources=dict(previous.get('sources',{}))
    prev_mode=dict(sources.get(mode,{}))
    selection=packet.get('selection',{})
    progress={k:selection[k] for k in ('nextFullOffset','nextFullKey','nextFastOffset','fullCompleted',
                                       'catalogueLeagues','pendingLeagueIds','verifiedLeagueIds',
                                       'failedLeagueIds','verifiedLeagues','unverifiedLeagues')
              if k in selection}
    sources[mode]={**prev_mode,'capturedAt':packet['capturedAt'],'mergedAt':utc_now(),**counts,**progress}
    # Full per lots: reiniciar només quan realment s'ha acabat el catàleg.
    # El cursor viatja al JSON final, no a un fitxer de control extern.
    club_logos=dict(previous.get('clubLogos') or {})
    raw_logos=packet.get('clubLogos')
    if isinstance(raw_logos,dict):
        for name,url in raw_logos.items():
            if (clean(name) and isinstance(url,str) and
                re.fullmatch(r'https://sidgad\.cloud/fecapa/images/logos_clubes/\d+(?:_\d+)?\.(?:png|gif)',url,re.I)):
                club_logos[clean(name)]=url
    result={**previous,'schema':'zonaok-partits-total-v1','season':SEASON,'updatedAt':utc_now(),
            'sources':sources,'matches':rows,'clubLogos':club_logos,'clubAliases':alias_table,'stats':{'total':len(rows),'withScores':sum(score_tuple(x) for x in rows),
                      'withActaLinks':sum(bool(x.get('actaUrl')) for x in rows),
                      'verifiedActes':sum(x.get('actaState')=='available' for x in rows)}}
    if mode=='directe':counts['unmatchedDetails']=unmatched_details
    return result,counts


def write_compatibility(doc):
    """Derivats de resultats i actes; el catàleg HC és l’única agenda operativa."""
    rows=doc['matches'];now=utc_now()
    base={'schema':'zonaok-all-v1','season':SEASON,'publishedAt':now,'source':'FECAPA-PLAYWRIGHT'}
    # No regenerar el mirall complet d’agenda: els lectors utilitzen CANONICAL.
    today_local=datetime.now(ZoneInfo('Europe/Madrid'))
    cutoff=(today_local-timedelta(days=7)).strftime('%Y-%m-%d')
    today=today_local.strftime('%Y-%m-%d')
    done=[r for r in rows if cutoff<=r.get('iso','')<=today and score_tuple(r) and \
          not re.search(r'EN JOC|EN DIRECTE|PLAYING|LIVE|IN PROGRESS',clean(r.get('status')),re.I)]
    results={**base,'kind':'resultats-7dies','agendaCount':len(rows),'rows':done}
    Path('zonaok-tots-resultats-7dies.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    # Mirall compatible amb index.html (l'aplicació admet fins a 20.000 fitxes).
    # El JSON unificat continua sent la font completa, sense límit de 1.200.
    fixtures=[]
    for r in rows:
        if not (check_iso(r.get('iso')) and check_time(r.get('time')) and r.get('home') and r.get('away')):continue
        lid=clean(r.get('leagueId'));mid=clean(r.get('matchId'))
        url=make_match_url(lid,mid)
        if url:fixtures.append({'league':lid,'id':mid,'iso':r['iso'],'time':r['time'],
                                'home':r['home'],'away':r['away'],'actaUrl':url})
    prior=Path('zonaok-actes.json')
    if prior.exists():
        try:
            old=json.loads(prior.read_text(encoding='utf-8'))
            if old.get('version')==1 and isinstance(old.get('fixtures'),list):
                by_id={(x['league'],x['id']):x for x in fixtures}
                for x in old['fixtures']:
                    if isinstance(x,dict) and x.get('league') and x.get('id') and (x['league'],x['id']) not in by_id:by_id[(x['league'],x['id'])]=x
                fixtures=list(by_id.values())
            else:return {'legacyActes':'Esquema antic desconegut; conservat'}
        except (ValueError,KeyError):return {'legacyActes':'Fitxer antic malformat; conservat'}
    if len(fixtures)>MAX_LEGACY_ACTA_FIXTURES:return {'legacyActes':f'Conservat: {len(fixtures)} supera límit de {MAX_LEGACY_ACTA_FIXTURES}'}
    prior.write_text(json.dumps({'version':1,'generatedAt':now,'source':'FECAPA-PLAYWRIGHT',
                                 'fixtures':fixtures},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    return {'legacyActes':len(fixtures),'resultsLast7Days':len(done)}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='command',required=True)
    a=sub.add_parser('collect');a.add_argument('--mode',choices=['agenda','directe','actes'],required=True)
    a.add_argument('--scope',choices=['fast','full'],default='fast',help='fast=actualitzacio rapida; full=històric per lots')
    a.add_argument('--offset',default='auto',help='full: desplacament de lot, o auto (cursor guardat al JSON)')
    a.add_argument('--pages',type=int,default=10,help='Nombre maxim de pagines de /ag/')
    a.add_argument('--limit',type=int,default=20,help='Agenda: lligues; Actes: partits; Directe: ignorat. 0=totes.')
    a.add_argument('--capture',required=True);a.add_argument('--report',required=True)
    v=sub.add_parser('validate',help='Verificar que no es perden partits davant del HEAD de GitHub')
    v.add_argument('--output',default=str(CANONICAL))
    b=sub.add_parser('merge');b.add_argument('--mode',choices=['agenda','directe','actes'],required=True)
    b.add_argument('--capture',required=True);b.add_argument('--output',default=str(CANONICAL));b.add_argument('--report',required=True)
    b.add_argument('--compat',action='store_true',help='Generar miralls dels JSON que encara usa l’app')
    b.add_argument('--register-state-finals',action='store_true',help='Alta separada de finals estatals que no consten a Agenda')
    args=parser.parse_args()
    if args.command=='validate':
        new=load_unified(Path(args.output))
        count=len(new['matches'])
        try:
            text=subprocess.check_output(['git','show',f'HEAD:{args.output}'],stderr=subprocess.DEVNULL)
            old=json.loads(text)
            if old.get('schema')!='zonaok-partits-total-v1':raise ValueError('HEAD: esquema desconegut')
            if count<len(old.get('matches',[])):
                raise ValueError(f'ERROR: {count} partits nous, {len(old["matches"])} antics: no publicar')
        except subprocess.CalledProcessError:
            pass   # Primera publicació sense JSON anterior.
        print('Validació correcta: ',count,'partits conservats')
        return 0
    if args.command=='collect':
        if args.limit<0 or args.pages<1 or args.pages>100:parser.error('limit >= 0 i pages entre 1 i 100')
        packet,diag=asyncio.run(collect(args))
        Path(args.capture).write_text(json.dumps(packet,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        Path(args.report).write_text(json.dumps(diag,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(json.dumps(diag,ensure_ascii=False,indent=2))
        if args.mode=='agenda' and (not packet['rows'] or not diag.get('publishSafe',True)):
            print('ERROR: Agenda no publicable; revisar registres de liga+IDP. Diagnòstic DESAT a '+args.report,file=sys.stderr)
            return 2
        return 0
    packet=json.loads(Path(args.capture).read_text(encoding='utf-8'))
    previous=load_unified(Path(args.output))
    registered=[]
    if args.register_state_finals:
        if args.mode!='directe':parser.error('Alta estatal només amb la captura En directe')
        previous,registered=register_state_final_fixtures(packet,previous)
    doc,diagnostic=merge_unified(packet,previous,args.mode)
    if args.register_state_finals:
        diagnostic['stateRegistered']=len(registered)
        diagnostic['stateRegistrationDetails']=registered
        if not diagnostic.get('skipEmpty'):
            doc['sources']['directe']['stateRegistered']=len(registered)
    if not diagnostic.get('skipEmpty'):
        Path(args.output).write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        if args.compat:diagnostic.update(write_compatibility(doc))
    Path(args.report).write_text(json.dumps(diagnostic,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(diagnostic,ensure_ascii=False,indent=2));return 0

if __name__=='__main__':
    try:sys.exit(main())
    except Exception as exc:sys.exit('ERROR ZonaOK AUTO (no publicat): '+str(exc))
