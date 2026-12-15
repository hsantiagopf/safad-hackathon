import { spawn } from 'child_process';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const cdpPort = 9454;
const vitePort = 5192;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log('--- Iniciando Servidor Vite para E2E en puerto', vitePort, '---');
  const vite = spawn('cmd.exe', ['/c', `npx vite --port ${vitePort} --strictPort`], {
    stdio: 'pipe',
  });

  await sleep(2500);

  console.log('--- Iniciando Chrome Headless con CDP en puerto', cdpPort, '---');
  const chrome = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    '--user-data-dir=' + process.env.TEMP + '\\chrome_test_profile_' + Date.now(),
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ]);

  try {
    await sleep(2000);

    const res = await fetch(`http://127.0.0.1:${cdpPort}/json`);
    const targets = await res.json();
    const pageTarget = targets.find((t) => t.type === 'page');
    if (!pageTarget) throw new Error('No se encontró target de página en Chrome');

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

    const evalExp = async (expression) => {
      const resp = await send('Runtime.evaluate', { expression, returnByValue: true });
      return resp.result?.result?.value;
    };

    await send('Runtime.enable');
    await send('Page.enable');

    console.log('--- Navegando a la app ---');
    await send('Page.navigate', { url: `http://localhost:${vitePort}` });
    await sleep(2000);

    // Sembrar localStorage con los datos exactos del usuario
    console.log('--- Sembrando datos exactos de la captura del usuario ---');
    const mockExams = [
      {
        id: 'exam-1',
        subject: 'ESTRUCTURAS',
        title: 'Examen Final',
        targetDate: '2026-11-20T18:00:00Z',
        completed: false,
        archived: false,
        topics: [{ id: 't1', text: 'Tema 1', completed: false }],
        color: 'indigo',
      },
      {
        id: 'exam-2',
        subject: 'OPTIMIZACIÓN',
        title: 'Optimización Lineal Entera - Segundo Examen en PC',
        targetDate: '2026-10-29T16:00:00Z',
        completed: true,
        archived: false,
        topics: [],
        color: 'purple',
      },
      {
        id: 'exam-3',
        subject: 'BASES DE DATOS',
        title: 'Segundo Examen',
        targetDate: '2026-10-22T09:00:00Z',
        completed: true,
        archived: false,
        topics: [],
        color: 'emerald',
      },
      {
        id: 'exam-4',
        subject: 'ESTRUCTURAS',
        title: 'Árboles - Segundo Examen',
        targetDate: '2026-10-16T18:00:00Z',
        completed: true,
        archived: false,
        topics: [],
        color: 'rose',
      },
      {
        id: 'exam-5',
        subject: 'MICROECONOMÍA',
        title: 'Segundo Examen',
        targetDate: '2026-10-14T07:00:00Z',
        completed: true,
        archived: false,
        topics: [],
        color: 'cyan',
      },
    ];

    await evalExp(`
      localStorage.setItem('safad_parciales_countdown_data_v2', JSON.stringify(${JSON.stringify(mockExams)}));
      localStorage.setItem('safad_parciales_countdown_hide_finalized_v2', 'false');
    `);

    // Recargar con los datos sembrados
    await send('Page.navigate', { url: `http://localhost:${vitePort}` });
    await sleep(2000);

    // Test 1: Verificar conteo en cabecera y conteo inicial de tarjetas
    console.log('\n[TEST 1] Verificación de estado inicial:');
    const t1 = await evalExp(`(() => {
      const headerText = document.body.innerText;
      const cards = document.querySelectorAll('h3 button, h4 button');
      const cardTitles = Array.from(cards).map(c => c.innerText);
      return {
        has1Pendiente: headerText.includes('1 examen pendiente'),
        totalCardTitles: cardTitles,
      };
    })()`);

    console.log('  Cabecera 1 pendiente:', t1.has1Pendiente);
    console.log('  Tarjetas en pantalla:', t1.totalCardTitles.length, t1.totalCardTitles);
    if (!t1.has1Pendiente || t1.totalCardTitles.length !== 5) {
      throw new Error('Fallo Test 1: Estado inicial no coincide');
    }
    console.log('  ✔ TEST 1 PASÓ: 5 exámenes visibles y cabecera indica 1 pendiente.');

    // Test 2: Clic en el nuevo filtro "Pendientes (1)"
    console.log('\n[TEST 2] Verificación del nuevo filtro "Pendientes (1)":');
    const t2Click = await evalExp(`(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const pendingBtn = buttons.find(b => b.innerText.includes('Pendientes (1)'));
      if (!pendingBtn) return { found: false };
      pendingBtn.click();
      return { found: true };
    })()`);

    if (!t2Click.found) throw new Error('No se encontró botón Pendientes (1)');
    await sleep(500);

    const t2Cards = await evalExp(`(() => {
      const cards = Array.from(document.querySelectorAll('h3 button, h4 button')).map(c => c.innerText);
      return cards;
    })()`);

    console.log('  Tarjetas tras activar filtro "Pendientes":', t2Cards);
    if (t2Cards.length !== 1 || !t2Cards[0].includes('Examen Final')) {
      throw new Error(`Fallo Test 2: Se esperaba 1 tarjeta pendiente, se obtuvo: ${JSON.stringify(t2Cards)}`);
    }
    console.log('  ✔ TEST 2 PASÓ: El nuevo filtro "Pendientes" ocultó exitosamente los 4 exámenes finalizados.');

    // Test 3: Volver a "Todos (5)" y probar el toggle "Ocultar finalizados"
    console.log('\n[TEST 3] Verificación del toggle independiente "Ocultar finalizados":');
    await evalExp(`(() => {
      const allBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Todos (5)'));
      allBtn.click();
    })()`);
    await sleep(500);

    const t3Click = await evalExp(`(() => {
      const toggleBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Ocultar finalizados'));
      if (!toggleBtn) return { found: false };
      toggleBtn.click();
      return { found: true };
    })()`);

    if (!t3Click.found) throw new Error('No se encontró botón toggle Ocultar finalizados');
    await sleep(500);

    const t3 = await evalExp(`(() => {
      const toggleBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Ocultando finalizados'));
      const cards = Array.from(document.querySelectorAll('h3 button, h4 button')).map(c => c.innerText);
      const persisted = localStorage.getItem('safad_parciales_countdown_hide_finalized_v2');
      return {
        toggleActive: !!toggleBtn,
        cards,
        persisted
      };
    })()`);

    console.log('  Toggle activo:', t3.toggleActive, 'Persistido:', t3.persisted, 'Tarjetas:', t3.cards);
    if (!t3.toggleActive || t3.cards.length !== 1 || t3.persisted !== 'true') {
      throw new Error('Fallo Test 3: El toggle no ocultó los finalizados o no persistió');
    }
    console.log('  ✔ TEST 3 PASÓ: Toggle "Ocultar finalizados" oculta los 4 exámenes y persiste en localStorage.');

    // Desactivar toggle
    await evalExp(`(() => {
      const toggleBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Ocultando finalizados'));
      toggleBtn.click();
    })()`);
    await sleep(500);

    // Test 4: Archivar un examen concluido individualmente (Optimización)
    console.log('\n[TEST 4] Verificación de la opción independiente para archivar un examen concluido:');
    const t4Click = await evalExp(`(() => {
      const archiveButtons = Array.from(document.querySelectorAll('button[data-action="archive"]'));
      // Seleccionar el botón de un examen concluido
      const btn = archiveButtons.find(b => (b.getAttribute('aria-label') || '').includes('concluido')) || archiveButtons[0];
      if (!btn) return { count: 0 };
      btn.click();
      return { count: archiveButtons.length, label: btn.getAttribute('aria-label') };
    })()`);

    console.log('  Botón de archivo pulsado:', t4Click.label);
    await sleep(500);

    const t4 = await evalExp(`(() => {
      const chips = Array.from(document.querySelectorAll('button')).map(b => b.innerText);
      const archivedChip = chips.find(c => c.includes('Archivados (1)'));
      const todosChip = chips.find(c => c.includes('Todos (4)'));
      const raw = JSON.parse(localStorage.getItem('safad_parciales_countdown_data_v2') || '[]');
      const archivedInStorage = raw.filter(e => e.archived).length;
      return {
        hasArchivedChip: !!archivedChip,
        hasTodos4Chip: !!todosChip,
        archivedInStorage
      };
    })()`);

    console.log('  Chip Archivados (1):', t4.hasArchivedChip, 'Todos (4):', t4.hasTodos4Chip, 'En Storage:', t4.archivedInStorage);
    if (!t4.hasArchivedChip || !t4.hasTodos4Chip || t4.archivedInStorage !== 1) {
      throw new Error('Fallo Test 4: El examen no se archivó correctamente');
    }
    console.log('  ✔ TEST 4 PASÓ: Examen archivado individualmente, actualizado en UI y en localStorage.');

    // Test 5: Navegar a vista "Archivados" y Desarchivar
    console.log('\n[TEST 5] Verificación de navegación a "Archivados" y Desarchivar:');
    await evalExp(`(() => {
      const archivedChip = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Archivados (1)'));
      archivedChip.click();
    })()`);
    await sleep(500);

    const t5 = await evalExp(`(() => {
      const cards = Array.from(document.querySelectorAll('h3 button, h4 button')).map(c => c.innerText);
      const restoreBtn = document.querySelector('button[data-action="unarchive"]');
      return {
        cards,
        hasRestoreBtn: !!restoreBtn
      };
    })()`);

    console.log('  Tarjetas en vista Archivados:', t5.cards, 'Tiene botón restaurar:', t5.hasRestoreBtn);
    if (t5.cards.length !== 1 || !t5.hasRestoreBtn) {
      throw new Error('Fallo Test 5: Vista de archivados no contiene el examen restaurable');
    }

    // Clic en Desarchivar
    await evalExp(`(() => {
      const restoreBtn = document.querySelector('button[data-action="unarchive"]');
      restoreBtn.click();
    })()`);
    await sleep(500);

    const t5After = await evalExp(`(() => {
      const raw = JSON.parse(localStorage.getItem('safad_parciales_countdown_data_v2') || '[]');
      const archivedInStorage = raw.filter(e => e.archived).length;
      return { archivedInStorage };
    })()`);

    console.log('  Archivados en storage tras restaurar:', t5After.archivedInStorage);
    if (t5After.archivedInStorage !== 0) {
      throw new Error('Fallo Test 5: Examen no fue desarchivado');
    }
    console.log('  ✔ TEST 5 PASÓ: Vista de archivados y desarchivado funcionan con fluidez.');

    // Test 6: Acción por lote "Archivar concluidos (4)"
    console.log('\n[TEST 6] Verificación de acción por lote "Archivar concluidos (4)":');
    await evalExp(`(() => {
      const allBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Todos (5)'));
      allBtn.click();
    })()`);
    await sleep(500);

    const t6Click = await evalExp(`(() => {
      const batchBtn = document.querySelector('button[aria-label*="Archivar todos"]') ||
                       Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Archivar concluidos'));
      if (!batchBtn) return { found: false };
      batchBtn.click();
      return { found: true };
    })()`);

    if (!t6Click.found) throw new Error('No se encontró botón lote Archivar concluidos');
    await sleep(600);

    const t6 = await evalExp(`(() => {
      const cards = Array.from(document.querySelectorAll('h3 button, h4 button')).map(c => c.innerText);
      const chips = Array.from(document.querySelectorAll('button')).map(b => b.innerText);
      const raw = JSON.parse(localStorage.getItem('safad_parciales_countdown_data_v2') || '[]');
      const archivedCount = raw.filter(e => e.archived).length;
      return {
        cards,
        archivedChip: chips.find(c => c.includes('Archivados (4)')),
        todosChip: chips.find(c => c.includes('Todos (1)')),
        archivedCount
      };
    })()`);

    console.log('  Tarjetas restantes en vista activa:', t6.cards);
    console.log('  Chip Archivados (4):', !!t6.archivedChip, 'Chip Todos (1):', !!t6.todosChip, 'En Storage:', t6.archivedCount);
    if (t6.cards.length !== 1 || !t6.cards[0].includes('Examen Final') || t6.archivedCount !== 4) {
      throw new Error('Fallo Test 6: La acción por lote no archivó los 4 concluidos');
    }
    console.log('  ✔ TEST 6 PASÓ: Acción por lote archiva los 4 concluidos de una sola vez.');

    console.log('\n================================================================');
    console.log(' ¡TODOS LOS 6 TESTS E2E EN NAVEGADOR PASARON EXITOSAMENTE! (6/6)');
    console.log('================================================================\n');
  } finally {
    console.log('Cerrando Chrome y Vite...');
    chrome.kill();
    vite.kill();
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('ERROR EN TESTS E2E:', err);
  process.exit(1);
});
