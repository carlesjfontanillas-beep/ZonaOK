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
    def test_explicit_favorite(self):
        event=scheduled_starts([fixture()],{},START)["queue"][0]
        team="TEAM|BARÇA|WSE CHAMPIONS LEAGUE MEN"
        self.assertTrue(favorite_matches(event,[team],{team:"WS:339"}))
        self.assertFalse(favorite_matches(event,[team],{team:"HE:339"}))
        self.assertFalse(favorite_matches(event,[team],{}))
        self.assertFalse(favorite_matches(event,[],{team:"WS:339"}))
if __name__=="__main__":
    unittest.main()
