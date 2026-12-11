"""Consolidate non-calendar WS staging packets. Never erase valid data on failure."""
import json
from pathlib import Path
from datetime import datetime
from urllib.parse import urlsplit, parse_qs

from bootstrap import LEAGUES, SOURCE, ROOT, init
from consolidate import save
from capture import check_standings

def normalized(packet, kind):
    league = str(packet.get("leagueId"))
    url = urlsplit(packet.get("url", ""))
    stamp = packet["capturedAt"]
    if datetime.fromisoformat(stamp).utcoffset() is None:
        raise ValueError("Missing timezone")
    if (packet.get("source") != SOURCE or packet.get("federation") != "WS"
            or packet.get("staging") is not True or league not in LEAGUES
            or url.scheme != "https" or url.hostname not in ("www.wse.sidgad.com", "wse.sidgad.com")
            or parse_qs(url.query).get("liga") != [league]):
        raise ValueError("Invalid source context")
    views = {"teams":"plantillas", "standings":"clasificaciones", "stats":"estadisticas", "roster":"plantillas"}
    if parse_qs(url.query).get("vista") != [views[kind]]:
        raise ValueError("Invalid source view")
    data = packet["data"]
    if kind == "teams":
        if not isinstance(data, list) or not data:
            raise ValueError("Missing official team list")
        rows = [{"teamId":str(r["id"]), "team":r["label"]} for r in data]
        if any(not r["teamId"].isdigit() or not r["team"] for r in rows):
            raise ValueError("Incomplete team identity")
        keys = [r["teamId"] for r in rows]
        dest = "equips"
    elif kind == "standings":
        if not check_standings(data) or data.get("errors"):
            raise ValueError("Unverified standings")
        rows = [{"group":g["name"], **r} for g in data["groups"] for r in g["rows"]]
        keys = [(r["group"], r["pos"]) for r in rows]
        dest = "classificacions"
    elif kind == "roster":
        team = parse_qs(url.query).get("filtro", [])
        if len(team) != 1 or not team[0].isdigit():
            raise ValueError("Missing official team context")
        rows = data.get("rows", [])
        if any(str(r.get("league")) != league or str(r.get("team")) != team[0] or not str(r.get("id","")).isdigit() or not r.get("name") or r.get("conflictCount") for r in rows):
            raise ValueError("Invalid roster identity")
        rows = [{**r,"teamId":team[0],"playerId":str(r["id"])} for r in rows]
        keys = [r["playerId"] for r in rows]
        dest = "jugadors-parcial"
    else:
        if data.get("validated") is not True or data.get("invalid") or data.get("duplicates"):
            raise ValueError("Unverified statistics")
        rows = data["rows"]
        if any(str(r.get("leagueId")) != league or not str(r.get("playerId","")).isdigit()
               or not str(r.get("teamId","")).isdigit() for r in rows):
            raise ValueError("Invalid stats identity")
        keys = [(str(r["playerId"]), str(r["teamId"])) for r in rows]
        dest = "estadistiques"
    if not rows or len(set(keys)) != len(keys):
        raise ValueError("Empty or duplicate packet")
    if any(str(r.get("leagueId", league)) != league for r in rows):
        raise ValueError("Mixed leagues")
    return dest, [{**r,"leagueId":league,"federation":"WS"} for r in rows], league, stamp

def save_roster(rows, league, stamp):
    path = ROOT / "jugadors-parcial.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    if doc.get("source") != SOURCE or doc.get("federation") != "WS":
        raise ValueError("Wrong roster destination")
    team = str(rows[0]["teamId"])
    key = league + ":" + team
    stamps = doc.setdefault("capturedByTeam", {})
    if stamps.get(key, "") > stamp:
        return
    doc["rows"] = [r for r in doc["rows"] if (str(r.get("leagueId")),str(r.get("teamId"))) != (league,team)] + rows
    stamps[key] = stamp
    doc["capturedAt"] = max(stamps.values())
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    tmp.replace(path)

def main():
    from bootstrap import write_new
    init()
    write_new("equips", {"source": SOURCE, "federation":"WS", "capturedAt":None,"rows":[]})
    errors = 0
    count = 0
    for kind in ("teams", "standings", "stats", "roster"):
        for path in sorted(Path("ws-staging").rglob("*-roster-*.json" if kind == "roster" else "*-" + kind + ".json")):
            try:
                dest, rows, league, stamp = normalized(json.loads(path.read_text(encoding="utf-8")), kind)
                if kind == "roster":
                    save_roster(rows, league, stamp)
                else:
                    save(dest, rows, league, stamp)
                print("WS_SAVED", league, dest, len(rows), flush=True)
                count += 1
            except Exception as exc:
                errors += 1
                print("WS_REJECTED", path.name, str(exc), flush=True)
    print("WS_BLOCKS", count, "saved;", errors, "rejected")
    return int(bool(errors))

if __name__ == "__main__":
    raise SystemExit(main())
