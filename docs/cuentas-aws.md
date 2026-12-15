# Cuentas de Safad en preview

En la [aplicación](https://preview-i5ux--safad-hackathon.amplify.app/), elige Crear cuenta, introduce tu nombre, correo y contraseña y confirma el código de Cognito. Inicia sesión con el mismo correo. Para trasladar los datos que ya están en el navegador, marca la casilla al entrar por primera vez desde ese navegador. La copia de invitado sigue siendo accesible al cerrar sesión.

El avatar abre Mi perfil. Puedes cambiar tu nombre, consultar el último guardado, solicitar sincronización o cerrar sesión. La sesión se guarda en la pestaña. Al recargar se necesita conexión para validar el acceso. Solo una pestaña por cuenta en navegadores con Web Locks. Al salir, los datos siguen almacenados en IndexedDB en una base por cuenta. Evita usar dispositivos compartidos para datos privados.

## Sincronización

Safad guarda materias, exámenes, temarios, datos académicos de Neural, configuración e historial de Pomodoro en una copia comprimida de hasta 3 MiB por cuenta. El temporizador activo, los puntos de restauración, archivos originales y preferencias del dispositivo quedan fuera. El código de acceso a la generación con IA sigue siendo independiente.

Después de guardar cambios locales, el navegador espera unos dos segundos. Consulta la versión de AWS al recuperar el foco, al reconectar y cada 20 segundos en primer plano. Antes de cerrar la pestaña, comprueba que el perfil muestre Sincronizado. Al recibir una copia actualizada, Safad crea un punto de restauración si corresponde y recarga la página. Espera si hay un diálogo abierto, un campo en uso o el temporizador está corriendo. Si las dos copias cambiaron, exporta primero una copia local y selecciona en Mi perfil cuál conservar. No hay combinación por registro.

## Mantenimiento

La pila safad-preview-cloud en us-east-2 se genera con `node cloud/stack.mjs`. El cliente usa los identificadores públicos de esa pila en src/components/cloudApi.mjs. El autorizador de API Gateway valida el token de acceso. La función Lambda toma la identidad del token y guarda en S3 bajo el identificador del usuario. DynamoDB controla el cambio de versión por escritura condicional. Se conserva una copia actual en la nube.

Pruebas locales con `npm test`, `npm run test:neural` y `npm run build:amplify`. Las pruebas de integración contra la pila real se ejecutan manualmente con un taller de AWS propio (crean una cuenta efímera y generan actividad en AWS); los envíos de verificación dependen de la cuota de correo de Cognito. Esos scripts de operación no se publican en este repositorio.

## Tutor IA y progreso

En Cuentas atrás o Neural abre Tutor IA · Mi progreso con la sesión iniciada. La comparativa usa sesiones de Flow completadas, desde hace seis días hasta hoy y los siete días previos, en hora local. No compara usuarios. Un bloque sin objetivo aparece en Sin materia. Los ejercicios y el repaso se habilitan si la agenda de los próximos siete días contiene un tema.

Las recomendaciones locales usan la agenda y el historial. Los tres modos de IA comparten 50 solicitudes por cuenta y día UTC. Cada intento válido se cuenta antes de llamar a Bedrock, incluso si el modelo falla. No se envían archivos, correo ni notas libres de Flow. Las respuestas se muestran en la vista actual. El límite se renueva a las 19:00 de Bogotá.
