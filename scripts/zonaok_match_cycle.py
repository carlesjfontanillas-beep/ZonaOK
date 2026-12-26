#!/usr/bin/env python3
"""Gate the match cycle and submit bounded GitHub Actions dispatches."""
import argparse
import json
import os
import re
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

MADRID = ZoneInfo("Europe/Madrid")
EXCLUDED = re.compile(r"AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT", re.I)
LIVE = re.compile(r"EN JOC|EN DIRECTE|EN JUEGO|LIVE|PLAYING|PER[IÍ]OD[EO]|DESCANS", re.I)
FINAL = re.compile(r"\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b", re.I)
SLOTS = {
    "*/5 * * * *": "push",
    "2,7,12,17,22,27,32,37,42,47,52,57 * * * *": "push",
    "3,13,23,33,43,53 * * * *": "hc",
    "3,8,13,18,23,28,33,38,43,48,53,58 * * * *": "hc",
    "8,18,28,38,48,58 * * * *": "he",
    "0,5,10,15,20,25,30,35,40,45,50,55 * * * *": "he",
}
WORKFLOWS = {
    "push": ("zonaok-push-events.yml", {"test_scenario": "scheduled_now", "event_source": "directe", "match_cycle_only": "true"}, 12),
    "push_hc": ("zonaok-push-events.yml", {"test_scenario": "scheduled_now", "event_source": "directe", "match_cycle_only": "true", "hc_only": "true"}, 12),
    "hc": ("zonaok-hc-import-live.yml", {"mode": "tick", "publish": "true", "match_cycle_only": "true"}, 22),
    "he": ("zonaok-he-auto.yml", {"mode": "directe", "match_cycle_only": "true"}, 22),
    "ws": ("zonaok-ws-import-live.yml", {}, 7),
    "ws_data": ("zonaok-ws-dades.yml", {}, 50),
    "hc_data": ("zonaok-hc-data.yml", {"repair_only": "true"}, 22),
    "he_data": ("zonaok-he-data.yml", {}, 22),
}
WAITING = {"queued", "pending", "requested", "waiting"}
ACTIVE = WAITING | {"in_progress"}
COORDINATOR = "zonaok-start-import-cycle.yml"
CADENCE = {"push": 5, "hc": 5, "he": 15, "hc_data": 15, "he_data": 15, "ws": 15, "ws_data": 15}
PAUSED_HE = {"3571", "3572", "3573", "3592", "3593"}  # Only four visible HE leagues.
FAILURES = {"failure", "timed_out", "startup_failure", "action_required"}


