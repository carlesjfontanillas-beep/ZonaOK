"""Generate the RFEP hockey document index from the official public HTML."""
import argparse
from datetime import datetime
import html
import json
from pathlib import Path
import re
from urllib.parse import quote, urljoin, urlsplit

ORIGIN = 'https://fep.es'
CIRCULARS = ORIGIN + '/circulares/hockey-patines'
REGULATIONS = ORIGIN + '/federacion/reglamentos'
ANCHOR = re.compile(r'<a\b[^>]*?href="([^"]*)"[^>]*>(.*?)</a>', re.I | re.S)
ROW = re.compile(r'<div class="row [^"]*rowHighlighted[^"]*">', re.I)
DAY = re.compile(r'\b(\d{2}/\d{2}/\d{4})\b')


def clean(value):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', value)).split())


def pdf_links(text, source):
    for raw, label in ANCHOR.findall(text):
        url = urlsplit(urljoin(source, html.unescape(raw)))
        if ((url.scheme, url.netloc) == ('https', 'fep.es')
                and url.path.startswith(('/administracio/upload/gestio_arxius/', '/admin/'))
                and url.path.lower().endswith('.pdf') and clean(label)):
            yield ORIGIN + quote(url.path, safe='/%'), clean(label)


def extract(circulars, regulations):
    sections = {
        'rf-circulars': dict(title='Circulars', url=CIRCULARS, docs=[]),
        'rules': dict(title='Reglaments i bases', url=REGULATIONS, docs=[]),
    }
    by_url = set()
    for chunk in ROW.split(circulars)[1:]:
        match = DAY.search(chunk)
        if not match or not re.search(r'<label[^>]*>\s*Hockey Patines\s*</label>', chunk, re.I):
            continue
        stamp = datetime.strptime(match[1], '%d/%m/%Y').date().isoformat()
        if not '2026-07-01' <= stamp < '2027-07-01':
            continue
        for url, title in pdf_links(chunk.split('</p>', 1)[0], CIRCULARS):
            if url not in by_url:
                sections['rf-circulars']['docs'].append(dict(title=title, label=title, url=url, date=stamp))
                by_url.add(url)

    blocks = re.split(r'<h4\b[^>]*>', regulations, flags=re.I)
    hockey = next((b.split('</h4>', 1)[1] for b in blocks if re.match(r'\s*Hockey patines\s*</h4>', b, re.I)), '')
    for url, title in pdf_links(hockey, REGULATIONS):
        # The source mixes season-specific bases with general rules.
        # Preserve its general hockey links; do not label them as 2026/27 issues.
        if re.search(r'\b(?:2025|25)\s*[/–-]\s*(?:2026|26)\b', title):
            continue
        row = dict(title=title, label=title, url=url)
        if re.search(r'\b2027\b', title):
            row['season'] = '2026-2027'
        else:
            row['general'] = True
        sections['rules']['docs'].append(row)
    if any(not entry['docs'] for entry in sections.values()):
        raise ValueError('HTML oficial incomplet: es conserva el catàleg anterior.')
    return {'sections': sections}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('circulars', type=Path)
    parser.add_argument('regulations', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    data = extract(args.circulars.read_text(), args.regulations.read_text())
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
