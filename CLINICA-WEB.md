# Mimuko para clínicas

La web se compila por separado de Android. Usa Node 24, ejecuta `npm ci` y luego `npm run build:clinic`. Sirve `dist/clinica` por HTTPS en un origen dedicado. Si se generan las dos aplicaciones en el mismo directorio, compila primero Android porque su build limpia dist. Para desarrollo usa `npm run dev:clinic` y abre /clinica.html o /administrador.html.

## Alta desde el ordenador

El profesional puede crear la cuenta en https://mimukoapp.github.io/, verificar su correo y completar el perfil con nombre, clínica y alias. No necesita instalar la app. Si ya tiene un perfil profesional, basta con iniciar sesión. La entrada de administración es https://mimukoapp.github.io/admin.html.

Nuevo paciente crea una ficha privada con agenda propia. Una invitación MC1 abre una ficha compartida con sincronización de citas para el dueño. Las fichas privadas y las compartidas son independientes. No se transfieren citas entre ellas. La opción de importar un directorio MP1 desde Android es adicional.

El archivo de cada cuenta usa un espacio cifrado sin invitaciones de grupo. La clave aleatoria de 256 bits se protege con una clave derivada de la contraseña mediante PBKDF2-SHA256. Guarda la clave de recuperación desde los ajustes en un gestor de contraseñas. Si restableces la contraseña, necesitarás esa clave para volver a abrir tus datos. La sesión se cierra tras 15 minutos de inactividad. Al salir se borra la clave de la pestaña. Las invitaciones y los directorios permanecen cifrados en el archivo. El acceso a cada ficha compartida se vuelve a comprobar al consultarla.

La agenda de la web y la del dueño consultan los cambios cada 30 segundos mientras están abiertas. Las reservas se guardan como seguimientos sin visita mediante booking. Actualiza la app antes de activar la web para evitar que las versiones antiguas registren además una visita en el momento de la reserva. Se requiere conexión. Antes de ampliar el piloto, mide las lecturas de Firestore en función del número de pacientes y consultas.

## Administración y publicación

La configuración separada hosting.clinic.json define / y /admin. Comprueba el destino de Hosting antes de desplegar para no sustituir otro sitio. Despliega la función mimukoAccountCounts del directorio firebase/functions en europe-west1. Concede el atributo personalizado mimukoAdmin únicamente a un UID verificado del titular mediante Firebase Admin SDK en un entorno de confianza, conservando el resto de atributos. No existe una cuenta administrativa predeterminada. Se comprueba tanto el token como el rol vigente. El detalle por categoría devuelve una referencia seudónima, fechas de alta y último inicio de sesión y estado de cuenta en páginas de hasta 100 registros. Solo con identity=true y permiso administrativo vigente se incluyen nombre, correo, alias y clínica disponibles en cuentas no anónimas. No se devuelven historiales clínicos. Los recuentos de Firebase Auth no miden instalaciones ni personas únicas.

## Pruebas

Ejecuta `npm test` y `node --test firebase/functions/*.test.js`. Para la integración instala las dependencias de firebase/test y firebase/functions. Como en el flujo firebase.yml, instala firebase-admin@14.6.0 en un directorio temporal indicado por MIMUKO_TEST_ADMIN_DIR. CHROME_PATH debe apuntar a Chromium o Chrome. Desde la raíz ejecuta en emuladores vacíos

```sh
firebase/test/node_modules/.bin/firebase emulators:exec --project demo-petlog --config firebase/firebase.json --only firestore,auth "node firebase/test/clinic-fixtures.mjs && GCLOUD_PROJECT=demo-petlog node --test firebase/functions/metrics.integration.mjs && MIMUKO_CLINIC_FIXTURES=1 npx vitest run tests/clinical-emulator.test.ts && node tests/web-clinic.mjs"
```

## Piloto profesional

En Android, abre Mimuko Profesional y elige «Abrir clínica en la nube». Inicia sesión con la misma cuenta que en el ordenador. Esta vista usa el archivo cifrado y necesita conexión. Conserva la clave de recuperación. Las fichas locales de Android siguen en el dispositivo y no se suben al iniciar sesión.

