"""Index only verified sporting vocabulary and schedule metadata from ARC PDFs."""
import json
from pathlib import Path
import re
import subprocess
import unicodedata

ROOT = 'https://www.fcpatinatge.cat/wp-content/uploads/'
TECH = ROOT + '2026/10/Calendari_ARC_BCN_NiS.pdf'
# Closed vocabulary: never publish roster data, people, full excerpts or arbitrary OCR.
SAFE = set("""
alevi alevins infantil infantils senior sub13 sub15 sub16 sub17 sub19 fem13 fem15 fem17 fem19
femeni femenina femenines masculi masculina masculins seleccio seleccions preseleccio
entrenament entrenaments tecnificacio tecnificacions proves prova control convocatoria convocatories
goldencat youth torneig internacional amistos partit partits campionat seleccio temporada arc
programa rendiment esportiu categories grup grups territorial territorials catalunya catalana
barcelona nord sud girona lleida tarragona tordera parroquial pavello placa concordia
pavellons municipal xarau cerdanyola valles camèlies camèlies garriga sek pla penedes
complex esportiu instal lacions poliesportiu esquerra
setembre octubre novembre desembre gener febrer marc abril maig juny juliol agost
dilluns dimarts dimecres dijous divendres dissabte diumenge hora hores horari horaris
primera segon primer segona calendari porter porteria preparacio equip equipament esport
presentacio uniformitat material patins hoquei camp pista car concentracio convocats
""".replace('è','e').split())
MONTHS = ('gener','febrer','març','abril','maig','juny','juliol','agost','setembre','octubre','novembre','desembre')
EXTRA = {
    'Seleccio-Catalana-Tordera.pdf':'Partit · 12 d’octubre · 12:30 · Pavelló Parroquial de Tordera',
    'CONVOCATORIA-SELECCIO-CATALANA-HP-FEMENINA.pdf':'GoldenCat · 17–20 de setembre · Can Xarau, Cerdanyola del Vallès',
    'CONVOCATORIA-SELECCIO-CATALANA-HP-MASCULINA-2.pdf':'GoldenCat · 17–20 de setembre · Can Xarau, Cerdanyola del Vallès',
    'CONVOCATORIA-SELECCIO-CATALANA-HP-FEMENINA-Partit-St-Cugat-2.pdf':'Amistós · 11 de setembre · Can Xarau, Cerdanyola del Vallès',
}
def normalize(text):
    return ''.join(c for c in unicodedata.normalize('NFD',text) if not unicodedata.combining(c)).lower()

def main():
    data=json.loads(Path('zonaok-circulars.json').read_text())
    content=data['sections']['calendari']['docs']
    docs=[r for r in content if r.get('season')=='2026-2027']+[{'url':TECH}]
    if len(docs)!=28:
        raise ValueError('Revisa les posicions dels PDF abans de generar l’índex.')
    events=data['sessions']+json.loads(Path('zonaok-arc-sessions.json').read_text())
    index={}
    for i,doc in enumerate(docs):
        url=doc['url']
        if not url.startswith(ROOT) or not url.endswith('.pdf'):
            raise ValueError('Font no vàlida')
        pdf=Path('pdf')/f'{i}.pdf'
        raw=subprocess.check_output(['pdftotext','-enc','UTF-8',str(pdf),'-'], timeout=20).decode()
        words=set(re.findall(r'[a-z0-9]+',normalize(raw))) & SAFE
        verified=[]
        for session in events:
            if session['url']!=url: continue
            y,m,d=map(int,session['date'].split('-'))
            verified.extend([session['title'], *session.get('categories',[session['category']]), session['area'],session['place'],
                             f'{d} {MONTHS[m-1]} {y}',session['start'],session.get('end','')])
        schedule=EXTRA.get(url.rsplit('/',1)[1],'')
        # Structured match metadata is added only after direct review of the PDFs.
        verified.extend(re.findall(r'[a-z0-9]+',normalize(schedule)))
        words.update(re.findall(r'[a-z0-9]+',normalize(' '.join(verified))))
        index[url]={'terms':' '.join(sorted(words))}
        if schedule: index[url]['schedule']=schedule
    Path('zonaok-arc-pdf-search.json').write_text(json.dumps({'version':1,'docs':index}, ensure_ascii=False,indent=2)+'\n')

if __name__=='__main__':
    main()
