#!/usr/bin/env python3
"""Offline regression for RFEP's official acta layout and summary events."""
from actes_rfep import official_tables, summary_incidents

def c(t='',w=1,h=1):return {'text':t,'colspan':w,'rowspan':h}
def cells(*v):return [c(t) for t in v]
def header():
    return [c('Nº Licencia',1,2),c('Nº',1,2),c('5',1,2),c('P',1,2),c('C',1,2),c('Apellidos, Nombre',1,2),c('G',1,2),c('A',1,2),c('Tarjetas',3)]
rows=[[c('ACTA OFICIAL DE PARTIDO HOCKEY PATINES',11)],
      cells('COMPETICIÓN','OK LIGA MASCULINA','TEMPORADA','2026/2027'),
      cells('Local','EQUIPO A','2','Tpos Muertos Periodo 1','05:30 | 13:58'),
      header(),cells('Am','Azules','R'),
      cells('','01','5','P','','PORTERO, UNO','','','','',''),
      cells('','08','5','','C','JUGADOR, DOS','2','1','1','',''),
      cells('Entrenador','TECNICO A'),
      cells('Visitante','EQUIPO B','2','Tpos Muertos Periodo 2','04:52 | 13:23'),
      header(),cells('Am','Azules','R'),
      cells('','10','5','P','','PORTERO, TRES','','','','',''),
      cells('','83','5','','','JUGADOR, CUATRO','2','','1','',''),
      cells('RESUMEN PARTIDO'),cells('Periodo','Marcador','Faltas'),
      cells('1','1-0','6-8'),cells('2','1-2','7-8'),cells('TOTAL','2-2','13-16')]
o=official_tables([rows])
assert o['validated'],o
assert len(o['rows'])==4 and len(o['staff'])==1,o
assert o['rows'][0]['position']=='goalkeeper' and o['rows'][0]['startingFive']
assert o['rows'][0]['stats']=={}
assert o['rows'][1]['stats']=={'goals':2,'assists':1,'yellowCards':1},o['rows'][1]
assert o['rows'][1]['captain']
assert o['teams']['away']['timeoutsP2']=='04:52 | 13:23'
assert o['periods'][-1]=={'period':'TOTAL','score':'2-2','fouls':'13-16'}
assert not official_tables([])['validated']
events=summary_incidents("""INCIDENCIAS
PERIODO 2
P2
02:25
TIEMPO MUERTO
EQUIPO A
P2
02:25
2 - 2
GOL EQUIPO B
#83 JUGADOR, CUATRO
Asist: #74 JUGADOR, CINCO
P2
02:55
FALTA EQUIPO B
P2
04:52
FALTA DIRECTA PARA EQUIPO A
Al lanzamiento...
#29 JUGADOR, SEIS
NO HAY GOL
""",{'leagueId':'3568','matchId':'34441','internalId':'RFEP:3568:34441'},['EQUIPO A','EQUIPO B'],'2026-12-02T18:00:00Z')
assert [e['event'] for e in events]==['timeout','goal','foul','directFoul'],events
assert events[1]['team']=='EQUIPO B' and events[1]['score']=='2-2'
assert events[1]['details'][-1].startswith('Asist:')
assert len({e['eventId'] for e in events})==4
print('RFEP: acta de doble capçalera, files de jugadors, cos tècnic, períodes i incidències validats amb dades sintètiques.')

# Actual copied heading may occupy one merged physical cell rather than three.
import copy
combined=copy.deepcopy(rows)
combined[2]=[c('Local: EQUIPO A 2',11)]
combined[8]=[c('Visitante: EQUIPO B 2',11)]
parsed=official_tables([combined],{'home':'EQUIPO A','away':'EQUIPO B'})
assert parsed['validated'],parsed
assert parsed['teams']['home']['score']==2
assert parsed['teams']['away']['name']=='EQUIPO B'
wrong=official_tables([combined],{'home':'EQUIPO INCORRECTO','away':'EQUIPO B'})
assert not wrong['validated']
print('RFEP: capçalera agrupada Local/Visitante i identitat dels equips verificades.')
