import unittest
from datetime import datetime,timezone,timedelta
from zonaok_hc_import_live import choose,limits,classify,WORKERS
NOW=datetime(2026,12,6,12,tzinfo=timezone.utc)
def run(status='completed',conclusion='success',minutes=20):
    return {'databaseId':1,'status':status,'conclusion':conclusion,'startedAt':(NOW-timedelta(minutes=minutes)).isoformat(),'updatedAt':(NOW-timedelta(minutes=minutes-2)).isoformat()}
class CoordinatorTest(unittest.TestCase):
    def test_priority(self):
        due={k:True for k in WORKERS}
        self.assertEqual(choose(due,{},NOW,True)[0],'push')
        self.assertEqual(choose(due,{'push':[run(status='queued')]},NOW,True)[0],'directe')
    def test_backoff(self):
        self.assertEqual(choose({'directe':True},{'directe':[run(conclusion='failure'),run(conclusion='failure')]},NOW,True),(None,None))
    def test_adaptive(self):
        p=limits([run()],True)
        self.assertEqual(p['typicalSeconds'],120)
        self.assertEqual(p['observeSeconds'],210)
        self.assertGreaterEqual(p['cadenceSeconds'],300)
    def test_green_skip_is_not_import(self):
        self.assertEqual(classify('directe',{'status':'completed','conclusion':'success','jobs':[{'steps':[{'name':'Capturar directe a FECAPA amb navegador real','conclusion':'skipped'}]}]}),'skipped')
    def test_push_is_not_delivery(self):
        self.assertEqual(classify('push',{'status':'completed','conclusion':'success','jobs':[{'name':'avisos','conclusion':'success'}]}),'transport_unverified')
if __name__=='__main__':unittest.main()
