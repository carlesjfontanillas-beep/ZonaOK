"""Initialize WS data without touching HC/HE. No network or publication."""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from urllib.parse import urlencode, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "ws"
LEAGUES = ("339", "342", "351", "352")
SOURCE = "WSE"
BASE = "https://www.wse.sidgad.com/"
DOCS = ("agenda", "resultats", "directe", "actes", "actes-parcials",
        "incidencies", "incidencies-directe", "clubs", "classificacions",
        "plantilles", "jugadors-parcial", "estadistiques", "fitxes",
        "fitxes-calculades", "estadistiques-calculades")
MADRID = ZoneInfo("Europe/Madrid")

def official_url(league, view, **params):
    if str(league) not in LEAGUES:
        raise ValueError("WS league outside scope")
    return BASE + "?" + urlencode({"liga": league, "vista": view, **params})

def asset_url(value, page=BASE):
    url = urljoin(page, value)
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.hostname != "sidgad.cloud" or not parsed.path.startswith("/worldskate/images/"):
        raise ValueError("Unverified WS asset")
    return url

def write_new(name, payload):
    ROOT.mkdir(parents=True, exist_ok=True)
    path = ROOT / (name + ".json")
    if not path.exists():
        with path.open("x", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
            f.write("\n")

def init():
    for name in DOCS:
        write_new(name, {"source": SOURCE, "federation": "WS",
                         "capturedAt": None, "rows": []})
    write_new("auto-estat", {"source": SOURCE, "federation": "WS",
                            "pending": {}, "initialized": False})
    write_new("competicions", {"source": SOURCE, "federation": "WS",
        "capturedAt": None, "rows": [{"leagueId": lid,
        "calendarUrl": official_url(lid, "calendar"),
        "standingsUrl": official_url(lid, "clasificaciones"),
        "statsUrl": official_url(lid, "estadisticas"),
        "rosterUrl": official_url(lid, "plantillas")} for lid in LEAGUES]})

def window(rows, now):
    """Gate on confirmed fixtures only. End 60 min after final or 180 min
    after scheduled start as a provisional fallback; revisit once live parser exists."""
    for row in rows:
        if str(row.get("leagueId")) not in LEAGUES or row.get("scheduleConfirmed") is not True:
            continue
        if row.get("status", "").upper() in {"CANCELADO", "APLAZADO", "SUSPENDIDO", "ANULADO"}:
            continue
        try:
            # WS source timezone must be verified before storing startAt.
            start = datetime.fromisoformat(row["startAt"].replace("Z", "+00:00"))
            if start.tzinfo is None:
                continue
            end = start + timedelta(hours=3)
            if row.get("finalDetectedAt"):
                final = datetime.fromisoformat(row["finalDetectedAt"].replace("Z", "+00:00"))
                if final.tzinfo is not None and final >= start:
                    end = final + timedelta(hours=1)
            if start - timedelta(hours=1) <= now < end:
                return True
        except (KeyError, ValueError, TypeError):
            continue
    return False

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["init", "window"])
    args = parser.parse_args()
    if args.command == "init":
        init()
    else:
        path = ROOT / "agenda.json"
        doc = json.loads(path.read_text()) if path.exists() else {}
        print("run=" + str(window(doc.get("rows", []), datetime.now(timezone.utc))).lower())
