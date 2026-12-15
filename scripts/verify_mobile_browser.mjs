// Móvil EMULADO (pantalla táctil de 390 px) en un navegador sin selectores de archivo ni Web Worker disponible:
// compartir el respaldo, importarlo, puntos de restauración y que nada se salga de la pantalla.
// No sustituye a probar en un teléfono real.
// Uso: node scripts/verify_mobile_browser.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import { launchChrome, idbExpr } from './lib/cdp.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';

// Como en Firefox/Safari móvil: sin selectores; además sin Worker (se comprime en el hilo principal)
const RESTRICTED = `
  delete window.showSaveFilePicker;
  delete window.showOpenFilePicker;
  window.Worker = class { constructor() { throw new Error('sin Worker'); } };
  window.__shared = [];
  window.__downloads = 0;
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => {
    const file = data.files[0];
    window.__shared.push({ name: file.name, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) });
  } });
  HTMLAnchorElement.prototype.click = function () { window.__downloads += 1; };
`;

async function run() {
  const page = await launchChrome({ port: 9485 });
  const { evaluate, sleep, send, dialogs } = page;
  let passed = 0;
  const ok = (message) => {
    passed += 1;
    console.log('OK  ' + message);
  };
  const waitFor = async (expr, label, ms = 15000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try {
        if (await evaluate(expr)) return;
      } catch {
        /* recargando */
      }
      await sleep(200);
    }
    throw new Error('Tiempo agotado: ' + label);
  };
  const click = async (text, scope = 'document') => {
    const found = await evaluate(
      `(() => { const el = [...${scope}.querySelectorAll('button, [role=menuitem]')].find((e) => e.textContent.trim().includes(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`
    );
    assert.ok(found, 'no encontré "' + text + '"');
    await sleep(500);
  };
  const openMenu = async () => {
    await evaluate("document.querySelector('[aria-label=\"Abrir menú de opciones\"]').click()");
    await sleep(300);
  };
  // Nada se sale por los lados: ni la página ni el elemento
  const fits = async (selector, label) => {
    const box = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: innerWidth, scroll: document.documentElement.scrollWidth, inner: el.scrollWidth - el.clientWidth };
    })()`);
    assert.ok(box.left >= 0 && box.right <= box.width + 0.5 && box.scroll <= box.width && box.inner <= 1, label + ' ' + JSON.stringify(box));
  };

  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: RESTRICTED });
    await page.load(appUrl);
    assert.equal(await evaluate("matchMedia('(pointer: coarse)').matches"), true, 'la emulación no es táctil');

    await openMenu();
    await click('Cargar exámenes de ejemplo');
    await sleep(600);
    await openMenu();
    await click('Exportar respaldo (.safad.gz)');
    await waitFor('window.__shared.length === 1', 'hoja de compartir');
    const shared = await evaluate('({ name: window.__shared[0].name, magic: window.__shared[0].bytes.slice(0, 2), downloads: window.__downloads })');
    assert.match(shared.name, /\.safad\.gz$/);
    assert.deepEqual(shared.magic, [0x1f, 0x8b]);
    assert.equal(shared.downloads, 0);
    await waitFor("(async () => !!(await " + idbExpr('kv', 'backupStatus') + ")?.value?.lastExportAt)()", 'marca de respaldo');
    // «Eliminar todo» recarga la página: guardar el archivo compartido para importarlo después
    await evaluate("sessionStorage.setItem('e2e_shared', JSON.stringify(window.__shared[0].bytes))");
    ok('táctil: exportar abre «Compartir» con el .safad.gz (y funciona sin Web Worker)');

    await openMenu();
    await click('Respaldo en disco');
    await waitFor("!!document.querySelector('[data-testid=\"backup-panel\"]')", 'panel');
    const panel = await evaluate("document.querySelector('[data-testid=\"backup-panel\"]').innerText");
    assert.match(panel, /no permite vincular un archivo/);
    assert.ok(!/Crear un archivo nuevo|Elegir un respaldo/.test(panel), 'no debe ofrecer vincular');
    await fits('[data-testid="backup-panel"] > div', 'panel de respaldo');
    ok('sin selectores de archivo: el panel lo explica, no ofrece vincular y cabe en la pantalla');
    await click('Puntos de restauración', "document.querySelector('[data-testid=\"backup-panel\"]')");
    await waitFor("!!document.querySelector('[role=dialog]')", 'puntos');
    await fits('[role=dialog] > div', 'puntos de restauración');
    await evaluate("document.querySelector('[role=dialog] [aria-label=\"Cerrar\"]').click()");

    await openMenu();
    await click('Eliminar todos los datos…');
    await click('Eliminar todos los datos', "document.querySelector('[role=dialog]')");
    await waitFor("!!document.querySelector('[data-testid=\"undo-toast\"]')", 'aviso de deshacer');
    await sleep(600);
    await fits('[data-testid="undo-toast"]', 'aviso de deshacer');
    const overlap = await evaluate(`(() => {
      const toast = document.querySelector('[data-testid="undo-toast"]').getBoundingClientRect();
      const tabs = [...document.querySelectorAll('nav')].map((n) => n.getBoundingClientRect()).find((r) => r.height && r.bottom > innerHeight - 5);
      return tabs ? toast.bottom > tabs.top : false;
    })()`);
    assert.equal(overlap, false, 'el aviso tapa las pestañas inferiores');
    ok('puntos de restauración y «Deshacer» caben sin tapar las pestañas');

    await evaluate('window.__beforeReload = true');
    await openMenu();
    await evaluate(`(async () => {
      const bytes = new Uint8Array(JSON.parse(sessionStorage.getItem('e2e_shared')));
      const data = new DataTransfer();
      data.items.add(new File([bytes], 'respaldo.safad.gz'));
      const input = document.querySelector('[role=menu] input[type=file]');
      input.files = data.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor("!window.__beforeReload && !!document.querySelector('[aria-label=\"Abrir menú de opciones\"]')", 'recarga tras importar');
    await sleep(800);
    assert.equal((await evaluate(idbExpr('exams'))).length, 4);
    assert.ok(dialogs.some((d) => d.includes('Restaurar este respaldo')));
    ok('importar el archivo compartido recupera los 4 exámenes');

    assert.deepEqual(page.pageErrors, []);
    console.log('\nMóvil emulado: ' + passed + ' comprobaciones superadas.');
  } finally {
    await page.close();
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\nFALLO: ' + (err.stack || err.message));
    process.exit(1);
  });
