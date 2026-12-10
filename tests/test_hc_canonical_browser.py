import json, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass


# Prova integral de la interfície: executada pel workflow de navegació.
# unittest discover dels importadors no ha d'arrencar un servidor ni la UI.
if __name__ == '__main__':
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}'
    with sync_playwright() as p:
        browser=p.chromium.launch()
        page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        legacy_requests=[]
        def route_hc(route):
            if '/zonaok-tots-agenda.json' in route.request.url:
                legacy_requests.append(route.request.url)
                route.abort()
            elif route.request.url.startswith(url): route.continue_()
            else: route.abort()
        page.route('**/*',route_hc)
        errors=[]
        page.on('pageerror',lambda error: errors.append(str(error)))
        state={'clubs':['BARÇA','CP SANT CELONI'],'teams':['team|BARÇA|ALEVÍ OR 3','team|CP SANT CELONI B|INFANTIL OR 10'],'teamNames':{'team|BARÇA|ALEVÍ OR 3':'MAGÍ','team|CP SANT CELONI B|INFANTIL OR 10':'TON'}}
        page.add_init_script("localStorage.setItem('ZONAOK_FAVORITS_V1',"+json.dumps(json.dumps(state))+");")
        # La navegació habitual representa un usuari que ja ha vist les campanyes.
        # No desactivar el codi de promocions: només preparar les preferències
        # del navegador de prova, independentment de les campanyes publicades.
        promo_config=json.loads(Path('promocions.json').read_text(encoding='utf-8'))
        campaigns=promo_config.get('campaigns',[])
        promo_state={'opens':1,'shown':[c['id'] for c in campaigns if isinstance(c,dict) and isinstance(c.get('id'),str)]}
        page.add_init_script("if (!localStorage.getItem('ZONAOK_PROMOCIONS_V1')) localStorage.setItem('ZONAOK_PROMOCIONS_V1',"+json.dumps(json.dumps(promo_state))+");")
        page.goto(url+'/index.html',wait_until='domcontentloaded')
        page.wait_for_function('window.ZonaOKFullAgendaRows?.length > 1000',timeout=90000)
        canonical=json.loads(Path('zonaok-tots-partits.json').read_text(encoding='utf-8'))
        assert canonical['schema']=='zonaok-partits-total-v1'
        packet=page.evaluate('async()=>await window.ZonaOKReadAgendaPacket()')
        assert packet['rows']==canonical['matches'], 'El lector HC ha de conservar tots els partits canònics'
        assert packet['clubLogos']==canonical['clubLogos']
        assert packet['clubAliases']==canonical['clubAliases']
        page.wait_for_function('typeof window.ZonaOKSelectSection === "function"')
        for tab in ['favclub1','favclub2','favteam1','favteam2']:
            page.evaluate('(tab)=>window.ZonaOKSelectSection(tab)',tab)
            page.wait_for_function("document.querySelector('#results-title .zok-title-name') !== null")
            page.wait_for_function("document.querySelector('#results-list .match, #results-list .empty') !== null")
            count=page.locator('#results-list .match').count()
            if tab.startswith('favteam'): assert count>0,(tab,count)
            print(tab,count)
        assert page.evaluate('async()=>await window.ZonaOKRefreshMatches()') is True
        assert page.locator('#results-list .match').count()>0
        # Verificar que els resultats funcionen amb el fitxer secundari bloquejat.
        page.wait_for_function('typeof window.ZonaOKRefreshRecent === "function"')
        assert page.evaluate('async()=>await window.ZonaOKRefreshRecent()') is True
        periods=page.locator('#zok-resultats-7dies .zok-period-tabs button')
        assert periods.count()==4, 'Cal conservar els quatre períodes de la interfície'
        assert periods.locator('.zok-period-label').all_text_contents()==['Darrers 7 dies','En JOC','Pròximament','Temporada']
        for i in range(4):
            periods.nth(i).evaluate('(el)=>el.click()')
            assert page.evaluate('async()=>await window.ZonaOKRefreshRecent()') is True
            assert periods.nth(i).get_attribute('aria-pressed')=='true'
        # Catàlegs de favorits i de notificacions.
        for filename in ('favorits.html','notificacions.html'):
            page.goto(url+'/'+filename,wait_until='domcontentloaded')
            page.wait_for_function('window.ZonaOKPushFavoriteCatalog?.().teams.length > 100',timeout=90000)
            print('Catàleg verificat:',filename)
        assert not legacy_requests,legacy_requests
        assert not errors,errors
        browser.close()
    server.shutdown()
    print('Font única HC verificada sense el mirall d’agenda')
