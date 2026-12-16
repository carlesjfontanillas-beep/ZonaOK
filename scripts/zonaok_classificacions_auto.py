#!/usr/bin/env python3
"""ZonaOK · Classificacions totals des de FECAPA amb Playwright.

Aquest script NO altera l'Agenda, En directe ni les actes.

Fases separades:
  collect --limit N : captura i diagnòstic (cap fitxer publicat)
  merge --input X --output Y : fusió conservadora i validació; només Y canvia

Per defecte, el workflow GitHub fa només DRY RUN i adjunta els resultats.
"""
from __future__ import annotations

import argparse
import asyncio
import time
import json
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

ROOT = "https://www.hoqueipatins.fecapa.cat/"
ALLOWED_HOSTS = {"hoqueipatins.fecapa.cat", "www.hoqueipatins.fecapa.cat"}
# Referències oficials de competicions conegudes; NO equival a un catàleg exhaustiu.
# Competicions amb URL oficial FECAPA coneguda. No és un inventari complet.
# Les dues primeres són importants per provar les fallades de V2.
SEEDS = ("4789", "4786", "4784", "4822", "4823", "4824", "4825", "5082",
         "4774", "4775", "4776", "4782", "4808", "4856")
MAX_DISCOVERED = 300
LEAGUE_RX = re.compile(r"(?i)(?:[?&]|%3[fF]|%26)liga(?:=|%3[dD])(\d{4,6})(?!\d)")
ID_RX = re.compile(r"\d{4,6}")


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


def league_from_url(value: str) -> str | None:
    try:
        u = urlparse(value)
        if u.hostname not in ALLOWED_HOSTS:
            return None
        val = parse_qs(u.query).get("liga", [""])[0]
        return val if ID_RX.fullmatch(val) else None
    except ValueError:
        return None


