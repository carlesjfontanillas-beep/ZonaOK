# ZonaOK: domini original i domini nou en paral·lel
26/12/2026 — ampliació del CORS exclusivament a https://zonaok.github.io, conservant https://carlesjfontanillas-beep.github.io i els controls d'autenticació, secrets, bases de dades i motor d'importació originals.

Cloudflare desplegat i verificat en producció (versions de retorn):
- zonaok-push: 03750148 (anterior 846cce58)
- zonaok-community: f4f9f032 (anterior 747fe2c8)
- zonaok-stats: 892db1c2 (anterior 9ec497bd)
- zonaok-trainings: d1c33614 ja compatible amb tots dos.

Proves OPTIONS de les rutes reals /subscribe, /v1/keepers/HC%7C4789%7C152530 i /collect: 204 amb l'origen correcte per cada domini; origen aliè 403. GET catàleg de porters: 200 en ambdós. Cap notificació de prova enviada.

Push: el codi desplegat actual té funcionalitats posteriors a la branca push-preparacio. NO desplegar aquesta branca antiga. L'ajust efectiu de la línia d'autorització en el Worker actiu és:
```js
const allowedOrigin = origin === "https://zonaok.github.io" ? origin : (env.ALLOWED_ORIGIN || "https://carlesjfontanillas-beep.github.io");
```
Conservar aquest ajust quan s'incorpori el codi actual de Push al repositori nou. No duplicar motors ni subscripcions en paral·lel. 
Community i Stats: acceptar únicament tots dos orígens exactes en la validació existent; adaptar la capçalera ACAO de resposta per petició (no modificar una variable global compartida entre peticions).
No modificar les rutes de dades/estat ni els secrets fins al tall definitiu aprovat.
