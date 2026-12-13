# Mimuko para clínicas

La web se compila por separado de Android. Usa Node 24, ejecuta `npm ci` y luego `npm run build:clinic`. Sirve `dist/clinica` por HTTPS en un origen dedicado. Si se generan las dos aplicaciones en el mismo directorio, compila primero Android porque su build limpia dist. Para desarrollo usa `npm run dev:clinic` y abre /clinica.html o /administrador.html.

## Alta desde el ordenador

El profesional puede crear la cuenta en https://mimukoapp.github.io/, verificar su correo y completar el perfil con nombre, clínica y alias. No necesita instalar la app. Si ya tiene un perfil profesional, basta con iniciar sesión. La entrada de administración es https://mimukoapp.github.io/admin.html.

Nuevo paciente crea una ficha privada con agenda propia. Una invitación MC1 abre una ficha compartida con sincronización de citas para el dueño. Las fichas privadas y las compartidas son independientes. No se transfieren citas entre ellas. La opción de importar un directorio MP1 desde Android es adicional.

El archivo de cada cuenta usa un espacio cifrado sin invitaciones de grupo. La clave aleatoria de 256 bits se protege con una clave derivada de la contraseña mediante PBKDF2-SHA256. Guarda la clave de recuperación desde los ajustes en un gestor de contraseñas. Si restableces la contraseña, necesitarás esa clave para volver a abrir tus datos. La sesión se cierra tras 15 minutos de inactividad. Al salir se borra la clave de la pestaña. Las invitaciones y los directorios permanecen cifrados en el archivo. El acceso a cada ficha compartida se vuelve a comprobar al consultarla.

La agenda de la web y la del dueño consultan los cambios cada 30 segundos mientras están abiertas. Las reservas se guardan como seguimientos sin visita mediante booking. Actualiza la app antes de activar la web para evitar que las versiones antiguas registren además una visita en el momento de la reserva. Se requiere conexión. Antes de ampliar el piloto, mide las lecturas de Firestore en función del número de pacientes y consultas.

## Administración y publicación

La configuración separada firebase/hosting.clinic.json define / y /admin. Comprueba el destino de Hosting antes de desplegar para no sustituir otro sitio. Despliega la función mimukoAccountCounts del directorio firebase/functions en europe-west1. Concede el atributo personalizado mimukoAdmin únicamente a un UID verificado del titular mediante Firebase Admin SDK en un entorno de confianza, conservando el resto de atributos. No existe una cuenta administrativa predeterminada. Se comprueba tanto el token como el rol vigente. No se devuelven correos, nombres ni historiales. Los recuentos de Firebase Auth no miden instalaciones ni personas únicas.

## Pruebas

Ejecuta `npm test` y `node --test firebase/functions/*.test.js`. Para la integración instala las dependencias de firebase/test y firebase/functions. Como en el flujo firebase.yml, instala firebase-admin@14.6.0 en un directorio temporal indicado por MIMUKO_TEST_ADMIN_DIR. CHROME_BIN debe apuntar a Chromium o Chrome. Desde la raíz ejecuta en emuladores vacíos

```sh
firebase/test/node_modules/.bin/firebase emulators:exec --project demo-petlog --config firebase/firebase.json --only firestore,auth "node firebase/test/clinic-fixtures.mjs && GCLOUD_PROJECT=demo-petlog node --test firebase/functions/metrics.integration.mjs && MIMUKO_CLINIC_FIXTURES=1 npx vitest run tests/clinical-emulator.test.ts && node tests/web-clinic.mjs"
```
