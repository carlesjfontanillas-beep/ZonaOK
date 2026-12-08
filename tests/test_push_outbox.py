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
        self.assertEqual(calls,[ids[:4],ids[4:8]])
        self.assertEqual(q.counts(s.state),{"pending":5,"blocked":0,"done":4})
        calls.clear()
        def recovered(p,t):
            got=[e["eventId"] for m in p["matches"] for e in m["incidents"]]
            calls.append(got)
            return 200,{"ok":True,"accepted":len(got)}
        r,ok=q.drain(s,incidents(),lambda:"fake",incident_sender=recovered)
        self.assertTrue(ok)
        self.assertEqual(calls,[ids[4:8],ids[8:]])
        self.assertEqual(q.counts(s.state)["done"],9)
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
        self.assertFalse(ok)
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
