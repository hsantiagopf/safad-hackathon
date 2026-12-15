// F6 E2E: archivo vinculado (los selectores se sustituyen por handles de OPFS), escritura automática, reglas de no
// sobrescritura, permiso en pausa y recordatorio, en Chrome real.
// Uso: node scripts/verify_linked_backup_browser.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import { launchChrome, idbExpr } from './lib/cdp.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';
const FILE = 'safad-respaldo.safad.gz';

const readFile = (name) => `(async () => {
  const dir = await navigator.storage.getDirectory();
  const file = await (await dir.getFileHandle(${JSON.stringify(name)})).getFile();
  if (!file.size) return null;
  const text = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return { header: JSON.parse(text.split('\\n')[0]), text };
})()`;

/** Copia del respaldo como si lo hubiera escrito otro navegador. */
const otherOrigin = (target) => `(async () => {
  const dir = await navigator.storage.getDirectory();
  const source = await (await dir.getFileHandle(${JSON.stringify(FILE)})).getFile();
  const text = await new Response(source.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const lines = text.split('\\n');
  const header = JSON.parse(lines[0]);
  header.originId = 'otro-navegador';
  lines[0] = JSON.stringify(header);
  const blob = await new Response(new Blob([lines.join('\\n')]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const handle = await dir.getFileHandle(${JSON.stringify(target)}, { create: true });
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
  return true;
})()`;

const mockPicker = (kind, name) => `(async () => {
  const dir = await navigator.storage.getDirectory();
  const handle = await dir.getFileHandle(${JSON.stringify(name)}, { create: true });
  window.${kind === 'new' ? 'showSaveFilePicker' : 'showOpenFilePicker'} = async (options) => {
    window.__pickerOptions = options;
    return ${kind === 'new' ? 'handle' : '[handle]'};
  };
  return true;
})()`;

const hide = `(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.visibilityState;
  return true;
})()`;

