// Captura de referencia por CDP con Chrome headless.
// Uso: node scripts/capture_pomodoro_reference.mjs <outDir>
// Requiere el legacy v2.12.7 servido en http://localhost:3018 y esta rama en http://localhost:3017
// (configuraciones "legacy-reference" y "pomo-legacy-style" de .claude/launch.json).
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const outDir = process.argv[2];
fs.mkdirSync(outDir, { recursive: true });
const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9455;
const profile = path.join(process.env.TEMP, 'pomo_capture_' + Date.now());
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const msgId = ++id;
    pending.set(msgId, { resolve, reject });
    ws.send(JSON.stringify({ id: msgId, method, params }));
  });
}
async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  return r.result?.value;
}
const clickText = (text, exact = false) => evaluate(`(() => {
  const els = [...document.querySelectorAll('button,[role=tab],a')];
  const el = els.find(e => ${exact ? 'e.textContent.trim() === ' + JSON.stringify(text) : 'e.textContent.includes(' + JSON.stringify(text) + ')'} && e.offsetParent !== null);
  if (!el) return false; el.click(); return true; })()`);

async function shot(name, width, height, fullPage = true) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await sleep(500);
  let clip;
  if (fullPage) {
    const m = await send('Page.getLayoutMetrics');
    const h = Math.min(6000, Math.ceil(m.cssContentSize.height));
    clip = { x: 0, y: 0, width, height: h, scale: 1 };
  }
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage, ...(clip ? { clip } : {}) });
  fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(r.data, 'base64'));
  console.log('ok', name);
}
async function load(url, width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await send('Page.navigate', { url });
  await sleep(2500);
}

async function run() {
  await sleep(1500);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result || {}); pending.delete(m.id); } };
  await send('Page.enable');

  const W = [[1400, 900, 'desktop'], [768, 1024, 'tablet'], [375, 812, 'mobile']];
  // Legacy v2.12.7
  for (const [w, h, tag] of W) {
    await load('http://localhost:3018/', w, h);
    await clickText('Pomodoro Flow'); await sleep(800);
    await shot(`legacy-main-${tag}`, w, h);
  }
  await load('http://localhost:3018/', 1400, 900);
  await clickText('Pomodoro Flow'); await sleep(800);
  for (const t of ['Ajustar', 'Premios', 'Logros']) {
    await clickText(t, true); await sleep(600);
    await shot(`legacy-panel-${t.toLowerCase()}-desktop`, 1400, 900);
  }
  await clickText('Modo Zen'); await sleep(900);
  await shot('legacy-zen-desktop', 1400, 900, false);

  // v3 (commit 51fb5d9)
  for (const [w, h, tag] of W) {
    await load('http://localhost:3017/', w, h);
    await clickText('Flow', true); await sleep(800);
    await shot(`v3-timer-${tag}`, w, h);
  }
  await load('http://localhost:3017/', 1400, 900);
  await clickText('Flow', true); await sleep(800);
  for (const [labels, f] of [[['Progreso', 'Mi progreso'], 'progress'], [['Colección'], 'collection']]) {
    for (const t of labels) { if (await clickText(t, true)) break; }
    await sleep(600);
    await shot(`v3-${f}-desktop`, 1400, 900);
  }
  // Hoja de perfiles y ajustes (v3.1)
  await clickText('Temporizador', true); await sleep(500);
  if (await clickText('Perfiles y ajustes')) {
    await sleep(700);
    await shot('v3-settings-desktop', 1400, 900, false);
    await evaluate(`document.querySelector('[aria-label="Cerrar ajustes"]')?.click()`);
    await sleep(400);
  }
  await clickText('Temporizador', true); await sleep(600);
  const zen = await evaluate(`(() => { const b = document.querySelector('button[aria-label="Abrir Modo Zen"]'); if (!b) return false; b.click(); return true; })()`);
  await sleep(900);
  if (zen) {
    await shot('v3-zen-desktop', 1400, 900, false);
    await shot('v3-zen-mobile', 375, 812, false);
  } else console.log('v3 zen button not found');
}

run().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { try { ws?.close(); } catch {} chrome.kill(); });
