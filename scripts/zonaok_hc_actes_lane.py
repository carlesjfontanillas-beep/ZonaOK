"""Combine independently published HC match and act feeds in a disposable snapshot."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

from zonaok_actes_live_publish import CATALOG, IDENTITY, SCORES, fixture_key, write, read

FEED = "zonaok-actes-verificades-hc.json"
SCHEMA = "zonaok-hc-actes-lane-v1"
HOLD = re.compile(r"AJORN|APLAZ|SUSP|CANCEL|ANUL|EN JOC|EN DIRECT|LIVE|PLAYING", re.I)
FIELDS = ("leagueId", "matchId", "actaUrl", "actaCheckedAt", "actaState")


def hc(row):
    return not any(str(row.get(k, "")).upper() in ("HE", "WS", "RFEP", "WSE")
                   for k in ("source", "federation"))


def key(row):
    return json.dumps(fixture_key(row), separators=(",", ":"), ensure_ascii=False)


def ids(row):
    return tuple(str(row.get(k) or "") for k in ("leagueId", "matchId"))


def valid(record):
    lid, mid = ids(record)
    if not re.fullmatch(r"\d{4,6}", lid) or not re.fullmatch(r"\d{4,10}", mid):
        return False
    if not all(type(record.get(k)) is int and record[k] >= 0 for k in SCORES):
        return False
    try:
        p = urlsplit(record.get("actaUrl") or "")
        q = parse_qs(p.query)
        return (p.scheme == "https" and p.netloc in ("www.hoqueipatins.fecapa.cat", "hoqueipatins.fecapa.cat")
                and q.get("liga") == [lid] and q.get("partido") == [mid])
    except ValueError:
        return False


def load_feed(root, season):
    path = root / FEED
    if not path.exists():
        return {"schema": SCHEMA, "season": season, "fixtures": {}}
    data = read(root, FEED)
    if data.get("schema") != SCHEMA or not isinstance(data.get("fixtures"), dict):
        raise ValueError("HC acta feed has an incompatible format")
    if data.get("season") != season:
        return {"schema": SCHEMA, "season": season, "fixtures": {}}
    return data


def apply(catalog, feed):
    rows = catalog["matches"]
    if feed["season"] != catalog["season"] or not feed["fixtures"]:
        return catalog, 0
    slots = Counter(key(r) for r in rows if hc(r))
    official = Counter(ids(r) for r in rows if hc(r) and all(ids(r)))
    feed_ids = Counter(ids(r) for r in feed["fixtures"].values())
    output, changes = [], 0
    for row in rows:
        result = row
        record = feed["fixtures"].get(key(row)) if hc(row) else None
        if (record and slots[key(row)] == 1 and valid(record)
                and any(record.get(k) != row.get(k) for k in FIELDS if k in record)
                and not HOLD.search(str(row.get("status", "")))
                and row.get("actaState") != "administrative"
                and all(row.get(k) == record[k] for k in SCORES)
                and all(not x or x == y for x, y in zip(ids(row), ids(record)))
                and feed_ids[ids(record)] == 1
                and official[ids(record)] <= int(ids(row) == ids(record))):
            patch = {k: record[k] for k in ("leagueId", "matchId", "actaUrl")}
            if record.get("actaState") in ("available", "administrative") and row.get("actaState") != "available":
                patch.update(actaState=record["actaState"], actaCheckedAt=record.get("actaCheckedAt", ""))
            elif record.get("actaState") == row.get("actaState") == "available":
                previous = str(row.get("actaCheckedAt") or "")
                stamp = str(record.get("actaCheckedAt") or "")
                if stamp > previous:
                    patch["actaCheckedAt"] = stamp
            result = {**row, **patch}
            if result != row:
                changes += 1
        output.append(result)
    if not changes:
        return catalog, 0
    stats = {**catalog.get("stats", {}),
             "withActaLinks": sum(bool(r.get("actaUrl")) for r in output),
             "verifiedActes": sum(r.get("actaState") == "available" for r in output)}
    return {**catalog, "matches": output, "stats": stats}, changes


def capture(current, merged, feed):
    """Persist only act/ID fields; result values are matching evidence, not writes."""
    former = {key(r): r for r in current["matches"]}
    stored = dict(feed["fixtures"])
    changed, held = 0, 0
    for row in merged["matches"]:
        k = key(row)
        before = former.get(k)
        if not before or row == before or not hc(row) or not valid(row):
            continue
        if any(before.get(f) != row.get(f) for f in SCORES):
            held += 1
        record = {f: row[f] for f in (*FIELDS, *SCORES) if f in row}
        if record.get("actaState") not in ("available", "administrative"):
            record.pop("actaState", None)
            record.pop("actaCheckedAt", None)
        if record != stored.get(k):
            stored[k] = record
            changed += 1
    return {**feed, "fixtures": stored}, changed, held


def compose(root, compatibility=False):
    catalog = read(root, CATALOG)
    result, changed = apply(catalog, load_feed(root, catalog["season"]))
    if changed:
        write(root, CATALOG, result)
        if compatibility:
            from contextlib import chdir
            from zonaok_fecapa_unificat import write_compatibility
            with chdir(root):
                write_compatibility(result)
    print(f"Actes HC incorporades a la còpia combinada: {changed}")
    return changed


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--root", type=Path, default=Path("."))
    cli.add_argument("--compat", action="store_true")
    args = cli.parse_args()
    compose(args.root.resolve(), args.compat)
