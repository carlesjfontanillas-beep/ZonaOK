"""Conservative one-off cleanup of ten previously verified duplicate sets."""
import json
from pathlib import Path
from auto_he import event_identity

EXPECTED = {
    ("3569","34662"):(72,37), ("3569","34663"):(37,30),
    ("3571","34870"):(64,32), ("3571","34871"):(37,23),
    ("3571","34876"):(42,30), ("3571","34875"):(70,35),
    ("3574","35362"):(58,43), ("3574","35366"):(92,46),
    ("3568","34481"):(103,53), ("3568","34478"):(68,34),
}
p=Path("esp/incidencies.json")
raw=p.read_text(encoding="utf-8")
doc=json.loads(raw)
selected={}
for row in doc["rows"]:
    key=(str(row["leagueId"]),str(row["matchId"]))
    if key in EXPECTED:
        assert key not in selected
        selected[key]=row
assert set(selected)==set(EXPECTED)
fixed=raw
removed=0
for key,(before_count,after_count) in EXPECTED.items():
    row=selected[key]
    assert row.get("validated") is True
    events=row["incidents"]
    assert all(all(e.get(k) not in (None,"") for k in ("event","period","matchClock","ordinal")) for e in events)
    groups={}
    for e in events:
        groups.setdefault(event_identity(e),[]).append(e)
    assert len(groups)==after_count,(key,len(groups),after_count)
    if len(events)==after_count:
        print(key,"already repaired")
        continue
    assert len(events)==before_count,(key,len(events),before_count)
    before=json.dumps(row,ensure_ascii=False,separators=(",",":"))
    merged=[]
    for group in groups.values():
        first=group[0]
        # Do not discard extra official fields; preserve first recorded identity.
        event=dict(first)
        for e in group[1:]:
            for field,value in e.items():
                if field not in ("eventId","observedAt") and (field not in event or event[field] in (None,"",[])):
                    event[field]=value
        merged.append(event)
    row["incidents"]=merged
    after=json.dumps(row,ensure_ascii=False,separators=(",",":"))
    assert fixed.count(before)==1, "Unexpected serialization"
    fixed=fixed.replace(before,after,1)
    removed+=before_count-after_count
    print(key, before_count,"->",after_count)
assert json.loads(fixed)==doc
p.write_text(fixed,encoding="utf-8")
print("Duplicate incidents removed:",removed,". No push sent.")
