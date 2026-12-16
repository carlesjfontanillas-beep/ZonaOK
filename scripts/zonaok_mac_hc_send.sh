#!/bin/bash
set -euo pipefail
repo=https://github.com/carlesjfontanillas-beep/ZonaOK.git
branch=prova/drecera-hc-captura
input="${1:?Indica el fitxer de sortida de Dreceres}"
[ -f "$input" ] || { echo 'No hi ha fitxer per enviar.' >&2; exit 1; }
case "$input" in /*) ;; *) input="$PWD/$input";; esac
export GIT_TERMINAL_PROMPT=0
work=$(mktemp -d "${TMPDIR:-/tmp}/zonaok-mac.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
/usr/bin/python3 - "$input" "$work/capture.json" <<'PY'
import datetime as dt, json, pathlib, sys
from zoneinfo import ZoneInfo
src, dst = map(pathlib.Path, sys.argv[1:])
if src.stat().st_size > 2000000: raise SystemExit('Fitxer massa gran')
p = json.loads(src.read_text(encoding='utf-8-sig'))
if p.get('schema') != 'zonaok-fcp-marker-preview-v1' or p.get('source') != 'https://www.hoqueipatins.fecapa.cat/':
    raise SystemExit('No és una captura vàlida de Dreceres')
stamp = dt.datetime.fromisoformat(p['capturedAt'].replace('Z','+00:00'))
if stamp.tzinfo is None or not -300 <= (dt.datetime.now(dt.timezone.utc)-stamp).total_seconds() <= 3600:
    raise SystemExit('Cal una captura recent de la drecera')
day = stamp.astimezone(ZoneInfo('Europe/Madrid')).date()
dates = {(d.day,d.month) for d in (day,day-dt.timedelta(days=1))}
fields = ('competition','day','month','time','homeCode','awayCode','homeScore','awayScore','round','status')
rows = [{k:r[k] for k in fields if k in r} for r in p['rows'] if isinstance(r,dict) and r.get('status')=='FINAL' and (r.get('day'),r.get('month')) in dates and not any(r.get(k) for k in ('sport','federation'))]
if not rows: raise SystemExit('Cap final recent per enviar')
out = dict(schema=p['schema'],source=p['source'],capturedAt=p['capturedAt'],rows=rows)
dst.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
PY
if [ "${ZONAOK_MAC_DRY_RUN:-0}" = 1 ]; then echo 'Fitxer validat. No s’ha enviat.'; exit 0; fi
git clone --quiet --single-branch --branch "$branch" --depth 1 --filter=blob:none --sparse "$repo" "$work/repo"
git -C "$work/repo" sparse-checkout set imports/mac-hc
cp -- "$work/capture.json" "$work/repo/imports/mac-hc/capture.json"
git -C "$work/repo" add -- imports/mac-hc/capture.json
git -C "$work/repo" diff --cached --quiet && { echo 'El lot ja és a GitHub.'; exit 0; }
git -C "$work/repo" commit --quiet -m 'Rep la captura HC de Dreceres del Mac'
git -C "$work/repo" push origin "HEAD:refs/heads/$branch"
echo 'Fitxer enviat a la branca de proves; no s’ha publicat a ZonaOK.'
