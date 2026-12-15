#!/usr/bin/env python3
"""Replay a captured acta delta on the latest main, failing closed on conflicts."""
import gzip
import json
import re
import sys
from pathlib import Path
from collections import Counter

MISSING = object()
IDENTITY = ("iso", "time", "competition", "home", "away")
SCORES = ("homeScore", "awayScore")
FIELDS = frozenset(("leagueId", "matchId", "actaUrl", "actaState", "actaCheckedAt",
                    "homeScore", "awayScore", "scoreSource", "scoreUpdatedAt"))
CATALOG = "zonaok-tots-partits.json"
MASTER = "imports/jugadors-master.json.gz"
STATE = "imports/jugadors-maintenance-state.json"
CONTROL = "imports/actes-live-state.json"

class Conflict(ValueError):
    pass

def merge(base, captured, current, *, master=False, key=""):
    if captured == base:
        return current
    if current == captured or current == base:
        return captured
    if isinstance(captured, dict) and isinstance(current, dict) and (base is MISSING or isinstance(base, dict)):
        old = {} if base is MISSING else base
        result = dict(current)
        for k in old.keys() | captured.keys():
            b, a, c = old.get(k, MISSING), captured.get(k, MISSING), current.get(k, MISSING)
            if master and a is MISSING:
                # A freshly validated complete acta may remove a superseded
                # match appearance (and an orphan player).  Reject concurrent
                # edits rather than restoring the stale row or losing new data.
                if key in ("matchAppearances", "players"):
                    if c is MISSING or c == b:
                        result.pop(k, None)
                    else:
                        raise Conflict("concurrent change in corrected acta")
                continue  # Other master fields remain add-only.
            try:
                value = merge(b, a, c, master=master, key=k)
            except Conflict as exc:
                raise Conflict(f"{k}: {exc}") from exc
            if value is MISSING:
                result.pop(k, None)
            else:
                result[k] = value
        return result
    if master and key == "nameVariants" and isinstance(captured, list) and isinstance(current, list):
        if all(isinstance(v, str) for v in captured + current):
            return sorted(set(captured + current))
    if key in ("actaCheckedAt", "scoreUpdatedAt") and all(isinstance(v, str) for v in (captured, current)):
        # Concurrent checks can advance timestamps without changing evidence.
        # Actual score, ID and acta-state disagreements still fail closed.
        from datetime import datetime
        if all(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)", v) for v in (captured, current)):
            try:
                return max((captured, current), key=lambda v: datetime.fromisoformat(v.replace("Z", "+00:00")))
            except ValueError:
                pass
    if master and key in ("firstSeenAt", "lastSeenAt") and all(isinstance(v, str) for v in (captured, current)):
        # Both producers use ISO UTC timestamps.
        if all(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)", v) for v in (captured, current)):
            from datetime import datetime
            return (min if key == "firstSeenAt" else max)((captured, current), key=lambda v: datetime.fromisoformat(v.replace("Z", "+00:00")))
    raise Conflict("overlapping edits in captured data" + (f" ({key})" if key else ""))

