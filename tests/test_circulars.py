import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('circulars', ROOT / 'scripts/zonaok_circulars.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class CircularsTest(unittest.TestCase):
    def test_only_official_links(self):
        source = '''
        <div data-period="2026-2027"><h4 class="title-box">INFANTIL i FEM15</h4>
        <a href="https://invalid.example/wp-content/uploads/incorrecte.pdf">No</a>
        <a href="/wp-content/uploads/control.pdf">Convocatòria Control Pre Selecció HP FEM15 SEK CATALUNYA 17.12.26 18:00h a 19:30h</a>
        <a href="/wp-content/uploads/control.pdf">Duplicat</a>
        <a href="/wp-content/uploads/amistos.pdf">Partit Infantil 17.12.26 18:00h a 19:30h</a>
        '''
        docs = mod.parse('calendari', source)
        self.assertEqual(len(docs), 2)
        events = mod.sessions(docs)
        self.assertEqual(len(events), 1)
        self.assertEqual((events[0]['date'], events[0]['start'], events[0]['category']), ('2026-12-17','18:00','FEM15'))

    def test_unavailable_source_cannot_blank_catalogue(self):
        with self.assertRaises(ValueError):
            mod.parse('cat', '<html>Service unavailable</html>')
        with self.assertRaises(ValueError):
            mod.parse('lleida', '<html>Service unavailable</html>')

    def test_real_examples(self):
        data = json.loads((ROOT / 'zonaok-circulars.json').read_text())
        self.assertTrue(any('MercatHivern' in row['url'] for row in data['sections']['cat']['docs']))
        self.assertTrue(any(row['category'] == 'Infantil' and row['date'] == '2026-12-17' for row in data['sessions']))
        extra = json.loads((ROOT / 'zonaok-arc-sessions.json').read_text())
        self.assertEqual(len(extra), len({(r['date'], r['start'], r['area']) for r in extra}))
        north = [r for r in extra if r['area'] == 'Barcelona Nord' and r['date'] == '2026-12-22']
        self.assertEqual([r['start'] for r in north], ['19:00','20:30'])
