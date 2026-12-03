"""Local checks for RFEP bounded restart and identity-based queue."""
from types import SimpleNamespace
from importar_detalls_blocs import tasks,continuation,MAX_BLOCKS,MAX_ATTEMPTS
s=SimpleNamespace(lid='3569',byid={'1':{},'2':{},'3':{}},rosters={'1':{}},fixtures={'10':{},'11':{},'12':{}},acts={'10':{},'11':{}},incidents={'10':{}})
queue,exhausted=tasks([s],{'3569:plantilla:2':1,'3569:acta:11':MAX_ATTEMPTS})
assert [t[3] for t in queue]==['3569:plantilla:3','3569:acta:12','3569:plantilla:2']
assert exhausted==['3569:acta:11']
assert continuation(1,queue,False,0)
assert not continuation(1,queue,True,0)
assert not continuation(1,queue,False,2)
assert not continuation(MAX_BLOCKS,queue,False,0)
assert not continuation(1,[],False,0)
print('RFEP: represa per identitat, intents limitats, denegació i final de cua validats.')
