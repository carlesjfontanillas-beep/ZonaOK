#!/usr/bin/env python3
"""One-shot FECAPA Agenda schedule audit; only existing fixture iso/time may change."""
import asyncio, copy, hashlib, json, os, re, sys, time
from collections import defaultdict, Counter
from datetime import datetime, timezone
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo
from pathlib import Path
from playwright.async_api import async_playwright, Error as PlaywrightError, TimeoutError as PlaywrightTimeoutError
from zonaok_fecapa_unificat import (AGENDA_URL, CANONICAL, JS_AGENDA, chromium_context,
    page_ready, next_page, load_unified, norm, check_iso, check_time, score_tuple,
    utc_now, write_compatibility, ROOT, JS_CALENDAR, verified_league_rows, clean, state_competition, fixture_team_key)
START, END = "2026-11-01", "2026-12-31"
REPORT=Path("imports/agenda-revisio-20261101-1231.json")
SCRIPT_SHA=hashlib.sha256(Path(__file__).read_bytes()).hexdigest()

def inside(r):
    return START<=str(r.get("iso",""))<=END

def identity(r):
    return tuple(norm(r.get(k)) for k in ("competition","home","away"))

def when(r):
    return (r.get("iso"),r.get("time"))

def matchid(r):
    return (clean(r.get("leagueId")),clean(r.get("matchId")))

def describe(r):
    has_result=score_tuple(r)
    result=f"{r.get('homeScore')}-{r.get('awayScore')}" if has_result else None
    return {**{k:r.get(k) for k in ("iso","time","competition","home","away","leagueId","matchId")},
            "hasResult":has_result,"result":result}

def logo_identity(r, side):
    value=clean(r.get(side+"Logo"))
    match=re.search(r"/logos_clubes/(\d+(?:_\d+)?)\.(?:png|gif)(?:[?#]|$)",value,re.I)
    return match.group(1) if match else ""

def same_team(a,b,side):
    left,right=norm(a.get(side)),norm(b.get(side))
    if left and left==right:return True
    left_logo,right_logo=logo_identity(a,side),logo_identity(b,side)
    return bool(left_logo and left_logo==right_logo)

def same_teams(a,b):
    return same_team(a,b,"home") and same_team(a,b,"away")

def same_calendar_fixture(old, official):
    # Alguns registres antics tenen la pista al camp away per una captura
    # desplaçada. Només recuperem aquests casos si local i pista coincideixen
    # exactament dins el calendari IDP de la competició.
    if same_teams(old, official):
        return True
    away=clean(old.get("away"))
    venue=clean(official.get("venue"))
    if not away or not venue or not same_team(old, official, "home"):
        return False
    venue_like=bool(re.match(
        r"^(?:PAVELL|PABELL|POLIESPORT|POLIDEPORT|PISTA|POLIESPORTIU|"
        r"POLIDEPORTIVO|PAVILLO|PAVELLON)\b", norm(away)))
    return venue_like and norm(away)==norm(venue)

def league_ids_by_competition():
    path=Path("zonaok-classificacions.json")
    if not path.exists():return {}
    try:doc=json.loads(path.read_text(encoding="utf-8"))
    except (OSError,ValueError):return {}
    result=defaultdict(set)
    for item in doc.get("competitions",{}).values():
        if not isinstance(item,dict):continue
        lid=clean(item.get("leagueId"))
        if not re.fullmatch(r"\d{4,6}",lid):continue
        for key in ("competition","category","name"):
            label=norm(item.get(key))
            if label:result[label].add(lid)
    return {key:sorted(ids,key=int) for key,ids in result.items()}

def score_compatible(a,b):
    # An empty Agenda score is not evidence against the same fixture. Conflicting
    # published scores remain a hard stop.
    sa,sb=score_tuple(a),score_tuple(b)
    return not (sa and sb) or (a["homeScore"],a["awayScore"])==(b["homeScore"],b["awayScore"])

def schedule_keys(r):
    names=(norm(r.get("home")),norm(r.get("away")))
    keys=[]
    if all(names):keys.append(("teams",*names))
    logos=(logo_identity(r,"home"),logo_identity(r,"away"))
    if all(logos):keys.append(("logos",*logos))
    return keys

