"""Publish WS live snapshots from the official calendar and verified match cards."""
import asyncio
import json
import re
from collections import Counter
from datetime import datetime, timedelta, timezone

from access_hold import held, require_access, check_response
from bootstrap import LEAGUES, ROOT, official_url
from capture import OUT, capture, guard
from consolidate import save as save_league
from consolidate_finals import verified_final
from lectors import JS_DIRECTE
from push_production import exact, kickoff, read, window
from ws_incidents import parse

LIVE = re.compile(r"(?:PERIOD|PERIODE|PERIODO|P) ?[1-4]|HALF[ -]?TIME|DESCANS[O]?|LIVE|EN JOC|EN DIRECTE")


def save(name, rows, at):
    path = ROOT / (name + ".json")
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps({"source": "WSE", "federation": "WS",
                               "capturedAt": at.isoformat(), "rows": rows},
                              indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)


def observe(packet, fixture):
    data = packet["data"]
    headings = [h["text"].strip().upper() for h in data.get("headings", [])
                if "sidgad-modal-status" in h.get("className", "").split()]
    if len(headings) != 1 or not (LIVE.fullmatch(headings[0]) or headings[0] == "FINAL"):
        return None
    status = headings[0]
    lines = [line.strip() for line in data.get("summary", "").splitlines() if line.strip()]
    idx = next((i for i, line in enumerate(lines) if line.upper() == status), -1)
    if idx < 3 or idx + 2 >= len(lines):
        raise ValueError("Unrecognized official match header")
    score = re.fullmatch(r"(\d+)\s*[-–:]\s*(\d+)", lines[idx - 1])
    date = datetime.strptime(fixture["iso"], "%Y-%m-%d").strftime("%d/%m/%Y")
    if (not score or lines[idx - 3].upper() != fixture["home"].upper()
            or lines[idx + 2].upper() != fixture["away"].upper()
            or date + " - " + fixture["time"] not in lines[:idx]):
        raise ValueError("Official match identity differs from the calendar")
    row = dict(fixture, homeScore=int(score[1]), awayScore=int(score[2]))
    if status == "FINAL":
        row = verified_final(packet, [row])
    else:
        row.update(status="EN JOC", scoreSource="WSE", scoreUpdatedAt=packet["capturedAt"])
    return row, parse(data.get("fullText", ""), row, packet["capturedAt"])


async def wait_official_sidebar(page, timeout=22000):
    """Wait for the official JS app to hydrate, not merely for its HTML shell."""
    await page.wait_for_function(
        """() => {
          const s = document.querySelector('#sidgad-season-selector')?.selectedOptions?.[0]?.textContent?.trim() || '';
          return s.includes('2026') && s.includes('2027') &&
            document.querySelectorAll('#sidgad-seccion-partidos .sidgad-partido-fila').length > 0;
        }""", timeout=timeout)


