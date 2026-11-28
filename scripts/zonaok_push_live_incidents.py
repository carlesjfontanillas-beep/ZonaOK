#!/usr/bin/env python3
"""Capture FECAPA live incidents only for subscription-selected NC M/F fixtures."""
import argparse, asyncio, hashlib, json, re, unicodedata
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

BASE = "https://www.hoqueipatins.fecapa.cat/"
MADRID = ZoneInfo("Europe/Madrid")
LIVE = {"EN JOC", "EN DIRECTE", "EN DIRECTO", "LIVE", "PLAYING", "IN PROGRESS", "PRIMERA PART", "SEGONA PART", "DESCANS", "PRIMERA PARTE", "SEGUNDA PARTE", "DESCANSO"}
FINISHED = {"FINAL", "FINALITZAT", "FINALIZADO", "ACABAT", "ACABADO", "FINISHED", "FULL TIME"}
COMPETITIONS = {"NACIONAL CATALANA MASCULINA", "NACIONAL CATALANA FEMENINA"}
# Filters confirmed from the official FECAPA competition calendar URLs.
LEAGUE_FILTERS = {"4774": "12477", "4775": "11291"}
TIME = re.compile(r"^(?:P([12])\s*)?(\d{1,2}:\d{2})$", re.I)
PERIOD_HEADER = re.compile(r"^PERIODE\s*([12])$", re.I)

def norm(value):
    return " ".join("".join(c for c in unicodedata.normalize("NFD", str(value or "")) if unicodedata.category(c) != "Mn").upper().split())

def incident_id(season, fixture, item):
    values = [season, fixture.get("internalId") or (fixture.get("leagueId") and fixture.get("matchId") and (str(fixture["leagueId"]) + "|" + str(fixture["matchId"]))) or internal_match_id(season, fixture), item["event"], item["period"], item["matchClock"], item["team"], item["player"], item["score"], str(item["ordinal"])]
    material = "|".join(norm(v).replace("|", "/") for v in values)
    return hashlib.sha256(material.encode()).hexdigest()

def parse_incidents(text, fixture, *, season="2026/2027", observed_at=None):
    lines = [re.sub(r"\s+", " ", line).strip() for line in str(text or "").splitlines()]
    incidence_markers = {"INCIDENCIES", "INCIDENTS", "INCIDENCIAS", "PLAY BY PLAY", "JUGADA A JUGADA"}
    start = next((i for i, line in enumerate(lines) if norm(line) in incidence_markers), None)
    if start is None: return []
    blocks, current = [], None
    current_period = ""
    for line in lines[start + 1:]:
        normalized = norm(line)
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
        desc = next((line for line in block["lines"] if re.match(event_prefix, norm(line))), "")
        label = norm(desc)
        if label.startswith(("FALTA DIRECTA", "DIRECT FOUL", "DIRECT FREE HIT")): event = "directFoul"
        elif label.startswith(("TARGETA", "TARJETA", "YELLOW CARD", "BLUE CARD", "RED CARD", "CARD")): event = "card"
        elif label.startswith(("GOL", "GOAL")) and not any(x in label for x in ("ANUL", "ANUL·LAT", "NO VALID", "VOID")): event = "goal"
        else: continue
        team = re.sub(r"^(?:FALTA DIRECTA(?: PER A| PARA)?|DIRECT FOUL|DIRECT FREE HIT|TARGETA(?: GROGA| BLAVA| VERMELLA)?|TARJETA(?: AMARILLA| AZUL| ROJA)?|YELLOW CARD|BLUE CARD|RED CARD|CARD|GOL|GOAL)\s*", "", desc, flags=re.I).strip()
        player = next((line.strip() for line in block["lines"] if re.match(r"^#\s*\d+\b", line)), "")
        score = next((re.sub(r"\s+", "", line) for line in block["lines"] if re.fullmatch(r"\s*\d{1,2}\s*[-–:]\s*\d{1,2}\s*", line)), "")
        signature = (event, block["period"], block["matchClock"], norm(team), norm(player), score)
        counts[signature] += 1
        item = {"event": event, "period": block["period"], "matchClock": block["matchClock"], "team": team[:100], "player": player[:100], "score": score[:10], "ordinal": counts[signature]}
        item["eventId"] = incident_id(season, fixture, item)
        item["observedAt"] = observed_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        output.append(item)
    return output

def internal_match_id(season, fixture):
    identity = [season] + [norm(fixture.get(k)) for k in ("iso", "time", "competition", "home", "away")]
    if not all(identity[1:]): return ""
    digest = hashlib.sha256("|".join(identity).encode()).hexdigest()
    return "zonaok:" + digest

def candidates(catalog, *, now=None, verified_idp=None):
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
        if not timedelta(0) <= elapsed <= timedelta(hours=6): continue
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

