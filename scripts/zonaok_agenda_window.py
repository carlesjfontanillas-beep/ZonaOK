#!/usr/bin/env python3
"""Build a lightweight rolling view of the same official catalogue for Pages."""
import argparse
from datetime import date, datetime, timedelta
import json
from pathlib import Path
from zoneinfo import ZoneInfo

def make_window(packet, today=None):
    if packet.get("schema") != "zonaok-partits-total-v1" or not isinstance(packet.get("matches"), list):
        raise ValueError("Invalid source agenda catalogue")
    today = today or datetime.now(ZoneInfo("Europe/Madrid")).date()
    monday = today - timedelta(days=today.weekday())
    start, end = (monday - timedelta(days=7)).isoformat(), (monday + timedelta(days=13)).isoformat()
    recent = []
    clubs = set()
    for r in packet["matches"]:
        if not isinstance(r, dict):
            continue
        iso = str(r.get("iso") or "")[:10]
        if start <= iso <= end:
            recent.append(r)
        if r.get("federation") not in {"HE", "WS"}:
            clubs.update(n for n in (r.get("home"), r.get("away")) if isinstance(n, str) and n)
    result = {k: packet[k] for k in ("schema", "season", "updatedAt", "clubLogos", "clubAliases") if k in packet}
    return {**result, "coverage": {"start": start, "end": end}, "matches": recent,
            "hcTeamNames": sorted(clubs)}

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--source", type=Path, default=Path("zonaok-tots-partits.json"))
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--date", type=date.fromisoformat)
    args = p.parse_args()
    packet = make_window(json.loads(args.source.read_text(encoding="utf-8")), args.date)
    args.output.write_text(json.dumps(packet, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Agenda:", packet["coverage"], len(packet["matches"]), "rows")
