import unittest
from consolidate_blocks import normalized

class ConsolidateTests(unittest.TestCase):
    def packet(self, data):
        return {"source":"WSE","federation":"WS","leagueId":"339","staging":True,
                "capturedAt":"2026-12-11T12:00:00+00:00",
                "url":"https://www.wse.sidgad.com/?liga=339&vista=plantillas","data":data}

    def test_team_packet(self):
        dest, rows, league, stamp = normalized(self.packet([{"id":"1170","label":"Club"}]),"teams")
        self.assertEqual((dest,league,rows[0]["teamId"]),("equips","339","1170"))

    def test_empty(self):
        with self.assertRaises(ValueError):
            normalized(self.packet([]),"teams")

    def test_duplicate(self):
        with self.assertRaises(ValueError):
            normalized(self.packet([{"id":"1","label":"A"},{"id":"1","label":"B"}]),"teams")

    def test_wrong_host(self):
        p=self.packet([{"id":"1","label":"A"}])
        p["url"]="https://www.hockeypatines.fep.es/?liga=339&vista=plantillas"
        with self.assertRaises(ValueError):
            normalized(p,"teams")