def propose(old,incoming):
    # Match the entire season, then edit only fixtures whose old or new date is
    # in scope. The general Agenda has no IDP, so use an ordered team pair as
    # the stable key and the competition label only as a tie-breaker.
    old_schedule=defaultdict(list);new_schedule=defaultdict(list)
    for i,r in enumerate(old):old_schedule[(identity(r),when(r))].append(i)
    for j,r in enumerate(incoming):new_schedule[(identity(r),when(r))].append(j)
    used_old=set();used_new=set();unchanged=0
    for key,olds in old_schedule.items():
        news=new_schedule.get(key,[])
        if len(olds)==len(news)==1 and score_compatible(old[olds[0]],incoming[news[0]]):
            i,j=olds[0],news[0];used_old.add(i);used_new.add(j)
            if inside(old[i]):unchanged+=1

    new_index=defaultdict(set)
    for j,r in enumerate(incoming):
        if j in used_new:continue
        for key in schedule_keys(r):new_index[key].add(j)

    candidate_map={}
    for i,r in enumerate(old):
        if i in used_old:continue
        candidates=set()
        for key in schedule_keys(r):candidates.update(new_index.get(key,set()))
        # Prefer the same competition when teams appear in more than one
        # competition; allow a changed competition label only if unique.
        compatible={j for j in candidates if score_compatible(r,incoming[j])}
        same_comp={j for j in compatible if norm(incoming[j].get("competition"))==norm(r.get("competition"))}
        if same_comp:compatible=same_comp
        candidate_map[i]=compatible
    reverse=defaultdict(set)
    for i,candidates in candidate_map.items():
        for j in candidates:reverse[j].add(i)

    proposals=[];unresolved=[]
    for i,r in enumerate(old):
        if i in used_old:continue
        candidates=candidate_map.get(i,set())
        related=inside(r) or any(inside(incoming[j]) for j in candidates)
        if not related:continue
        if len(candidates)==1:
            j=next(iter(candidates))
            if len(reverse[j])==1:
                if when(r)==when(incoming[j]):
                    if inside(r):unchanged+=1
                else:
                    proposals.append((i,incoming[j]))
                continue
        # Include same-team matches that failed score validation so conflicts
        # are visible instead of silently looking like a missing fixture.
        team_candidates=set()
        for key in schedule_keys(r):team_candidates.update(new_index.get(key,set()))
        if len(candidates)>1 or any(len(reverse[j])>1 for j in candidates):
            reason="Més d'una correspondència possible"
            possible=[when(incoming[j]) for j in sorted(candidates)]
        elif team_candidates and not candidates:
            reason="Marcador oficial contradictori"
            possible=[when(incoming[j]) for j in sorted(team_candidates)]
        else:
            reason="No s'ha trobat una correspondència inequívoca a l'Agenda oficial"
            possible=[]
        unresolved.append((i,reason,possible))
    return proposals,unresolved,unchanged

def write(path,doc):
    path.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

async def open_agenda(page, report):
    """Retry a transient missing table on the same official URL, bounded."""
    for attempt in range(1, 4):
        try:
            res = await page.goto(AGENDA_URL, wait_until="domcontentloaded", timeout=60000)
            if res and res.status >= 400:
                raise RuntimeError(f"FECAPA HTTP {res.status}")
            await page.wait_for_selector("table", timeout=30000)
            report["agendaOpenAttempts"] = attempt
            return
        except PlaywrightTimeoutError:
            report["agendaOpenAttempts"] = attempt
            if attempt == 3:
                raise
            print(f"::warning::Agenda FECAPA: taula no disponible, intent {attempt}/3", flush=True)
            await asyncio.sleep(5 * attempt)


async def capture_legacy(ctx,report,old):
    page=await ctx.new_page()
    rows={}
    try:
        await open_agenda(page, report)
        # Explicitly select the entire season so that moved fixtures can be
        # recognized even when they cross the requested date boundaries.
        selected=False
        for select in await page.locator("select").all():
            options=await select.evaluate("s=>[...s.options].map(o=>({value:o.value,text:o.textContent}))")
            choices=[o for o in options if norm(o["text"]) in ("TOTA LA TEMPORADA","TODA LA TEMPORADA","ALL SEASON")]
            if len(choices)==1:
                await select.select_option(value=choices[0]["value"])
                report["seasonFilter"]=choices[0]["text"].strip()
                selected=True
                break
        if not selected:raise RuntimeError("No s'ha pogut verificar el selector Tota la Temporada")
        await page.wait_for_timeout(6000)
        seen=set()
        for index in range(100):
            data=await page.evaluate(JS_AGENDA)
            page_rows=data.get("rows",[])
            sig=(len(page_rows),tuple((identity(r),when(r)) for r in page_rows[:3]))
            if sig in seen:raise RuntimeError("Paginació repetida; captura no fiable")
            seen.add(sig)
            for r in page_rows:
                key=(identity(r),when(r))
                if all(key[0]) and check_iso(r.get("iso")) and check_time(r.get("time")):
                    previous=rows.get(key)
                    if previous is not None and score_tuple(previous) and score_tuple(r) and not score_compatible(previous,r):
                        raise RuntimeError("Resultats contradictoris a la captura")
                    if previous is None or (not score_tuple(previous) and score_tuple(r)):rows[key]=r
            if not await next_page(page):break
        else:raise RuntimeError("Límit de paginació assolit")
        incoming=list(rows.values())
        report["sourceRowsSeason"]=len(incoming)
        report["sourceRowsWindow"]=sum(inside(r) for r in incoming)
        report["sourcePages"]=len(seen)
        # Fail closed if FECAPA returned a partial / empty listing.
        if len(incoming)<0.80*len(old) or report["sourceRowsWindow"]<0.80*sum(inside(r) for r in old):
            raise RuntimeError("Cobertura Agenda insuficient; no es publiquen canvis")
        return incoming
    finally:
        await page.close()


