import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const cdpPort = 9445;
const httpPort = 4178;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Servidor estático ultra ligero para servir la carpeta dist/
function startStaticServer(distDir, port) {
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
  };

  const server = http.createServer((req, res) => {
    let reqPath = req.url.split('?')[0];
    if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
    const filePath = path.join(distDir, reqPath);

    fs.readFile(filePath, (err, data) => {
      if (err) {
        // Fallback SPA
        const indexHtml = path.join(distDir, 'index.html');
        fs.readFile(indexHtml, (errIndex, indexData) => {
          if (errIndex) {
            res.writeHead(404);
            res.end('Not found');
          } else {
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(indexData);
          }
        });
        return;
      }
      const ext = path.extname(filePath);
      const contentType = mimeTypes[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(data);
    });
  });

  return new Promise((resolve) => {
    server.listen(port, () => {
      resolve(server);
    });
  });
}

async function runTest() {
  console.log('================================================================');
  console.log(' TEST E2E EN CHROME HEADLESS: HOTFIX SELECTOR DE FECHAS & PONDERACIÓN');
  console.log('================================================================\n');

  const distDir = path.resolve('dist');
  console.log('1. Iniciando servidor estático sobre dist/ en puerto', httpPort);
  const server = await startStaticServer(distDir, httpPort);

  console.log('2. Levantando Chrome Headless con CDP en puerto', cdpPort);
  const profileDir = path.join(process.env.TEMP, 'chrome_test_hotfix_' + Date.now());
  const chrome = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ]);

  try {
    await sleep(1500);

    const res = await fetch(`http://127.0.0.1:${cdpPort}/json`);
    const targets = await res.json();
    const pageTarget = targets.find((t) => t.type === 'page');
    if (!pageTarget) throw new Error('No se encontró página en Chrome Headless');

    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

    let msgId = 1;
    const pending = new Map();
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.id && pending.has(data.id)) {
        pending.get(data.id)(data);
        pending.delete(data.id);
      }
    };

    await new Promise((resolve) => (ws.onopen = resolve));

    const send = (method, params = {}) => {
      const id = msgId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });
    };

    await send('Runtime.enable');
    await send('Page.enable');

    console.log('3. Navegando a la app en http://localhost:' + httpPort);
    await send('Page.navigate', { url: `http://localhost:${httpPort}/` });
    await sleep(2000);

    // Paso A: Abrir el modal de creación de examen
    console.log('\n--- Paso A: Abrir modal de Nuevo Examen ---');
    await send('Runtime.evaluate', {
      expression: `document.querySelector('[aria-label="Abrir menú de opciones"]')?.click(); true`,
      returnByValue: true,
    });
    await sleep(400);
    const openModalRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const newBtn = Array.from(document.querySelectorAll('[role="menuitem"]')).find(b => b.innerText.includes('Nuevo examen'));
        if (!newBtn) return { ok: false, error: 'Botón Nuevo Examen no encontrado' };
        newBtn.click();
        return { ok: true, text: newBtn.innerText };
      })()`,
      returnByValue: true,
    });
    console.log('Resultado apertura modal:', openModalRes.result?.result?.value);
    await sleep(600);

    // Paso B: Verificar que el selector nativo custom está presente (NO type="datetime-local")
    console.log('\n--- Paso B: Validar ausencia del input arcaico y presencia del DateTimePicker ---');
    const checkInputsRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const form = document.querySelector('form');
        const nativeInput = form ? form.querySelector('input[type="datetime-local"]') : null;
        const customPickerBtn = document.querySelector('[data-testid="datetime-picker-trigger"]');
        return {
          hasArchaicNativeInput: !!nativeInput,
          hasCustomPicker: !!customPickerBtn,
          pickerText: customPickerBtn ? customPickerBtn.innerText.replace(/\\s+/g, ' ').trim() : null
        };
      })()`,
      returnByValue: true,
    });
    const checkInputs = checkInputsRes.result?.result?.value;
    console.log('Inspección de inputs de fecha:', checkInputs);

    if (checkInputs.hasArchaicNativeInput) {
      throw new Error('FAIL: Se encontró input[type="datetime-local"] arcaico en el DOM.');
    }
    if (!checkInputs.hasCustomPicker) {
      throw new Error('FAIL: No se encontró el componente custom DateTimePicker.');
    }
    console.log('✔ Selector nativo moderno detectado correctamente con texto:', checkInputs.pickerText);

    // Paso C: Desplegar el selector y verificar la cuadrícula y controles de hora
    console.log('\n--- Paso C: Desplegar el DateTimePicker y verificar interfaz en Dark Mode ---');
    const togglePickerRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const customPickerBtn = document.querySelector('[data-testid="datetime-picker-trigger"]');
        customPickerBtn.click();
        return { ok: true };
      })()`,
      returnByValue: true,
    });
    await sleep(400);

    const checkDialogRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const dialog = document.querySelector('[data-testid="datetime-picker-dialog"]');
        if (!dialog) return { ok: false, error: 'Dialog no encontrado' };
        const text = dialog.innerText;
        const dayButtons = dialog.querySelectorAll('button');
        const hasDateTab = text.includes('Fecha');
        const hasTimeTab = text.includes('Hora');
        const hasCalendar = text.includes('Noviembre 2026') || text.includes('LU');
        const hasConfirmBtn = text.includes('Listo');
        return {
          ok: true,
          textSample: text.substring(0, 150),
          dayButtonsCount: dayButtons.length,
          hasDateTab,
          hasTimeTab,
          hasCalendar,
          hasConfirmBtn
        };
      })()`,
      returnByValue: true,
    });
    console.log('Estado del panel desplegado:', checkDialogRes.result?.result?.value);
    const dialogState = checkDialogRes.result?.result?.value;
    if (!dialogState.ok || dialogState.dayButtonsCount < 40 || !dialogState.hasCalendar) {
      throw new Error('FAIL: El panel desplegable del DateTimePicker no contiene el calendario.');
    }
    console.log('✔ Panel de calendario verificado al 100%.');

    // Scroll del modal para enfocar el selector completamente
    await send('Runtime.evaluate', {
      expression: `(() => {
        const modalBody = document.querySelector('form')?.parentElement;
        if (modalBody) modalBody.scrollTop = 120;
      })()`
    });
    await sleep(200);

    // Captura visual del panel de calendario para auditoría de diseño
    const dateScreenshot = await send('Page.captureScreenshot');
    fs.writeFileSync((process.env.TEMP || '.') + '/safad_date_tab.png', Buffer.from(dateScreenshot.result.data, 'base64'));
    console.log('📸 Captura de pantalla de pestaña Fecha guardada en la carpeta temporal (safad_date_tab.png)');

    // Paso D: Cambiar a pestaña Hora, seleccionar 18:00 y confirmar con "Listo"
    console.log('\n--- Paso D: Cambiar a pestaña Hora, seleccionar 18:00 y confirmar ---');
    const switchTabRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const dialog = document.querySelector('[data-testid="datetime-picker-dialog"]');
        const buttons = Array.from(dialog.querySelectorAll('button'));
        const timeTabBtn = buttons.find(b => b.innerText.includes('Hora'));
        if (!timeTabBtn) return { ok: false, error: 'Pestaña Hora no encontrada' };
        timeTabBtn.click();
        return { ok: true };
      })()`,
      returnByValue: true,
    });
    console.log('Cambio a pestaña Hora:', switchTabRes.result?.result?.value);
    await sleep(300);

    await send('Runtime.evaluate', {
      expression: `(() => {
        const dialog = document.querySelector('[data-testid="datetime-picker-dialog"]');
        if (dialog) dialog.scrollIntoView({ behavior: 'instant', block: 'center' });
      })()`
    });
    await sleep(200);

    const timeScreenshot = await send('Page.captureScreenshot');
    fs.writeFileSync((process.env.TEMP || '.') + '/safad_time_tab.png', Buffer.from(timeScreenshot.result.data, 'base64'));
    console.log('📸 Captura de pantalla de pestaña Hora guardada en la carpeta temporal (safad_time_tab.png)');

    const checkTimeViewRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const dialog = document.querySelector('[data-testid="datetime-picker-dialog"]');
        const text = dialog ? dialog.innerText : '';
        const hasHourControls = text.includes('Hora del Examen') || text.includes('Minutos');
        const hasPreset18 = text.includes('18:00');
        return { ok: true, hasHourControls, hasPreset18 };
      })()`,
      returnByValue: true,
    });
    console.log('Verificación vista de Hora:', checkTimeViewRes.result?.result?.value);
    if (!checkTimeViewRes.result?.result?.value?.hasHourControls) {
      throw new Error('FAIL: Vista de hora no contiene los controles de hora.');
    }

    const selectTimeRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const dialog = document.querySelector('[data-testid="datetime-picker-dialog"]');
        const buttons = Array.from(dialog.querySelectorAll('button'));
        const btn18 = buttons.find(b => b.innerText.trim() === '18:00');
        if (btn18) btn18.click();
        const listoBtn = buttons.find(b => b.innerText.trim() === 'Listo');
        if (listoBtn) listoBtn.click();
        return { ok: true, clicked18: !!btn18, clickedListo: !!listoBtn };
      })()`,
      returnByValue: true,
    });
    console.log('Resultado selección de hora:', selectTimeRes.result?.result?.value);
    await sleep(400);

    // Paso E: Verificar el campo de Ponderación (% de la nota)
    console.log('\n--- Paso E: Verificar campo de Ponderación (% por defecto) ---');
    const checkWeightRes = await send('Runtime.evaluate', {
      expression: `(() => {
        // Encontrar el input de ponderación buscando el placeholder "25" o cercano a "Ponderación"
        const inputs = Array.from(document.querySelectorAll('input'));
        const weightInput = inputs.find(i => i.placeholder === '25' || i.value === '25');
        const container = weightInput?.parentElement;
        const hasPercentBadge = container?.innerText?.includes('%');
        
        // Verificar chips de porcentaje
        const buttons = Array.from(document.querySelectorAll('button'));
        const chips = buttons.filter(b => /^(10|15|20|25|30|35|40)%$/.test(b.innerText.trim())).map(b => b.innerText.trim());

        return {
          foundWeightInput: !!weightInput,
          initialValue: weightInput?.value,
          hasPercentBadge,
          availableChips: chips
        };
      })()`,
      returnByValue: true,
    });
    const weightState = checkWeightRes.result?.result?.value;
    console.log('Estado de la cajita de ponderación:', weightState);

    if (!weightState.foundWeightInput) {
      throw new Error('FAIL: No se encontró la cajita de ponderación.');
    }
    if (weightState.initialValue !== '25') {
      throw new Error(`FAIL: El valor por defecto debe ser 25 (porcentaje automático), obtenido: ${weightState.initialValue}`);
    }
    if (!weightState.hasPercentBadge) {
      throw new Error('FAIL: La cajita no muestra el símbolo % de forma nativa e integrada.');
    }
    console.log('✔ Valor por defecto de ponderación es 25 y el símbolo "%" está fijado en la cajita.');

    // Paso F: Probar clic en chip de ponderación (ej. 15%)
    console.log('\n--- Paso F: Clic en chip de ponderación "15%" ---');
    const clickChipRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const form = document.querySelector('form');
        if (!form) return { ok: false, error: 'Formulario no encontrado' };
        const buttons = Array.from(form.querySelectorAll('button'));
        const chip15 = buttons.find(b => b.innerText.trim() === '15%');
        if (!chip15) return { ok: false, error: 'Chip 15% no encontrado dentro del form' };
        chip15.click();
        return { ok: true };
      })()`,
      returnByValue: true,
    });
    console.log('Clic en chip 15% despachado:', clickChipRes.result?.result?.value);
    await sleep(400);

    const checkNewValRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const form = document.querySelector('form');
        const inputs = Array.from(form.querySelectorAll('input'));
        const weightInput = inputs.find(i => i.placeholder === '25');
        return { newValue: weightInput?.value };
      })()`,
      returnByValue: true,
    });
    console.log('Valor del input tras re-render de React:', checkNewValRes.result?.result?.value);
    if (checkNewValRes.result?.result?.value?.newValue !== '15') {
      throw new Error(`FAIL: Al hacer clic en chip 15%, el input no se actualizó a 15, obtenido: ${checkNewValRes.result?.result?.value?.newValue}`);
    }
    console.log('✔ Chip 15% actualizó el input numérico a "15" limpiamente.');

    // Paso G: Guardar el nuevo examen y comprobar persistencia
    console.log('\n--- Paso G: Completar formulario y guardar examen ---');
    const fillAndSubmitRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const subjectInput = document.querySelector('input[placeholder*="Cálculo II"]');
        const titleInput = document.querySelector('input[placeholder*="Primer Examen:"]');
        if (!subjectInput || !titleInput) return { ok: false, error: 'Inputs requeridos no encontrados' };
        
        const setReactValue = (el, val) => {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        };

        // Rellenar materia y título
        setReactValue(subjectInput, 'Estructuras Discretas');
        setReactValue(titleInput, 'Examen Hotfix');

        // Clic en Guardar / Crear Examen
        const submitBtn = document.querySelector('button[type="submit"]');
        if (!submitBtn) return { ok: false, error: 'Botón submit no encontrado' };
        submitBtn.click();
        return { ok: true };
      })()`,
      returnByValue: true,
    });
    console.log('Envío de formulario:', fillAndSubmitRes.result?.result?.value);
    await sleep(600);

    // Paso H: Verificar en IndexedDB que el nuevo examen se guardó con weight: "15%" y targetDate válida
    console.log('\n--- Paso H: Validar persistencia de examen en IndexedDB ---');
    const verifyStorageRes = await send('Runtime.evaluate', {
      expression: `new Promise((resolve) => {
        const req = indexedDB.open('safad');
        req.onsuccess = () => {
          const q = req.result.transaction('exams').objectStore('exams').getAll();
          q.onsuccess = () => {
            req.result.close();
            const hotfixExam = q.result.find(e => e.title === 'Examen Hotfix');
            resolve({ ok: !!hotfixExam, hotfixExam });
          };
        };
        req.onerror = () => resolve({ ok: false });
      })`,
      returnByValue: true,
      awaitPromise: true,
    });
    const storageCheck = verifyStorageRes.result?.result?.value;
    console.log('Examen recuperado de IndexedDB:', storageCheck);

    if (!storageCheck.ok || !storageCheck.hotfixExam) {
      throw new Error('FAIL: El examen no se guardó en IndexedDB.');
    }
    if (storageCheck.hotfixExam.weight !== '15%') {
      throw new Error(`FAIL: El examen guardado debe tener weight "15%", obtenido: ${storageCheck.hotfixExam.weight}`);
    }
    if (!storageCheck.hotfixExam.targetDate || !storageCheck.hotfixExam.targetDate.includes('T')) {
      throw new Error(`FAIL: El targetDate no es una fecha válida: ${storageCheck.hotfixExam.targetDate}`);
    }

    console.log('\n✔ Examen guardado exitosamente:');
    console.log(`   - Materia: ${storageCheck.hotfixExam.subject}`);
    console.log(`   - Título: ${storageCheck.hotfixExam.title}`);
    console.log(`   - Ponderación: ${storageCheck.hotfixExam.weight} (con "%" por defecto garantizado)`);
    console.log(`   - Fecha y Hora: ${storageCheck.hotfixExam.targetDate} (generado por DateTimePicker nativo)`);

    console.log('\n🎉 ¡PRUEBA E2E EN CHROME HEADLESS COMPLETADA CON ÉXITO ABSOLUTO!');
  } finally {
    server.close();
    chrome.kill();
  }
}

runTest().catch((err) => {
  console.error('\n❌ ERROR EN PRUEBA E2E:', err);
  process.exit(1);
});
