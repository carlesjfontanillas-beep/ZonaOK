import unittest
from initial_queue import pending_tasks, task_key

class QueueTests(unittest.TestCase):
    def test_scoped_identity(self):
        self.assertNotEqual(task_key("roster","339","1170"),task_key("roster","342","1170"))
        self.assertNotEqual(task_key("roster","339","1170"),task_key("match-probe","339","1170"))
    def test_retry_limit(self):
        task={"kind":"stats","league":"339","id":""}
        key=task_key("stats","339","")
        state={"pending":{key:{**task,"attempts":2,"lastError":"failed"}}}
        self.assertEqual(pending_tasks(state,[task]),[])
        self.assertEqual(state["pending"][key]["attempts"],2)
    def test_preserve_other_work(self):
        a={"kind":"stats","league":"339","id":""}
        b={"kind":"roster","league":"339","id":"1170"}
        state={"pending":{task_key("stats","339",""):{**a,"attempts":1}}}
        rows=pending_tasks(state,[a,b])
        self.assertEqual([x["attempts"] for x in rows],[1,0])
        pending_tasks(state,[b])
        self.assertNotIn(task_key("stats","339",""),state["pending"])