CARD_SELECTOR = '#sidgad-agenda-lista a.sidgad-ag-partido'
JS_AGENDA_CARDS = r"""(period) => {
  const clean=x=>String(x??'').replace(/\s+/g,' ').trim();
  const normalized=x=>clean(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const months=[
    'gener enero january','febrer febrero february','marc marzo march',
    'abril april','maig mayo may','juny junio june','juliol julio july',
    'agost agosto august','setembre septiembre setiembre september',
    'octubre october','novembre noviembre november','desembre diciembre december'
  ].map(s=>s.split(' '));
  const names={temporada:/^(whole season|tota la temporada|toda la temporada|temporada completa|temporada)$/,
               jugados:/^(results|resultats|resultados|jugados|jugats)$/};
  const active=[...document.querySelectorAll('#sidgad-agenda-filtros button[aria-pressed="true"]')];
  const selected=active.some(btn=>names[period].test(normalized(btn.textContent)));
  const date=x=>{
    const m=normalized(x).match(/\b(\d{1,2})\s+(?:de\s+|d['’])?([a-z]+)(?:\s+del?)?\s+(20\d{2})\b/);
    if(!m)return '';
    const n=months.findIndex(names=>names.includes(m[2]));
    if(n<0)return '';
    const iso=m[3]+'-'+String(n+1).padStart(2,'0')+'-'+m[1].padStart(2,'0');
    const d=new Date(iso+'T12:00:00Z');
    return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===iso?iso:'';
  };
  const rows=[]; let current='', found=0, excludedDates=0, invalid=0;
  const logo=(card,sel)=>{
    const src=card.querySelector(sel+' img[src]')?.getAttribute('src')||'';
    try {
      const u=new URL(src,location.href);
      return u.origin==='https://sidgad.cloud'&&/^\/fecapa\/images\/logos_clubes\/\d+(?:_\d+)?\.(?:png|gif)$/i.test(u.pathname)?u.href:'';
    } catch {return '';}
  };
  for(const block of document.querySelectorAll('#sidgad-agenda-lista > *')){
    if(block.matches('h2.sidgad-ag-dia')){current=date(block.textContent);continue;}
    if(!block.matches('.sidgad-ag-bloque'))continue;
    for(const card of block.querySelectorAll('a.sidgad-ag-partido.sidgad-ag-m-hp')){
      found++;
      if(!current){invalid++;continue;}
      if(current<'2026-07-01' || (current>'2027-06-30' && current!=='2027-10-08')){excludedDates++;continue;}
      const field=cls=>clean(card.querySelector('.sidgad-ag-'+cls)?.textContent);
      const time=field('hora'), competition=field('comp'), home=field('local'), away=field('visitante');
      if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||!competition||!home||!away||normalized(home)===normalized(away)){invalid++;continue;}
      const score=field('resultado').match(/^(\d{1,3})\s*[-–:]\s*(\d{1,3})$/);
      if(period==='jugados'&&!score){invalid++;continue;}
      const gs=period==='jugados'&&score?[Number(score[1]),Number(score[2])]:[null,null];
      if(gs.some(g=>g>199)){invalid++;continue;}
      rows.push({iso:current,time,competition,home,away,venue:field('pista'),homeScore:gs[0],awayScore:gs[1],
        homeLogo:logo(card,'.sidgad-ag-local'),awayLogo:logo(card,'.sidgad-ag-visitante'),
        leagueId:'',matchId:'',actaUrl:'',status:period==='jugados'?'FINAL':''});
    }
  }
  return {rows,selected,found,invalid,excludedDates};
}"""

def combine_agenda_cards(views, old, today):
    expected=[r for r in old if clean(r.get("source")).upper() not in ("HE","WS")
              and not state_competition(r.get("competition"))
              and check_iso(r.get("iso")) and check_time(r.get("time"))]
    for period, pred in (
        ("temporada", lambda r:r["iso"]>=today and not score_tuple(r)),
        ("jugados", lambda r:r["iso"]<today and score_tuple(r))):
        view=views[period]
        if not view["selected"] or not view["rows"]:
            raise RuntimeError(f"No s'ha pogut verificar la vista FECAPA {period}")
        if view["invalid"]>0.10*view["found"]:
            raise RuntimeError(f"Massa targetes no interpretables a FECAPA {period}")
        n=sum(pred(r) for r in view["rows"])
        if n<0.80*sum(pred(r) for r in expected):
            raise RuntimeError(f"Cobertura FECAPA insuficient a {period}: {n} partits")
    rows={}
    for period in ("temporada","jugados"):
        for r in views[period]["rows"]:
            key=identity(r),when(r)
            previous=rows.get(key)
            if previous and not score_compatible(previous,r):
                raise RuntimeError("Resultats contradictoris entre targetes FECAPA")
            if previous is None or period=="jugados":
                rows[key]=r
    return list(rows.values())


