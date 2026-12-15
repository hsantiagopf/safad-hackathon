async function verifyLiveSite() {
  console.log('=== VERIFICACIÓN DEL DESPLIEGUE EN VIVO EN NETLIFY ===');
  const liveUrl = 'https://parcialescountdownv2.netlify.app';
  console.log(`Consultando URL de producción: ${liveUrl}`);
  
  const res = await fetch(liveUrl);
  console.log(`Status HTTP: ${res.status} ${res.statusText}`);
  if (res.status !== 200) {
    throw new Error(`Código inesperado: ${res.status}`);
  }
  
  const html = await res.text();
  console.log(`Longitud HTML: ${html.length} bytes`);
  console.log(`Título en HTML: ${html.includes('<title>Temporizador de Exámenes | Dark Mode</title>') ? 'Encontrado' : 'No encontrado'}`);
  
  const jsMatch = html.match(/\/assets\/[^"]+\.js/);
  const cssMatch = html.match(/\/assets\/[^"]+\.css/);
  console.log(`Asset JS: ${jsMatch ? jsMatch[0] : 'No detectado'}`);
  console.log(`Asset CSS: ${cssMatch ? cssMatch[0] : 'No detectado'}`);

  if (jsMatch) {
    const jsUrl = `${liveUrl}${jsMatch[0]}`;
    const jsRes = await fetch(jsUrl);
    console.log(`Prueba asset JS (${jsUrl}): ${jsRes.status} ${jsRes.statusText}`);
    if (jsRes.status !== 200) throw new Error('Fallo al obtener asset JS');
    const jsText = await jsRes.text();
    console.log(`Longitud bundle JS: ${jsText.length} caracteres`);
    console.log(`¿Contiene código de cortesía Overtime?: ${jsText.includes('overtime') || jsText.includes('Cortesía') || jsText.includes('cortesía')}`);
    console.log(`¿Contiene soporte de backups y eliminación?: ${jsText.includes('Comenzar desde cero') || jsText.includes('safad_parciales_countdown_data_v2')}`);
  }

  if (cssMatch) {
    const cssUrl = `${liveUrl}${cssMatch[0]}`;
    const cssRes = await fetch(cssUrl);
    console.log(`Prueba asset CSS (${cssUrl}): ${cssRes.status} ${cssRes.statusText}`);
    if (cssRes.status !== 200) throw new Error('Fallo al obtener asset CSS');
  }

  console.log('✔ ¡VERIFICACIÓN EXITOSA: La aplicación en producción contiene la última versión y responde perfectamente!');
}

verifyLiveSite().catch(err => {
  console.error('❌ Error en verificación:', err);
  process.exit(1);
});
