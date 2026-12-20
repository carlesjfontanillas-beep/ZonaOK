# Protocol obligatori — lectures HC d'actes i incidències

**Aprovat per l'usuari el 20/12/2026.** El procediment següent és l'únic autoritzat per llegir actes i incidències HC de FECAPA. No se substitueix per un altre mètode sense autorització expressa de l'usuari.

## Font i selecció dels partits

1. Obre al navegador l'[Agenda FECAPA — Jugats](https://www.hoqueipatins.fecapa.cat/ag/?periodo=jugados).
2. Selecciona els dies demanats i els partits amb resultat; conserva els enllaços oficials de les fitxes (ID de lliga i ID de partit).
3. Per a les actes, inclou **totes les categories HC**. Per a les incidències, limita la selecció a **Nacional Catalana masculina (4774) i femenina (4775)**, utilitzant el filtre de competició.
4. Obre cada enllaç oficial en el navegador i verifica que la fitxa correspon al partit (competició, data, hora, equips en el mateix ordre, marcador i ID quan estigui disponible).

## Actes — obligatori

1. En la fitxa de partit, selecciona explícitament la pestanya **Acta de partit** (també pot aparèixer com *Match report* o *Acta del partit*).
2. Comprova que la pestanya està seleccionada i que es mostra la taula amb el títol **ACTA OFICIAL DE PARTIT HOQUEI PATINS - FEDERACIÓ CATALANA DE PATINATGE**. Llegeix les taules visibles del panell de l'acta oficial (`#sidgad-ficha-acta`).
3. Extreu les alineacions oficials local i visitant, dorsals, jugadors, porters, cinc inicial, capitans, gols, assistències, targetes, dades de Power Play, temps morts, cos tècnic i resum per períodes quan estiguin publicats. Comprova el total del marcador i els gols. No incloguis números de llicència ni dades personals innecessàries.
4. **No importis la pestanya Resum com si fos l'acta.** Només és admissible com a complement per resoldre identificadors públics de jugadors o contrastar dades; quan les fonts discrepin, l'acta oficial és l'autoritat. No descarguis ni converteixis PDF, no substitueixis la lectura per dades de classificacions, altres webs, ni peticions a endpoints interns.
5. Si l'acta no es mostra o no es pot verificar, marca-la pendent; no inventis dades ni sobrescriguis una lectura oficial anterior.

## Acta completa — tots els camps oficials i els dos destins de publicació

**Aclariment obligatori de l'usuari (20/12/2026):** llegir només jugadors, gols i targetes no és una importació completa. Cal recórrer totes les files de totes les taules visibles de la pestanya **Acta de partit**, inclosa la capçalera sencera, sense limitar la captura a les primeres files.

### Llista de comprovació per partit

- [ ] Capçalera oficial: competició, temporada, jornada, instal·lació, localitat, data/hora i hora d'inici.
- [ ] Equip arbitral: àrbitres 1 i 2, àrbitre auxiliar.
- [ ] Cronometrador, delegat de pista, delegat FCP i delegat d'acta.
- [ ] Camps de seguretat i servei mèdic quan constin públicament i siguin pertinents; no recopilar llicències ni informació personal innecessària.
- [ ] Cos tècnic **dels dos equips**: entrenador, segon entrenador, delegat i tots els auxiliars.
- [ ] Alineacions oficials dels dos equips: dorsal, jugador, porter, cinc inicial, capità, gols, assistències, targetes i Power Play.
- [ ] Temps morts per equip i període.
- [ ] Resum oficial per període: marcador i faltes, penals i totals.

Un camp visiblement buit a l'acta oficial pot quedar buit; un camp no llegit o una taula que no ha carregat s'ha de marcar pendent. No confonguis aquests estats. No inventis dades ni atribueixis un rol a una persona sense evidència oficial.

### Publicació imprescindible de les dades de detall

La fitxa d'acta de ZonaOK (`zonaok-acta-fitxa.js`) utilitza dues fonts complementàries:

1. `imports/jugadors-master.json.gz`: participacions i estadístiques dels jugadors.
2. **`imports/jugadors-maintenance-state.json`**: detalls de la fitxa oficial, amb la clau `leagueId|matchId`, dins de `matches[key].details`. Conserva l'esquema vigent: `source: "FECAPA"`, `header` (incloent `referee1`, `referee2`, `assistantReferee`, `timekeeper`, `rinkDelegate`, `federationDelegate`, `reportDelegate`), `staff.home` i `staff.away` (llistes de rol i nom), `periods`, i les dades verificades de marcador i faltes. Integra els temps morts al JSON de lectura i a les estructures de producció compatibles; si la interfície no els representa, registra-ho en lloc de fingir que es mostren.

