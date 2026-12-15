import { spawn } from 'child_process';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9445;

console.log('Iniciando Chrome headless para verificar controles interactivos de Etapa 2...');
const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  '--user-data-dir=' + process.env.TEMP + '\\chrome_etapa2_' + Date.now(),
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank'
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  await sleep(1500);

  const res = await fetch(`http://127.0.0.1:${port}/json`);
  const targets = await res.json();
  const pageTarget = targets.find(t => t.type === 'page');
  if (!pageTarget) throw new Error('No page target found');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  let msgId = 1;
  const pending = new Map();
  const errors = [];

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    }
    if (data.method === 'Runtime.exceptionThrown') {
      console.error('[BROWSER EXCEPTION]', data.params.exceptionDetails);
      errors.push(data.params.exceptionDetails);
    }
  };

  await new Promise((resolve) => ws.onopen = resolve);

  const send = (method, params = {}) => {
    const id = msgId++;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  };

  await send('Runtime.enable');
  await send('Page.enable');

  console.log('Navegando a http://localhost:3000/ ...');
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await sleep(2000);

  // 1. Probar PomodoroAlertToggle
  console.log('\n--- Test 1: Conmutar PomodoroAlertToggle ---');
  const alertToggleRes = await send('Runtime.evaluate', {
    expression: `(async () => {
      const btn = document.querySelector('button[aria-label*="mini-alerta"]');
      if (!btn) return { ok: false, error: 'PomodoroAlertToggle no encontrado' };
      const before = btn.getAttribute('aria-pressed');
      btn.click();
      await new Promise(r => setTimeout(r, 150));
      const after = btn.getAttribute('aria-pressed');
      return { ok: before !== after, before, after };
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  const toggleResult = alertToggleRes.result?.result?.value;
  console.log('PomodoroAlertToggle resultado:', toggleResult);
  if (!toggleResult?.ok) {
    throw new Error(`PomodoroAlertToggle falló: before=${toggleResult?.before}, after=${toggleResult?.after}`);
  }

  // 2. Probar FocusAudioControl abrir y reproducir
  console.log('\n--- Test 2: Abrir panel FocusAudioControl ---');
  const openAudioRes = await send('Runtime.evaluate', {
    expression: `(async () => {
      const btn = document.querySelector('button[title*="Paisajes sonoros"]');
      if (!btn) return { ok: false, error: 'FocusAudioControl botón no encontrado' };
      btn.click();
      await new Promise(r => setTimeout(r, 150));
      const expanded = btn.getAttribute('aria-expanded');
      const dialog = document.querySelector('[role="dialog"][aria-label*="ambientes acústicos"]');
      return { ok: expanded === 'true' && !!dialog, expanded, hasDialog: !!dialog };
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  const openAudioResult = openAudioRes.result?.result?.value;
  console.log('FocusAudioControl abierto:', openAudioResult);
  if (!openAudioResult?.ok) {
    throw new Error(`FocusAudioControl no abrió correctamente: ${JSON.stringify(openAudioResult)}`);
  }

  // 3. Probar seleccionar un preset en el diálogo
  console.log('\n--- Test 3: Seleccionar preset de sonido "Lluvia en Ventana" ---');
  const selectPresetRes = await send('Runtime.evaluate', {
    expression: `(async () => {
      const dialog = document.querySelector('[role="dialog"][aria-label*="ambientes acústicos"]');
      if (!dialog) return { ok: false, error: 'Diálogo de audio no encontrado' };
      const presets = Array.from(dialog.querySelectorAll('[role="button"]'));
      const rain = presets.find(p => p.innerText.includes('Lluvia'));
      if (!rain) return { ok: false, error: 'Preset Lluvia no encontrado' };
      rain.click();
      await new Promise(r => setTimeout(r, 150));
      const isPressed = rain.getAttribute('aria-pressed');
      return { ok: isPressed === 'true', presetName: rain.innerText.split('\\n')[0], isPressed };
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  const selectPresetResult = selectPresetRes.result?.result?.value;
  console.log('Preset seleccionado:', selectPresetResult);
  if (!selectPresetResult?.ok) {
    throw new Error(`Selección de preset falló: ${JSON.stringify(selectPresetResult)}`);
  }

  // 4. Probar cerrar con Escape
  console.log('\n--- Test 4: Cerrar diálogo con tecla Escape ---');
  await send('Runtime.evaluate', {
    expression: `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));`
  });
  await sleep(300);
  const isClosedRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const dialog = document.querySelector('[role="dialog"][aria-label*="ambientes acústicos"]');
      const btn = document.querySelector('button[title*="Paisajes sonoros"]');
      const expanded = btn?.getAttribute('aria-expanded');
      return { ok: !dialog && expanded === 'false', isClosed: !dialog, expanded };
    })()`,
    returnByValue: true
  });
  const isClosedResult = isClosedRes.result?.result?.value;
  console.log('Diálogo cerrado tras Escape:', isClosedResult);
  if (!isClosedResult?.ok) {
    throw new Error(`Cierre con Escape falló: ${JSON.stringify(isClosedResult)}`);
  }

  // 5. Probar Menú de Configuración / Backups en Navbar
  console.log('\n--- Test 5: Abrir y cerrar menú de opciones en Navbar ---');
  const menuRes = await send('Runtime.evaluate', {
    expression: `(async () => {
      const btn = document.querySelector('header button[title*="copia de seguridad"]');
      if (!btn) return { ok: false, error: 'Botón de configuración no encontrado' };
      btn.click();
      await new Promise(r => setTimeout(r, 150));
      const menu = document.querySelector('[role="menu"][aria-label*="copia de seguridad"]');
      const expanded = btn.getAttribute('aria-expanded');
      if (!menu || expanded !== 'true') return { ok: false, error: 'Menú no visible' };
      
      // Cerrar haciendo clic en el backdrop
      const backdrop = document.querySelector('div[aria-hidden="true"]');
      if (backdrop) backdrop.click();
      await new Promise(r => setTimeout(r, 150));
      const menuAfter = document.querySelector('[role="menu"][aria-label*="copia de seguridad"]');
      return { ok: !menuAfter, expandedBefore: expanded, closedAfter: !menuAfter };
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  const menuResult = menuRes.result?.result?.value;
  console.log('Menú de opciones resultado:', menuResult);
  if (!menuResult?.ok) {
    throw new Error(`Menú de opciones falló: ${JSON.stringify(menuResult)}`);
  }

  // 6. Probar Botón "Agregar Examen" en Navbar
  console.log('\n--- Test 6: Clic en botón "Agregar Examen" de Navbar ---');
  const addExamRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = Array.from(document.querySelectorAll('header button')).find(b => b.innerText.includes('Agregar Examen'));
      if (!btn) return { ok: false, error: 'Botón Agregar Examen no encontrado' };
      btn.click();
      return { ok: true };
    })()`,
    returnByValue: true
  });
  console.log('Agregar Examen clic:', addExamRes.result?.result?.value);
  await sleep(500);

  const modalOpenRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const modal = document.querySelector('#modal-title') || document.querySelector('form');
      return { hasModal: !!modal };
    })()`,
    returnByValue: true
  });
  const modalOpenResult = modalOpenRes.result?.result?.value;
  console.log('Modal de nuevo examen abierto:', modalOpenResult);
  if (!modalOpenResult?.hasModal) {
    throw new Error(`Modal de nuevo examen no se abrió: ${JSON.stringify(modalOpenResult)}`);
  }

  // Cerrar modal de examen con Escape
  await send('Runtime.evaluate', {
    expression: `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));`
  });

  ws.close();
  chrome.kill();

  if (errors.length > 0) {
    console.error('❌ Excepciones en el navegador detectadas:', errors);
    process.exit(1);
  } else {
    console.log('\n✔ PRUEBAS INTERACTIVAS DE NAVEGADOR RIGUROSAS EXITOSAS (6/6 APROBADAS, 0 EXCEPCIONES).');
  }
}

run().catch((err) => {
  console.error('Error durante la prueba:', err);
  chrome.kill();
  process.exit(1);
});
