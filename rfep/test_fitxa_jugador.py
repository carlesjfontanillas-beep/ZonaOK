#!/usr/bin/env python3
"""RFEP player summary regression, using synthetic DOM without network."""
import json,subprocess
from lectors import PROFILE_DIAG
js=r"""
const assert=require('node:assert/strict');
const d=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
global.getComputedStyle=()=>({visibility:'visible'});
const base='https://www.hockeypatines.fep.es/?liga=3568&vista=plantillas';
const node=(t='',attrs={})=>({innerText:t,textContent:t,children:[],getClientRects:()=>[{}],getAttribute:k=>attrs[k]||null,querySelector:()=>null,querySelectorAll:()=>[],closest:()=>null});
function card(label,value){
  const n=node(label+'\n'+value);
  const a=node(label),b=node(value);
  n.children=[a,b];n.querySelectorAll=()=>[a,b];return n;
}
let tab='resumen';
const select=node();select.value='3568';select.selectedOptions=[node('OK LIGA MASCULINA')];
const ficha=node();
let cards=[card('PJ','5'),card('G','5'),card('AS','1'),card('FD','2/4')];
ficha.querySelector=()=>node('',{'data-ficha-tab':tab});
ficha.querySelectorAll=s=>s==='select'?[select]:s==='div,article,li,section'?cards:[];
const hero=node(),scope=node(),name=node('JUGADOR DE PROVA');
const logo=node('',{alt:'CLUB DE PROVA',src:'https://sidgad.cloud/rfep/images/logos_clubes/calafell.png'});
hero.querySelector=s=>({'.sidgad-player-name-compact':name,'.sidgad-player-pila':node('JUGADOR'),'.sidgad-player-apellidos':node('DE PROVA'),'#sidgad-player-team-logo':logo}[s]||null);
scope.querySelector=s=>s==='#sidgad-player-ficha'?ficha:null;
global.document={baseURI:base,querySelector:s=>({'.sidgad-player-hero-card':hero,'.sidgad-player-overlay-body':scope}[s]||null)};
const extract=new Function('return ('+d.extract+')')();
const args={league:'3568',team:'3688',season:'41'};
const r=extract(args);
assert.equal(r.ready,true);
assert.equal(r.identity.name,'JUGADOR DE PROVA');
assert.equal(r.identity.teamName,'CLUB DE PROVA');
assert.equal(r.identity.teamLogo,'https://sidgad.cloud/rfep/images/logos_clubes/calafell.png');
assert.equal(r.leagueConfirmed,true);
assert.deepEqual(r.fields,{played:5,goals:5,assists:1});
assert.deepEqual(r.rawCards,{played:'5',goals:'5',assists:'1',directFreeHits:'2/4'});
cards.push(card('G','9'));
assert.equal(extract(args).fields.goals,undefined);
cards.pop();
select.value='9999';
assert.notEqual(extract(args).leagueConfirmed,true);
tab='partidos';
assert.deepEqual(extract(args).rawCards,{});
console.log('RFEP: fitxa, targetes PJ/G/AS/FD, competició i conflictes validats amb DOM sintètic.');
"""
subprocess.run(['node','-e',js],input=json.dumps({'extract':PROFILE_DIAG}),text=True,check=True)
