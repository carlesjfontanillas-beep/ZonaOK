"""Consolidate validated staging packets into development JSON only."""
import json
from pathlib import Path
from bootstrap import ROOT, LEAGUES, SOURCE, init
from capture import check_calendar

def save(name, rows, league, stamp):
    path = ROOT / (name + ".json")
    doc = json.loads(path.read_text(encoding="utf-8"))
    if doc.get("source") != SOURCE or doc.get("federation") != "WS":
        raise ValueError("Wrong destination source")
    stamps = doc.setdefault("capturedByLeague", {})
    if stamps.get(league, "") > stamp:
        return
    # Preserve a previously verified video if the next calendar snapshot
    # temporarily omits its button. Never transfer across ambiguous fixtures.
    from collections import Counter
    def identity(r):
        return tuple(str(r.get(k) or "").strip().upper()
                     for k in ("leagueId", "iso", "time", "home", "away"))
    prior = [r for r in doc["rows"] if str(r.get("leagueId")) == league]
    old_counts = Counter(map(identity, prior))
    new_counts = Counter(map(identity, rows))
    previous = {identity(r): r for r in prior}
    merged = []
    for row in rows:
        key = identity(row)
        old = previous.get(key, {})
        if (old_counts[key] == new_counts[key] == 1
                and all(key) and key[2] != "00:00"
                and not (old.get("matchId") and row.get("matchId")
                         and str(old["matchId"]) != str(row["matchId"]))):
            if not row.get("videoUrl") and old.get("videoUrl"):
                row = {**row, "videoUrl": old["videoUrl"]}
        merged.append(row)
    doc["rows"] = [r for r in doc["rows"] if str(r.get("leagueId")) != league] + merged
    stamps[league] = stamp
    doc["capturedAt"] = max(stamps.values())
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)

def main():
    init()
    count = 0
    for path in sorted(Path("ws-staging").rglob("*-calendar.json")):
        packet = json.loads(path.read_text(encoding="utf-8"))
        league = str(packet.get("leagueId"))
        if packet.get("source") != SOURCE or packet.get("federation") != "WS" or league not in LEAGUES:
            raise ValueError("Wrong source packet")
        if not check_calendar(packet["data"], league):
            raise ValueError("Invalid calendar packet")
        rows = [{**r, "federation": "WS"} for r in packet["data"]["rows"]]
        save("agenda", rows, league, packet["capturedAt"])
        # Explicit official final only; do not infer completion from a score.
        finals = [r for r in rows if str(r.get("status", "")).strip().upper() in
                  {"FINAL", "FINALIZADO", "FINALITZAT", "FINISHED", "ACABADO", "ACABAT"}
                  and all(type(r.get(k)) is int and r[k] >= 0 for k in ("homeScore", "awayScore"))]
        save("resultats", finals, league, packet["capturedAt"])
        print(league, len(rows), "fixtures;", len(finals), "explicit finals")
        count += 1
    if not count:
        raise ValueError("No verified calendar packets found")

if __name__ == "__main__":
    main()
