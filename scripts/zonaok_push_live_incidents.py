#!/usr/bin/env python3
"""Capture FECAPA live incidents only for subscription-selected NC M/F fixtures."""
import argparse, asyncio, hashlib, json, os, re, unicodedata
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

BASE = "https://www.hoqueipatins.fecapa.cat/"
MADRID = ZoneInfo("Europe/Madrid")
LIVE = {"EN JOC", "EN DIRECTE", "EN DIRECTO", "LIVE", "PLAYING", "IN PROGRESS", "PRIMERA PART", "SEGONA PART", "DESCANS", "PRIMERA PARTE", "SEGUNDA PARTE", "DESCANSO", "PERIODE 1", "PERIODE 2", "PERIODO 1", "PERIODO 2"}
FINISHED = {"FINAL", "FINALITZAT", "FINALIZADO", "ACABAT", "ACABADO", "FINISHED", "FULL TIME"}
COMPETITIONS = {"NACIONAL CATALANA MASCULINA", "NACIONAL CATALANA FEMENINA"}
# Filters confirmed from the official FECAPA competition calendar URLs.
LEAGUE_FILTERS = {"4774": "12477", "4775": "11291"}
TIME = re.compile(r"^(?:P([12])\s*)?(\d{1,2}:\d{2})$", re.I)
PERIOD_HEADER = re.compile(r"^PERIODE\s*(\d{1,2})$", re.I)

def norm(value):
    return " ".join("".join(c for c in unicodedata.normalize("NFD", str(value or "")) if unicodedata.category(c) != "Mn").upper().split())

def incident_id(season, fixture, item):
    # Mirror the Worker canonical identity field-for-field. In particular,
    # leagueId and matchId are separate fields (never a joined league/match value).
    if fixture.get("internalId"):
        fixture_identity = [fixture["internalId"]]
    elif fixture.get("leagueId") and fixture.get("matchId"):
        fixture_identity = [fixture["leagueId"], fixture["matchId"]]
    else:
        fixture_identity = [fixture.get(k, "") for k in ("iso", "time", "competition", "home", "away")]
    values = [season, *fixture_identity, item["event"], item["period"], item["matchClock"], item["team"], item["player"], item["score"], str(item["ordinal"])]
    material = "|".join(norm(v).replace("|", "/") for v in values)
    return hashlib.sha256(material.encode()).hexdigest()

def parse_team_fouls(text):
    """Only accept an explicit pair of team foul counters, never infer from cards."""
    lines = [norm(x) for x in text.splitlines() if x.strip()]
    label = r"(?:FALTES|FALTAS|FOULS)(?: (?:D EQUIP|DE L EQUIP|DE EQUIPO|DE EQUIP|COMESAS|COMETIDAS))?"
    pairs = set()
    for i, line in enumerate(lines):
        if line in {"INCIDENCIES", "INCIDENCIAS", "INCIDENTS", "PLAY BY PLAY", "JUGADA A JUGADA"}:
            break
        m = re.fullmatch(r"(\d{1,2})\s+" + label + r"\s+(\d{1,2})", line)
        if m:
            pairs.add((int(m[1]), int(m[2])))
        if re.fullmatch(label, line) and i > 0 and i+1 < len(lines):
            if re.fullmatch(r"\d{1,2}", lines[i-1]) and re.fullmatch(r"\d{1,2}", lines[i+1]):
                pairs.add((int(lines[i-1]), int(lines[i+1])))
        m = re.fullmatch(label + r"\s+(\d{1,2})\s*[-:–]\s*(\d{1,2})", line)
        if m:
            pairs.add((int(m[1]), int(m[2])))
    if len(pairs) == 1:
        home, away = pairs.pop()
        return {"home": home, "away": away}
    return None

