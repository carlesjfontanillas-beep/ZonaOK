#!/usr/bin/env python3
"""Build a minimal catalogue from verified federation actas for ZonaOK annotations."""
import argparse
from collections import defaultdict, Counter
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import parse_qs, urlparse

SIDES = ("home", "away")
FECAPA = {"www.hoqueipatins.fecapa.cat", "hoqueipatins.fecapa.cat"}
REVIEW = {("4789", "152687"): "2026-12-12T20:15:00Z"}
PID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,80}")
NUM = re.compile(r"[0-9]{1,12}")

def read(file):
    if file.suffix == ".gz":
        with gzip.open(file, "rt", encoding="utf-8") as data:
            return json.load(data)
    return json.loads(file.read_text(encoding="utf-8"))

def norm(value):
    s = unicodedata.normalize("NFD", str(value or "")).upper()
    return " ".join(re.sub(r"[^A-Z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c))).split())

def equivalent_acta_name(actual, person):
    wanted = norm(person)
    parts = str(actual or "").split(",")
    return norm(actual) == wanted or (len(parts) == 2 and all(norm(p) for p in parts) and norm(parts[1] + " " + parts[0]) == wanted)

def num(v, scope=""):
    s = str(v or "").removeprefix(scope + ":")
    return s if NUM.fullmatch(s) else ""

def ids(row, scope):
    return num(row.get("leagueId"), scope), num(row.get("officialMatchId") or row.get("matchId"), scope)

def hc_id(row):
    u = urlparse(row.get("actaUrl") or "")
    q = parse_qs(u.query)
    if u.scheme != "https" or u.netloc not in FECAPA or any(len(q.get(k, [])) != 1 for k in ("liga", "partido")):
        return ("", "")
    return num(q["liga"][0]), num(q["partido"][0])

def final_scores(score):
    return len(score) == 2 and all(type(n) is int and 0 <= n <= 99 for n in score)

def roster(scope, rows):
    sides = {s: set() for s in SIDES}
    disputed = set()
    for p in rows:
        side = p.get("side")
        if p.get("position") != "goalkeeper" or side not in sides:
            continue
        pid = str(p.get("playerId") or "").removeprefix(scope + ":")
        if not PID.fullmatch(pid) or p.get("identityDisputed"):
            disputed.add(side)
        elif p.get("participation") != "did_not_play":
            sides[side].add(pid)
    collision = sides["home"] & sides["away"]
    if collision:
        return {}
    return {side: sorted(pids) for side, pids in sides.items() if side not in disputed and 2 <= len(pids) <= 8}

def hc(root):
    season = read(root / "zonaok-tots-partits.json")
    master = read(root / "imports/jugadors-master.json.gz")
    state = read(root / "imports/jugadors-maintenance-state.json").get("matches", {})
    if master.get("source") != "FECAPA":
        raise ValueError("invalid HC source")
    rosters = defaultdict(list)
    people = master["players"]
    for row in master["matchAppearances"].values():
        if row.get("position") != "goalkeeper":
            continue
        k = ids(row, "HC")
        official = norm(row.get("actaName"))
        person = norm(people.get(str(row.get("playerId")), {}).get("name"))
        conflict = REVIEW.get(k)
        wrong = not person or bool(official and not equivalent_acta_name(row.get("actaName"), person))
        if conflict and (not official or row.get("checkedAt", "") <= conflict):
            wrong = True
        rosters[k].append({**row, "identityDisputed": wrong})
    rows = season.get("matches", [])
    repeats = Counter(k for row in rows if all(k := hc_id(row)) and k in rosters)
    today = datetime.now(timezone.utc).date().isoformat()
    for row in rows:
        k = hc_id(row)
        if repeats[k] != 1:
            continue
        score = [row.get("homeScore"), row.get("awayScore")]
        st = state.get("|".join(k), {})
        status = norm(row.get("status"))
        iso = str(row.get("iso") or "")
        legacy = not status and bool(re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", iso)) and iso < today
        if not final_scores(score) or (not legacy and status not in {"FINAL", "FINALITZAT", "ACABAT"}):
            continue
        if st.get("status") != "verified" or (st.get("details") or {}).get("source") != "FECAPA":
            continue
        if k in REVIEW and st.get("checkedAt", "") <= REVIEW[k]:
            continue
        try:
            fingerprint = json.loads(st["fingerprint"])
        except (KeyError, TypeError, ValueError):
            continue
        if not isinstance(fingerprint, list) or fingerprint[:2] != score or len(fingerprint) < 4 or str(fingerprint[2]).lower() not in (("", "final") if legacy else ("final",)) or fingerprint[3] != "available":
            continue
        allowed = roster("HC", rosters[k])
        if allowed:
            yield "HC|" + "|".join(k), {"scores": score, "roster": allowed}

def other(root, scope, folder, source):
    reports = read(root / folder / "actes.json")
    results = read(root / folder / "resultats.json")
    if reports.get("source") != source or results.get("source") != source:
        raise ValueError("invalid " + scope + " source")
    final = defaultdict(set)
    for row in results.get("rows", []):
        score = [row.get("homeScore"), row.get("awayScore")]
        if final_scores(score):
            final[ids(row, scope)].add(tuple(score))
    rows = reports.get("rows", [])
    repeats = Counter(ids(row, scope) for row in rows)
    for row in rows:
        k = ids(row, scope)
        if not all(k) or repeats[k] != 1 or (scope == "HE" and row.get("officialValidated") is not True):
            continue
        report = row.get("official" if scope == "HE" else "report") or {}
        checks = [report.get("scoreCheck", {}).get(s, {}) for s in SIDES]
        score = [c.get("teamScore") for c in checks]
        if report.get("validated") is not True or not final_scores(score) or any(c.get("matches") is not True for c in checks):
            continue
        if final[k] and final[k] != {tuple(score)}:
            continue
        allowed = roster(scope, report.get("rows", []))
        if allowed:
            yield scope + "|" + "|".join(k), {"scores": score, "roster": allowed}

def build(root):
    groups = {}
    for scope, rows in (("HC", hc(root)), ("HE", other(root, "HE", "esp", "RFEP")),
                        ("WS", other(root, "WS", "ws", "WSE"))):
        # A missing or invalid source disables only that scope.
        try:
            groups[scope] = dict(rows)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            print(scope, "not published:", type(exc).__name__)
    return {"schema": "zonaok-editable-keepers-v1", "matches": dict(sorted((k, v) for g in groups.values() for k, v in g.items()))}

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--root", type=Path, default=Path("."))
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    packet = build(args.root)
    args.output.write_text(json.dumps(packet, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Actes editables:", dict(Counter(k.split("|")[0] for k in packet["matches"])))
