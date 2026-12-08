#!/usr/bin/env python3
"""Durable, CAS-protected queue of already validated public sports notifications.

The outbox branch is not deployed to Pages. It contains no credentials, endpoints
of subscribers or preferences. Worker event IDs remain the idempotency authority.
Only production payloads may enter the queue; an ACK is a transport ACK, not
proof that a device received a notification.
"""
import argparse
import base64
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

BRANCH = "zonaok-push-outbox"
SCHEMA = "zonaok-push-outbox-v1"
SEASON = "2026/2027"
LANES = ("hc-events", "he-events", "hc-incidents", "he-incidents")
ID = re.compile(r"[0-9a-f]{64}")
DONE_TTL = timedelta(days=7)
MAX_BYTES = 850000


class OutboxError(RuntimeError):
    pass


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def blank(lane):
    return {"schema": SCHEMA, "lane": lane, "items": {}}


def records(lane, packet):
    if lane not in LANES or packet.get("season") != SEASON:
        raise OutboxError("invalid outbox lane or season")
    incidents = lane.endswith("-incidents")
    schema = "zonaok-push-live-incidents-v1" if incidents else "zonaok-push-event-batch-v1"
    if packet.get("schema") != schema:
        raise OutboxError("invalid outbox payload schema")
    rows = packet.get("matches" if incidents else "events")
    if not isinstance(rows, list):
        raise OutboxError("invalid outbox rows")
    source = "FECAPA" if lane.startswith("hc-") else "RFEP"
    out = {}
    for row in rows:
        if not isinstance(row, dict):
            raise OutboxError("invalid outbox row")
        if incidents:
            if row.get("source", source) != source or not isinstance(row.get("fixture"), dict):
                raise OutboxError("invalid incidence source")
            events = row.get("incidents")
            if not isinstance(events, list):
                raise OutboxError("invalid incidence list")
            for event in events:
                eid = event.get("eventId", "")
                if not ID.fullmatch(str(eid)):
                    raise OutboxError("invalid incidence identity")
                out[eid] = {**row, "incidents": [event]}
        else:
            eid = row.get("eventId", "")
            if not ID.fullmatch(str(eid)) or row.get("source") != source or row.get("event") not in ("start", "finish", "scheduleChange"):
                raise OutboxError("invalid sports event identity/source")
            out[eid] = row
    return out


def add_records(state, rows, at):
    items = state["items"]
    for eid, row in rows.items():
        # Keep detector order for events from the same observation.
        # A later observation cannot erase an outstanding item.
        if eid not in items:
            seq = state.get("nextSeq", 0) + 1
            state["nextSeq"] = seq
            items[eid] = {"status": "pending", "queuedAt": at, "seq": seq, "row": row}
    cutoff = datetime.fromisoformat(at) - DONE_TTL
    for eid, entry in list(items.items()):
        if entry.get("status") == "done" and datetime.fromisoformat(entry["ackAt"]) < cutoff:
            del items[eid]


def pending_ids(state, only=None, limit=None):
    rows = [(eid, item) for eid, item in state["items"].items()
            if item.get("status") == "pending" and (only is None or eid in only)]
    rows.sort(key=lambda pair: (pair[1]["queuedAt"], pair[1].get("seq", 0), pair[0]))
    return [eid for eid, _ in rows[:limit]]


def packet_for(lane, state, ids):
    rows = [state["items"][eid]["row"] for eid in ids]
    if lane.endswith("-events"):
        return {"schema": "zonaok-push-event-batch-v1", "season": SEASON, "events": rows}
    # Reassemble the original match envelope without changing event IDs.
    grouped = {}
    for row in rows:
        key = json.dumps({k: v for k, v in row.items() if k != "incidents"}, sort_keys=True, ensure_ascii=False)
        if key not in grouped:
            grouped[key] = {**row, "incidents": []}
        grouped[key]["incidents"].extend(row["incidents"])
    return {"schema": "zonaok-push-live-incidents-v1", "season": SEASON, "matches": list(grouped.values())}


def resolve(state, ack, blocked, at):
    for eid in ack:
        item = state["items"].get(eid)
        if item and item.get("status") == "pending":
            state["items"][eid] = {"status": "done", "ackAt": at}
    for eid, reason in blocked.items():
        item = state["items"].get(eid)
        if item and item.get("status") == "pending":
            item.update(status="blocked", reason=reason, blockedAt=at)


