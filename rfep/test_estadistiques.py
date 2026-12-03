#!/usr/bin/env python3
"""Offline regression using the RFEP table layout and example values."""
import json,subprocess
from estadistiques_rfep import JS_SCORERS
js=r"""
const assert=require('node:assert/strict');
const d=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
global.getComputedStyle=()=>({visibility:'visible'});
const base='https://www.hockeypatines.fep.es/?liga=3568&vista=estadisticas';
const el=(text='',attrs={})=>({innerText:text,textContent:text,getClientRects:()=>[{}],getAttribute:k=>attrs[k]||null,querySelector:()=>null,colSpan:1,rowSpan:1});
const head=['RK','JUGADOR','EQUIPO','PJ','G ↓','G/PJ','AS','FD','FD%','PE','PE%','AZ','RJ'].map(x=>el(x));
function row(player,team,name,short,values){
 const cells=['1',name,short,...values].map(x=>el(x));
 const playerLink=el(name,{href:'/?liga=3568&vista=estadisticas&jugador='+player+'&s=41'});
 const teamLink=el(short,{href:'/?liga=3568&vista=estadisticas&equipo='+team});
 teamLink.querySelector=()=>el('',{src:'https://sidgad.cloud/rfep/images/logos_clubes/lleida.png'});
 cells[1].querySelector=()=>playerLink;
 cells[2].querySelector=()=>teamLink;
 return {...el(),cells};
}
let rows=[row('27428','3747','JUGADOR PROVA','LLEI',['6','8','1,33','1','','','0/1','0,0','','']),row('12345','3686','JUGADOR A','CPV',['5','7','1,40','1','7/9','77,8','','','1','']),row('12346','3671','JUGADOR B','CPV',['5','6','1,20','0','','','','','','0'])];
const tb={...el(),querySelector:()=>({cells:head}),querySelectorAll:()=>rows};
global.document={baseURI:base,querySelectorAll:()=>[tb]};
const extract=new Function('return ('+d.extract+')')();
const args={league:'3568',season:'41'};
const r=extract(args);
assert.equal(r.validated,true);
assert.equal(r.rows.length,3);
assert.equal(r.rows[0].goalsPerGame,1.33);
assert.deepEqual(r.rows[0].penalties,{scored:0,attempts:1});
assert.equal(r.rows[0].penaltyPct,0);
assert.equal(r.rows[0].blueCards,null);
assert.equal(r.rows[0].directFreeHits,null);
assert.equal(r.rows[0].teamLogo,'https://sidgad.cloud/rfep/images/logos_clubes/lleida.png');
assert.deepEqual(r.rows[1].directFreeHits,{scored:7,attempts:9});
assert.equal(r.rows[1].directFreeHitPct,77.8);
assert.notEqual(r.rows[1].teamId,r.rows[2].teamId);
assert.equal(r.rows[2].redCards,0);
const inactive=row('10001','3686','JUGADOR SENSE PARTITS','CPV',['','','','','','','','','','']);
inactive.cells[0].innerText='';inactive.cells[0].textContent='';
rows.push(inactive);
const inactiveResult=extract(args);
assert.equal(inactiveResult.validated,true);
assert.equal(inactiveResult.inactiveRows,1);
assert.equal(inactiveResult.rows[3].played,null);
assert.equal(inactiveResult.rows[3].goals,null);
assert.equal(inactiveResult.rows[3].rank,null);
rows.pop();
rows.push(rows[0]);assert.equal(extract(args).validated,false);
rows.pop();
const removedHeader=head.pop();const removedCells=rows.map(r=>r.cells.pop());
const short=extract(args);assert.equal(short.validated,true);assert.equal(short.rows.length,3);assert.deepEqual(short.missingColumns,['RJ']);assert.equal(short.rows[2].redCards,null);
const azHeader=head.pop();const azCells=rows.map(r=>r.cells.pop());
const shorter=extract(args);assert.equal(shorter.validated,true);assert.deepEqual(shorter.missingColumns,['AZ','RJ']);assert.equal(shorter.rows[1].blueCards,null);
const core=head.splice(4,1)[0];const coreCells=rows.map(r=>r.cells.splice(4,1)[0]);assert.equal(extract(args).validated,false);
head.splice(4,0,core);rows.forEach((r,i)=>r.cells.splice(4,0,coreCells[i]));head.push(azHeader,removedHeader);rows.forEach((r,i)=>r.cells.push(azCells[i],removedCells[i]));
assert.equal(extract(args).validated,true);
assert.equal(extract({...args,league:'9999'}).validated,false);
console.log('RFEP: estadístiques, identificadors, decimals, ràtios, buits i sigles duplicades validats amb DOM sintètic.');
"""
subprocess.run(['node','-e',js],input=json.dumps({'extract':JS_SCORERS}),text=True,check=True)
