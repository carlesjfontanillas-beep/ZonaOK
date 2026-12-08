"""One-off conservative archive repair. Never send notifications."""
import json
from pathlib import Path
from auto_he import event_identity

p=Path("esp/incidencies.json")
raw=p.read_text(encoding="utf-8")
doc=json.loads(raw)
row=next(r for r in doc["rows"] if str(r["leagueId"])=="3568" and str(r["matchId"])=="34482")
live=next(r for r in json.loads(Path("esp/incidencies-directe.json").read_text())["rows"] if str(r["leagueId"])=="3568" and str(r["matchId"])=="34482")
groups={}
for e in row["incidents"]:
    groups.setdefault(event_identity(e),[]).append(e)
assert live.get("validated") and len(live["incidents"])==31 and len(groups)==31
assert set(groups)=={event_identity(e) for e in live["incidents"]}
if len(row["incidents"])==31:
    print("Already repaired: 31 incidents")
    raise SystemExit(0)
assert len(row["incidents"])==62 and all(len(g)==2 for g in groups.values())
# Keep original live IDs/observations and additional official acta details.
before=json.dumps(row,ensure_ascii=False,separators=(",",":"))
merged=[]
for g in groups.values():
    first,second=g
    e={**first,**second}
    for k in ("eventId","observedAt"):
        if first.get(k):e[k]=first[k]
    merged.append(e)
row["incidents"]=merged
after=json.dumps(row,ensure_ascii=False,separators=(",",":"))
assert raw.count(before)==1, "Unexpected serialization; refuse to alter other rows"
fixed=raw.replace(before,after,1)
assert json.loads(fixed)==doc
p.write_text(fixed,encoding="utf-8")
print("Caldes-Voltrega 34482: 62 -> 31 verified incidents. No push sent.")
