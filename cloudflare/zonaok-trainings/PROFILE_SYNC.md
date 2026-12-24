# Perfil privat multidispositiu de ZonaOK
- Opcional; l'usuari crea el perfil a Preferències > Perfil i dispositius. Cap migració automàtica.
- Invitació temporal copiable (cinc minuts, un sol ús); la clau de recuperació s'ha de guardar fora de l'aplicació. No hi ha QR ni compte nou.
- Xifratge AES-GCM al client, claus de dispositiu RSA-OAEP i verificadors separats dels secrets de xifratge. Revocant un dispositiu es rota la clau i es conserva la còpia local que ja tenia.
- Sincronitza favorits, colors, ordre, jugadors, planning (no geoKey), notes i events privats/invitacions. Les fotos locals i credencials de publicació, backups originals, permisos i subscripcions push no es sincronitzen. Els conflictes es resolen explícitament i les eliminacions confirmades són tombstones.
- La sincronització funciona amb l'aplicació oberta (inici, focus, cada 90 s o manualment); no en segon pla amb l'aplicació tancada.
- El Worker existent `zonaok-trainings` té una ruta addicional `/v1/profile-sync`, flag `PROFILE_SYNC_ENABLED=yes`. Si està absent, es manté el sistema anterior sense crear perfils. Les taules D1 noves `private_profiles_v1` i `private_profile_quota_v1` són independents de les altres. No es modifica el token de backup ni el binding TRAININGS.
- Proves locals: `node tests/test_profile_sync.mjs` (Node amb SQLite). La prova remota és opt-in amb perfils sintètics exclusivament; els IDs exactes es mostren per poder eliminar només els registres de prova. No executis mai la prova amb dades reals.