async def sidebar_ids(context, league, agenda):
    # The sidebar sometimes exposes the official ID before the calendar's report link.
    from lectors import incident_norm

    def teams(row):
        return (row.get("iso"), row.get("time"), incident_norm(row["home"]), incident_norm(row["away"]))

    require_access()
    page = await context.new_page()
    try:
        from bootstrap import BASE
        response = await page.goto(BASE,
                                   wait_until="domcontentloaded", timeout=20000)
        check_response(response)
        if response is None or response.status >= 400:
            return {}
        await wait_official_sidebar(page)
        data = await page.evaluate(JS_DIRECTE, "")
        if data.get("errors"):
            return {}
        from urllib.parse import urlsplit
        def crest(value):
            url = urlsplit(value or "")
            if url.scheme != "https" or url.hostname != "sidgad.cloud":
                return ""
            path = re.sub(r"/+", "/", url.path)
            return path if re.fullmatch(r"/worldskate/images/logos_clubes/[A-Za-z0-9_-]+\.(?:png|gif|jpe?g|webp|svg)", path, re.I) else ""
        def same_fixture(a,b):
            if (a.get("iso"),a.get("time")) != (b.get("iso"),b.get("time")):
                return False
            if teams(a)==teams(b):
                return True
            return all(crest(a.get(side+"Logo")) and crest(a.get(side+"Logo"))==crest(b.get(side+"Logo")) for side in ("home","away"))
        from push_production import COMPETITIONS
        rows = [r for r in data["rows"] if incident_norm(r.get("competition","")) == incident_norm(COMPETITIONS[league]) and str(r.get("leagueId") or league) == league
                and str(r.get("matchId", "")).isdigit()]
        matches = {}
        for fixture in agenda:
            candidates = [r for r in rows if same_fixture(r, fixture)]
            if len(candidates)!=1:
                continue
            row=candidates[0]
            if sum(same_fixture(row, f) for f in agenda)!=1:
                continue
            # A row without an explicit league is accepted only with
            # both exact official club crests and a unique schedule match.
            if not row.get("leagueId") and not all(crest(row.get(side+"Logo")) and crest(row.get(side+"Logo"))==crest(fixture.get(side+"Logo")) for side in ("home","away")):
                continue
            if sum(str(x["matchId"])==str(row["matchId"]) for x in rows)!=1:
                continue
            matches[exact(fixture)]=str(row["matchId"])
        # Fallback: click a unique visible sidebar row and inspect the
        # actual official URL, not a guessed ID from a preview.
        from urllib.parse import parse_qs
        missing = [f for f in agenda if not f.get("matchId") and exact(f) not in matches]
        sidebar = page.locator("#sidgad-seccion-partidos .sidgad-partido-fila")
        for fixture in missing[:4]:
            candidates = []
            for item in await sidebar.all():
                if not await item.is_visible():
                    continue
                evidence = await item.evaluate("""e => ({
                  home: e.querySelector('.sidgad-local .sidgad-equipo-nombre')?.textContent?.trim() || '',
                  away: e.querySelector('.sidgad-visitante .sidgad-equipo-nombre')?.textContent?.trim() || '',
                  homeLogo: e.querySelector('.sidgad-local img')?.src || '',
                  awayLogo: e.querySelector('.sidgad-visitante img')?.src || '',
                  competition: [...(e.closest('.sidgad-liga-grupo')?.querySelector('.sidgad-liga-header-separador')?.childNodes || [])].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim(),
                  date: e.querySelector('.sidgad-local .sidgad-equipo-sub')?.textContent?.trim() || ''
                })""")
                dt = re.fullmatch(r"(\d{1,2})/(\d{1,2})\s+(\d{1,2}):([0-5]\d)", evidence["date"])
                if not dt:
                    continue
                evidence["iso"] = f"{2026 if int(dt[2])>=7 else 2027}-{int(dt[2]):02d}-{int(dt[1]):02d}"
                evidence["time"] = f"{int(dt[3]):02d}:{dt[4]}"
                if incident_norm(evidence["competition"]) == incident_norm(COMPETITIONS[league]) and same_fixture(evidence, fixture) and sum(same_fixture(evidence,f) for f in agenda)==1:
                    candidates.append(item)
            if len(candidates)!=1:
                continue
            try:
                await candidates[0].click(timeout=2500)
                await page.wait_for_function("() => new URL(location.href).searchParams.has('partido')", timeout=3500)
                u=urlsplit(page.url)
                q=parse_qs(u.query)
                ids=q.get("partido",[])
                if u.scheme!="https" or u.hostname not in ("www.wse.sidgad.com","wse.sidgad.com") or len(ids)!=1 or not ids[0].isdigit() or q.get("liga",[league])!=[league]:
                    continue
                # Check the displayed full team names and scheduled time before
                # accepting a globally addressed match from the sidebar.
                modal=page.locator(".sidgad-match-modal:visible")
                if await modal.count()!=1:
                    continue
                body=incident_norm(await modal.inner_text(timeout=2500))
                date=datetime.strptime(fixture["iso"],"%Y-%m-%d").strftime("%d/%m/%Y")
                if not all(incident_norm(v) in body for v in (fixture["home"],fixture["away"],date,fixture["time"])):
                    continue
                if ids[0] not in matches.values() and not any(str(f.get("matchId") or "")==ids[0] and exact(f)!=exact(fixture) for f in agenda):
                    matches[exact(fixture)]=ids[0]
                    print("WS sidebar ID verified",league,ids[0],flush=True)
            except Exception as exc:
                print("WS sidebar click",league,type(exc).__name__,flush=True)
            finally:
                if not held():
                    check_response(await page.goto(BASE,wait_until="domcontentloaded",timeout=12000))
                    await wait_official_sidebar(page, timeout=18000)
        return matches
    finally:
        await page.close()


