#!/usr/bin/env python3
"""Prepare HE push events through the existing ZonaOK push Worker.

Schedule notifications use the published RFEP agenda (the official ID may be
empty until kickoff). Live incidents are read from the official RFEP acta only
after the Worker confirms that a device selected the fixture and event types.
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import re
import sys
import unicodedata
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlparse
from zoneinfo import ZoneInfo

ROOT = "https://www.hockeypatines.fep.es/"
HOSTS = {"www.hockeypatines.fep.es", "hockeypatines.fep.es"}
SEASON = "2026/2027"
MADRID = ZoneInfo("Europe/Madrid")
WINDOW = timedelta(minutes=165)
LEAD = timedelta(minutes=30)
START_RECOVERY = timedelta(minutes=30)
FINAL_RECOVERY = timedelta(minutes=30)
LIVE_RE = re.compile(r"EN JOC|EN JUEGO|EN DIRECTE|EN DIRECTO|LIVE|PLAYING|PER[IÍ]ODE|PERIODO|DESCANS", re.I)
FINAL_RE = re.compile(r"FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME", re.I)
EXCLUDED_RE = re.compile(r"AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT", re.I)

RFEP_DIR = Path(__file__).resolve().parents[1] / "rfep"
sys.path.insert(0, str(RFEP_DIR))
from lectors import matches as rfep_matches  # noqa: E402
from lectors import acta as rfep_acta  # noqa: E402
from actes_rfep import SUMMARY_INCIDENTS, summary_incidents  # noqa: E402
from access_policy import observe_failure  # noqa: E402
from auto_he_plan import ACTIVE_LEAGUES  # noqa: E402


def norm(value: object) -> str:
    raw = "".join(c for c in unicodedata.normalize("NFD", str(value or "")) if unicodedata.category(c) != "Mn")
    return " ".join(raw.upper().split())


def identity(row: dict) -> tuple[str, ...] | None:
    values = tuple(norm(row.get(key)) for key in ("iso", "time", "competition", "home", "away"))
    return values if all(values) else None


def fixture_id(row: dict) -> str:
    """Stable RFEP identity across time changes and late official ID creation."""
    season = str(row.get("season") or SEASON)
    league = str(row.get("leagueId") or "")
    round_name = norm(row.get("round"))
    values = (league, norm(row.get("competition")), round_name, norm(row.get("home")), norm(row.get("away")))
    if not all(values):
        return ""
    # Keep the stable calendar identity short enough for the Worker contract.
    digest = hashlib.sha256("\x1f".join(values).encode()).hexdigest()
    return f"rfep:{season}:{league}:{digest}"


def json_sha(value: object) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def detector_id(season: str, fixture: dict, event: str) -> str:
    internal = str(fixture.get("internalId") or "")
    if not internal:
        raise ValueError("rfep_internal_id_missing")
    if event == "scheduleChange":
        value = [season, [internal], event, fixture["previousIso"], fixture["previousTime"], fixture["iso"], fixture["time"]]
        # Match the Worker JSON construction byte-for-byte, including its spaces.
        raw = f'[{json.dumps(season)}, [{json.dumps(internal, ensure_ascii=False)}], {json.dumps(event)}, {json.dumps(fixture["previousIso"])}, {json.dumps(fixture["previousTime"])}, {json.dumps(fixture["iso"])}, {json.dumps(fixture["time"])}]'
    else:
        raw = f'[{json.dumps(season)}, [{json.dumps(internal, ensure_ascii=False)}], {json.dumps(event)}]'
    return hashlib.sha256(raw.encode()).hexdigest()


def fixture_payload(row: dict, *, source: str = "RFEP") -> dict:
    fixture = {key: row.get(key, "") for key in (
        "iso", "time", "competition", "home", "away", "leagueId", "matchId",
        "homeLogo", "awayLogo", "round", "homeTeamId", "awayTeamId", "venue",
    )}
    fixture["category"] = row.get("category") or row.get("competition") or ""
    fixture["group"] = row.get("group") or row.get("round") or ""
    fixture["source"] = source
    fixture["internalId"] = str(row.get("internalId") or fixture_id(row))
    return fixture


def read_rows(path: Path, expected_source: str) -> tuple[dict, list[dict]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or data.get("source") != expected_source or not isinstance(data.get("rows"), list):
        raise ValueError(f"{expected_source.lower()}_catalog_invalid")
    rows = [row for row in data["rows"] if isinstance(row, dict) and (expected_source != "RFEP" or str(row.get("leagueId") or "") in ACTIVE_LEAGUES)]
    return data, rows


def agenda_map(rows: list[dict]) -> dict[tuple[str, ...], dict]:
    counts = Counter(identity(row) for row in rows)
    return {identity(row): row for row in rows if identity(row) and counts[identity(row)] == 1}


def agenda_fixture(row: dict) -> dict:
    item = dict(row)
    item["internalId"] = fixture_id(item)
    return item


def gate(agenda_path: Path, now: datetime | None = None) -> tuple[bool, str]:
    now = now or datetime.now(timezone.utc)
    _, rows = read_rows(agenda_path, "RFEP")
    local = now.astimezone(MADRID)
    count = 0
    for row in rows:
        if row.get("scheduleConfirmed") is False or row.get("dateProvisional") or row.get("timeProvisional"):
            continue
        if not fixture_id(row) or EXCLUDED_RE.search(norm(row.get("status"))):
            continue
        try:
            start = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, TypeError, ValueError):
            continue
        if -LEAD <= local - start <= WINDOW:
            count += 1
    return bool(count), f"rfep_push_window:{count}"


def recent_confirmed_final(row: dict, kickoff: datetime, now: datetime) -> bool:
    if not WINDOW < now - kickoff <= timedelta(hours=6):
        return False
    for field in ("finalDetectedAt", "scoreUpdatedAt", "capturedAt"):
        try:
            observed = datetime.fromisoformat(str(row.get(field) or "").replace("Z", "+00:00"))
        except ValueError:
            continue
        if observed.tzinfo and kickoff <= observed <= now:
            return now - observed <= FINAL_RECOVERY
    return False


def events(agenda_path: Path, live_path: Path, *, now: datetime | None = None,
           before_agenda_path: Path | None = None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(MADRID)
    _, agenda = read_rows(agenda_path, "RFEP")
    by_identity = agenda_map(agenda)
    _, live = read_rows(live_path, "RFEP")
    finished = {identity(row) for row in live if FINAL_RE.search(norm(row.get("status")))}
    output: list[dict] = []

    # Starts are always driven by the official published Agenda clock. RFEP
    # normally creates the official match ID only once the acta begins.
    for row in agenda:
        if row.get("scheduleConfirmed") is False or row.get("dateProvisional") or row.get("timeProvisional"):
            continue
        status = norm(row.get("status"))
        if not fixture_id(row) or EXCLUDED_RE.search(status) or FINAL_RE.search(status) or identity(row) in finished:
            continue
        try:
            kickoff = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, TypeError, ValueError):
            continue
        if not timedelta(0) <= local - kickoff <= START_RECOVERY:
            continue
        fixture = fixture_payload(agenda_fixture(row))
        output.append({"eventId": detector_id(SEASON, fixture, "start"), "event": "start", "source": "RFEP",
                       "observedAt": now.isoformat().replace("+00:00", "Z"), "fixture": fixture, "startSource": "Agenda"})

    # Schedule changes are matched by the stable internal fixture identity.
    if before_agenda_path and before_agenda_path.exists():
        _, before = read_rows(before_agenda_path, "RFEP")
        old_by_id: dict[str, list[dict]] = {}
        for row in before:
            ident = fixture_id(row)
            if ident:
                old_by_id.setdefault(ident, []).append(row)
        for row in agenda:
            ident = fixture_id(row)
            old = old_by_id.get(ident, [])
            if not ident or len(old) != 1 or (old[0].get("iso"), old[0].get("time")) == (row.get("iso"), row.get("time")):
                continue
            if EXCLUDED_RE.search(norm(row.get("status"))):
                continue
            try:
                kickoff = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
                datetime.strptime(f'{old[0]["iso"]} {old[0]["time"]}', "%Y-%m-%d %H:%M")
            except (KeyError, TypeError, ValueError):
                continue
            if kickoff <= local:
                continue
            fixture = fixture_payload(agenda_fixture(row))
            fixture.update(previousIso=old[0]["iso"], previousTime=old[0]["time"])
            output.append({"eventId": detector_id(SEASON, fixture, "scheduleChange"), "event": "scheduleChange", "source": "RFEP",
                           "observedAt": now.isoformat().replace("+00:00", "Z"), "fixture": fixture})

    # A delayed official final remains eligible while its confirmation is recent.
    for live_row in live:
        status = norm(live_row.get("status"))
        if not FINAL_RE.search(status) or EXCLUDED_RE.search(status):
            continue
        key = identity(live_row)
        row = by_identity.get(key) if key else None
        row = row or live_row
        if not fixture_id(row) or not all(type(live_row.get(k)) is int and live_row[k] >= 0 for k in ("homeScore", "awayScore")):
            continue
        try:
            kickoff = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, TypeError, ValueError):
            continue
        if not (timedelta(0) <= local - kickoff <= WINDOW or recent_confirmed_final(live_row, kickoff, now)):
            continue
        merged = {**row, **live_row, "internalId": fixture_id(row)}
        fixture = fixture_payload(agenda_fixture(merged))
        fixture.update(homeScore=live_row["homeScore"], awayScore=live_row["awayScore"])
        output.append({"eventId": detector_id(SEASON, fixture, "finish"), "event": "finish", "source": "RFEP",
                       "observedAt": now.isoformat().replace("+00:00", "Z"), "fixture": fixture})
    return output


# Explicit official match URL supplied by the user; exact fixture only.
# Expire automatically outside its match window. No inference from score/name alone.
CONFIRMED_MATCH_IDS = {
    ("2026-12-05", "13:00", "OK LIGA IBERDROLA", "GENERALI HC PALAU", "MARTINELIA MANLLEU"): ("3569", "34659"),
}


def candidates(agenda_path: Path, live_path: Path, *, now: datetime | None = None, archive: bool = False) -> dict:
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(MADRID)
    _, agenda = read_rows(agenda_path, "RFEP")
    by_identity = agenda_map(agenda)
    _, live = read_rows(live_path, "RFEP")
    output = []
    seen = set()
    def add(row, league_id, match_id, status):
        if not re.fullmatch(r"\d{4,6}", league_id) or (not re.fullmatch(r"\d{4,10}", match_id) and not (archive and not match_id)):
            return
        ident = fixture_id({**row, "leagueId": league_id})
        if not ident or ident in seen:
            return
        try:
            kickoff = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, TypeError, ValueError):
            return
        if not timedelta(0) <= local - kickoff <= WINDOW:
            return
        fixture = fixture_payload(agenda_fixture({**row, "leagueId": league_id}))
        fixture["matchId"] = match_id
        output.append({"fixture": fixture, "status": status, "source": "RFEP"})
        seen.add(ident)
    def logo_key(value):
        return urlparse(str(value or "")).path.lower()
    def exact_logo_pair(left,right):
        return all(logo_key(left.get(k)) and logo_key(left.get(k))==logo_key(right.get(k)) for k in ("homeLogo","awayLogo"))
    for live_row in live:
        status = norm(live_row.get("status"))
        if EXCLUDED_RE.search(status) or not (LIVE_RE.search(status) or (archive and FINAL_RE.search(status))):
            continue
        if not archive and FINAL_RE.search(status):
            continue
        key = identity(live_row)
        row = by_identity.get(key) if key else None
        if not row:
            matches=[r for r in agenda if all(norm(r.get(k))==norm(live_row.get(k)) for k in ("iso","time","competition")) and exact_logo_pair(r,live_row)]
            if len(matches)==1:
                row=matches[0]
        row = row or live_row
        league_id = str(live_row.get("leagueId") or row.get("leagueId") or "")
        if row.get("leagueId") and str(row["leagueId"]) != league_id:
            continue
        match_id = str(live_row.get("matchId") or row.get("matchId") or "")
        confirmed=CONFIRMED_MATCH_IDS.get(identity(row))
        if archive and confirmed and league_id==confirmed[0] and not match_id:
            match_id=confirmed[1]
        if live_row.get("matchId") and row.get("matchId") and str(live_row["matchId"]) != str(row["matchId"]):
            continue
        add(row, league_id, match_id, live_row.get("status") or "EN JOC")
    if archive:
        # HC-style independent archive: official IDs already known in Agenda
        # may be checked even when the sidebar omits the match or its ID.
        # capture_incidents validates the actual modal and status before publish.
        for key,row in by_identity.items():
            if row.get("scheduleConfirmed") is False or row.get("dateProvisional") or row.get("timeProvisional") or EXCLUDED_RE.search(norm(row.get("status"))):
                continue
            league_id,match_id=str(row.get("leagueId") or ""),str(row.get("matchId") or "")
            confirmed=CONFIRMED_MATCH_IDS.get(key)
            if confirmed and league_id==confirmed[0] and not match_id:
                match_id=confirmed[1]
            if match_id:
                add(row,league_id,match_id,row.get("status") or "")
    return {"schema": "zonaok-push-live-candidates-v1", "season": SEASON, "source": "RFEP", "matches": output}


def modal_header(text):
    return re.split(r"FICHA RESUMEN|ESTAD[IÍ]STICAS DEL PARTIDO|INCIDENCIAS", text, maxsplit=1, flags=re.I)[0]


def modal_kickoff_verified(text, fixture):
    """Match the exact date and kickoff, including separately rendered lines."""
    try:
        date=datetime.strptime(fixture["iso"],"%Y-%m-%d").strftime("%d/%m/%Y")
        clock=fixture["time"]
        if not re.fullmatch(r"\d{2}:\d{2}",clock):return False
    except (ValueError,TypeError,KeyError):
        return False
    header=modal_header(text)
    return bool(re.search(r"(?<!\d)"+re.escape(date)+r"(?!\d)",header)
                and re.search(r"(?<!\d)"+re.escape(clock)+r"(?!\d)",header))


def modal_snapshot_diagnostic(text, fixture):
    """Read official header and distinguish validation failures without guessing."""
    header=modal_header(text)
    lines=[norm(v) for v in header.splitlines() if v.strip()]
    if not all(norm(fixture.get(side)) in lines for side in ("home","away")):
        return None,"header_teams"
    if not modal_kickoff_verified(text,fixture):
        return None,"header_kickoff"
    scores=re.findall(r"(?m)^[ \t]*(\d{1,3})\s*[-–−]\s*(\d{1,3})[ \t]*$",header)
    scores={(int(a),int(b)) for a,b in scores}
    if len(scores)!=1:return None,"header_score"
    status=next((v for v in lines if FINAL_RE.fullmatch(v)), "") or next((v for v in lines if LIVE_RE.fullmatch(v) or re.fullmatch(r"PERIODO\s+\d+|PERIODE\s+\d+|DESCANSO|DESCANS|MEDIA PARTE|MITJA PART",v)), "")
    if not status:return None,"header_status"
    home,away=next(iter(scores))
    return {"homeScore":home,"awayScore":away,"matchStatus":"FINAL" if FINAL_RE.fullmatch(status) else "EN JOC"},None


def modal_snapshot(text: str, fixture: dict) -> dict | None:
    return modal_snapshot_diagnostic(text,fixture)[0]


def official_team_fouls(text: str, events: list[dict], fixture: dict) -> dict:
    lines=[norm(v) for v in text.splitlines() if v.strip()]
    values=[(int(lines[i-1]),int(lines[i+1])) for i,v in enumerate(lines) if v=="FALTAS" and 0<i<len(lines)-1 and lines[i-1].isdigit() and lines[i+1].isdigit()]
    if len(set(values))==1:
        return {"home":values[0][0],"away":values[0][1]}
    result={}
    for side in ("home","away"):
        counts=[int(v) for e in events if e.get("event")=="foul" and norm(e.get("team"))==norm(fixture.get(side)) for v in e.get("details",[]) if re.fullmatch(r"\d{1,3}",str(v))]
        if counts:result[side]=max(counts)
    return result


def read_live_rows(path: Path) -> list[dict]:
    doc = json.loads(path.read_text(encoding="utf-8"))
    if doc.get("source") != "RFEP" or not isinstance(doc.get("rows"), list):
        raise ValueError("rfep_live_capture_invalid")
    return [row for row in doc["rows"] if isinstance(row, dict)]


async def capture_live(output: Path) -> None:
    from playwright.async_api import async_playwright

    denied: list[dict] = []
    async with async_playwright() as pw:
        browser = await pw.webkit.launch(headless=True)
        try:
            context = await browser.new_context(locale="es-ES", timezone_id="Europe/Madrid", viewport={"width": 1360, "height": 980})
            page = await context.new_page()
            ancillary = []
            def observe(response):
                result=observe_failure(response,denied,ancillary)
                if result and result[0]=="ancillary":
                    print("RFEP static resource unavailable:",json.dumps(result[1]),flush=True)
            page.on("response", observe)
            result = await page.goto(ROOT, wait_until="domcontentloaded", timeout=30000)
            if not result or result.status >= 400 or urlparse(page.url).hostname not in HOSTS:
                raise RuntimeError("rfep_live_page_unavailable")
            previous = None
            direct = None
            for _ in range(24):
                await page.wait_for_timeout(650)
                if denied:
                    raise RuntimeError("rfep_live_access_limited")
                direct = await page.evaluate(rfep_matches.JS_DIRECTE, "")
                if direct and direct.get("rows") and direct.get("seasonText"):
                    signature = json.dumps(direct, sort_keys=True, ensure_ascii=False)
                    if signature == previous:
                        break
                    previous = signature
            if denied:
                raise RuntimeError("rfep_live_access_limited")
            if not direct or not re.search(r"2026\s*[/-]\s*2027", str(direct.get("seasonText") or "")) or not isinstance(direct.get("rows"), list):
                raise RuntimeError("rfep_live_data_unverified")
            output.write_text(json.dumps({"source": "RFEP", "capturedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"), "rows": direct["rows"]}, ensure_ascii=False) + "\n", encoding="utf-8")
        finally:
            await browser.close()


# Same public-page navigation pattern as HC: select a unique visible match
# using the official competition, kickoff and pair of club crests, then click.
JS_OPEN_RFEP_CARD = r"""wanted => {
  const N=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
  const logo=v=>{try{const u=new URL(v||'',location.href);return /^\/(?:rfep|fep)\/images\/logos_clubes\/[a-z0-9_-]+\.(?:png|gif)$/i.test(u.pathname)?u.pathname.toLowerCase():'';}catch(_){return '';}};
  const season=document.querySelector('#sidgad-season-selector')?.selectedOptions?.[0]?.textContent||'';
  if(!/2026\s*[/-]\s*2027/.test(season))return {ok:false,reason:'season_unverified'};
  const matches=[...document.querySelectorAll('#sidgad-seccion-partidos .sidgad-partido-fila')].filter(b=>{
    const h=b.closest('.sidgad-liga-grupo')?.querySelector('.sidgad-liga-header-separador');
    const header=N([...h?.childNodes||[]].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' '))||N(h?.textContent);
    if(header!==N(wanted.competition))return false;
    const sub=(b.querySelector('.sidgad-local .sidgad-equipo-sub')?.textContent||'').trim().match(/^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})$/);
    if(!sub||+sub[1]!==wanted.day||+sub[2]!==wanted.month||sub[3].padStart(2,'0')+':'+sub[4]!==wanted.time)return false;
    const sides=[['.sidgad-local','home'],['.sidgad-visitante','away']];
    return sides.every(([sel,key])=>{
      const side=b.querySelector(sel);
      const a=logo(side?.querySelector('img[src]')?.getAttribute('src')),w=logo(wanted[key+'Logo']);
      return a&&w?a===w:N(side?.querySelector('.sidgad-equipo-nombre')?.textContent)===N(wanted[key]);
    });
  });
  if(matches.length!==1)return {ok:false,reason:'card_identity_'+matches.length};
  const b=matches[0],status=N(b.querySelector('.sidgad-estado-directo')?.textContent||b.querySelector('.sidgad-status-tag')?.textContent);
  if(!/FINAL|PERIODO|PERIODE|DESCANS|EN JOC|EN JUEGO|EN DIRECTO|LIVE/.test(status)&&!b.classList.contains('sidgad-partido-directo'))return {ok:false,reason:'not_started'};
  if(!b.getClientRects().length)return {ok:false,reason:'hidden_card'};
  b.click();return {ok:true,status};
}"""


async def open_rfep_card(page,fixture,denied,*,reuse_verified_live_page=False):
    from urllib.parse import parse_qs
    from playwright.async_api import TimeoutError as BrowserTimeout
    when=datetime.strptime(fixture["iso"]+" "+fixture["time"],"%Y-%m-%d %H:%M")
    if denied:
        raise RuntimeError("rfep_page_unavailable")
    if reuse_verified_live_page:
        if urlparse(page.url).hostname not in HOSTS:
            raise RuntimeError("rfep_page_unavailable")
    else:
        response=await page.goto(ROOT,wait_until="domcontentloaded",timeout=30000)
        if not response or response.status>=400 or denied or urlparse(page.url).hostname not in HOSTS:
            raise RuntimeError("rfep_page_unavailable")
    try:
        await page.wait_for_selector("#sidgad-seccion-partidos .sidgad-partido-fila",state="attached",timeout=18000)
    except BrowserTimeout:
        print("RFEP official match list unavailable",flush=True)
        return None
    # A card can appear before the season selector has populated. Wait on
    # the existing public page, never relax the identity or access checks.
    for _ in range(12):
        if denied:raise RuntimeError("rfep_incidents_access_limited")
        opened=await page.evaluate(JS_OPEN_RFEP_CARD,{**fixture,"day":when.day,"month":when.month})
        if opened.get("ok") or opened.get("reason")!="season_unverified":break
        await page.wait_for_timeout(650)
    if not opened.get("ok"):
        print("RFEP official card:",opened.get("reason"),flush=True)
        return None
    scope=page.locator(".sidgad-match-modal:visible")
    for _ in range(24):
        if denied:raise RuntimeError("rfep_incidents_access_limited")
        if await scope.count()==1:
            snap=modal_snapshot(await scope.inner_text(),fixture)
            u=urlparse(page.url);mid=parse_qs(u.query).get("partido",[""])[0]
            if snap and u.scheme=="https" and u.hostname in HOSTS and re.fullmatch(r"\d{4,10}",mid):
                if fixture.get("matchId") and str(fixture["matchId"])!=mid:
                    raise RuntimeError("rfep_modal_id_conflict")
                fixture["matchId"]=mid
                print("RFEP verified official card:",fixture["leagueId"],mid,snap["matchStatus"],flush=True)
                return scope
        await page.wait_for_timeout(650)
    print("RFEP modal identity or official ID not verified",flush=True)
    return None


async def capture_incidents(selection_path: Path, output: Path) -> None:
    from playwright.async_api import async_playwright

    selection = json.loads(selection_path.read_text(encoding="utf-8"))
    if selection.get("schema") != "zonaok-push-live-selection-v1" or selection.get("season") != SEASON or not isinstance(selection.get("matches"), list):
        raise ValueError("rfep_selection_invalid")
    observed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    matches_out = []
    async with async_playwright() as pw:
        browser = await pw.webkit.launch(headless=True)
        try:
            context = await browser.new_context(locale="es-ES", timezone_id="Europe/Madrid", viewport={"width": 1360, "height": 980})
            for item in selection["matches"]:
                fixture = item.get("fixture") if isinstance(item, dict) else None
                if not isinstance(fixture, dict):
                    continue
                league, match = str(fixture.get("leagueId") or ""), str(fixture.get("matchId") or "")
                if not re.fullmatch(r"\d{4,6}", league) or (match and not re.fullmatch(r"\d{4,10}", match)):
                    continue
                fixture=dict(fixture)
                page = await context.new_page()
                denied: list[dict] = []
                ancillary = []
                def observe(response):
                    result=observe_failure(response,denied,ancillary)
                    if result and result[0]=="ancillary":
                        print("RFEP static resource unavailable:",json.dumps(result[1]),flush=True)
                page.on("response", observe)
                try:
                    scope=await open_rfep_card(page,fixture,denied)
                    if scope is None:
                        continue
                    match=fixture["matchId"]
                    # Prefer the actual RFEP tab control over generic nested elements.
                    tabs = [el for el in await scope.locator(".sidgad-modal-tab-btn").all()
                            if await el.is_visible() and re.fullmatch(r"(?:Ficha resumen|Resumen|Fitxa resum)", (await el.inner_text()).strip(), re.I)]
                    if len(tabs) != 1:
                        print(f"RFEP {league}/{match}: summary tab count={len(tabs)}",flush=True)
                        continue
                    await tabs[0].click(timeout=5000)
                    incidence=None
                    for _ in range(16):
                        if denied:raise RuntimeError("rfep_incidents_access_limited")
                        incidence=await page.evaluate(SUMMARY_INCIDENTS)
                        if incidence.get("found"):break
                        await page.wait_for_timeout(650)
                    modal_text=await scope.inner_text()
                    snapshot=modal_snapshot(modal_text,fixture)
                    if not snapshot:
                        print(f"RFEP {league}/{match}: modal identity/status/score unverified",flush=True)
                        continue
                    if not incidence or not incidence.get("found"):
                        print(f"RFEP {league}/{match}: incidents panel unverified",flush=True)
                        continue
                    # Preserve the agenda's stable internal identity even after RFEP creates its IDP.
                    fixed = dict(fixture)
                    fixed["internalId"] = fixture.get("internalId") or fixture_id(fixture)
                    team_names = [str(fixed.get("home") or ""), str(fixed.get("away") or "")]
                    if denied:
                        raise RuntimeError("rfep_incidents_access_limited")
                    observed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
                    events_out = summary_incidents(incidence.get("text", ""), fixed, team_names, observed_at)
                    finished = snapshot["matchStatus"]=="FINAL"
                    fouls=official_team_fouls(modal_text,events_out,fixed)
                    matches_out.append({"source": "RFEP", "fixture": fixed, "observedAt": observed_at,
                                        "startedNow": False, "incidents": events_out, **snapshot,
                                        "teamFouls":fouls,
                                        **({"finalDetectedAt": observed_at} if finished else {})})
                    print(f"RFEP {league}/{match}: {len(events_out)} incidents, {snapshot['homeScore']}-{snapshot['awayScore']}, fouls={fouls}, {snapshot['matchStatus']}",flush=True)
                finally:
                    await page.close()
                    if denied:
                        raise RuntimeError("rfep_incidents_access_limited")
        finally:
            await browser.close()
    output.write_text(json.dumps({"schema": "zonaok-push-live-incidents-v1", "season": SEASON, "matches": matches_out}, ensure_ascii=False) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("gate")
    p.add_argument("--agenda", type=Path, default=Path("esp/agenda.json"))
    p = sub.add_parser("events")
    p.add_argument("--agenda", type=Path, default=Path("esp/agenda.json"))
    p.add_argument("--live", type=Path, required=True)
    p.add_argument("--before-agenda", type=Path)
    p.add_argument("--output", type=Path, required=True)
    p = sub.add_parser("candidates")
    p.add_argument("--archive", action="store_true")
    p.add_argument("--agenda", type=Path, default=Path("esp/agenda.json"))
    p.add_argument("--live", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    p = sub.add_parser("capture-live")
    p.add_argument("--output", type=Path, required=True)
    p = sub.add_parser("capture-incidents")
    p.add_argument("--selection", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "gate":
        run, reason = gate(args.agenda)
        print(f"run={str(run).lower()}\nreason={reason}")
        if os_path := os.environ.get("GITHUB_OUTPUT"):
            with open(os_path, "a", encoding="utf-8") as stream:
                stream.write(f"run={str(run).lower()}\nreason={reason}\n")
        return 0
    if args.command == "events":
        result = {"schema": "zonaok-push-event-batch-v1", "season": SEASON,
                  "events": events(args.agenda, args.live, before_agenda_path=args.before_agenda)}
        args.output.write_text(json.dumps(result, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Esdeveniments RFEP: {len(result['events'])}")
        return 0
    if args.command == "candidates":
        result = candidates(args.agenda, args.live, archive=args.archive)
        args.output.write_text(json.dumps(result, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Candidats RFEP: {len(result['matches'])}")
        return 0
    if args.command == "capture-live":
        asyncio.run(capture_live(args.output))
        print(f"Captura RFEP: {len(read_live_rows(args.output))} partits")
        return 0
    if args.command == "capture-incidents":
        asyncio.run(capture_incidents(args.selection, args.output))
        print(f"Actes RFEP llegides: {len(json.loads(args.output.read_text(encoding='utf-8'))['matches'])}")
        return 0
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
