// F5 E2E: exportar .safad.gz, borrar todo, deshacer, importar y puntos de restauración, en Chrome real.
// Uso: node scripts/verify_backup_browser.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import { launchChrome, idbExpr } from './lib/cdp.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';
const TOTAL = 100;

const seedExpr = `(async () => new Promise((resolve, reject) => {
  const req = indexedDB.open('safad');
  req.onerror = () => reject(req.error);
  req.onsuccess = () => {
    const db = req.result;
    const tx = db.transaction(['focusSessions', 'kv'], 'readwrite');
    for (let i = 1; i <= ${TOTAL}; i++) {
      const ts = Date.UTC(2026, 0, 1) + i * 86400000;
      tx.objectStore('focusSessions').put({ id: 'ses-' + String(i).padStart(4, '0'), timestamp: new Date(ts).toISOString(), ts, dayKey: new Date(ts).toISOString().slice(0, 10), minutes: 25, profileName: 'Clasico', intention: 'Bloque ' + i, xpEarned: 10, coinsEarned: 3, chestRarity: 'Comun' });
    }
    tx.objectStore('kv').put({ key: 'rewards', rev: 1, value: { economyVersion: 2, totalBlocksCompleted: ${TOTAL}, totalMinutesStudied: ${TOTAL * 25}, xp: 1000, coins: 300 } });
    tx.oncomplete = () => { db.close(); resolve(true); };
  };
}))()`;

// Captura lo que se descargaría (sin escribir en la carpeta de descargas)
const captureExpr = `(() => {
  window.__blobs = [];
  window.__names = [];
  const create = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => { window.__blobs.push(blob); return create(blob); };
  HTMLAnchorElement.prototype.click = function () { window.__names.push(this.download); };
  window.__alerts = [];
  return true;
})()`;

