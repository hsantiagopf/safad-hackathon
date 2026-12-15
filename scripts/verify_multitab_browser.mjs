// F4 E2E: bloque en curso y dos pestanas en el mismo perfil.
// Uso: node scripts/verify_multitab_browser.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import { launchChrome, idbExpr } from './lib/cdp.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';
let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('OK  ' + name);
};

const helpers = (page) => ({
  text: () => page.evaluate('document.body.innerText'),
  click: async (text) => {
    const ok = await page.evaluate(
      "(() => { const el = [...document.querySelectorAll('button, [role=tab]')].find((e) => e.textContent.trim().startsWith(" + JSON.stringify(text) + ')); if (!el) return false; el.click(); return true; })()'
    );
    assert.ok(ok, 'no se encontro el boton: ' + text);
    await page.sleep(700);
  },
  clock: () => page.evaluate("document.querySelector('[role=timer]')?.innerText.trim().split(String.fromCharCode(10))[0] || ''"),
  menu: async (label) => {
    await page.evaluate('document.querySelector(\'button[aria-label="Abrir menú de opciones"]\').click()');
    await page.sleep(300);
    await page.evaluate("[...document.querySelectorAll('[role=\"menuitem\"]')].find((e) => e.textContent.includes(" + JSON.stringify(label) + ')).click()');
    await page.sleep(900);
  },
  elsewhere: () => page.evaluate('Boolean(document.querySelector(\'[data-testid="timer-elsewhere"]\'))'),
});
const toSeconds = (clock) => {
  const [m, s] = clock.replace('+', '').split(':').map(Number);
  return m * 60 + s;
};

async function run() {
  const a = await launchChrome({ port: 9477 });
  const A = helpers(a);
  try {
    await a.load(appUrl);
    const b = await a.openTab();
    const B = helpers(b);
    await b.load(appUrl);

    await check('un cambio de exámenes en A aparece en B sin recargar', async () => {
      await A.menu('Cargar exámenes de ejemplo');
      await b.sleep(800);
      await B.click('Materias');
      assert.ok((await B.text()).includes('Todos tus exámenes'), 'B no se entero');
    });

    await check('con un bloque corriendo en A, B avisa y no puede iniciar otro', async () => {
      await A.click('Flow');
      await A.click('Iniciar enfoque Flow');
      await b.sleep(1500);
      await B.click('Flow');
      assert.equal(await B.elsewhere(), true, 'B no avisa');
      const before = await B.clock();
      await B.click('Iniciar enfoque Flow');
      await b.sleep(1500);
      assert.equal(await B.clock(), before, 'B arranco un segundo temporizador');
    });

    let elapsedClock;
    await check('"Continuar aqui" trae el bloque a B en pausa, con el mismo progreso; A pasa a avisar', async () => {
      await a.sleep(3000);
      await B.click('Continuar aquí');
      await b.sleep(1200);
      elapsedClock = await B.clock();
      assert.ok(toSeconds(elapsedClock) <= 52 * 60 - 3, 'B no trae el progreso: ' + elapsedClock);
      assert.equal(await B.elsewhere(), false);
      await a.sleep(600);
      assert.equal(await A.elsewhere(), true, 'A no avisa tras ceder');
      await b.sleep(1500);
      assert.equal(await B.clock(), elapsedClock, 'deberia estar en pausa');
    });

    await check('recargar a mitad de bloque lo restaura en pausa con el mismo tiempo', async () => {
      await b.reload();
      await B.click('Flow');
      assert.equal(await B.clock(), elapsedClock);
      const saved = await b.evaluate(idbExpr('session', 'activeBlock'));
      assert.equal(saved.value.mode, 'focus');
    });

    await check('al cerrar la pestana duena, la otra recupera el bloque', async () => {
      await a.closeTab(b);
      await a.sleep(3500);
      assert.equal(await A.elsewhere(), false, 'A sigue creyendo que hay otra');
      assert.equal(await A.clock(), elapsedClock);
    });

    const reset = () => a.evaluate("window.confirm = () => true; document.querySelector('button[aria-label=\"Reiniciar bloque\"]').click()");

    await check('reiniciar el bloque se guarda al instante', async () => {
      await reset();
      await a.sleep(300);
      await a.reload();
      await A.click('Flow');
      assert.equal(await A.clock(), '52:00', 'volvio el progreso reiniciado');
    });

    await check('una simulacion no se restaura como bloque real (ni resucita el anterior)', async () => {
      await A.click('Iniciar enfoque Flow');
      await a.sleep(2500);
      await a.evaluate('window.confirm = () => true; window.__testOvertimeGrace()');
      await a.sleep(1500);
      await a.reload();
      await A.click('Flow');
      assert.equal(await A.clock(), '52:00', 'la simulacion se restauro');
    });

    assert.deepEqual(a.pageErrors, []);
    console.log('\nF4 navegador: ' + passed + ' comprobaciones superadas.');
  } finally {
    await a.close();
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\nFALLO: ' + (err.stack || err.message));
    process.exit(1);
  });
