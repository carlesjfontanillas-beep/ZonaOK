#!/usr/bin/env python3
"""RFEP crest regression, using synthetic data and zero external requests."""
import json
import re
import subprocess
from pathlib import Path
from lectors import JS_CLUB_LOGOS
from reconciliar_artifacts import logo

HOST='https://sidgad.cloud'
PREFIX='/rfep/images/logos_clubes/'
EXAMPLE=HOST+PREFIX+'jolaseta.png'
valid=[PREFIX+'jolaseta.png', PREFIX+'123.png', PREFIX+'123_2.gif',
       PREFIX+'club-nom_2.png', '/fep/images/logos_clubes/Club_1.PNG']
invalid=['/fecapa/images/logos_clubes/123.png', PREFIX+'nested/club.png',
         PREFIX+'jolaseta.svg', PREFIX+'.png', PREFIX+'x%20y.png']
assert logo(EXAMPLE)==EXAMPLE
assert logo(PREFIX+'jolaseta.png')==EXAMPLE
for p in valid:
    assert logo(HOST+p)==HOST+p,p
for p in invalid:
    assert not logo(HOST+p),p
assert not logo('https://example.com'+PREFIX+'jolaseta.png')
assert not logo('http://sidgad.cloud'+PREFIX+'jolaseta.png')
source=Path(__file__).with_name('lectors.py').read_text(encoding='utf-8')
patterns=re.findall(r'(/\^\\/\(\?:fep\|rfep\)\\/images\\/logos_clubes\\/[^ \n]+?\$/i)',source)
assert len(patterns)==5,patterns

js=r"""
const assert=require('node:assert/strict');
const d=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
for(const literal of d.patterns){
  const regex=new RegExp(literal.slice(1,-2),'i');
  for(const p of d.valid)assert(regex.test(p),literal+' rejected '+p);
  for(const p of d.invalid)assert(!regex.test(p),literal+' accepted '+p);
}
const rows=[
  {alt:'Jolaseta',src:d.example},
  {alt:'Numeric',src:'https://sidgad.cloud/rfep/images/logos_clubes/123.png'},
  {alt:'Other federation',src:'https://sidgad.cloud/fecapa/images/logos_clubes/123.png'},
  {alt:'Other host',src:'https://example.com/rfep/images/logos_clubes/jolaseta.png'}
];
global.location={href:'https://www.hockeypatines.fep.es/'};
global.document={querySelectorAll:()=>rows.map(r=>({getAttribute:k=>r[k]||''}))};
const out=new Function('return ('+d.extract+')()')();
assert.equal(out.Jolaseta,d.example);
assert.equal(Object.keys(out).length,2);
console.log('5 selectors RFEP i lector d’escuts: proves correctes');
const prefix='https://sidgad.cloud/rfep/images/logos_clubes/';
const catalog=[
  {alt:'PONS LLEIDA',title:'PONS LLEIDA',src:prefix+'lleida.png'},
  {alt:'ESNECA FRAGA',title:'ESNECA FRAGA',src:prefix+'537_1.png'},
  {alt:'CP VILA-SANA COOP D’IVARS',title:'CP VILA-SANA COOP D’IVARS',src:prefix+'360_1.png'},
  {alt:'GENERALI HC PALAU',title:'GENERALI HC PALAU',src:prefix+'101_2.png'},
  {alt:'TELECABLE HOCKEY CLUB',title:'TELECABLE HOCKEY CLUB',src:prefix+'96_2.png'},
  {alt:'Pons Lleida',title:'Pons Lleida',src:prefix+'lleida.png'},
  {alt:'Club ambigu',title:'Club ambigu',src:prefix+'111.png'},
  {alt:'CLUB AMBIGU',title:'CLUB AMBIGU',src:prefix+'222.png'},
  {alt:'Club A',title:'Club B',src:prefix+'333.png'},
  {alt:'SUPERCOPA',src:'https://sidgad.cloud/rfep/images/logos_competiciones/1822_1.png'}
];
global.document={querySelectorAll:selector=>{
  assert.equal(selector,'button.sidgad-liga-card[data-season-id="41"] .sidgad-liga-equipos img[src]');
  return catalog.map(r=>({getAttribute:k=>r[k]||''}));
}};
const current=new Function('return ('+d.extract+')("41")')();
assert.equal(current['PONS LLEIDA'],prefix+'lleida.png');
assert.equal(current['ESNECA FRAGA'],prefix+'537_1.png');
assert.equal(Object.keys(current).length,5);
assert(!current['Club ambigu']);
assert(!current['Club A']);
assert(!current.SUPERCOPA);
console.log('Catàleg RFEP: 5 escuts de la captura verificats amb fixture local, conflictes descartats');

"""
subprocess.run(['node','-e',js],input=json.dumps({
    'patterns':patterns,'valid':valid,'invalid':invalid,
    'example':EXAMPLE,'extract':JS_CLUB_LOGOS}),text=True,check=True)
print('Escuts numèrics i alfanumèrics: validació correcta, sense peticions externes.')
