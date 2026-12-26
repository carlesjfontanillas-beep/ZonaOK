import unittest
from datetime import date
from zonaok_hc_control_slots import plan
D=date(2027,1,7)
def fixture(t,**kw):
    return dict(iso=D.isoformat(),time=t,home='A',away='B',status='PREVIA',**kw)
class Slots(unittest.TestCase):
    def test_day(self):
        rows=[fixture('09:30'),fixture('22:15')]
        slots=plan(rows,D)
        self.assertEqual([x['at'][11:16] for x in slots],['11:00','13:00','15:00','17:00','19:00','21:00','23:00','00:15'])
        self.assertTrue(slots[-1]['closing'])
        self.assertTrue(slots[-1]['at'].startswith('2027-01-08'))
        self.assertTrue(all(x['day']==D.isoformat() for x in slots))
    def test_one(self):
        self.assertEqual([x['at'][11:16] for x in plan([fixture('22:00')],D)],['23:30','00:00'])
    def test_none(self):
        rows=[fixture('00:00'),fixture('--:--'),fixture('09:00',source='HE'),fixture('10:00',federation='WS'),fixture('11:00',timeProvisional=True)]
        rows.append(dict(fixture('18:00'),status='AJORNAT'))
        self.assertEqual(plan(rows,D),[])
    def test_final_preserves_start(self):
        self.assertEqual(plan([fixture('20:00')],D),plan([dict(fixture('20:00'),status='FINAL')],D))
    def test_remove_near_duplicate_closing(self):
        rows=[fixture('09:00'),fixture('20:45')]
        self.assertEqual([x['at'][11:16] for x in plan(rows,D)],['10:30','12:30','14:30','16:30','18:30','20:30','22:45'])
    def test_closing_exact_no_duplicate(self):
        r=plan([fixture('10:00'),fixture('11:30')],D)
        self.assertEqual([x['at'][11:16] for x in r],['11:30','13:30'])
if __name__=='__main__': unittest.main()
