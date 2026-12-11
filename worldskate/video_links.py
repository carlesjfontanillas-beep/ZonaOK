"""Import direct video links without changing validated results or schedules."""
import json
import re
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

from bootstrap import ROOT, LEAGUES, SOURCE
from capture import check_calendar

CHANNEL = "https://www.youtube.com/@WSERinkHockey/videos?view=2&sort=dd&live_view=502&shelf_id=2"

def direct(value):
    try:
        u = urlsplit(value or "")
        if u.scheme != "https" or u.hostname not in ("www.youtube.com","youtube.com","m.youtube.com","youtu.be"):
            return ""
        if u.hostname == "youtu.be":
            ident = u.path.strip("/")
        elif u.path == "/watch":
            ident = parse_qs(u.query).get("v",[""])[0]
        elif re.fullmatch(r"/(?:live|embed)/[A-Za-z0-9_-]{11}",u.path):
            ident = u.path.split("/")[-1]
        else:
            return ""
        return "https://www.youtube.com/watch?v="+ident if re.fullmatch(r"[A-Za-z0-9_-]{11}",ident) else ""
    except (ValueError,TypeError):
        return ""

def key(row):
    return tuple(str(row.get(k,"")) for k in ("leagueId","home","away","iso","time"))

def apply(doc, captures):
    if doc.get("source") != SOURCE or doc.get("federation") != "WS":
        raise ValueError("Invalid WS destination")
    for row in doc["rows"]:
        row["videoFallbackUrl"] = CHANNEL
        old = direct(row.get("videoUrl"))
        links = captures.get(key(row),set())
        if len(links)==1:
            row["videoUrl"] = next(iter(links))
        elif old:
            row["videoUrl"] = old
        else:
            row["videoUrl"] = ""
    return sum(bool(r["videoUrl"]) for r in doc["rows"])

def main():
    captures={}
    for p in Path("ws-staging").rglob("*-calendar.json"):
        packet=json.loads(p.read_text(encoding="utf-8"))
        league=str(packet.get("leagueId"))
        u=urlsplit(packet.get("url",""))
        if packet.get("source")!=SOURCE or packet.get("federation")!="WS" or packet.get("staging") is not True or league not in LEAGUES or u.scheme!="https" or u.hostname not in ("www.wse.sidgad.com","wse.sidgad.com") or parse_qs(u.query).get("liga")!=[league] or parse_qs(u.query).get("vista")!=["calendar"] or not check_calendar(packet["data"],league):
            raise ValueError("Invalid video source packet")
        for r in packet["data"]["rows"]:
            link=direct(r.get("videoUrl"))
            if link:
                captures.setdefault(key(r),set()).add(link)
    for name in ("agenda","resultats","directe"):
        path=ROOT/(name+".json")
        d=json.loads(path.read_text(encoding="utf-8"))
        count=apply(d,captures)
        tmp=path.with_suffix(".tmp")
        tmp.write_text(json.dumps(d,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        tmp.replace(path)
        print("WS_VIDEO",name,count,"direct",len(d["rows"]),"fallback",flush=True)

if __name__=="__main__":
    main()
