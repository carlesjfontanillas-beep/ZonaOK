import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from zonaok_push_live_incidents import candidates, parse_incidents, modal_identity, incident_id, LIVE

FIXTURE = {"iso":"2026-11-21","time":"19:45","competition":"NACIONAL CATALANA MASCULINA","home":"HOQUEI CLUB CASTELLAR","away":"UEH BARBERÀ","leagueId":"4774","matchId":"146394"}

class LiveIncidentTests(unittest.TestCase):
    def test_parses_goals_cards_direct_free_hits_and_team_fouls(self):
        text = """INCIDÈNCIES
PERÍODE 2
P2 01:58
Image
FALTA DIRECTA PER A UEH BARBERÀ
Al llançament...
#10 SERRA ASENSIO, MARC
P1 10:56
2 - 0
Image
GOL HOQUEI CLUB CASTELLAR
#9 CURTIELLAS PEREA, PAU
P1 20:34
Image
TARGETA GROGA UEH BARBERÀ
#22 LOPEZ GARCIA, IGNASI
P1 23:00
Image
FALTA UEH BARBERÀ
"""
        got = parse_incidents(text, FIXTURE, observed_at="2026-11-21T20:00:00Z")
        self.assertEqual([x["event"] for x in got], ["directFoul", "goal", "card", "foul"])
        self.assertEqual(got[0]["team"], "UEH BARBERÀ")
        self.assertEqual(got[1]["score"], "2-0")
        self.assertEqual(got[2]["matchClock"], "20:34")
        self.assertEqual(got[3]["team"], "UEH BARBERÀ")
        self.assertEqual(got[3]["matchClock"], "23:00")
        self.assertTrue(all(len(x["eventId"]) == 64 for x in got))
        self.assertEqual(got, parse_incidents(text, FIXTURE, observed_at="2026-11-21T20:00:00Z"))

    def test_candidates_enrich_only_from_verified_idp_document(self):
        now = datetime(2026, 11, 21, 19, 55, tzinfo=timezone.utc)
        fixture = dict(FIXTURE, matchId="", leagueId="", status="EN JOC")
        catalog = {"schema":"zonaok-partits-total-v1","season":"2026/2027","matches":[fixture]}
        saved = {"schema":"zonaok-live-idp-v1","season":"2026/2027","rows":[dict(FIXTURE,matchId="146394",leagueId="4774")]}
        got = candidates(catalog, now=now, verified_idp=saved)
        self.assertEqual(got[0]["fixture"]["matchId"], "146394")
        self.assertEqual(got[0]["fixture"]["leagueId"], "4774")
        self.assertEqual(candidates(catalog, now=now)[0]["fixture"]["matchId"], "")

    def test_recent_nacional_matches_include_lagging_and_final_catalog_status(self):
        now = datetime(2026, 11, 21, 19, 55, tzinfo=timezone.utc)
        missing_id = dict(FIXTURE, iso="2026-11-21", home="CLUB PATÍ SENSE ID", away="VISITANT", leagueId="", matchId="", status="EN JOC")
        rows = [dict(FIXTURE, status="EN JOC"), dict(FIXTURE, matchId="2", competition="OK LIGA IBERDROLA", status="EN JOC"), dict(FIXTURE, matchId="146395", away="CP SANT CELONI", status="FINAL"), missing_id]
        doc = {"schema":"zonaok-partits-total-v1", "season":"2026/2027", "matches":rows}
        selected = candidates(doc, now=now)
        self.assertEqual([m["fixture"]["matchId"] for m in selected], ["146394", "146395", ""])
        stale_status = dict(FIXTURE, matchId="146396", status="PRÈVIA")
        stale_doc = {"schema":"zonaok-partits-total-v1", "season":"2026/2027", "matches":[stale_status]}
        self.assertEqual([m["fixture"]["matchId"] for m in candidates(stale_doc, now=now)], ["146396"])
        too_old = dict(stale_status, iso="2026-11-21", time="13:00")
        self.assertEqual(candidates({"schema":"zonaok-partits-total-v1", "season":"2026/2027", "matches":[too_old]}, now=now), [])
        self.assertTrue(selected[-1]["fixture"]["internalId"].startswith("zonaok:"))
        with self.assertRaises(ValueError): candidates({"matches":[]}, now=now)
        duplicate = dict(missing_id)
        self.assertEqual(candidates({"schema":"zonaok-partits-total-v1", "season":"2026/2027", "matches":[missing_id, duplicate]}, now=now), [])


    def test_modal_exact_identity_and_live_period(self):
        fixture=dict(FIXTURE, iso="2026-11-29", time="12:00", home="VICIO PHC SANT CUGAT", away="CLUB HOQUEI CADÍ", matchId="")
        body="FITXA DEL PARTIT\nNACIONAL CATALANA MASCULINA - JORNADA 10\n29/11/2026 - 12:00\nVICIO PHC SANT CUGAT\n3 - 2\nPERIODE 2\nCLUB HOQUEI CADÍ"
        self.assertTrue(modal_identity(body,fixture))
        self.assertFalse(modal_identity(body,dict(fixture,iso="2026-11-28")))
        self.assertFalse(modal_identity(body,dict(fixture,away="BARÇA")))
        self.assertFalse(modal_identity(body,dict(fixture,competition="NACIONAL CATALANA FEMENINA")))
        self.assertIn("PERIODE 2",LIVE)

    def test_incident_identity_stable_when_official_id_discovered(self):
        f=dict(FIXTURE, internalId="zonaok:verified-fixture", matchId="", leagueId="")
        item={"event":"goal","period":"P2","matchClock":"09:10","team":"HOQUEI CLUB CASTELLAR","player":"#9 TEST","score":"3-2","ordinal":1}
        self.assertEqual(incident_id("2026/2027",f,item),incident_id("2026/2027",dict(f,leagueId="4774",matchId="146394"),item))

    def test_missing_final_archive_recovered_after_ten_minutes(self):
        import os
        from unittest.mock import patch
        row=dict(FIXTURE,status="FINAL",homeScore=4,awayScore=2,finalDetectedAt="2026-11-21T19:55:00Z")
        doc={"schema":"zonaok-partits-total-v1","season":"2026/2027","matches":[row]}
        now=datetime(2026,11,21,20,30,tzinfo=timezone.utc)
        complete={"matches":{"4774|146394":{"matchStatus":"FINAL","incidents":[{"event":"goal"}]}}}
        with patch.dict(os.environ,{"ZONAOK_URGENT_LIVE":"1"}):
            self.assertEqual(len(candidates(doc,now=now,archive={})),1)
            self.assertEqual(candidates(doc,now=now,archive=complete),[])
            self.assertEqual(candidates(doc,now=datetime(2026,11,22,4,tzinfo=timezone.utc),archive={}),[])

if __name__ == "__main__": unittest.main()
