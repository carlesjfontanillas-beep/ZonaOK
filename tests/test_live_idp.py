import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from zonaok_live_idp import resolve, merge, document

class LiveIDPTests(unittest.TestCase):
    def setUp(self):
        self.fixture = dict(iso="2026-11-28", time="18:00", competition="NACIONAL CATALANA FEMENINA", home="Olesa", away="Vilanova", leagueId="", matchId="")
        self.calendar = dict(self.fixture, leagueId="4775", matchId="146639")

    def test_exact_match(self):
        result = resolve(self.fixture, [self.calendar])
        self.assertEqual(result["matchId"], "146639")
        self.assertEqual(result["actaUrl"], "https://www.hoqueipatins.fecapa.cat/?partido=146639")

    def test_wrong_and_ambiguous_match(self):
        for wrong in (dict(self.calendar, leagueId="4774"), dict(self.calendar, time="18:15"), dict(self.calendar, home="Vilanova", away="Olesa")):
            self.assertIsNone(resolve(self.fixture, [wrong]))
        self.assertIsNone(resolve(self.fixture, [self.calendar, dict(self.calendar, matchId="146640")]))

    def test_merge_preserves_and_does_not_overwrite(self):
        row = resolve(self.fixture, [self.calendar])
        self.assertEqual(merge(document([row]), document([]))["rows"], [row])
        self.assertEqual(merge(document([row]), document([dict(row, matchId="146640")]))["rows"], [row])
        self.assertEqual(merge(document([row]), document([dict(row, home="Other")]))["rows"], [row])

if __name__ == "__main__":
    unittest.main()
