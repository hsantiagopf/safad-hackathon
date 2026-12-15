// F3 E2E: "Ver mas" recorre el historial completo guardado en IndexedDB.
// Uso: node scripts/verify_history_browser.mjs [url]   (por defecto http://localhost:3042/)
import assert from 'node:assert/strict';
import { launchChrome } from './lib/cdp.mjs';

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

async function run() {
  const page = await launchChrome({ port: 9475 });
  const { evaluate, sleep } = page;
  const click = async (text) => {
    await evaluate("(() => { const seg = document.querySelector('.flow-segmented'); const el = [...(seg ? seg.querySelectorAll('button, [role=tab]') : []), ...document.querySelectorAll('button, [role=tab]')].find((e) => e.textContent.trim() === " + JSON.stringify(text) + '); el?.click(); return Boolean(el); })()');
    await sleep(500);
  };
  const rows = () => evaluate("document.querySelectorAll('section[aria-label=\"Historial de bloques\"] li').length");
  const sectionText = () => evaluate("document.querySelector('section[aria-label=\"Historial de bloques\"]').innerText");
  try {
    await page.load(appUrl);
    await evaluate(seedExpr);
    await page.reload();
    await click('Flow');
    await click('Progreso');

    assert.equal(await rows(), 8);
    assert.match(await sectionText(), /Mostrando 8 de 100/i);
    console.log('OK  muestra los 8 mas recientes y el total real (100), no la ventana de 30');

    let clicks = 0;
    while ((await sectionText()).includes('Ver más') && clicks < 10) {
      await click('Ver más');
      clicks += 1;
    }
    assert.equal(await rows(), TOTAL, 'faltan sesiones');
    const text = await sectionText();
    assert.ok(text.includes('Bloque 100') && text.includes('Bloque 1\n'), 'no llega a la mas antigua');
    assert.match(text, /Mostrando 100 de 100/i);
    console.log('OK  "Ver mas" recorre las 100 sin huecos y luego desaparece (' + clicks + ' pulsaciones)');
    assert.deepEqual(page.pageErrors, []);
    console.log('\nF3 navegador: 2 comprobaciones superadas.');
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