def sidebar_score(item, fixture, observed_at):
    """Preserve only explicit official live/final scores for a unique matched fixture."""
    if not all(type(item.get(k)) is int and item[k] >= 0
               for k in ("homeScore", "awayScore")):
        return None
    state = str(item.get("status", "")).strip().upper()
    if state != "FINAL" and not LIVE.fullmatch(state):
        return None
    return dict(fixture, homeScore=item["homeScore"],
                awayScore=item["awayScore"],
                status="FINAL" if state == "FINAL" else "EN JOC",
                scoreSource="WSE", scoreUpdatedAt=observed_at.isoformat())


def retain_recent_final(row, now):
    """Do not drop an unresolved official final at the next match's live tick."""
    start = kickoff(row)
    return (row.get("status") == "FINAL" and row.get("scoreSource") == "WSE"
            and start is not None
            and timedelta() <= now - start <= timedelta(days=2))


def recovery_targets(agenda, results, live, now):
    # A sidebar-only FINAL (especially without a match ID) cannot replace a
    # validated final in resultats.json, so keep trying official recovery.
    done = {exact(r) for r in results if r.get("status") == "FINAL" and r.get("scoreSource") == "WSE"}
    return {exact(r): r for r in agenda if kickoff(r)
            and timedelta(hours=3) <= now - kickoff(r) <= timedelta(days=2)
            and exact(r) not in done}


def promote_cached_finals(now):
    """Reuse strictly verified WSE live finals without revisiting the website."""
    from initial_queue import reuse_verified_final
    from push_production import has_unconsolidated_final
    agenda = read(ROOT / "agenda.json")["rows"]
    results = read(ROOT / "resultats.json")["rows"]
    live = read(ROOT / "directe.json")["rows"]
    if not has_unconsolidated_final(agenda, results, live, now):
        return 0
    published = {exact(r) for r in results if r.get("status") == "FINAL"}
    saved = 0
    for row in live:
        if (row.get("status") != "FINAL" or row.get("scoreSource") != "WSE"
                or not str(row.get("matchId") or "").isdigit()
                or exact(row) in published):
            continue
        league, mid = str(row.get("leagueId") or ""), str(row["matchId"])
        try:
            if reuse_verified_final({"league": league, "id": mid}):
                saved += 1
                published.add(exact(row))
                print("WS_CACHED_FINAL_SAVED", league, mid, flush=True)
        except Exception as exc:
            print("WS cached final remains pending", league, mid,
                  type(exc).__name__, str(exc)[:160], flush=True)
    return saved


def live_due(now, agenda, results):
    """No federation query before a confirmed kickoff or more than the final 15min slot after kickoff + 2h."""
    from push_production import public_fixture
    done = {exact(r) for r in results if r.get("status") == "FINAL" and r.get("scoreSource") == "WSE"}
    return {exact(r): r for r in agenda if public_fixture(r)
            and (at := kickoff(r)) is not None
            and at <= now < at + timedelta(hours=2,minutes=15) and exact(r) not in done}


def agenda_due(now, doc=None):
    """Today in Madrid, independently of DST or duplicate workflow wakes."""
    from zoneinfo import ZoneInfo
    from push_production import instant
    doc = doc if doc is not None else read(ROOT / "agenda.json")
    local = ZoneInfo("Europe/Madrid")
    day = now.astimezone(local).date()
    captures = doc.get("dailyVerifiedByLeague", {})
    return [league for league in LEAGUES
            if (at := instant(captures.get(league))) is None or at.astimezone(local).date() != day]


