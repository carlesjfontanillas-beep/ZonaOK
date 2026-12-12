import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from zonaok_pages_filter import needs_deploy

class TestPagesFilter(unittest.TestCase):
    def test_internal_only(self):
        self.assertFalse(needs_deploy([]))
        self.assertFalse(needs_deploy(["imports/actes-live-state.json","imports/classificacions-block-state.json"]))
    def test_visible_and_unknown(self):
        for path in ["imports/hc-import-live-state.json","esp/auto-estat.json","imports/jugadors-master.json.gz","zonaok-tots-partits.json","ws/directe.json","index.html","new-data.json"]:
            self.assertTrue(needs_deploy(["imports/actes-live-state.json",path]))
