"""The transition notice is restricted to the old origin and dismissed explicitly."""
import json
import os
from pathlib import Path
import unittest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OLD = 'https://carlesjfontanillas-beep.github.io/ZonaOK/'
NEW = 'https://zonaok.github.io/'
KEY = 'ZONAOK_DOMAIN_NOTICE_20261229_OPT_OUT'
SCRIPT = (ROOT / 'zonaok-promocions.js').read_text()
CONFIG_SOURCE = json.loads((ROOT / 'promocions.json').read_text())
CONFIG = json.dumps({**CONFIG_SOURCE, 'enabled': False, 'welcomeFirstOpen': True, 'migrationNotice': {**CONFIG_SOURCE['migrationNotice'], 'enabled': True}}, ensure_ascii=False)


class MigrationNotice(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = sync_playwright().start()
        path = os.environ.get('ZOK_WEBKIT_EXECUTABLE')
        cls.browser = cls.p.webkit.launch(headless=True, **({'executable_path': path} if path else {}))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()

    def context(self, standalone=False, clipboard=True, favorites=True, migration_only=False):
        ctx = self.browser.new_context(
            viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True
        )
        self.addCleanup(ctx.close)
        ctx.add_init_script(f"""
          Object.defineProperty(navigator,'standalone',{{value:{str(standalone).lower()}}});
          window.copied=[];
          Object.defineProperty(navigator,'clipboard',{{value:{{writeText:async v=>{{
             {'window.copied.push(v);' if clipboard else "throw Error('denied');"}
          }}}}}});
          {'localStorage.setItem("ZONAOK_FAVORITS_V1",JSON.stringify({clubs:["BARÇA"]}));' if favorites else ''}
        """)
        attr = 'data-zok-migration-only' if migration_only else ''
        def route(r):
            url = r.request.url
            if not any(url.startswith(o) for o in (OLD, NEW)):
                r.abort()
            elif 'zonaok-promocions.js' in url:
                r.fulfill(status=200, content_type='application/javascript; charset=utf-8', body=SCRIPT)
            elif 'promocions.json' in url:
                r.fulfill(status=200, content_type='application/json; charset=utf-8', body=CONFIG)
            else:
                r.fulfill(status=200, content_type='text/html; charset=utf-8', body=f'''
                  <html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
                  </head><body><main>ZonaOK</main>
                  <script defer {attr} src="zonaok-promocions.js"></script></body></html>''')
        ctx.route('**/*', route)
        return ctx.new_page()

    def click_visible(self, locator):
        locator.wait_for(state='visible')
        # A modal's animation/layout can make Playwright's stability polling
        # flaky on WPE. Check actual hit testing and dispatch the click event.
        self.assertTrue(locator.evaluate('''element => {
          element.scrollIntoView({block:'nearest'});
          const r=element.getBoundingClientRect();
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return hit===element||element.contains(hit);
        }'''))
        locator.evaluate('element=>element.click()')

    def test_browser_and_pwa_dismissal(self):
        for pwa in (False, True):
            with self.subTest(pwa=pwa):
                page = self.context(standalone=pwa, clipboard=not pwa)
                page.goto(OLD+'index.html')
                dialog = page.locator('dialog.zp-migration[open]')
                dialog.wait_for()
                self.assertEqual(dialog.locator('#zp-migration-url').input_value(), NEW)
                self.assertEqual(dialog.locator('a.zp-dismiss').get_attribute('href'), NEW)
                self.assertIsNone(page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'))
                self.click_visible(dialog.get_by_role('button',name='Copia la nova adreça'))
                if pwa:
                    dialog.get_by_text('Selecciona i copia l’adreça.').wait_for()
                    self.assertEqual(page.evaluate('document.activeElement.value'), NEW)
                else:
                    dialog.get_by_text('Enllaç copiat!').wait_for()
                    self.assertEqual(page.evaluate('window.copied'), [NEW])
                self.assertEqual(dialog.evaluate('d=>d.clientWidth===d.scrollWidth'),True)
                self.assertEqual(dialog.locator('p').first.evaluate('p=>getComputedStyle(p).fontSize'),'14px')
                checkbox=dialog.get_by_role('checkbox',name='No tornar a mostrar aquest avís')
                self.assertFalse(checkbox.is_checked())
                self.click_visible(dialog.get_by_role('button',name='Tanca l’avís'))
                dialog.wait_for(state='detached')
                self.assertIsNone(page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'))
                # A return to the foreground should re-open the unchecked notice.
                page.evaluate('''() => {
                  let visibility='hidden';
                  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>visibility});
                  document.dispatchEvent(new Event('visibilitychange'));
                  visibility='visible';document.dispatchEvent(new Event('visibilitychange'));
                }''')
                dialog.wait_for()
                self.assertFalse(checkbox.is_checked())
                self.click_visible(dialog.get_by_role('button',name='D’acord'))
                dialog.wait_for(state='detached')
                self.assertIsNone(page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'))
                page.reload()
                dialog.wait_for()
                self.click_visible(checkbox)
                self.assertTrue(checkbox.is_checked())
                self.assertIsNone(page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'))
                self.click_visible(dialog.get_by_role('button',name='D’acord' if pwa else 'Tanca l’avís'))
                dialog.wait_for(state='detached')
                self.assertEqual(page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'),'1')
                page.reload()
                page.wait_for_timeout(500)
                self.assertFalse(dialog.count())
                page.goto(OLD+'clubs.html')
                page.wait_for_timeout(500)
                self.assertFalse(dialog.count())

    def test_new_domain_and_independent_welcome(self):
        page=self.context(favorites=False)
        page.goto(NEW+'index.html')
        page.locator('dialog.zp-welcome[open]').wait_for()
        self.assertFalse(page.locator('dialog.zp-migration[open]').count())
        page=self.context(migration_only=True)
        page.goto(OLD+'clubs.html')
        page.locator('dialog.zp-migration[open]').wait_for()
        self.click_visible(page.get_by_role('checkbox',name='No tornar a mostrar aquest avís'))
        self.click_visible(page.get_by_role('button',name='D’acord'))
        self.assertEqual(page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'),'1')
        page.goto(NEW+'clubs.html')
        page.wait_for_timeout(500)
        self.assertFalse(page.locator('dialog[open]').count())

    def test_old_visitor_without_favorites_and_preview(self):
        page=self.context(favorites=False)
        page.goto(OLD+'favorits.html')
        page.locator('dialog.zp-migration[open]').wait_for()
        # A previous version's automatic X-dismissal is not an explicit checkbox.
        page.evaluate("localStorage.setItem('ZONAOK_DOMAIN_NOTICE_20261229_DISMISSED','1')")
        self.click_visible(page.get_by_role('button',name='Tanca l’avís'))
        page.reload()
        page.locator('dialog.zp-migration[open]').wait_for()
        self.click_visible(page.get_by_role('button',name='Tanca l’avís'))
        page.goto(OLD+'favorits.html?promo=migracio')
        page.locator('dialog.zp-migration[open]').wait_for()
        page.get_by_text('PREVISUALITZACIÓ',exact=True).wait_for()
        self.click_visible(page.get_by_role('checkbox',name='No tornar a mostrar aquest avís'))
        self.click_visible(page.get_by_role('button',name='D’acord'))
        self.assertIsNone(page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'))

    def test_live_entrypoints_reference_this_script(self):
        for name in ('index','favorits','jugadors','notificacions','ajuda','clubs','circulars','circulars-arc','circulars-fecapa','circulars-rfep','que-es-zonaok','torneigs'):
            with self.subTest(page=name):
                self.assertIn('zonaok-promocions.js?v=',(ROOT / (name+'.html')).read_text())
        self.assertEqual(CONFIG_SOURCE['migrationNotice']['kind'],'migration')
        self.assertTrue(isinstance(CONFIG_SOURCE['migrationNotice']['enabled'],bool))


if __name__ == '__main__':
    unittest.main()