async def capture_one(browser, match, *, season, started_ids):
    fixture = match["fixture"]
    page = await browser.new_page(locale="ca-ES", timezone_id="Europe/Madrid")
    original_page = page
    try:
        from playwright.async_api import TimeoutError as PlaywrightTimeoutError
        league = official_league_id(fixture)
        match_id = str(fixture.get("matchId") or "")
        if league and re.fullmatch(r"\d{4,10}", match_id):
            # The official calendar often opens actas from a row button rather
            # than an href. Match the exact row IDP and click its details control.
            calendar_url = BASE + "?" + urlencode({"filtro": LEAGUE_FILTERS[league], "liga": league, "vista": "calendar"})
            response = await page.goto(calendar_url, wait_until="domcontentloaded", timeout=30000)
            if response and response.status in (403, 429, 503): raise RuntimeError("fecapa_http_" + str(response.status))
            await page.wait_for_selector("table.sidgad-calendario-table", timeout=20000)
            # FECAPA currently exposes the official IDP as the details button's
            # HTML id (not data-match-id on the <tr> as in the older markup).
            detail = page.locator('button.sidgad-calendario-action-details[data-match-id="' + match_id + '"]')
            if await detail.count() != 1:
                diagnostic = await page.evaluate("""id => ({
                  url: location.href,
                  title: document.title,
                  buttons: [...document.querySelectorAll('button.sidgad-calendario-action-details')].slice(0,12)
                    .map(b => ({id:b.id, cls:String(b.className||''), row:(b.closest('tr')?.innerText||'').slice(0,180)})),
                  matchingRows: [...document.querySelectorAll('tr')].filter(r => r.innerText.includes(id))
                    .slice(0,3).map(r => r.outerHTML.slice(0,1800))
                })""", match_id)
                print("::warning::FECAPA detail buttons diagnostic " + json.dumps(diagnostic, ensure_ascii=False)[:5000])
                raise RuntimeError("fecapa_match_details_control_missing")
            detail_meta = await detail.evaluate("""b => {
              const r=b.closest('tr'), s=getComputedStyle(b), box=b.getBoundingClientRect();
              return {matchId:b.getAttribute('data-match-id'), buttonClass:b.className,
                rowClass:String(r?.className||''), row:(r?.innerText||'').trim().slice(0,300),
                display:s.display, visibility:s.visibility, width:box.width, height:box.height};
            }""")
            print("FECAPA selected official row " + json.dumps(detail_meta, ensure_ascii=False))
            try:
                async with page.expect_popup(timeout=1800) as popup_info:
                    await detail.evaluate("(b) => b.click()")
                page = await popup_info.value
            except PlaywrightTimeoutError:
                pass
            try:
                await page.wait_for_selector(".sidgad-match-modal:visible", timeout=18000)
            except PlaywrightTimeoutError:
                diagnostic = await page.evaluate("""id => ({
                  url: location.href,
                  title: document.title,
                  target: (() => { const b=document.querySelector('button.sidgad-calendario-action-details[data-match-id="'+id+'"]');
                    const r=b?.closest('tr'); return {button:b?.outerHTML,rowClass:String(r?.className||''),
                      row:(r?.innerText||'').trim().slice(0,400)}; })(),
                  dialogs: [...document.querySelectorAll('[role=dialog],.modal,[class*=modal]')].slice(0,8).map(x => ({
                    cls:String(x.className||''),text:(x.innerText||'').slice(0,250),visible:!!(x.offsetWidth||x.offsetHeight)
                  })),
                  body:(document.body?.innerText||'').slice(0,1000)
                })""", match_id)
                print("::warning::FECAPA details diagnostic " + json.dumps(diagnostic, ensure_ascii=False)[:5000])
                raise RuntimeError("fecapa_match_details_not_open")
        else:
            match_url = await resolve_match_url(browser, fixture)
            response = await page.goto(match_url, wait_until="domcontentloaded", timeout=30000)
            if response and response.status in (403, 429, 503): raise RuntimeError("fecapa_http_" + str(response.status))
            await page.wait_for_selector(".sidgad-match-modal:visible", timeout=18000)
        modal = page.locator(".sidgad-match-modal:visible")
        labels = await modal.locator(".sidgad-modal-status:visible").all_inner_texts()
        if not any(norm(label) in LIVE | FINISHED for label in labels): return None
        incident_tab = modal.locator('[aria-controls="sidgad-ficha-incidencias"]')
        if await incident_tab.count() == 1:
            await incident_tab.evaluate("(b) => b.click()")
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
        return {"fixture": fixture, "observedAt": captured, "startedNow": key in started_ids, "incidents": incidents}
    finally:
        if page is not original_page:
            await page.close()
        await original_page.close()

async def capture_selected(selected, *, season, started_ids):
    if not selected: return []
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=False, args=["--no-sandbox"])
        try:
            sem=asyncio.Semaphore(1)  # FECAPA actas are captured sequentially to avoid shared-site load races.
            async def one(match):
                async with sem:
                    try:return await capture_one(browser,match,season=season,started_ids=started_ids)
                    except Exception as exc:
                        print("::warning::Incidències "+str(match.get('fixture',{}).get('matchId'))+": "+str(exc)[:160])
                        return None
            results=await asyncio.gather(*(one(match) for match in selected))
            return [r for r in results if r]
        finally: await browser.close()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("candidates", "capture")); parser.add_argument("--input", type=Path, required=True); parser.add_argument("--output", type=Path, required=True); parser.add_argument("--started", type=Path); parser.add_argument("--season", default="2026/2027")
    args = parser.parse_args(); data = json.loads(args.input.read_text(encoding="utf-8"))
    if args.mode == "candidates":
        idp_path = Path("zonaok-live-idp.json")
        verified_idp = json.loads(idp_path.read_text(encoding="utf-8")) if idp_path.exists() else None
        result = {"schema": "zonaok-push-live-candidates-v1", "season": args.season, "matches": candidates(data, verified_idp=verified_idp)}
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
