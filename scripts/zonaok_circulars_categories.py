"""Index category mentions in published circular PDFs; never retain PDF text or names.

Run from repository root with poppler (pdftotext). Optional OCR uses pdftoppm
and tesseract on the first three pages of scanned documents. By default only
new or previously unreadable documents are fetched; pass --refresh to rescan.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from http.client import HTTPException
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import unicodedata
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

SCHEMA = 'zonaok-circulars-categories-v1'
CATALOGS = ('zonaok-circulars.json', 'zonaok-circulars-rfep.json', 'zonaok-circulars-ws.json')
OUTPUT = Path('zonaok-circulars-categories.json')
HOSTS = {'www.fcpatinatge.cat', 'fcpatinatge.cat', 'fep.es', 'www.fep.es',
         'europe.worldskate.org', 'worldskate.org', 'www.worldskate.org'}
MAX_BYTES = 20 * 1024 * 1024
OCR = all(shutil.which(x) for x in ('pdftoppm', 'tesseract'))
PATTERNS = {
    'escoleta': r'\b(?:escoletes?|escuelitas?|iniciacio(?:n)?)\b',
    'prebenjami': r'\bpre[\s-]*benjami(?:n|ns|nes|s)?\b',
    'benjami': r'\bbenjami(?:n|ns|nes|s)?\b',
    'alevi': r'\balevi(?:n|ns|nes|s)?\b',
    'infantil': r'\binfantil(?:s|es)?\b',
    'juvenil': r'\bjuvenil(?:s|es)?\b',
    'junior': r'\bjunior(?:s|es)?\b',
    'minifem': r'\bmini[\s-]*fem(?:eni|enino)?\b',
    'senior': r'\bsenior(?:s|es)?\b',
    'veterans': r'\bveteran(?:s|os|as|es)?\b',
    'all': r'\b(?:totes les categories|todas las categorias|all age categories|all categories)\b',
}
for age in (11, 13, 15, 17):
    PATTERNS[f'fem{age}'] = rf'\b(?:fem(?:eni|enina)?\s*\.?\s*[-–]?\s*(?:u|sub\s*[-–]?)?\s*{age}|{age}\s*fem(?:eni|enina)?)\b'
for age in (11, 13, 15, 17, 19, 20, 23):
    PATTERNS[f'u{age}'] = rf'\b(?:under|sub|u|s)\s*[-–]?\s*{age}\b'


def categories(value):
    clean = ''.join(c for c in unicodedata.normalize('NFD', unescape(value).lower())
                    if unicodedata.category(c) != 'Mn').replace('_', ' ')
    clean = re.sub(r'\s+', ' ', clean.replace('\u00ad', ''))
    clean = re.sub(r'\b(infan|ale|benja|juve)-\s+(til|vi|mi|nil)', r'\1\2', clean)
    tags = {key for key, pattern in PATTERNS.items() if re.search(pattern, clean)}
    if 'benjami' in tags and not re.search(PATTERNS['benjami'], re.sub(PATTERNS['prebenjami'], ' ', clean)):
        tags.remove('benjami')
    return sorted(tags)


def allowed(url):
    u = urlsplit(url)
    return u.scheme == 'https' and u.netloc in HOSTS and u.path.lower().endswith('.pdf')


class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl):
            raise ValueError('redirect outside public official PDFs')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


locks = {host: threading.BoundedSemaphore(3) for host in HOSTS}


def scan(url):
    try:
        # Keep requests to each official host bounded. No retries on denial.
        with locks[urlsplit(url).netloc]:
            request = Request(url, headers={'User-Agent': 'ZonaOK circulars category index'})
            with build_opener(SafeRedirect()).open(request, timeout=9) as response:
                if not allowed(response.url):
                    raise ValueError('unexpected source')
                pdf = response.read(MAX_BYTES + 1)
        if len(pdf) > MAX_BYTES or not pdf[:1024].lstrip().startswith(b'%PDF'):
            raise ValueError('not a supported PDF')
        r = subprocess.run(['pdftotext', '-enc', 'UTF-8', '-layout', '-', '-'], input=pdf,
                           capture_output=True, timeout=12, check=True)
        text = r.stdout.decode('utf-8', errors='replace')
        if len(re.findall(r'[a-zA-ZÀ-ÿ]', text)) >= 60:
            return dict(categories=categories(text), coverage='text')
        if OCR:
            with tempfile.TemporaryDirectory() as tmp:
                doc = Path(tmp) / 'source.pdf'
                doc.write_bytes(pdf)
                subprocess.run(['pdftoppm', '-f', '1', '-l', '3', '-r', '155', '-gray', '-png',
                                str(doc), str(Path(tmp) / 'page')], capture_output=True, check=True, timeout=18)
                text = ' '.join(subprocess.run(['tesseract', str(page), 'stdout', '-l', 'eng'],
                                               capture_output=True, check=True, timeout=14)
                                .stdout.decode('utf-8', errors='replace')
                                for page in sorted(Path(tmp).glob('page-*.png')))
                if len(re.findall(r'[a-zA-ZÀ-ÿ]', text)) >= 60:
                    return dict(categories=categories(text), coverage='ocr')
    except HTTPError as e:
        if e.code in (401, 403, 429):
            return dict(categories=[], coverage='blocked')
    except (OSError, ValueError, HTTPException, subprocess.SubprocessError):
        pass
    return dict(categories=[], coverage='unreadable')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true')
    args = parser.parse_args()
    urls = set()
    for catalog in CATALOGS:
        packet = json.loads(Path(catalog).read_text())
        for sec in packet['sections'].values():
            urls.update(row['url'] for row in sec['docs'] if allowed(row.get('url', '')))
    arc = Path('zonaok-arc-sessions.json')
    if arc.exists():
        urls.update(row['url'] for row in json.loads(arc.read_text()) if allowed(row.get('url', '')))
    old = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else {}
    saved = old.get('items', {}) if old.get('schema') == SCHEMA else {}
    todo = sorted(url for url in urls if args.refresh or saved.get(url, {}).get('coverage') not in ('text', 'ocr', 'blocked'))
    fetched = {}
    with ThreadPoolExecutor(max_workers=9) as worker:
        for i, (url, result) in enumerate(zip(todo, worker.map(scan, todo)), 1):
            # Keep previous evidence if a formerly accessible PDF is temporarily unavailable.
            fetched[url] = saved.get(url, result) if result['coverage'] in ('unreadable', 'blocked') and saved.get(url, {}).get('coverage') in ('text', 'ocr') else result
            if i % 25 == 0:
                print(f'{i}/{len(todo)} PDFs processed', flush=True)
    records = {url: (fetched[url] if url in fetched else saved[url]) for url in sorted(urls)}
    OUTPUT.write_text(json.dumps(dict(schema=SCHEMA, items=records), ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f'{len(records)} PDFs: ' + ', '.join(f'{key}={sum(x["coverage"] == key for x in records.values())}'
                                              for key in ('text', 'ocr', 'unreadable', 'blocked')))


if __name__ == '__main__':
    main()
