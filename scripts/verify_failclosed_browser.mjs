// F0 E2E: un valor dañado en localStorage NO se pisa ni se pierde (Chrome headless por CDP).
// Desde F2 la app usa localStorage solo si IndexedDB no sirve y aún no se migró: aquí se bloquea IndexedDB a
// propósito, así que esta batería cubre ese modo de respaldo. La migración se prueba en verify_storage_migration_browser.mjs.
// Siembra claves corruptas, recarga y comprueba: clave original intacta, copia en cuarentena, aviso visible,
// y que un cambio real del usuario libera el guardado. También verifica que el backup se descarga por Blob.
//
// Uso: node scripts/verify_failclosed_browser.mjs [url]   (por defecto http://localhost:3040/ = npm run dev)
// Con Safad.exe abierto ocupa el 3040: usar `npm run dev -- --port 3042` y pasar http://localhost:3042/
import { spawn } from 'child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPomodoroBackupPayload, getInitialRewardsState, getInitialTimerConfig } from '../src/utils/pomodoro.js';
import { assertServesCurrentApp } from './lib/preflight.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9467;
const profile = (process.env.TEMP || '.') + '/safad_failclosed_' + Date.now();

const EXAMS = 'safad_parciales_countdown_data_v2';
const CFG = 'safad_pomodoro_flow_config_v2';
const REW = 'safad_pomodoro_flow_rewards_v2';
const RAW = { [EXAMS]: '{ exams rotos', [CFG]: '[1,2]', [REW]: '{"xp": 12,' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank',
]);

let ws;
let msgId = 1;
const pending = new Map();
const pageErrors = [];
let resolveLoaded = null;
const waitForLoad = () => new Promise((resolve) => (resolveLoaded = resolve));

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = msgId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error('evaluate falló: ' + JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
}

async function load(url) {
  const done = waitForLoad();
  await send('Page.navigate', { url });
  await done;
  await sleep(1500);
}

async function reload() {
  const done = waitForLoad();
  await send('Page.reload');
  await done;
  await sleep(1500);
}

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('OK  ' + name);
};

async function connect() {
  let target;
  for (let i = 0; i < 30 && !target; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = targets.find((t) => t.type === 'page');
    } catch {
      /* Chrome aún arrancando */
    }
    if (!target) await sleep(300);
  }
  if (!target) throw new Error('No se encontró el target de página de Chrome');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      data.error ? reject(new Error(data.error.message)) : resolve(data);
    }
    if (data.method === 'Page.loadEventFired' && resolveLoaded) {
      resolveLoaded();
      resolveLoaded = null;
    }
    if (data.method === 'Runtime.exceptionThrown') pageErrors.push(data.params.exceptionDetails?.text || 'excepción');
    if (data.method === 'Page.javascriptDialogOpening') {
      send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
  };
  await new Promise((resolve) => (ws.onopen = resolve));
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: "IDBFactory.prototype.open = function () { throw new DOMException('bloqueado', 'SecurityError'); };",
  });
}

const ls = (key) => evaluate('localStorage.getItem(' + JSON.stringify(key) + ')');
const lsKeys = () => evaluate('Object.keys(localStorage)');
const bodyText = () => evaluate('document.body.innerText');
const clickMenuItem = async (label) => {
  await evaluate('document.querySelector(\'button[aria-label="Abrir menú de opciones"]\').click()');
  await sleep(300);
  const clicked = await evaluate(
    '(() => { const el = [...document.querySelectorAll(\'[role="menuitem"]\')].find((e) => e.textContent.includes(' +
      JSON.stringify(label) +
      ')); if (!el) return false; el.click(); return true; })()'
  );
  assert.ok(clicked, 'no se encontró el elemento de menú: ' + label);
  await sleep(700);
};

// Evita resultados falsos si otro servidor (p. ej. Safad.exe) contesta en la URL: debe servir el codigo actual
const assertServesCurrentSource = () =>
  assertServesCurrentApp(appUrl, { sourceFile: 'src/domain/persistence.js', sourceMarker: 'createWriteGuard' });

