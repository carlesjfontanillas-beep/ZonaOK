# Còpia privada dels amistosos i entrenaments

No es publiquen dades en clar ni identificadors d'esdeveniments al repositori públic. Els fitxers xifrats es desen a carlesjfontanillas-beep/ZonaOK-Dades (privat), sota private-event-backups/v1/<hash-dispositiu>/{friendlies,trainings}.json. El secret aleatori d'instal·lació de 256 bits no surt del navegador; es deriva una clau AES-GCM i un valor d'accés independent. El Worker no té la clau de desxifratge.

## Activació abans de desplegar l'aplicació
1. Crear un token GitHub de permisos granulars restringit **només** al repositori privat carlesjfontanillas-beep/ZonaOK-Dades (Contents read/write). No escriure el token en codi, JSON, fitxers o xat.
2. Configurar-lo com a secret PRIVATE_BACKUP_GITHUB_TOKEN de la producció del Worker existent zonaok-trainings. No tocar TRAINING_PUBLISH_KEY ni el binding TRAININGS.
3. El Worker aplica límits de peticions amb comptadors temporals atomics al binding D1 TRAININGS: 30/minut/IP, 120/minut globals, 1.500/dia globals. No registra la capçalera Authorization ni el cos de peticions. Els comptadors no contenen dades d'esdeveniments.
4. Desplegar worker.mjs i comprovar OPTIONS, 401 sense clau, 404 per una clau nova, còpia/restauració amb un dispositiu de proves, i aïllament entre dues claus. Després integrar el PR i verificar que GitHub Pages serveix el nou script.
5. Les còpies s'inicien amb els registres locals existents; si el servidor falla es manté el local i es torna a intentar quan es recupera la connexió o es reobre la pàgina. Es conserva una còpia de la clau a IndexedDB i localStorage. Si s'esborren tots dos, no es poden recuperar còpies anteriors sense la clau original. Dispositius, perfils de navegador o orígens diferents són instal·lacions diferents.
6. Cada fitxer és una instantània xifrada; l'historial Git pot conservar instantànies antigues, també xifrades. Les còpies excessivament grans (700 kB de text xifrat) es deixen pendents, sense perdre el local.

Proves: node --test tests/test_private_event_backups.cjs tests/test_amistosos_privats.cjs.

Verificació del 18/12/2026: Worker en producció; GET inicial 404, POST 200, recuperació i desxifratge correctes, 404 amb una altra clau de dispositiu per als dos tipus de còpia (amistosos i entrenaments). Les dues còpies de proves només contenen llistes buides xifrades. Token configurat amb caducitat el 18/03/2027.
