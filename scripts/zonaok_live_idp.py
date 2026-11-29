#!/usr/bin/env python3
"""Publicar IDP de Nacional Catalana verificats al calendari oficial.
Fitxer independent: mai altera marcadors, actes ni enviament de push.
A source update also kicks the normal real-notification recovery workflow.
"""
import argparse
import asyncio
import json
import re
from collections import Counter
from datetime import datetime, timezone, timedelta
from pathlib import Path
from zonaok_push_live_incidents import candidates, official_league_id, open_live_card
from zonaok_fecapa_unificat import JS_CALENDAR, page_ready, norm, ROOT

SCHEMA = "zonaok-live-idp-v1"
SEASON = "2026/2027"
FIELDS = ("iso", "time", "competition", "home", "away")
LEAGUES = {"NACIONAL CATALANA MASCULINA": "4774", "NACIONAL CATALANA FEMENINA": "4775"}
LEAGUE_FILTERS = {"4774": "12477", "4775": "11291"}

def identity(row):
    return tuple(norm(row.get(k)) for k in FIELDS)

CLUB_ALIASES = {
    "UEHB": "UEH BARBERA", "UEH BARBERA": "UEH BARBERA",
    "HCA": "LLEIDANET ALPICAT", "HC ALPICAT": "LLEIDANET ALPICAT",
    "HOQUEI CLUB ALPICAT": "LLEIDANET ALPICAT", "LLEIDANET ALPICAT": "LLEIDANET ALPICAT",
    "CHJA": "CH JUNEDA", "CH JUNEDA": "CH JUNEDA",
    "ADM": "CE ARENYS DE MUNT", "CE ARENYS DE MUNT": "CE ARENYS DE MUNT",
    "CHO": "CH OLOT", "CH OLOT": "CH OLOT",
    "PAL": "GENERALI HC PALAU", "HC PALAU": "GENERALI HC PALAU",
    "CPT": "CLUB PATI TORRELLES", "CLUB PATI TORRELLES": "CLUB PATI TORRELLES",
    "CPV": "CLUB PATI VOLTREGA", "CLUB PATI VOLTREGA": "CLUB PATI VOLTREGA",
}

def club_key(value):
    key = norm(value)
    for suffix in (" LLEIDANET", " SOLARTRADEX", " GENERALI"):
        key = key.replace(suffix, "")
    return CLUB_ALIASES.get(key, key)

def resolve(fixture, calendar):
    league = LEAGUES.get(norm(fixture.get("competition")))
    if not league or (fixture.get("leagueId") and str(fixture["leagueId"]) != league):
        return None
    # Date and ordered home/away pair identify the fixture. Time may differ
    # between the agenda and the official live calendar. IDs only come from FECAPA.
    matches = [r for r in calendar if str(r.get("leagueId")) == league
               and re.fullmatch(r"\d{4,10}", str(r.get("matchId") or ""))
               and norm(r.get("iso")) == norm(fixture.get("iso"))
               and club_key(r.get("home")) == club_key(fixture.get("home"))
               and club_key(r.get("away")) == club_key(fixture.get("away"))]
    if len(matches) != 1:
        return None
    mid = str(matches[0]["matchId"])
    if fixture.get("matchId") and str(fixture["matchId"]) != mid:
        return None
    official_url = str(matches[0].get("actaUrl") or "")
    if not (official_url.startswith(ROOT) and ("liga=" + league) in official_url and ("partido=" + mid) in official_url):
        official_url = ROOT + "?filtro=" + LEAGUE_FILTERS[league] + "&liga=" + league + "&vista=calendar&partido=" + mid
    return {**{k: fixture[k] for k in FIELDS}, "leagueId": league, "matchId": mid,
            "actaUrl": official_url}

def document(rows):
    return {"schema": SCHEMA, "season": SEASON, "rows": rows}

def merge(old, new):
    if old.get("schema") != SCHEMA or new.get("schema") != SCHEMA or old.get("season") != SEASON or new.get("season") != SEASON:
        raise ValueError("IDP schema/season mismatch")
    by_key = {identity(r): r for r in old["rows"]}
    ids = {(str(r["leagueId"]), str(r["matchId"])): k for k, r in by_key.items()}
    for row in new["rows"]:
        key = identity(row)
        pair = (str(row["leagueId"]), str(row["matchId"]))
        prior = by_key.get(key)
        if prior and (str(prior["leagueId"]), str(prior["matchId"])) != pair:
            print("::warning::IDP conflict, preserved previous verified identity:", key)
            continue
        if pair in ids and ids[pair] != key:
            print("::warning::IDP already assigned to another fixture:", pair)
            continue
        by_key[key] = row
        ids[pair] = key
    return document(sorted(by_key.values(), key=identity))