async function run() {
  await assertServesCurrentSource();
  await connect();

  await check('linea base: perfil limpio carga sin datos danados y escribe [] como siempre', async () => {
    await load(appUrl);
    assert.equal(await ls(EXAMS), '[]');
    assert.ok(JSON.parse(await ls(CFG)), 'la config se guarda');
    assert.ok(!(await bodyText()).includes('Datos dañados'), 'sin aviso cuando no hay corrupción');
    assert.equal((await lsKeys()).filter((k) => k.includes('__corrupt')).length, 0);
  });

  // Siembra: tres ramas dañadas a la vez
  await evaluate(
    '(() => { ' +
      Object.entries(RAW)
        .map(([k, v]) => 'localStorage.setItem(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + ');')
        .join(' ') +
      ' })()'
  );

  await check('datos danados: la clave ORIGINAL queda intacta tras cargar (no se pisa con valores por defecto)', async () => {
    await reload();
    for (const [key, raw] of Object.entries(RAW)) {
      assert.equal(await ls(key), raw, 'clave pisada: ' + key);
    }
  });

  await check('datos danados: cada rama tiene su copia literal en cuarentena', async () => {
    for (const [key, raw] of Object.entries(RAW)) {
      assert.equal(await ls(key + '__corrupt'), raw, 'sin copia de cuarentena: ' + key);
    }
  });

  await check('datos danados: la app arranca (no se rompe) y avisa al usuario', async () => {
    assert.equal(await evaluate('Boolean(document.querySelector("main"))'), true);
    const text = await bodyText();
    assert.ok(text.includes('Datos dañados detectados'), 'falta el aviso visible');
    assert.ok(text.includes('exámenes') && text.includes('progreso del Pomodoro'));
  });

  await check('datos danados: recargar de nuevo es idempotente (sin copias duplicadas ni cambios)', async () => {
    await reload();
    for (const [key, raw] of Object.entries(RAW)) {
      assert.equal(await ls(key), raw);
      assert.equal(await ls(key + '__corrupt'), raw);
    }
    const quarantined = (await lsKeys()).filter((k) => k.includes('__corrupt'));
    assert.equal(quarantined.length, 3, 'copias inesperadas: ' + quarantined.join(', '));
  });

  await check('un cambio real libera SOLO lo que cambia: se guardan los exámenes y el Pomodoro danado no se toca', async () => {
    await clickMenuItem('Cargar exámenes de ejemplo');
    const exams = JSON.parse(await ls(EXAMS));
    assert.ok(Array.isArray(exams) && exams.length === 4, 'los exámenes de ejemplo no se guardaron');
    assert.equal(await ls(REW), RAW[REW], 'cargar ejemplos toco el progreso del Pomodoro');
    assert.equal(await ls(CFG), RAW[CFG], 'cargar ejemplos toco los ajustes del Pomodoro');
    for (const [key, raw] of Object.entries(RAW)) {
      assert.equal(await ls(key + '__corrupt'), raw, 'la copia de cuarentena cambio: ' + key);
    }
  });

  await check('tras recargar: los exámenes ya no se reportan danados y no se crean mas copias', async () => {
    await reload();
    assert.ok(
      (await bodyText()).includes('Datos dañados detectados (ajustes del Pomodoro, progreso del Pomodoro)'),
      'el aviso debe nombrar solo lo que sigue danado'
    );
    assert.equal((await lsKeys()).filter((k) => k.includes('__corrupt')).length, 3);
    assert.equal(JSON.parse(await ls(EXAMS)).length, 4);
  });

  await check('exportar backup usa una object URL (blob:), no una data: URI, con el nombre esperado', async () => {
    await evaluate(
      '(() => { window.__blobs = []; window.__clicked = null; ' +
        'const orig = URL.createObjectURL.bind(URL); ' +
        'URL.createObjectURL = (b) => { window.__blobs.push({ type: b.type, size: b.size }); return orig(b); }; ' +
        'HTMLAnchorElement.prototype.click = function () { window.__clicked = { href: this.href, download: this.download }; }; })()'
    );
    await clickMenuItem('Exportar backup');
    const blobs = await evaluate('window.__blobs');
    const clicked = await evaluate('window.__clicked');
    assert.equal(blobs.length, 1, 'se esperaba un Blob');
    assert.equal(blobs[0].type, 'application/json;charset=utf-8');
    assert.ok(blobs[0].size > 200, 'el backup parece vacío');
    assert.ok(clicked.href.startsWith('blob:'), 'href inesperado: ' + clicked.href);
    assert.match(clicked.download, /^safad_backup_\d{4}-\d{2}-\d{2}\.json$/);
  });

  // --- Sin espacio para la copia de cuarentena: el valor original es la UNICA copia que existe ---
  const BLOCK_COPIES =
    "(() => { const orig = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { " +
    "if (String(k).includes('__corrupt')) throw new DOMException('cuota', 'QuotaExceededError'); " +
    'return orig.call(this, k, v); }; })()';
  const blockCopies = async () => (await send('Page.addScriptToEvaluateOnNewDocument', { source: BLOCK_COPIES })).result.identifier;
  const unblockCopies = (identifier) => send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  const seedCorrupt = () =>
    evaluate(
      '(() => { localStorage.clear(); ' +
        Object.entries(RAW)
          .map(([k, v]) => 'localStorage.setItem(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + ');')
          .join(' ') +
        ' })()'
    );
  const bannerText = () => evaluate('document.querySelector(\'[data-testid="storage-warning"]\')?.innerText || ""');
  const assertOriginalsIntact = async (why) => {
    for (const [key, raw] of Object.entries(RAW)) assert.equal(await ls(key), raw, why + ': ' + key);
  };

  let blocker = await blockCopies();

  await check('sin espacio para la copia: cargar no pisa ni copia nada', async () => {
    await seedCorrupt();
    await reload();
    await assertOriginalsIntact('pisado al cargar');
    assert.equal((await lsKeys()).filter((k) => k.includes('__corrupt')).length, 0);
  });

  await check('sin espacio para la copia: un cambio del usuario NO sobrescribe el original', async () => {
    await clickMenuItem('Cargar exámenes de ejemplo');
    await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
    await sleep(500);
    assert.ok((await bodyText()).includes('Todos tus exámenes'), 'la interfaz sigue usable en memoria');
    await assertOriginalsIntact('sobrescrito sin tener copia');
  });

  await check('sin espacio para la copia: aviso persistente que dice que NO se esta guardando', async () => {
    const text = await bannerText();
    assert.ok(text.includes('no se están guardando'), 'falta el aviso persistente: ' + text);
    assert.ok(text.includes('exámenes') && text.includes('progreso del Pomodoro'), text);
    assert.ok(text.includes('no borres los datos del sitio'), 'el aviso no debe empujar a una accion destructiva');
  });

  await check('con espacio de nuevo, recargar crea las copias, retira el aviso y vuelve a guardar', async () => {
    await unblockCopies(blocker);
    await reload();
    await assertOriginalsIntact('pisado al recargar');
    for (const [key, raw] of Object.entries(RAW)) assert.equal(await ls(key + '__corrupt'), raw);
    assert.equal(await bannerText(), '');
    await clickMenuItem('Cargar exámenes de ejemplo');
    assert.equal(JSON.parse(await ls(EXAMS)).length, 4);
  });

  // Las acciones que REEMPLAZAN los datos a proposito si deben escribir, aunque no haya copia
  blocker = await blockCopies();

  await check('sin copia: "Eliminar todos los datos" (confirmado) si reemplaza y se vuelve a guardar', async () => {
    await seedCorrupt();
    await reload();
    await clickMenuItem('Eliminar todos los datos');
    await evaluate(
      "[...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Eliminar todos los datos' && e.getAttribute('role') !== 'menuitem').click()"
    );
    await sleep(900);
    assert.equal(await ls(EXAMS), '[]');
    assert.ok(JSON.parse(await ls(REW)).economyVersion, 'el progreso limpio no se guardo');
    assert.ok(!Array.isArray(JSON.parse(await ls(CFG))));
    assert.equal(await bannerText(), '', 'el aviso debe desaparecer');
    await clickMenuItem('Cargar exámenes de ejemplo');
    assert.equal(JSON.parse(await ls(EXAMS)).length, 4);
  });

  await check('sin copia: importar un respaldo si reemplaza los datos danados y se vuelve a guardar', async () => {
    await seedCorrupt();
    await reload();
    assert.ok((await bannerText()).length > 0);
    const rewards = { ...getInitialRewardsState(), totalBlocksCompleted: 2, totalMinutesStudied: 104, xp: 200, coins: 77 };
    const backup = {
      backupVersion: 2,
      exams: [{ id: 'imp-1', subject: 'Importada', title: 'Examen importado', targetDate: '2027-01-15T10:00:00.000Z', units: [], signals: [], schemaVersion: 3 }],
      pomodoro: createPomodoroBackupPayload({ config: getInitialTimerConfig(), customProfiles: [], rewards }),
    };
    const backupPath = (process.env.TEMP || '.') + '/safad_import_' + Date.now() + '.json';
    fs.writeFileSync(backupPath, JSON.stringify(backup));
    await evaluate('document.querySelector(\'button[aria-label="Abrir menú de opciones"]\').click()');
    await sleep(300);
    const dom = await send('DOM.getDocument', {});
    const found = await send('DOM.querySelector', { nodeId: dom.result.root.nodeId, selector: 'label[role="menuitem"] input[type=file]' });
    await send('DOM.setFileInputFiles', { files: [backupPath], nodeId: found.result.nodeId });
    await sleep(1200);
    fs.rmSync(backupPath, { force: true });
    assert.deepEqual(JSON.parse(await ls(EXAMS)).map((e) => e.id), ['imp-1']);
    assert.equal(JSON.parse(await ls(REW)).coins, 77);
    assert.ok(!Array.isArray(JSON.parse(await ls(CFG))));
    assert.equal(await bannerText(), '');
  });

  await unblockCopies(blocker);

  await check('ninguna excepcion no controlada durante todo el recorrido', async () => {
    assert.deepEqual(pageErrors, []);
  });

  console.log('\nF0 navegador: ' + passed + ' comprobaciones superadas.');
}

run()
  .catch((err) => {
    console.error('\nFALLO: ' + (err.stack || err.message));
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    chrome.kill();
    await sleep(300);
    process.exit(process.exitCode || 0);
  });
