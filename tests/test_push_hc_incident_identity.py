"""Regressions for FECAPA archive IDs and isolated Worker rejections."""
import sys
import unittest
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "rfep")]

from zonaok_push_live_incidents import incident_id, internal_match_id
from zonaok_push_published import hc_incidents
from zonaok_push_incidents_transport import transport
from zonaok_push_outbox import incidence_outcomes

SEASON = "2026/2027"
FIXTURE = dict(leagueId="4774", matchId="146547", iso="2026-12-17", time="21:15",
               competition="NACIONAL CATALANA MASCULINA", home="EXEMPLE LOCAL",
               away="EXEMPLE VISITANT")
EVENT = dict(event="goal", period="P1", matchClock="19:34", team=FIXTURE["home"],
             player="#3 EXEMPLE", score="1-0", ordinal=1)
NOW = datetime.fromisoformat("2026-12-17T21:40:00+01:00")

class HcIncidenceIdentity(unittest.TestCase):
    def packet(self, fixture, now=NOW):
        event = dict(EVENT, eventId=incident_id(SEASON, fixture, EVENT))
        row = dict(fixture=fixture, observedAt=NOW.isoformat(), incidents=[event])
        packet = hc_incidents(
            dict(schema="zonaok-live-incidents-v1", season=SEASON, matches={"a": row}),
            {"events": [{"event":"start","fixture":FIXTURE}]}, {"matches":[FIXTURE]}, now)
        return packet, event

    def test_keeps_official_or_existing_internal_identity(self):
        for fixture in (FIXTURE, dict(FIXTURE, internalId=internal_match_id(SEASON, FIXTURE))):
            with self.subTest(fixture=fixture):
                p, e = self.packet(fixture)
                match, = p["matches"]
                self.assertEqual(match["fixture"].get("internalId"), fixture.get("internalId"))
                self.assertTrue(match["startedNow"])
                self.assertEqual(match["incidents"][0]["eventId"], e["eventId"])
                self.assertEqual(incident_id(SEASON, match["fixture"], e), e["eventId"])

    def test_rejects_bad_identity_without_blocking_healthy_incidents(self):
        packet, good = self.packet(FIXTURE)
        bad = dict(good, eventId="f"*64)
        packet["matches"][0]["incidents"] = [bad, good]
        def pretend_worker(p, token):
            m = p["matches"][0]
            for e in m["incidents"]:
                if incident_id(SEASON, m["fixture"], e) != e["eventId"]:
                    return 400, {"error":"invalid_incident_id"}
            return 200, {"ok":True,"accepted":len(m["incidents"]),"duplicates":0}
        report, ok = transport(packet,"mock-only",sender=pretend_worker)
        self.assertFalse(report["stopped"])
        self.assertFalse(ok)
        ack, blocked = incidence_outcomes(report, ok, [good["eventId"], bad["eventId"]])
        self.assertEqual(ack,{good["eventId"]})
        self.assertEqual(blocked,{bad["eventId"]:"invalid_incident_id"})

    def test_historical_incidents_are_not_queued(self):
        p, _ = self.packet(FIXTURE, datetime.fromisoformat("2026-12-18T20:35:00+01:00"))
        self.assertEqual(p["matches"],[])
