#!/usr/bin/env python3
"""Apply a public friendly command from the authenticated GitHub owner."""
import json, os, re, sys, unicodedata
from datetime import date
from pathlib import Path

REPO = "carlesjfontanillas-beep/ZonaOK"
OWNER_ID = 333012327
SCHEMA = "zonaok-amistosos-v1"
TITLE = {"upsert": "ZonaOK amistós: publicar", "remove": "ZonaOK amistós: retirar"}
MANIFEST = Path("zonaok-amistosos-publics.json")
TRAIN_MANIFEST = Path("zonaok-entrenaments-publics.json")
TRAIN_SCHEMA = "zonaok-entrenaments-v1"
TRAIN_TITLE = {"upsert": "ZonaOK entrenament: publicar", "remove": "ZonaOK entrenament: retirar"}
TRAIN_TYPES = {"Club o equip", "Selecció catalana", "Selecció espanyola", "Selecció territorial", "Tecnificació", "Altres entrenaments"}
WS = {"339":"WSE CHAMPIONS LEAGUE MEN","342":"WSE CHAMPIONS LEAGUE WOMEN","351":"WSE CUP MEN","352":"WSE CUP WOMEN"}
def norm(s):
    if not isinstance(s, str):return ""
    a=unicodedata.normalize("NFD",s).encode("ascii","ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+"," ",a).strip()
CATEGORY_RULES = [("Prebenjamí", r"\b(prebenjami|pb iniciacio)\b"), ("Benjamí", r"\bbenjami\b"), ("Aleví", r"\balevi\b"), ("Infantil", r"\binfantil\b"), ("Juvenil", r"\bjuvenil\b"), ("Júnior", r"\bjunior\b"), ("MiniFem", r"\bmini\s?fem\b"), ("FEM 13", r"\bfem\s?13\b"), ("FEM 15", r"\bfem\s?15\b"), ("FEM 17", r"\bfem\s?17\b"), ("FEM 19", r"\bfem\s?19\b"), ("Veterans", r"\b(veterans?|lcv|masters?)\b"), ("Sènior", r"\b(senior|nacional catalana|[123](?:a)? catalana|ok liga|iberdrola|lliga catalana|supercopa catalana|wse |golden cat (masculina|femenina))")]
def category_family(value):
    key=norm(value)
    return next((label for label,pat in CATEGORY_RULES if re.search(pat,key)), "")
def field(s, n, optional=False):
    if not isinstance(s,str) or len(s)>n or any(ord(c)<32 for c in s):raise ValueError("Camp invàlid")
    s=s.strip()
    if not optional and not norm(s):raise ValueError("Camp buit")
    return s
def identity(v):
    if not isinstance(v,str) or not re.fullmatch(r"[a-zA-Z0-9-]{12,60}",v):raise ValueError("Identificador invàlid")
    return v
def authorized(e):
    issue=e.get("issue",{})
    return (e.get("action")=="opened" and e.get("repository",{}).get("full_name")==REPO
            and e.get("repository",{}).get("owner",{}).get("id")==OWNER_ID
            and e.get("sender",{}).get("id")==OWNER_ID and issue.get("user",{}).get("id")==OWNER_ID
            and type(issue.get("number")) is int and issue["number"]>0
            and issue.get("title") in (*TITLE.values(), *TRAIN_TITLE.values()))
def catalog(packets):
    teams=set();venues=set();categories=set()
    for source,rows in packets:
        for r in rows:
            cat=r.get("competition") or r.get("category") or ""
            if source=="WS":cat=WS.get(str(r.get("leagueId","")).removeprefix("WS:"),cat)
            scope=source
            if source=="HC" and re.match(r"^(ok liga|iberdrola|copa (del rey|del rei|de la reina))\b",norm(cat)):scope="HE"
            if norm(cat):
                categories.add(norm(cat))
                family=category_family(cat)
                if family:categories.add(norm(family))
                for side in ("home","away"):
                    if norm(r.get(side)):teams.add((scope,norm(cat),norm(r[side])))
            v=r.get("venue") or r.get("rink") or r.get("pista") or ""
            if norm(v):venues.add(norm(v))
    return teams,venues,categories
STAT_GROUPS = {"homeScorers": (0, 1), "awayScorers": (1, 1), "homeKeepers": (1, 0), "awayKeepers": (0, 0)}
def player_stats(raw, scores):
    if raw is None:return {}
    if not isinstance(raw,dict):raise ValueError("Detall de gols invàlid")
    clean={}
    for key,(side,floor) in STAT_GROUPS.items():
        values=raw.get(key,[])
        if not isinstance(values,list) or len(values)>20:raise ValueError("Llista de gols invàlida")
        seen=set();items=[];total=0
        for item in values:
            if not isinstance(item,dict):raise ValueError("Entrada de gols invàlida")
            name=field(item.get("name"),80);goals=item.get("goals")
            k=" ".join(unicodedata.normalize("NFC",name).lower().split())
            if k in seen or type(goals) is not int or not floor<=goals<=99:raise ValueError("Nom repetit o gols invàlids")
            seen.add(k);total+=goals
            value={"name":name,"goals":goals}
            pid=item.get("playerId")
            if floor==0 and isinstance(pid,str) and re.fullmatch(r"(?:(?:HC|HE|WS):)?[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}",pid):value["playerId"]=pid
            items.append(value)
        if items:
            if scores[side] is None or total>scores[side]:raise ValueError("El detall de gols no quadra amb el marcador")
            clean[key]=items
    return clean
