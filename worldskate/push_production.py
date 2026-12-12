"""Detect WS notifications exclusively from official data published by the importers."""
import argparse
import hashlib
import json
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from bootstrap import LEAGUES, ROOT

COMPETITIONS = dict(zip(LEAGUES, (
    "WSE CHAMPIONS LEAGUE MEN", "WSE CHAMPIONS LEAGUE WOMEN",
    "WSE CUP MEN", "WSE CUP WOMEN",
)))
MADRID = ZoneInfo("Europe/Madrid")
INCIDENTS = {"goal", "card", "directFoul", "penaltyShot"}
STOP = re.compile(r"AJORN|APLAZ|POSTPON|SUSP|CANCEL|ANUL", re.I)


def instant(value):
    try:
        dt = datetime.fromisoformat(value)
        return dt if dt.utcoffset() is not None else None
    except (TypeError, ValueError):
        return None


def kickoff(row):
    if (row.get("scheduleConfirmed") is not True or row.get("dateProvisional")
            or row.get("timeProvisional") or STOP.search(str(row.get("status", "")))):
        return None
    if row.get("startAt"):
        return instant(row["startAt"])
    try:
        # Match the schedule displayed by ZonaOK, as for the HC/HE agenda.
        wall = datetime.strptime(row["iso"] + " " + row["time"], "%Y-%m-%d %H:%M")
        first, second = (wall.replace(tzinfo=MADRID, fold=i) for i in (0, 1))
        if first.utcoffset() == second.utcoffset():
            return first
    except (KeyError, TypeError, ValueError):
        pass
    return None


def public_fixture(row):
    league = str(row.get("leagueId", ""))
    fields = ("iso", "time", "home", "away")
    if league not in COMPETITIONS or row.get("federation") != "WS":
        return None
    if not all(isinstance(row.get(k), str) and 0 < len(row[k].strip()) <= 180 for k in fields):
        return None
    f = {key: row[key] for key in fields}
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", f["iso"]) or not re.fullmatch(r"\d{2}:\d{2}", f["time"]):
        return None
    mid = str(row.get("matchId") or "")
    return dict(f, leagueId=league, matchId=mid if mid.isdigit() else "",
                competition=COMPETITIONS[league], federation="WS")


def pair(row):
    return (str(row.get("leagueId", "")), str(row.get("round") or ""),
            str(row.get("home", "")).upper(), str(row.get("away", "")).upper())


def exact(row):
    league, _, home, away = pair(row)
    return league, row.get("iso"), row.get("time"), home, away


def event_id(*parts):
    return hashlib.sha256(json.dumps(["WS", *parts], ensure_ascii=False).encode()).hexdigest()


def event(kind, fixture, at, identity, **extra):
    return dict(extra, event=kind, fixture=fixture, observedAt=at.isoformat(),
                eventId=event_id(kind, identity), source="WSE", federation="WS")


def read(path):
    doc = json.loads(path.read_text(encoding="utf-8"))
    if (doc.get("source"), doc.get("federation")) != ("WSE", "WS") or not isinstance(doc.get("rows"), list):
        raise ValueError(f"{path.name}: invalid WS envelope")
    return doc


def window(rows, now):
    return [r for r in rows if public_fixture(r) and (at := kickoff(r))
            and at - timedelta(hours=1) <= now < at + timedelta(hours=3)]


def has_unconsolidated_final(agenda, results, live, now):
    """Require a uniquely identified official final still missing from results."""
    from urllib.parse import urlsplit, parse_qs
    agenda_counts = Counter(exact(r) for r in agenda if public_fixture(r))
    official_ids = {exact(r): str(r.get("matchId") or "") for r in agenda if public_fixture(r)}
    completed = {exact(r) for r in results if r.get("status") == "FINAL"}
    for r in live:
        key, mid, league = exact(r), str(r.get("matchId") or ""), str(r.get("leagueId") or "")
        if (key in completed or agenda_counts[key] != 1 or not mid.isdigit()
                or official_ids.get(key) != mid or r.get("status") != "FINAL"
                or r.get("scoreSource") != "WSE"
                or not all(type(r.get(k)) is int and r[k] >= 0
                           for k in ("homeScore", "awayScore"))):
            continue
        start = kickoff(r)
        if start is None or not timedelta() <= now - start <= timedelta(days=2):
            continue
        if instant(r.get("scoreUpdatedAt")) is None:
            continue
        url = urlsplit(str(r.get("actaUrl") or ""))
        query = parse_qs(url.query)
        if (url.scheme == "https"
                and url.hostname in ("www.wse.sidgad.com", "wse.sidgad.com")
                and query.get("liga") == [league]
                and query.get("partido") == [mid]):
            return True
    return False


