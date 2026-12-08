import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from zonaok_push_incidents_transport import transport

class IncidentTransportTests(unittest.TestCase):
    def packet(self):
        return {'schema':'zonaok-push-live-incidents-v1','matches':[{'fixture':{'matchId':'1'},'incidents':[{'eventId':'a','event':'goal'},{'eventId':'b','event':'card'}]},{'fixture':{'matchId':'2'},'incidents':[{'eventId':'c','event':'goal'}]}]}
    def test_isolate_invalid_preserve_valid(self):
        accepted=[]
        def sender(p,t):
            ids=[e['eventId'] for m in p['matches'] for e in m['incidents']]
            if 'b' in ids:return 400,{'error':'invalid_incident'}
            accepted.extend(ids);return 200,{'ok':True,'accepted':len(ids)}
        r,ok=transport(self.packet(),'test',sender)
        self.assertFalse(ok)
        self.assertEqual(accepted,['a','c'])
        self.assertEqual(r['accepted'],2)
        self.assertEqual(r['acknowledgedIds'],['a','c'])
        self.assertEqual(r['rejected'][0]['matches'][0]['events'][0]['eventId'],'b')
    def test_no_split_on_denial(self):
        r,ok=transport(self.packet(),'test',lambda p,t:(403,{'error':'forbidden'}))
        self.assertFalse(ok);self.assertEqual(r['requests'],1)
    def test_stop_remaining_branches_on_rate_limit(self):
        calls=[]
        def sender(p,t):
            calls.append(p)
            return (400,{'error':'invalid_incident'}) if len(calls)==1 else (429,{'error':'rate_limit'})
        r,ok=transport(self.packet(),'test',sender)
        self.assertFalse(ok);self.assertEqual(r['requests'],2)
        self.assertTrue(r['stopped']);self.assertGreater(r['deferred'],0)
    def test_request_bound(self):
        r,ok=transport(self.packet(),'test',lambda p,t:(400,{'error':'invalid_incident'}),max_requests=1)
        self.assertFalse(ok);self.assertEqual(r['requests'],1);self.assertEqual(r['deferred'],3)
    def test_success(self):
        r,ok=transport(self.packet(),'test',lambda p,t:(200,{'ok':True,'accepted':3}))
        self.assertTrue(ok);self.assertEqual(r['requests'],1)
if __name__=='__main__':unittest.main()
