// Verificación E2E del flujo de alcance v3 (temario opcional + pistas) con Chrome headless por CDP.
// Recorre: migración v2->v3 en carga, (a) inicio en frío, (b) pista informal, (c) cambios de última hora,
// progreso preservado (needsReview), vínculo Pomodoro <-> unidad y responsive con capturas.
//
// Uso: node scripts/verify_scope_ui.mjs [outDir] [url]
//   url por defecto: http://localhost:3040/ (npm run dev de Safad)
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const outDir = process.argv[2] || path.join(process.env.TEMP || '.', 'safad_scope_qa');
const appUrl = process.argv[3] || 'http://localhost:3040/';
fs.mkdirSync(outDir, { recursive: true });
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9467;
const profile = path.join(process.env.TEMP || '.', 'scope_qa_' + Date.now());
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
let msgId = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++msgId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'evaluate error');
  return r.result?.value;
}

// ---------- helpers de página ----------
const clickText = (text, exact = true) =>
  evaluate(`(() => {
    const els = [...document.querySelectorAll('button,[role=tab]')];
    const el = els.find(e => ${exact ? `e.textContent.trim() === ${JSON.stringify(text)}` : `e.textContent.includes(${JSON.stringify(text)})`} && e.offsetParent !== null);
    if (!el) return false; el.click(); return true; })()`);
const clickSel = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
const textOf = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`);
const setValue = (sel, value) =>
  evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
    el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
// Los exámenes viven en IndexedDB (en el orden guardado en kv.examOrder)
const stored = () =>
  evaluate(`new Promise((resolve) => {
    const req = indexedDB.open('safad');
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['exams', 'kv']);
      const exams = tx.objectStore('exams').getAll();
      const order = tx.objectStore('kv').get('examOrder');
      tx.oncomplete = () => {
        db.close();
        const byId = new Map(exams.result.map(({ rev, updatedAt, ...e }) => [e.id, e]));
        const ids = order.result?.value || [];
        resolve([...ids.map((id) => byId.get(id)).filter(Boolean), ...[...byId.values()].filter((e) => !ids.includes(e.id))]);
      };
    };
  })`);
/** Clic en un botón (por title) dentro del <li> cuyo texto contiene `liText`. */
const clickInLi = (liText, title) =>
  evaluate(`(() => {
    const li = [...document.querySelectorAll('li')].find(l => l.innerText.includes(${JSON.stringify(liText)}) && l.offsetParent !== null);
    const b = li && [...li.querySelectorAll('button')].find(x => x.title === ${JSON.stringify(title)});
    if (!b) return false; b.click(); return true; })()`);
/** Clic en el botón de unidad (o acción) dentro de la fila data-unit-id cuyo texto contiene `label`. */
const clickUnit = (label, actionText) =>
  evaluate(`(() => {
    const row = [...document.querySelectorAll('[data-unit-id]')].find(r => r.innerText.includes(${JSON.stringify(label)}));
    if (!row) return false;
    const btns = [...row.querySelectorAll('button')];
    const b = ${actionText ? `btns.find(x => x.textContent.trim() === ${JSON.stringify(actionText)})` : 'btns[0]'};
    if (!b) return false; b.click(); return true; })()`);
async function addSignal(kindLabel, effectLabel, lines, note = '') {
  if (!(await evaluate(`document.querySelector('[aria-controls="scope-signal-form"]').getAttribute('aria-expanded') === 'true'`))) {
    await clickSel('[aria-controls="scope-signal-form"]');
    await sleep(300);
  }
  await evaluate(`[...document.querySelectorAll('[aria-label="Fuente de la pista"] button')].find(b => b.textContent.trim() === ${JSON.stringify(kindLabel)}).click()`);
  await evaluate(`[...document.querySelectorAll('[aria-label="Efecto de la pista"] button')].find(b => b.textContent.trim() === ${JSON.stringify(effectLabel)}).click()`);
  await sleep(100);
  await setValue('[data-testid="signal-form"] textarea', lines.join('\n'));
  await setValue('[data-testid="signal-form"] input', note);
  await sleep(100);
  await evaluate(`document.querySelector('[data-testid="signal-form"]').requestSubmit()`);
  await sleep(400);
}
async function key(code, keyName, vk) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk });
}
async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await sleep(400);
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(r.data, 'base64'));
}
const noHorizontalScroll = () => evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1');

const results = [];
function check(id, label, ok, detail = '') {
  results.push({ id, label, ok: !!ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} [${id}] ${label}${detail ? ` — ${detail}` : ''}`);
}

