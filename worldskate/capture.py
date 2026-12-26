"""Experimental WS capture. Writes only staging packets, never production data."""
import argparse
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

from access_hold import require_access, check_response
from bootstrap import LEAGUES, official_url, SOURCE, asset_url
from lectors import matches, standings, players, acta
from estadistiques_ws import JS_SCORERS

HOST = "www.wse.sidgad.com"
OUT = Path("ws-staging")
SEASON = "41"

def guard(page, league):
    u = urlsplit(page.url)
    if u.scheme != "https" or u.hostname not in (HOST, "wse.sidgad.com"):
        raise ValueError("Unexpected source host")
    if parse_qs(u.query).get("liga") != [league]:
        raise ValueError("Unexpected league context")

async def stable(page, js, arg, valid, league, *, required_reads=3):
    previous = None
    result = None
    repeats = 0
    for _ in range(24):
        await page.wait_for_timeout(650)
        guard(page, league)
        result = await page.evaluate(js, arg)
        if not valid(result):
            repeats = 0
            previous = None
            continue
        signature = json.dumps(result, sort_keys=True, ensure_ascii=False)
        repeats = repeats + 1 if signature == previous else 1
        previous = signature
        if repeats >= required_reads:
            return result
    if isinstance(result, dict):
        rows = result.get("rows", [])
        diagnostic = {k: result.get(k) for k in ("examined", "invalid", "ambiguousIds", "leaguesFound", "requestedLeague", "provisional", "errors", "headers", "tableCount", "missingColumns", "rejected", "duplicates")}
        diagnostic["rowCount"] = len(rows)
        diagnostic["discarded"] = result.get("discarded", [])[:10]
        diagnostic["rowSample"] = [{k: r.get(k) for k in ("leagueId", "competition", "round", "home", "away", "matchId", "iso", "time")} for r in rows[:8]]
        diagnostic["duplicateFixtures"] = len(rows) - len({(r.get("competition"), r.get("round"), r.get("home"), r.get("away")) for r in rows})
        print("WS_DIAGNOSTIC", league, json.dumps(diagnostic, ensure_ascii=False), flush=True)
        save(league, "rejected-diagnostic", diagnostic, page.url)
    raise ValueError("Incomplete or unstable source")

def check_calendar(data, league):
    if not data.get("rows") or data.get("invalid") or data.get("ambiguousIds"):
        return False
    seen = set()
    for row in data["rows"]:
        if str(row.get("leagueId")) != league or not row.get("home") or not row.get("away"):
            return False
        key = (row.get("competition"), row.get("round"), row["home"], row["away"])
        if key in seen:
            return False
        seen.add(key)
    return True

def check_standings(data):
    groups = data.get("groups", [])
    if not groups:
        return False
    for group in groups:
        rows = group.get("rows", [])
        if not rows or len({r.get("pos") for r in rows}) != len(rows):
            return False
        for row in rows:
            standings.check_row(row)
    return True