def parse_incidents(text, fixture, *, season="2026/2027", observed_at=None):
    lines = [re.sub(r"\s+", " ", line).strip() for line in str(text or "").splitlines()]
    incidence_markers = {"INCIDENCIES", "INCIDENTS", "INCIDENCIAS", "PLAY BY PLAY", "JUGADA A JUGADA"}
    start = next((i for i, line in enumerate(lines) if norm(line) in incidence_markers), None)
    if start is None: return []
    blocks, current = [], None
    current_period = ""
    for line in lines[start + 1:]:
        normalized = norm(line)
        if re.match(r"^(?:INFORME|INFORMACIO|REPORT)\s+(?:GENERAT|GENERADO|GENERATED)\b", normalized):
            break
        period_header = PERIOD_HEADER.match(normalized)
        if period_header:
            if current: blocks.append(current)
            current = None
            current_period = period_header.group(1)
            continue
        stamp = TIME.match(normalized)
        if stamp:
            if current: blocks.append(current)
            period = stamp.group(1) or current_period
            # FECAPA can label the opening boundary as P10; normalize that
            # compact first-period marker to P1 at 00:00.
            if period == "10":
                period = "1"
            if period not in {"1", "2"}:
                current = None
                continue
            current = {"period": "P" + period, "matchClock": stamp.group(2), "lines": []}
        elif current: current["lines"].append(line)
    if current: blocks.append(current)
    output, counts = [], Counter()
    for block in blocks:
        event_prefix = r"^(GOL|GOAL|TARGETA|TARJETA|YELLOW CARD|BLUE CARD|RED CARD|CARD|FALTA|FOUL|DIRECT FOUL|DIRECT FREE HIT|PENAL(?:TI|TY|TIS)?|TEMPS MORT|TIEMPO MUERTO|TIMEOUT|TIME OUT|ATURADA|PARADA|SAVE|SUBSTITUCIO|SUSTITUCION|CANVI|CAMBIO|INICI|INICIO|FINAL|DESCANS|EXPULSIO|EXPULSION|LLANCAMENT|LANZAMIENTO)\b"
        desc = next((line for line in block["lines"] if re.match(event_prefix, norm(line))), "")
        label = norm(desc)
        if label.startswith(("FALTA DIRECTA", "DIRECT FOUL", "DIRECT FREE HIT")): event = "directFoul"
        elif label.startswith(("TARGETA", "TARJETA", "YELLOW CARD", "BLUE CARD", "RED CARD", "CARD")): event = "card"
        elif label.startswith(("GOL", "GOAL")) and not any(x in label for x in ("ANUL", "ANUL·LAT", "NO VALID", "VOID")): event = "goal"
        elif label.startswith(("GOL", "GOAL")): event = "disallowedGoal"
        elif re.match(r"^FALTA\b|^FOUL\b", label): event = "foul"
        elif re.match(r"^PENAL", label): event = "penalty"
        elif label.startswith(("TEMPS MORT", "TIEMPO MUERTO", "TIMEOUT", "TIME OUT")): event = "timeout"
        elif desc: event = "other"
        else: continue
        team = re.sub(r"^(?:FALTA DIRECTA(?: PER A| PARA)?|DIRECT FOUL|DIRECT FREE HIT|TARGETA(?: GROGA| BLAVA| VERMELLA)?|TARJETA(?: AMARILLA| AZUL| ROJA)?|YELLOW CARD|BLUE CARD|RED CARD|CARD|GOL|GOAL)\s*", "", desc, flags=re.I).strip()
        if event not in {"goal", "card", "directFoul"}:
            evidence = norm(" ".join(block["lines"]))
            teams = [t for t in (fixture.get("home"), fixture.get("away")) if t and norm(t) in evidence]
            team = teams[0] if len(teams) == 1 else ""
        player = next((line.strip() for line in block["lines"] if re.match(r"^#\s*\d+\b", line)), "")
        score = next((re.sub(r"\s+", "", line) for line in block["lines"] if re.fullmatch(r"\s*\d{1,2}\s*[-–:]\s*\d{1,2}\s*", line)), "")
        signature = (event, block["period"], block["matchClock"], norm(team), norm(player), score)
        counts[signature] += 1
        item = {"event": event, "period": block["period"], "matchClock": block["matchClock"], "team": team[:100], "player": player[:100], "score": score[:10], "ordinal": counts[signature]}
        # Conservar la descripció oficial i el color sense alterar l'ID del push.
        item["description"] = desc[:180]
        item["details"] = [line[:180] for line in block["lines"] if line][:12]
        if event == "card":
            item["cardType"] = ("blue" if any(v in label for v in ("BLAVA", "AZUL", "BLUE")) else
                                "red" if any(v in label for v in ("VERMELLA", "ROJA", "RED")) else
                                "yellow" if any(v in label for v in ("GROGA", "AMARILLA", "YELLOW")) else "")
        item["eventId"] = incident_id(season, fixture, item)
        item["observedAt"] = observed_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        output.append(item)
    return output

