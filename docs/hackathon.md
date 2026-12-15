# Safad en AWS

La demo pública corre en AWS Amplify (ver «Vista previa de Amplify Gen 3»). En local, el mismo
flujo funciona con el servidor de desarrollo de Vite llamando a Amazon Bedrock.

## Prueba local

Usa Node 22.12 o posterior. Ejecuta `npm ci` y `npm run dev -- --port 3042 --strictPort` para probar la app con un origen distinto al de Safad.exe. Usa un perfil de navegador de prueba y parciales ficticios.

Para probar la demo sin conexión, ejecuta npm run build y luego node scripts/build_neural.mjs. Abre dist/Safad-Neural.html. El mapa es un ejemplo fijo de cálculo. La sesión se descarta al cerrar la vista y el progreso del parcial queda intacto.

Para habilitar el prototipo en PowerShell, con un perfil de AWS autorizado para Bedrock en el servidor local, inicia Vite así en una terminal nueva.

```powershell
$env:VITE_NEURAL = '1'
$env:SAFAD_BEDROCK = '1'
npm run dev -- --port 3042 --strictPort
```

Abre un parcial, entra en Temario y elige un tema. Generar mapa con IA envía su título a Qwen3 Next 80B A3B en Bedrock bajo demanda. El servidor usa us-east-2 (Ohio) y fija el modelo qwen.qwen3-next-80b-a3b con un máximo de 2400 tokens de salida. La antigua variable SAFAD_MODEL_ID se ignora. Verifica la cobertura de tus créditos antes de habilitarlo. Cada generación puede producir cargos. La corrección y la recomendación se calculan en el navegador. Cierra la terminal para volver al modo normal.

Para verificar sin inferencia ejecuta `node scripts/verify_review.mjs`. La prueba simula el cliente y comprueba el contenido enviado, el rechazo de otros orígenes, los límites de entrada y las respuestas incompletas.

## Vista previa de Amplify Gen 3

- [Safad](https://preview-i5ux--safad-hackathon.amplify.app/) y [acceso directo a Neural](https://preview-i5ux--safad-hackathon.amplify.app/Safad-Neural.html).
- App safad-hackathon en us-east-2. Solo preview tiene la integración neural para el ARN regional de Qwen3 Next 80B A3B. El despliegue empaqueta archivos estáticos y un servidor Node.js 24 para /api.
- Para generar un mapa abre Neural, escribe un tema y pega la clave de acceso a la generación. No compartas esa clave junto con el enlace. El ejemplo de cálculo sigue abierto sin clave. La clave es compartida, no identifica usuarios ni establece una cuota de gasto.
- Esa clave se guarda como secreto del entorno preview (`SAFAD_ACCESS_KEY`); nunca va en el código ni en el repositorio. Si se comparte por error, genera una nueva, actualiza el secreto y vuelve a desplegar.
- La demo no incluye configuración de Spotify ni importa datos del sitio de Netlify. El paquete sin servidor de IA es solo el ejemplo estático de cálculo.

### Comprobación y publicación

Usa PowerShell con tu propio perfil de AWS tras verificar la cuenta y la región. Ejecuta las líneas en orden y detente si falla una comprobación.

```powershell
$env:AWS_PROFILE = '<tu-perfil-de-aws>'
$env:AWS_REGION = 'us-east-2'
npm test
node scripts/verify_review.mjs
npm run build:amplify
aws amplifygen3 deploy --env preview --app safad-hackathon --region us-east-2
```
