# Recordatorios de WhatsApp Business

La aplicación usa el flujo de Meta Embedded Signup para conectar el número de WhatsApp Business del profesional. El navegador recibe un enlace de un solo uso, válido durante diez minutos. El token de Meta se guarda en una colección exclusiva del servidor. Cada cita requiere autorización del dueño y un teléfono de destino. Solo se envía la fecha y la hora opcional de la próxima cita.

## Configuración de producción

En la aplicación empresarial de Meta configura Facebook Login for Business y Embedded Signup para coexistencia con la aplicación de WhatsApp Business. Autoriza el dominio HTTPS de la función de alta en los dominios de la aplicación y del SDK JavaScript. Habilita los permisos de producción de mensajería y administración de WhatsApp. Cada clínica necesita un número elegible con facturación. Al conectar el número, Mimuko busca la plantilla de utilidad en esa cuenta y la presenta a aprobación si falta. El estado se actualiza al volver a la sección profesional.

Configura las variables de las funciones en Firebase:

- META_APP_ID y META_CONFIG_ID son los identificadores públicos de la aplicación y la configuración de Embedded Signup.
- META_GRAPH_VERSION selecciona la versión de Graph API. El valor predeterminado es v24.0.
- WHATSAPP_SIGNUP_URL es la URL HTTPS pública de clinicWhatsAppSignup.
- WHATSAPP_TEMPLATE y WHATSAPP_TEMPLATE_LANG identifican una plantilla con un parámetro de cuerpo. Los valores predeterminados son mimuko_recordatorio_cita y es. Texto propuesto para aprobar en Meta: «Te recordamos tu cita en nuestra clínica el {{1}}. Si necesitas cambiarla, responde a este mensaje.»
- META_APP_SECRET debe instalarse en Secret Manager con firebase functions:secrets:set META_APP_SECRET.

Desde firebase/functions ejecuta npm ci y node --test reminders.test.js. Desde firebase despliega las funciones con firebase deploy --only functions --project petloj-72431. Requiere facturación de Cloud Functions y Cloud Scheduler. Configura TTL sobre expires en clinicWhatsAppTickets para limpiar enlaces caducados.

## Funcionamiento

Los avisos se programan a las 10:00 en la zona del móvil que registra la cita, con cinco días y con un día de antelación. El proceso comprueba los avisos cada cinco minutos y descarta horarios ya pasados al programar. Cambiar la fecha reemplaza los trabajos. Quitar la fecha o el consentimiento los cancela. Para las fichas compartidas el servidor comprueba el permiso y la versión cifrada de la consulta antes de enviar. Tras desconectar o reconectar la clínica, los avisos del enlace anterior dejan de ser válidos.

La app conserva las actualizaciones pendientes cuando falla la conexión y las reintenta al abrir la sección profesional. Los cambios locales pendientes llegan al servidor cuando se recupera la conexión. Un fallo de red tras intentar entregar un mensaje a Meta queda registrado como resultado desconocido y no provoca un segundo envío automático.
