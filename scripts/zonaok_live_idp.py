#!/usr/bin/env python3
"""Publicar IDP de Nacional Catalana verificats al calendari oficial.
Fitxer independent: mai altera marcadors, actes ni enviament de push.
"""
import argparse
import asyncio
import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from zonaok_push_live_incidents import candidates, official_league_id
from zonaok_fecapa_unificat import JS_CALENDAR, page_ready, norm, ROOT

SCHEMA = "zonaok-live-idp-v1"
SEASON = "2026/2027"
FIELDS = ("iso", "time", "competition", "home", "away")
LEAGUES = {"NACIONAL CATALANA MASCULINA": "4774", "NACIONAL CATALANA FEMENINA": "4775"}

def identity(row):
    return tuple(norm(row.get(k)) for k in FIELDS)

def resolve(fixture, calendar):
    league = LEAGUES.get(norm(fixture.get("competition")))
    if not league or (fixture.get("leagueId") and str(fixture["leagueId"]) != league):
        return None
    matches = [r for r in calendar if str(r.get("leagueId")) == league
               and re.fullmatch(r"\d{4,10}", str(r.get("matchId") or ""))
               and all(norm(r.get(k)) == norm(fixture.get(k)) for k in ("iso", "time", "home", "away"))]
    if len(matches) != 1:
        return None
    mid = str(matches[0]["matchId"])
    if fixture.get("matchId") and str(fixture["matchId"]) != mid:
        return None
    return {**{k: fixture[k] for k in FIELDS}, "leagueId": league, "matchId": mid,
            "actaUrl": ROOT + "?partido=" + mid}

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

async def collect(selected):
    if not selected:
        return []
    from playwright.async_api import async_playwright
    out = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        try:
            for league in ("4774", "4775"):
                fixtures = [m["fixture"] for m in selected if official_league_id(m["fixture"]) == league]
                if not fixtures:
                    continue
                page = await browser.new_page()
                try:
                    response = await page.goto(ROOT + "?liga=" + league + "&vista=calendar", wait_until="domcontentloaded", timeout=30000)
                    if response and response.status >= 400:
                        raise RuntimeError("HTTP " + str(response.status))
                    await page_ready(page, "tr.sidgad-calendario-partido", 20000)
                    packet = await page.evaluate(JS_CALENDAR, league)
                    for f in fixtures:
                        row = resolve(f, packet["rows"])
                        if row:
                            out.append(row)
                        else:
                            print("::warning::IDP not uniquely resolved:", f["iso"], f["time"], f["home"], f["away"])
                except Exception as exc:
                    print("::warning::IDP league", league, str(exc)[:180])
                finally:
                    await page.close()
        finally:
            await browser.close()
    return out

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("collect", "merge"))
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    incoming = json.loads(args.input.read_text(encoding="utf-8"))
    if args.mode == "collect":
        selected = incoming.get("matches", [])
        if incoming.get("schema") != "zonaok-push-live-candidates-v1" or incoming.get("season") != SEASON:
            raise ValueError("invalid candidates")
        result = document(asyncio.run(collect(selected)))
    else:
        previous = json.loads(args.output.read_text(encoding="utf-8")) if args.output.exists() else document([])
        result = merge(previous, incoming)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("IDP:", len(result["rows"]))

if __name__ == "__main__":
    main()
