import unittest
from datetime import datetime, timedelta, timezone
from push_prepare import prepare, acknowledge, scheduled_starts, favorite_matches

START = datetime(2026,12,12,17,tzinfo=timezone.utc)
NOW = START + timedelta(minutes=35)
def fixture(mid="1", **kw):
    return {"source":"WSE","federation":"WS","leagueId":"339","matchId":mid,
            "scheduleConfirmed":True,"startAt":START.isoformat(),"iso":"2026-12-12","time":"18:00",
            "competition":"WSE CHAMPIONS LEAGUE MEN","home":"BARÇA","away":"CP CALAFELL",**kw}
def event(eid,clock,when=NOW,**kw):
    return {"eventId":eid,"event":"goal","period":"P1","matchClock":clock,
            "observedAt":when.isoformat(),**kw}
def snap(events,mid="1",now=NOW,**kw):
    return {"source":"WSE","federation":"WS","leagueId":"339","matchId":mid,
            "capturedAt":now.isoformat(),"events":events,**kw}
class PushTests(unittest.TestCase):
    def test_baseline_and_duplicate(self):
        old=event("old","23:00")
        state,batch=prepare([fixture()],[snap([old])],{},NOW)
        self.assertEqual(batch,[])
        new=event("new","20:00")
        state,batch=prepare([fixture()],[snap([old,new])],state,NOW)
        self.assertEqual(len(batch),1)
        state2,batch2=prepare([fixture()],[snap([old,new])],state,NOW)
        self.assertEqual(batch,batch2)
        state=acknowledge(state2,[batch[0]["eventId"]])
        self.assertFalse(prepare([fixture()],[snap([old,new])],state,NOW)[1])
    def test_order_and_cap(self):
        baseline={"baseline":["339:1","339:2"]}
        a=event("a","24:00",NOW)
        b=event("b","18:00",NOW-timedelta(seconds=10))
        c=event("c","02:00",NOW-timedelta(seconds=20))
        d=event("d","20:00",NOW)
        state,batch=prepare([fixture(),fixture("2")],[snap([c,b,a]),snap([d],"2")],baseline,NOW)
        self.assertEqual(len(batch),3)
        self.assertEqual([e["matchClock"] for e in batch if e["fixture"]["matchId"]=="1"],["24:00","18:00"])
        self.assertEqual(len(state["queue"]),4)
        after=acknowledge(state,[batch[0]["eventId"]])
        self.assertEqual(len(after["queue"]),3)
    def test_stale_and_unverified(self):
        for f in [fixture(startAt="2026-12-12T17:00:00"),fixture(startAt=None),
                  fixture(scheduleConfirmed=False),fixture(startAt=(START-timedelta(days=1)).isoformat()),
                  fixture(source="RFEP")]:
            self.assertFalse(prepare([f],[snap([event("a","10:00")])],{"baseline":["339:1"]},NOW)[1])
    def test_schedule_start_and_no_replay(self):
        state=scheduled_starts([fixture()],{},START)
        self.assertEqual(len(state["queue"]),1)
        state=scheduled_starts([fixture()],state,START+timedelta(minutes=1))
        self.assertEqual(len(state["queue"]),1)
        self.assertFalse(scheduled_starts([fixture()],{},START+timedelta(minutes=5))["queue"])
        self.assertFalse(scheduled_starts([fixture(status="FINAL")],{},START)["queue"])
        self.assertFalse(scheduled_starts([fixture(startAt=None)],{},START)["queue"])
        state,batch=prepare([fixture()],[snap([event("live-start","25:00",event="start")])],state,NOW)
        self.assertEqual(len(batch),1)
    def test_agenda_start_without_official_id(self):
        state=scheduled_starts([fixture("")],{},START)
        self.assertEqual(len(state["queue"]),1)
        state=scheduled_starts([fixture("123")],state,START+timedelta(minutes=1))
        self.assertEqual(len(state["queue"]),1)
        state["baseline"]=["339:123"]
        state,batch=prepare([fixture("123")],[snap([event("live-start","25:00",event="start")],"123")],state,NOW)
        self.assertEqual(len(batch),1)
        self.assertEqual(batch[0]["event"],"start")
    def test_explicit_favorite(self):
        event=scheduled_starts([fixture()],{},START)["queue"][0]
        team="TEAM|BARÇA|WSE CHAMPIONS LEAGUE MEN"
        self.assertTrue(favorite_matches(event,[team],{team:"WS:339"}))
        self.assertFalse(favorite_matches(event,[team],{team:"HE:339"}))
        self.assertFalse(favorite_matches(event,[team],{}))
        self.assertFalse(favorite_matches(event,[],{team:"WS:339"}))