const SEED = `(() => {
  const now = Date.now(); const at = (h) => new Date(now + h * 3600e3).toISOString();
  return JSON.stringify([
    { id: 'legacy', subject: 'Cálculo', title: 'Examen heredado', targetDate: at(100), createdAt: at(-200), color: 'indigo',
      topics: [ { id: 'l0', text: 'Integrales dobles', completed: true }, { id: 'l1', text: 'Jacobiano', completed: false } ],
      completed: false, archived: false },
    { id: 'cold', subject: 'Química', title: 'Examen sin temario', targetDate: at(60), createdAt: at(-2), color: 'emerald', completed: false, archived: false },
    { id: 'cold2', subject: 'Arte', title: 'Otro sin temario', targetDate: at(200), createdAt: at(-2), color: 'amber', completed: false, archived: false }
  ]);
})()`;

async function run() {
  await sleep(1500);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m.result || m);
      pending.delete(m.id);
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await viewport(1400, 900);
  await send('Page.navigate', { url: appUrl });
  await sleep(2000);
  if (appUrl.endsWith('/Safad-Neural.html')) {
    await viewport(375, 840);
    if (!await clickText('Nueva materia') || !await noHorizontalScroll()) throw new Error(await textOf('body'));
    await sleep(350);
    await shot('neural-mobile');
    console.log('OK Neural · creación móvil');
    return;
  }

  // Datos v2 sembrados antes de que la app los lea
  const seed = await evaluate(SEED);
  // Origen limpio (también IndexedDB) y solo los datos antiguos: así el arranque hace la migración real
  await send('Storage.clearDataForOrigin', { origin: new URL(appUrl).origin, storageTypes: 'all' });
  await evaluate(`localStorage.clear(); localStorage.setItem('safad_parciales_countdown_data_v2', ${JSON.stringify(seed)}); true`);
  await send('Page.reload');
  await sleep(2500);

  console.log('\nMigración en carga');
  let data = await stored();
  check('M1', 'localStorage migrado a schemaVersion 3 sin topics', data.length === 3 && data.every((e) => e.schemaVersion === 3 && !('topics' in e)));
  const legacy = data.find((e) => e.id === 'legacy');
  check('M2', 'Unidades heredadas conservan id y estado cubierto', legacy?.units.map((u) => `${u.id}:${u.status}`).join() === 'l0:covered,l1:pending');
  check('M3', 'Backup literal v2 guardado', (await evaluate(`localStorage.getItem('safad_parciales_countdown_data_v2_backup_pre_v3')`)) === seed);

  console.log('\n(a) Inicio en frío');
  await clickText('Materias');
  await sleep(800);
  const captures = await evaluate(`[...document.querySelectorAll('[data-testid="capture-item"]')].map(l => l.innerText)`);
  check('A1', 'Exámenes sin temas muestran "Definir el alcance"', captures.length === 2 && captures.every((t) => t.includes('Definir el alcance del examen')), `${captures.length} ítems`);
  const todayText = await textOf('#today-title');
  check('A2', 'El examen heredado sigue en el plan con su tema pendiente', (await evaluate('document.body.innerText')).includes('Jacobiano') && !!todayText);
  check('A3', 'Sin desplazamiento horizontal (escritorio)', await noHorizontalScroll());
  await shot('scope-estrategia-desktop');
  await clickInLi('Química', 'Añadir temas o pistas sobre lo que entra');
  await sleep(600);
  check('A4', '"Definir" abre el Temario con alcance sin definir', (await textOf('[data-testid="scope-state"]')).includes('Alcance sin definir'));

  console.log('\n(b) Pista informal');
  await addSignal('Compañeros', 'Entra', ['Series', 'Integrales'], 'dicen que entra lo del corte 2');
  let units = await evaluate(`[...document.querySelectorAll('[data-unit-id]')].map(r => r.innerText)`);
  check('B1', 'La pista crea las unidades', units.length === 2 && units[0].includes('Series') && units[1].includes('Integrales'));
  check('B2', 'Alcance provisional con pistas de baja fiabilidad', (await textOf('[data-testid="scope-state"]')).includes('Alcance provisional'));
  data = await stored();
  const sig = data.find((e) => e.id === 'cold').signals[0];
  check('B3', 'Señal persistida (peer, low, nota)', sig.kind === 'peer' && sig.reliability === 'low' && sig.text.includes('corte 2'));

  console.log('\n(c) Cambios de última hora y progreso preservado');
  await clickUnit('Integrales');
  await sleep(500);
  await addSignal('Profesor', 'No entra', ['Series']);
  await addSignal('Profesor', 'Entra con más peso', ['Integrales']);
  units = await evaluate(`[...document.querySelectorAll('[data-unit-id]')].map(r => r.innerText)`);
  const seriesRow = units.find((u) => u.includes('Series')) || '';
  const intRow = units.find((u) => u.includes('Integrales')) || '';
  check('C1', 'Exclusión del profesor gana a la pista de compañeros', seriesRow.includes('Fuera del examen'));
  check('C2', 'Unidad cubierta + énfasis => "repasar" sin perder progreso', intRow.includes('repasar'));
  data = await stored();
  const intUnit = data.find((e) => e.id === 'cold').units.find((u) => u.label === 'Integrales');
  check('C3', 'En almacenamiento sigue "covered"', intUnit?.status === 'covered' && !!intUnit.coveredAt);
  check('C4', '3 pistas en 36 h => alcance cambiante', (await textOf('[data-testid="scope-state"]')).includes('Alcance cambiante'));
  await clickSel('[aria-controls="scope-signal-form"]');
  await sleep(300);
  await shot('scope-temario-desktop');
  await key('Escape', 'Escape', 27);
  await sleep(500);

  console.log('\nPlan y vínculo Pomodoro');
  const planRow = await evaluate(`document.querySelector('[data-testid="neural-objective"]')?.innerText || ''`);
  check('P1', 'El plan de hoy incluye el repaso de la unidad enfatizada', planRow.includes('Integrales') && planRow.toLowerCase().includes('repaso'), planRow.replace(/\n/g, ' | '));
  const focused = await clickSel('[title="Empezar un bloque de enfoque con este tema"]');
  await sleep(800);
  const intention = await evaluate(`document.querySelector('#flow-block-intention')?.value || document.querySelector('main .nn-card b')?.textContent.split(' · ').at(-1)`);
  check('P2', 'Enfocarme lleva la unidad al Pomodoro como intención', focused && intention === 'Integrales', `intención: ${intention}`);

  console.log('\nResponsive (móvil)');
  await viewport(390, 844);
  await send('Page.reload');
  await sleep(2000);
  await clickText('Materias');
  await sleep(800);
  check('R1', 'Materias sin desplazamiento horizontal a 390px', await noHorizontalScroll());
  await shot('scope-estrategia-mobile');
  await clickInLi('Arte', 'Añadir temas o pistas sobre lo que entra');
  await sleep(600);
  await clickSel('[aria-controls="scope-signal-form"]');
  await sleep(400);
  check('R2', 'Temario con formulario de pista sin desplazamiento horizontal a 390px', await noHorizontalScroll());
  await shot('scope-temario-mobile');

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length === 0 ? '🎉' : '⚠️'} ${results.length - failed.length}/${results.length} comprobaciones superadas · capturas en ${outDir}`);
  fs.writeFileSync(path.join(outDir, 'scope-qa-results.json'), JSON.stringify(results, null, 2));
  if (failed.length) process.exitCode = 1;
}

run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    try {
      ws?.close();
    } catch {}
    chrome.kill();
  });