def validate_agenda_json(packet, now):
    """Normalize the same HC season and two periods the public page renders."""
    if not isinstance(packet,dict) or not isinstance(packet.get("modalidades"),dict):
        raise ValueError("Format JSON d'agenda no reconegut")
    meta=packet["modalidades"].get("hp")
    partidos=packet.get("partidos")
    if (not isinstance(meta,dict) or meta.get("nombre_temp")!="2026/2027"
            or not isinstance(partidos,list) or not all(isinstance(p,dict) for p in partidos)
            or not isinstance(packet.get("clubes"),dict) or not isinstance(packet.get("pistas"),dict)):
        raise ValueError("Temporada o format d'agenda incorrectes")
    stamp=datetime.fromisoformat(packet["actualizado"]) if isinstance(packet.get("actualizado"),str) else None
    if not stamp or stamp.tzinfo is None or not -300 <= (now-stamp).total_seconds() <= 21600:
        raise ValueError("Agenda JSON sense una actualització recent")
    hc=[p for p in partidos if p.get("m")=="hp"]
    if not hc or meta.get("n")!=len(hc):
        raise ValueError("Nombre de partits JSON incomplet")
    ids=[(p.get("liga"),p.get("id")) for p in hc]
    if (any(type(liga) is not int or type(mid) is not int or liga<=0 or mid<=0 for liga,mid in ids)
            or len(set(ids))!=len(hc)):
        raise ValueError("Identificadors de partit absents o repetits")
    today=now.astimezone(ZoneInfo("Europe/Madrid")).date().isoformat()
    views={p:dict(rows=[],selected=True,found=0,invalid=0,excludedDates=0) for p in ("temporada","jugados")}
    def field(v): return " ".join(v.split()) if isinstance(v,str) else ""
    def lookup(table,key,attr):
        item=packet[table].get(str(key))
        return field(item.get(attr)) if isinstance(item,dict) else ""
    def logo(key):
        value=lookup("clubes",key,"logo")
        return value if re.fullmatch(r"https://sidgad\.cloud/fecapa/images/logos_clubes/\d+(?:_\d+)?\.(?:png|gif)",value,re.I) else ""
    ordered=sorted(hc,key=lambda p:(field(p.get("f")),field(p.get("h"))))
    for p in ordered:
        day=field(p.get("f"))
        if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}",day) or datetime.fromisoformat(day).date().isoformat()!=day:
            raise ValueError("Data incorrecta al JSON d'agenda")
        time_=field(p.get("h"))
        competition=field(p.get("fase") or p.get("comp"))
        home,away=field(p.get("l")),field(p.get("v"))
        score=p.get("r")
        valid_score=isinstance(score,list) and len(score)==2 and all(
            re.fullmatch(r"[0-9]{1,3}",str(x)) and int(x)<=199 for x in score)
        for period in ("temporada","jugados"):
            if (period=="temporada" and day<today
                    or period=="jugados" and (score is None or score==[])):
                continue
            view=views[period]
            view["found"]+=1
            if day<'2026-07-01' or (day>'2027-06-30' and day!='2027-10-08'):
                view["excludedDates"]+=1
                continue
            if (not check_time(time_) or not competition or not home or not away or norm(home)==norm(away)
                    or period=="jugados" and not valid_score):
                view["invalid"]+=1
                continue
            played=period=="jugados"
            view["rows"].append({"iso":day,"time":time_,"competition":competition,"home":home,"away":away,
                "venue":lookup("pistas",p.get("p"),"nombre"),"homeScore":int(score[0]) if played else None,
                "awayScore":int(score[1]) if played else None,"homeLogo":logo(p.get("c1")),"awayLogo":logo(p.get("c2")),
                "leagueId":"","matchId":"","actaUrl":"","status":"FINAL" if played else "",
                "agendaOfficialLeagueId":str(p["liga"]),"agendaOfficialMatchId":str(p["id"])})
    return views


def is_agenda_packet(response):
    # Observe only the response generated by ordinary navigation, never replay its URL.
    url=urlsplit(response.url)
    return (response.request.method=="GET" and url.scheme=="https" and url.netloc=="api.sidgad.com"
            and url.path.rstrip("/") in ("/fecapa/v1/hp/agenda","/fecapa/v2/ag/agenda"))

