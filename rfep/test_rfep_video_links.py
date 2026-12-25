"""Pure importer video regression tests; never requests RFEP."""
import json,re,subprocess,unittest
from pathlib import Path
from auto_he import video_url,unique_new_video
from lectors import JS_CALENDAR,JS_DIRECTE

VALID=[
 ('https://www.okliga.tv/player/2447','https://www.okliga.tv/player/2447'),
 ('https://www.youtube.com/watch?v=C0kGYMz1M0U','https://www.youtube.com/watch?v=C0kGYMz1M0U'),
 ('https://www.youtube.com/live/zO5RpMd5Vxo','https://www.youtube.com/live/zO5RpMd5Vxo'),
 ('https://www.siroko.com/tv/es/video/telecable-hockey-club-vs-marineda-hockey-jornada-8-ok-liga-iberdrola','https://www.siroko.com/tv/es/video/telecable-hockey-club-vs-marineda-hockey-jornada-8-ok-liga-iberdrola'),
 ('Https://tiivii.tv/videodetail/28178','https://tiivii.tv/videodetail/28178'),
 ('https://tiivii.tv/player/25708','https://tiivii.tv/player/25708'),
 ('https://tiivii.tv/videodetail/21516/hockey-club-liceo-club-patin-mieres','https://tiivii.tv/videodetail/21516/hockey-club-liceo-club-patin-mieres'),
 ('https://laxarxames.cat/movie-details/5126014','https://laxarxames.cat/movie-details/5126014'),
 ('https://www.esportplus.tv/stream/164295','https://www.esportplus.tv/stream/164295'),
 ('https://sites.google.com/view/chp-tv/player/ok-plata-corredor-mat%C3%B3-palafrugell-ch-matar%C3%B3-0004','https://sites.google.com/view/chp-tv/player/ok-plata-corredor-mat%C3%B3-palafrugell-ch-matar%C3%B3-0004'),
]
INVALID=[
 'https://youtube.com/@clubpatinlasrozashockeypat4699?si=9JDEARddcsCcZLTU',
 'https://m.twitch.tv/topamateurgt',
 'https://app.gs360play.com/channel/Traviesas%20Hockey%20Club/4ac72a28-a5cf-49fe-9666-51c7b7975a38',
 'http://www.okliga.tv/player/2447',
 'https://www.okliga.tv.evil.test/player/2447',
 'https://www.okliga.tv@evil.test/player/2447',
 'https://user@www.okliga.tv/player/2447',
 'https://www.okliga.tv:443/player/2447',
 'https://www.okliga.tv/player/2447?next=https://evil.test',
 'https://www.youtube.com/watch?v=C0kGYMz1M0U&next=https://evil.test',
 'https://sites.google.com/view/chp-tv',
 'https://sites.google.com/view/chp-tv/player/%2Foutside',
 'https://sites.google.com/view/other/player/slug',
]
def fixture(home,away,url=''):
    return {'leagueId':'3569','home':home,'away':away,'videoUrl':url}
class VideoTests(unittest.TestCase):
    def test_python_match_links(self):
        for url,expected in VALID:
            with self.subTest(url=url):self.assertEqual(video_url({'videoUrl':url}),expected)
    def test_python_reject_non_match_links(self):
        for url in INVALID:
            with self.subTest(url=url):self.assertEqual(video_url({'videoUrl':url}),'')
    def test_duplicate_new_links_and_preserve_existing(self):
        url=VALID[1][0];a=fixture('A','B');b=fixture('A','C');c=fixture('A','B',url)
        d={k:{'rows':[]} for k in ('agenda','resultats','directe')}
        self.assertEqual(unique_new_video(d,c,a,[c]),url)
        self.assertEqual(unique_new_video(d,c,a,[c,{**b,'videoUrl':url}]),'')
        d['agenda']['rows']=[{**b,'videoUrl':url}]
        self.assertEqual(unique_new_video(d,c,a,[c]),'')
        self.assertEqual(unique_new_video(d,c,c,[c,{**b,'videoUrl':url}]),url)
    def test_both_dom_extractors(self):
        for parser in (JS_CALENDAR,JS_DIRECTE):
            start=parser.index('  const allowedVideo=')
            end=parser.index('  const rows=',start)
            helper=parser[start:end]
            cases=[{'attrs':{'data-video-type':'enlace','data-video-url':u},'expected':e} for u,e in VALID]
            cases += [{'attrs':{'data-video-type':'enlace','data-video-url':u},'expected':''} for u in INVALID]
            cases += [{'attrs':{'data-video-type':'youtube','data-video-url':'C0kGYMz1M0U'},'expected':VALID[1][0]}]
            cases += [{'attrs':{'data-video-type':'ott','data-video-url':'https://www.okliga.tv/player/2447'},'expected':VALID[0][0]}]
            cases += [{'attrs':{'onclick':"watch('https://www.okliga.tv/player/2447')"},'expected':VALID[0][0]}]
            js=("const C=x=>String(x??'').replace(/\\s+/g,' ').trim();\n"+helper+
                "\nconst node=(attrs)=>({getAttribute:k=>attrs[k],attributes:Object.values(attrs).map(value=>({value})),querySelectorAll:()=>[]});\n"+
                "const cases="+json.dumps(cases)+";for(const c of cases){const actual=videoFromFixture(node(c.attrs));if(actual!==c.expected)throw Error(JSON.stringify({c,actual}));}"+
                "const el=node({'data-video-type':'youtube','data-video-url':'C0kGYMz1M0U'});el.querySelectorAll=()=>[node({'data-video-type':'ott','data-video-url':'https://www.okliga.tv/player/2447'})];if(videoFromFixture(el)!=='')throw Error('ambiguous video accepted');")
            subprocess.run(['node','-e',js],check=True)
if __name__=='__main__':unittest.main()

