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
function card(label,value,title=''){
  const n=node(label+'\n'+value,{title});
  const a=node(label),b=node(value);
  n.children=[a,b];n.querySelectorAll=()=>[a,b];return n;
}
let tab='resumen';
const select=node();select.value='campo-0';select.selectedOptions=[node('OK LIGA MASCULINA')];select.options=[node('Todas las competiciones'),...select.selectedOptions,node('SUPERCOPA DE ESPAÑA MASCULINA')];
const ficha=node();
let cards=[card('PJ','5','Partidos'),card('G','5','Goles'),card('AS','1','Asistencias'),card('FD','2/4','Faltas directas'),card('Az','1','Azules'),card('Rj','0','Rojas')];
ficha.querySelector=()=>node('',{'data-ficha-tab':tab});
ficha.querySelectorAll=s=>s==='select'?[select]:s==='article.sidgad-ficha-card'?cards:[];
const hero=node(),scope=node(),name=node('JUGADOR DE PROVA');
const logo=node('',{alt:'CLUB DE PROVA',src:'https://sidgad.cloud/rfep/images/logos_clubes/calafell.png'});
hero.querySelector=s=>({'.sidgad-player-name-compact':name,'.sidgad-player-pila':node('JUGADOR'),'.sidgad-player-apellidos':node('DE PROVA'),'#sidgad-player-team-logo':logo}[s]||null);
scope.querySelector=s=>s==='#sidgad-player-ficha'?ficha:null;
global.document={baseURI:base,querySelector:s=>({'.sidgad-player-hero-card':hero,'.sidgad-player-overlay-body':scope}[s]||null)};
const extract=new Function('return ('+d.extract+')')();
const args={league:'3568',team:'3688',season:'41',competitionName:'OK LIGA MASCULINA'};
const r=extract(args);
assert.equal(r.ready,true);
assert.equal(r.identity.name,'JUGADOR DE PROVA');
assert.equal(r.identity.teamName,'CLUB DE PROVA');
assert.equal(r.identity.teamLogo,'https://sidgad.cloud/rfep/images/logos_clubes/calafell.png');
assert.equal(r.leagueConfirmed,true);
assert.deepEqual(r.fields,{played:5,goals:5,assists:1,blueCards:1,redCards:0});
assert.deepEqual(r.rawCards,{played:'5',goals:'5',assists:'1',directFreeHits:'2/4',blueCards:'1',redCards:'0'});
cards.push(card('G','9'));
assert.equal(extract(args).fields.goals,undefined);
cards.pop();
select.value='campo-1';select.selectedOptions=[node('SUPERCOPA DE ESPAÑA MASCULINA')];
assert.notEqual(extract(args).leagueConfirmed,true);
tab='partidos';
assert.deepEqual(extract(args).rawCards,{});
console.log('RFEP: fitxa, targetes PJ/G/AS/FD, competició i conflictes validats amb DOM sintètic.');
"""
subprocess.run(['node','-e',js],input=json.dumps({'extract':PROFILE_DIAG}),text=True,check=True)
