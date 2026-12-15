import { spawn } from 'child_process';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9449;

const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  '--user-data-dir=' + process.env.TEMP + '\\chrome_audit_' + Date.now(),
  '--no-first-run',
  'about:blank'
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  await sleep(1500);
  const res = await fetch(`http://127.0.0.1:${port}/json`);
  const targets = await res.json();
  const pageTarget = targets.find((t) => t.type === 'page');
  if (!pageTarget) throw new Error('No page target found');
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

  let id = 1;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const data = JSON.parse(ev.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data.result);
      pending.delete(data.id);
    }
  };

  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    pending.set(curId, resolve);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise((resolve) => ws.onopen = resolve);
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await sleep(2500);

  // Initialize data if needed
  await send('Runtime.evaluate', {
    expression: `(() => {
      const data = localStorage.getItem("safad_parciales_countdown_data_v2");
      if (!data || data === '[]') {
        const optionsBtn = document.querySelector('header button[title*="copia de seguridad"]');
        if (optionsBtn) optionsBtn.click();
      }
    })()`
  });
  await sleep(400);
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const reset = btns.find(b => b.innerText.includes('Restablecer de fábrica'));
      if (reset) reset.click();
    })()`
  });
  await sleep(1000);

  console.log('=== TEST D: Tab Key Focusable Elements & Rings in Etapa 3 ===');
  const focusCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const focusableSelectors = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
      const root = document.querySelector('main') || document.body;
      const allFocusable = Array.from(root.querySelectorAll(focusableSelectors));
      
      const missingRing = allFocusable.filter(el => {
        const cls = el.className || '';
        return !cls.includes('focus-visible:ring');
      });

      return {
        totalFocusable: allFocusable.length,
        missingRingCount: missingRing.length,
        missing: missingRing.map(el => ({
          tag: el.tagName,
          ariaLabel: el.getAttribute('aria-label') || el.innerText?.slice(0, 20) || el.title,
          cls: el.className
        }))
      };
    })()`,
    returnByValue: true
  });
  console.log('Focusable Elements in Main:', JSON.stringify(focusCheck.result?.value, null, 2));

  console.log('\n=== TEST E: Extreme Long Titles in Grid and List (320px) ===');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const data = JSON.parse(localStorage.getItem("safad_parciales_countdown_data_v2") || "[]");
      if (data.length > 0) {
        data[0].title = "Examen Extraordinario de Mecánica Cuántica Avanzada, Ecuaciones Diferenciales Estocásticas y Teoría General de Relatividad con Aplicaciones Numéricas";
        data[0].classroom = "Edificio de Investigaciones Avanzadas y Postgrados - Aula Magna 102";
        localStorage.setItem("safad_parciales_countdown_data_v2", JSON.stringify(data));
      }
    })()`
  });
  // Navigate to refresh state with new data
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await sleep(2500);

  for (const view of ['grid', 'list']) {
    if (view === 'list') {
      await send('Runtime.evaluate', {
        expression: `document.querySelector('button[aria-label="Vista de lista"]')?.click()`
      });
      await sleep(400);
    }
    for (const width of [320, 360]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 700, deviceScaleFactor: 2, mobile: true });
      await sleep(400);

      const check = await send('Runtime.evaluate', {
        expression: `(() => {
          const cards = Array.from(document.querySelectorAll('.group'));
          const firstCard = cards[0];
          const titleEl = firstCard?.querySelector('h3, h4');
          const cardRect = firstCard?.getBoundingClientRect();
          const titleRect = titleEl?.getBoundingClientRect();

          const overflows = Array.from(document.querySelectorAll('.space-y-8 *, .space-y-3 *')).filter(el => {
            const r = el.getBoundingClientRect();
            return r.right > ${width} + 1;
          }).map(el => ({
            tag: el.tagName,
            cls: el.className?.slice(0, 40),
            right: Math.round(el.getBoundingClientRect().right),
            text: el.innerText?.slice(0, 25)
          }));

          return {
            view: '${view}',
            width: ${width},
            titleFound: !!titleEl,
            cardWidth: cardRect ? Math.round(cardRect.width) : 0,
            titleWidth: titleRect ? Math.round(titleRect.width) : 0,
            overflowsCount: overflows.length,
            overflows: overflows.slice(0, 5)
          };
        })()`,
        returnByValue: true
      });
      console.log(`Long title ${view} at ${width}px:`, check.result?.value);
    }
  }

  console.log('\n=== TEST F: Past Exam State & Toggle Complete ===');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const data = JSON.parse(localStorage.getItem("safad_parciales_countdown_data_v2") || "[]");
      if (data.length > 0) {
        data[0].targetDate = new Date(Date.now() - 3600000 * 24).toISOString();
        data[0].completed = false;
        localStorage.setItem("safad_parciales_countdown_data_v2", JSON.stringify(data));
        // Also pin this past exam so it becomes the HeroCountdown exam
        localStorage.setItem("safad_parciales_countdown_pinned_id_v2", data[0].id);
      }
    })()`
  });
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await sleep(2500);

  const pastCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const hero = document.querySelector('div.bg-surface-card');
      const cards = Array.from(document.querySelectorAll('.grid > .group, .space-y-3 > .group'));
      const firstCard = cards[0];
      return {
        heroText: hero?.innerText?.replace(/\\s+/g, ' ').slice(0, 150),
        cardText: firstCard?.innerText?.replace(/\\s+/g, ' ').slice(0, 150),
        heroHasPassedMessage: hero?.innerText?.includes('¡La fecha del examen ha llegado!'),
        cardHasFinalizado: firstCard?.innerText?.includes('Finalizado') || firstCard?.innerText?.includes('Examen concluido')
      };
    })()`,
    returnByValue: true
  });
  console.log('Past exam check (pending):', pastCheck.result?.value);

  // Now mark as completed and verify completed past banner
  await send('Runtime.evaluate', {
    expression: `(() => {
      const data = JSON.parse(localStorage.getItem("safad_parciales_countdown_data_v2") || "[]");
      if (data.length > 0) {
        data[0].completed = true;
        localStorage.setItem("safad_parciales_countdown_data_v2", JSON.stringify(data));
      }
    })()`
  });
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await sleep(2500);

  const completedPastCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const hero = document.querySelector('div.bg-surface-card');
      const cards = Array.from(document.querySelectorAll('.grid > .group, .space-y-3 > .group'));
      const firstCard = cards[0];
      return {
        heroHasCompletedSuccessMessage: hero?.innerText?.includes('¡Examen finalizado y completado con éxito!'),
        heroHasUnmarkButton: hero?.innerText?.includes('Desmarcar como completado'),
        cardHasCompletadoBadge: firstCard?.innerText?.includes('Completado')
      };
    })()`,
    returnByValue: true
  });
  console.log('Past exam check (completed):', completedPastCheck.result?.value);

  ws.close();
  chrome.kill();
}

run().catch(e => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});
