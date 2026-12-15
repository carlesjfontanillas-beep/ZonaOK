"""Generate a term-only index from reviewed official regulations, not rosters.

Pass a directory containing the official PDFs aligned with the reviewed
catalogue positions below. The athlete selection PDFs are never read here.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import unicodedata

SETS = {
    'fecapa': ('zonaok-circulars.json', 5,
               {'ESPECIFICACIONS-BASES-26-27-2.pdf','Bases-de-competicio-2026-2027_.pdf',
                'annex1desempats.pdf','annex2eliminatoriesdoblepartit.pdf','annex3eliminatoriespartitunic.pdf'}),
    'rfep': ('zonaok-circulars-rfep.json', 6,
             {'BASES-Liga-Nacional-Alevi%CC%81n-FEMENINA-2027.pdf',
              'BASES-Liga-Nacional-Alevi%CC%81n-MASCULINA-2027.pdf','BASES-temporada-26-27-ok-1.pdf',
              'Reglamento-Sistema-Revision-de-Video-HP.pdf','RINK-HOCKEY-REGLAMENTO-DE-JUEGO-2027.pdf',
              'WS%20RHTC%20ArtiIculo%2012.pdf'}),
}


def make_index(site, pdf_root, catalogue_root):
    source, count, reviewed = SETS[site]
    rows = json.loads((catalogue_root / source).read_text())['sections']['rules']['docs'][:count]
    names = {row['url'].rsplit('/', 1)[-1] for row in rows}
    if len(rows) != count or names != reviewed:
        raise ValueError(f'{site}: review the changed PDF list before indexing.')
    data = {}
    for i, row in enumerate(rows):
        pdf = pdf_root / f'{site}-{i}.pdf'
        raw = subprocess.check_output(['pdftotext','-enc','UTF-8',str(pdf),'-'], timeout=20).decode()
        normalized = ''.join(c for c in unicodedata.normalize('NFD',raw) if not unicodedata.combining(c)).lower()
        words = set(re.findall(r'[a-z0-9]{2,}',normalized))
        if len(words) < 20:
            raise ValueError(f'{pdf}: no readable text.')
        # Only independent term fingerprints, no text, order, sentences or excerpts.
        data[row['url']] = ' '.join(sorted(hashlib.sha256(w.encode()).hexdigest()[:16] for w in words))
    return {'version':1,'docs':data}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pdf-dir', type=Path, default=Path('pdf'))
    parser.add_argument('--catalogue-dir', type=Path, default=Path('.'))
    parser.add_argument('--output-dir', type=Path, default=Path('.'))
    args = parser.parse_args()
    indexes = {site:make_index(site,args.pdf_dir,args.catalogue_dir) for site in SETS}
    for site,data in indexes.items():
        (args.output_dir / f'zonaok-pdf-search-{site}.json').write_text(json.dumps(data,separators=(',',':'))+'\n')


if __name__ == '__main__':
    main()