def internal_match_id(season, fixture):
    identity = [season] + [norm(fixture.get(k)) for k in ("iso", "time", "competition", "home", "away")]
    if not all(identity[1:]): return ""
    digest = hashlib.sha256("|".join(identity).encode()).hexdigest()
    return "zonaok:" + digest

def candidates(catalog, *, now=None, verified_idp=None, archive=None):
    now = now or datetime.now(timezone.utc)
    if catalog.get("schema") != "zonaok-partits-total-v1" or not isinstance(catalog.get("matches"), list): raise ValueError("catalog_invalid")
    # Enriquir només amb IDP verificats publicats pel lector del calendari FECAPA.
    # No es deriva ni s'inventa cap identificador a partir del catàleg.
    idp_by_fixture = {}
    for saved in (verified_idp or {}).get("rows", []):
        if not isinstance(saved, dict) or not re.fullmatch(r"\d{4,10}", str(saved.get("matchId") or "")):
            continue
        key = tuple(norm(saved.get(k)) for k in ("iso", "time", "competition", "home", "away"))
        if all(key):
            idp_by_fixture.setdefault(key, []).append(saved)
    output, seen_internal, official = [], Counter(), Counter()
    rows = []
    for original in catalog["matches"]:
        if not isinstance(original, dict): continue
        row = dict(original)
        key = tuple(norm(row.get(k)) for k in ("iso", "time", "competition", "home", "away"))
        saved = idp_by_fixture.get(key, [])
        if len(saved) == 1 and not row.get("matchId"):
            row["leagueId"], row["matchId"] = str(saved[0].get("leagueId") or ""), str(saved[0]["matchId"])
            row["actaUrl"] = str(saved[0].get("actaUrl") or "")
        rows.append(row)
    for row in rows:
        fixture = {k: row.get(k, "") for k in ("iso", "time", "competition", "home", "away", "leagueId", "matchId", "homeLogo", "awayLogo", "round", "actaUrl")}
        # The Worker filters live candidates by category; FECAPA may only provide competition.
        fixture["category"] = row.get("category") or row.get("competition") or ""
        fixture["group"] = row.get("group") or row.get("round") or ""
        ident = internal_match_id(catalog.get("season", ""), fixture)
        pair = (str(row.get("leagueId") or ""), str(row.get("matchId") or ""))
        if all(pair): official[pair] += 1
        elif ident: seen_internal[ident] += 1
    for row in rows:
        status = norm(row.get("status"))
        if norm(row.get("competition")) not in COMPETITIONS or re.search(r"AJORN|APLAZ|SUSP[EÈ]|SUSPEND|CANCEL|ANUL", status): continue
        fixture = {k: row.get(k, "") for k in ("iso", "time", "competition", "home", "away", "leagueId", "matchId", "homeLogo", "awayLogo", "round", "actaUrl")}
        ident = internal_match_id(catalog.get("season", ""), fixture)
        pair = (str(row.get("leagueId") or ""), str(row.get("matchId") or ""))
        if not ident or (all(pair) and official[pair] != 1) or (not all(pair) and seen_internal[ident] != 1): continue
        try: kickoff = datetime.strptime(row["iso"] + " " + row["time"], "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, ValueError, TypeError): continue
        elapsed = now.astimezone(MADRID) - kickoff
        # Poll from the scheduled kickoff even if the catalog's status is stale;
        # capture_one independently verifies that FECAPA itself is live.
        # Recover real incidents for recently finished NC matches too.
        # The Worker deduplicates stable event IDs, so a 6-hour replay cannot resend delivered events.
        if os.environ.get('ZONAOK_URGENT_LIVE')=='1':
            from zonaok_live_finals import just_finished
            if status in FINISHED:
                # A missed live turn must not permanently lose a final's incident
                # archive. Recover missing/incomplete finals only inside the
                # normal workflow gate and the six-hour candidate bound.
                saved_final = (archive or {}).get("matches", {}).get("|".join(pair), {})
                goals = sum(e.get("event") == "goal" for e in saved_final.get("incidents", []))
                scores = (row.get("homeScore"), row.get("awayScore"))
                scored = all(type(x) is int and x >= 0 for x in scores)
                incomplete = (not saved_final or saved_final.get("matchStatus") != "FINAL"
                              or (scored and sum(scores) > 0 and not goals))
                if not just_finished(row,now) and not (incomplete and scored and timedelta(0)<=elapsed<=timedelta(hours=6)):
                    continue
            elif status not in LIVE and not timedelta(0)<=elapsed<=timedelta(minutes=10):continue
            elif elapsed<timedelta(0) or elapsed>timedelta(hours=6):continue
        elif not timedelta(0) <= elapsed <= timedelta(hours=6): continue
        fixture["internalId"] = ident
        output.append({"fixture": fixture, "status": row["status"]})
    return output

def official_league_id(fixture):
    if fixture.get("leagueId"): return str(fixture["leagueId"])
    return {"NACIONAL CATALANA MASCULINA": "4774", "NACIONAL CATALANA FEMENINA": "4775"}.get(norm(fixture.get("competition")), "")

async def resolve_match_url(browser, fixture):
    league = official_league_id(fixture)
    if not league: raise RuntimeError("fecapa_league_unresolved")
    known_id = str(fixture.get("matchId") or "")
    if known_id and not re.fullmatch(r"\d{4,10}", known_id):
        raise RuntimeError("fecapa_match_id_invalid")
    # Always look up the exact official row, even when its ID is already known.
    # FECAPA links can carry a required filtro parameter; constructing a bare
    # ?partido= URL may load the calendar without opening the match modal.
    page = await browser.new_page()
    try:
        await page.goto(BASE + "?" + urlencode({"filtro": LEAGUE_FILTERS[league], "liga": league, "vista": "calendar"}), wait_until="domcontentloaded", timeout=30000)
        await page.wait_for_timeout(1800)
        home, away = norm(fixture.get("home")), norm(fixture.get("away"))
        date = datetime.strptime(fixture["iso"], "%Y-%m-%d")
        urls = await page.locator("a[href*='partido=']").evaluate_all("""(anchors, wanted) => {
          const norm = s => (s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toUpperCase().replace(/\\s+/g,' ').trim();
          const dates = [wanted.dateLong, wanted.dateShort].map(norm);
          const out = new Set();
          for (const a of anchors) {
            let u;
            try { u = new URL(a.getAttribute('href') || '', location.href); } catch (_) { continue; }
            if (u.protocol !== 'https:' || !/^(www\\.)?hoqueipatins\\.fecapa\\.cat$/i.test(u.hostname) ||
                u.searchParams.get('liga') !== wanted.league || !/^\\d{4,10}$/.test(u.searchParams.get('partido') || '')) continue;
            if (wanted.matchId && u.searchParams.get('partido') !== wanted.matchId) continue;
            let n=a, rowText='';
            for (let i=0; i<8 && n; i++, n=n.parentElement) {
              const t=norm(n.innerText);
              if (dates.some(d => d && t.includes(d)) && t.includes(norm(wanted.home)) && t.includes(norm(wanted.away))) {
                rowText=t; break;
              }
            }
            if (rowText || wanted.matchId) out.add(u.href);
          }
          return [...out];
        }""", {"dateLong":date.strftime("%d/%m/%Y"),"dateShort":date.strftime("%d/%m"),"home":home,"away":away,"league":league,"matchId":known_id})
        if len(urls) != 1: raise RuntimeError("fecapa_fixture_lookup_" + ("missing" if not urls else "ambiguous"))
        u = urls[0]
        fixture["leagueId"], fixture["matchId"] = league, known_id or __import__("urllib.parse", fromlist=["parse_qs"]).parse_qs(__import__("urllib.parse", fromlist=["urlparse"]).urlparse(u).query).get("partido", [""])[0]
        fixture["actaUrl"] = u
        return u
    finally: await page.close()

# Verified on the official FECAPA calendar and live scoreboard:
# calendar rows may have no IDP or details button while the live button opens the match.
# Bind the button to a unique calendar row using the date, exact kickoff,
# competition, ordered team names and ordered official logo paths.
JS_NC_CALENDAR_PAIR = r"""wanted => {
  const N=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const logo=img=>{try {const u=new URL(img?.getAttribute('src')||'',location.href);
    const p=u.pathname.replace(/\/+/g,'/');return u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&/^\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(p)?p.toLowerCase():'';}catch(_){return '';}};
  const team=(r,side)=>{const a=r.querySelector('.sidgad-col-equipo-'+side+' a[href]');
    try {const u=new URL(a?.getAttribute('href')||'',document.baseURI);
      return u.protocol==='https:'&&/^(www\.)?hoqueipatins\.fecapa\.cat$/i.test(u.hostname)&&u.searchParams.get('liga')===wanted.league&&/^\d+$/.test(u.searchParams.get('equipo')||'')?N(a.textContent):'';}catch(_){return '';}};
  const rows=[...document.querySelectorAll('table.sidgad-calendario-table tr.sidgad-calendario-partido')].filter(r=>
    (r.querySelector('.sidgad-col-dia')?.textContent||'').trim()===wanted.date&&
    (r.querySelector('.sidgad-col-hora')?.textContent||'').trim()===wanted.time);
  const hits=rows.filter(r=>team(r,'home')===N(wanted.home)&&team(r,'away')===N(wanted.away));
  if(hits.length!==1)return {ok:false,reason:'calendar_identity_'+hits.length};
  const pair=r=>[logo(r.querySelector('.sidgad-col-logo-home img[src]')),logo(r.querySelector('.sidgad-col-logo-away img[src]'))];
  const [home,away]=pair(hits[0]);
  if(!home||!away||home===away||rows.filter(r=>{const p=pair(r);return p[0]===home&&p[1]===away}).length!==1)return {ok:false,reason:'calendar_logo_ambiguous'};
  return {ok:true,home,away};
}"""
JS_NC_OPEN_LIVE = r"""wanted => {
  const N=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const logo=img=>{try {const u=new URL(img?.getAttribute('src')||'',location.href);
    const p=u.pathname.replace(/\/+/g,'/');return u.protocol==='https:'&&u.hostname==='sidgad.cloud'&&/^\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(p)?p.toLowerCase():'';}catch(_){return '';}};
  const season=document.querySelector('#sidgad-season-selector')?.selectedOptions?.[0]?.textContent||'';
  if(!/2026\s*[/-]\s*2027/.test(season))return {ok:false,reason:'season_unverified'};
  const matches=[...document.querySelectorAll('#sidgad-seccion-partidos button.sidgad-partido-fila')].filter(b=>{
    const h=b.closest('.sidgad-liga-grupo')?.querySelector('.sidgad-liga-header-separador');
    const header=N([...h?.childNodes||[]].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' '))||N(h?.textContent).replace(/FEDERACION CATALANA DE PATINAJE$/,'').trim();
    if(header!==N(wanted.competition))return false;
    const sub=(b.querySelector('.sidgad-local .sidgad-equipo-sub')?.textContent||'').trim().match(/^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})$/);
    if(!sub||(+sub[1])!==wanted.day||(+sub[2])!==wanted.month||sub[3].padStart(2,'0')+':'+sub[4]!==wanted.time)return false;
    return logo(b.querySelector('.sidgad-local img[src]'))===wanted.homeLogo&&logo(b.querySelector('.sidgad-visitante img[src]'))===wanted.awayLogo;
  });
  if(matches.length!==1)return {ok:false,reason:'live_identity_'+matches.length};
  const b=matches[0],status=N(b.querySelector('.sidgad-estado-directo,.sidgad-status-tag')?.textContent);
  const final=/^(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)$/.test(status);
  if(!b.classList.contains('sidgad-partido-directo')&&!final)return {ok:false,reason:'live_not_started'};
  const box=b.getBoundingClientRect();
  if(!box.width||!box.height||getComputedStyle(b).visibility==='hidden')return {ok:false,reason:'live_button_hidden'};
  b.click();return {ok:true,status};
}"""

def modal_identity(text, fixture):
    lines={norm(x) for x in str(text or '').splitlines() if x.strip()}
    try:
        when=datetime.strptime(fixture['iso']+' '+fixture['time'],'%Y-%m-%d %H:%M')
        kickoff=when.strftime('%d/%m/%Y - %H:%M')
    except (ValueError,TypeError,KeyError):
        return False
    competition=norm(fixture.get('competition'))
    return (bool(competition) and any(x==competition or x.startswith(competition+' - ') for x in lines)
            and norm(kickoff) in lines and bool(norm(fixture.get('home'))) and bool(norm(fixture.get('away')))
            and norm(fixture.get('home')) in lines and norm(fixture.get('away')) in lines)

async def open_live_card(page, fixture):
    from urllib.parse import urlparse, parse_qs
    league=official_league_id(fixture)
    if league not in LEAGUE_FILTERS or COMPETITIONS.isdisjoint({norm(fixture.get('competition'))}):
        raise RuntimeError('fecapa_league_unresolved')
    expected={'NACIONAL CATALANA MASCULINA':'4774','NACIONAL CATALANA FEMENINA':'4775'}[norm(fixture['competition'])]
    if league!=expected:raise RuntimeError('fecapa_league_conflict')
    when=datetime.strptime(fixture['iso']+' '+fixture['time'],'%Y-%m-%d %H:%M')
    response=await page.goto(BASE+'?'+urlencode({'filtro':LEAGUE_FILTERS[league],'liga':league,'vista':'calendar'}),wait_until='domcontentloaded',timeout=30000)
    if response and response.status>=400:raise RuntimeError('fecapa_http_'+str(response.status))
    await page.wait_for_selector('table.sidgad-calendario-table',state='attached',timeout=25000)
    pair=await page.evaluate(JS_NC_CALENDAR_PAIR,{'league':league,'date':when.strftime('%d/%m/%Y'),'time':fixture['time'],'home':fixture['home'],'away':fixture['away']})
    if not pair.get('ok'):raise RuntimeError('fecapa_'+pair.get('reason','calendar_identity'))
    response=await page.goto(BASE,wait_until='domcontentloaded',timeout=30000)
    if response and response.status>=400:raise RuntimeError('fecapa_http_'+str(response.status))
    await page.wait_for_selector('#sidgad-seccion-partidos button.sidgad-partido-fila',state='attached',timeout=25000)
    await page.wait_for_timeout(1200)
    opened=await page.evaluate(JS_NC_OPEN_LIVE,{'competition':fixture['competition'],'day':when.day,'month':when.month,'time':fixture['time'],'homeLogo':pair['home'],'awayLogo':pair['away']})
    if not opened.get('ok'):raise RuntimeError('fecapa_'+opened.get('reason','live_identity'))
    await page.wait_for_selector('.sidgad-match-modal:visible',timeout=18000)
    modal=page.locator('.sidgad-match-modal:visible')
    # FECAPA opens the modal shell before asynchronously filling its identity.
    # Wait for the complete matching identity, never accept a wrong or partial modal.
    for _ in range(15):
        if modal_identity(await modal.inner_text(),fixture):
            break
        await page.wait_for_timeout(600)
    else:
        lines=(await modal.inner_text()).splitlines()
        print('::warning::FECAPA modal identity not verified:',json.dumps(lines[:5],ensure_ascii=False))
        raise RuntimeError('fecapa_modal_identity_conflict')
    u=urlparse(page.url);mid=parse_qs(u.query).get('partido',[''])[0]
    if u.scheme!='https' or u.hostname not in ('www.hoqueipatins.fecapa.cat','hoqueipatins.fecapa.cat') or not re.fullmatch(r'\d{4,10}',mid):
        raise RuntimeError('fecapa_modal_id_missing')
    if fixture.get('matchId') and str(fixture['matchId'])!=mid:raise RuntimeError('fecapa_modal_id_conflict')
    fixture.update(leagueId=league,matchId=mid,actaUrl=page.url)
    print('FECAPA verified live button:',league,mid,opened.get('status',''),flush=True)


async def capture_one(browser, match, *, season, started_ids):
    fixture = match["fixture"]
    page = await browser.new_page(locale="ca-ES", timezone_id="Europe/Madrid")
    original_page = page
    try:
        from playwright.async_api import TimeoutError as PlaywrightTimeoutError
        league = official_league_id(fixture)
        match_id = str(fixture.get("matchId") or "")
        if league and re.fullmatch(r"\d{4,10}", match_id):
            from urllib.parse import urlparse, parse_qs
            expected={"NACIONAL CATALANA MASCULINA":"4774","NACIONAL CATALANA FEMENINA":"4775"}.get(norm(fixture.get("competition")))
            if league!=expected:raise RuntimeError("fecapa_league_conflict")
            denied=[]
            def observe(response):
                if response.status in (401,403,429,503) and response.request.resource_type in ("document","script","xhr","fetch"):
                    denied.append(response.status)
            page.on("response",observe)
            response=await page.goto(BASE+"?"+urlencode({"partido":match_id}),wait_until="domcontentloaded",timeout=20000)
            if not response or response.status>=400:raise RuntimeError("fecapa_http_"+str(response.status if response else "unknown"))
            modal=page.locator(".sidgad-match-modal:visible")
            for _ in range(24):
                if denied:raise RuntimeError("fecapa_http_"+str(denied[0]))
                u=urlparse(page.url)
                if (u.scheme=="https" and u.hostname in ("www.hoqueipatins.fecapa.cat","hoqueipatins.fecapa.cat")
                        and parse_qs(u.query).get("partido")==[match_id] and await modal.count()==1
                        and modal_identity(await modal.inner_text(),fixture)):
                    break
                await page.wait_for_timeout(500)
            else:raise RuntimeError("fecapa_direct_idp_unverified")
            fixture.update(leagueId=league,matchId=match_id,actaUrl=BASE+"?"+urlencode({"partido":match_id}))
            print("FECAPA verified direct IDP:",league,match_id,flush=True)
        else:
            await open_live_card(page,fixture)
        modal = page.locator(".sidgad-match-modal:visible")
        labels = await modal.locator(".sidgad-modal-status:visible").all_inner_texts()
        if not any(norm(label) in LIVE | FINISHED for label in labels): return None
        incident_tab = modal.locator('[aria-controls="sidgad-ficha-incidencias"]')
        modal_text = norm(await modal.inner_text())
        if await incident_tab.count() == 1:
            # The tab's label alone is not evidence that the panel is open.
            if await incident_tab.get_attribute("aria-selected") != "true":
                await incident_tab.evaluate("(b) => b.click()")
        elif any(marker in modal_text for marker in ("INCIDENCIES","INCIDENTS","INCIDENCIAS","PLAY BY PLAY","JUGADA A JUGADA")):
            pass  # A direct summary may already contain the incidents.
        else:
            tabs = modal.locator(".sidgad-modal-tab-btn:visible")
            names = await tabs.all_inner_texts()
            indices = [i for i, name in enumerate(names)
                       if norm(name) in {"INCIDENCIES", "INCIDENTS", "INCIDENCIAS", "PLAY BY PLAY", "JUGADA A JUGADA"}]
            if len(indices) != 1:
                raise RuntimeError("fecapa_incidents_tab_unavailable")
            await tabs.nth(indices[0]).evaluate("(b) => b.click()")
        previous, stable, text = None, 0, ""
        for _ in range(12):
            text = await modal.inner_text()
            signature = text if any(marker in norm(text) for marker in
                                     ("INCIDENCIES", "INCIDENTS", "INCIDENCIAS", "PLAY BY PLAY", "JUGADA A JUGADA")) else None
            stable = stable + 1 if signature and signature == previous else 1 if signature else 0
            previous = signature
            if stable >= 3: break
            await page.wait_for_timeout(650)
        if stable < 3: raise RuntimeError("fecapa_incidents_not_stable")
        if league and re.fullmatch(r"\d{4,10}",match_id) and denied:raise RuntimeError("fecapa_http_"+str(denied[0]))
        captured = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        incidents = parse_incidents(text, fixture, season=season, observed_at=captured)
        if not incidents:
            panel = modal.locator("#sidgad-ficha-incidencias")
            panel_text = await panel.inner_text() if await panel.count() else ""
            if panel_text:
                incidents = parse_incidents("INCIDENCIES\n" + panel_text, fixture, season=season, observed_at=captured)
            diag = await modal.evaluate("""m => {
              const p=m.querySelector('#sidgad-ficha-incidencias');
              const b=m.querySelector('[aria-controls="sidgad-ficha-incidencias"]');
              const s=(p?.innerText||'').split(/\\n+/).map(x=>x.trim()).filter(Boolean);
              return {modalTextLength:(m.innerText||'').length, panelFound:!!p,
                panelClass:String(p?.className||''), panelHidden:p?!!p.hidden:null,
                panelDisplay:p?getComputedStyle(p).display:null, panelTextLength:(p?.innerText||'').length,
                panelLineCount:s.length, tabText:(b?.innerText||'').trim(),
                selected:b?.getAttribute('aria-selected'),
                timeLineCount:s.filter(x=>/^P[12]\\s+\\d{1,2}:\\d{2}$/i.test(x)).length,
                eventLineCount:s.filter(x=>/^(GOL|GOAL|TARGETA|TARJETA|FALTA DIRECTA|DIRECT FOUL|DIRECT FREE HIT|CARD|BLUE CARD|YELLOW CARD|RED CARD)\\b/i.test(x)).length,
                sample:s.filter(x=>/^P[12]\\s+\\d{1,2}:\\d{2}$/i.test(x)||/^(GOL|GOAL|TARGETA|TARJETA|FALTA DIRECTA|DIRECT FOUL|DIRECT FREE HIT|CARD|BLUE CARD|YELLOW CARD|RED CARD)\\b/i.test(x)).slice(0,20)};
            }""")
            print("FECAPA incident parser diagnostic:", json.dumps(diag, ensure_ascii=False))
        key = fixture.get("internalId") or (str(fixture.get("leagueId") or "") + "|" + str(fixture.get("matchId") or ""))
        final_labels = await modal.locator(".sidgad-modal-status:visible").all_inner_texts()
        finished = any(norm(label) in FINISHED for label in final_labels)
        labels=[norm(label) for label in final_labels]
        second=any(str(e.get("period","")).upper()=="P2" for e in incidents)
        half=second or any(re.fullmatch(r"DESCANSO?|MITJA PART|MEDIA PARTE|PERIODE 2|PERIODO 2|SEGONA PART|SEGUNDA PARTE",label) for label in labels)
        return {"fixture": fixture, "observedAt": captured, "startedNow": key in started_ids, "incidents": incidents, "teamFouls": parse_team_fouls(text), "matchStatus": "FINAL" if finished else "LIVE", **({"halfTimeConfirmed": True} if half else {}), **({"secondPartStarted": True} if second else {}), **({"finalDetectedAt": captured} if finished else {})}
    finally:
        if page is not original_page:
            await page.close()
        await original_page.close()

async def capture_selected(selected, *, season, started_ids):
    if not selected: return []
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        browser = await p.webkit.launch(headless=False)
        try:
            results=[]
            for match in selected:
                try:
                    row=await capture_one(browser,match,season=season,started_ids=started_ids)
                    if row:results.append(row)
                except Exception as exc:
                    print("::warning::Incidències "+str(match.get('fixture',{}).get('matchId'))+": "+str(exc)[:160])
                    if re.search(r"fecapa_http_(401|403|429|503)",str(exc)):
                        raise  # Respect denial; no further FECAPA requests in this block.
            return results
        finally: await browser.close()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("candidates", "capture")); parser.add_argument("--input", type=Path, required=True); parser.add_argument("--output", type=Path, required=True); parser.add_argument("--started", type=Path); parser.add_argument("--season", default="2026/2027")
    args = parser.parse_args(); data = json.loads(args.input.read_text(encoding="utf-8"))
    if args.mode == "candidates":
        idp_path = Path("zonaok-live-idp.json")
        verified_idp = json.loads(idp_path.read_text(encoding="utf-8")) if idp_path.exists() else None
        archive_path = Path("zonaok-live-incidents.json")
        archive = json.loads(archive_path.read_text(encoding="utf-8")) if archive_path.exists() else {}
        result = {"schema": "zonaok-push-live-candidates-v1", "season": args.season, "matches": candidates(data, verified_idp=verified_idp, archive=archive)}
    else:
        detection = json.loads(args.started.read_text(encoding="utf-8")) if args.started and args.started.exists() else {"events": []}
        started = {internal_match_id(args.season, e.get("fixture", {})) or (str(e.get("fixture", {}).get("leagueId") or "") + "|" + str(e.get("fixture", {}).get("matchId") or "")) for e in detection.get("events", []) if e.get("event") == "start"}
        matches = asyncio.run(capture_selected(data.get("matches", []), season=args.season, started_ids=started))
        counts = [{"matchId": m["fixture"].get("matchId") or m["fixture"].get("internalId"),
                   "incidents": len(m.get("incidents", [])),
                   "types": sorted({x.get("event", "") for x in m.get("incidents", [])})}
                  for m in matches]
        print("FECAPA incidents captured:", json.dumps(counts, ensure_ascii=False))
        result = {"schema": "zonaok-push-live-incidents-v1", "season": args.season, "matches": matches}
    args.output.write_text(json.dumps(result, ensure_ascii=False) + "\n", encoding="utf-8")

if __name__ == "__main__": main()
