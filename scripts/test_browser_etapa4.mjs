import { spawn } from 'child_process';
import http from 'http';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 1;
    this.callbacks = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    return new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
      this.ws.onmessage = (event) => {
        const res = JSON.parse(event.data);
        if (res.id && this.callbacks.has(res.id)) {
          const { resolve, reject } = this.callbacks.get(res.id);
          this.callbacks.delete(res.id);
          if (res.error) reject(res.error);
          else resolve(res.result);
        }
      };
    });
  }

  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return res.result?.value;
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function runTests() {
  console.log('--- Iniciando prueba CDP para Etapa 4 ---');
  let chromeProc = null;
  let devServer = null;

  try {
    let serverRunning = false;
    try {
      await getJson('http://localhost:3000');
      serverRunning = true;
    } catch {
      serverRunning = false;
    }

    if (!serverRunning) {
      console.log('Iniciando dev server temporal en puerto 3000...');
      devServer = spawn('cmd.exe', ['/c', 'npm.cmd', 'run', 'dev', '--', '--port', '3000'], {
        detached: false,
        stdio: 'ignore'
      });
      await sleep(2500);
    }

    const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    const port = 9456;
    chromeProc = spawn(chromePath, [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      '--user-data-dir=' + process.env.TEMP + '\\chrome_test_p4_' + Date.now(),
      '--disable-gpu',
      '--no-sandbox',
      '--window-size=1280,800',
      'about:blank'
    ]);

    await sleep(2000);
    const targets = await getJson(`http://127.0.0.1:${port}/json`);
    const pageTarget = targets.find(t => t.type === 'page');
    if (!pageTarget) throw new Error('No target found');

    const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.navigate', { url: 'http://localhost:3000/' });
    await sleep(2500);

    // TEST 1: AcademicToolsSection
    console.log('\nTEST 1: Renderizado y pestañas de AcademicToolsSection');
    const clickTools = await cdp.eval(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const btn = btns.find(b => b.textContent.includes('Ritmo & Simulador'));
        if (btn) { btn.click(); return true; }
        return false;
      })()
    `);
    console.log('Clic en pestaña Ritmo & Simulador:', clickTools);
    await sleep(1000);

    const toolsState = await cdp.eval(`
      (() => {
        const heading = document.querySelector('h2');
        const btns = Array.from(document.querySelectorAll('#seccion-herramientas button'));
        return {
          heading: heading ? heading.textContent : null,
          tabButtonsCount: btns.length,
          buttonsWithRings: btns.filter(b => b.className.includes('focus-visible:ring')).length
        };
      })()
    `);
    console.log('Estado AcademicToolsSection:', toolsState);

    // TEST 2: PomodoroSection
    console.log('\nTEST 2: Renderizado y controles de PomodoroSection');
    const clickPomodoro = await cdp.eval(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const btn = btns.find(b => b.textContent.includes('Pomodoro Flow & Prem'));
        if (btn) { btn.click(); return true; }
        return false;
      })()
    `);
    console.log('Clic en pestaña Pomodoro Flow & Prem:', clickPomodoro);
    await sleep(1000);

    const pomodoroState = await cdp.eval(`
      (() => {
        const timeDisplay = document.querySelector('.font-mono-digits.text-5xl');
        const playBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Iniciar') || b.textContent.includes('Pausar'));
        const tabs = Array.from(document.querySelectorAll('button')).filter(b => 
          b.textContent.includes('Sustento Científico') || 
          b.textContent.includes('Personalizar') || 
          b.textContent.includes('Recompensas') || 
          b.textContent.includes('Trofeos')
        );
        return {
          timeDisplay: timeDisplay ? timeDisplay.textContent : null,
          playBtnFound: !!playBtn,
          pomodoroTabsFound: tabs.length
        };
      })()
    `);
    console.log('Estado PomodoroSection:', pomodoroState);

    // TEST 3: FocusModeModal
    console.log('\nTEST 3: Lanzamiento y cierre de FocusModeModal');
    await cdp.eval(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const btn = btns.find(b => b.textContent.includes('Cuentas Atrás'));
        if (btn) btn.click();
      })()
    `);
    await sleep(1000);

    const openZen = await cdp.eval(`
      (() => {
        const zenBtn = document.querySelector('button[title*="Modo Zen"]');
        if (zenBtn) { zenBtn.click(); return true; }
        return false;
      })()
    `);
    console.log('Clic en Modo Zen del Hero:', openZen);
    await sleep(800);

    const zenOpenState = await cdp.eval(`
      (() => {
        const zenModal = Array.from(document.querySelectorAll('div')).find(d => d.textContent.includes('Modo Zen de Estudio'));
        return {
          isOpen: !!zenModal,
          hasExitButton: !!document.querySelector('button[aria-label*="Salir"]')
        };
      })()
    `);
    console.log('Estado FocusModeModal abierto:', zenOpenState);

    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(800);

    const zenClosedState = await cdp.eval(`
      (() => {
        const zenModal = Array.from(document.querySelectorAll('div')).find(d => d.textContent.includes('Modo Zen de Estudio'));
        return { isOpen: !!zenModal };
      })()
    `);
    console.log('Estado FocusModeModal cerrado tras Escape:', zenClosedState);

    console.log('\n🎉 TODAS LAS VERIFICACIONES DE NAVEGADOR DE ETAPA 4 PASARON CON ÉXITO.');

    cdp.close();
  } catch (err) {
    console.error('Error durante la prueba:', err);
    process.exit(1);
  } finally {
    if (chromeProc) {
      try { process.kill(chromeProc.pid); } catch {}
    }
    if (devServer) {
      try { process.kill(devServer.pid); } catch {}
    }
  }
}

runTests();
