"""Verify match-card finals against the existing calendar before storing them."""
import json
import re
from pathlib import Path
from datetime import datetime
from urllib.parse import urlsplit, parse_qs

from bootstrap import ROOT, LEAGUES, SOURCE
from lectors import standings

def verified_final(packet, agenda):
    league = str(packet.get("leagueId"))
    url = urlsplit(packet.get("url", ""))
    q = parse_qs(url.query)
    if (packet.get("source") != SOURCE or packet.get("federation") != "WS"
            or packet.get("staging") is not True or league not in LEAGUES
            or url.scheme != "https" or url.hostname not in ("www.wse.sidgad.com","wse.sidgad.com")
            or q.get("liga") != [league] or len(q.get("partido",[])) != 1):
        raise ValueError("Wrong official match context")
    match = q["partido"][0]
    if not match.isdigit():
        raise ValueError("Invalid match ID")
    candidates = [r for r in agenda if str(r.get("leagueId")) == league and str(r.get("matchId")) == match]
    if len(candidates) != 1:
        raise ValueError("Ambiguous calendar identity")
    row = candidates[0]
    data = packet["data"]
    if data.get("ready") is not True:
        raise ValueError("Unready match card")
    statuses = [h["text"].strip().upper() for h in data.get("headings",[]) if "sidgad-modal-status" in h.get("className","").split()]
    if statuses != ["FINAL"]:
        raise ValueError("No explicit final status")
    lines = [s.strip() for s in data.get("summary","").splitlines() if s.strip()]
    idx = lines.index("FINAL")
    # Require the observed header structure, not scores from incident/player tables.
    if idx < 3 or idx + 2 >= len(lines):
        raise ValueError("Missing header")
    score = re.fullmatch(r"(\d+)\s*[-–:]\s*(\d+)",lines[idx-1])
    if not score or not lines[idx-2].isdigit() or not lines[idx+1].isdigit():
        raise ValueError("Unrecognized score or fouls header")
    if (standings.norm(lines[idx-3]) != standings.norm(row["home"])
            or standings.norm(lines[idx+2]) != standings.norm(row["away"])):
        raise ValueError("Team mismatch")
    date = datetime.strptime(row["iso"],"%Y-%m-%d").strftime("%d/%m/%Y")
    if date + " - " + row["time"] not in lines[:idx]:
        raise ValueError("Date/time mismatch")
    observed_score = (int(score[1]), int(score[2]))
    calendar_score = (row.get("homeScore"), row.get("awayScore"))
    # The official FINAL detail is authoritative when the verified calendar
    # fixture has no score yet. Never override a conflicting recorded score.
    if calendar_score != (None, None) and observed_score != calendar_score:
        raise ValueError("Score differs from calendar")
    stamp = packet["capturedAt"]
    if datetime.fromisoformat(stamp).utcoffset() is None:
        raise ValueError("Invalid capture timestamp")
    return {**row,"homeScore":observed_score[0],"awayScore":observed_score[1],
            "status":"FINAL","actaUrl":packet["url"],"scoreSource":SOURCE,
            "scoreUpdatedAt":stamp,"homeFouls":int(lines[idx-2]),"awayFouls":int(lines[idx+1])}

def main():
    agenda_path = ROOT / "agenda.json"
    result_path = ROOT / "resultats.json"
    agenda = json.loads(agenda_path.read_text(encoding="utf-8"))
    results = json.loads(result_path.read_text(encoding="utf-8"))
    for d in (agenda,results):
        if d.get("source") != SOURCE or d.get("federation") != "WS":
            raise ValueError("Wrong destination")
    key = lambda r:(str(r["leagueId"]),str(r["matchId"]))
    rows = {key(r):r for r in results["rows"]}
    saved = 0
    for p in sorted(Path("ws-staging").rglob("*-match-probe-*.json")):
        try:
            row = verified_final(json.loads(p.read_text(encoding="utf-8")),agenda["rows"])
            old = rows.get(key(row),{})
            if old.get("scoreUpdatedAt","") > row["scoreUpdatedAt"]:
                continue
            rows[key(row)] = row
            saved += 1
            print("WS_FINAL_SAVED",row["leagueId"],row["matchId"],row["homeScore"],row["awayScore"])
        except (ValueError, KeyError, TypeError) as exc:
            print("WS_FINAL_REJECTED",p.name,str(exc))
    if saved:
        results["rows"] = list(rows.values())
        results["capturedAt"] = max([results.get("capturedAt") or ""]+[r.get("scoreUpdatedAt","") for r in rows.values()])
        tmp = result_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        tmp.replace(result_path)
    return 0 if saved else 1

if __name__ == "__main__":
    raise SystemExit(main())