def save(league, kind, data, page_url):
    OUT.mkdir(exist_ok=True)
    target = OUT / (league + "-" + kind + ".json")
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps({"source": SOURCE, "federation": "WS",
        "leagueId": league, "capturedAt": datetime.now(timezone.utc).isoformat(),
        "url": page_url, "staging": True, "data": data},
        ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(target)

async def reveal_match_modal(page, league, match):
    """Open the *same* official calendar fixture if the deep link did not open it.

    Never click an unscoped row or silently accept another match's report.
    """
    if not str(match).isdigit():
        raise ValueError("Invalid official match ID")
    modal = page.locator(".sidgad-match-modal:visible")
    try:
        await modal.wait_for(state="visible", timeout=6500)
    except Exception as exc:
        # Only a missing modal permits the fallback; unexpected browser errors
        # must not be masked by a speculative click.
        from playwright.async_api import TimeoutError as PlaywrightTimeout
        if not isinstance(exc, PlaywrightTimeout):
            raise
        detail = page.locator('table.sidgad-calendario-table button.sidgad-calendario-action-details[data-match-id="' + str(match) + '"]')
        if await detail.count() != 1:
            raise ValueError("No unique official calendar action for match " + str(match)) from exc
        await detail.click(timeout=6500)
        await modal.wait_for(state="visible", timeout=8000)
    guard(page, league)
    if parse_qs(urlsplit(page.url).query).get("partido") != [str(match)]:
        raise ValueError("Official modal does not match requested ID")


async def capture(context, league, kind, team=None):
    if kind == "calendar":
        view, js, arg = "calendar", matches.JS_CALENDAR, league
        valid = lambda x: check_calendar(x, league)
    elif kind == "standings":
        view, js, arg = "clasificaciones", standings.JS_EXTRACT, False
        valid = check_standings
    elif kind == "stats":
        view, js, arg = "estadisticas", JS_SCORERS, {"league": league, "season": SEASON}
        valid = lambda x: bool(x.get("rows")) and x.get("validated") is True
    elif kind == "teams":
        view, js, arg = "plantillas", players.DISCOVER, {"league": league, "season": SEASON}
        valid = lambda x: isinstance(x, list) and bool(x)
    elif kind == "roster":
        if not team or not team.isdigit():
            raise ValueError("Missing official team ID")
        view, js, arg = "plantillas", players.EXTRACT, {"league": league, "season": SEASON, "team": team}
        valid = lambda x: bool(x.get("rows")) and not any(r.get("conflictCount") for r in x["rows"])
    elif kind in ("match-probe", "match-detail"):
        if not team or not team.isdigit():
            raise ValueError("Missing official match ID")
        view, arg = "calendar", {"league": league, "match": team}
        js = r"""() => {
          const visible = [...document.querySelectorAll('.sidgad-match-modal')].filter(e => e.getBoundingClientRect().width && e.getBoundingClientRect().height && getComputedStyle(e).visibility !== 'hidden');
          if (visible.length !== 1) return {};
          const modal = visible[0];
          const text = x => (x.innerText || '').trim();
          return {ready:true, headings:[...modal.querySelectorAll('h1,h2,h3,h4,[class*=status],[class*=estado],[class*=marcador]')].map(e=>({className:String(e.className),text:text(e).slice(0,200)})).filter(e=>e.text).slice(0,40), summary:text(modal).slice(0,1800)};
        }"""
        if kind == "match-detail":
            js = "(" + js + ")"
            js = "arg => { const probe = (" + js + ")(); if (!probe.ready) return probe; const modal = [...document.querySelectorAll('.sidgad-match-modal')].find(e => e.getBoundingClientRect().width && e.getBoundingClientRect().height && getComputedStyle(e).visibility !== 'hidden'); return {...probe, fullText: modal.innerText, roster: (" + acta.CAPTURE + ")({league:arg.league,mode:'summary'}), reportButtons:[...modal.querySelectorAll('button,a')].filter(e=>/imprimir acta|print.*report|print.*match/i.test(e.innerText||e.title||'')).map(e=>({text:(e.innerText||e.title||'').trim(),className:String(e.className)}))}; }"
        def valid(x):
            if x.get("ready") is not True:
                return False
            statuses = [h for h in x.get("headings", [])
                        if "sidgad-modal-status" in h.get("className", "").split()
                        and h.get("text")]
            return len(statuses) == 1 and bool(x.get("summary"))
    else:
        raise ValueError(kind)
    require_access()
    target = official_url(league, view, **({"partido": team} if kind in ("match-probe", "match-detail") else {"filtro": team} if team else {}))
    page = await context.new_page()
    try:
        response = await page.goto(target, wait_until="domcontentloaded", timeout=30000)
        check_response(response)
        if response is None or response.status >= 400:
            raise RuntimeError("HTTP " + str(response.status if response else "unknown"))
        guard(page, league)
        if kind in ("match-probe", "match-detail"):
            await reveal_match_modal(page, league, team)
        data = await stable(page, js, arg, valid, league,
                            required_reads=1 if kind in ("match-probe", "match-detail") else 3)
        save(league, kind + ("-" + team if team else ""), data, page.url)
        return data
    finally:
        await page.close()

async def main(args):
    from playwright.async_api import async_playwright
    failures = []
    async with async_playwright() as p:
        browser = await p.webkit.launch()
        context = await browser.new_context(viewport={"width": 1360, "height": 980}, locale="en-GB" if args.kind and all(k in ("match-probe", "match-detail") for k in args.kind) else "es-ES")
        try:
            for league in args.league or LEAGUES:
                for kind in args.kind or ("calendar", "standings", "teams", "stats"):
                    try:
                        await capture(context, league, kind, args.team)
                        print(league, kind, "verified staging", flush=True)
                    except Exception as exc:
                        failures.append((league, kind, str(exc)))
                        print(league, kind, "FAILED", str(exc), flush=True)
        finally:
            await browser.close()
    return int(bool(failures))

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--league", choices=LEAGUES, action="append")
    parser.add_argument("--kind", choices=("calendar", "standings", "stats", "teams", "roster", "match-probe", "match-detail"), action="append")
    parser.add_argument("--team")
    raise SystemExit(asyncio.run(main(parser.parse_args())))