def merge_acta_snapshot(old, new, latest):
    """Allow concurrent checks of identical evidence; never blend different statistics."""
    if new == old:
        return latest
    if new is MISSING:
        raise Conflict("concurrent change in same acta statistics")
    if latest == old or latest == new:
        return new
    if isinstance(new, dict) and isinstance(latest, dict):
        if {k:v for k,v in new.items() if k != "checkedAt"} == {k:v for k,v in latest.items() if k != "checkedAt"}:
            from datetime import datetime
            times = (new.get("checkedAt"), latest.get("checkedAt"))
            if all(isinstance(v, str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)", v) for v in times):
                try:
                    return max((new, latest), key=lambda v: datetime.fromisoformat(v["checkedAt"].replace("Z", "+00:00")))
                except ValueError:
                    pass
    raise Conflict("concurrent change in same acta statistics")


def fixture_key(row):
    return tuple(row.get(k) for k in IDENTITY)

def merge_catalog(base, captured, current):
    before, after, latest = base["matches"], captured["matches"], current["matches"]
    if len(before) != len(after):
        raise Conflict("capture changed fixture count")
    result = list(latest)
    counts = Counter(fixture_key(r) for r in before)
    current_counts = Counter(fixture_key(r) for r in latest)
    index = {fixture_key(r): i for i, r in enumerate(latest)}
    official = Counter((str(r.get("leagueId") or ""), str(r.get("matchId") or "")) for r in latest)
    changed = 0
    for b, a in zip(before, after):
        if b == a:
            continue
        k = fixture_key(b)
        if fixture_key(a) != k or counts[k] != 1 or current_counts[k] != 1:
            raise Conflict("fixture identity changed or ambiguous")
        i = index[k]
        c = result[i]
        delta = {f for f in b.keys() | a.keys() if b.get(f, MISSING) != a.get(f, MISSING)}
        if not delta <= FIELDS:
            raise Conflict("capture modified unrelated fixture fields")
        if tuple(c.get(f) for f in SCORES) not in (tuple(b.get(f) for f in SCORES), tuple(a.get(f) for f in SCORES)):
            raise Conflict("concurrent score correction")
        if re.search(r"AJORN|APLAZ|SUSP|CANCEL|ANUL", str(c.get("status", "")), re.I):
            raise Conflict("fixture no longer eligible")
        for f in ("leagueId", "matchId"):
            if c.get(f) and a.get(f) and str(c[f]) != str(a[f]):
                raise Conflict("official fixture ID changed")
        row = dict(c)
        # A verified closed acta outranks a concurrent provisional live state.
        # Never choose between differing scores or IDs (guards above).
        official_source = "FECAPA:acta_oficial"
        same_score = tuple(a.get(f) for f in SCORES) == tuple(c.get(f) for f in SCORES)
        captured_official = a.get("actaState") == "available" and a.get("scoreSource") == official_source
        current_official = c.get("actaState") == "available" and c.get("scoreSource") == official_source
        authoritative = None
        if same_score and captured_official != current_official:
            authoritative = a if captured_official else c
        # Administrative decisions are not provisional and must never be overridden.
        if "administrative" in (a.get("actaState"), c.get("actaState")):
            authoritative = None
        for f in delta:
            if authoritative is not None and f in ("scoreSource", "scoreUpdatedAt", "actaState", "actaCheckedAt"):
                if f in authoritative:
                    row[f] = authoritative[f]
                continue
            if (f == "actaState" and a.get(f) == "available"
                    and c.get(f) in (None, "", "pending", "missing", "unknown", "unavailable")
                    and same_score):
                row[f] = "available"
                continue
            if f in ("actaCheckedAt", "scoreUpdatedAt") and b.get(f) != c.get(f) and a.get(f) != c.get(f):
                evidence = ("actaState", "actaUrl", "leagueId", "matchId") if f == "actaCheckedAt" else ("homeScore", "awayScore", "scoreSource")
                before_evidence = tuple(b.get(k) for k in evidence)
                captured_evidence = tuple(a.get(k) for k in evidence)
                current_evidence = tuple(c.get(k) for k in evidence)
                if captured_evidence != current_evidence:
                    # A timestamp-only refresh must not veto an actual evidence
                    # update on the other side. Keep the timestamp belonging
                    # to the evidence that will survive the three-way merge.
                    if current_evidence == before_evidence:
                        row[f] = a[f]
                        continue
                    if captured_evidence == before_evidence:
                        continue
                    raise Conflict(f"concurrent timestamp for different evidence ({f})")
            value = merge(b.get(f, MISSING), a.get(f, MISSING), c.get(f, MISSING), key=f)
            if value is MISSING:
                raise Conflict("capture removed fixture field")
            row[f] = value
        if c.get("actaState") == "available" and row.get("actaState") != "available":
            raise Conflict("verified acta would be lost")
        oldid = (str(c.get("leagueId") or ""), str(c.get("matchId") or ""))
        newid = (str(row.get("leagueId") or ""), str(row.get("matchId") or ""))
        if newid != oldid:
            if all(newid) and official[newid]:
                raise Conflict("duplicate official fixture ID")
            official[oldid] -= 1
            official[newid] += 1
        result[i] = row
        changed += 1
    return {**current, "matches": result}, changed

def read(root, name):
    p = root / name
    if name == CONTROL and not p.exists():
        return {}
    if name.endswith(".gz"):
        with gzip.open(p, "rt", encoding="utf-8") as f:
            return json.load(f)
    return json.loads(p.read_text(encoding="utf-8"))

def write(root, name, value):
    p = root / name
    p.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(value, ensure_ascii=False, separators=(",", ":") if name.endswith(".gz") else None)
    if name.endswith(".gz"):
        p.write_bytes(gzip.compress(raw.encode("utf-8"), mtime=0))
    else:
        p.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def main(base, captured, current, *, isolated=False):
    from zonaok_fecapa_unificat import score_tuple, utc_now, write_compatibility
    from zonaok_jugadors_auto import verify_master
    latest = read(current, CATALOG)
    if isolated:
        from zonaok_hc_actes_lane import FEED, apply, capture, load_feed
        feed = load_feed(current, latest["season"])
        latest, _ = apply(latest, feed)
    catalog, changed = merge_catalog(read(base, CATALOG), read(captured, CATALOG), latest)
    master = merge(*(read(root, MASTER) for root in (base, captured, current)), master=True)
    # Maintenance match snapshots are atomic: do not mix two different
    # fingerprints, statuses or statistic revisions of the same official acta.
    states = [read(root, STATE) for root in (base, captured, current)]
    b, a, c = states
    state = merge({k:v for k,v in b.items() if k != "matches"},
                  {k:v for k,v in a.items() if k != "matches"},
                  {k:v for k,v in c.items() if k != "matches"})
    bm, am, cm = (d.get("matches", {}) for d in states)
    matches = dict(cm)
    for k in bm.keys() | am.keys():
        old, new, current_match = bm.get(k, MISSING), am.get(k, MISSING), cm.get(k, MISSING)
        if new == old:
            continue
        matches[k] = merge_acta_snapshot(old, new, current_match)
    state["matches"] = matches
    control = merge(*(read(root, CONTROL) for root in (base, captured, current)))
    verify_master(master)
    latest_master = read(current, MASTER)
    for section in ("players", "memberships", "matchAppearances"):
        if not latest_master[section].keys() <= master[section].keys():
            raise Conflict("player records would be lost")
    if len(master["players"]) == 0 or len(master["matchAppearances"]) == 0:
        raise Conflict("empty player master")
    catalog["updatedAt"] = utc_now()
    rows = catalog["matches"]
    catalog["stats"] = {**catalog.get("stats", {}), "total": len(rows),
        "withScores": sum(bool(score_tuple(r)) for r in rows),
        "withActaLinks": sum(bool(r.get("actaUrl")) for r in rows),
        "verifiedActes": sum(r.get("actaState") == "available" for r in rows)}
    if isolated:
        feed, pushed, waiting_score = capture(latest, catalog, feed)
        if pushed:
            write(current, FEED, feed)
        print(f"Actes HC al fitxer propi: {pushed}; esperen un marcador coincident: {waiting_score}")
    else:
        write(current, CATALOG, catalog)
    write(current, MASTER, master)
    write(current, STATE, state)
    write(current, CONTROL, control)
    if not isolated:
        write_compatibility(catalog)
    print("Actes live: captura reutilitzada; partits modificats:", changed)

if __name__ == "__main__":
    try:
        args = sys.argv[1:]
        isolated = "--isolated" in args
        main(*(Path(p) for p in args if p != "--isolated"), isolated=isolated)
    except Conflict as exc:
        sys.exit("Publicació conservadora: " + str(exc))
