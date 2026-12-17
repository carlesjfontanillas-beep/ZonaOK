import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import zonaok_push_outbox as q

A, B = "a"*64, "b"*64
def events(*ids):
    return {"schema":"zonaok-push-event-batch-v1","season":q.SEASON,
            "events":[{"eventId":i,"event":"finish","source":"FECAPA","fixture":{}} for i in ids]}
def incidents(*ids):
    return {"schema":"zonaok-push-live-incidents-v1","season":q.SEASON,
            "matches":[{"fixture":{"matchId":"123"},"incidents":[{"eventId":i,"event":"goal"} for i in ids]}]}

class MemoryStore:
    def __init__(self,lane):
        self.lane=lane
        self.state=q.blank(lane)
    def add(self,payload):
        q.add_records(self.state,q.records(self.lane,payload),q.now_iso())
        return self.state
    def resolve(self,ack,blocked):
        q.resolve(self.state,ack,blocked,q.now_iso())
        return self.state

class DurablePushTests(unittest.TestCase):
    def test_backlog_after_successful_slice_is_not_failure(self):
        for lane in ("hc-events", "he-events", "ws-events"):
            with self.subTest(lane=lane):
                s=MemoryStore(lane)
                ids=[format(i,"064x") for i in range(1,14)]
                packet=events(*ids)
                for e in packet["events"]:
                    e["source"]={"hc-events":"FECAPA","he-events":"RFEP","ws-events":"WSE"}[lane]
                    if lane == "ws-events":
                        e["observedAt"]=q.now_iso()
                def sender(p,t):
                    rows=p["events"]
                    response={"ok":True,"accepted":len(rows),"pending":0}
                    if lane=="ws-events":
                        response["wsResults"]={e["eventId"]:"accepted" for e in rows}
                    return 200,response
                r,ok=q.drain(s,packet,lambda:"fake",event_sender=sender)
                self.assertTrue(ok)
                self.assertEqual(r["outboxAcknowledged"],12)
                self.assertEqual(r["outboxSelectedPending"],0)
                self.assertEqual(r["outboxBacklog"],1)
                self.assertEqual(r["outbox"]["pending"],1)
                r,ok=q.drain(s,events(),lambda:"fake",event_sender=sender)
                self.assertTrue(ok)
                self.assertEqual(r["outbox"]["pending"],0)

    def test_partial_batch_survives_next_empty_capture(self):
        s=MemoryStore("hc-events")
        def unavailable(p,t):return 503,{"ok":False,"accepted":0,"duplicates":0,"pending":len(p["events"])}
        report,ok=q.drain(s,events(A,B),lambda:"fake",event_sender=unavailable)
        self.assertFalse(ok)
        self.assertEqual(report["outbox"]["pending"],2)
        def available(p,t):
            self.assertEqual({e["eventId"] for e in p["events"]},{A,B})
            return 200,{"ok":True,"accepted":1,"duplicates":1,"pending":0}
        report,ok=q.drain(s,events(),lambda:"fake",event_sender=available)
        self.assertTrue(ok)
        self.assertEqual(report["outbox"]["pending"],0)
        q.drain(s,events(A),lambda:self.fail("duplicate should not authenticate"))
    def test_small_incidence_batches_checkpoint_before_outage(self):
        ids=[format(i,"064x") for i in range(1,10)]
        s=MemoryStore("hc-incidents")
        calls=[]
        def sender(p,t):
            got=[e["eventId"] for m in p["matches"] for e in m["incidents"]]
            calls.append(got)
            if len(calls)==2:return 0,{"error":"network_failure","reason":"curl_timeout"}
            return 200,{"ok":True,"accepted":len(got)}
        r,ok=q.drain(s,incidents(*ids),lambda:"fake",incident_sender=sender)
        self.assertFalse(ok)
        self.assertEqual(calls,[ids[:2],ids[2:4]])
        self.assertEqual(q.counts(s.state),{"pending":7,"blocked":0,"done":2})
        calls.clear()
        def recovered(p,t):
            got=[e["eventId"] for m in p["matches"] for e in m["incidents"]]
            calls.append(got)
            return 200,{"ok":True,"accepted":len(got)}
        r,ok=q.drain(s,incidents(),lambda:"fake",incident_sender=recovered)
        self.assertTrue(ok)
        self.assertEqual(calls,[ids[2:4],ids[4:6],ids[6:8],ids[8:]])
        self.assertEqual(q.counts(s.state)["done"],9)
    def test_he_ambiguous_ok_does_not_stop_later_batches(self):
        for first in ({"ok":True,"accepted":0,"duplicates":0,"pending":0},
                      {"ok":True,"accepted":1,"duplicates":0,"pending":1}):
            s=MemoryStore("he-incidents")
            ids=[format(i,"064x") for i in range(1,7)]
            calls=[]
            def sender(p,t):
                got=[e["eventId"] for m in p["matches"] for e in m["incidents"]]
                calls.append(got)
                return 200,first if len(calls)==1 else {"ok":True,"accepted":len(got)}
            r,ok=q.drain(s,incidents(*ids),lambda:"fake",incident_sender=sender)
            self.assertFalse(ok)
            self.assertFalse(r["stopped"])
            self.assertEqual(calls,[ids[:2],ids[2:4],ids[4:]])
            self.assertEqual(q.pending_ids(s.state),ids[:2])
            self.assertEqual(r["outboxAcknowledged"],4)
            self.assertEqual(r["rejected"][0]["eventIds"],ids[:2])

    def test_he_still_stops_on_global_denial(self):
        for status in (401,403,429,503):
            with self.subTest(status=status):
                s=MemoryStore("he-incidents")
                ids=[format(i,"064x") for i in range(1,5)]
                r,ok=q.drain(s,incidents(*ids),lambda:"fake",
                             incident_sender=lambda p,t:(status,{"error":"unavailable"}))
                self.assertFalse(ok)
                self.assertTrue(r["stopped"])
                self.assertEqual(r["requests"],1)
                self.assertEqual(q.pending_ids(s.state),ids)

    def test_two_per_fixture_and_clock_order(self):
        s=MemoryStore("hc-incidents")
        ids=[format(i,"064x") for i in range(1,8)]
        packet=incidents()
        packet["matches"]=[
            {"fixture":{"matchId":"1"},"incidents":[{"eventId":ids[i],"event":"goal","period":p,"matchClock":c} for i,p,c in [(0,"P2","02:00"),(1,"P1","05:00"),(2,"P1","19:00"),(3,"P2","23:00")]]},
            {"fixture":{"matchId":"2"},"incidents":[{"eventId":ids[i],"event":"goal","period":p,"matchClock":c} for i,p,c in [(4,"P2","01:00"),(5,"P1","18:00"),(6,"P1","10:00")]]}]
        seen=[]
        def sender(p,t):
            group={m["fixture"]["matchId"]:[e["eventId"] for e in m["incidents"]] for m in p["matches"]}
            self.assertTrue(all(len(v)<=2 for v in group.values()))
            seen.append(group)
            return 200,{"ok":True,"accepted":sum(map(len,group.values()))}
        r,ok=q.drain(s,packet,lambda:"fake",incident_sender=sender)
        self.assertTrue(ok)
        self.assertEqual(seen,[{"1":[ids[2],ids[1]],"2":[ids[5],ids[6]]},{"1":[ids[3],ids[0]],"2":[ids[4]]}])
    def test_outside_window_preserved_and_other_fixture_recovered(self):
        s=MemoryStore("hc-incidents")
        packet=incidents(A)
        packet["matches"].append({"fixture":{"matchId":"456"},"incidents":[{"eventId":B,"event":"goal"}]})
        def sender(p,t):
            if any(m["fixture"]["matchId"]=="123" for m in p["matches"]):return 422,{"error":"incident_outside_window"}
            return 200,{"ok":True,"accepted":1}
        r,ok=q.drain(s,packet,lambda:"fake",incident_sender=sender)
        self.assertTrue(ok)
        self.assertEqual(q.counts(s.state),{"pending":0,"blocked":1,"done":1})
        self.assertEqual(s.state["items"][A]["reason"],"incident_outside_window")
    def test_stale_notification_expires_before_send_and_stays_deduplicated(self):
        store = MemoryStore("hc-events")
        with patch.object(q, "now_iso", return_value="2026-12-09T20:00:00+00:00"):
            store.add(events(A))
        replay = events(A, B)
        replay["events"][0]["observedAt"] = "2026-12-09T20:00:00Z"

        def sender(packet, token):
            self.assertEqual([event["eventId"] for event in packet["events"]], [B])
            return 200, {"ok": True, "accepted": 1}

        with patch.object(q, "now_iso", return_value="2026-12-10T02:00:00+00:00"):
            report, ok = q.drain(store, replay, lambda: "fake", event_sender=sender)
        self.assertTrue(ok)
        self.assertEqual(report["outboxExpired"], 1)
        self.assertEqual(store.state["items"][A]["status"], "expired")

    def test_three_hour_expiry_keeps_newer_rows_in_the_queue(self):
        store = MemoryStore("hc-events")
        with patch.object(q, "now_iso", return_value="2026-12-11T08:00:00+00:00"):
            store.add(events(A))
        with patch.object(q, "now_iso", return_value="2026-12-11T08:01:00+00:00"):
            store.add(events(B))
        with patch.object(q, "now_iso", return_value="2026-12-11T11:00:00+00:00"):
            store.add(events())

        self.assertEqual(q.pending_ids(store.state), [B])
        self.assertEqual(store.state["items"][A]["status"], "expired")
        with patch.object(q, "now_iso", return_value="2026-12-11T11:01:00+00:00"):
            store.add(events(A))
        self.assertEqual(q.pending_ids(store.state), [])
        self.assertEqual(store.state["items"][A]["status"], "expired")

    def test_event_outside_worker_window_does_not_block_fresh_event(self):
        store = MemoryStore("hc-events")

        def sender(packet, token):
            if any(event["eventId"] == A for event in packet["events"]):
                return 422, {"error": "event_outside_window"}
            return 200, {"ok": True, "accepted": 1}

        _, ok = q.drain(store, events(A, B), lambda: "fake", event_sender=sender)
        self.assertTrue(ok)
        self.assertEqual(store.state["items"][A]["reason"], "event_outside_window")
        self.assertEqual(store.state["items"][B]["status"], "done")
        _, ok = q.drain(store, events(B), lambda: self.fail("no pending events"))
        self.assertTrue(ok)

    def test_incident_outside_window_isolated_within_same_match(self):
        store = MemoryStore("hc-incidents")

        def sender(packet, token):
            ids = [event["eventId"] for match in packet["matches"] for event in match["incidents"]]
            if A in ids:
                return 422, {"error": "incident_outside_window"}
            return 200, {"ok": True, "accepted": 1}

        _, ok = q.drain(store, incidents(A, B), lambda: "fake", incident_sender=sender)
        self.assertTrue(ok)
        self.assertEqual(store.state["items"][A]["reason"], "incident_outside_window")
        self.assertEqual(store.state["items"][B]["status"], "done")

    def test_persist_before_auth_failure(self):
        s=MemoryStore("hc-events")
        def fail():raise OSError("no OIDC")
        with self.assertRaises(OSError):q.drain(s,events(A),fail)
        self.assertEqual(q.counts(s.state)["pending"],1)
    def test_invalid_isolated_but_other_event_acknowledged(self):
        s=MemoryStore("hc-events")
        def sender(p,t):
            return (400,{"error":"invalid_event"}) if any(x["eventId"]==A for x in p["events"]) else (200,{"ok":True,"accepted":1})
        r,ok=q.drain(s,events(A,B),lambda:"fake",event_sender=sender)
        self.assertTrue(ok)
        self.assertEqual(q.counts(s.state),{"pending":0,"blocked":1,"done":1})
        q.drain(s,events(A),lambda:self.fail("blocked should not authenticate"))
    def test_incidents_preserve_ids_and_envelope(self):
        s=MemoryStore("hc-incidents")
        def sender(p,t):
            self.assertEqual(len(p["matches"]),1)
            self.assertEqual({e["eventId"] for e in p["matches"][0]["incidents"]},{A,B})
            return 200,{"ok":True,"accepted":2}
        r,ok=q.drain(s,incidents(A,B),lambda:"fake",incident_sender=sender)
        self.assertTrue(ok)
        self.assertEqual(r["outbox"]["pending"],0)
    def test_unconfirmed_200_is_not_ack(self):
        s=MemoryStore("hc-events")
        r,ok=q.drain(s,events(A),lambda:"fake",event_sender=lambda p,t:(200,{"ok":True,"accepted":0,"pending":1}))
        self.assertFalse(ok)
        self.assertEqual(r["outbox"]["pending"],1)
    def test_original_payload_and_blocked_are_preserved(self):
        s=MemoryStore("hc-events")
        first=events(A);first["events"][0]["fixture"]={"home":"original"}
        s.add(first)
        s.add(events(A))
        self.assertEqual(q.packet_for(s.lane,s.state,[A])["events"][0]["fixture"],{"home":"original"})
        s.resolve(set(),{A:"invalid_event"})
        s.add(events(A))
        self.assertEqual(q.counts(s.state)["blocked"],1)
    def test_storage_compare_and_swap_retries_conflict(self):
        from urllib.error import HTTPError
        import os
        with patch.dict(os.environ,{"GITHUB_ACTIONS":"true","GITHUB_REF":"refs/heads/main","GH_TOKEN":"fake","GITHUB_REPOSITORY":"test/test"}):
            store=q.GitStore("hc-events")
        import copy
        old=q.blank("hc-events")
        concurrent=q.blank("hc-events")
        q.add_records(concurrent,q.records("hc-events",events(B)),q.now_iso())
        with patch.object(store,"load",side_effect=[(copy.deepcopy(old),"old"),(copy.deepcopy(concurrent),"new")]), patch.object(store,"request",side_effect=[HTTPError("test",409,"conflict",None,None),{}]), patch.object(q.time,"sleep"):
            state=store.add(events(A))
        self.assertEqual(set(state["items"]),{A,B})
    def test_detector_order_preserved(self):
        s=MemoryStore("hc-events")
        s.add(events(B,A))
        self.assertEqual(q.pending_ids(s.state),[B,A])
    def test_wrong_source_rejected(self):
        with self.assertRaises(q.OutboxError):q.records("he-events",events(A))

if __name__=="__main__":unittest.main()
