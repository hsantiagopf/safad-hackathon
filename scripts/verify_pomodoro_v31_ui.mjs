// Verificación de extremo a extremo del Pomodoro Flow v3.1 (inventario de paridad, fase 7).
// Recorre la interfaz real con Chrome headless por CDP, completa un bloque REAL de 15 min
// con tiempo virtual y guarda capturas en móvil y tablet.
//
// Uso: node scripts/verify_pomodoro_v31_ui.mjs [outDir] [url]
//   url por defecto: http://localhost:3040/ (npm run dev de Safad)
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { idbExpr } from './lib/cdp.mjs';

const outDir = process.argv[2] || path.join(process.env.TEMP || '.', 'pomodoro_v31_qa');
const appUrl = process.argv[3] || 'http://localhost:3040/';
fs.mkdirSync(outDir, { recursive: true });
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9466;
const profile = path.join(process.env.TEMP || '.', 'pomo_qa_' + Date.now());
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Tras activar el tiempo virtual, las esperas conceden presupuesto de tiempo virtual en vez de dormir
let virtualTime = false;
async function wait(ms) {
  if (!virtualTime) return sleep(ms);
  const done = waitEvent('Emulation.virtualTimeBudgetExpired', 60000);
  await send('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: ms });
  await done;
}

// Con tiempo virtual, IndexedDB solo avanza mientras queda presupuesto: un único presupuesto no garantiza que una
// lectura termine, y entonces quedaría pendiente para siempre. Se concede tiempo hasta que se resuelva.
async function evaluateWhileWaiting(expr, firstBudget) {
  let result;
  const settled = evaluate(expr).then(
    (value) => (result = { value }),
    (error) => (result = { error })
  );
  for (let i = 0; i < 40 && !result; i++) {
    await wait(i === 0 ? firstBudget : 500);
    await Promise.race([settled, sleep(50)]); // la respuesta llega en tiempo real
  }
  if (!result) throw new Error('La lectura no terminó con tiempo virtual: ' + expr.slice(0, 80));
  if (result.error) throw result.error;
  return result.value;
}

let ws;
let msgId = 0;
const pending = new Map();
const listeners = [];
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
function waitEvent(method, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout ' + method)), timeoutMs);
    listeners.push({ method, resolve: (p) => { clearTimeout(t); resolve(p); } });
  });
}

// ---------- helpers de página ----------
const clickText = (text, exact = true, scope = 'document') =>
  evaluate(`(() => {
    const els = [...${scope}.querySelectorAll('button,[role=tab],[role=radio],summary,label')];
    const el = els.find(e => ${exact ? `e.textContent.trim() === ${JSON.stringify(text)}` : `e.textContent.includes(${JSON.stringify(text)})`} && e.offsetParent !== null);
    if (!el) return false; el.click(); return true; })()`);
const clickSel = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
const textOf = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`);
const bodyText = () => evaluate('document.body.innerText');
const typeInto = (sel, value) =>
  evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false;
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true; })()`);
const submitForm = (sel) => evaluate(`(() => { const f = document.querySelector(${JSON.stringify(sel)}); if (!f) return false; f.requestSubmit(); return true; })()`);
async function key(code, keyName) {
  await evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: code === 'Space' ? 32 : code === 'Enter' ? 13 : 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: code === 'Space' ? 32 : code === 'Enter' ? 13 : 27 });
}
async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await wait(400);
}
async function shot(name, width, height, fullPage = true) {
  await viewport(width, height);
  let clip;
  if (fullPage) {
    const m = await send('Page.getLayoutMetrics');
    clip = { x: 0, y: 0, width, height: Math.min(7000, Math.ceil(m.cssContentSize.height)), scale: 1 };
  }
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage, ...(clip ? { clip } : {}) });
  fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(r.data, 'base64'));
}
async function noHorizontalScroll() {
  return evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1');
}