async def run(refresh=False, recovery=False):
    from playwright.async_api import async_playwright

    require_access()
    now = datetime.now(timezone.utc)
    promoted = promote_cached_finals(now)
    agenda = read(ROOT / "agenda.json")["rows"]
    active = live_due(now, agenda, read(ROOT / "resultats.json")["rows"])
    published = {exact(r): r for r in read(ROOT / "resultats.json")["rows"] if r.get("status") == "FINAL"}
    results = set(published)
    # The existing daily calendar refresh also recovers recent unresolved
    # fixtures, independently of the live notification window.
    if refresh:
        active = {}
    elif recovery:
        active = recovery_targets(agenda, read(ROOT / "resultats.json")["rows"],
                                  read(ROOT / "directe.json")["rows"], now)
    if not active and not refresh:
        if promoted:
            print("WS live: consolidated", promoted, "verified cached finals without browser", flush=True)
        return
    live = {exact(r): r for r in read(ROOT / "directe.json")["rows"]
            if refresh or recovery or exact(r) in active or retain_recent_final(r, now)}
    incidents = {exact(r["fixture"]): r for r in read(ROOT / "incidencies-directe.json")["rows"]
                 if refresh or recovery or exact(r["fixture"]) in active}
    counts = Counter()
    counts["results_consolidated"] = promoted
    verified_final_ids = set()

    async with async_playwright() as p:
        browser = await p.webkit.launch()
        context = await browser.new_context(viewport={"width": 1360, "height": 980}, locale="en-GB")
        limiter = asyncio.Semaphore(1) # Stop queued league reads at the first access refusal
        # Read the official global scoreboard once per cycle, independently
        # of the match-detail identifier. Only exact unique crest/name,
        # competition and scheduled-time matches are accepted.
        if not (refresh or recovery):
            from bootstrap import BASE
            from push_production import COMPETITIONS
            from lectors import incident_norm
            from urllib.parse import urlsplit
            def badge(v):
                u=urlsplit(v or "")
                p=re.sub(r"/+","/",u.path)
                return p if u.scheme=="https" and u.hostname=="sidgad.cloud" and re.fullmatch(r"/worldskate/images/logos_clubes/[A-Za-z0-9_-]+\.(?:png|gif|jpe?g|webp|svg)",p,re.I) else ""
            def same(a,b):
                return (a.get("iso"),a.get("time"))==(b.get("iso"),b.get("time")) and incident_norm(a.get("competition",""))==incident_norm(COMPETITIONS.get(str(b.get("leagueId")),"")) and all(
                    (badge(a.get(side+"Logo")) and badge(a.get(side+"Logo"))==badge(b.get(side+"Logo"))) or incident_norm(a.get(side,""))==incident_norm(b.get(side,"")) for side in ("home","away"))
            page=await context.new_page()
            try:
                resp=await page.goto(BASE,wait_until="domcontentloaded",timeout=20000)
                check_response(resp)
                if resp and resp.status<400:
                    await wait_official_sidebar(page)
                    packet=await page.evaluate(JS_DIRECTE,"")
                    if not packet.get("errors"):
                        for key,fixture in active.items():
                            found=[x for x in packet["rows"] if same(x,fixture)]
                            if len(found)!=1 or sum(same(found[0],x) for x in agenda)!=1:
                                continue
                            item=found[0]
                            if key in results or live.get(key,{}).get("status")=="FINAL":
                                continue
                            if item.get("leagueId") and str(item["leagueId"])!=str(fixture["leagueId"]):
                                continue
                            observation = sidebar_score(item, fixture, now)
                            if observation is None:
                                continue
                            live[key] = observation
                            counts["sidebar_scores"] += 1
                            if observation["status"] == "FINAL":
                                counts["sidebar_official_finals"] += 1
            except Exception as exc:
                print("WS homepage scoreboard",type(exc).__name__,str(exc)[:180],flush=True)
                try:
                    print("WS homepage diagnostic",await page.evaluate("""() => ({host:location.hostname,title:document.title,ready:document.readyState,sidebar:!!document.querySelector('#sidgad-seccion-partidos'),rows:document.querySelectorAll('.sidgad-partido-fila').length,season:document.querySelector('#sidgad-season-selector')?.selectedOptions?.[0]?.textContent?.trim()||''})"""),flush=True)
                except Exception:
                    pass
            finally:
                await page.close()


        async def fetch(league, kind, match=None):
            async with limiter:
                require_access()
                return await asyncio.wait_for(capture(context, league, kind, match), timeout=55)

        async def league_fixtures(league):
            old = [r for r in agenda if str(r.get("leagueId")) == league]
            rows = old
            calendar_ok = False
            try:
                data = await fetch(league, "calendar")
                rows = [dict(r, federation="WS") for r in data["rows"]]
                if refresh:
                    from bulk_refresh import merge_calendar
                    # Validate complete fixture identity: reject partial source
                    # snapshots and prevent accidentally dropping prior rows.
                    merge_calendar(old, rows)
                calendar_ok = True
                counts["calendar_verified"] += 1
            except Exception as exc:
                rows = old
                counts["calendar_errors"] += 1
                print("WS calendar", league, type(exc).__name__, str(exc)[:180], flush=True)
            # A failed calendar must not block sidebar ID discovery. The
            # previously verified agenda provides the identity in this case.
            old_counts = Counter(map(exact, old))
            new_counts = Counter(map(exact, rows))
            fresh = {exact(r): r for r in rows}
            enriched = []
            for prior in old:
                key = exact(prior)
                item = fresh.get(key, {})
                if (old_counts[key] == new_counts[key] == 1
                        and not (prior.get("matchId") and item.get("matchId")
                                 and str(prior["matchId"]) != str(item["matchId"]))):
                    prior = {**prior, **{k: item[k] for k in
                             ("matchId", "videoUrl", "homeLogo", "awayLogo", "previewUrl", "actaUrl")
                             if item.get(k)}}
                enriched.append(prior)
            if refresh and calendar_ok:
                # A changed score from an exact, uniquely identified official
                # calendar row is a candidate only; the final match card must
                # independently confirm it before resultats is changed.
                for item in rows:
                    key = exact(item)
                    prior = published.get(key)
                    old_row = next((r for r in old if exact(r) == key), {})
                    if (new_counts[key] != 1 or old_counts[key] > 1
                            or not str(item.get("matchId") or "").isdigit()
                            or not all(type(item.get(k)) is int and item[k] >= 0
                                       for k in ("homeScore", "awayScore"))):
                        continue
                    previous = prior or old_row
                    if previous.get("matchId") and str(item["matchId"]) != str(previous["matchId"]):
                        continue
                    if any(previous.get(k) != item[k] for k in ("homeScore", "awayScore")):
                        active[key] = item
                        results.discard(key)
                        counts["score_correction_candidates" if prior else "new_calendar_final_candidates"] += 1
                known = {exact(r): r for r in enriched}
                enriched = [{**r, **{k: known[exact(r)][k] for k in ("matchId","videoUrl","homeLogo","awayLogo","previewUrl","actaUrl")
                             if known.get(exact(r),{}).get(k) and not r.get(k)}} for r in rows]
            pending = [r for r in enriched if exact(r) in active and exact(r) not in results and not r.get("matchId")]
            if pending and not held():
                try:
                    recovered = await asyncio.wait_for(sidebar_ids(context, league, pending), timeout=80)
                    enriched = [dict(r, matchId=recovered[exact(r)]) if not r.get("matchId") and exact(r) in recovered else r for r in enriched]
                    counts["sidebar_ids"] += len(recovered)
                except Exception as exc:
                    print("WS live sidebar", league, type(exc).__name__, str(exc)[:180], flush=True)
            if enriched != old or (refresh and calendar_ok):
                save_league("agenda", enriched, league, datetime.now(timezone.utc).isoformat())
                counts["calendar_metadata_updated"] += 1
                if refresh and calendar_ok:
                    # Only a complete daily calendar capture, not partial ID
                    # enrichment during a match, may satisfy tonight's check.
                    from initial_queue import read as queue_read, write as queue_write
                    doc = queue_read("agenda")
                    doc.setdefault("dailyVerifiedByLeague", {})[league] = datetime.now(timezone.utc).isoformat()
                    queue_write("agenda", doc)
            ids = Counter(str(r.get("matchId") or "") for r in enriched)
            return [r for r in enriched if exact(r) in active and exact(r) not in results
                    # A sidebar FINAL alone does not provide verified incidents,
                    # a completed act or a persisted resultats.json final.
                    and str(r.get("matchId", "")).isdigit() and ids[str(r["matchId"])] == 1]

        async def match(fixture):
            league, mid, key = str(fixture["leagueId"]), str(fixture["matchId"]), exact(fixture)
            try:
                await fetch(league, "match-detail", mid)
                path = OUT / (league + "-match-detail-" + mid + ".json")
                result = observe(json.loads(path.read_text(encoding="utf-8")), fixture)
                if result is None:
                    return
                row, events = result
                if (refresh or recovery) and row.get("status") != "FINAL":
                    return
                live[key] = row
                if row.get("status") == "FINAL":
                    verified_final_ids.add((league, mid))
                # Preserve the first observation and all previously captured events.
                old = {e["eventId"]: e for e in incidents.get(key, {}).get("incidents", [])}
                for item in events:
                    old.setdefault(item["eventId"], item)
                if old:
                    incidents[key] = {"fixture": row, "incidents": list(old.values())}
                counts["verified"] += 1
            except Exception as exc:
                counts["match_errors"] += 1
                print("WS match", league, mid, type(exc).__name__, flush=True)

        leagues = agenda_due(now) if refresh else sorted({key[0] for key in active})
        groups = await asyncio.gather(*(league_fixtures(league) for league in leagues))
        fixtures = [f for group in groups for f in group]
        if refresh or recovery:
            # Bound historical detail reads; the next daily refresh continues.
            fixtures = sorted(fixtures, key=lambda r: (r["iso"], r["time"]))[:8]
        counts["with_official_id"] = len(fixtures)
        if fixtures:
            await asyncio.gather(*(match(f) for f in fixtures))
        await browser.close()

    if counts["verified"] or counts["sidebar_scores"]:
        save("directe", list(live.values()), now)
        save("incidencies-directe", list(incidents.values()), now)
    # A final already verified against the unique official match card can be
    # consolidated immediately, without a second browser capture in WS Dades.
    # The existing identity-checked, idempotent merger preserves all old finals.
    if verified_final_ids:
        from initial_queue import reuse_verified_final
        for league, mid in sorted(verified_final_ids):
            try:
                if reuse_verified_final({"league": league, "id": mid}):
                    counts["results_consolidated"] += 1
                    # Reuse the already captured official match detail. Missing
                    # fields remain eligible for the targeted postmatch queue.
                    from consolidate_details import store
                    packet = json.loads((OUT / (league + "-match-detail-" + mid + ".json")).read_text(encoding="utf-8"))
                    try:
                        store(packet)
                    except (ValueError, KeyError, TypeError) as exc:
                        print("WS verified final details incomplete", league, mid, str(exc)[:160], flush=True)
                else:
                    counts["results_pending"] += 1
            except Exception as exc:
                counts["results_pending"] += 1
                print("WS result consolidation pending", league, mid,
                      type(exc).__name__, str(exc)[:160], flush=True)
    print("WS live", dict(counts), "in window", len(active), flush=True)
    if held() or counts["calendar_errors"] or counts["match_errors"]:
        raise SystemExit(1)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh-agenda", action="store_true")
    parser.add_argument("--recover-pending", action="store_true")
    parser.add_argument("--check-pending", action="store_true")
    parser.add_argument("--check-agenda", action="store_true")
    parser.add_argument("--check-live", action="store_true")
    parser.add_argument("--promote-cached-only", action="store_true")
    args = parser.parse_args()
    if held() and (args.check_live or args.check_agenda or args.check_pending):
        print("run=false")
    elif args.promote_cached_only:
        print("WS_CACHED_FINAL_COUNT", promote_cached_finals(datetime.now(timezone.utc)), flush=True)
    elif args.check_live:
        from push_production import has_unconsolidated_final
        now = datetime.now(timezone.utc)
        agenda, results, live = [read(ROOT / (name + ".json"))["rows"] for name in ("agenda", "resultats", "directe")]
        print("run=" + str(bool(live_due(now, agenda, results) or has_unconsolidated_final(agenda, results, live, now))).lower())
    elif args.check_agenda:
        print("run=" + str(bool(agenda_due(datetime.now(timezone.utc)))).lower())
    elif args.check_pending:
        rows = [read(ROOT / (name + ".json"))["rows"] for name in ("agenda", "resultats", "directe")]
        print("run=" + str(bool(recovery_targets(*rows, datetime.now(timezone.utc)))).lower())
    else:
        asyncio.run(run(args.refresh_agenda, args.recover_pending))