Desde una ficha privada se puede relacionar una ficha autorizada por su dueño. Verifica los datos de ambos pacientes. La relación agrupa la lista y permite cambiar entre los dos expedientes. Para que el propietario vea la cita hay que guardarla en la parte compartida. Separar las fichas conserva ambas. Revocar el permiso retira el acceso al contenido compartido.

En una consulta puedes dictar si hay reconocimiento de voz en el dispositivo. Las plantillas y la separación por encabezados funcionan sin IA. Si el navegador ya tiene un modelo local disponible, permite clasificar frases y revisar el resultado. No hay envío a un modelo externo. El motor de dictado del dispositivo puede requerir conexión. Comprueba el borrador antes de guardar. Para firmar un informe, guarda primero la consulta y vuelve a abrirla. Los documentos firmados se exportan como PDF y no se archivan automáticamente. La firma manuscrita es una imagen.

En Gestión, las tareas, esperas, ingresos, existencias por lote, presupuestos y movimientos de caja se guardan en un documento separado cifrado por cuenta, con control de versión. Actualiza antes de trabajar en otro dispositivo. Para el piloto el límite es de 1 000 000 caracteres de texto cifrado por cuenta para este módulo. Antes de ampliar el piloto divide el archivo por periodos y añade cierres y rectificaciones de caja. El registro económico es interno y no emite facturas.

Equipo requiere desplegar las reglas de Firestore de esta versión. Usa el identificador de cuenta mostrado dentro de Equipo. Lectura permite consultar horarios. Gestión de agenda permite reservar y liberar salas. Solo el responsable concede y retira permisos. El equipo comparte identificadores, horas y números de sala. Las reservas son de 30 minutos y se gestionan por separado de las citas clínicas. El personal no obtiene acceso a fichas, tareas privadas ni datos financieros. Validar permisos primero en un proyecto de prueba.

La configuración de WhatsApp Business sigue requiriendo un número autorizado y una plantilla aprobada. Verifica con una clínica de prueba la recepción, reprogramación y cancelación de avisos antes de habilitarlos para clientes.

## Piloto de comunicación PRESVET

La web y «Abrir clínica en la nube» de Android incluyen la pestaña PRESVET. Desde Pacientes también se puede abrir «Comunicaciones PRESVET» con el paciente seleccionado. Este piloto prepara altas de antibióticos para animales de compañía en la modalidad de otras formas farmacéuticas. No expide recetas ni transmite al Ministerio.

1. Selecciona la ficha y crea una comunicación. Verifica los datos del prescriptor, el código de especie y el medicamento. La consulta opcional a CIMAVet envía únicamente el código nacional. Si falla, consulta el catálogo oficial y completa los campos manualmente.
2. Guarda el borrador o confirma los datos para prepararlo. Los registros y los índices de duplicados están cifrados por cuenta. Cuando la dispensación sea de botiquín se permite omitir el número de receta y se exceptúa el control de duplicados. La antigüedad mostrada se cuenta desde la fecha de prescripción. El color de aviso desde el día 12 es un recordatorio interno.
3. Selecciona comunicaciones pendientes de un mismo prescriptor y tipo. Elige la plantilla vacía de alta XLSX obtenida del portal. Comprueba el resultado antes de subirlo. No uses plantillas de producción, modificación o premezclas. La exportación conserva el estado pendiente. Protege el fichero descargado porque contiene datos identificativos del prescriptor y no está cifrado.
4. Si corresponde PRESVET, sube el Excel en su portal indicando el tipo correcto. Para los sistemas autonómicos comprueba el procedimiento propio. Registra el número de trabajo en Mimuko y, tras verificar cada registro, anota su resultado. Si se rechaza, registra el motivo y vuelve al borrador para corregirlo. Un resultado introducido manualmente no es un justificante oficial.

### Pendiente de validación externa

Verificar con plantilla original y entorno autorizado, contrastar códigos del catálogo y probar el flujo del dispositivo físico. Para automatizar la comunicación se necesita la especificación vigente de animales de compañía y el acceso de integración. No reutilizar el campo Explotacion de las especificaciones de ganadería. No guardar contraseñas ni tokens del portal en el cliente ni en el repositorio.