// ---------- registro de resultados ----------
const results = [];
function check(id, label, ok, detail = '') {
  results.push({ id, label, ok: !!ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} [${id}] ${label}${detail ? ` — ${detail}` : ''}`);
}

async function openFlow() {
  await clickText('Flow');
  await wait(500);
}

async function run() {
  await wait(1500);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m.result || m);
      pending.delete(m.id);
    } else if (m.method) {
      for (let i = listeners.length - 1; i >= 0; i--) {
        if (listeners[i].method === m.method) {
          listeners[i].resolve(m.params);
          listeners.splice(i, 1);
        }
      }
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await viewport(1400, 900);
  await send('Page.navigate', { url: appUrl });
  await wait(2500);
  // Los confirm() de abandono/reinicio se aceptan en la prueba
  await evaluate('window.confirm = () => true; true');
  await openFlow();

  console.log('\nCabina (Temporizador)');
  let t = await bodyText();
  check(25, 'Barra RPG: nivel, rango y XP', /Nivel 1/i.test(t) && /Iniciado del Enfoque/.test(t));
  check(27, 'Barra RPG: cristales', /Cristales/i.test(t));
  check(28, 'Barra RPG: combo', /Combo/i.test(t));
  check(29, 'Barra RPG: racha y bloques', /Racha/i.test(t) && await evaluate(`!!document.querySelector('[aria-label^="Racha"][title*="bloques"]')`));
  await typeInto('#flow-daily-goal', '120');
  await wait(300);
  t = await bodyText();
  check(16, 'Meta diaria editable en la barra RPG', /\/\s*120 min/.test(t) && await evaluate(`document.querySelector('#flow-daily-goal').value === '120'`));
  check(31, 'Píldora de fase dentro del anillo', /Superando inercia inicial/i.test(t));
  await clickSel('.science summary');
  await clickSel('.missions summary');
  await wait(200);
  t = await bodyText();
  check(32, 'Monitor de fase con texto científico', /Monitor de fase/i.test(t) && /norepinefrina/i.test(t));
  check(34, 'Bloque N de M', /Bloque 1 de 3/.test(t));
  check(35, 'Sello del cofre con %', /Cofre protegido/.test(t));
  check(17, 'Misiones del día junto al reloj', /Misiones de hoy/i.test(t) && /Arranque Disciplinado/.test(t));

  await clickSel('.science summary');
  await clickSel('.missions summary');
  await shot('flow-desktop', 1440, 950, false);
  for (const [w,h] of [[1366,768],[1024,768],[768,1024],[375,812]]) {
    await shot('flow-'+w, w, h, false);
    const visible = await evaluate(`(() => {
      const nav = [...document.querySelectorAll('nav[aria-label="Secciones"]')]
        .find(el => getComputedStyle(el).position === 'fixed' && el.offsetHeight);
      const bottom = nav?.offsetHeight ? nav.getBoundingClientRect().top : innerHeight;
      return ['.controls button', '.chest-status'].every(selector => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return rect.height > 0 && rect.bottom <= bottom;
      });
    })()`);
    check('layout-' + w, 'Inicio y cofre visibles sin desbordamiento a ' + w + 'px', visible && await noHorizontalScroll());
  }
  await viewport(1400,900);

  // Perfiles
  await clickSel('[aria-controls="flow-profiles"]');
  await wait(200);
  await clickText('Micro-Sprint', false);
  await wait(200);
  check('7.1', 'El perfil seleccionado queda visible al cerrar el selector', /Micro-Sprint/.test(await textOf('.prefs')) && !(await evaluate("!!document.querySelector('#flow-profiles')")));
  await clickSel('[aria-controls="flow-profiles"]');
  await wait(400);
  t = await bodyText();
  check(7, 'Chips de perfil cambian el perfil y la línea «por qué»', /Micro-Sprint de Arranque:/.test(t) && /Enfoque\s*15m/.test(t));

  await clickSel('[aria-controls="flow-profiles"]');
  // Modos y guía de descanso
  await clickSel('[aria-label="Modo del temporizador"] button:nth-child(3)');
  await wait(300);
  check('1.2', 'NSDR muestra el descanso profundo y su guía', /Iniciar NSDR/.test(await bodyText()) && /Guía de descanso/i.test(await bodyText()));
  await evaluate(`(() => { const b = [...document.querySelectorAll('[aria-label="Modo del temporizador"] button')][1]; b.click(); return true; })()`);
  await wait(400);
  t = await bodyText();
  const tip1 = await evaluate(`document.querySelector('[aria-label="Guía de descanso"] h4')?.textContent || ''`);
  await clickText('Otro consejo');
  await wait(300);
  const tip2 = await evaluate(`document.querySelector('[aria-label="Guía de descanso"] h4')?.textContent || ''`);
  check(1, 'Cambiar a Pausa', /Descanso neuro-restaurador/i.test(t));
  check(33, 'Guía de descanso con «Otro consejo»', tip1 && tip2 && tip1 !== tip2, `${tip1} → ${tip2}`);
  await evaluate(`(() => { document.querySelectorAll('[aria-label="Modo del temporizador"] button')[0].click(); return true; })()`);
  await wait(400);

  // Intención y micro-metas
  await clickSel('button#flow-block-intention');
  await wait(150);
  await typeInto('input#flow-block-intention', 'Borrador');
  await clickSel('[aria-label="Cancelar edición"]');
  await wait(200);
  check('13.1', 'Cancelar mantiene la intención anterior', await evaluate(`document.querySelector('button#flow-block-intention').value === ''`));
  await clickSel('button#flow-block-intention');
  await wait(150);
  await typeInto('#flow-block-intention', 'Resolver 4 integrales por partes');
  await clickSel('button[aria-label="Guardar intención"]');
  await wait(200);
  await clickSel('.block-plan .add-task');
  await wait(150);
  await typeInto('input[aria-label="Nueva micro-meta"]', 'Meta de prueba QA');
  await submitForm('input[aria-label="Nueva micro-meta"]'.replace('input', 'form:has(input') + ')');
  await wait(300);
  t = await bodyText();
  check(13, 'Intención del bloque', (await evaluate(`document.querySelector('#flow-block-intention').value`)) === 'Resolver 4 integrales por partes');
  const addedGoal = /Meta de prueba QA/.test(t);
  await evaluate(`(() => { [...document.querySelectorAll('button[aria-label^="Completar:"]')].slice(0, 2).forEach(b => b.click()); return true; })()`);
  await wait(300);
  t = await bodyText();
  check(15, 'Bono de micro-metas para el cofre', /Al llegar a 00:00 · \+4 cristales/.test(t));
  await evaluate(`document.querySelector('button[aria-label="Eliminar micro-meta: Meta de prueba QA"]')?.click()`);
  await wait(300);
  t = await bodyText();
  check(14, 'Micro-metas: añadir, marcar y borrar', addedGoal && !/Meta de prueba QA/.test(t));

  // Controles
  await clickText('+1 min');
  await wait(300);
  check(3, '+1 min amplía el bloque', /16:00/.test(await bodyText()));
  await clickText('Iniciar enfoque Flow', false);
  await wait(2300);
  t = await bodyText();
  check(2, 'Iniciar → botón «Pausar» y el reloj avanza', /Pausar/.test(t) && /15:5\d/.test(t));
  await clickText('Pausar', false);
  await wait(300);
  check(2.1, 'Pausar → «Continuar»', /Continuar/.test(await bodyText()));
  await clickSel('button[aria-label="Reiniciar bloque"]');
  await wait(400);
  t = await bodyText();
  check(4, 'Reiniciar bloque', /Iniciar enfoque Flow/.test(t) && /15:00/.test(t));
  const soundBefore = await evaluate(`document.querySelector('[aria-label="Modo del temporizador"]').parentElement.querySelector('button[aria-pressed][title*="sonido"]')?.getAttribute('aria-pressed')`);
  await evaluate(`document.querySelector('[aria-label="Modo del temporizador"]').parentElement.querySelector('button[aria-pressed][title*="sonido"]')?.click()`);
  await wait(200);
  const soundAfter = await evaluate(`document.querySelector('[aria-label="Modo del temporizador"]').parentElement.querySelector('button[aria-pressed][title*="sonido"]')?.getAttribute('aria-pressed')`);
  check(22, 'Sonido y Alerta Zen en la cabina', soundBefore !== soundAfter && /Alerta (Zen|Off)/.test(await bodyText()));
  await evaluate(`document.querySelector('[aria-label="Modo del temporizador"]').parentElement.querySelector('button[aria-pressed][title*="sonido"]')?.click()`);

  // Zen
  await clickSel('button[aria-label="Abrir Modo Zen"]');
  await wait(600);
  t = await textOf('[aria-label="Modo Zen"]');
  check(21, 'Modo Zen se abre', /Salir Zen/.test(t) && /15:00/.test(t));
  check(40, 'Zen: cristales y bloque en el pie', /Bloque 1 de/.test(t) && /💎/.test(t));
  await shot('qa-zen-mobile', 375, 812, false);
  await viewport(1400, 900);
  await key('Space', ' ');
  await wait(1500);
  const zenRunning = /Pausar/.test(await textOf('[aria-label="Modo Zen"]'));
  await key('Space', ' ');
  await wait(300);
  const zenPaused = /Continuar/.test(await textOf('[aria-label="Modo Zen"]'));
  await key('Escape', 'Escape');
  await wait(500);
  const zenClosed = !(await evaluate('!!document.querySelector(\'[aria-label="Modo Zen"]\')'));
  check(41, 'Atajos: Espacio pausa/reanuda en Zen, Esc sale', zenRunning && zenPaused && zenClosed);
  await clickSel('button[aria-label="Reiniciar bloque"]');
  await wait(300);

  console.log('\nHoja de perfiles y ajustes');
  await clickSel('.prefs button:last-child');
  await wait(500);
  t = await textOf('[aria-labelledby="pomo-settings-title"]');
  const evCount = await evaluate(`document.querySelectorAll('[aria-labelledby="pomo-settings-title"] .flow-ev').length`);
  check(39, 'Tarjetas de perfil con evidencia e «Ideal para»', evCount >= 6 && /Ideal para/.test(t), `${evCount} etiquetas`);
  await evaluate(`document.querySelector('[aria-labelledby="pomo-settings-title"] details summary')?.click()`);
  await wait(200);
  check(39.1, '«Ver la ciencia» despliega fuente y nota de evidencia', /Francesco Cirillo/.test(await textOf('[aria-labelledby="pomo-settings-title"]')));
  await shot('qa-settings-mobile', 375, 812, false);
  await viewport(1400, 900);
  await clickText('Personalizar');
  await wait(300);
  t = await textOf('[aria-labelledby="pomo-settings-title"]');
  check(8, 'Ajustes finos de duraciones', /Pausa larga NSDR/.test(t) && /Bloques por ciclo/.test(t));
  check(9, 'Interruptores (escudo, auto-inicio, sonido)', /Escudo de flow/.test(t) && /Iniciar descansos automáticamente/.test(t) && /Efectos de sonido/.test(t));
  check(10, 'Cortesía de overtime configurable', /Cuenta atrás de cortesía/.test(t) && /Tiempo de espera/.test(t));
  await typeInto('#cfg-profile-name', 'Perfil QA');
  await submitForm('form:has(#cfg-profile-name)');
  await wait(400);
  await clickText('Perfiles');
  await wait(300);
  const savedProfile = /Perfil QA/.test(await textOf('[aria-labelledby="pomo-settings-title"]'));
  await evaluate(`document.querySelector('[aria-label="Eliminar perfil Perfil QA"]')?.click()`);
  await wait(300);
  check(12, 'Guardar y borrar perfil propio', savedProfile && !/Perfil QA/.test(await textOf('[aria-labelledby="pomo-settings-title"]')));

  console.log('\nSimulación, cortesía y cofre de demostración');
  await clickText('Personalizar');
  await wait(200);
  await clickText('Probar simulación', false);
  await wait(1300);
  t = await bodyText();
  check(6, 'Tarjeta de cortesía de overtime', /¡Bloque cumplido! Cofre desbloqueado/.test(t));
  check(11, 'Aviso de modo simulación', /Modo simulación: 0 XP y 0 cristales/.test(t));
  await key('Space', ' ');
  await wait(2300);
  t = await bodyText();
  check(6.1, 'Espacio en la cortesía pasa al tiempo extra', /\+00:0\d/.test(t));
  await clickText('Reclamar cofre', false);
  await wait(600);
  check(43, 'En simulación el cierre indica demostración', /Simulación de demostración/.test(await bodyText()) && /Bloque completado/.test(await bodyText()));
  await clickText('Terminar por hoy');
  await wait(400);
  await clickText('Flow');
  await wait(400);
  const coinsAfterSim = await evaluate(idbExpr('kv', 'rewards') + '.then((r) => r?.value?.coins || 0)');
  check(43.1, 'Simulación: 0 cristales ganados', coinsAfterSim === 0, `coins=${coinsAfterSim}`);
  if (/Salir de la prueba/.test(await bodyText())) await clickText('Salir de la prueba', false);
  await wait(300);
  // Cerrar el cofre con la X deja el bloque reclamado: se reinicia para empezar limpio
  await clickSel('button[aria-label="Reiniciar bloque"]');
  await wait(400);

  console.log('\nBloque real de 15 min con tiempo virtual');
  await clickSel('[aria-controls="flow-profiles"]');
  await wait(150);
  await clickSel('#flow-profiles [aria-describedby="flow-tip-micro_sprint_15_3"]');
  await wait(300);
  await evaluate(`(() => { [...document.querySelectorAll('button[aria-label^="Completar:"]')].slice(0, 2).forEach(b => b.click()); return true; })()`);
  const started = await clickText('Iniciar enfoque Flow', false);
  check('42.0', 'Bloque real listo para iniciar tras la simulación', started && /15:00/.test(await bodyText()));
  await wait(300);
  // Tiempo virtual en tramos de 20 s hasta que aparece la cortesía (el reloj de la app puede
  // contar 2 s por tick si detecta saltos, así que no se asume una duración exacta)
  let graceShown = false;
  virtualTime = true;
  for (let i = 0; i < 700 && !graceShown; i++) {
    // Tramos de 2 s: la cortesía dura 10 s de reloj (≈ 5 s virtuales si cuenta de 2 en 2)
    const budget = waitEvent('Emulation.virtualTimeBudgetExpired', 60000);
    await send('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: 2000 });
    await budget;
    // Con el tiempo virtual en pausa React aún no ha pintado la tarjeta: se detecta por el título
    graceShown = await evaluate(`document.title.includes('100% Cumplido')`);
    if (process.env.QA_DEBUG && i % 15 === 0) {
      console.log('    · t+' + (i * 2) + 's virtual →', await evaluate(`document.querySelector('[role=timer]')?.textContent + ' | ' + document.title`));
    }
  }
  await wait(700);
  t = await bodyText();
  const timerText = await evaluate(`document.querySelector('[role=timer]')?.textContent || ''`);
  check(42, 'El cofre solo se abre al llegar a 00:00 (cortesía tras 15 min)', graceShown && /¡Bloque cumplido! Cofre desbloqueado/.test(t) && timerText === '00:00', timerText);
  await key('Enter', 'Enter');
  await wait(800);
  t = await bodyText();
  check(5, 'Enter en la cortesía reclama el bloque', /Bloque completado/.test(t) && /Recompensa:/.test(t));
  await wait(6000);
  const breakdown = await evaluate(`document.querySelector('[aria-label="Cierre de la sesión"]')?.innerText || ''`);
  check(23, 'Cierre único con recompensa discreta', /Bloque completado/.test(breakdown) && /Recompensa:/.test(breakdown) && /Cofre/.test(breakdown), breakdown.replace(/\s+/g, ' ').slice(0, 120));
  const rewards = await evaluateWhileWaiting(idbExpr('kv', 'rewards') + '.then((r) => r?.value || {})', 1500);
  // El total incluye la rareza del cofre (aleatoria): se valida el mínimo de la economía v2 para 15 min.
  const blockCoins = Number((/Recompensa: \+(\d+) cristales/.exec(breakdown.replace(/\s+/g, ' ')) || [])[1]);
  check(
    47,
    'Economía v2 aplicada al bloque real',
    blockCoins >= 15 && rewards.coins >= blockCoins && rewards.economyVersion === 2,
    `bloque=${blockCoins} coins=${rewards.coins}`
  );
  await shot('qa-chest-desktop', 1400, 900, false);
  await clickText('Descansar');
  await wait(600);
  t = await bodyText();
  check(1.1, 'Tras el cofre empieza la pausa', /Descanso neuro-restaurador/i.test(t) && /Iniciar pausa|Pausar|Continuar pausa/.test(t));

  console.log('\nProgreso y Colección');
  await clickText('Progreso', true, "document.querySelector('.flow-segmented')");
  await wait(500);
  t = await bodyText();
  check(37, 'Logros con progreso (Ignición Sináptica desbloqueado)', /Ignición Sináptica/.test(t) && /Desbloqueado/.test(t));
  check(38, 'Historial con el bloque completado', /Resolver 4 integrales|Sesión de Enfoque/.test(t) && /15 min/.test(t));
  check(36, 'Probabilidades del cofre y pity', /Legendario garantizado en/.test(t) && /Épico/.test(t));
  check(20, 'Exportar / restaurar', /Exportar/.test(t) && /Restaurar/.test(t));
  check(26, 'Ruta de rangos', (await evaluate(`document.querySelectorAll('[aria-label="Ruta de rangos"] li').length`)) === 15);
  await shot('qa-progress-mobile', 375, 812);
  await viewport(1400, 900);
  await clickText('Colección', true, "document.querySelector('.flow-segmented')");
  await wait(500);
  await typeInto('#flow-new-reward-title', 'Día sin estudio');
  await wait(200);
  const tier = await evaluate(`document.querySelector('[role=radio][aria-checked=true]')?.textContent || ''`);
  await submitForm('form:has(#flow-new-reward-title)');
  await wait(400);
  t = await bodyText();
  check(19, 'Premio propio: tipo deducido y precio dentro del rango', /^Día libre/.test(tier) && /Día sin estudio\s*Día libre · ≈ 20 h de estudio/.test(t), tier);
  await clickText('Santuario de artefactos');
  await wait(300);
  check(18, 'Santuario de artefactos con coste en horas', /Búho de Minerva/.test(await bodyText()) && /h de estudio/.test(await bodyText()));
  await clickText('Premios reales');
  await wait(200);
  await shot('qa-collection-mobile', 375, 812);
  await viewport(1400, 900);

  console.log('\nBarra flotante');
  await clickText('Temporizador', true, "document.querySelector('.flow-segmented')");
  await wait(300);
  if (/Iniciar pausa|Continuar pausa/.test(await bodyText())) await clickText('Iniciar pausa', false);
  await clickText('Hoy');
  await wait(500);
  const floating = await evaluate(`(() => { const b = [...document.querySelectorAll('button[title="Volver al temporizador"]')][0]; return b ? b.innerText : ''; })()`);
  check(24, 'Barra flotante fuera de la vista Flow', /Pausa corta/i.test(floating), floating.replace(/\s+/g, ' '));
  await clickSel('button[title="Volver al temporizador"]');
  await wait(400);
  check(24.1, 'La barra flotante vuelve al temporizador', /Monitor de fase|Guía de descanso/i.test(await bodyText()));

  console.log('\nResponsive');
  for (const [w, h, tag] of [[375, 812, 'mobile'], [768, 1024, 'tablet']]) {
    await viewport(w, h);
    await clickText('Temporizador');
    await wait(300);
    check(`rwd-${tag}`, `Sin desplazamiento horizontal a ${w}px`, await noHorizontalScroll());
    await shot(`qa-timer-${tag}`, w, h);
  }
  await viewport(1400, 900);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length === 0 ? '🎉' : '⚠️'} ${results.length - failed.length}/${results.length} comprobaciones superadas`);
  fs.writeFileSync(path.join(outDir, 'qa-results.json'), JSON.stringify(results, null, 2));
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