def collect(agenda, results, live, incidents, now, prior=None, schedule_observed=None):
    official_finals = {exact(r) for r in results + live if r.get("status") == "FINAL"}
    old_rows = {pair(r): r for r in prior or []}
    old_counts = Counter(map(pair, prior or []))
    current_counts = Counter(map(pair, agenda))
    out = []
    for row in agenda:
        f, start = public_fixture(row), kickoff(row)
        if not f or not start:
            continue
        if exact(row) not in official_finals and -timedelta(hours=1) <= now - start < timedelta(minutes=45):
            out.append(event("start", f, start, exact(row), startSource="Agenda"))
        key = pair(row)
        old = old_rows.get(key)
        if not (old and current_counts[key] == old_counts[key] == 1 and f["matchId"] and
                f["matchId"] == (public_fixture(old) or {}).get("matchId") and kickoff(old) and
                (old["iso"], old["time"]) != (row["iso"], row["time"]) and start > now):
            continue
        changed = schedule_observed
        if changed and timedelta() <= now - changed < timedelta(hours=3):
            f = dict(f, previousIso=old["iso"], previousTime=old["time"])
            out.append(event("scheduleChange", f, changed, (exact(old), exact(row))))

    active = {exact(r): r for r in window(agenda, now)}
    for group in incidents:
        row = group.get("fixture") or {}
        f = public_fixture(row)
        if not f or not f["matchId"] or exact(row) not in active:
            continue
        for inc in group.get("incidents", []):
            at = instant(inc.get("observedAt"))
            kind = inc.get("event")
            if (kind not in INCIDENTS or not at or not timedelta() <= now - at < timedelta(hours=3)
                    or at < kickoff(active[exact(row)]) or inc.get("team") not in (f["home"], f["away"])
                    or not re.fullmatch(r"[a-f0-9]{64}", str(inc.get("eventId", "")))):
                continue
            extra = {k: inc[k] for k in ("period", "matchClock", "team", "player", "score", "cardType", "outcome") if k in inc}
            out.append(event(kind, f, at, (f["leagueId"], f["matchId"], inc["eventId"]), **extra))
    for row in results + live:
        f, at = public_fixture(row), instant(row.get("scoreUpdatedAt"))
        if (row.get("status") != "FINAL" or row.get("scoreSource") != "WSE" or not f or not f["matchId"]
                or exact(row) not in active or not at or not kickoff(active[exact(row)]) <= at <= now
                or now - at >= timedelta(hours=3)):
            continue
        if not all(type(row.get(k)) is int and row[k] >= 0 for k in ("homeScore", "awayScore")):
            continue
        f.update(homeScore=row["homeScore"], awayScore=row["awayScore"])
        out.append(event("finish", f, at, (f["leagueId"], f["matchId"])))
    return list({e["eventId"]: e for e in out}.values())


def smoke(now, run_id, team, league):
    if league not in LEAGUES or not team.strip() or not run_id.isdigit():
        raise ValueError("WS smoke requires a real WS favorite and a GitHub run ID")
    local = now.astimezone(MADRID)
    f = dict(iso=local.date().isoformat(), time=local.strftime("%H:%M"), home=team,
             away="EQUIP FICTICI", competition="WS · PARTIT FICTICI", leagueId=league,
             matchId="", federation="WS")
    return event("start", f, now, ("fictional", run_id), startSource="Agenda", test=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--output", type=Path, default=Path("ws-push.json"))
    p.add_argument("--previous-agenda", type=Path)
    p.add_argument("--agenda-change-observed-at")
    p.add_argument("--gate", action="store_true")
    p.add_argument("--smoke", nargs=3, metavar=("RUN_ID", "TEAM", "LEAGUE"))
    args = p.parse_args()
    now = datetime.now(timezone.utc)
    if args.smoke:
        rows = [smoke(now, *args.smoke)]
    else:
        agenda, results, live, incidents = (read(args.root / (name + ".json")) for name in
                                             ("agenda", "resultats", "directe", "incidencies-directe"))
        active = window(agenda["rows"], now)
        if args.gate:
            finals = {exact(r) for r in results["rows"] + live["rows"]
                      if r.get("status") == "FINAL" and r.get("scoreSource") == "WSE"}
            due = any(kickoff(r) <= now + timedelta(minutes=15) and exact(r) not in finals for r in active)
            # Finish persisting a previously verified final even if no live
            # matches remain. No additional WSE request is necessary.
            due = due or has_unconsolidated_final(agenda["rows"], results["rows"],
                                                   live["rows"], now)
            print("run=" + str(due).lower())
            return
        prior = read(args.previous_agenda)["rows"] if args.previous_agenda else None
        rows = collect(agenda["rows"], results["rows"], live["rows"], incidents["rows"], now, prior,
                       instant(args.agenda_change_observed_at))
    args.output.write_text(json.dumps({"schema": "zonaok-push-event-batch-v1", "season": "2026/2027", "events": rows}, ensure_ascii=False))
    print("WS push candidates:", dict(Counter(r["event"] for r in rows)))


if __name__ == "__main__":
    main()