def verified_saved_url(row):
    # The official live button can expose a direct ?partido= URL without
    # liga. Accept it only for a saved, verified fixture and exact match ID.
    from urllib.parse import urlparse, parse_qs
    try:
        u=urlparse(row.get("actaUrl") or "")
        q=parse_qs(u.query)
        return (u.scheme=="https" and u.hostname in ("www.hoqueipatins.fecapa.cat","hoqueipatins.fecapa.cat")
                and q.get("partido")==[str(row.get("matchId"))]
                and ("liga" not in q or q["liga"]==[str(row.get("leagueId"))]))
    except (ValueError,TypeError):
        return False

def pending_candidates(catalog, saved, *, now=None, lookahead=0):
    """Select due NC matches lacking a verified ID; lookahead is only for warming the runner."""
    now = now or datetime.now(timezone.utc)
    if saved.get("schema") != SCHEMA or saved.get("season") != SEASON:
        raise ValueError("IDP schema/season mismatch")
    known = {identity(r) for r in saved["rows"]
             if LEAGUES.get(norm(r.get("competition"))) == str(r.get("leagueId"))
             and re.fullmatch(r"\d{4,10}", str(r.get("matchId") or ""))
             and verified_saved_url(r)}
    selected = candidates(catalog, now=now)
    if lookahead:
        selected += candidates(catalog, now=now + timedelta(minutes=lookahead))
    unique = {}
    for match in selected:
        f = match["fixture"]
        k = identity(f)
        if k in known:
            continue
        if LEAGUES.get(norm(f.get("competition"))) == str(f.get("leagueId")) and re.fullmatch(r"\d{4,10}", str(f.get("matchId") or "")):
            continue
        unique[k] = match
    return {"schema": "zonaok-push-live-candidates-v1", "season": SEASON, "matches": list(unique.values())}

async def collect(selected):
    if not selected:
        return []
    from playwright.async_api import async_playwright
    out = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=False, args=["--no-sandbox"])
        try:
            for league in ("4774", "4775"):
                fixtures = [m["fixture"] for m in selected if official_league_id(m["fixture"]) == league]
                if not fixtures:
                    continue
                page = await browser.new_page()
                try:
                    response = await page.goto(ROOT + "?filtro=" + LEAGUE_FILTERS[league] + "&liga=" + league + "&vista=calendar", wait_until="domcontentloaded", timeout=30000)
                    if response and response.status >= 400:
                        raise RuntimeError("HTTP " + str(response.status))
                    await page_ready(page, "table.sidgad-calendario-table", 20000)
                    packet = await page.evaluate(JS_CALENDAR, league)
                    print("IDP calendari", league, "rows", len(packet.get("rows", [])),
                          "sample", json.dumps([{k:r.get(k) for k in ("iso","time","home","away","leagueId","matchId")} for r in packet.get("rows", [])[:6]], ensure_ascii=False))
                    for f in fixtures:
                        row = resolve(f, packet["rows"])
                        if row is None:
                            # Some official calendar rows have no details/IDP
                            # until later; the live button can already expose it.
                            verified=dict(f)
                            try:
                                await open_live_card(page,verified)
                                row={**{k:f[k] for k in FIELDS},"leagueId":verified["leagueId"],
                                     "matchId":verified["matchId"],"actaUrl":verified["actaUrl"]}
                            except Exception as exc:
                                print("::warning::IDP not uniquely resolved:", f["iso"], f["time"], f["home"], f["away"], str(exc)[:160])
                        if row:
                            out.append(row)
                except Exception as exc:
                    print("::warning::IDP league", league, str(exc)[:180])
                finally:
                    await page.close()
        finally:
            await browser.close()
    return out

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("collect", "merge", "select"))
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--saved", type=Path, default=Path("zonaok-live-idp.json"))
    parser.add_argument("--lookahead", type=int, default=0)
    args = parser.parse_args()
    incoming = json.loads(args.input.read_text(encoding="utf-8"))
    if args.mode == "select":
        saved = json.loads(args.saved.read_text(encoding="utf-8")) if args.saved.exists() else document([])
        result = pending_candidates(incoming, saved, lookahead=args.lookahead)
    elif args.mode == "collect":
        selected = incoming.get("matches", [])
        if incoming.get("schema") != "zonaok-push-live-candidates-v1" or incoming.get("season") != SEASON:
            raise ValueError("invalid candidates")
        result = document(asyncio.run(collect(selected)))
    else:
        previous = json.loads(args.output.read_text(encoding="utf-8")) if args.output.exists() else document([])
        result = merge(previous, incoming)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("IDP:", len(result.get("rows", result.get("matches", []))))

if __name__ == "__main__":
    main()