Desa també les dades completes al JSON diari d'importació. No és suficient guardar-les en aquest arxiu d'importació: s'han de fusionar al JSON de manteniment que consumeix la fitxa, amb identificació i marcador contrastats, sense esborrar detalls oficials previs ni modificar altres partits. Comprova que els camps d'arbitratge i el cos tècnic es mostren a ZonaOK, comparant una acta publicada amb la corresponent acta oficial. Si no es pot verificar el desplegament o falta algun apartat, deixa constància de l'estat pendent.

**No marquis una acta com a completa fins que s'hagin validat tant la captura de les taules com la fusió als dos fitxers de producció.** La importació del 19–20/12 va confirmar la necessitat d'aquesta comprovació: la lectura de jugadors va funcionar, però faltaven dades d'arbitratge i cos tècnic a la fitxa de ZonaOK.

## Incidències — obligatori

1. Obre la fitxa oficial del partit Nacional Catalana masculina o femenina.
2. Llegeix exclusivament el bloc oficial **Incidències / Play by play** (`#sidgad-ficha-incidencias`, llistat `#sidgad-incidents-list`). Si és una pestanya visible, selecciona-la; si el mateix bloc oficial de jugades apareix visible al costat del resum, llegeix directament les seves files, no la taula estadística del resum.
3. Extreu cada jugada visible: període, rellotge, tipus, equip, jugador, marcador parcial, targeta, falta, penal, falta directa i temps mort, segons el que publiqui FECAPA. Distingeix una falta d'equip d'un llançament de penal a partir del tipus de jugada mostrat, no només de la traducció del text.
4. Contrasta els gols i les faltes totals amb el marcador i els comptadors oficials. No dedueixis incidències que no apareguin. Conserva els identificadors d'esdeveniment estables i les dades anteriors verificades; no dupliquis jugades ni esborris incidències per una lectura buida.
5. No importis incidències d'altres competicions HC.

## Validació, arxiu i publicació

- Desa primer un JSON de la lectura dels dies seleccionats, amb identificadors de partit, data, font i estat de verificació. Mantén les lectures anteriors vàlides; registra els partits pendents i els errors d'identitat o de quadratura.
- Integra actes als JSON d'importació `imports/hc-actes-agenda-AAAA-MM-DD.json` i, per a estadístiques de jugadors, a `imports/jugadors-master.json.gz`, a partir de l'acta oficial. No alteris jugadors ni equips si la identitat no es pot confirmar.
- Integra incidències al JSON d'importació del període i a `zonaok-live-incidents.json`, respectant el seu esquema i l'historial.
- Abans de fer commit, valida la fusió i comprova que no es perdin altres partits, dies o competicions. Verifica després els fitxers a GitHub i, quan sigui possible, a ZonaOK publicada. No declaris la publicació web verificada si no ho has comprovat.
- Registra les xifres de partits seleccionats, verificats, pendents, incidències i actualitzacions de jugadors. Una lectura parcial no equival a una acta completa.

## Referència de la lectura validada

- Actes del 19 i 20 de desembre de 2026: 578 actes oficials de 582 partits, [commit de correcció](https://github.com/carlesjfontanillas-beep/ZonaOK/commit/f355dbfa350e9fa1d27f7af526277f6932d03788).
- Incidències: 14 partits de Nacional Catalana, 517 incidències, [commit de lectura](https://github.com/carlesjfontanillas-beep/ZonaOK/commit/ad54b749351a9cade04edcd374fda89af4bd54ac). Algunes lectures anteriors es van conservar; hi havia un gol sense incidència recuperada.
- [Exemple d'acta oficial contrastada Caldes–Barça, 20/12/2026](https://www.hoqueipatins.fecapa.cat/?liga=4774&partido=146421): cal obrir Acta de partit. Resultat 5–1, faltes 15–17.

Aquest document estableix el mètode; no implica que els workflows existents hagin estat modificats o que ja el compleixin. Qualsevol adaptació dels automatismes ha de respectar aquest protocol.
