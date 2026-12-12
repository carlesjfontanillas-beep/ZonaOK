import unittest
from collections import Counter
from initial_queue import select_block, priority_league

def task(league,ident,attempts=0,error=""):
    return {"league":league,"id":str(ident),"kind":"profile","attempts":attempts,"lastError":error}

class QueueFairnessTests(unittest.TestCase):
    def test_empty_league_cannot_monopolize_block(self):
        failed=[task("351",i,1,"Incomplete or unstable source") for i in range(10)]
        todo=[task("351",i) for i in range(10,20)]+[task(l,i) for l in ("339","342","352") for i in range(10)]
        state={str(i):t for i,t in enumerate(failed+todo)}
        selected=select_block(todo,state,5)
        counts=Counter(t["league"] for t in selected)
        self.assertEqual(len(selected),5)
        self.assertEqual(counts["351"],1)
        self.assertTrue(all(counts[l]>0 for l in ("339","342","352")))
    def test_only_unavailable_league(self):
        todo=[task("351",i,1,"Incomplete or unstable source") for i in range(10)]
        self.assertEqual(len(select_block(todo,{str(i):t for i,t in enumerate(todo)},5)),1)
    def test_healthy_league_fills_capacity(self):
        todo=[task("339",i) for i in range(10)]
        self.assertEqual(len(select_block(todo,{},5)),5)
    def test_match_day_priority(self):
        todo=[task(l,i) for l in ("339","342","351","352") for i in range(10)]
        self.assertEqual(len(select_block(todo,{},8,priority="342")),8)
        self.assertTrue(all(t["league"]=="342" for t in select_block(todo,{},8,priority="342")))
        self.assertEqual(priority_league("2026-12-12"),"342")
        self.assertIsNone(priority_league("2026-12-13"))
    def test_priority_complete_returns_to_fair_rotation(self):
        todo=[task(l,i) for l in ("339","351","352") for i in range(4)]
        self.assertEqual(len(select_block(todo,{},5,priority="342")),5)
if __name__=="__main__":
    unittest.main()
