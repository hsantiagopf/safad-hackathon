// F2 E2E: migracion de localStorage a IndexedDB en Chrome real (headless, CDP).
// Uso: node scripts/verify_storage_migration_browser.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launchChrome, idbExpr } from './lib/cdp.mjs';
import { generateInitialExams } from '../src/types/exam.js';
import { createPomodoroBackupPayload, getInitialRewardsState, getInitialTimerConfig, getTodayDateKey, REWARD_ECONOMY } from '../src/utils/pomodoro.js';
import { assertServesCurrentApp } from './lib/preflight.mjs';

const appUrl = process.argv[2] || 'http://localhost:3042/';
const EXAMS = 'safad_parciales_countdown_data_v2';
const REW = 'safad_pomodoro_flow_rewards_v2';
const PINNED = 'safad_parciales_countdown_pinned_id_v2';

// Ids propios (distintos de los de ejemplo): son los exámenes "del usuario"
const seedExams = generateInitialExams().reverse().map((e, i) => ({ ...e, id: 'legado-' + (i + 1), subject: 'Legado ' + (i + 1) }));
const seed = {
  [EXAMS]: JSON.stringify(seedExams),
  [PINNED]: seedExams[1].id,
  [REW]: JSON.stringify({
    ...getInitialRewardsState(),
    economyVersion: REWARD_ECONOMY.VERSION,
    totalBlocksCompleted: 3,
    totalMinutesStudied: 156,
    xp: 400,
    coins: 1200,
    lastStudyDate: getTodayDateKey(),
    sessionHistory: [1, 2, 3].map((i) => ({ id: 'ses-' + i, timestamp: new Date(Date.now() - i * 3600000).toISOString(), minutes: 52, xpEarned: 100, coinsEarned: 40, combo: 1 })),
  }),
};

const assertServesCurrentSource = () =>
  assertServesCurrentApp(appUrl, { sourceFile: 'src/storage/boot.js', sourceMarker: 'bootStorage' });

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('OK  ' + name);
};

