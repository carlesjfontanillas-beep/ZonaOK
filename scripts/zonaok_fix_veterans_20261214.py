"""One-time FECAPA calendar correction, LCV Grup A (league 5045), verified 2026-12-14."""
from datetime import datetime, timezone
from pathlib import Path
import json

SLOTS = {
    'CP CORBERA': '2027-02-01',
    'CE ARENYS DE MUNT': '2027-01-18',
}
OLD = '2026-12-14'
URL = 'https://www.hoqueipatins.fecapa.cat/?liga=5045&vista=calendar'
now = datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')

def update(doc, rows, canonical):
    for away, new in SLOTS.items():
        targets = [r for r in rows if (r.get('competition'),r.get('home'),r.get('away')) == ('LCV GRUP A','FCBETERANS',away)]
        if not targets and not canonical:
            continue  # Smaller legacy feed may not carry this fixture.
        if len(targets) != 1:
            raise ValueError(f'{away}: expected one same-season home fixture, got {len(targets)}')
        row = targets[0]
        if row.get('time') != '18:30' or row.get('iso') not in (OLD, new) or row.get('venue') != 'PALAU BLAUGRANA':
            raise ValueError(f'{away}: calendar row changed unexpectedly')
        if row['iso'] == new:
            continue
        if row.get('homeScore') is not None or row.get('awayScore') is not None or row.get('status') or row.get('matchId'):
            raise ValueError(f'{away}: refusing to change a scored, identified or adjudicated fixture')
        row['iso'] = new
        row['agendaScheduleChange'] = {'previousIso':OLD,'previousTime':'18:30','capturedAt':now,'proof':'official-calendar-unique-season-pair','sourceURL':URL}
        if canonical:
            row['lastAgendaAt'] = now
            doc['updatedAt'] = now
        print(f'{away}: {OLD} → {new} 18:30')
        yield away

def main():
    pending = []
    for file in ('zonaok-tots-partits.json','zonaok-data.json'):
        p = Path(file)
        text = p.read_text()
        doc = json.loads(text)
        canonical = file.startswith('zonaok-tots')
        rows = doc['matches'] if canonical else doc['data']['agenda']['rows']
        if list(update(doc,rows,canonical)):
            # Use the repository layout without disturbing unrelated records.
            if '\n  "' in text[:1200]:
                rendered = json.dumps(doc,ensure_ascii=False,indent=2)+'\n'
            else:
                rendered = json.dumps(doc,ensure_ascii=False,separators=(',',':'))+'\n'
            pending.append((p,rendered))
    for p,rendered in pending:
        p.write_text(rendered,encoding='utf-8')

if __name__ == '__main__':
    main()
