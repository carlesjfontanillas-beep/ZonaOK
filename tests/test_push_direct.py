import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from zonaok_push_direct import deliver_payloads
from zonaok_push_transport import URL
from zonaok_push_incidents_transport import URL as INCIDENT_URL

class DirectPushTests(unittest.TestCase):
    def test_empty_never_authenticates(self):
        self.assertTrue(deliver_payloads({"events":[]},{"matches":[]},
            lambda: self.fail("unexpected auth"),lambda *a: self.fail("unexpected send")))
    def test_reuses_batches_and_reports_failure(self):
        events={"events":[{"eventId":"test"}]}
        incidents={"matches":[{"incidents":[{"eventId":"test2"}]}]}
        seen=[]
        def sender(payload,token,url):
            seen.append((payload,token,url))
            return url==INCIDENT_URL
        self.assertFalse(deliver_payloads(events,incidents,lambda:"mock",sender))
        self.assertEqual(seen,[(events,"mock",URL),(incidents,"mock",INCIDENT_URL)])
if __name__=="__main__":unittest.main()
