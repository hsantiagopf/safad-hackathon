// Primera ejecución y menú, en Chrome real con perfil limpio.
// Uso: node scripts/verify_empty_initial_state_browser.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import { launchChrome, idbExpr } from './lib/cdp.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';

async function run() {
  const page = await launchChrome({ port: 9445 });
  const { evaluate, sleep } = page;
  let passed = 0;
  const ok = (message) => {
    passed += 1;
    console.log('OK  ' + message);
  };
  const body = () => evaluate('document.body.innerText');
  const openMenu = async () => {
    await evaluate("document.querySelector('[aria-label=\"Abrir menú de opciones\"]').click()");
    await sleep(300);
  };

  try {
    await page.load(appUrl);
    assert.deepEqual(await evaluate(idbExpr('exams')), []);
    assert.equal(await evaluate("localStorage.getItem('safad_parciales_countdown_data_v2')"), null);
    assert.ok((await body()).includes('Empieza con tu primera materia'));
    ok('primera ejecución: sin exámenes, sin datos en localStorage y con la pantalla de bienvenida');

    await openMenu();
    const items = await evaluate("[...document.querySelectorAll('[role=menu] [role=menuitem]')].map((e) => e.textContent.trim())");
    for (const label of ['Nuevo examen', 'Exportar respaldo (.safad.gz)', 'Importar backup', 'Respaldo en disco', 'Puntos de restauración', 'Cargar exámenes de ejemplo', 'Eliminar todos los datos…']) {
      assert.ok(items.some((t) => t.includes(label)), 'falta en el menú: ' + label + ' · ' + items.join(' | '));
    }
    ok('el menú ofrece respaldo, puntos de restauración, ejemplos y borrado');

    await evaluate("[...document.querySelectorAll('[role=menuitem]')].find((e) => e.textContent.includes('Cargar exámenes de ejemplo')).click()");
    await sleep(800);
    await page.reload();
    assert.equal((await evaluate(idbExpr('exams'))).length, 4);
    await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
    await sleep(400);
    assert.ok((await body()).includes('Todos tus exámenes'));
    ok('lo que se añade sigue ahí tras recargar');

    assert.deepEqual(page.pageErrors, []);
    console.log('\nPrimera ejecución: ' + passed + ' comprobaciones superadas.');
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
