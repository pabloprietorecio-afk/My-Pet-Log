# Recordatorios de WhatsApp Business

La aplicación usa el flujo de Meta Embedded Signup para conectar el número de WhatsApp Business del profesional. El navegador recibe un enlace de un solo uso, válido durante diez minutos. El token de Meta se guarda en una colección exclusiva del servidor. Cada cita requiere autorización del dueño y un teléfono de destino. Solo se envía la fecha y la hora opcional de la próxima cita.

## Configuración de producción

En la aplicación empresarial de Meta configura Facebook Login for Business y Embedded Signup para coexistencia con la aplicación de WhatsApp Business. Autoriza el dominio HTTPS de la función de alta en los dominios de la aplicación y del SDK JavaScript. Habilita los permisos de producción de mensajería y administración de WhatsApp. Cada clínica necesita un número elegible con facturación. Al conectar el número, Mimuko busca la plantilla de utilidad en esa cuenta y la presenta a aprobación si falta. El estado se actualiza al volver a la sección profesional.

Configura las variables de las funciones en Firebase:

- META_APP_ID y META_CONFIG_ID son los identificadores públicos de la aplicación y la configuración de Embedded Signup.
- META_GRAPH_VERSION selecciona la versión de Graph API. El valor predeterminado es v24.0.
- WHATSAPP_SIGNUP_URL es la URL HTTPS pública de clinicWhatsAppSignup.
- WHATSAPP_TEMPLATE y WHATSAPP_TEMPLATE_LANG identifican una plantilla con un parámetro de cuerpo. Los valores predeterminados son mimuko_recordatorio_cita y es. Texto propuesto para aprobar en Meta: «Te recordamos tu cita en nuestra clínica el {{1}}. Si necesitas cambiarla, responde a este mensaje.»
- META_APP_SECRET debe instalarse en Secret Manager con firebase functions:secrets:set META_APP_SECRET. De momento Meta no está dada de alta y el secreto no existe: clinicWhatsAppSignup no lo declara (declararlo impediría desplegar el resto de funciones) y responde «pendiente de configuración». Al dar de alta Meta, crear el secreto y volver a declararlo en esa función.

Desde firebase/functions ejecuta npm ci y node --test reminders.test.js. Desde firebase despliega las funciones con firebase deploy --only functions --project petloj-72431. Requiere facturación de Cloud Functions y Cloud Scheduler. Configura TTL sobre expires en clinicWhatsAppTickets para limpiar enlaces caducados.

## Funcionamiento

Los avisos se programan a las 10:00 en la zona del móvil que registra la cita, con cinco días y con un día de antelación. El proceso comprueba los avisos cada cinco minutos y descarta horarios ya pasados al programar. Cambiar la fecha reemplaza los trabajos. Quitar la fecha o el consentimiento los cancela. Para las fichas compartidas el servidor comprueba el permiso y la versión cifrada de la consulta antes de enviar. Tras desconectar o reconectar la clínica, los avisos del enlace anterior dejan de ser válidos.

La app conserva las actualizaciones pendientes cuando falla la conexión y las reintenta al abrir la sección profesional. Los cambios locales pendientes llegan al servidor cuando se recupera la conexión. Un fallo de red tras intentar entregar un mensaje a Meta queda registrado como resultado desconocido y no provoca un segundo envío automático.

## IA visual de pasaportes

La aplicación usa el lector local hasta que el usuario marca las páginas y autoriza el envío. El servicio acepta de una a cinco páginas JPEG y utiliza Claude Haiku 5.5. Configurar una clave exclusiva de Mimuko en la organización de Anthropic que paga A Chess Way para compartir créditos y separar los consumos. No copiar la clave del juego ni incluir claves en la app.

Desde la raíz del repositorio con Firebase CLI autenticada, configurar el secreto mediante la entrada interactiva y publicar únicamente estas funciones. La publicación del panel requiere la compilación de la clínica.

```sh
npm ci --prefix firebase/functions
cd firebase
firebase functions:secrets:set MIMUKO_ANTHROPIC_KEY --project petloj-72431
firebase deploy --only functions:mimukoPassportVision,functions:mimukoPassportUsage --project petloj-72431
cd ..
npm run build:clinic
firebase deploy --only hosting --config hosting.clinic.json --project petloj-72431
```

El panel privado muestra el mes UTC por cuenta. El límite inicial es de 20 USD por mes para todo Mimuko. Con 0 se bloquean nuevas solicitudes. Cada envío reserva 0,02 USD en Firestore antes de consultar al proveedor. Si se desconoce el resultado del envío, el coste estimado conserva la reserva completa. Si la función se interrumpe antes de liquidar, el importe queda reservado hasta fin del mes. Para cambiar el modelo, revisar también el precio y la reserva en vision.js. La facturación real se consulta en Claude Console. El límite no recarga créditos ni modifica el saldo, y no incluye costes de Firebase.

Los dueños disponen de tres análisis completados por identificador Firebase al mes. El identificador anónimo puede cambiar al reinstalar. Los profesionales necesitan su sesión verificada y perfil profesional y comparten el límite económico global. El acceso profesional durante las pruebas sigue sin cobros. La función de análisis guarda contadores, identificador y hora, sin guardar fotos o transcripciones. El usuario puede elegir conservar una copia local en su historial.

Las pruebas de integración usan Firestore emulado y una respuesta simulada del proveedor. Antes de publicar en tiendas, verificar el acceso con una página sintética y contrastar el consumo con Claude Console.

Para ofrecer Premium al agotar los tres análisis gratuitos, configura el total mensual de análisis por compra en el campo entero `passportVision/config.premiumMonthlyScans` (mayor que 3). La app muestra ese total antes de abrir Google Play. Activa el producto de pago único `petlog_premium` y configura la cuenta de servicio de la función con acceso a la consulta de compras de Mimuko mediante Google Play Android Developer API. El servidor comprueba el recibo y comparte la cuota adicional entre los dispositivos que restauren la misma compra.