async function run() {
  await assertServesCurrentSource();
  const page = await launchChrome({ port: 9471 });
  const { evaluate, sleep } = page;
  try {
    // Siembra los datos legados antes de que la app arranque por primera vez (una sola vez)
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source:
        "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); const seed = " +
        JSON.stringify(seed) +
        '; for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); }',
    });
    const text = () => evaluate('document.body.innerText');
    const ls = (key) => evaluate('localStorage.getItem(' + JSON.stringify(key) + ')');
    const kv = async (key) => (await evaluate(idbExpr('kv', key)))?.value;
    const all = (store) => evaluate(idbExpr(store));
    const clickMenuItem = async (label) => {
      await evaluate('document.querySelector(\'button[aria-label="Abrir menú de opciones"]\').click()');
      await sleep(300);
      await evaluate(
        "[...document.querySelectorAll('[role=\"menuitem\"]')].find((e) => e.textContent.includes(" + JSON.stringify(label) + ')).click()'
      );
      await sleep(900);
    };

    await check('primer arranque con datos antiguos: se migran y la app los muestra', async () => {
      await page.load(appUrl);
      await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
      await sleep(500);
      assert.ok((await text()).includes('Legado 1'), 'los exámenes migrados no aparecen');
      assert.equal((await all('exams')).length, 4);
      assert.equal((await kv('meta')).migration.from, 'localStorage');
      assert.equal(await kv('pinnedExamId'), seed[PINNED]);
      assert.equal((await kv('rewards')).coins, 1200);
      assert.equal((await all('focusSessions')).length, 3);
      assert.equal(await ls('safad_storage_engine'), 'idb:1');
    });

    await check('las claves antiguas quedan intactas (congeladas)', async () => {
      for (const [key, value] of Object.entries(seed)) assert.equal(await ls(key), value, key);
    });

    await check('"Cargar exámenes de ejemplo" AÑADE: no borra exámenes, fijado ni progreso; va a IndexedDB y persiste', async () => {
      await clickMenuItem('Cargar exámenes de ejemplo');
      assert.equal((await all('exams')).length, 8, 'se esperaban los 4 propios y los 4 de ejemplo');
      assert.match(page.dialogs.at(-1), /no se borra nada/i, 'la confirmacion no dice que hara');
      assert.equal((await kv('rewards')).coins, 1200, 'borro el progreso del Pomodoro');
      assert.equal((await all('focusSessions')).length, 3, 'borro el historial');
      assert.equal(await kv('pinnedExamId'), seed[PINNED], 'quito el examen fijado');
      assert.equal(await ls(EXAMS), seed[EXAMS], 'se escribio en localStorage');
      await clickMenuItem('Cargar exámenes de ejemplo');
      assert.equal((await all('exams')).length, 8, 'repetirlo duplico los ejemplos');
      await page.reload();
      await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
      await sleep(500);
      assert.ok((await text()).includes('Legado 1'), 'se perdieron los exámenes propios');
      assert.equal((await all('exams')).length, 8);
    });

    await check('aviso si una pestana con la version anterior sigue escribiendo', async () => {
      await evaluate("window.dispatchEvent(new StorageEvent('storage', { key: " + JSON.stringify(EXAMS) + ", newValue: '[]' }))");
      await sleep(300);
      assert.ok((await text()).includes('versión anterior de Safad'));
    });

    await check('base borrada: pantalla de recuperacion, sin escribir; "Restaurar la copia anterior" la reconstruye', async () => {
      await evaluate("(async () => new Promise((r) => { const q = indexedDB.deleteDatabase('safad'); q.onsuccess = () => r(true); q.onerror = () => r(false); }))()");
      await page.reload();
      assert.equal(await evaluate('Boolean(document.querySelector(\'[data-testid="recovery-screen"]\'))'), true);
      assert.equal(await kv('meta'), undefined, 'la pantalla de recuperacion no debe escribir');
      const loaded = page.sleep(3000);
      await evaluate("[...document.querySelectorAll('button')].find((e) => e.textContent.includes('Restaurar la copia anterior')).click()");
      await loaded;
      await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
      await sleep(500);
      assert.ok((await text()).includes('Legado 1'), 'no se restauraron los datos');
      assert.equal((await kv('rewards')).coins, 1200);
    });

    await check('importar un backup reemplaza los datos en IndexedDB y persiste', async () => {
      const rewards = { ...getInitialRewardsState(), totalBlocksCompleted: 2, totalMinutesStudied: 104, xp: 200, coins: 77 };
      const backup = {
        backupVersion: 2,
        exams: [{ id: 'imp-1', subject: 'Importada', title: 'Examen importado', targetDate: '2027-01-15T10:00:00.000Z', units: [], signals: [], schemaVersion: 3 }],
        pomodoro: createPomodoroBackupPayload({ config: getInitialTimerConfig(), customProfiles: [], rewards }),
      };
      const path = (process.env.TEMP || '.') + '/safad_f2_import_' + Date.now() + '.json';
      fs.writeFileSync(path, JSON.stringify(backup));
      await evaluate('document.querySelector(\'button[aria-label="Abrir menú de opciones"]\').click()');
      await sleep(300);
      const dom = await page.send('DOM.getDocument', {});
      const input = await page.send('DOM.querySelector', { nodeId: dom.result.root.nodeId, selector: 'label[role="menuitem"] input[type=file]' });
      await page.send('DOM.setFileInputFiles', { files: [path], nodeId: input.result.nodeId });
      await sleep(1500);
      fs.rmSync(path, { force: true });
      await page.reload();
      await evaluate("[...document.querySelectorAll('nav[aria-label=\"Secciones\"] button')].find((e) => e.textContent.trim() === 'Materias')?.click()");
      await sleep(500);
      assert.ok((await text()).includes('Importada'));
      assert.deepEqual((await all('exams')).map((e) => e.id), ['imp-1']);
      assert.equal((await kv('rewards')).coins, 77);
    });

    // Las escrituras de la UI no leen antes (revisiones en cache) y confirman al momento: resisten incluso esto
    await check('un cambio seguido de recarga en la MISMA tarea no se pierde', async () => {
      await evaluate('document.querySelector(\'button[aria-label="Abrir menú de opciones"]\').click()');
      await sleep(300);
      const reloaded = page.sleep(3000);
      await evaluate(
        "window.confirm = () => true; [...document.querySelectorAll('[role=\"menuitem\"]')].find((e) => e.textContent.includes('Cargar exámenes de ejemplo')).click(); location.reload();"
      );
      await reloaded;
      assert.equal((await all('exams')).length, 5, 'el cambio se perdio al recargar'); // el importado y los 4 de ejemplo
      assert.equal((await kv('rewards')).coins, 77);
    });

    await check('"Eliminar todos los datos" vacia la base y retira las claves antiguas', async () => {
      await clickMenuItem('Eliminar todos los datos');
      await evaluate("[...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Eliminar todos los datos' && e.getAttribute('role') !== 'menuitem').click()");
      await sleep(1200);
      await page.reload();
      assert.deepEqual(await all('exams'), []);
      assert.equal((await kv('rewards')).coins, 0);
      assert.equal((await all('focusSessions')).length, 0);
      assert.equal(await ls(EXAMS), null);
      assert.equal(await ls(REW), null);
    });

    await check('ninguna excepcion no controlada', async () => {
      assert.deepEqual(page.pageErrors, []);
    });
    console.log('\nF2 navegador: ' + passed + ' comprobaciones superadas.');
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