async function run() {
  const page = await launchChrome({ port: 9479 });
  const { evaluate, sleep, dialogs } = page;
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
        /* la pagina esta recargando */
      }
      await sleep(200);
    }
    throw new Error('Tiempo agotado: ' + label);
  };
  const openMenu = async () => {
    await evaluate("document.querySelector('[aria-label=\"Abrir menú de opciones\"]').click()");
    await sleep(300);
  };
  const clickText = async (text, scope = 'document') => {
    const found = await evaluate(
      `(() => { const el = [...${scope}.querySelectorAll('button, [role=menuitem], [role=tab]')].find((e) => e.textContent.trim().includes(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`
    );
    assert.ok(found, 'no encontre "' + text + '"');
    await sleep(500);
  };
  const state = async () => {
    const exams = (await evaluate(idbExpr('exams'))) ?? [];
    const rewards = (await evaluate(idbExpr('kv', 'rewards')))?.value ?? {};
    const sessions = (await evaluate(idbExpr('focusSessions'))) ?? [];
    return {
      exams: exams.map(({ rev, updatedAt, ...e }) => e).sort((a, b) => (a.id < b.id ? -1 : 1)),
      sessions: sessions.length,
      blocks: rewards.totalBlocksCompleted ?? 0,
      xp: rewards.xp ?? 0,
      coins: rewards.coins ?? 0,
    };
  };
  const importBlob = async (blobExpr, name) => {
    await openMenu();
    await evaluate(`(() => {
      const input = document.querySelector('[role=menu] input[type=file]');
      const data = new DataTransfer();
      data.items.add(new File([${blobExpr}], ${JSON.stringify(name)}));
      input.files = data.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
  };
  const undoToast = "document.querySelector('[data-testid=\"undo-toast\"]')?.innerText ?? ''";
  const markPage = () => evaluate('window.__beforeReload = true');
  const waitReload = async (label) => {
    await waitFor("!window.__beforeReload && !!document.querySelector('[aria-label=\"Abrir menú de opciones\"]')", label);
    await sleep(800);
  };

  try {
    await page.load(appUrl);
    await openMenu();
    await clickText('Cargar exámenes de ejemplo');
    await sleep(600);
    await evaluate(seedExpr);
    await page.reload();
    const original = await state();
    assert.deepEqual([original.exams.length, original.sessions, original.blocks], [4, TOTAL, TOTAL]);

    // 1. Exportar
    await evaluate(captureExpr);
    await openMenu();
    await clickText('Exportar respaldo (.safad.gz)');
    await waitFor('window.__names.length === 1', 'descarga');
    const file = await evaluate(`(async () => {
      const head = new Uint8Array(await window.__blobs[0].slice(0, 2).arrayBuffer());
      const bytes = Array.from(new Uint8Array(await window.__blobs[0].arrayBuffer()));
      sessionStorage.setItem('e2e_backup', JSON.stringify(bytes));
      return { name: window.__names[0], magic: [head[0], head[1]], size: bytes.length };
    })()`);
    assert.match(file.name, /^safad_backup_\d{4}-\d{2}-\d{2}\.safad\.gz$/);
    assert.deepEqual(file.magic, [0x1f, 0x8b]);
    assert.ok((await evaluate(idbExpr('kv', 'backupStatus'))).value.lastExportAt);
    const usedWorker = await evaluate("performance.getEntriesByType('resource').some((e) => e.name.includes('backup.worker'))");
    ok('exporta un .safad.gz con las 100 sesiones (' + file.size + ' bytes, worker: ' + usedWorker + ')');
    const saved = "new Uint8Array(JSON.parse(sessionStorage.getItem('e2e_backup')))";

    // 2. Borrar todo y deshacer
    await openMenu();
    await clickText('Eliminar todos los datos…');
    await clickText('Eliminar todos los datos', "document.querySelector('[role=dialog]')");
    await waitFor(undoToast + ".includes('Deshacer')", 'aviso de deshacer');
    await sleep(500);
    const emptied = await state();
    assert.deepEqual([emptied.exams.length, emptied.sessions, emptied.blocks], [0, 0, 0]);
    await markPage();
    await clickText('Deshacer', "document.querySelector('[data-testid=\"undo-toast\"]')");
    await waitReload('recarga tras deshacer');
    assert.deepEqual(await state(), original);
    ok('borrar todo ofrece «Deshacer» y devuelve exámenes, historial y progreso idénticos');

    // 3. Borrar todo otra vez e importar el archivo
    await openMenu();
    await clickText('Eliminar todos los datos…');
    await clickText('Eliminar todos los datos', "document.querySelector('[role=dialog]')");
    await sleep(1500);
    assert.equal((await state()).exams.length, 0);
    await markPage();
    await importBlob(saved, 'respaldo.safad.gz');
    await waitReload('recarga tras importar');
    assert.deepEqual(await state(), original);
    assert.ok(dialogs.some((d) => d.includes('Restaurar este respaldo') && d.includes('4 exámenes, 100 sesiones')));
    ok('importar el .safad.gz tras borrar todo deja el mismo estado (con confirmación y resumen)');

    // 4. Un archivo cortado no cambia nada
    const dialogsBefore = dialogs.length;
    await markPage();
    await importBlob(saved + '.slice(0, 200)', 'roto.safad.gz');
    await sleep(1500);
    assert.ok(dialogs.slice(dialogsBefore).some((d) => d.includes('No se pudo importar') && d.includes('Tus datos no han cambiado')));
    assert.equal(await evaluate('window.__beforeReload === true'), true, 'no debe recargar');
    assert.deepEqual(await state(), original);
    ok('un archivo cortado se rechaza y los datos no cambian');

    // 5. Puntos de restauración
    await openMenu();
    await clickText('Puntos de restauración');
    await waitFor("document.querySelectorAll('[data-testid=\"restore-points\"] li').length > 0", 'lista de puntos');
    const points = await evaluate("[...document.querySelectorAll('[data-testid=\"restore-points\"] li')].map((li) => li.innerText)");
    assert.ok(points.some((p) => p.includes('Antes de borrar todo') && p.includes('4 exámenes')), points.join(' | '));
    ok('lista ' + points.length + ' puntos de restauración con su resumen');
    await markPage();
    await evaluate(`(() => {
      const li = [...document.querySelectorAll('[data-testid="restore-points"] li')].find((e) => e.innerText.includes('Antes de borrar todo'));
      [...li.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Restaurar').click();
    })()`);
    await waitReload('recarga tras restaurar un punto');
    assert.deepEqual(await state(), original);
    await waitFor(undoToast + ".includes('Punto de restauración aplicado')", 'aviso tras restaurar');
    ok('restaurar un punto recarga con esos datos y avisa');

    // 6. Importar un JSON anterior sigue funcionando y ofrece deshacer
    const json = JSON.stringify([{ id: 'solo-uno', subject: 'Química', title: 'Examen', targetDate: '2027-01-01T10:00:00.000Z', topics: [] }]);
    await importBlob(JSON.stringify(json), 'viejo.json');
    await waitFor(undoToast + ".includes('Backup importado')", 'aviso tras JSON');
    await sleep(600);
    assert.deepEqual((await state()).exams.map((e) => e.id), ['solo-uno']);
    await markPage();
    await clickText('Deshacer', "document.querySelector('[data-testid=\"undo-toast\"]')");
    await waitReload('recarga tras deshacer JSON');
    assert.deepEqual(await state(), original);
    ok('un backup .json antiguo se importa y se puede deshacer');

    // Si algo no se puede guardar: aviso fijo con «Exportar ahora» (sale de lo que hay en pantalla)
    const banner = "document.querySelector('[data-testid=\"storage-warning\"]')";
    await evaluate(captureExpr);
    await evaluate("IDBObjectStore.prototype.put = function () { throw new DOMException('lleno', 'QuotaExceededError'); }; true");
    await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
    await sleep(500);
    await evaluate("document.querySelector('[aria-label=\"Ocultar exámenes finalizados\"], [aria-label=\"Ocultando exámenes finalizados\"]').click()");
    await waitFor(banner + "?.innerText.includes('no se están guardando')", 'aviso de fallo de guardado');
    await clickText('Exportar ahora', banner);
    await waitFor('window.__names.length === 1', 'descarga desde el aviso');
    assert.match(await evaluate('window.__names[0]'), /^safad_backup_.*\.json$/);
    await page.reload();
    assert.deepEqual(await state(), original);
    ok('si no se puede guardar, el aviso fijo ofrece «Exportar ahora» y descarga lo que hay en pantalla');

    // 7. Base borrada por el navegador: la pantalla de recuperación importa el respaldo
    await evaluate("new Promise((resolve) => { const r = indexedDB.deleteDatabase('safad'); r.onsuccess = r.onerror = () => resolve(true); })");
    await page.reload();
    await waitFor("!!document.querySelector('[data-testid=\"recovery-screen\"]')", 'pantalla de recuperación');
    await markPage();
    await evaluate(`(() => {
      const input = document.querySelector('[data-testid="recovery-screen"] input[type=file]');
      const data = new DataTransfer();
      data.items.add(new File([${saved}], 'respaldo.safad.gz'));
      input.files = data.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitReload('recarga tras importar en recuperación');
    assert.deepEqual(await state(), original);
    ok('con la base borrada, la pantalla de recuperación restaura desde el archivo');

    // Una versión nueva sube el esquema en otra pestaña (va al final: la base queda en la versión 2)
    await evaluate("new Promise((resolve) => { const r = indexedDB.open('safad', 2); r.onsuccess = () => { r.result.close(); resolve(true); }; })");
    await waitFor(banner + "?.innerText.includes('Safad se actualizó')", 'aviso de versión nueva');
    assert.ok(await evaluate(`[...${banner}.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Recargar')`));
    ok('al subir el esquema en otra pestaña, suelta la base y ofrece «Recargar»');

    assert.deepEqual(page.pageErrors, []);
    console.log('\nF5 navegador: ' + passed + ' comprobaciones superadas.');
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