- [Información, manuales y canales autonómicos del MAPA](https://www.mapa.gob.es/es/ganaderia/temas/sanidad-animal-higiene-ganadera/higiene-de-la-produccion-primaria-ganadera/medicamentos-veterinarios/presvet)
- [Manual veterinario, apartados de registro mediante archivo](https://www.mapa.gob.es/dam/mapa/contenido/ganaderia/temas/sanidad-animal-e-higiene-ganadera/higiene-ganadera/presvet/mu-veterinario_mar2025_1109.pdf)
- [Real Decreto 666/2023, art. 39 y anexo IV](https://www.boe.es/eli/es/rd/2023/07/18/666/con)

## Equipos profesionales

Antes de publicar los clientes, desplegar desde la raíz con `firebase deploy --config firebase/firebase.json --only functions:clinicTeam` en el proyecto de Mimuko. Con credenciales administrativas del mismo proyecto ejecutar `node firebase/functions/index-teams.mjs` una vez para indexar los miembros antiguos. Se puede repetir. El índice solo sirve para localizar equipos. El acceso sigue dependiendo del documento de miembro y de la cuenta profesional verificada. Las reservas existentes conservan sus rutas.

La web y Android comparten la agenda de salas. El equipo propio usa el nombre de la clínica hasta que el responsable lo personaliza. Cada invitación aparece en la cuenta destinataria y dura 24 horas. Crear otra para el mismo correo y equipo reemplaza la anterior. El correo y WhatsApp se abren para que el responsable confirme el envío. El enlace y el QR abren la web. En Android se puede aceptar desde Agenda del equipo sin escanear ni copiar nada. Para limpiar registros caducados se puede activar TTL sobre el campo expires de clinicTeamInvites.

Para verificar la función con el emulador local de Firestore en 127.0.0.1:8080, ejecutar `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --test firebase/functions/teams.integration.mjs`.

## Sincronización de pacientes en Android

Al entrar desde Acceso profesional, Android abre el archivo cifrado de esa misma cuenta. Una sesión de Firebase restaurada puede no tener la clave del archivo. En ese caso, usa «Desbloquear y sincronizar» en Pacientes. Si la contraseña cambió, se necesita la clave de recuperación de la web. El teléfono no guarda la contraseña.

Con Pacientes abierto, la app comprueba los cambios cada 30 segundos, al recuperar la conexión y al volver al primer plano. Tras guardar en el móvil, programa el envío en aproximadamente un segundo. «Sincronizar ahora» fuerza una lectura completa. Las fichas descargadas permanecen en la base local de la aplicación para trabajar sin conexión. Cerrar sesión oculta las fichas de esa cuenta y limpia la clave de sesión. El borrado local no se ofrece para fichas de la clínica. Para exportarlas, usa la selección de pacientes y la exportación cifrada profesional.

Las altas nuevas con cuenta se asignan a ese profesional. Las fichas locales anteriores y las copias importadas carecen de identidad verificable. Para incorporarlas, pulsa «Seleccionar fichas», marca solo copias locales de esa clínica, pulsa «Sincronizar seleccionadas» y comprueba la cuenta. Las compartidas conservan sus propios permisos. No se emparejan por nombre, raza o teléfono. Dos altas independientes del mismo animal pueden requerir revisión.

Se conserva el identificador de paciente y de cada consulta. Cada escritura comprueba la revisión cifrada de Firestore en una transacción. Si ambos dispositivos cambian la misma consulta o la misma ficha, el aviso indica el paciente pendiente. Conserva una exportación antes de conciliar las dos versiones. No se impone la hora de un dispositivo sobre la del otro. Un archivo demasiado grande permanece local y se indica en el estado. Actualiza también la web para que pueda recomponer historiales y fotografías grandes divididos en partes.

La prueba tests/clinic-phone.mjs utiliza dos contextos independientes de Chromium y los emuladores locales. Con las dependencias de las pruebas clínicas instaladas, ejecútala desde la raíz con los mismos valores de CHROME_PATH y MIMUKO_TEST_ADMIN_DIR y los emuladores vacíos.

```sh
firebase/test/node_modules/.bin/firebase emulators:exec --project demo-petlog --config firebase/firebase.json --only firestore,auth "node firebase/test/clinic-fixtures.mjs && node tests/clinic-phone.mjs"
```