def document(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def read_rows(path, key):
    rows = document(path)[key]
    if not isinstance(rows, list):
        raise ValueError(f"Invalid match list: {path}")
    return rows


def timestamp(value):
    try:
        date = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return date if date.tzinfo else None
    except ValueError:
        return None


def key(row):
    return tuple(str(row.get(field) or "").strip().casefold()
                 for field in ("leagueId", "competition", "iso", "time", "home", "away"))


def match_interval(fixture, observation, now):
    """Confirmed kickoff and conservative end; never invent a final result."""
    status = str(observation.get("status") or fixture.get("status") or "")
    if EXCLUDED.search(status) or EXCLUDED.search(str(fixture.get("status") or "")):
        return None
    if fixture.get("scheduleConfirmed") is False or fixture.get("dateProvisional") or fixture.get("timeProvisional"):
        return None
    if not fixture.get("time") or fixture["time"] == "00:00":
        return None
    try:
        start = datetime.strptime(f"{fixture.get('iso')} {fixture['time']}", "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
    except ValueError:
        return None
    end = start + timedelta(minutes=105)
    if FINAL.search(status):
        for field in ("finalDetectedAt", "scoreUpdatedAt", "capturedAt", "lastDirecteAt"):
            observed = timestamp(observation.get(field))
            if observed and start <= observed <= now and observed - start <= timedelta(hours=6):
                end = observed
                break
    elif LIVE.search(status):
        seen = timestamp(observation.get("lastDirecteAt") or observation.get("capturedAt"))
        if seen and start <= seen <= now and now - seen <= timedelta(minutes=25):
            end = max(end, seen)
    return start, end


def tracking_deadline(fixture, observation, interval, now):
    start, end = interval
    status = str(observation.get("status") or fixture.get("status") or "")
    if FINAL.search(status):
        return end + timedelta(hours=2)
    if LIVE.search(status):
        seen = timestamp(observation.get("lastDirecteAt") or observation.get("capturedAt"))
        if seen and start <= seen <= now and now - seen <= timedelta(minutes=25):
            return max(start + timedelta(hours=3), seen + timedelta(minutes=25))
    # No official final is fabricated; nightly recovery remains independent.
    return start + timedelta(hours=3)


def eligible(fixture, observation, now):
    interval = match_interval(fixture, observation, now)
    return bool(interval and interval[0] - timedelta(hours=1) <= now < tracking_deadline(fixture, observation, interval, now))


def hc_incident_fixture(row):
    """Only verified Nacional Catalana competitions have incident tracking."""
    return (str(row.get("leagueId") or "") in {"4774", "4775"}
            or str(row.get("competition") or "").strip().upper() in
            {"NACIONAL CATALANA MASCULINA", "NACIONAL CATALANA FEMENINA"})


def hc_capture_due(fixtures, now):
    """Separate official capture from offline start notifications and data recovery."""
    scoreboard = incidents = False
    for row in fixtures:
        interval = match_interval(row, row, now)
        if not interval:
            continue
        start, _ = interval
        elapsed = now - start
        status = str(row.get("status") or "")
        if FINAL.search(status) and all(type(row.get(k)) is int for k in ("homeScore", "awayScore")):
            continue
        if hc_incident_fixture(row):
            due = -timedelta(minutes=15) <= elapsed and now < tracking_deadline(row, row, interval, now)
            scoreboard |= due
            incidents |= due
        else:
            # Ordinary HC: check final results from 45 minutes after kickoff.
            # Start notifications remain independent of official capture.
            scoreboard |= timedelta(minutes=45) <= elapsed < timedelta(hours=3)
    return scoreboard, incidents


def hc_agenda_recovery_due(now, minutes=45):
    """Recover a missing capture or recheck a stale morning agenda before play."""
    local = now.astimezone(MADRID)
    horizon = now + timedelta(minutes=minutes)
    if not 6 <= local.hour < 23 or horizon >= local.replace(hour=23, minute=0, second=0, microsecond=0):
        return False
    if Path(".github/zonaok-directe-only").exists():
        return False
    try:
        try:
            report = document("imports/agenda-daily-report.json")
        except FileNotFoundError:
            report = {}
        at = timestamp(report.get("capturedAt"))
        captured_today = (report.get("schema") == "zonaok-agenda-daily-report-v1"
                          and report.get("sourceRows", 0) > 0 and at
                          and at.astimezone(MADRID).date() == local.date())
        if captured_today and now - at < timedelta(hours=3):
            return False
        fixtures = read_rows("zonaok-tots-partits.json", "matches")
        if not fixtures:
            return False
        upcoming = False
        # Reserve the original idle interval, even before the preparation phase.
        for row in fixtures:
            interval = match_interval(row, row, now)
            if not interval:
                continue
            start, _ = interval
            if (start - timedelta(hours=2) <= horizon
                    and tracking_deadline(row, row, interval, now) > now):
                return False
            if (start.date() == local.date()
                    and now < start <= now + timedelta(hours=4)
                    and not FINAL.search(str(row.get("status") or ""))
                    and not all(type(row.get(field)) is int for field in ("homeScore", "awayScore"))):
                upcoming = True
        # Preserve missing-capture recovery; a same-day recheck needs an actual fixture.
        return not captured_today or upcoming
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"::warning::HC Agenda: recuperació no verificable: {error}", flush=True)
        return False


def daily_phase(fixtures, observations, now):
    """Choose live (5 min), preparation (15 min), or maintenance (120 min)."""
    local = now.astimezone(MADRID)
    days = {}
    for row in fixtures:
        if row.get("iso") not in ((local.date() - timedelta(days=1)).isoformat(), local.date().isoformat(),
                                   (local.date() + timedelta(days=1)).isoformat()):
            continue
        observation = observations.get(key(row), row)
        interval = match_interval(row, observation, now)
        if not interval:
            continue
        interval = (interval[0], tracking_deadline(row, observation, interval, now))
        day = interval[0].date()
        if day in days:
            first, last = days[day]
            days[day] = min(first, interval[0]), max(last, interval[1])
        else:
            days[day] = interval
    if any(first - timedelta(hours=1) <= now < last for first, last in days.values()):
        return "live"
    if any(first - timedelta(hours=2) <= now < first - timedelta(hours=1)
           for first, _ in days.values()):
        return "prepare"
    return "idle"


def daily_window(fixtures, observations, now):
    return daily_phase(fixtures, observations, now) == "live"


def hc_push_window(fixtures, now):
    """No HC push before confirmed kickoff or outside the sporting window.
    Allow the closing capture at last kickoff + 2h and a short delivery margin.
    A genuinely still-live match or newly verified final may extend that margin.
    """
    for row in fixtures:
        if row.get("iso") not in (now.astimezone(MADRID).date().isoformat(),
                                   (now.astimezone(MADRID).date()-timedelta(days=1)).isoformat()):
            continue
        interval = match_interval(row, row, now)
        if not interval:
            continue
        start, end = interval
        cutoff = start + timedelta(hours=2, minutes=15)
        status = str(row.get("status") or "")
        if FINAL.search(status) and end > start + timedelta(minutes=105):
            cutoff = max(cutoff, end + timedelta(minutes=15))
        elif LIVE.search(status):
            cutoff = max(cutoff, tracking_deadline(row, row, interval, now))
        if start <= now < cutoff:
            return True
    return False


def sport_phase(sport, now):
    if sport == "ws":
        return "live" if ws_window(now) else "idle"
    if sport == "hc":
        return daily_phase(read_rows("zonaok-tots-partits.json", "matches"), {}, now)
    observations = {key(row): row for row in read_rows("esp/directe.json", "rows")}
    for row in read_rows("esp/resultats.json", "rows"):
        if FINAL.search(str(row.get("status") or "")):
            observations[key(row)] = row
    fixtures = [row for row in read_rows("esp/agenda.json", "rows")
                if str(row.get("leagueId") or "") not in PAUSED_HE]
    return daily_phase(fixtures, observations, now)


def he_access_held():
    """A verified restoration supersedes an older hold in either lane.
    An undated hold remains fail-closed. Never grant server permissions here.
    """
    live = document("esp/auto-estat.json")
    data_path = Path("esp/auto-estat-dades.json")
    states = [live, document(data_path)] if data_path.exists() else [live]
    restored = [timestamp(s.get("accessRestoredAt")) for s in states if not s.get("accessHold")]
    latest_restore = max((t for t in restored if t), default=None)
    for state in states:
        if state.get("accessHold"):
            hold = timestamp(state.get("holdAt"))
            if not hold or not latest_restore or latest_restore <= hold:
                return True
    return False


def sport_window(sport, now):
    if sport == "he" and he_access_held():
        print("HE: pausa d'accés vigent; no es reactiva sense verificació", flush=True)
        return False
    return sport_phase(sport, now) == "live"


def ws_window(now):
    agenda = Path("ws/agenda.json")
    if not agenda.is_file():
        return False
    try:
        from sys import path as module_path
        module_path.insert(0, "worldskate")
        from push_production import read, window
        return bool(window(read(agenda)["rows"], now))
    except (ImportError, OSError, ValueError, KeyError) as error:
        print(f"::warning::WS: finestra no verificable: {error}", flush=True)
        return False


def ws_postmatch_due(now):
    """Wake WS recovery for new finals and tables not refreshed after them."""
    try:
        results = document("ws/resultats.json")["rows"]
        live = document("ws/directe.json")["rows"]
        def identity(row):
            return str(row.get("leagueId") or ""), str(row.get("matchId") or "")
        known = {identity(row) for row in results if row.get("status") == "FINAL"}
        for row in live:
            at = timestamp(row.get("scoreUpdatedAt"))
            if (row.get("status") == "FINAL" and row.get("scoreSource") == "WSE"
                    and identity(row)[1].isdigit() and identity(row) not in known
                    and at and timedelta(0) <= now - at <= timedelta(hours=6)):
                return True
        from sys import path as module_path
        module_path.insert(0, "worldskate")
        from postmatch import stale_tables, retry_available
        tables = Path("ws/classificacions.json")
        if tables.is_file():
            queue = Path("ws/auto-estat.json")
            pending = document(queue).get("pending", {}) if queue.is_file() else {}
            return any(retry_available(pending.get(f"standings:{league}:", {}), at.isoformat(), now)
                       for league, at in stale_tables({"rows": results}, document(tables), now).items())
    except LANE_ERRORS as error:
        print(f"::warning::WS Dades: finals no verificables: {error}", flush=True)
    return False


def nocturn_worker_active(now, sport=None):
    """Only block live imports that share data with an active night worker."""
    if not 1 <= now.astimezone(MADRID).hour < 7:
        return False
    history = api("actions/runs?status=in_progress&per_page=100")["workflow_runs"]
    for run in history:
        match = re.search(r"zonaok-nocturn-(hc|he|ws)-(agenda|actes|jugadors|classificacions|dades)\.yml(?:@|$)", str(run.get("path", "")))
        if match and (sport is None or match.group(1) == sport):
            return True
    return False


LANE_ERRORS = (OSError, ValueError, KeyError, TypeError, ImportError, subprocess.SubprocessError)


def safe_phase(sport, now):
    try:
        return sport_phase(sport, now)
    except LANE_ERRORS as error:
        print(f"::warning::{sport}: fase no verificable: {error}", flush=True)
        return "unknown"


def safe_window(sport, now):
    try:
        return sport_window(sport, now)
    except LANE_ERRORS as error:
        print(f"::warning::{sport}: finestra no verificable: {error}", flush=True)
        return False


def hc_score_capture_due(now):
    """Keep the wider match window for Push, but only launch a needed capture."""
    try:
        return any(hc_capture_due(read_rows("zonaok-tots-partits.json", "matches"), now))
    except LANE_ERRORS as error:
        print(f"::warning::HC: no es pot verificar si cal llegir el marcador: {error}",flush=True)
        return False


def hc_postmatch_work(now):
    """The supervisor is a watchdog, not the normal trigger for a new final."""
    from zonaok_hc_actes_lane import apply, load_feed
    from zonaok_live_finals import acta_retry_due, live_acta_pending, targets
    catalog = document("zonaok-tots-partits.json")
    catalog, _ = apply(catalog, load_feed(Path("."), catalog["season"]))
    try:
        retries = document("imports/actes-live-state.json").get("actaRetries", {})
    except FileNotFoundError:
        retries = {}
    pending = [row for row in catalog["matches"] if live_acta_pending(row,now)
              and acta_retry_due(retries.get(str(row.get("leagueId") or "")+"|"+str(row.get("matchId") or ""),{}),now)]
    print(f"HC Dades: {len(pending)} actes pendents i sense espera de reintent",flush=True)
    return bool(pending or targets(catalog,document("zonaok-classificacions.json"),now,include_yesterday=True))


def clock(slot, now):
    """Independent GitHub clock; maintenance/preparation never access federations."""
    phases = {sport: safe_phase(sport, now) for sport in ("hc", "he", "ws")}
    windows = {}
    for sport, phase in phases.items():
        windows[sport] = phase == "live" and safe_window(sport, now)
        if phase != slot:
            continue
        if slot != "live":
            history = runs(WORKFLOWS[sport][0])
            latest = history[0] if history else {}
            print(f"{sport}: {phase}; darrer torn={latest.get('id')} estat={latest.get('status')} conclusió={latest.get('conclusion')}", flush=True)
            if sport == "he":
                state = document("esp/auto-estat.json")
                print(f"HE: última captura={state.get('livePollAt')} pendents={len(state.get('pending') or {})} pausa accés={bool(state.get('accessHold'))}", flush=True)
            elif sport == "hc":
                source = document("zonaok-tots-partits.json").get("sources", {}).get("directe", {})
                print(f"HC: última captura={source.get('capturedAt')}", flush=True)
    if slot == "live":
        windows["push"] = "live" in phases.values()
        if windows["hc"]:
            windows["hc"] = hc_score_capture_due(now)
    if slot != "live" or not any(windows.values()):
        return
    for sport in ("hc", "he", "ws"):
        if windows[sport] and nocturn_worker_active(now, sport):
            windows[sport] = False
            print(f"{sport}: bloc nocturn actiu; les altres vies continuen", flush=True)
    report_freshness(windows, now)
    errors = []
    for name in stale_targets(windows, now):
        try:
            launch(name)
        except LANE_ERRORS as error:
            errors.append(f"{name}: {error}")
            print(f"::error::{name}: {error}", flush=True)
    if errors:
        raise RuntimeError("; ".join(errors))


def report_freshness(windows, now):
    """Expose source freshness separately from green workflow conclusions."""
    for name in ("hc", "he"):
        if not windows[name]:
            continue
        try:
            if name == "hc":
                raw = document("zonaok-tots-partits.json").get("sources", {}).get("directe", {})
                stamp = timestamp(raw.get("capturedAt"))
            else:
                stamp = timestamp(document("esp/auto-estat.json").get("livePollAt"))
            age = (now - stamp).total_seconds() / 60 if stamp else None
            if age is None or age >= 22:
                print(f"::warning::{name}: captura de marcadors endarrerida o sense data ({age!s} min)", flush=True)
            else:
                print(f"{name}: darrera captura de marcadors fa {age:.1f} min", flush=True)
        except (OSError, ValueError, KeyError) as error:
            print(f"::warning::{name}: frescor no verificable: {error}", flush=True)


def api(path):
    result = subprocess.check_output(["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}"], text=True, timeout=30)
    return json.loads(result)


def runs(workflow):
    return api(f"actions/workflows/{workflow}/runs?branch=main&per_page=30")["workflow_runs"]


# 26/12: lectura HC concentrada en un únic control adaptatiu i una agenda nocturna.
# Els supervisors compartits no poden disparar lectures HC addicionals.
# No afecta Push (dades publicades), HE, WS ni les execucions manuals explícites.
PAUSED_HC_DISPATCHES = frozenset({
    "zonaok-hc-import-live.yml",
    "zonaok-hc-agenda-recovery.yml",
    "zonaok-hc-data.yml",
    "zonaok-nocturn-hc-agenda.yml",
    "zonaok-nocturn-hc-actes.yml",
    "zonaok-nocturn-hc-classificacions.yml",
    "zonaok-nocturn-hc-jugadors.yml",
    "zonaok-auto-agenda.yml",
    "zonaok-auto-actes.yml",
    "zonaok-actes-live.yml",
    "zonaok-auto-directe.yml",
    "zonaok-classificacions-auto.yml",
})
# HE and WS each have their own fifteen-minute scheduled parent and post-match child.
PAUSED_HE_DISPATCHES = frozenset({
    "zonaok-he-auto.yml", "zonaok-he-data.yml",
    "zonaok-nocturn-he-agenda.yml", "zonaok-nocturn-he-actes.yml",
    "zonaok-nocturn-he-classificacions.yml", "zonaok-nocturn-he-jugadors.yml",
    "zonaok-nocturn-he-rescat.yml", "zonaok-nocturn-he-coordinador.yml",
})


PAUSED_WS_DISPATCHES = frozenset({
    "zonaok-ws-import-live.yml", "zonaok-ws-dades.yml",
    "zonaok-nocturn-ws-coordinador.yml", "zonaok-nocturn-ws-dades.yml",
    "zonaok-nocturn-ws-rescat.yml",
})


def dispatch(workflow, inputs=None):
    if workflow in PAUSED_HC_DISPATCHES or workflow in PAUSED_HE_DISPATCHES or workflow in PAUSED_WS_DISPATCHES:
        print(f"{workflow}: en pausa; no es demana cap execució", flush=True)
        return False
    command = ["gh", "workflow", "run", workflow, "--repo", os.environ["GITHUB_REPOSITORY"], "--ref", "main"]
    for field, value in (inputs or {}).items():
        command.extend(["-f", f"{field}={value}"])
    # Retry only transient GitHub failures, never authorization or validation failures.
    # After an ambiguous response, inspect the queue before submitting again.
    before = {str(r["id"]) for r in runs(workflow)}
    for attempt in range(3):
        try:
            subprocess.run(command, check=True, timeout=30, text=True, capture_output=True)
            print(f"{workflow}: execució sol·licitada", flush=True)
            return
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            diagnostic = str(getattr(error, "stderr", "") or "")
            transient = isinstance(error, subprocess.TimeoutExpired) or bool(re.search(r"HTTP (500|502|503|504)\\b", diagnostic))
            if not transient:
                print(f"::error::{workflow}: dispatch rebutjat: {diagnostic[:400]}", flush=True)
                raise
            time.sleep(8 * (attempt + 1))
            # Fail closed if history cannot be checked.
            history = runs(workflow)
            if any(str(r["id"]) not in before for r in history):
                print(f"{workflow}: nou run visible després de resposta ambigua; no es duplica", flush=True)
                return
            if attempt == 2:
                raise
            print(f"::warning::{workflow}: error transitori GitHub; reintent {attempt+2}/3", flush=True)


def recover_hc_agenda(now):
    """Supervisor fallback for delayed or omitted GitHub cron slots."""
    if not hc_agenda_recovery_due(now):
        return False
    recovery = "zonaok-hc-agenda-recovery.yml"
    for workflow in (recovery, "zonaok-auto-agenda.yml", "zonaok-nocturn-hc-agenda.yml"):
        for run in runs(workflow):
            if run.get("status") in ACTIVE:
                print(f"{workflow}: agenda activa o en cua; no es duplica", flush=True)
                return False
            at = timestamp(run.get("created_at"))
            if run.get("event") == "workflow_dispatch" and at and now - at < timedelta(minutes=45):
                print(f"{workflow}: petició d’agenda recent; no es duplica", flush=True)
                return False
    return dispatch(recovery) is not False


def launch(name, *, followup=False):
    workflow, inputs, _ = WORKFLOWS[name]
    existing = runs(workflow)
    # Never queue a second instance of the same workflow, even after an import.
    if any(run["status"] in ACTIVE for run in existing):
        print(f"{workflow}: ja actiu o en cua", flush=True)
        return
    # A new validated publication may contain new incidents even when the
    # previous Push run completed seconds ago. Keep the active-run guard,
    # but do not delay an idle, authorized delivery lane.
    if name in ("he", "he_data"):
        other = "he_data" if name == "he" else "he"
        if any(run["status"] in ACTIVE for run in runs(WORKFLOWS[other][0])):
            print(f"{workflow}: l'altre carril HE està actiu; es conserva el torn", flush=True)
            return
    if name == "ws_data" and any(run["status"] in ACTIVE for run in runs(WORKFLOWS["ws"][0])):
        print(f"{workflow}: WS Live actiu; es conserva el torn de dades", flush=True)
        return
    dispatch(workflow, inputs)


def hc_start_needs_isolated_push(history, previous, now):
    """Use the short HC start window only when HE incidents alone failed."""
    if previous is None:
        return False
    try:
        for row in read_rows("zonaok-tots-partits.json", "matches"):
            if row.get("iso") != now.astimezone(MADRID).date().isoformat():
                continue
            if FINAL.search(str(row.get("status") or "")):
                continue
            interval = match_interval(row, row, now)
            if interval and previous < interval[0] <= now and now - interval[0] <= timedelta(minutes=10):
                break
        else:
            return False
        for run in history[:2]:
            if run.get("conclusion") != "failure" or run.get("run_attempt") is None:
                return False
            jobs = api(f"actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs?per_page=100")["jobs"]
            by_name = {job["name"]: job for job in jobs}
            if len(by_name)!=len(jobs) or by_name.get("avisos", {}).get("conclusion")!="success":
                return False
            he = by_name.get("avisos-he", {})
            if he.get("conclusion")!="failure" or any(job.get("conclusion") not in ("success","skipped")
                                                      for name,job in by_name.items() if name!="avisos-he"):
                return False
            steps = {step["name"]: step["conclusion"] for step in he["steps"]}
            if (steps.get("Enviar avisos RFEP pel Worker compartit")!="success"
                    or {name for name,status in steps.items() if status=="failure"}
                    != {"Enviar incidències HE pel Worker compartit"}):
                return False
        return True
    except (subprocess.SubprocessError, OSError, ValueError, KeyError, TypeError, AttributeError):
        return False


def stale_targets(windows, now, primary=None):
    """Evaluate every lane on every wake; a missed cron must not lose a turn."""
    stale = []
    for name in ("push", "hc", "he", "ws", "hc_data", "he_data", "ws_data"):
        if not windows.get(name):
            continue
        workflow, _, _ = WORKFLOWS[name]
        try:
            history = runs(workflow)
        except (subprocess.SubprocessError, OSError, ValueError, KeyError) as error:
            print(f"::warning::{workflow}: no es pot verificar la cua; es manté la resta de carrils: {error}", flush=True)
            continue
        active = [run for run in history if run["status"] in ACTIVE]
        if active:
            for run in active:
                queued = timestamp(run.get("created_at"))
                if queued and now - queued >= timedelta(minutes=15):
                    print(f"::warning::{workflow}: execució {run['id']} encara activa o pendent passats 15 minuts")
            continue
        latest = history[0] if history else {}
        stamp = timestamp(latest.get("run_started_at")) or timestamp(latest.get("created_at"))
        age = now - stamp if stamp else None
        # A normal cron retains its stagger; other wakes recover overdue lanes.
        interval = timedelta(minutes=CADENCE[name], seconds=-15)
        if age is not None and age < interval:
            continue
        if latest.get("conclusion") in ("startup_failure", "action_required"):
            print(f"::warning::{workflow}: fallada estructural; cal intervenció, no es reintenta", flush=True)
            continue
        failures = len(history) >= 2 and all(r.get("conclusion") in FAILURES for r in history[:2])
        if failures and age is not None and age < timedelta(minutes=10 if name == "push" else 20):
            if name == "push" and hc_start_needs_isolated_push(history, stamp, now):
                print("Push HC: inici en termini; es conserva la pausa d’incidències HE", flush=True)
                stale.append("push_hc")
                continue
            print(f"::warning::{workflow}: dues fallades recents; reintent amb marge limitat", flush=True)
            continue
        stale.append(name)
    return stale


def scheduled_fallback_due(sport, now):
    """Independent cron backup; do not repeat a healthy coordinator turn."""
    workflow, _, _ = WORKFLOWS[sport]
    current = os.environ.get("GITHUB_RUN_ID", "")
    try:
        history = [run for run in runs(workflow)
                   if str(run.get("id")) != current]
    except (subprocess.SubprocessError, OSError, ValueError, KeyError) as error:
        # Keep the independent cron useful if the Actions history API is unavailable.
        # The workflow's existing concurrency lock still serializes its own runs.
        print(f"::warning::{workflow}: no es pot verificar la cua del cron de reserva: {error}", flush=True)
        return True
    if any(run.get("status") == "in_progress" for run in history):
        print(f"{workflow}: cron de reserva omès; ja hi ha una execució activa", flush=True)
        return False
    history = [run for run in history if run.get("status") == "completed" and run.get("conclusion") != "cancelled"]
    latest = history[0] if history else {}
    stamp = timestamp(latest.get("run_started_at")) or timestamp(latest.get("created_at"))
    age = now - stamp if stamp else None
    if latest.get("conclusion") in ("startup_failure", "action_required"):
        print(f"::warning::{workflow}: fallada estructural; cal intervenció", flush=True)
        return False
    if (len(history) >= 2 and all(r.get("conclusion") in FAILURES for r in history[:2])
            and age is not None and age < timedelta(minutes=20)):
        print(f"::warning::{workflow}: cron de reserva ajornat per dues fallades recents", flush=True)
        return False
    if (latest.get("conclusion") == "success" and age is not None
            and age < timedelta(minutes=CADENCE[sport], seconds=-15)):
        print(f"{workflow}: cron de reserva omès; torn recent del mateix import", flush=True)
        return False
    return True


def import_published():
    source = os.environ.get("IMPORT_WORKFLOW", "")
    stamp = timestamp(os.environ.get("IMPORT_STARTED_AT"))
    prefix = {"ZonaOK - HC Import Live": "ZonaOK HC Import Live:",
              "ZonaOK - HC Import Live · tick": "ZonaOK HC Import Live:",
              "ZonaOK - HE Import Live": "HE: publish validated automatic refresh block",
              "ZonaOK - WS Import Live": "WS: actualitzar el directe i les incidències oficials"}.get(source)
    if not prefix or not stamp:
        return False
    since = stamp.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return any(row["commit"]["message"].startswith(prefix)
               for row in api(f"commits?sha=main&since={since}&per_page=50"))


def fresh_successor(run, current, now):
    if str(run.get("id")) == str(current) or run.get("status") not in WAITING:
        return False
    stamp = timestamp(run.get("updated_at")) or timestamp(run.get("created_at"))
    if stamp is None or now - stamp >= timedelta(minutes=15):
        print(f"::warning::Coordinador successor obsolet ignorat: {run.get('id')}", flush=True)
        return False
    return True


def heartbeat():
    """Continue the GitHub-only cycle without relying on the next cron event.
    Stop outside the match window; allow one queued successor.
    """
    now = datetime.now(timezone.utc)
    if not any(safe_window(sport, now) for sport in ("hc", "he", "ws")):
        print("Finestra tancada: el cicle no es reencadena", flush=True)
        return
    time.sleep(120)
    now = datetime.now(timezone.utc)
    if not any(safe_window(sport, now) for sport in ("hc", "he", "ws")):
        return
    current = os.environ.get("GITHUB_RUN_ID")
    if not current:
        raise RuntimeError("Missing GITHUB_RUN_ID")
    # Allow one successor while another coordinator is running.
    # The workflow concurrency group serializes execution; avoid extra queued successors.
    if any(fresh_successor(run, current, datetime.now(timezone.utc)) for run in runs(COORDINATOR)):
        print("Ja hi ha un coordinador successor en cua", flush=True)
        return
    dispatch(COORDINATOR, {"recovery": "true"})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("coordinate", "supervise", "window", "heartbeat", "notify", "clock"))
    parser.add_argument("--sport", choices=("hc", "he"))
    parser.add_argument("--imports-only", action="store_true",
                        help="Recover HC and HE imports without dispatching Push")
    parser.add_argument("--scheduled-fallback", action="store_true")
    parser.add_argument("--capture-only", action="store_true", help="HC official capture only; retain independent published-data windows")
    parser.add_argument("--published-only", action="store_true", help="Only for offline Push; never grants importer access")
    parser.add_argument("--hc-push-only", action="store_true", help="HC scheduled notifications: confirmed kickoff to closing delivery only")
    parser.add_argument("--clock-slot", choices=("live", "prepare", "idle"), default="live")
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    if args.mode == "clock":
        clock(args.clock_slot, now)
        return
    if args.mode == "notify":
        launch("push", followup=True)
        return
    if args.mode == "heartbeat":
        heartbeat()
        return
    if args.mode == "window":
        enabled = sport_phase(args.sport, now) == "live" if args.published_only else sport_window(args.sport, now)
        if args.hc_push_only and args.sport == "hc":
            enabled = hc_push_window(read_rows("zonaok-tots-partits.json", "matches"), now)
        if enabled and args.capture_only and args.sport == "hc" and not args.published_only:
            enabled = any(hc_capture_due(read_rows("zonaok-tots-partits.json", "matches"), now))
        if enabled and args.scheduled_fallback:
            enabled = scheduled_fallback_due(args.sport, now)
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print(f"run={str(enabled).lower()}", file=output)
        print(f"{args.sport}: {'finestra oberta' if enabled else 'finestra tancada'}")
        return

    windows = {}
    errors = []
    for sport in ("hc", "he"):
        try:
            windows[sport] = sport_window(sport, now)
        except (OSError, ValueError, KeyError) as error:
            windows[sport] = False
            errors.append(f"{sport}: {error}")
        print(f"{sport}: {'finestra oberta' if windows[sport] else 'finestra tancada'}", flush=True)
    windows["ws"] = safe_window("ws", now)
    # Push consumes published data even if a same-lane import is blocked.
    windows["push"] = not args.imports_only and (windows["hc"] or safe_phase("he", now) == "live" or windows["ws"])
    night_blocked = {sport for sport in ("hc", "he", "ws") if nocturn_worker_active(now, sport)}
    for sport in night_blocked:
        windows[sport] = False
        print(f"{sport}: bloc nocturn actiu; les altres vies continuen", flush=True)
    hc_match_window = windows["hc"]
    if windows["hc"]:
        windows["hc"] = hc_score_capture_due(now)
    windows["hc_data"] = False
    windows["he_data"] = False
    windows["ws_data"] = "ws" not in night_blocked and ws_postmatch_due(now)
    if not Path(".github/zonaok-directe-only").exists():
        try:
            windows["hc_data"] = hc_match_window and hc_postmatch_work(now)
        except (OSError, ValueError, KeyError, TypeError, ImportError) as error:
            print(f"::warning::HC Dades: no es pot planificar: {error}",flush=True)
        try:
            from sys import path as module_path
            module_path.insert(0,"rfep")
            from auto_he_plan import recent_postmatch, stale_standings_leagues
            data_state = Path("esp/auto-estat-dades.json")
            state = document(data_state) if data_state.exists() else {}
            docs={n:document("esp/"+n+".json") for n in ("agenda","resultats","classificacions")}
            windows["he_data"] = windows["he"] and not he_access_held() and bool(state.get("pending") or stale_standings_leagues(docs,now) or (windows["he"] and any(recent_postmatch(r,now) for r in docs["resultats"]["rows"])))
        except (OSError, ValueError, KeyError, TypeError, ImportError) as error:
            print(f"::warning::HE Dades: no es pot planificar: {error}",flush=True)
    report_freshness(windows, now)
    cron = os.environ.get("CRON", "")
    primary = SLOTS.get(cron) if args.mode == "coordinate" else None
    try:
        targets = stale_targets(windows, now, primary)
    except (subprocess.SubprocessError, ValueError, KeyError) as error:
        raise SystemExit(f"No s'ha pogut comprovar la cua: {error}") from error
    print("Execucions pendents de torn:", ", ".join(targets) or "cap", flush=True)
    for name in targets:
        try:
            launch(name)
        except (subprocess.SubprocessError, ValueError, KeyError) as error:
            errors.append(f"{name}: {error}")
    # Imports also wake this coordinator. A verified publication can trigger
    # a priority push, but never a duplicate or an automatic structural retry.
    if (args.mode == "coordinate" and os.environ.get("GITHUB_EVENT_NAME") == "workflow_run"
            and windows["push"] and not {"push","push_hc"}.intersection(targets) and import_published()):
        try:
            history = runs(WORKFLOWS["push"][0])
            if not history or history[0].get("conclusion") not in FAILURES:
                launch("push", followup=True)
        except (subprocess.SubprocessError, ValueError, KeyError) as error:
            errors.append(f"push posterior a import: {error}")
    # HC Live itself requests the rapid acta turn after a new final. Do not
    # issue a second priority request on workflow_run; only recover a stale lane.
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main()
