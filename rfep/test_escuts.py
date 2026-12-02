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
"""
subprocess.run(['node','-e',js],input=json.dumps({
    'patterns':patterns,'valid':valid,'invalid':invalid,
    'example':EXAMPLE,'extract':JS_CLUB_LOGOS}),text=True,check=True)
print('Escuts numèrics i alfanumèrics: validació correcta, sense peticions externes.')
