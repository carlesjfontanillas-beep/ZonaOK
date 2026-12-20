# Catàleg candidat d’anotacions federades HE/WS
Preparat localment, no connectat al Worker actiu. No modifica cap marcador, acta, incident federatiu, consulta de porters o comportament HC. L'arxiu HC candidat es conserva al directori superior.

## Admissió per publicar anotacions
1. Només els sis JSON ja publicats per ZonaOK: esp o ws, cadascun amb agenda, directe i resultats. GET, origen fix, no redireccions, mida màxima, esquema i procedència declarades RFEP o WSE. No consulta cap API federativa.
2. Opt-ins HE i WS separats, desactivats per defecte. Per pilot, llista revisada i limitada (200), amb clau canònica de federació/lliga/partit, ordre d'equips, competició, data i hora, fus IANA i instant UTC verificat. No s'infereix el fus de WS ni es posa la mateixa hora a totes les seus.
3. Una fila inequívoca en Agenda i una en Directe; qualsevol fila de Resultats ha de coincidir. Mateixa data/hora, competició i equips en el mateix ordre; IDs d'equip/jornada tampoc poden discrepar quan totes dues fonts els mostren. Sense ID, duplicats, amistosos, competicions excloses, hora provisional o canvi de seu/fus pendent: fora del pilot.
4. Directe ha de confirmar que s'està jugant, amb captura des de l'inici i com a màxim fa 15 min; Resultats de la lliga capturat fa com a màxim 35 min. Finestra màxima de dues hores. Un final, ajornament o suspensió en qualsevol font veten l'edició. Cua lenta vol dir tancat, no una promoció automàtica de la nota privada.
5. El catàleg retorna només identificació, hores i rosters buits. En pilot s'acceptarien incidències sense atribuir; noms digitats i anotacions privades prèvies no es fan públiques. Afegir selecció pública de jugadors exigeix un catàleg separat que demostri pertinença a aquell partit i aquell costat.

## Connexions pendents
- Revisar i desplegar Worker actual abans d'activar res. Connectar el reductor a GET /v1/matches i a la validació server-side de cada POST abans del Durable Object mantenint comprovacions de límit, tipus, origen i propietat. Cachejar només paquets validats amb TTL curt, sense acceptar una cua stale. No usar cap dada enviada pel navegador com a permís.
- Només un POST compartit confirmat crea el descriptor públic immutable del partit (clau HE/WS canònica). GET d'un partit arxivat ha d'acceptar exclusivament anotacions ja compartides i aquest descriptor guardat; no ha de reobrir POST quan un partit acaba. No exposar ni migrar notes locals, secrets, marcador oficial ni identificadors d'autor o xarxa.
- Frontend: habilitar l'editor HE/WS només si el Worker anuncia aquesta fixture exacta i la confirmació compartida és operativa. A Acta, afegir secció «Anotacions dels usuaris» separada del cronològic federatiu. Mostrar dades d'usuaris com a provisionals; un marcador/acta oficial té prioritat. Cap escriptura de l'editor toca JSON d'importació ni push.
- Validar un ID clar a staging en dos navegadors (autor i lector sense sessió): escriure confirmat, llegir en públic, tancar el partit, comprovar rebuig d'escriptura i exactament la mateixa informació oficial abans/després. Després triar explícitament quin pilot s'activa i verificar en públic només amb GET.

## Control de realitat
20/12 a les 18.32 CET: HE Agenda publica quatre partits del dia i només un porta ID; HE Directe no publica cap fila del dia i Resultats en porta un. WS no mostra cap fila del dia en aquests tres fitxers. Cap partit es pot habilitar de manera segura amb aquesta captura. Si s'autoritza un pilot nou, necessita dades reals, fresques i contrastades, no IDs afegits a mà des d'una inferència.

Tests: `node --test federated-fixtures.test.mjs` (6 proves locals); proves d'arxiu HC locals per separat.
