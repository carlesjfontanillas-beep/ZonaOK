#!/usr/bin/env python3
"""Gate the match cycle and submit bounded GitHub Actions dispatches."""
import argparse
import json
import os
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

MADRID = ZoneInfo("Europe/Madrid")
EXCLUDED = re.compile(r"AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT", re.I)
LIVE = re.compile(r"EN JOC|EN DIRECTE|EN JUEGO|LIVE|PLAYING|PER[IÍ]OD[EO]|DESCANS", re.I)
FINAL = re.compile(r"\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b", re.I)
SLOTS = {
    "*/5 * * * *": "push",
    "3,13,23,33,43,53 * * * *": "hc",
    "8,18,28,38,48,58 * * * *": "he",
}
WORKFLOWS = {
    "push": ("zonaok-push-events.yml", {"test_scenario": "scheduled_now", "event_source": "directe", "match_cycle_only": "true"}, 12),
    "hc": ("zonaok-hc-import-live.yml", {"mode": "tick", "publish": "true", "match_cycle_only": "true"}, 22),
    "he": ("zonaok-he-auto.yml", {"mode": "directe", "match_cycle_only": "true"}, 22),
}
WAITING = {"queued", "pending", "requested", "waiting"}
ACTIVE = WAITING | {"in_progress"}
COORDINATOR = "zonaok-start-import-cycle.yml"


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


def eligible(fixture, observation, now):
    status = str(observation.get("status") or fixture.get("status") or "")
    if EXCLUDED.search(status) or EXCLUDED.search(str(fixture.get("status") or "")):
        return False
    if fixture.get("scheduleConfirmed") is False or fixture.get("dateProvisional") or fixture.get("timeProvisional"):
        return False
    if not fixture.get("time") or fixture["time"] == "00:00":
        return False
    try:
        start = datetime.strptime(f"{fixture.get('iso')} {fixture['time']}", "%Y-%m-%d %H:%M").replace(tzinfo=MADRID)
    except ValueError:
        return False
    elapsed = now - start
    if elapsed < -timedelta(hours=1):
        return False
    if FINAL.search(status):
        for field in ("finalDetectedAt", "scoreUpdatedAt", "capturedAt", "lastDirecteAt"):
            end = timestamp(observation.get(field))
            if end and start <= end <= now and end - start <= timedelta(hours=6):
                return now - end <= timedelta(hours=1)
    if LIVE.search(status):
        seen = timestamp(observation.get("lastDirecteAt") or observation.get("capturedAt"))
        if seen and start <= seen <= now and now - seen <= timedelta(minutes=25):
            return True
    # Until a final is verified, allow 105 minutes of play and one hour to recover the result.
    return elapsed <= timedelta(minutes=165)


def sport_window(sport, now):
    if sport == "hc":
        return any(eligible(row, row, now) for row in read_rows("zonaok-tots-partits.json", "matches"))
    if document("esp/auto-estat.json").get("accessHold"):
        return False
    observations = {key(row): row for row in read_rows("esp/directe.json", "rows")}
    for row in read_rows("esp/resultats.json", "rows"):
        if FINAL.search(str(row.get("status") or "")):
            observations[key(row)] = row
    return any(eligible(row, observations.get(key(row), row), now)
               for row in read_rows("esp/agenda.json", "rows"))


def api(path):
    result = subprocess.check_output(["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}"], text=True, timeout=30)
    return json.loads(result)


def runs(workflow):
    return api(f"actions/workflows/{workflow}/runs?branch=main&per_page=30")["workflow_runs"]


def dispatch(workflow, inputs=None):
    command = ["gh", "workflow", "run", workflow, "--repo", os.environ["GITHUB_REPOSITORY"], "--ref", "main"]
    for field, value in (inputs or {}).items():
        command.extend(["-f", f"{field}={value}"])
    subprocess.run(command, check=True, timeout=30)
    print(f"{workflow}: execució sol·licitada", flush=True)


def launch(name, *, followup=False):
    workflow, inputs, _ = WORKFLOWS[name]
    existing = runs(workflow)
    blocked = WAITING if followup else ACTIVE
    if any(run["status"] in blocked for run in existing):
        return
    dispatch(workflow, inputs)


def stale_targets(windows, now):
    stale = []
    for name in ("push", "hc", "he"):
        if not windows[name]:
            continue
        workflow, _, grace = WORKFLOWS[name]
        history = runs(workflow)
        active = [run for run in history if run["status"] in ACTIVE]
        if active:
            for run in active:
                queued = timestamp(run.get("created_at"))
                if queued and now - queued >= timedelta(minutes=25):
                    print(f"::warning::{workflow}: execució {run['id']} encara activa o pendent passats 25 minuts")
            continue
        latest_ok = next((stamp for row in history if row.get("conclusion") == "success"
                          if (stamp := timestamp(row.get("updated_at")))), None)
        latest = timestamp(history[0]["created_at"]) if history else None
        retry = timedelta(minutes=5 if name == "push" else 10)
        if (not latest_ok or now - latest_ok >= timedelta(minutes=grace)) and (not latest or now - latest >= retry):
            stale.append(name)
    return stale


def import_published():
    source = os.environ.get("IMPORT_WORKFLOW", "")
    stamp = timestamp(os.environ.get("IMPORT_STARTED_AT"))
    prefix = {"ZonaOK - HC Import Live": "ZonaOK HC Import Live:",
              "ZonaOK - HE Import Live": "HE: publish validated automatic refresh block"}.get(source)
    if not prefix or not stamp:
        return False
    since = stamp.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return any(row["commit"]["message"].startswith(prefix)
               for row in api(f"commits?sha=main&since={since}&per_page=50"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("coordinate", "supervise", "window"))
    parser.add_argument("--sport", choices=("hc", "he"))
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    if args.mode == "window":
        enabled = sport_window(args.sport, now)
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
    windows["push"] = windows["hc"] or windows["he"]

    if args.mode == "supervise":
        stale = stale_targets(windows, now)
        print("Execucions a recuperar:", ", ".join(stale) or "cap")
        if stale and not any(run["status"] in ACTIVE for run in runs(COORDINATOR)):
            dispatch(COORDINATOR, {"recovery": "true"})
    elif os.environ.get("GITHUB_EVENT_NAME") == "workflow_run":
        if windows["push"] and import_published():
            launch("push", followup=True)
    else:
        cron = os.environ.get("CRON", "")
        if os.environ.get("RECOVERY") == "true":
            targets = stale_targets(windows, now)
        elif cron:
            targets = [SLOTS[cron]]
        else:
            targets = ["push", "hc", "he"]
        for name in targets:
            if windows[name]:
                try:
                    launch(name)
                except (subprocess.SubprocessError, ValueError) as error:
                    errors.append(f"{name}: {error}")
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main()
