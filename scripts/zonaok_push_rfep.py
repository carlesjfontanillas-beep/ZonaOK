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
LIVE_RE = re.compile(r"EN JOC|EN JUEGO|EN DIRECTE|EN DIRECTO|LIVE|PLAYING|PER[IÍ]ODE|PERIODO|DESCANS", re.I)
FINAL_RE = re.compile(r"FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME", re.I)
EXCLUDED_RE = re.compile(r"AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT", re.I)

RFEP_DIR = Path(__file__).resolve().parents[1] / "rfep"
sys.path.insert(0, str(RFEP_DIR))
from lectors import matches as rfep_matches  # noqa: E402
from lectors import acta as rfep_acta  # noqa: E402
from actes_rfep import SUMMARY_INCIDENTS, summary_incidents  # noqa: E402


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
    rows = [row for row in data["rows"] if isinstance(row, dict)]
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


def events(agenda_path: Path, live_path: Path, *, now: datetime | None = None,
           before_agenda_path: Path | None = None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(MADRID)
    _, agenda = read_rows(agenda_path, "RFEP")
    by_identity = agenda_map(agenda)
    output: list[dict] = []

    # Starts are always driven by the official published Agenda clock. RFEP
    # normally creates the official match ID only once the acta begins.
    for row in agenda:
        if row.get("scheduleConfirmed") is False or row.get("dateProvisional") or row.get("timeProvisional"):
            continue
        if not fixture_id(row) or EXCLUDED_RE.search(norm(row.get("status"))):
            continue
        try:
            kickoff = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, TypeError, ValueError):
            continue
        if not timedelta(0) <= local - kickoff <= timedelta(minutes=10):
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

    # A final score is eligible only when it is present in this fresh official
    # live capture and the fixture is still inside the delivery window.
    _, live = read_rows(live_path, "RFEP")
    for live_row in live:
        status = norm(live_row.get("status"))
        if not FINAL_RE.search(status) or EXCLUDED_RE.search(status):
            continue
        key = identity(live_row)
        row = by_identity.get(key) if key else None
        row = row or live_row
        if not fixture_id(row) or not all(type(row.get(k)) is int and row[k] >= 0 for k in ("homeScore", "awayScore")):
            continue
        try:
            kickoff = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, TypeError, ValueError):
            continue
        if not timedelta(0) <= local - kickoff <= WINDOW:
            continue
        merged = {**row, **live_row, "internalId": fixture_id(row)}
        fixture = fixture_payload(agenda_fixture(merged))
        fixture.update(homeScore=row["homeScore"], awayScore=row["awayScore"])
        output.append({"eventId": detector_id(SEASON, fixture, "finish"), "event": "finish", "source": "RFEP",
                       "observedAt": now.isoformat().replace("+00:00", "Z"), "fixture": fixture})
    return output


def candidates(agenda_path: Path, live_path: Path, *, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(MADRID)
    _, agenda = read_rows(agenda_path, "RFEP")
    by_identity = agenda_map(agenda)
    _, live = read_rows(live_path, "RFEP")
    output = []
    seen = set()
    for live_row in live:
        status = norm(live_row.get("status"))
        if not LIVE_RE.search(status) or FINAL_RE.search(status) or EXCLUDED_RE.search(status):
            continue
        match_id = str(live_row.get("matchId") or "")
        if not re.fullmatch(r"\d{4,10}", match_id):
            continue
        key = identity(live_row)
        row = by_identity.get(key) if key else None
        row = row or live_row
        league_id = str(live_row.get("leagueId") or row.get("leagueId") or "")
        if not re.fullmatch(r"\d{4,6}", league_id):
            continue
        ident = fixture_id(row)
        if not ident or ident in seen:
            continue
        try:
            kickoff = datetime.strptime(f'{row["iso"]} {row["time"]}', "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
        except (KeyError, TypeError, ValueError):
            continue
        if not timedelta(0) <= local - kickoff <= WINDOW:
            continue
        fixture = fixture_payload(agenda_fixture(row))
        # Carry the official identifiers when RFEP has now created them.
        fixture["leagueId"], fixture["matchId"] = league_id, match_id
        output.append({"fixture": fixture, "status": live_row.get("status") or "EN JOC", "source": "RFEP"})
        seen.add(ident)
    return {"schema": "zonaok-push-live-candidates-v1", "season": SEASON, "source": "RFEP", "matches": output}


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
            def observe(response):
                host = urlparse(response.url).hostname or ""
                if response.status in (401, 403, 429, 503) and (host in HOSTS or host.endswith(".sidgad.cloud") or host.endswith(".sidgad.es")):
                    denied.append({"host": host, "status": response.status})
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
                if not re.fullmatch(r"\d{4,6}", league) or not re.fullmatch(r"\d{4,10}", match):
                    continue
                target = ROOT + "?" + urlencode({"liga": league, "vista": "calendar", "partido": match})
                if urlparse(target).hostname not in HOSTS:
                    continue
                page = await context.new_page()
                denied: list[int] = []
                def observe(response):
                    if urlparse(response.url).hostname in HOSTS and response.status in (401, 403, 429, 503):
                        denied.append(response.status)
                page.on("response", observe)
                try:
                    response = await page.goto(target, wait_until="domcontentloaded", timeout=30000)
                    if not response or response.status >= 400 or urlparse(page.url).hostname not in HOSTS or denied:
                        continue
                    args = {"league": league, "match": match}
                    probe = None
                    for _ in range(24):
                        await page.wait_for_timeout(650)
                        if denied:
                            break
                        probe = await page.evaluate(rfep_acta.PROBE, args)
                        if probe and probe.get("actaScope"):
                            break
                    if denied or not probe or not probe.get("actaScope"):
                        continue
                    scope = page.locator(".sidgad-match-modal:visible")
                    tabs = [el for el in await scope.locator(".sidgad-modal-tab-btn,[role=tab],button,a").all()
                            if await el.is_visible() and re.fullmatch(r"(?:Ficha resumen|Resumen|Fitxa resum)", (await el.inner_text()).strip(), re.I)]
                    if len(tabs) != 1:
                        continue
                    await tabs[0].click(timeout=5000)
                    await page.wait_for_timeout(800)
                    summary = await page.evaluate(rfep_acta.CAPTURE, {"league": league, "mode": "summary"})
                    incidence = await page.evaluate(SUMMARY_INCIDENTS)
                    if not incidence.get("found"):
                        continue
                    # Preserve the agenda's stable internal identity even after RFEP creates its IDP.
                    fixed = dict(fixture)
                    fixed["internalId"] = fixture.get("internalId") or fixture_id(fixture)
                    team_names = [str(fixed.get("home") or ""), str(fixed.get("away") or "")]
                    events_out = summary_incidents(incidence.get("text", ""), fixed, team_names, observed_at)
                    labels = await scope.locator(".sidgad-modal-status:visible").all_inner_texts()
                    finished = any(norm(label) in {"FINAL", "FINALIZADO", "FINALITZAT", "ACABADO", "ACABAT", "FINISHED", "FULL TIME"} for label in labels)
                    matches_out.append({"source": "RFEP", "fixture": fixed, "observedAt": observed_at,
                                        "startedNow": False, "incidents": events_out,
                                        **({"matchStatus": "FINAL", "finalDetectedAt": observed_at} if finished else {})})
                finally:
                    await page.close()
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
        result = candidates(args.agenda, args.live)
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
