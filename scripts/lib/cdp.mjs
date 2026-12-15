// Arnés mínimo de Chrome headless por CDP para las pruebas E2E (con varias pestañas).
import { spawn } from 'child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connectTarget(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const pageErrors = [];
  const dialogs = [];
  let msgId = 1;
  let onLoad = null;

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      data.error ? reject(new Error(data.error.message)) : resolve(data);
    }
    if (data.method === 'Page.loadEventFired' && onLoad) {
      onLoad();
      onLoad = null;
    }
    if (data.method === 'Runtime.exceptionThrown') pageErrors.push(data.params.exceptionDetails?.text || 'excepcion');
    if (data.method === 'Page.javascriptDialogOpening') {
      dialogs.push(data.params.message);
      send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
  };
  await new Promise((resolve) => (ws.onopen = resolve));

  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error('evaluate fallo: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result?.result?.value;
  }
  async function waitLoad(action) {
    const done = new Promise((resolve) => (onLoad = resolve));
    await action();
    await done;
    await sleep(1800);
  }

  await send('Runtime.enable');
  await send('Page.enable');

  return {
    id: target.id,
    send,
    evaluate,
    sleep,
    pageErrors,
    dialogs,
    load: (url) => waitLoad(() => send('Page.navigate', { url })),
    reload: () => waitLoad(() => send('Page.reload')),
    disconnect() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    },
  };
}

// `headed` abre una ventana visible (para los diálogos nativos); `profile` reutiliza un perfil entre arranques.
export async function launchChrome({ port, headed = false, profile: givenProfile }) {
  const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const profile = givenProfile || (process.env.TEMP || '.') + '/safad_e2e_' + port + '_' + Date.now();
  const chrome = spawn(chromePath, [
    ...(headed ? ['--window-size=1100,800', '--window-position=40,40'] : ['--headless=new']),
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ]);
  const api = 'http://127.0.0.1:' + port;

  let target;
  for (let i = 0; i < 40 && !target; i++) {
    try {
      const targets = await (await fetch(api + '/json')).json();
      target = targets.find((t) => t.type === 'page');
    } catch {
      /* Chrome aun arrancando */
    }
    if (!target) await sleep(300);
  }
  if (!target) throw new Error('No se encontro la pagina de Chrome');

  const page = await connectTarget(target);
  const tabs = [page];

  return Object.assign(page, {
    pid: chrome.pid,
    /** Abre otra pestana en el mismo perfil (mismo almacenamiento). */
    async openTab() {
      const created = await (await fetch(api + '/json/new?about:blank', { method: 'PUT' })).json();
      const tab = await connectTarget(created);
      tabs.push(tab);
      return tab;
    },
    async closeTab(tab) {
      tab.disconnect();
      await fetch(api + '/json/close/' + tab.id);
      await sleep(300);
    },
    async close() {
      tabs.forEach((t) => t.disconnect());
      chrome.kill();
      await sleep(300);
    },
  });
}

/** Expresion que lee de la base `safad` sin crearla si no existe. key undefined => getAll. */
export const idbExpr = (store, key) =>
  '(async () => new Promise((resolve) => {' +
  " const req = indexedDB.open('safad');" +
  ' req.onupgradeneeded = () => req.transaction.abort();' +
  ' req.onerror = (e) => { e.preventDefault(); resolve(null); };' +
  ' req.onsuccess = () => { const db = req.result;' +
  '  const os = db.transaction(' + JSON.stringify(store) + ').objectStore(' + JSON.stringify(store) + ');' +
  '  const q = ' + (key === undefined ? 'os.getAll()' : 'os.get(' + JSON.stringify(key) + ')') + ';' +
  '  q.onsuccess = () => { db.close(); resolve(q.result ?? null); }; };' +
  '}))()';