# La mateixa lògica de lectura i desplaçament de la drecera V5 (ara navegador real).
# Cada grup es rebutja sencer si una fila és inconsistent.
JS_EXTRACT = r"""(mobile=false) => {
  const clean = x => String(x ?? '').replace(/\s+/g, ' ').trim();
  const norm = x => clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const number = x => /^-?\d+$/.test(clean(x));
  const result = {groups: [], errors: [], headerTeams: []};
  const logo = img => {
    try {
      const u=new URL(img?.getAttribute('src')||'',location.href);
      return u.hostname==='sidgad.cloud' && /^\/fecapa\/images\/logos_clubes\/[1-9]\d*(?:_\d+)?\.(?:png|gif)$/i.test(u.pathname) ? u.pathname : '';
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
  const special=['4858','4860'].includes(new URL(location.href).searchParams.get('liga'));
  const tablePairs=[];
  const owned = new Set();
  // SIDGAD may render several groups under a single phase heading.
  // Read each table's own label before considering legacy adjacent headings.
  for (const table of document.querySelectorAll('table.sidgad-clasif-tabla')) {
    const block = table.closest('.sidgad-clasif-bloque');
    if (!block) continue;
    const heading = clean(block.querySelector('.sidgad-clasif-titulo')?.textContent);
    const group = clean(table.querySelector('thead .sidgad-clasif-grupo')?.textContent);
    const shortGroup = norm(group).match(/^(?:GRUP|GRUPO|GROUP) ([A-Z0-9]+)$/);
    const name = shortGroup && heading && !norm(heading).endsWith('GRUP '+shortGroup[1])
      ? heading+' GRUP '+shortGroup[1] : group || heading;
    owned.add(table);
    if (name && name.length <= 100) tablePairs.push({name,table});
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
    if (!table || owned.has(table)) continue;
    tablePairs.push({name,table});
  }
  if(special) {
    // All tables in each phase, not just the first one following its heading.
    tablePairs.length=0;
    let phase='';
    for(const node of document.querySelectorAll('h1,h2,h3,h4,table.sidgad-clasif-tabla')) {
      if(!node.matches('table')) {
        const heading=clean(node.innerText||node.textContent);
        if(/FASE(?:S)? (?:DE GRUPS|FINALS)/i.test(heading))phase=heading;
        continue;
      }
      if(!phase)continue;
      const header=[...node.querySelectorAll('thead th')].map(c=>norm(c.innerText||c.textContent));
      const group=header.map(x=>x.match(/^(?:GRUPO )?GRUP ([A-Z0-9]+)$/)).find(Boolean);
      if(/FASE DE GRUPS/i.test(phase)&&!group)continue;
      const name=group?phase+' - GRUP '+group[1]:phase;
      tablePairs.push({name,table:node});
    }
  }
  for(const {name,table} of tablePairs) {
    const aliases = {
      PTS:['PTS','PUNTS','PUNTO','PUNTOS','POINTS'],
      PJ:['PJ','GP','PARTITS JUGATS','PARTIDOS JUGADOS','GAMES PLAYED'],
      PG:['PG','W','PARTITS GUANYATS','PARTIDOS GANADOS','GAMES WON'],
      PE:['PE','D','PARTITS EMPATATS','PARTIDOS EMPATADOS','GAMES DRAWN'],
      PP:['PP','L','PARTITS PERDUTS','PARTIDOS PERDIDOS','GAMES LOST'],
      GF:['GF','GOLS A FAVOR','GOLES A FAVOR','GOALS FOR'],
      GC:['GC','GA','GOLS EN CONTRA','GOLES EN CONTRA','GOALS AGAINST'],
      DIF:['DIF','GD','DIFF','DIFERENCIA','DIFERENCIA DE GOLS','DIFERENCIA DE GOLES','AVG','GOAL DIFFERENCE','GOALS DIFFERENCE'],
      SAN:['SAN','PUNTS DE SANCIO','PUNTOS DE SANCION','PENALTY POINTS']
    };
    const canonical = new Map(Object.entries(aliases).flatMap(([key, labels]) => labels.map(label => [label,key])));
    const headers = [...table.querySelectorAll('thead th')].map(c => {
      const shown = norm(c.innerText || c.textContent);
      return canonical.get(shown) || canonical.get(norm(c.getAttribute('title'))) || shown;
    });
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

JS_DISCOVER = r"""() => {
  const ids=new Set(), sources=[];
  const add=(value,source)=>{
    const v=String(value??'').trim();
    if(/^\d{4,6}$/.test(v) && !['2026','2027','2028'].includes(v)) {
      ids.add(v);sources.push([v,source]);
    }
  };
  const fromUrl=(value,source)=>{
    try {
      const u=new URL(value,location.href);
      if(!/^(?:www\.)?hoqueipatins\.fecapa\.cat$/i.test(u.hostname))return;
      add(u.searchParams.get('liga'),source);
    }catch(_){}
  };
  fromUrl(location.href,'pagina');
  const html=document.documentElement.outerHTML;
  for (const m of html.matchAll(/[?&]liga(?:%3[Dd]|=)(\d{4,6})/gi)) add(m[1],'HTML');
  document.querySelectorAll('a[href], [data-liga], [data-id-liga], [data-league-id], [data-id-competicion], [onclick]').forEach(el=>{
    fromUrl(el.getAttribute('href')||'', 'enllac');
    for(const attr of [...el.attributes]) {
      if(/liga|league|competici/i.test(attr.name)){
        add(attr.value, 'atribut:'+attr.name);
        fromUrl(attr.value,'atribut-url:'+attr.name);
        for(const m of attr.value.matchAll(/(?:liga|league)(?:_id|Id)?\D{0,8}(\d{4,6})/gi))add(m[1],'atribut:'+attr.name);
      }
    }
  });
  document.querySelectorAll('select').forEach(select=>{
    const label=((select.id||'')+' '+(select.name||'')+' '+(select.getAttribute('aria-label')||'')).toLowerCase();
    for(const opt of select.querySelectorAll('option')){
      fromUrl(opt.value,'option-url');
      if(/liga|league|competi/.test(label))add(opt.value,'selector-competicio');
    }
  });
  // Competitions can appear inside inline JS / JSON script nodes.
  for(const el of document.querySelectorAll('script:not([src])')){
    const body=el.textContent||'';
    if(body.length>300000)continue;
    for(const m of body.matchAll(/(?:[?&]liga=|["'](?:id_liga|league_id|liga)["']\s*:\s*["']?)(\d{4,6})/gi)) add(m[1],'script');
  }
  return {ids:[...ids],sources:sources.slice(0,2000)};
}"""

class Discovery:
    def __init__(self) -> None:
        self.ids: dict[str, set[str]] = {}
        self.responses = []
        self.network_tasks = []

    def add(self, value: object, source: str) -> None:
        val = clean(value)
        if ID_RX.fullmatch(val) and val not in {"2026", "2027", "2028"}:
            self.ids.setdefault(val, set()).add(source)

    def urls_from_text(self, text: str, source: str) -> None:
        for match in LEAGUE_RX.finditer(text):
            self.add(match.group(1), source)

    def from_json(self, value: object, source: str, depth: int = 0, parent: str = "") -> None:
        if depth > 9:
            return
        if isinstance(value, dict):
            for key, val in value.items():
                field = norm(key).replace(" ", "_")
                if field in {"LIGA", "ID_LIGA", "LEAGUE", "LEAGUE_ID", "ID_COMPETICION", "ID_COMPETICIO", "COMPETITION_ID", "ID_COMPETITION"}:
                    self.add(val, source+":"+field)
                # Generic ID is safe only inside an explicitly named league collection.
                if field in {"ID", "IDENTIFICADOR"} and re.search(r"LIGA|LEAGUE|COMPETI", parent):
                    self.add(val, source+":ID-DINS-LLIGUES")
                if isinstance(val, str) and len(val) < 350000:
                    self.urls_from_text(val,source)
                elif isinstance(val, (dict, list)):
                    self.from_json(val, source, depth+1, field)
        elif isinstance(value, list):
            for item in value[:5000]:
                self.from_json(item,source,depth+1,parent)

    async def inspect_response(self, response) -> None:
        try:
            url = response.url
            host = (urlparse(url).hostname or "").lower()
            if not (host.endswith("fecapa.cat") or host.endswith("sidgad.es") or host.endswith("sidgad.cloud")):
                return
            self.urls_from_text(url, "URL-XHR")
            typ = response.headers.get("content-type", "").lower()
            if "json" not in typ and "html" not in typ and "javascript" not in typ:
                return
            raw = await response.body()
            if len(raw) > 1_200_000:
                return
            body = raw.decode("utf-8", errors="replace")
            self.urls_from_text(body, "XHR-HTML")
            if "json" in typ:
                try: self.from_json(json.loads(body), "XHR-JSON")
                except json.JSONDecodeError: pass
        except Exception:
            return

    def attach(self, page) -> None:
        page.on("response", lambda resp: self.network_tasks.append(asyncio.create_task(self.inspect_response(resp))))

    async def gather_network(self) -> None:
        if self.network_tasks:
            await asyncio.gather(*self.network_tasks, return_exceptions=True)
            self.network_tasks.clear()

    async def gather_page(self, page, source: str) -> None:
        try:
            info = await page.evaluate(JS_DISCOVER)
            for league in info.get("ids", []): self.add(league, source)
            for league, place in info.get("sources", []): self.add(league, source+":"+place)
        except Exception:
            pass


async def inspect_catalogue(page, discover: Discovery, diagnostic: dict, location: str) -> None:
    """Discover from the *rendered* catalogue; no raw HTTP scraping required."""
    try:
        await page.goto(location, wait_until="domcontentloaded", timeout=28000)
        await page.wait_for_timeout(1700)
        await discover.gather_page(page,"cataleg:"+location)
        # A visible league/category menu is often a link rather than a button.
        for pattern in (r"^(?:LEAGUES|LLIGUES)$", r"^(?:COMPETITIONS|COMPETICIONS|COMPETICIONES)$"):
            for role in ("button", "link"):
                choices=page.get_by_role(role,name=re.compile(pattern,re.I))
                if await choices.count():
                    try:
                        await choices.first.click(timeout=2000)
                        await page.wait_for_timeout(850)
                        await discover.gather_page(page,"cataleg-menu:"+location)
                    except Exception:
                        pass
        # Read any selectors that are dynamically populated after opening the catalogue.
        await discover.gather_page(page,"cataleg-final:"+location)
    except Exception as exc:
        diagnostic["warnings"].append("Catàleg no llegible "+location+": "+str(exc)[:150])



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
                r['shortTeamSource']='FECAPA-classificacions-vertical'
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
            r['shortTeamSource']='FECAPA-classificacions-capcalera'
            count+=1
    return count


async def read_mobile_names(page,groups,warnings):
    """Reutilitza la mateixa pàgina; no altera les classificacions si falla."""
    previous=page.viewport_size
    header=[]
    try:
        header=(await page.evaluate(JS_EXTRACT)).get('headerTeams',[])
        await page.set_viewport_size({'width':390,'height':844})
        for _ in range(3):
            await page.wait_for_timeout(500)
            narrow=await page.evaluate(JS_EXTRACT,True)
            pairs=pair_mobile_names(groups,narrow.get('groups',[]))
            if pairs:
                warnings.append(f'Sigles comprovades en vertical: {pairs}')
                return
        warnings.append('Sense equivalències verticals verificables; conservem els noms complets')
    except Exception as exc:
        warnings.append('Lectura vertical no disponible: '+str(exc)[:120])
    finally:
        if previous:await page.set_viewport_size(previous)
        count=pair_header_names(groups,header)
        if count:warnings.append(f'Sigles comprovades per capçalera i escut: {count}')


def is_standings_response(url):
    """Recognize the standings resource already requested by the official page."""
    try:
        p = urlparse(url)
        return (p.scheme == "https"
                and p.hostname in ALLOWED_HOSTS | {"sidgad.cloud", "www.sidgad.cloud", "server2.sidgad.es", "www.server2.sidgad.es"}
                and p.path.rstrip("/").rsplit("/", 1)[-1].lower() == "standing")
    except (ValueError, TypeError):
        return False


def dependency_label(url):
    """Return only named public dependencies, never parameters or headers."""
    if is_standings_response(url):
        return "standing"
    p = urlparse(url)
    if p.scheme != "https" or p.hostname not in {"server2.sidgad.es", "www.server2.sidgad.es"}:
        return None
    resource = p.path.rsplit("/", 1)[-1]
    if resource in {"sidgad-core.js", "sidgad-router.js", "sidgad-league.js", "sidgad-clasificacion.js"}:
        return resource
    return None


def dependency_access_denial(standing_statuses, resources):
    """Stop when the official page is denied a required resource."""
    for name,value in reversed(list(resources.items())):
        if value in (403,429,503):
            return f"http_{value}", f"Recurs oficial sense accés: {name}"
    for code in reversed(standing_statuses):
        if code in (403,429,503):
            return f"http_{code}", "Resposta de classificacions de la font oficial"
    return None


JS_SOURCE_STATE = r"""() => {
  const tables = [...document.querySelectorAll('table.sidgad-clasif-tabla')];
  const overlay = document.querySelector('#sidgad-loading-overlay');
  return {
    loading: !!overlay?.getClientRects().length,
    tables: tables.length,
    rows: tables.reduce((n, table) => n + table.querySelectorAll('tbody tr').length, 0),
    headers: [...(tables[0]?.querySelectorAll('thead th') || [])]
      .slice(0, 15).map(th => th.textContent.trim().slice(0, 32))
  };
}"""


async def read_league(context, league: str, expected_groups: int, max_tries: int = 3, *, max_polls: int = 24) -> tuple[list, list, list]:
    """One fresh tab per attempt prevents stale DOM from the previous league.

    We poll for VALID rows, not the existence of a placeholder table. A stable
    group/row signature over consecutive polls avoids prematurely reading XHR.
    """
    url=ROOT+"?"+urlencode({"liga":league,"vista":"clasificaciones"})
    errors=[]
    warnings=[]
    best=[]
    for attempt in range(1,max_tries+1):
        page=await context.new_page()
        page.set_default_timeout(12000)
        statuses = []
        resources = {}
        def on_request(request):
            if label := dependency_label(request.url):
                resources[label] = "pending"
        def on_failure(request):
            if label := dependency_label(request.url):
                failure = request.failure or ""
                known = re.search(r"\b(?:ERR_[A-Z_]+|NS_ERROR_[A-Z_]+)\b",failure)
                resources[label] = known.group() if known else "request_failed"
        def observe(response):
            if label := dependency_label(response.url):
                resources[label] = response.status
                if label == "standing" and len(statuses) < 12:
                    statuses.append(response.status)
        page.on("request", on_request)
        page.on("requestfailed", on_failure)
        page.on("response", observe)
        try:
            response=await page.goto(url,wait_until="domcontentloaded",timeout=30000)
            if response and response.status in (403,429,503):return [],[f'http_{response.status}'],warnings
            # The page often renders a blank classification component then fills
            # it asynchronously. Poll for fully parsed rows, not table existence.
            stable=0
            signature=None
            latest=[]
            for poll in range(max_polls):
                await page.wait_for_timeout(650)
                result=await page.evaluate(JS_EXTRACT)
                groups=result.get("groups",[])
                if len(groups)>len(best):best=groups
                err=result.get("errors",[])
                if groups:
                    current=tuple(sorted((g["name"],len(g["rows"])) for g in groups))
                    stable=stable+1 if signature==current else 1
                    signature=current
                    latest=groups
                    if len(groups)>=max(1,expected_groups) and stable>=3:
                        await read_mobile_names(page,groups,warnings)
                        return groups, errors, warnings+err[:5]
                denied = dependency_access_denial(statuses,resources)
                if denied and not groups:
                    return [], list(denied), warnings
                if poll==max_polls-1:
                    state=await page.evaluate(JS_SOURCE_STATE)
                    details=json.dumps({"http":response.status if response else None,
                                        "standing":statuses,"dependencies":resources, **state},ensure_ascii=False)
                    errors.append(f"Intent {attempt}: {len(groups)} grups; esperats >= {max(1,expected_groups)}"+
                                  ("; "+"; ".join(err[:2]) if err else "")+"; estat "+details)
            # On a newly discovered league, a single valid group can be genuine.
            if latest and not expected_groups and stable>=3:
                await read_mobile_names(page,latest,warnings)
                return latest, errors, warnings
            if best and len(best)>=expected_groups and expected_groups>0:
                # It may have loaded at the deadline; do not discard consistent rows.
                await read_mobile_names(page,best,warnings)
                return best, errors, warnings
        except Exception as exc:
            errors.append(f"Intent {attempt}: {str(exc)[:180]}")
        finally:
            await page.close()
        if attempt<max_tries:
            await asyncio.sleep(min(2,attempt))
    return [],errors,warnings


async def bounded_league(context,league,expected,deadline,*,max_tries=3,max_polls=24):
    remaining=deadline-time.monotonic()
    if remaining<8:return None
    try:return await asyncio.wait_for(read_league(context,league,expected,max_tries=max_tries,max_polls=max_polls),timeout=min(remaining,90))
    except asyncio.TimeoutError:
        return ([],['Temps màxim de lectura del bloc'],[]) if remaining>=90 else None


# Categories mare sense calendari ni classificació pròpia, revisades el 04/12/2026.
# Si apareix activitat, tornen a entrar automàticament a la selecció.
PARENT_CANDIDATES = frozenset(["5074","5075","5077","5078","5079","5080","5081","5085","5086","5087","5088","5091","5092","5093","5094","5095","5098","5099","5100","5101","5102","5103","5104","5105"])

def inactive_parent_ids(groups, fixtures):
    active = {str(g.get('leagueId')) for g in groups.values() if isinstance(g,dict)}
    active.update(str(r.get('leagueId')) for r in fixtures if isinstance(r,dict))
    return PARENT_CANDIDATES - active

def excluded_parent_ids(groups):
    try:
        fixtures = json.loads(Path('zonaok-tots-partits.json').read_text(encoding='utf-8'))['matches']
        if not isinstance(fixtures,list) or not fixtures:
            return set()
    except (OSError,ValueError,KeyError,TypeError):
        return set()
    return inactive_parent_ids(groups,fixtures)

def pending_leagues(diag):
    done={x['leagueId'] for x in diag['found']}|{x['leagueId'] for x in diag['failed']}
    return [l for l in diag['selection']['selectedLeagueIds'] if l not in done]

async def collect(args) -> dict:
    from playwright.async_api import async_playwright
    diag={"source":"FECAPA-PLAYWRIGHT","checkedAt":datetime.now(timezone.utc).isoformat(),
          "discovery":[],"found":[],"failed":[],"warnings":[],
          "mode":"navegador-grafic-headful", "version":3}
    deadline=time.monotonic()+getattr(args,'budget_seconds',600)
    data={}
    discover=Discovery()
    existing_groups={}
    existing=Path(args.existing)
    for league in SEEDS: discover.add(league,"referencia-coneguda")
    if existing.exists():
        try:
            doc=json.loads(existing.read_text(encoding="utf-8"))
            if isinstance(doc.get("competitions"),dict):
                existing_groups=doc["competitions"]
                for obj in existing_groups.values():
                    if isinstance(obj,dict):discover.add(obj.get("leagueId"),"json-existent")
        except (ValueError,OSError,AttributeError):
            diag["warnings"].append("El JSON existent no es pot llegir com a font de IDs")

    if args.scope=='live':
        return await collect_live(args,existing_groups,diag,deadline)
    async with async_playwright() as p:
        browser=await p.webkit.launch(headless=True) if __import__('os').environ.get('ZONAOK_BROWSER')=='webkit' else await p.chromium.launch(headless=False,args=['--no-sandbox'])
        context=await browser.new_context(locale="ca-ES",timezone_id="Europe/Madrid",
                                          viewport={"width":1360,"height":980})
        discover_page=await context.new_page()
        discover.attach(discover_page)
        explicit=getattr(args,'league_ids','')
        if not explicit:
            discovery_deadline=min(deadline-20,time.monotonic()+45)
            for url in [ROOT,ROOT+"?vista=clasificaciones",ROOT+"?vista=classificacions",ROOT+"ag/"]:
                remaining=discovery_deadline-time.monotonic()
                if remaining<1:break
                try:await asyncio.wait_for(inspect_catalogue(discover_page, discover, diag, url),timeout=remaining)
                except asyncio.TimeoutError:break
            try:await asyncio.wait_for(discover.gather_network(),timeout=max(1,discovery_deadline-time.monotonic()))
            except asyncio.TimeoutError:pass
        await discover_page.close()

        # Evitar IDs que només han aparegut en respostes HTML/XHR antigues.
        # Per a la temporada actual preferim el selector de /ag/, el JSON
        # existent i les referències que ja tenim confirmades.
        trust=lambda source: ('/ag/' in source and ('selector-competicio' in source or 'option-url' in source or
                                                   ':enllac' in source)) or source in ('json-existent','referencia-coneguda')
        active_ids=[lid for lid,sources in discover.ids.items() if any(trust(x) for x in sources)]
        excluded=excluded_parent_ids(existing_groups)
        active_ids=[lid for lid in active_ids if lid not in excluded]
        ids=sorted(active_ids,key=lambda x:int(x))
        if len(ids)<20:
            diag['warnings'].append('Menys de 20 IDs amb origen de catàleg actual; revisar cobertura')
        if len(ids)>MAX_DISCOVERED:
            diag["warnings"].append(f"{len(ids)} IDs possibles, límit de seguretat {MAX_DISCOVERED}")
            ids=ids[:MAX_DISCOVERED]
        diag["discovery"]=[{"leagueId":value,"sources":sorted(discover.ids[value])} for value in ids]
        if args.scope=='full':
            offset=args.offset
            ids=ids[offset:offset+args.limit] if args.limit else ids[offset:]
        else:
            # Prioritize scheduled match windows and scored finals with an
            # unverified acta (including fixtures still missing an IDP).
            known=list(dict.fromkeys(str(v.get('leagueId')) for v in existing_groups.values()
                        if isinstance(v,dict) and str(v.get('leagueId')) in ids))
            live_priority=[]
            pending_dates={}
            canonical=Path("zonaok-tots-partits.json")
            madrid=ZoneInfo("Europe/Madrid")
            now_local=datetime.now(madrid)
            if canonical.exists():
                try:
                    fixtures=json.loads(canonical.read_text(encoding="utf-8")).get("matches",[])
                except (ValueError,OSError,AttributeError):
                    fixtures=[]
                for row in fixtures if isinstance(fixtures,list) else []:
                    if not isinstance(row,dict):continue
                    league=str(row.get("leagueId") or "")
                    if league not in ids:continue
                    try:
                        kickoff=datetime.strptime(
                            f"{row.get('iso','')} {row.get('time','')}",
                            "%Y-%m-%d %H:%M").replace(tzinfo=madrid)
                    except (TypeError,ValueError):
                        kickoff=None
                    in_window=bool(kickoff and timedelta(0)<=now_local-kickoff<=timedelta(minutes=150))
                    has_score=row.get("homeScore") is not None and row.get("awayScore") is not None
                    pending_final=(has_score and str(row.get("iso",""))<=now_local.date().isoformat()
                                   and row.get("actaState")!="available")
                    if in_window and league not in live_priority:
                        live_priority.append(league)
                    elif pending_final:
                        pending_dates[league]=max(str(row.get("iso","")),pending_dates.get(league,""))
            from zonaok_live_finals import read_targets
            outstanding=[league for league in read_targets(include_yesterday=True) if league in ids]
            live_priority=list(dict.fromkeys(outstanding+live_priority))
            priority=live_priority+[
                league for league,_ in sorted(pending_dates.items(),key=lambda item:item[1],reverse=True)
                if league not in live_priority
            ]
            seed_base=known or ids
            preferred=priority+[v for v in SEEDS if v in seed_base and v not in priority]
            if not priority and not any(v in known for v in SEEDS):
                preferred=[v for v in SEEDS if v in ids]
            pinned=list(dict.fromkeys(preferred))
            if args.limit:
                pinned=pinned[:args.limit]
            pool=[v for v in (known+[x for x in ids if x not in known]) if v not in pinned]
            take=max(0,args.limit-len(pinned)) if args.limit else len(pool)
            offset=(datetime.now(timezone.utc).date().toordinal()*max(take,1))%len(pool) if pool else 0
            rotated=pool[offset:]+pool[:offset]
            ids=pinned+rotated[:take]
        if explicit:
            ids=list(dict.fromkeys(explicit.split(',')))
            if not all(re.fullmatch(r'\d{4,6}',v) for v in ids):raise ValueError('invalid league list')
            ids=[lid for lid in ids if lid not in excluded]
        elif args.scope=='fast':
            state=Path('imports/classificacions-block-state.json')
            if state.exists():
                retry=json.loads(state.read_text()).get('pendingLeagueIds',[])
                ids=list(dict.fromkeys([str(v) for v in retry if str(v) in active_ids]+ids))
        diag['selection']={'scope':args.scope,'offset':offset,'selectedLeagueIds':ids}

        for ix,league in enumerate(ids,1):
            expected=sum(1 for value in existing_groups.values()
                         if isinstance(value,dict) and str(value.get("leagueId"))==league)
            if league in ('4858','4860'):expected=max(expected,4 if league=='4858' else 3)
            outcome=await bounded_league(context,league,expected,deadline)
            if outcome is None:break
            groups,errors,warnings=outcome
            if any(e in ('http_403','http_429','http_503') for e in errors):
                diag['blocked']=True;break
            if groups:
                url=ROOT+"?"+urlencode({"liga":league,"vista":"clasificaciones"})
                for g in groups:
                    name=clean(g["name"])
                    key=league+":"+slug(name)
                    data[key]={"name":name,"category":category_name(name),
                               "competition":competition_name(name),"leagueId":league,
                               "url":url,"rows":g["rows"]}
                diag["found"].append({"leagueId":league,"groups":len(groups),
                                      "teams":sum(len(g["rows"]) for g in groups),
                                      "expectedFromPrevious":expected,
                                      "warnings":warnings+errors[:3]})
            else:
                diag["failed"].append({"leagueId":league,"expectedFromPrevious":expected,
                                       "error":"; ".join(errors[-3:]) or "Cap grup vàlid"})
            print(f"[{ix}/{len(ids)}] Lliga {league}: "+
                  (f"{len(groups)} grups" if groups else "sense taules completes"),flush=True)
        await context.close()
        await browser.close()
    diag['unattemptedLeagueIds']=pending_leagues(diag)
    diag["stats"]={"discoveredLeagues":len(diag["discovery"]),"checkedLeagues":len(diag['found'])+len(diag['failed']),
                   "validLeagues":len(diag["found"]),"failedLeagues":len(diag["failed"]),
                   "groups":len(data),"teams":sum(len(v["rows"]) for v in data.values())}
    if len(diag["discovery"])<25:
        diag["warnings"].append("Descobriment encara incomplet: menys de 25 lligues; no afirmar cobertura total")
    now=datetime.now(timezone.utc).isoformat()
    return {"packet":{"source":"FECAPA-SAFARI","version":3,
                      "kind":"classificacions-total","capturedAt":now,"competitions":data},
            "diagnostic":diag}


def select_live_targets(args):
    from zonaok_live_finals import read_targets
    from os import environ
    if published := environ.get('PUBLISHED_GROUPS'):
        from zonaok_standings_on_publication import group_targets
        return group_targets(json.loads(published),json.loads(Path(args.existing).read_text()))
    target_map=read_targets(include_yesterday=getattr(args,'include_yesterday',False))
    explicit=getattr(args,'league_ids','')
    if explicit:
        ids=list(dict.fromkeys(explicit.split(',')))
        if not all(re.fullmatch(r'\d{4,6}',v) for v in ids):raise ValueError('invalid league list')
        target_map={lid:target_map[lid] for lid in ids if lid in target_map}
    else:target_map=dict(sorted(target_map.items(),key=lambda kv:int(kv[0])))
    limit=getattr(args,'limit',0)
    return dict(list(target_map.items())[:limit]) if limit else target_map

DENIED = frozenset({"http_403","http_429","http_503"})


async def read_live_batch(context, ids, expected_by_league, deadline):
    """Read up to three pending leagues without a slow league blocking the rest."""
    calls = {}
    async def read_one(league, i):
        if i:
            await asyncio.sleep(i * .6)
        return await bounded_league(context,league,expected_by_league[league],deadline,
                                    max_tries=1,max_polls=72)
    for i,league in enumerate(ids):
        calls[asyncio.create_task(read_one(league,i))] = league
    outcomes = []
    pending = set(calls)
    try:
        while pending:
            done,pending = await asyncio.wait(pending,return_when=asyncio.FIRST_COMPLETED)
            batch = [(calls[t],t.result()) for t in done]
            denied = next(((league,result) for league,result in batch
                           if result is not None and DENIED.intersection(result[1])), None)
            if denied:
                return [denied]
            outcomes.extend((league,result) for league,result in batch if result is not None)
        return outcomes
    finally:
        if pending:
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending,return_exceptions=True)


async def collect_live(args,existing_groups,diag,deadline):
    from playwright.async_api import async_playwright
    targets=select_live_targets(args)
    ids=list(targets)
    diag['selection']={'scope':'live','selectedLeagueIds':ids}
    data={}
    if ids:
        async with async_playwright() as p:
            browser=await p.webkit.launch(headless=True) if __import__('os').environ.get('ZONAOK_BROWSER')=='webkit' else await p.chromium.launch(headless=True)
            context=await browser.new_context(locale='ca-ES',timezone_id='Europe/Madrid',viewport={'width':1360,'height':980})
            try:
                expected_by_league = {league:sum(str(g.get('leagueId'))==league for g in existing_groups.values() if isinstance(g,dict))
                                      for league in ids}
                for offset in range(0,len(ids),3):
                    if deadline-time.monotonic()<8:
                        break
                    results=await read_live_batch(context,ids[offset:offset+3],expected_by_league,deadline)
                    for league,outcome in results:
                        groups,errors,warnings=outcome
                        if DENIED.intersection(errors):
                            diag['blocked']=True
                            diag['failed'].append({'leagueId':league,'error':'Access denied','details':errors});break
                        names=targets[league]
                        selected=[g for g in groups if names is None or norm(g.get('name')) in names]
                        missing=(names or set())-{norm(g.get('name')) for g in selected}
                        if not selected or missing:
                            diag['failed'].append({'leagueId':league,'error':'Grup pendent no verificat: '+str(sorted(missing)),'details':errors})
                            continue
                        for g in selected:
                            name=clean(g['name'])
                            data[league+':'+slug(name)]={'name':name,'category':category_name(name),'competition':competition_name(name),'leagueId':league,'url':ROOT+'?'+urlencode({'liga':league,'vista':'clasificaciones'}),'rows':g['rows']}
                        diag['found'].append({'leagueId':league,'groups':len(selected),'teams':sum(len(g['rows']) for g in selected),'warnings':warnings})
                    if diag.get('blocked'):
                        break
            finally:
                await context.close()
                await browser.close()
    diag['unattemptedLeagueIds']=pending_leagues(diag)
    diag['stats']={'discoveredLeagues':len(ids),'checkedLeagues':len(diag['found'])+len(diag['failed']),'validLeagues':len(diag['found']),'failedLeagues':len(diag['failed']),'groups':len(data),'teams':sum(len(g['rows']) for g in data.values())}
    return {'packet':{'source':'FECAPA-SAFARI','version':3,'kind':'classificacions-total','capturedAt':datetime.now(timezone.utc).isoformat(),'competitions':data},'diagnostic':diag}


def parse_time(value: object) -> datetime | None:
    if not isinstance(value, str): return None
    try:
        date = datetime.fromisoformat(value.replace("Z","+00:00"))
        return date.astimezone(timezone.utc) if date.tzinfo else None
    except ValueError: return None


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


def merge_packet(capture: dict, existing: dict) -> tuple[dict,dict]:
    packet = capture.get("packet", capture)
    if packet.get("source") != "FECAPA-SAFARI" or packet.get("kind") != "classificacions-total":
        raise ValueError("Format de captura incompatible")
    when=parse_time(packet.get("capturedAt"))
    if not when: raise ValueError("Data de captura invàlida")
    incoming=packet.get("competitions")
    if not isinstance(incoming,dict) or not incoming:
        raise ValueError("Captura sense classificacions: no es publica res")
    if existing and existing.get("schema") not in ("zonaok-classificacions-v1", "zonaok-classificacions-v2"):
        raise ValueError("Esquema antic desconegut: no es modifica res")
    old=existing.get("competitions",existing.get("leagues",{}))
    if not isinstance(old,dict):raise ValueError("Classificacions existents mal formades")
    output=dict(old)
    updated=preserved=0
    for key,item in incoming.items():
        if not re.fullmatch(r"\d{4,6}:[a-z0-9_-]{2,140}",key):
            raise ValueError("Clau de grup invàlida: "+str(key))
        if not isinstance(item,dict) or str(item.get("leagueId")) != key.split(":")[0]:
            raise ValueError("Grup incompatible amb ID: "+key)
        rows=item.get("rows")
        if not isinstance(rows,list) or not 2<=len(rows)<=50:
            raise ValueError("Grup incomplet: "+key)
        teams=set()
        for row in rows:
            check_row(row)
            identity=norm(row["team"])
            if identity in teams: raise ValueError("Equip repetit al grup: "+key)
            teams.add(identity)
        prior=old.get(key)
        previous_time=parse_time(prior.get("standingsAt") or prior.get("capturedAt")) if isinstance(prior,dict) else None
        if previous_time and previous_time>=when:
            preserved += 1
            continue
        # Ordenar pels llocs que indica FECAPA, no pels punts recalculats.
        # Punts/PG/PJ/GF/GC/DIF i les sancions provenen de la taula oficial.
        positions=[]
        for r in rows:
            pos=clean(r.get('pos'))
            if not pos.isdigit():raise ValueError('Posició invàlida: '+key)
            positions.append(int(pos))
        if len(set(positions))!=len(positions):raise ValueError('Posició duplicada: '+key)
        # No perdre sigles verificades si el viewport vertical falla en un lot.
        prior_teams={norm(r.get('team')):r for r in (prior.get('standings',[]) if isinstance(prior,dict) else []) if isinstance(r,dict)}
        for r in rows:
            old_team=prior_teams.get(norm(r.get('team')),{})
            if not r.get('shortTeam') and old_team.get('shortTeamSource') in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera') and norm(old_team.get('shortTeam'))!=norm(old_team.get('team')):
                r['shortTeam']=old_team['shortTeam']
                r['shortTeamSource']=old_team['shortTeamSource']
        sorted_rows=sorted(rows,key=lambda r:int(r['pos']))
        previous_meta=dict(prior) if isinstance(prior,dict) else {}
        # La identitat del grup, la categoria i l'URL preexistents no canvien.
        # Només afegim metadades que faltaven; equips i ordre sí s'actualitzen.
        for field in ('name','category','competition','leagueId','url'):
            if not clean(previous_meta.get(field)):
                previous_meta[field]=clean(item.get(field))[:500]
        output[key]={**previous_meta,
                     "capturedAt":packet["capturedAt"],
                     "standingsAt":packet["capturedAt"],
                     "standings":sorted_rows}
        updated += 1
    # Migrar només l'antiga clau del grup A quan la taula explícita ja és vàlida.
    for lid in ('4858','4860'):
        for key in list(old):
            if key.startswith(lid+':fase-de-grups-') and not re.search(r'-grup-[a-z0-9]+$',key):
                replacement=key+'-grup-a'
                if replacement in incoming and replacement in output:
                    output.pop(key,None)
    # REGLE: mai eliminar claus que no hagin vingut al lot, encara que
    # una altra lliga contingui un grup amb el mateix nom.
    result={**existing,"schema":"zonaok-classificacions-v2",
            "capturedAt": packet["capturedAt"] if updated else existing.get("capturedAt",packet["capturedAt"]),
            "competitions":dict(sorted(output.items()))}
    result['teamAliases']=[
        {'leagueId':str(g.get('leagueId','')),'group':g.get('name',''),'team':r['team'],'shortTeam':r['shortTeam']}
        for g in output.values() if isinstance(g,dict)
        for r in g.get('standings',[]) if isinstance(r,dict)
        and r.get('shortTeam') and norm(r.get('shortTeam'))!=norm(r.get('team')) and r.get('shortTeamSource') in ('FECAPA-classificacions-vertical','FECAPA-classificacions-capcalera')
    ]
    stats={"updatedGroups":updated,"preservedNewer":preserved,
           "preservedByKey":len(old.keys()-incoming.keys()),"totalGroups":len(output),
           "totalTeams":sum(len(v.get("standings",[])) for v in output.values() if isinstance(v,dict)),
           "verifiedTeamAliases":len(result["teamAliases"])}
    return result,stats


def main() -> int:
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="cmd",required=True)
    a=sub.add_parser("collect",help="Captura DOM de classificacions amb Playwright, sense publicar")
    a.add_argument("--existing",default="zonaok-classificacions.json")
    a.add_argument("--scope",choices=("fast","full","live"),default="fast")
    a.add_argument("--offset",type=int,default=0,help="Només full: saltar les primeres N lligues")
    a.add_argument("--limit",type=int,default=20,help="0 per comprovar totes les lligues descobertes")
    a.add_argument('--league-ids',default='')
    a.add_argument('--include-yesterday',action='store_true',help='Incloure finals del dia anterior encara pendents de classificació')
    a.add_argument('--budget-seconds',type=int,default=240)
    a.add_argument("--capture",default="captura-classificacions.json")
    a.add_argument("--report",default="diagnostic-classificacions.json")
    b=sub.add_parser("merge",help="Fusió conservadora de captura i classificacions existents")
    b.add_argument("--capture",default="captura-classificacions.json")
    b.add_argument("--existing",default="zonaok-classificacions.json")
    b.add_argument("--output",required=True)
    b.add_argument("--report",default="diagnostic-fusio.json")
    args=parser.parse_args()
    if args.cmd=="collect":
        if args.limit<0 or args.offset<0:parser.error("--limit i --offset han de ser >=0")
        result=asyncio.run(collect(args))
        Path(args.capture).write_text(json.dumps(result["packet"],ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        Path(args.report).write_text(json.dumps(result["diagnostic"],ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        print("RESUM",json.dumps(result["diagnostic"]["stats"],ensure_ascii=False))
        # Un catàleg inaccessible s'ha de veure com a error, no com a execució satisfactòria.
        return 0 if result["packet"]["competitions"] or (args.scope=="live" and not result["diagnostic"]["selection"]["selectedLeagueIds"]) else 2
    capture=json.loads(Path(args.capture).read_text(encoding="utf-8"))
    existing_path=Path(args.existing)
    existing=json.loads(existing_path.read_text(encoding="utf-8")) if existing_path.exists() else {}
    result,diag=merge_packet(capture,existing)
    Path(args.output).write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    Path(args.report).write_text(json.dumps(diag,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("FUSIÓ",json.dumps(diag,ensure_ascii=False))
    return 0


if __name__=="__main__":
    try:sys.exit(main())
    except Exception as exc:sys.exit("ERROR: no s'ha escrit cap JSON publicat: "+str(exc))
