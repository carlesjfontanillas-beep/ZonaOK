#!/usr/bin/env python3
"""Regression reconstructed from the user-supplied RFEP acta 34441.
Player and staff names replaced by test labels; no network or publication.
Blank/unclear fields are not treated as explicit zero.
"""
from actes_rfep import official_tables, summary_incidents

def c(t='',w=1,h=1):return {'text':str(t),'colspan':w,'rowspan':h}
def cells(*v):return [c(t) for t in v]
def header():
    return [c('Nº Licencia',1,2),c('Nº',1,2),c('5',1,2),c('P',1,2),c('C',1,2),c('Apellidos, Nombre',1,2),c('G',1,2),c('A',1,2),c('Tarjetas',3),c('Power Play 2 Min',6),c('PP 4 Min',2)]
def subheader():return cells('Am','Azules','R',*(['Inicio','Fin']*4))
def player(side,n,five='',p='',captain='',g='',a='',yellow=''):
    return cells('',n,five,p,captain,'PROVA '+side+' '+n,g,a,yellow,'','',*(['']*8))
home='REUS DEPORTIU BRASILIA'
away='CALAFELL LA MENORQUINA'
rows=[[c('ACTA OFICIAL DE PARTIDO HOCKEY PATINES - REAL FEDERACIÓN ESPAÑOLA DE PATINAJE',19)],
      cells('COMPETICIÓN','OK LIGA MASCULINA','TEMPORADA','2026/2027'),
      cells('INSTALACIÓN',"PALAU D'ESPORTS DE REUS",'LOCALIDAD',''),
      cells('FECHA - HORA','31/10/2026 - 16:10','JORNADA','JORNADA 1'),
      cells('Local',home,'2','Tpos Muertos Periodo 1','05:30 | 13:58','Tpos Muertos Periodo 2','02:25 | 10:39'),
      header(),subheader(),
      player('L','01','5','P'),
      player('L','05',captain='C'),
      player('L','07'),
      player('L','08','5',a='1',yellow='1'),
      player('L','15','5'),
      player('L','19','5',g='1'),
      player('L','27'),
      player('L','29','5',g='1'),
      player('L','33'),
      player('L','94',p='P'),
      *[cells(role,'PROVA L '+str(i)) for i,role in enumerate(['Entrenador','2º Entrenador','Delegado','Auxiliar','Auxiliar','Auxiliar'])],
      cells('Visitante',away,'2','Tpos Muertos Periodo 1','08:33 | 16:08','Tpos Muertos Periodo 2','04:52 | 13:23'),
      header(),subheader(),
      player('V','10','5','P'),
      player('V','05'),
      player('V','06','5',captain='C'),
      player('V','08'),
      player('V','33','5'),
      player('V','47',yellow='1'),
      player('V','55','5'),
      player('V','74',g='1',a='1'),
      player('V','83','5',g='1',yellow='1'),
      player('V','41',p='P'),
      *[cells(role,'PROVA V '+str(i)) for i,role in enumerate(['Entrenador','2º Entrenador','Delegado','Auxiliar','Auxiliar','Auxiliar'])],
      cells('RESUMEN PARTIDO'),cells('Periodo','Marcador','Faltas'),
      cells('1','1-0','6-8'),cells('2','1-2','7-8'),cells('3','',''),cells('4','',''),cells('Penaltis','',''),cells('TOTAL','2-2','13-16')]
o=official_tables([rows])
assert o['validated'],o
assert len(o['rows'])==20 and len(o['staff'])==12
assert all(x['matches'] for x in o['scoreCheck'].values())
assert [o['scoreCheck'][s]['sumRecordedPlayerGoals'] for s in ('home','away')]==[2,2]
for s in ('home','away'):
    side=[p for p in o['rows'] if p['side']==s]
    assert len(side)==10
    assert sum(p.get('startingFive') is True for p in side)==5
    assert sum(p.get('position')=='goalkeeper' for p in side)==2
    assert sum(p.get('captain') is True for p in side)==1
    assert all(len(p['powerPlay'])==4 for p in side)
assert o['periods'][-1]=={'period':'TOTAL','score':'2-2','fouls':'13-16'}
assert o['teams']['home']['timeoutsP1']=='05:30 | 13:58'
assert o['teams']['away']['timeoutsP2']=='04:52 | 13:23'
print('RFEP 34441: transcripció de l’acta contrastada, 20 jugadors, 12 tècnics/auxiliars, 4 gols (2-2), 4 porters, 10 cinc inicial, faltes 13-16. Sense xarxa.')