def parse_match(r, known):
    teams,venues,categories=known
    if not isinstance(r,dict):raise ValueError("Partit invàlid")
    rid=identity(r.get("id"));day=field(r.get("date"),10);kickoff=field(r.get("time"),5)
    if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}",day) or date.fromisoformat(day).isoformat()!=day:raise ValueError("Data invàlida")
    if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d",kickoff):raise ValueError("Hora invàlida")
    category=field(r.get("category"),100);venue=field(r.get("venue",""),160,True)
    if norm(category) not in categories or (venue and norm(venue) not in venues):raise ValueError("Categoria o pista fora del catàleg")
    def side(x):
        if not isinstance(x,dict):raise ValueError("Equip invàlid")
        name=field(x.get("name"),120);cat=field(x.get("category"),100);scope=x.get("scope")
        if scope not in ("HC","HE","WS") or (scope,norm(cat),norm(name)) not in teams:raise ValueError("Equip fora del catàleg")
        return {"name":name,"category":cat,"scope":scope}
    home,away=side(r.get("home")),side(r.get("away"))
    if (home["scope"],norm(home["category"]),norm(home["name"]))==(away["scope"],norm(away["category"]),norm(away["name"])):raise ValueError("Els equips no poden ser iguals")
    hs,as_=r.get("homeScore"),r.get("awayScore")
    if not (hs is None and as_ is None) and not all(type(v) is int and 0<=v<=99 for v in (hs,as_)):raise ValueError("Marcador invàlid")
    if hs is not None:
        from datetime import datetime
        from zoneinfo import ZoneInfo
        if datetime.fromisoformat(day+"T"+kickoff).replace(tzinfo=ZoneInfo("Europe/Madrid"))>datetime.now(ZoneInfo("Europe/Madrid")):raise ValueError("El partit encara no s’ha jugat")
    value={"id":rid,"date":day,"time":kickoff,"category":category,"home":home,"away":away,"venue":venue,"homeScore":hs,"awayScore":as_}
    details=player_stats(r.get("playerStats"),(hs,as_))
    if details:value["playerStats"]=details
    return value
def parse_training(r, known):
    _, venues, categories = known
    if not isinstance(r,dict):raise ValueError("Entrenament invàlid")
    rid=identity(r.get("id"));day=field(r.get("date"),10);all_day=r.get("allDay") is True;kickoff=field(r.get("time"),5,all_day)
    if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}",day) or date.fromisoformat(day).isoformat()!=day:raise ValueError("Data invàlida")
    if (all_day and kickoff) or (not all_day and not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d",kickoff)):raise ValueError("Hora invàlida")
    kind=field(r.get("type"),60);venue=field(r.get("venue"),160);category=field(r.get("category",""),100,True)
    if kind not in TRAIN_TYPES or norm(venue) not in venues or (category and norm(category) not in categories):raise ValueError("Tipus, categoria o pista fora del catàleg")
    value={"id":rid,"type":kind,"date":day,"time":kickoff,"venue":venue,"category":category}
    if all_day:value["allDay"]=True
    return value
def apply(e, manifest, known):
    if not authorized(e):raise ValueError("Sol·licitud no autoritzada")
    issue=e["issue"];body=issue.get("body")
    if not isinstance(body,str) or len(body)>3000:raise ValueError("Sol·licitud invàlida")
    cmd=json.loads(body)
    if not isinstance(cmd,dict):raise ValueError("Sol·licitud invàlida")
    action=cmd.get("action")
    training=issue["title"] in TRAIN_TITLE.values()
    titles=TRAIN_TITLE if training else TITLE
    schema=TRAIN_SCHEMA if training else SCHEMA
    if not isinstance(action,str) or titles.get(action)!=issue.get("title"):raise ValueError("Acció invàlida")
    if manifest.get("schema")!=schema or not isinstance(manifest.get("rows"),list):raise ValueError("Catàleg públic invàlid")
    rows={identity(r["id"]):r for r in manifest["rows"]};rev=dict(manifest.get("revisions",{}))
    if len(rows)!=len(manifest["rows"]):raise ValueError("Catàleg duplicat")
    row=(parse_training(cmd.get("training"),known) if training else parse_match(cmd.get("match"),known)) if action=="upsert" else None
    rid=row["id"] if row else identity(cmd.get("id"))
    if issue["number"]<=rev.get(rid,0):return manifest
    if row:rows[rid]=row
    else:rows.pop(rid,None)
    rev[rid]=issue["number"]
    if len(rows)>500 or len(rev)>4000:raise ValueError("Límit del catàleg d’amistosos")
    return {"schema":schema,"rows":sorted(rows.values(),key=lambda m:(m["date"],m["time"],m["id"])),"revisions":rev}
def main():
    e=json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    packets=[]
    for scope,path,key in (("HC","zonaok-tots-partits.json","matches"),("HE","esp/agenda.json","rows"),("WS","ws/agenda.json","rows")):
        file=Path(path)
        if file.is_file():packets.append((scope,json.loads(file.read_text())[key]))
    target=TRAIN_MANIFEST if e.get("issue",{}).get("title") in TRAIN_TITLE.values() else MANIFEST
    prev=json.loads(target.read_text())
    new=apply(e,prev,catalog(packets))
    if prev!=new:target.write_text(json.dumps(new,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("Catàleg d’amistosos públics validat.")
if __name__=="__main__":
    try:main()
    except (ValueError,TypeError,KeyError,OSError) as exc:sys.exit(f"No s’ha publicat: {exc}")