class ContractTests(unittest.TestCase):
    def candidates(self):
        state=scheduled_starts([fixture()],{},START)
        state["baseline"]=["339:1"]
        shot=event("penalty","15:00",event="penaltyShot",team="BARÇA",outcome="missed")
        return prepare([fixture()],[snap([shot])],state,NOW)[1]
    def test_existing_envelope_shapes(self):
        from push_contract import packets
        b=self.candidates()
        result=packets(b)
        self.assertEqual(result["rejected"],[])
        self.assertTrue(result["dryRun"])
        self.assertEqual([p["lane"] for p in result["packets"]],["ws-events","ws-incidents"])
        first,second=[p["packet"] for p in result["packets"]]
        self.assertEqual(first["schema"],"zonaok-push-event-batch-v1")
        self.assertEqual(second["schema"],"zonaok-push-live-incidents-v1")
        self.assertEqual(first["events"][0]["startSource"],"Agenda")
        self.assertEqual(first["events"][0]["fixture"]["category"],"WSE CHAMPIONS LEAGUE MEN")
        self.assertEqual(len(first["events"][0]["eventId"]),64)
        self.assertEqual(second["matches"][0]["incidents"][0]["event"],"penaltyShot")
        self.assertEqual(second["matches"][0]["incidents"][0]["outcome"],"missed")
    def test_invalid_or_duplicate_candidate(self):
        from push_contract import packets
        a,b=self.candidates()
        result=packets([a,a,{**b,"team":"Other"}, {**b,"source":"RFEP"}])
        self.assertEqual(len(result["rejected"]),3)
        self.assertEqual(len(result["packets"]),1)
    def test_verified_final(self):
        from push_contract import packets
        a=self.candidates()[0]
        end={**a,"event":"final","fixture":{**a["fixture"],"status":"FINAL","homeScore":3,"awayScore":1}}
        result=packets([end])
        self.assertFalse(result["rejected"])
        self.assertEqual(result["packets"][0]["packet"]["events"][0]["event"],"finish")
        self.assertTrue(packets([{**end,"fixture":{**end["fixture"],"homeScore":None}}])["rejected"])
    def test_real_ws_direct_foul_and_extra_periods(self):
        from push_contract import packets
        # The real WS reader emits directFoul and P3/P4.
        items=[event("extra2","03:00",event="directFoul",team="BARÇA",period="P4"),
               event("extra1","01:00",event="directFoul",team="BARÇA",period="P3")]
        state,batch=prepare([fixture()],[snap(items)],{"baseline":["339:1"]},NOW)
        self.assertEqual([e["period"] for e in batch],["P3","P4"])
        self.assertFalse(packets(batch)["rejected"])

class OutboxTests(unittest.TestCase):
    def test_isolated_lanes_and_no_real_sends(self):
        import sys
        from pathlib import Path
        from unittest.mock import patch
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
        from zonaok_push_outbox import records, blank, add_records, pending_ids, packet_for, GitStore, OutboxError
        from push_contract import packets
        b=ContractTests().candidates()
        for item in packets(b)["packets"]:
            lane,packet=item["lane"],item["packet"]
            rows=records(lane,packet)
            state=blank(lane)
            add_records(state,rows,NOW.isoformat())
            self.assertEqual(len(pending_ids(state)),1)
            self.assertEqual(records(lane,packet_for(lane,state,pending_ids(state))),rows)
            for wrong in ("hc-"+lane.split("-")[1],"he-"+lane.split("-")[1]):
                with self.assertRaises(OutboxError):
                    records(wrong,packet)
            with patch.dict("os.environ",{"GITHUB_ACTIONS":"true","GITHUB_REF":"refs/heads/main","WS_PUSH_ENABLED":"0"},clear=True):
                with self.assertRaisesRegex(OutboxError,"disabled"):
                    GitStore(lane)

if __name__=="__main__":
    unittest.main()
