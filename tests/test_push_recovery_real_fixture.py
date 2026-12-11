"""Replay the actual fixture identity in isolation; never use real network or GitStore."""
import sys, unittest, os
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import zonaok_push_outbox as q
from zonaok_push_events import detect
from test_push_outbox import MemoryStore

class RealFixtureReplay(unittest.TestCase):
    @patch.object(q, "now_iso", new=lambda: "2026-12-08T19:00:00+00:00")
    def test_start_finish_outage_empty_retry_duplicate(self):
        fixture=dict(iso="2026-12-08",time="18:00",competition="NACIONAL CATALANA MASCULINA",
                     home="CLUB PATÍ BELL-LLOC",away="CH CALDES RECAM LÀSER",leagueId="4774",matchId="146405",
                     status="PREVIA",lastDirecteAt="2026-12-08T16:59:00Z")
        def cat(row):return {"schema":"zonaok-partits-total-v1","season":q.SEASON,"matches":[row]}
        start=dict(fixture,status="EN JOC",lastDirecteAt="2026-12-08T17:02:00Z")
        final=dict(start,status="FINAL",homeScore=4,awayScore=4,lastDirecteAt="2026-12-08T18:55:44Z")
        stamp=lambda s:datetime.fromisoformat(s.replace("Z","+00:00"))
        a=detect(cat(fixture),cat(start),since=stamp(fixture["lastDirecteAt"]),now=stamp("2026-12-08T17:03:00Z"),source="directe")
        b=detect(cat(start),cat(final),since=stamp(start["lastDirecteAt"]),now=stamp("2026-12-08T18:56:00Z"),source="directe")
        self.assertEqual([x["event"] for x in a+b],["start","finish"])
        self.assertEqual([x["fixture"]["homeScore"] for x in b],[4])
        packet=lambda rows:{"schema":"zonaok-push-event-batch-v1","season":q.SEASON,"events":rows}
        s=MemoryStore("hc-events")
        ids=[e["eventId"] for e in a+b]
        def outage(p,t):
            self.assertEqual([e["eventId"] for e in p["events"]],ids)
            return 503,{"ok":False,"pending":2,"accepted":0,"duplicates":0}
        r,ok=q.drain(s,packet(a+b),lambda:"fake",event_sender=outage)
        self.assertFalse(ok);self.assertEqual(q.counts(s.state)["pending"],2)
        print("SIMULATION 503: two pending; persisted before transport")
        def recovered(p,t):
            self.assertEqual([e["eventId"] for e in p["events"]],ids)
            return 200,{"ok":True,"accepted":1,"duplicates":1,"pending":0}
        r,ok=q.drain(s,packet([]),lambda:"fake",event_sender=recovered)
        self.assertTrue(ok);self.assertEqual(q.counts(s.state)["pending"],0)
        q.drain(s,packet(a+b),lambda:self.fail("duplicate sent"))
        print("SIMULATION: empty next capture recovers two IDs; replay suppressed")

if __name__=="__main__":unittest.main()