async def read_agenda_packet(packet, report, timeout):
    try:
        # Keep observing the very same navigation during the visible-card wait.
        response = await asyncio.wait_for(asyncio.shield(packet), timeout=timeout)
    except asyncio.TimeoutError:
        report["agendaJsonFallback"] = "La navegació encara no ha rebut el JSON d’agenda"
        return None
    report["agendaJsonHttp"] = response.status
    if response.status in (401, 403, 429):
        raise RuntimeError(f"FECAPA HTTP {response.status} al JSON d’agenda")
    if not response.ok:
        report["agendaJsonFallback"] = f"HTTP {response.status}"
        return None
    try:
        return await asyncio.wait_for(response.json(), timeout=8)
    except (asyncio.TimeoutError, PlaywrightError, ValueError):
        report["agendaJsonFallback"] = "Resposta JSON no llegible"
        return None


async def seasonal_json(page, report, packet):
    report["agendaStage"] = "temporada-navigation"
    result = await page.goto(AGENDA_URL+"?periodo=temporada", wait_until="domcontentloaded", timeout=60000)
    if result:
        report["agendaPageHttp"] = result.status
        if result.status >= 400:
            raise RuntimeError(f"FECAPA HTTP {result.status} a temporada")
    report["agendaStage"] = "temporada-json"
    return await read_agenda_packet(packet, report, timeout=12)


def record_agenda_read(report,views,incoming,format_):
    report["agendaFormat"]=format_
    report["agendaViews"]={p:{**{k:v for k,v in x.items() if k!="rows"},
                              "accepted":len(x["rows"])} for p,x in views.items()}
    report["sourceRowsSeason"]=len(incoming)
    report["sourceRowsWindow"]=sum(inside(r) for r in incoming)
    return incoming

RESULTS_BUTTON = re.compile(r"^(results|resultats|resultados|jugados|jugats)$",re.I)

async def open_card_view(page,period):
    response=await page.goto(AGENDA_URL+"?periodo="+period,wait_until="domcontentloaded",timeout=60000)
    if response and response.status>=400:
        raise RuntimeError(f"FECAPA HTTP {response.status} a {period}")
    await page.wait_for_selector(CARD_SELECTOR,timeout=45000)
    return await page.evaluate(JS_AGENDA_CARDS,period)

async def capture(ctx,report,old,*,prefer_json=True):
    """Use the official page's JSON if verified; otherwise read its visible cards."""
    page=await ctx.new_page()
    views={}
    today=datetime.now(ZoneInfo("Europe/Madrid")).date().isoformat()
    packet = asyncio.get_running_loop().create_future()
    dependencies = {}
    def observe(response):
        url = urlsplit(response.url)
        name = url.path.rsplit("/", 1)[-1]
        if (url.hostname == "www.server2.sidgad.es"
                and name in ("sidgad-core.js", "sidgad-agenda.js", "ca.js")):
            mime = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
            dependencies[name] = {"http": response.status,
                                  "format": "js" if "javascript" in mime else ("html" if mime == "text/html" else "other")}
        if not packet.done() and is_agenda_packet(response):
            packet.set_result(response)

    def verify_json(data):
        if data is None:
            return None
        try:
            verified = validate_agenda_json(data, datetime.now(timezone.utc))
            incoming = combine_agenda_cards(verified, old, today)
        except (ValueError, RuntimeError) as error:
            report["agendaJsonFallback"] = str(error).partition("\n")[0][:200]
            return None
        report.update(sourcePages=1, agendaNavigation="browser-json", agendaStage="validated")
        report.pop("agendaJsonFallback", None)
        return record_agenda_read(report, verified, incoming, "json")

    if prefer_json:
        page.on("response", observe)
        report["agendaDependencies"] = dependencies
    try:
        if prefer_json:
            verified = verify_json(await seasonal_json(page, report, packet))
            if verified is not None:
                return verified
        report["agendaStage"] = "temporada-cards"
        try:
            if prefer_json:
                # The public page is already open from the JSON attempt.
                await page.wait_for_selector(CARD_SELECTOR, timeout=45000)
                if packet.done() and "agendaJsonHttp" not in report:
                    verified = verify_json(await read_agenda_packet(packet, report, timeout=1))
                    if verified is not None:
                        return verified
                views["temporada"] = await page.evaluate(JS_AGENDA_CARDS, "temporada")
            else:
                views["temporada"] = await open_card_view(page, "temporada")
        except PlaywrightTimeoutError:
            if prefer_json and packet.done() and "agendaJsonHttp" not in report:
                verified = verify_json(await read_agenda_packet(packet, report, timeout=1))
                if verified is not None:
                    return verified
            denied = {name: info["http"] for name, info in dependencies.items()
                      if info["http"] in (401, 403, 429)}
            if denied:
                raise RuntimeError(f"FECAPA: recursos d’agenda denegats o limitats: {denied}") from None
            # The exact previous table selector is still supported during a rollback.
            if (await page.evaluate(JS_AGENDA))["rows"]:
                return await capture_legacy(ctx,report,old)
            raise RuntimeError("FECAPA no ha mostrat les targetes de temporada") from None
        report["sourcePages"]=1
        report["agendaNavigation"]="period-filter"
        try:
            await page.locator("#sidgad-agenda-filtros .sidgad-ag-periodos").get_by_role(
                "button",name=RESULTS_BUTTON).click(timeout=5000)
            await page.wait_for_selector(CARD_SELECTOR,timeout=5000)
            views["jugados"]=await page.evaluate(JS_AGENDA_CARDS,"jugados")
            incoming=combine_agenda_cards(views,old,today)
        except (PlaywrightTimeoutError,RuntimeError) as error:
            report["agendaNavigation"]="results-url-fallback"
            report["agendaNavigationReason"]=str(error).partition("\n")[0][:200]
            report["sourcePages"]=2
            try:
                views["jugados"]=await open_card_view(page,"jugados")
            except PlaywrightTimeoutError:
                raise RuntimeError("FECAPA no ha mostrat les targetes de jugados") from None
            incoming=combine_agenda_cards(views,old,today)
        report["agendaStage"] = "validated"
        return record_agenda_read(report,views,incoming,"cards")
    finally:
        if prefer_json:
            page.remove_listener("response", observe)
        if not packet.done():
            packet.cancel()
        await page.close()

