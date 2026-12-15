// "Eliminar todos los datos" desde el menú: confirmación, borrado real y persistencia tras recargar.
// Uso: node scripts/test_browser_ui.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import { launchChrome, idbExpr } from './lib/cdp.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';

async function run() {
  const page = await launchChrome({ port: 9444 });
  const { evaluate, sleep } = page;
  let passed = 0;
  const ok = (message) => {
    passed += 1;
    console.log('OK  ' + message);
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
  const exams = async () => (await evaluate(idbExpr('exams'))).length;
  const dialog = "document.querySelector('[role=dialog]')";

  try {
    await page.load(appUrl);
    await openMenu();
    await click('Cargar exámenes de ejemplo');
    await sleep(600);
    assert.equal(await exams(), 4);

    await openMenu();
    await click('Eliminar todos los datos…');
    assert.match(await evaluate(dialog + '.innerText'), /irreversible/);
    await click('Cancelar', dialog);
    assert.equal(await exams(), 4);
    ok('pide confirmación y «Cancelar» no borra nada');

    await openMenu();
    await click('Eliminar todos los datos…');
    await click('Eliminar todos los datos', dialog);
    await sleep(1200);
    assert.equal(await exams(), 0);
    ok('al confirmar se borran los exámenes');

    await page.reload();
    assert.equal(await exams(), 0);
    assert.ok((await evaluate('document.body.innerText')).includes('Empieza con tu primera materia'));
    ok('tras recargar sigue vacío (no resucita nada)');

    assert.deepEqual(page.pageErrors, []);
    console.log('\nEliminar todo: ' + passed + ' comprobaciones superadas.');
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