async function run() {
  const page = await launchChrome({ port: 9481 });
  const { evaluate, sleep, send } = page;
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
  const panel = "document.querySelector('[data-testid=\"backup-panel\"]')";
  const openPanel = async () => {
    await openMenu();
    await click('Respaldo en disco');
    await waitFor('!!' + panel, 'panel');
  };
  const panelText = () => evaluate(panel + '.innerText');
  const kv = async (key) => (await evaluate(idbExpr('kv', key)))?.value;
  const examCount = async () => ((await evaluate(idbExpr('exams'))) ?? []).length;
  const handleName = async () => (await evaluate("(async () => new Promise((resolve) => { const r = indexedDB.open('safad'); r.onsuccess = () => { const q = r.result.transaction('handles').objectStore('handles').get('linkedBackup'); q.onsuccess = () => { r.result.close(); resolve(q.result?.name ?? null); }; }; }))()"));
    const toggleFilter = async () => {
      await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
      await sleep(500);
      return evaluate("(() => { const b = document.querySelector('[aria-label=\"Ocultar exámenes finalizados\"], [aria-label=\"Ocultando exámenes finalizados\"]'); b.click(); return true; })()");
    };
  const markPage = () => evaluate('window.__beforeReload = true');
  const waitReload = async (label) => {
    await waitFor("!window.__beforeReload && !!document.querySelector('[aria-label=\"Abrir menú de opciones\"]')", label);
    await sleep(1000);
  };

  try {
    await page.load(appUrl);
    if (!(await evaluate("typeof window.showSaveFilePicker === 'function' && typeof window.showOpenFilePicker === 'function'"))) {
      console.log('F6 navegador: OMITIDA (este navegador no tiene selectores de archivo; ver verify_mobile_browser.mjs).');
      return;
    }
    await openMenu();
    await click('Cargar exámenes de ejemplo');
    await sleep(600);

    // 1. Crear y vincular un archivo nuevo
    await openPanel();
    assert.match(await panelText(), /Sin respaldo todavía/);
    await evaluate(mockPicker('new', FILE));
    await click('Crear un archivo nuevo', panel);
    await waitFor(panel + ".innerText.includes('Respaldo automático en')", 'vinculado');
    const options = await evaluate('window.__pickerOptions');
    assert.equal(options.suggestedName, FILE);
    assert.deepEqual(options.types[0].accept, { 'application/gzip': ['.gz'] });
    const first = await evaluate(readFile(FILE));
    assert.equal(first.header.summary.exams, 4);
    assert.ok((await kv('backupStatus')).lastFileWriteAt);
    assert.equal(await handleName(), FILE);
    ok('vincular un archivo nuevo escribe el respaldo y guarda el handle');
    await evaluate(panel + ".querySelector('[aria-label=\"Cerrar\"]').click()");

    // 2. Escritura automática al ocultar la pestaña
    await toggleFilter();
    await sleep(600);
    const dirtyBefore = (await kv('backupStatus')).dirtySince;
    assert.ok(dirtyBefore, 'el cambio no quedó anotado como pendiente');
    await evaluate(hide);
    await sleep(1500);
    assert.equal((await kv('backupStatus')).dirtySince, null);
    const second = await evaluate(readFile(FILE));
    assert.notEqual(second.header.exportedAt, first.header.exportedAt);
    ok('tras un cambio, ocultar la pestaña pone el archivo al día');

    // 3. Tras recargar sigue vinculado
    await page.reload();
    await openPanel();
    assert.match(await panelText(), /Respaldo automático en safad-respaldo/);
    await evaluate(panel + ".querySelector('[aria-label=\"Cerrar\"]').click()");
    ok('tras recargar sigue vinculado');

    // 4. Borrar todo desvincula (no pisa el archivo con vacío)
    await openMenu();
    await click('Eliminar todos los datos…');
    await click('Eliminar todos los datos', "document.querySelector('[role=dialog]')");
    await sleep(1500);
    await evaluate(hide);
    await sleep(800);
    assert.equal(await handleName(), null);
    assert.equal((await evaluate(readFile(FILE))).header.summary.exams, 4);
    ok('borrar todo desvincula y el archivo conserva los 4 exámenes');

    // 5. Regla 1: vincular el respaldo existente con la base vacía pide confirmación y restaura
    await openPanel();
    await evaluate(mockPicker('existing', FILE));
    await click('Elegir un respaldo que ya tengo', panel);
    await waitFor("!!document.querySelector('[data-testid=\"link-conflict\"]')", 'confirmación');
    assert.match(await panelText(), /En el archivo: .*4 exámenes/);
    assert.equal((await evaluate(readFile(FILE))).header.summary.exams, 4, 'no escribe antes de confirmar');
    await markPage();
    await click('Restaurar desde este archivo y vincular', panel);
    await waitReload('recarga tras restaurar desde archivo');
    assert.equal(await examCount(), 4);
    assert.equal(await handleName(), FILE);
    ok('con la base vacía, elegir un respaldo pide confirmación y «Restaurar y vincular» recupera todo');

    // 6. Un respaldo de otro navegador: Cancelar no toca nada
    await evaluate(otherOrigin('otro.safad.gz'));
    await openPanel();
    await click('Desvincular', panel);
    await evaluate(mockPicker('existing', 'otro.safad.gz'));
    await click('Elegir un respaldo que ya tengo', panel);
    await waitFor("!!document.querySelector('[data-testid=\"link-conflict\"]')", 'confirmación de otro origen');
    assert.match(await panelText(), /otro navegador/);
    await click('Cancelar', panel);
    assert.equal(await handleName(), null);
    assert.equal((await evaluate(readFile('otro.safad.gz'))).header.originId, 'otro-navegador');
    await click('Elegir un respaldo que ya tengo', panel);
    await click('Sobrescribir archivo', panel);
    await waitFor(panel + ".innerText.includes('Respaldo automático en otro')", 'sobrescrito');
    assert.notEqual((await evaluate(readFile('otro.safad.gz'))).header.originId, 'otro-navegador');
    ok('un respaldo de otro origen exige elegir: «Cancelar» no toca nada y «Sobrescribir» sí escribe');
    await evaluate(panel + ".querySelector('[aria-label=\"Cerrar\"]').click()");

    // 7. Otro origen escribe en el archivo vinculado: no se pisa y se avisa
    await evaluate(otherOrigin('otro.safad.gz'));
    await toggleFilter();
    await sleep(600);
    await evaluate(hide);
    await waitFor("!!document.querySelector('[data-testid=\"backup-dot\"]')", 'punto rojo');
    assert.equal((await evaluate(readFile('otro.safad.gz'))).header.originId, 'otro-navegador');
    await openPanel();
    assert.match(await panelText(), /lo cambió otro origen/);
    await evaluate(panel + ".querySelector('[aria-label=\"Cerrar\"]').click()");
    ok('si otro origen cambió el archivo, no se sobrescribe y el indicador avisa');

    // 8. Permiso en pausa tras recargar y «Reanudar»
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (sessionStorage.getItem('e2e_paused')) {
        let granted = false;
        FileSystemFileHandle.prototype.queryPermission = async () => (granted ? 'granted' : 'prompt');
        FileSystemFileHandle.prototype.requestPermission = async () => { granted = true; return 'granted'; };
      }`,
    });
    await openPanel();
    await click('Desvincular', panel);
    await evaluate(mockPicker('new', 'pausa.safad.gz'));
    await click('Crear un archivo nuevo', panel);
    await waitFor(panel + ".innerText.includes('Respaldo automático en pausa')", 'vinculado pausa');
    await evaluate("sessionStorage.setItem('e2e_paused', '1')");
    await page.reload();
    await waitFor("!!document.querySelector('[data-testid=\"backup-paused\"]')", 'chip de pausa');
    await evaluate("document.querySelector('[data-testid=\"backup-paused\"]').click()");
    await waitFor("!document.querySelector('[data-testid=\"backup-paused\"]')", 'chip retirado');
    await evaluate("sessionStorage.removeItem('e2e_paused')");
    ok('sin permiso tras recargar aparece «en pausa · Reanudar» y reanudar lo quita');

    // 9. Recordatorio: una vez al día, solo sin archivo vinculado
    await openPanel();
    await click('Desvincular', panel);
    await evaluate(panel + ".querySelector('[aria-label=\"Cerrar\"]').click()");
    const old = new Date(Date.now() - 9 * 86400000).toISOString();
    await evaluate(`(async () => new Promise((resolve) => {
      const r = indexedDB.open('safad');
      r.onsuccess = () => {
        const tx = r.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put({ key: 'backupStatus', rev: 99, value: { dirtySince: '${old}', lastBackupAt: '${old}' } });
        tx.oncomplete = () => { r.result.close(); resolve(true); };
      };
    }))()`);
    await evaluate("sessionStorage.removeItem('safad_undo_offer')");
    await page.reload();
    await waitFor("!!document.querySelector('[data-testid=\"backup-nudge\"]')", 'recordatorio');
    assert.match(await evaluate("document.querySelector('[data-testid=\"backup-nudge\"]').innerText"), /una semana/);
    await page.reload();
    await sleep(1500);
    assert.equal(await evaluate("!!document.querySelector('[data-testid=\"backup-nudge\"]')"), false);
    ok('el recordatorio aparece tras una semana sin copia y no se repite el mismo día');

    // 10. El archivo desaparece: chip «Volver a vincular»
    await openPanel();
    await evaluate(mockPicker('new', 'perdido.safad.gz'));
    await click('Crear un archivo nuevo', panel);
    await waitFor(panel + ".innerText.includes('Respaldo automático en perdido')", 'vinculado perdido');
    await evaluate(panel + ".querySelector('[aria-label=\"Cerrar\"]').click()");
    await evaluate("(async () => { await (await navigator.storage.getDirectory()).removeEntry('perdido.safad.gz'); return true; })()");
    await toggleFilter();
    await sleep(600);
    await evaluate(hide);
    await waitFor("!!document.querySelector('[data-testid=\"backup-relink\"]')", 'chip de volver a vincular');
    assert.match(await evaluate("document.querySelector('[data-testid=\"backup-relink\"]').innerText"), /Volver a vincular/);
    await evaluate("document.querySelector('[data-testid=\"backup-relink\"]').click()");
    await waitFor(panel + "?.innerText.includes('Crear un archivo nuevo')", 'panel con opciones para vincular');
    ok('si el archivo desaparece aparece «Volver a vincular», que abre las opciones');

    // 11. Datos borrados pero la referencia al archivo sobrevive: recuperar desde él, sin que el vacío lo pise
    await evaluate(mockPicker('new', 'rescate.safad.gz'));
    await click('Crear un archivo nuevo', panel);
    await waitFor(panel + ".innerText.includes('Respaldo automático en rescate')", 'vinculado rescate');
    await evaluate(`new Promise((resolve) => {
      const r = indexedDB.open('safad');
      r.onsuccess = () => {
        const names = [...r.result.objectStoreNames].filter((n) => n !== 'handles');
        const tx = r.result.transaction(names, 'readwrite');
        for (const name of names) tx.objectStore(name).clear();
        tx.oncomplete = () => { r.result.close(); resolve(true); };
      };
    })`);
    await page.reload();
    await waitFor("!!document.querySelector('[data-testid=\"recovery-screen\"]')", 'recuperación');
    await waitFor("document.querySelector('[data-testid=\"recovery-screen\"]').innerText.includes('archivo vinculado (rescate')", 'botón del archivo vinculado');
    assert.equal((await evaluate(readFile('rescate.safad.gz'))).header.summary.exams, 4, 'el archivo sigue intacto');
    await markPage();
    await click('Restaurar desde el archivo vinculado', "document.querySelector('[data-testid=\"recovery-screen\"]')");
    await waitReload('recarga tras recuperar desde el archivo');
    assert.equal(await examCount(), 4);
    ok('en recuperación se puede restaurar desde el archivo vinculado');

    assert.deepEqual(page.pageErrors, []);
    console.log('\nF6 navegador: ' + passed + ' comprobaciones superadas.');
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