async def calendar_check(ctx, old, proposals, unresolved, report, extra_candidates=(), *, full_audit=False, deadline=None, exact_only_indices=()):
    # Use the official competition catalogue to recover a calendar IDP even
    # when a fixture row has no reliable leagueId or matchId.
    comp_ids=league_ids_by_competition()
    report["competitionMappings"]=len(comp_ids)
    work=defaultdict(list);accepted=[];rejected=[]
    def target_leagues(row):
        mapped=comp_ids.get(norm(row.get("competition")),[])
        lid,mid=matchid(row)
        if full_audit and lid:return [lid]
        if mapped:return mapped
        return [lid] if lid else []
    for i,n in proposals:
        lids=target_leagues(old[i])
        if lids:
            for lid in lids:work[lid].append(("proposal",i,n))
        else:accepted.append((i,n,"Agenda oficial: parella d'equips inequívoca"))
    unresolved_without_league=[]
    for item in unresolved:
        i,reason,possible=item
        lids=target_leagues(old[i])
        if lids:
            for lid in lids:work[lid].append(("unresolved",i,item))
        else:unresolved_without_league.append(item)
    # Prioritza els partits sense resultat, sense IDP i amb data ja passada:
    # Agenda pot conservar la data antiga, així que cal consultar l'IDP encara
    # que la comparació d'Agenda indiqui la mateixa data.
    already_reviewed={i for i,_ in proposals}|{item[0] for item in unresolved}
    for i in extra_candidates:
        if i in already_reviewed:continue
        item=(i,"Partit sense resultat, sense IDP i amb data anterior a avui",[])
        lids=target_leagues(old[i])
        if lids:
            for lid in lids:work[lid].append(("heuristic",i,item))
        else:
            unresolved_without_league.append(item)

    resolved=set();calendar_unchanged=0
    def calendar_team_names(row):
        comp=row.get('competition')
        return tuple(fixture_team_key(row.get(side),comp) for side in ('home','away'))
    def priority(item):
        lid,items=item
        return (min(old[i]['iso'] for _,i,_ in items),int(lid)) if full_audit else ('',int(lid))

    page=await ctx.new_page()
    try:
        for lid,items in sorted(work.items(),key=priority):
            if full_audit and (report.get("calendarStop") or (deadline is not None and time.monotonic()>=deadline)):
                report.setdefault("calendarStop","time_budget")
                unresolved_without_league.extend(payload for kind,_,payload in items if kind!="proposal")
                rejected.extend((i,"Calendari oficial no comprovat",[]) for kind,i,_ in items if kind=="proposal")
                continue
            def limit(ms):
                return ms if deadline is None else max(1,min(ms,int((deadline-time.monotonic())*1000)))
            official=defaultdict(list)
            error=""
            try:
                res=await page.goto(ROOT+f"?liga={lid}&vista=calendar",wait_until="domcontentloaded",timeout=limit(35000))
                if res and res.status>=400:
                    if full_audit and res.status in (403,429):
                        report["calendarStop"]=f"HTTP {res.status}"
                    raise RuntimeError(f"HTTP {res.status}")
                await page.wait_for_selector("tr.sidgad-calendario-partido:visible",timeout=limit(18000))
                data=await page.evaluate(JS_CALENDAR,lid)
                # La vista calendar?liga=IDP és el calendari oficial de la competició.
                # verified_league_rows exigeix leagueId i matchId a cada fila; molts
                # partits reprogramats sense resultat no porten aquests atributs al DOM.
                # Per a una revisió de data/hora n'hi ha prou amb validar la fila visible,
                # els equips, la data i l'hora, i fer després una correspondència inequívoca.
                rows=[row for row in data.get("rows",[])
                      if isinstance(row,dict)
                      and clean(row.get("home")) and clean(row.get("away"))
                      and check_iso(row.get("iso")) and check_time(row.get("time"))]
                if full_audit:
                    rows=[r for r in rows if not matchid(r)[0] or matchid(r)[0]==lid]
                    if not rows:raise RuntimeError("Calendari oficial sense files verificables")
                for row in rows:official[matchid(row)].append(row)
                search_rows=[r for group in official.values() for r in group]
                by_names=defaultdict(list)
                by_id=defaultdict(list)
                if full_audit:
                    for row in search_rows:
                        by_names[calendar_team_names(row)].append(row)
                        if matchid(row)[1]:by_id[matchid(row)[1]].append(row)
                report.setdefault("leagueChecks",[]).append({
                    "leagueId":lid,"status":"official-calendar-rows",
                    "rows":len(rows),"rowsWithIDs":sum(bool(matchid(row)[1]) for row in rows),
                    "rowsWithoutIDs":sum(not bool(matchid(row)[1]) for row in rows)})
            except Exception as exc:
                error=type(exc).__name__
                report.setdefault("leagueChecks",[]).append({"leagueId":lid,"error":error})

            for kind,i,payload in items:
                old_row=old[i];old_lid,old_mid=matchid(old_row)
                if error:
                    if kind=="proposal":
                        rejected.append((i,"No s'ha pogut consultar el calendari oficial IDP",[]))
                    else:unresolved_without_league.append(payload)
                    continue
                if i in exact_only_indices:
                    # Repeated home/away pairing across rounds: exact time can confirm an unchanged fixture,
                    # but must never choose a new slot without a distinct identity.
                    old_comp=identity(old_row)[0]
                    allowed={old_comp}
                    if lid=='4808' and old_comp=='MINIFEM 2 FASE':
                        allowed.add('MINIFEM GRUP B')
                    candidates=[r for r in by_names.get(calendar_team_names(old_row),[])
                                if identity(r)[0] in allowed and when(r)==when(old_row)
                                and (not old_mid or matchid(r)[1]==old_mid)]
                elif old_mid:
                    candidates=by_id.get(old_mid,[]) if full_audit else [r for r in search_rows if matchid(r)[1]==old_mid]
                else:
                    candidates=by_names.get(calendar_team_names(old_row),[]) if full_audit else [r for r in search_rows if same_calendar_fixture(old_row,r)]
                    same_comp=[r for r in candidates if norm(r.get("competition"))==norm(old_row.get("competition"))]
                    if same_comp:candidates=same_comp
                if len(candidates)!=1:
                    slots=[when(r) for r in candidates]
                    if not full_audit and kind=="unresolved" and not candidates and not score_tuple(old_row):
                        target_tokens=set(norm(old_row.get("home")).split())
                        pool=[r for group in official.values() for r in group]
                        related=[]
                        for row in pool:
                            tokens=set(norm(row.get("home")).split())
                            overlap=len(target_tokens & tokens)
                            if overlap and overlap / max(1,min(len(target_tokens),len(tokens))) >= 0.5:
                                related.append(row)
                        report.setdefault("calendarCandidateDiagnostics",[]).append({
                            **describe(old_row),
                            "sameHomeCalendarRows":[
                                {k:r.get(k) for k in ("iso","time","home","away","venue","homeLogo","awayLogo")}
                                for r in related[:6]]})
                    if kind=="proposal":
                        rejected.append((i,"El calendari oficial IDP no dona una única correspondència",slots))
                    else:
                        unresolved_without_league.append((i,"Calendari IDP sense correspondència única",slots))
                    continue
                official_row=candidates[0]
                if not score_compatible(old_row,official_row):
                    if kind=="proposal":
                        rejected.append((i,"Marcador de l'IDP contradictori",[when(official_row)]))
                    else:
                        unresolved_without_league.append((i,"Marcador de l'IDP contradictori",[when(official_row)]))
                    continue
                if kind=="proposal":
                    n=payload
                    if when(official_row)==when(n):
                        accepted.append((i,n,"Agenda i calendari oficial IDP"))
                    else:
                        rejected.append((i,"IDP no confirma la data/hora de l'Agenda",[when(official_row)]))
                else:
                    if when(old_row)==when(official_row):
                        resolved.add(i);calendar_unchanged+=1
                        if full_audit:
                            accepted.append((i,official_row,"Calendari oficial FECAPA per IDP"))
                    else:
                        accepted.append((i,official_row,"Calendari oficial FECAPA per IDP"))
                        resolved.add(i)
    finally:
        await page.close()

    unresolved_left=[item for item in unresolved_without_league if item[0] not in resolved]
    return accepted,rejected,unresolved_left,calendar_unchanged

