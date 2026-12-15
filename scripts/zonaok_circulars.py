"""Build the public ZonaOK index from official FECAPA pages (links only)."""
import argparse
from datetime import date
import html
import json
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit
from urllib.request import urlopen

ROOT = 'https://www.fcpatinatge.cat'
HP = ROOT + '/disciplines/hoquei-patins/'
ARC = ROOT + '/alt-rendiment/programes-oficials/hoquei-patins/'
SOURCES = {
    'cat': ('Catalunya', HP + 'catalunya/circulars-i-comunicats/'),
    'bcn': ('Barcelona', HP + 'barcelona-circulars-i-comunicats/'),
    'girona': ('Girona', HP + 'circulars-i-comunicats-girona/'),
    'lleida': ('Lleida', HP + 'lleida-circulars-i-comunicats/'),
    'tgn': ('Tarragona', HP + 'tarragona-circulars-i-comunicats/'),
    'rules': ('Reglaments i bases', HP + 'catalunya/reglaments-bases-i-protocols/'),
    'calendari': ('Convocatòries ARC', ARC + 'calendari/'),
}
TITLE = re.compile(r'<h4\b[^>]*\bclass="[^"]*\btitle-box\b[^"]*"[^>]*>(.*?)</h4>', re.S | re.I)
ANCHOR = re.compile(r'<a\b[^>]*?href="([^"]*)"[^>]*>(.*?)</a>', re.S | re.I)
PERIOD = re.compile(r'data-period="(\d{4})\s*-\s*(\d{4})"')
DAY = re.compile(r'\b(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})\b')
CLOCK = re.compile(r'\b([01]?\d|2[0-3]):([0-5]\d)h?\b')


def clean(value):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', value)).split())


def iso_day(label):
    m = DAY.search(label)
    if not m:
        return ''
    d, mo, y = map(int, m.groups())
    try:
        return date(y + (2000 if y < 100 else 0), mo, d).isoformat()
    except ValueError:
        return ''


def category(label):
    rules = [(r'\bfem\s*15\b', 'FEM15'), (r'\bfem\s*13\b', 'FEM13'),
             (r'\binfantil(?:s)?\b|\bsub[ -]?15\b', 'Infantil'),
             (r'\balev[íi](?:ns)?\b|\bsub[ -]?13\b', 'Aleví')]
    return next((name for pattern, name in rules if re.search(pattern, label, re.I)), 'Altres')


def parse(key, source):
    _, url = SOURCES[key]
    cards = list(TITLE.finditer(source))
    periods = list(PERIOD.finditer(source))
    docs = []
    seen = set()
    for i, card in enumerate(cards):
        stop = cards[i + 1].start() if i + 1 < len(cards) else len(source)
        season = next(('-'.join(m.groups()) for m in reversed(periods) if m.start() < card.start()), '')
        heading = clean(card[1])
        for raw, label in ANCHOR.findall(source[card.end():stop]):
            href = urljoin(url, html.unescape(raw))
            u = urlsplit(href)
            if (u.scheme, u.netloc) != ('https', 'www.fcpatinatge.cat') or not u.path.startswith('/wp-content/uploads/') or not u.path.lower().endswith('.pdf') or href in seen:
                continue
            label = clean(label)
            if not heading or not label:
                continue
            seen.add(href)
            row = dict(title=heading, label=label, url=href)
            if season and key in ('rules', 'calendari'):
                row['season'] = season
            explicit_date = iso_day(label) or iso_day(heading)
            if explicit_date:
                row['date'] = explicit_date
            if key == 'calendari':
                row['category'] = category(label)
                row['territorial'] = 'territorial' in (heading + ' ' + label).lower()
            docs.append(row)
    if not docs and key != 'lleida':
        raise ValueError(f'{key}: cap PDF reconegut; no es publica un catàleg buit')
    if not docs and ('LLEIDA' not in source.upper() or 'filter_communications' not in source):
        raise ValueError(f'{key}: no és la pàgina oficial esperada')
    return docs


def sessions(docs):
    result = []
    for row in docs:
        label = row['label']
        day = row.get('date')
        times = [f'{int(h):02}:{m}' for h, m in CLOCK.findall(label)]
        # Never turn publication dates, dates in file names, or matches into training sessions.
        if not (day and row.get('season') == '2026-2027' and len(times) == 2 and times[0] < times[1]
                and re.search(r'control pre\s*selecci', label, re.I)):
            continue
        venue = re.search(r'\b(SEK CATALUNYA|CAR SANT CUGAT)\b', label, re.I)
        result.append(dict(date=day, start=times[0], end=times[1], place=venue[1] if venue else '',
                           category=row['category'], title='Control de preselecció',
                           area='Catalunya', url=row['url']))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html-dir', type=Path, help='Use previously captured official HTML; for reproducible checks.')
    parser.add_argument('--output', type=Path, default=Path('zonaok-circulars.json'))
    args = parser.parse_args()
    sections = {}
    for key, (title, url) in SOURCES.items():
        if args.html_dir:
            source = (args.html_dir / key).read_text()
        else:
            with urlopen(url, timeout=20) as response:
                if urlsplit(response.url).netloc != 'www.fcpatinatge.cat':
                    raise ValueError('Redirecció fora de FECAPA')
                source = response.read(2_000_001).decode('utf-8')
                if len(source) > 2_000_000:
                    raise ValueError('Resposta oficial massa gran')
        docs = parse(key, source)
        sections[key] = dict(title=title, url=url, docs=docs)
    # Archived pages remain accessible from the official source; only expose relevant ARC lists.
    arc = sections['calendari']['docs']
    sections['calendari']['docs'] = [r for r in arc if r.get('season') == '2026-2027'
                                     or (r.get('season') == '2025-2026' and r['territorial'])]
    output = dict(sections=sections, sessions=sessions(arc))
    args.output.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
