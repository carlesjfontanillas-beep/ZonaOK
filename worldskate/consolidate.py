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
    if name == "resultats":
        # A calendar can omit previously verified finals, or only expose a
        # provisional score. Never replace a modal-verified final with that.
        merged = {(str(r.get("leagueId")),str(r.get("matchId"))):r for r in doc["rows"]}
        for row in rows:
            key = (str(row.get("leagueId")),str(row.get("matchId") or ""))
            if not key[1].isdigit():
                continue
            if key not in merged:
                merged[key] = row
        doc["rows"] = list(merged.values())
    else:
        doc["rows"] = [r for r in doc["rows"] if str(r.get("leagueId")) != league] + rows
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