def apply(old, accepted):
    rows=copy.deepcopy(old); changes=[]
    for i,n,proof in accepted:
        a=old[i]; b=rows[i]
        if not (inside(a) or inside(n)):raise ValueError("outside_window")
        if when(a)==when(n):continue
        b["iso"],b["time"]=when(n)
        changes.append({**describe(a),"newIso":b["iso"],"newTime":b["time"],"proof":proof})
    # Exact per-row invariant: ONLY these two fields may change.
    if len(rows)!=len(old):raise ValueError("count_changed")
    for a,b in zip(old,rows):
        if {k:v for k,v in a.items() if k not in ("iso","time")}!={k:v for k,v in b.items() if k not in ("iso","time")}:
            raise ValueError("non_schedule_field_changed")
    before=Counter((identity(r),when(r)) for r in old)
    after=Counter((identity(r),when(r)) for r in rows)
    if any(n>max(1,before[k]) for k,n in after.items()):raise ValueError("new_duplicate")
    return rows,changes

async def main():
    report={"window":{"from":START,"to":END},"sourceUrl":AGENDA_URL,"runId":os.environ.get("GITHUB_RUN_ID"),
            "reviewScriptSha":SCRIPT_SHA,
            "startedAt":utc_now(),"status":"error","changes":[],"unresolved":[]}
    try:
        doc=load_unified(CANONICAL)
        old=doc["matches"]
        report["catalogBefore"]=len(old);report["windowBefore"]=sum(inside(r) for r in old)
        async with async_playwright() as pw:
            browser,ctx=await chromium_context(pw)
            try:
                incoming=await capture(ctx,report,old)
                proposals,unresolved,unchanged=propose(old,incoming)
                report["unchanged"]=unchanged;report["proposals"]=len(proposals)
                today=utc_now()[:10]
                extra_candidates=[i for i,row in enumerate(old)
                                  if inside(row) and str(row.get("iso",""))<today
                                  and not score_tuple(row) and not matchid(row)[1]]
                report["scorelessPastWithoutIDP"]=len(extra_candidates)
                accepted,rejected,unresolved,calendar_unchanged=await calendar_check(
                    ctx,old,proposals,unresolved,report,extra_candidates)
                unchanged+=calendar_unchanged;report["unchanged"]=unchanged
            finally:await ctx.close();await browser.close()
        # Si una data oficial proposada crearia un registre duplicat, deixa
        # aquest cas pendent en lloc de bloquejar tota la publicació.
        before_counts=Counter((identity(r),when(r)) for r in old)
        tentative=copy.deepcopy(old)
        for i,n,_proof in accepted:tentative[i]["iso"],tentative[i]["time"]=when(n)
        after_counts=Counter((identity(r),when(r)) for r in tentative)
        duplicate_keys={key for key,count in after_counts.items()
                        if count>max(1,before_counts[key])}
        kept=[]
        for i,n,proof in accepted:
            key=(identity(old[i]),when(n))
            if key in duplicate_keys:
                rejected.append((i,"La data oficial crearia un duplicat; cal revisió manual",[when(n)]))
            else:
                kept.append((i,n,proof))
        accepted=kept
        rows,changes=apply(old,accepted)
        report["unresolved"]=[{**describe(old[i]),"reason":reason,"possibleSchedules":poss}
                              for i,reason,poss in unresolved+rejected]
        report["unresolvedWithoutResult"]=[item for item in report["unresolved"] if not item["hasResult"]]
        report["unresolvedWithoutResultCount"]=len(report["unresolvedWithoutResult"])
        report["unresolvedWithResultCount"]=len(report["unresolved"])-report["unresolvedWithoutResultCount"]
        report["changes"]=changes
        report["changesWithoutResult"]=[item for item in changes if not item.get("hasResult")]
        report["catalogAfter"]=len(rows);report["windowAfter"]=sum(inside(r) for r in rows)
        report["changed"]=len(changes)
        report["dateChanged"]=sum(c["iso"]!=c["newIso"] for c in changes)
        report["timeChanged"]=sum(c["time"]!=c["newTime"] for c in changes)
        report["status"]="success" if not report["unresolved"] else "partial"
        if changes:
            doc["matches"]=rows;doc["updatedAt"]=utc_now()
            write(CANONICAL,doc);write_compatibility(doc)
        return 0
    except Exception as e:
        report["error"]=type(e).__name__+": "+str(e)
        return 1
    finally:
        report["finishedAt"]=utc_now();write(REPORT,report)
        print(json.dumps({k:v for k,v in report.items() if k not in ("changes","unresolved","leagueChecks")},ensure_ascii=False),flush=True)

if __name__=="__main__":sys.exit(asyncio.run(main()))

