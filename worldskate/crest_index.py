"""Build the WS team crest index using exact verified official URLs."""
from initial_queue import read, write
from bootstrap import asset_url
from urllib.parse import urlsplit
import re

def build():
    teams = read("equips")["rows"]
    existing = read("clubs")
    known = {(str(r["leagueId"]),str(r["teamId"])):r for r in existing["rows"]}
    observed = {}
    for name in ("classificacions","estadistiques","jugadors-parcial"):
        doc = read(name)
        for row in doc["rows"]:
            key = (str(row.get("leagueId","")),str(row.get("teamId","")))
            url = row.get("teamLogo")
            if not url:
                continue
            try:
                url = asset_url(url)
            except ValueError:
                continue
            if not re.fullmatch(r"/worldskate/images/logos_clubes/[A-Za-z0-9_-]+\.(png|gif|jpe?g|webp|svg)",urlsplit(url).path,re.I):
                continue
            observed.setdefault(key,set()).add(url)
    rows = []
    for team in teams:
        key = (str(team["leagueId"]),str(team["teamId"]))
        prior = known.get(key,{})
        row = {**prior,**team}
        options = observed.get(key,set())
        if len(options)==1:
            row["teamLogo"] = next(iter(options))
        elif len(options)>1:
            print("WS_CREST_CONFLICT",key)
        rows.append(row)
    if rows:
        existing["rows"] = rows
        existing["capturedAt"] = max((read(n).get("capturedAt") or "" for n in ("equips","classificacions","estadistiques","jugadors-parcial")),default="") or None
        write("clubs",existing)
    print("WS_CRESTS",sum(bool(r.get("teamLogo")) for r in rows),"of",len(rows))

if __name__ == "__main__":
    build()
