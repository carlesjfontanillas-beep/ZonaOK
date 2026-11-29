import sys
import unittest
from pathlib import Path
from datetime import datetime, timezone
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from zonaok_live_idp import resolve, merge, document, pending_candidates

class LiveIDPTests(unittest.TestCase):
    def setUp(self):
        self.fixture = dict(iso="2026-11-28", time="18:00", competition="NACIONAL CATALANA FEMENINA", home="Olesa", away="Vilanova", leagueId="", matchId="")
        self.calendar = dict(self.fixture, leagueId="4775", matchId="146639")

    def test_exact_match(self):
        result = resolve(self.fixture, [self.calendar])
        self.assertEqual(result["matchId"], "146639")
        self.assertEqual(result["actaUrl"], "https://www.hoqueipatins.fecapa.cat/?filtro=11291&liga=4775&vista=calendar&partido=146639")

    def test_aliases_and_schedule_time_drift(self):
        fixture = dict(self.fixture, home="UEHB", away="HCA", competition="NACIONAL CATALANA MASCULINA")
        official = dict(fixture, leagueId="4774", matchId="146642", time="19:00",
                        home="UEH BARBERÀ LLEIDANET", away="HOQUEI CLUB ALPICAT")
        self.assertEqual(resolve(fixture, [official])["matchId"], "146642")

    def test_wrong_and_ambiguous_match(self):
        for wrong in (dict(self.calendar, leagueId="4774"), dict(self.calendar, home="Vilanova", away="Olesa")):
            self.assertIsNone(resolve(self.fixture, [wrong]))
        self.assertIsNone(resolve(self.fixture, [self.calendar, dict(self.calendar, matchId="146640")]))

    def test_merge_preserves_and_does_not_overwrite(self):
        row = resolve(self.fixture, [self.calendar])
        self.assertEqual(merge(document([row]), document([]))["rows"], [row])
        self.assertEqual(merge(document([row]), document([dict(row, matchId="146640")]))["rows"], [row])
        self.assertEqual(merge(document([row]), document([dict(row, home="Other")]))["rows"], [row])


    def test_kickoff_and_retry_only_missing_idp(self):
        def catalog(*rows):
            return {"schema":"zonaok-partits-total-v1", "season":"2026/2027", "matches":list(rows)}
        def selected(now, saved=None, lookahead=0, rows=None):
            return pending_candidates(catalog(*(rows if rows is not None else [dict(self.fixture, status="PREVIA")])),
                                      saved if saved is not None else document([]),
                                      now=datetime.fromisoformat(now), lookahead=lookahead)["matches"]
        self.assertEqual(selected("2026-11-28T16:59:00+00:00"), [])
        self.assertEqual(len(selected("2026-11-28T16:59:00+00:00", lookahead=8)), 1)
        self.assertEqual(len(selected("2026-11-28T17:00:00+00:00")), 1)
        self.assertEqual(len(selected("2026-11-28T17:02:00+00:00")), 1)
        self.assertEqual(selected("2026-11-28T17:04:00+00:00", document([resolve(self.fixture,[self.calendar])])), [])
        direct=dict(resolve(self.fixture,[self.calendar]),actaUrl="https://www.hoqueipatins.fecapa.cat/?partido=146639")
        self.assertEqual(selected("2026-11-28T17:04:00+00:00", document([direct])), [])
        wrong=dict(direct,actaUrl="https://www.hoqueipatins.fecapa.cat/?partido=146640")
        self.assertEqual(len(selected("2026-11-28T17:04:00+00:00", document([wrong]))),1)
        self.assertEqual(selected("2026-11-28T17:04:00+00:00", rows=[dict(self.calendar,status="PREVIA")]), [])
        self.assertEqual(len(selected("2026-11-28T17:04:00+00:00", rows=[dict(self.fixture,status="FINAL")])), 1)

if __name__ == "__main__":
    unittest.main()
