# Còpia privada dels amistosos i entrenaments

No es publiquen dades en clar ni identificadors d'esdeveniments al repositori públic. Els fitxers xifrats es desen a carlesjfontanillas-beep/ZonaOK-Dades (privat), sota private-event-backups/v1/<hash-dispositiu>/{friendlies,trainings}.json. El secret aleatori d'instal·lació de 256 bits no surt del navegador; es deriva una clau AES-GCM i un valor d'accés independent. El Worker no té la clau de desxifratge.

## Activació abans de desplegar l'aplicació
1. Crear un token GitHub de permisos granulars restringit **només** al repositori privat carlesjfontanillas-beep/ZonaOK-Dades (Contents read/write). No escriure el token en codi, JSON, fitxers o xat.
2. Configurar-lo com a secret PRIVATE_BACKUP_GITHUB_TOKEN de la producció del Worker existent zonaok-trainings. No tocar TRAINING_PUBLISH_KEY ni el binding TRAININGS.
3. Aplicar una regla de limitació de peticions al nou prefix /v1/private-backups/ per evitar abusos de l'alta de dispositius anònims (la ruta pública de lectura/escriptura de les dades federatives no canvia). No registrar capçalera Authorization ni cos de peticions.
4. Desplegar worker.mjs i comprovar OPTIONS, 401 sense clau, 404 per una clau nova, còpia/restauració amb un dispositiu de proves, i aïllament entre dues claus. Després integrar el PR i verificar que GitHub Pages serveix el nou script.
5. Les còpies s'inicien amb els registres locals existents; si el servidor falla es manté el local i es torna a intentar quan es recupera la connexió o es reobre la pàgina. Es conserva una còpia de la clau a IndexedDB i localStorage. Si s'esborren tots dos, no es poden recuperar còpies anteriors sense la clau original. Dispositius, perfils de navegador o orígens diferents són instal·lacions diferents.
6. Cada fitxer és una instantània xifrada; l'historial Git pot conservar instantànies antigues, també xifrades. Les còpies excessivament grans (700 kB de text xifrat) es deixen pendents, sense perdre el local.

Proves: node --test tests/test_private_event_backups.cjs tests/test_amistosos_privats.cjs.