def counts(state):
    return {k: sum(item.get("status") == k for item in state["items"].values())
            for k in ("pending", "blocked", "done")}


def confirmed(response, n):
    return (response.get("ok") is True
            and not response.get("pending", 0) and not response.get("failed", 0)
            and response.get("accepted", 0) + response.get("duplicates", 0) >= n)


class GitStore:
    """One file per lane; conditional contents API updates prevent lost writes."""
    def __init__(self, lane):
        if lane not in LANES:
            raise OutboxError("invalid lane")
        if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != "refs/heads/main":
            raise OutboxError("outbox requires a production main workflow")
        self.lane = lane
        self.token = os.environ.get("GH_TOKEN")
        if not self.token:
            raise OutboxError("missing outbox GitHub token")
        self.url = (os.environ.get("GITHUB_API_URL", "https://api.github.com") + "/repos/"
                    + os.environ["GITHUB_REPOSITORY"] + "/contents/imports/push-outbox/" + lane + ".json")

    def request(self, method, url, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = Request(url, data=data, method=method, headers={
            "Authorization": "Bearer " + self.token,
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "X-GitHub-Api-Version": "2022-11-28",
        })
        try:
            with urlopen(req, timeout=6) as response:
                return json.load(response)
        except HTTPError:
            raise
        except (URLError, OSError, ValueError) as exc:
            raise OutboxError("outbox GitHub request failed: " + type(exc).__name__) from None

    def load(self):
        try:
            raw = self.request("GET", self.url + "?ref=" + quote(BRANCH))
        except HTTPError as exc:
            raise OutboxError("outbox read HTTP " + str(exc.code)) from None
        state = json.loads(base64.b64decode(raw["content"]))
        if state.get("schema") != SCHEMA or state.get("lane") != self.lane or not isinstance(state.get("items"), dict):
            raise OutboxError("invalid stored outbox")
        return state, raw["sha"]

    def mutate(self, change):
        for attempt in range(3):
            state, sha = self.load()
            before = json.dumps(state, sort_keys=True)
            change(state)
            if before == json.dumps(state, sort_keys=True):
                return state
            data = (json.dumps(state, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
            if len(data) > MAX_BYTES:
                raise OutboxError("outbox storage limit; existing queue preserved, operator attention required")
            try:
                self.request("PUT", self.url, {
                    "message": "ZonaOK Push outbox: " + self.lane,
                    "branch": BRANCH, "sha": sha,
                    "content": base64.b64encode(data).decode(),
                })
                return state
            except HTTPError as exc:
                if exc.code not in (409, 422) or attempt == 2:
                    raise OutboxError("outbox write HTTP " + str(exc.code)) from None
                time.sleep(0.5 * (attempt + 1))
        raise OutboxError("outbox concurrency retry exhausted")

    def add(self, payload):
        rows = records(self.lane, payload)
        at = now_iso()
        return self.mutate(lambda state: add_records(state, rows, at))

    def resolve(self, ack, blocked):
        at = now_iso()
        return self.mutate(lambda state: resolve(state, ack, blocked, at))


def event_outcomes(report, ok, ids):
    ack = set()
    blocked = {}
    if ok and confirmed(report.get("response", {}), len(ids)):
        ack.update(ids)
    for entry in report.get("individual", []):
        eid = entry.get("eventId")
        response = entry.get("response", {})
        if eid in ids and 200 <= entry.get("http", 0) < 300 and confirmed(response, 1):
            ack.add(eid)
        elif eid in ids and entry.get("http") == 400 and response.get("error") == "invalid_event":
            blocked[eid] = "invalid_event"
    if len(ids) == 1 and report.get("http") == 400 and report.get("response", {}).get("error") == "invalid_event":
        blocked[ids[0]] = "invalid_event"
    return ack, blocked


def incidence_outcomes(report, ok, ids):
    ack = set(report.get("acknowledgedIds", [])) & set(ids)
    blocked = {}
    if (ok and not report.get("deferred") and not report.get("rejected")
            and report.get("accepted", 0) + report.get("duplicates", 0) >= len(ids)):
        ack.update(ids)
    for failure in report.get("rejected", []):
        if failure.get("http") == 400 and failure.get("response", {}).get("error") == "invalid_incident":
            events = [e for m in failure.get("matches", []) for e in m.get("events", [])]
            if len(events) == 1 and events[0].get("eventId") in ids:
                blocked[events[0]["eventId"]] = "invalid_incident"
    return ack, blocked


def oidc_token():
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&audience=zonaok-push"
    request = Request(url, headers={"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urlopen(request, timeout=8) as response:
        return json.load(response)["value"]


def drain(store, payload, token_provider=oidc_token, event_sender=None, incident_sender=None,
          budget_seconds=100, batch_size=4):
    from zonaok_push_transport import deliver, send
    from zonaok_push_incidents_transport import transport, URL as INCIDENT_URL
    lane = store.lane
    incident = lane.endswith("-incidents")
    state = store.add(payload)  # Durable before obtaining OIDC or sending.
    ids = pending_ids(state, limit=40 if incident else 12)
    report = {"requests": 0, "accepted": 0, "duplicates": 0, "rejected": [],
              "deferred": 0, "stopped": False, "batches": [],
              "outbox": counts(state), "outboxAttempted": 0,
              "outboxAcknowledged": 0, "outboxBlockedNew": 0}
    if not ids:
        return report, True
    deadline=time.monotonic()+budget_seconds
    token=token_provider()
    def bounded_send(p,t,url):
        remaining=int(deadline-time.monotonic())-8
        if remaining<3:
            return 0,{"error":"network_failure","reason":"outbox_budget_deferred"}
        return send(p,t,url=url,attempts=1,timeout_seconds=min(25,remaining))
    from zonaok_push_transport import URL
    all_ok=True
    for offset in range(0,len(ids),batch_size):
        if deadline-time.monotonic()<12:
            report["deferred"]+=len(ids)-offset
            report["stopped"]=True
            all_ok=False
            break
        chunk=ids[offset:offset+batch_size]
        packet=packet_for(lane,state,chunk)
        if incident:
            result,ok=transport(packet,token,sender=incident_sender or
                (lambda p,t:bounded_send(p,t,INCIDENT_URL)),max_requests=7)
            ack,blocked=incidence_outcomes(result,ok,chunk)
            stopped=result.get("stopped",False)
        else:
            result,ok=deliver(packet,token,sender=event_sender or
                (lambda p,t:bounded_send(p,t,URL)))
            ack,blocked=event_outcomes(result,ok,chunk)
            stopped=(not ok and result.get("http")!=400 and not result.get("individual"))
        # Persist acknowledgements independently for each batch, before the next request.
        state=store.resolve(ack,blocked)
        report["batches"].append(result)
        report["requests"]+=result.get("requests",1+len(result.get("individual",[])))
        report["accepted"]+=result.get("accepted",result.get("response",{}).get("accepted",0))
        report["duplicates"]+=result.get("duplicates",result.get("response",{}).get("duplicates",0))
        report["rejected"].extend(result.get("rejected",[]))
        report["deferred"]+=result.get("deferred",0)
        report["outboxAttempted"]+=len(chunk)
        report["outboxAcknowledged"]+=len(ack)
        report["outboxBlockedNew"]+=len(blocked)
        report["outbox"]=counts(state)
        if blocked:
            print("::warning::Push outbox: invalid payload isolated, requires operator review",flush=True)
        if not ok or len(ack)!=len(chunk):
            all_ok=False
        if stopped:
            report["stopped"]=True
            report["deferred"]+=len(ids)-offset-len(chunk)
            break
    return report, all_ok and report["outbox"]["pending"]==0 and report["outbox"]["blocked"]==0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lane", choices=LANES)
    parser.add_argument("payload", type=Path)
    parser.add_argument("--budget-seconds",type=int,default=100,choices=range(20,201),metavar="20-200")
    args = parser.parse_args()
    report_path = Path("push-incidents-transport-report.json" if args.lane.endswith("-incidents") else "push-transport-report.json")
    try:
        payload = json.loads(args.payload.read_text(encoding="utf-8"))
        report, ok = drain(GitStore(args.lane), payload,budget_seconds=args.budget_seconds)
    except (OutboxError, OSError, ValueError, KeyError) as exc:
        # Never log credentials, request bodies or subscriber records.
        report, ok = {"outboxError": str(exc) if isinstance(exc, OutboxError) else type(exc).__name__}, False
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False), flush=True)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
