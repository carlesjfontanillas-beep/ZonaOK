#!/usr/bin/env python3
"""Fast, best-effort delivery from a successfully published live import.

The scheduled Push workflow remains the independent recovery path.
Reuse the existing event identities, official evidence and Worker endpoints.
No credentials or subscriber data are written; never send in local tests.
"""
import argparse
import json
import os
import subprocess
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zonaok_push_events import detect, revalidate_starts, scheduled_starts, NC, norm
from zonaok_push_plan import build_plan
from zonaok_push_published import hc_incidents, he_incidents, packet, load
from zonaok_push_transport import safe_summary, URL
from zonaok_push_incidents_transport import URL as INCIDENT_URL
from zonaok_push_rfep import SEASON, events as he_events, identity, read_rows
from zonaok_push_published import official_key
from zonaok_push_outbox import GitStore, OutboxError, records, pending_ids, packet_for, confirmed, delivery_batches

PAUSED = {"3571","3572","3573"}
CAT = "zonaok-tots-partits.json"

def prior_catalog():
    return json.loads(subprocess.check_output(
        ["git","show","HEAD^:"+CAT], timeout=3))

def hc_payload(stage, now):
    current=load(CAT)
    plan=build_plan(current,now)
    found=[]
    incidents=packet([])
    if stage=="directe":
        before=prior_catalog()
        raw=before.get("sources",{}).get("directe",{}).get("capturedAt")
        since=datetime.fromisoformat(raw.replace("Z","+00:00")) if raw else now-timedelta(minutes=30)
        since=max(since,now-timedelta(minutes=30))
        found=revalidate_starts(detect(before,current,since=since,now=now,source="directe"),current,now,plan=plan)
        found.extend(detect(before,current,since=since,now=now,source="agenda"))
    elif stage=="incidencies":
        path=Path("zonaok-live-incidents.json")
        if path.exists():
            started=scheduled_starts(current,now=now,plan=plan)
            incidents=hc_incidents(load(path),{"events":started},current,now)
            incidents["matches"]=[m for m in incidents["matches"] if norm(m["fixture"].get("competition")) in NC]
    return {"schema":"zonaok-push-event-batch-v1","season":current["season"],"events":found},incidents

def he_payload(now):
    _,live=read_rows(Path("esp/directe.json"),"RFEP")
    result_doc,results=read_rows(Path("esp/resultats.json"),"RFEP")
    live=[r for r in live if str(r.get("leagueId")) not in PAUSED]
    finals=[{**r,"status":"FINAL"} for r in results+result_doc.get("finalsSenseId",[]) if str(r.get("leagueId")) not in PAUSED]
    by_fixture={identity(r) or official_key(r):r for r in live+finals}
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/"live.json"
        path.write_text(json.dumps({"source":"RFEP","rows":list(by_fixture.values())}))
        found=he_events(Path("esp/agenda.json"),path,now=now)
    found=[e for e in found if str(e["fixture"].get("leagueId")) not in PAUSED]
    path=Path("esp/incidencies-directe.json")
    incidents=he_incidents(load(path),live,finals,now) if path.exists() else packet([])
    return {"schema":"zonaok-push-event-batch-v1","season":SEASON,"events":found},incidents

def auth_token():
    url=os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]+"&audience=zonaok-push"
    hdr="Authorization: Bearer "+os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]+"\n"
    raw=subprocess.check_output(["curl","--fail","--silent","--show-error",
        "--max-time","4","--header","@-",url],input=hdr.encode(),timeout=5)
    return json.loads(raw)["value"]

def deliver_once(payload, token, url):
    # Avoid retrying in the import lane. The independent Push job retries.
    with tempfile.TemporaryDirectory() as tmp:
        p=Path(tmp)/"batch.json"
        p.write_text(json.dumps(payload,ensure_ascii=False),encoding="utf-8")
        hdr=("Authorization: Bearer "+token+"\n").encode()
        r=subprocess.run(["curl","--silent","--show-error","--max-time","5",
            "--request","POST","--header","Content-Type: application/json",
            "--header","@-","--data-binary","@"+str(p),"--write-out","\n%{http_code}",url],
            input=hdr,capture_output=True,timeout=6)
        body,sep,code=r.stdout.rpartition(b"\n")
        status=int(code) if sep and code.isdigit() else 0
        summary=safe_summary(body)
        print("Direct Push",status,json.dumps(summary),flush=True)
        count=len(payload.get('events', [])) if url==URL else sum(len(m.get('incidents', [])) for m in payload.get('matches', []))
        return 200<=status<300 and confirmed(summary,count)

def deliver_payloads(event_batch, incidents, token_provider=auth_token, sender=deliver_once):
    batches=[(event_batch,URL)] if event_batch["events"] else []
    if incidents["matches"]:batches.append((incidents,INCIDENT_URL))
    if not batches:
        print("Direct Push: no new eligible payload",flush=True)
        return True
    token=token_provider()
    ok=True
    for payload,url in batches:
        ok=sender(payload,token,url) and ok
    return ok

def deliver_persisted(sport, batches):
    # Save the official payload before making a direct attempt. The independent
    # Push workflow can recover it even if this runner is interrupted.
    prepared=[]
    for suffix,payload,url in (("events",batches[0],URL),("incidents",batches[1],INCIDENT_URL)):
        lane=sport+"-"+suffix
        ids=records(lane,payload)
        if not ids:
            continue
        store=GitStore(lane)
        state=store.add(payload)
        pending=pending_ids(state)
        if pending:
            chunk=next(delivery_batches(state,pending,max_total=8))
            prepared.append((store,chunk,packet_for(lane,state,chunk),url))
    if not prepared:
        print("Direct Push: no new eligible payload",flush=True)
        return True
    token=auth_token()
    ok=True
    for store,ids,payload,url in prepared:
        sent=deliver_once(payload,token,url)
        if sent:
            store.resolve(set(ids),{})
        ok=sent and ok
    return ok and all(not pending_ids(store.load()[0]) for store,_,_,_ in prepared)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("sport",choices=("hc","he"))
    parser.add_argument("--stage",choices=("directe","incidencies"),default="directe")
    a=parser.parse_args()
    if os.environ.get("GITHUB_ACTIONS")!="true" or os.environ.get("GITHUB_REF")!="refs/heads/main":
        raise SystemExit("Direct Push requires a production GitHub run")
    now=datetime.now(timezone.utc)
    try:
        batches=hc_payload(a.stage,now) if a.sport=="hc" else he_payload(now)
        ok=deliver_persisted(a.sport,batches)
    except (OSError,ValueError,KeyError,subprocess.SubprocessError,OutboxError) as exc:
        print("::warning::Direct Push unavailable: "+type(exc).__name__,flush=True)
        ok=False
    return 0 if ok else 1

if __name__=="__main__":
    raise SystemExit(main())
