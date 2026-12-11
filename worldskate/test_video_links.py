import unittest
from video_links import apply, direct, key, CHANNEL

class VideoTests(unittest.TestCase):
    def test_direct(self):
        for url in ("https://youtu.be/sEN8kXb0UyM","https://www.youtube.com/live/sEN8kXb0UyM","https://www.youtube.com/watch?v=sEN8kXb0UyM"):
            self.assertEqual(direct(url),"https://www.youtube.com/watch?v=sEN8kXb0UyM")
        self.assertEqual(direct(CHANNEL),"")
        self.assertEqual(direct("https://youtube.com.example.org/watch?v=sEN8kXb0UyM"),"")
    def test_fallback(self):
        row={"leagueId":"339","home":"A","away":"B","iso":"2026-12-10","time":"20:30","status":"FINAL"}
        doc={"source":"WSE","federation":"WS","rows":[row]}
        self.assertEqual(apply(doc,{}),0)
        self.assertEqual(row["videoFallbackUrl"],CHANNEL)
        self.assertEqual(apply(doc,{key(row):{direct("https://youtu.be/sEN8kXb0UyM")}}),1)
        self.assertEqual(apply(doc,{}),1)
        self.assertEqual(row["status"],"FINAL")
