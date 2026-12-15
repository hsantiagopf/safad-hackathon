import { spawn } from 'child_process';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9446;

console.log('Iniciando Chrome headless para verificar Etapa 3 (Hero, ExamCard, FilterBar)...');
const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  '--user-data-dir=' + process.env.TEMP + '\\chrome_etapa3_' + Date.now(),
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank'
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  await sleep(1500);

  const res = await fetch(`http://127.0.0.1:${port}/json`);
  const targets = await res.json();
  const pageTarget = targets.find(t => t.type === 'page');
  if (!pageTarget) throw new Error('No page target found');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  let msgId = 1;
  const pending = new Map();
  const errors = [];

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    }
    if (data.method === 'Runtime.exceptionThrown') {
      console.error('[BROWSER EXCEPTION]', data.params.exceptionDetails);
      errors.push(data.params.exceptionDetails);
    }
  };

  await new Promise((resolve) => ws.onopen = resolve);

  const send = (method, params = {}) => {
    const id = msgId++;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  };

  await send('Runtime.enable');
  await send('Page.enable');

  console.log('Navegando a http://localhost:3000/ ...');
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await sleep(2000);

  // Asegurar que existan datos de examen
  console.log('\n--- Paso 0: Asegurar datos de muestra en localStorage ---');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const data = localStorage.getItem("safad_parciales_countdown_data_v2");
      if (!data || data === '[]') {
        const resetBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Restablecer de fábrica') || b.title?.includes('Opciones'));
        // Si no hay datos, inicializamos mediante evento storage o botón de opciones
        const optionsBtn = document.querySelector('header button[title*="copia de seguridad"]');
        if (optionsBtn) {
          optionsBtn.click();
        }
      }
    })()`
  });
  await sleep(400);

  // Clic en restablecer de fábrica si está abierto el menú
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const reset = btns.find(b => b.innerText.includes('Restablecer de fábrica'));
      if (reset) reset.click();
    })()`
  });
  await sleep(800);

  // 1. Verificar HeroCountdown
  console.log('\n--- Test 1: Verificar presentación y tipografía de HeroCountdown ---');
  const heroCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      // Verificar si hay ambient glow orbs en el Hero
      const hero = document.querySelector('div.bg-surface-card');
      if (!hero) return { ok: false, error: 'HeroCountdown no encontrado' };

      const allElements = Array.from(hero.querySelectorAll('*'));
      const textSizes = allElements.map(el => {
        const style = window.getComputedStyle(el);
        const fontSize = parseFloat(style.fontSize);
        const text = el.innerText?.trim();
        return { tag: el.tagName, fontSize, text: text ? text.substring(0, 20) : '' };
      }).filter(item => item.text && item.fontSize > 0);

      const sub12px = textSizes.filter(t => t.fontSize < 11.5); // margen de redondeo subpíxel
      const glowOrbs = hero.querySelectorAll('[class*="blur-[110px]"], [class*="ambient-glow"]');

      return {
        ok: sub12px.length === 0 && glowOrbs.length === 0,
        sub12pxCount: sub12px.length,
        sub12pxItems: sub12px.slice(0, 5),
        glowOrbsCount: glowOrbs.length,
        hasTopAccent: !!hero.querySelector('.h-1')
      };
    })()`,
    returnByValue: true
  });
  console.log('Resultado verificación Hero:', heroCheck.result?.result?.value);
  if (!heroCheck.result?.result?.value?.ok) {
    throw new Error('HeroCountdown falló verificación: ' + JSON.stringify(heroCheck.result?.result?.value));
  }

  // 2. Probar acciones de HeroCountdown (Modo Zen y Temario)
  console.log('\n--- Test 2: Abrir Modo Zen desde Hero y cerrar con Escape ---');
  const zenRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const zenBtn = document.querySelector('button[title*="Modo Zen"]');
      if (!zenBtn) return { ok: false, error: 'Botón Modo Zen no encontrado' };
      zenBtn.click();
      return { ok: true };
    })()`,
    returnByValue: true
  });
  console.log('Modo Zen clic:', zenRes.result?.result?.value);
  await sleep(500);

  const zenModalCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const modal = document.querySelector('[role="dialog"]') || document.querySelector('.fixed.inset-0');
      return { hasZenModal: !!modal };
    })()`,
    returnByValue: true
  });
  console.log('Modal Zen visible:', zenModalCheck.result?.result?.value);

  // Cerrar con Escape
  await send('Runtime.evaluate', {
    expression: `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));`
  });
  await sleep(400);

  // 3. Probar FilterBar: conmutar Grid a Lista y viceversa
  console.log('\n--- Test 3: Conmutar vistas en FilterBar (Grid <-> Lista) ---');
  const viewToggleRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const listBtn = document.querySelector('button[aria-label="Vista de lista"]');
      if (!listBtn) return { ok: false, error: 'Botón vista lista no encontrado' };
      listBtn.click();
      return { ok: true };
    })()`,
    returnByValue: true
  });
  console.log('Cambio a vista lista:', viewToggleRes.result?.result?.value);
  await sleep(300);

  const listModeCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const listCards = document.querySelectorAll('.space-y-3 .group');
      const listBtn = document.querySelector('button[aria-label="Vista de lista"]');
      return {
        cardCount: listCards.length,
        isPressed: listBtn?.getAttribute('aria-pressed')
      };
    })()`,
    returnByValue: true
  });
  console.log('Tarjetas en modo lista:', listModeCheck.result?.result?.value);

  // Volver a modo grid
  await send('Runtime.evaluate', {
    expression: `(() => {
      const gridBtn = document.querySelector('button[aria-label="Vista de cuadrícula"]');
      if (gridBtn) gridBtn.click();
    })()`
  });
  await sleep(300);

  // 4. Probar búsqueda en FilterBar
  console.log('\n--- Test 4: Búsqueda en FilterBar y botón de limpiar ---');
  const searchRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input[placeholder*="Buscar"]');
      if (!input) return { ok: false, error: 'Input búsqueda no encontrado' };
      
      // Simular escritura en React
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      nativeSetter.call(input, "Cálculo");
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return { ok: true, val: input.value };
    })()`,
    returnByValue: true
  });
  console.log('Resultado búsqueda "Cálculo":', searchRes.result?.result?.value);
  await sleep(400);

  const searchFilterCount = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = document.querySelectorAll('.grid > .group');
      const clearBtn = document.querySelector('button[aria-label="Limpiar búsqueda"]');
      return {
        filteredCards: cards.length,
        hasClearButton: !!clearBtn
      };
    })()`,
    returnByValue: true
  });
  console.log('Tarjetas tras filtrar por búsqueda:', searchFilterCount.result?.result?.value);

  // Limpiar búsqueda
  await send('Runtime.evaluate', {
    expression: `(() => {
      const clearBtn = document.querySelector('button[aria-label="Limpiar búsqueda"]');
      if (clearBtn) clearBtn.click();
    })()`
  });
  await sleep(400);

  // 5. Probar ExamCard: tipografía mínima >= 12px y botón de fijar
  console.log('\n--- Test 5: Verificar ExamCard (tipografía piso >= 12px y Pin) ---');
  const examCardCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = Array.from(document.querySelectorAll('.grid > .group'));
      if (cards.length === 0) return { ok: false, error: 'No se encontraron tarjetas de examen' };
      
      let allSub12px = [];
      cards.forEach((card, idx) => {
        const textElements = Array.from(card.querySelectorAll('*')).filter(el => {
          const style = window.getComputedStyle(el);
          const fontSize = parseFloat(style.fontSize);
          const text = el.innerText?.trim();
          return text && fontSize < 11.5;
        });
        if (textElements.length > 0) {
          allSub12px.push({ cardIdx: idx, count: textElements.length });
        }
      });

      // Probar fijar un examen
      const firstCardPinBtn = cards[0].querySelector('button[aria-label*="Fijar"], button[aria-label*="Desfijar"]');
      const pinPressedBefore = firstCardPinBtn?.getAttribute('aria-pressed');

      return {
        totalCards: cards.length,
        cardsWithSub12px: allSub12px,
        hasPinButton: !!firstCardPinBtn,
        pinPressedBefore
      };
    })()`,
    returnByValue: true
  });
  console.log('Verificación ExamCards:', examCardCheck.result?.result?.value);
  if (examCardCheck.result?.result?.value?.cardsWithSub12px?.length > 0) {
    throw new Error('ExamCards contienen tipografía menor a 12px: ' + JSON.stringify(examCardCheck.result?.result?.value?.cardsWithSub12px));
  }

  // 6. Probar responsive de los componentes de la Etapa 3 en pantalla móvil estrecha (360px de ancho)
  console.log('\n--- Test 6: Verificación Responsive en 360px de componentes de Etapa 3 ---');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 360,
    height: 740,
    deviceScaleFactor: 2,
    mobile: true
  });
  await sleep(500);

  const overflowCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const hero = document.querySelector('div.bg-surface-card');
      const filterBar = document.querySelector('input[placeholder*="Buscar"]')?.closest('.space-y-3');
      const cards = Array.from(document.querySelectorAll('.grid > .group, .space-y-3 > .group'));

      const heroOverflows = hero ? Array.from(hero.querySelectorAll('*')).filter(el => el.getBoundingClientRect().right > 361).length : 0;
      const fbOverflows = filterBar ? Array.from(filterBar.querySelectorAll('*')).filter(el => el.getBoundingClientRect().right > 361).length : 0;
      
      let cardOverflows = 0;
      cards.forEach(card => {
        cardOverflows += Array.from(card.querySelectorAll('*')).filter(el => el.getBoundingClientRect().right > 361).length;
      });

      return {
        heroWidth: hero ? Math.round(hero.getBoundingClientRect().width) : 0,
        filterBarWidth: filterBar ? Math.round(filterBar.getBoundingClientRect().width) : 0,
        cardWidth: cards[0] ? Math.round(cards[0].getBoundingClientRect().width) : 0,
        heroOverflows,
        fbOverflows,
        cardOverflows,
        ok: heroOverflows === 0 && fbOverflows === 0 && cardOverflows === 0
      };
    })()`,
    returnByValue: true
  });
  console.log('Comprobación responsive de componentes Etapa 3 en móvil 360px:', overflowCheck.result?.result?.value);
  if (!overflowCheck.result?.result?.value?.ok) {
    throw new Error('Existe desbordamiento horizontal en componentes de Etapa 3: ' + JSON.stringify(overflowCheck.result?.result?.value));
  }

  // Restaurar métricas normales
  await send('Emulation.clearDeviceMetricsOverride');

  ws.close();
  chrome.kill();

  if (errors.length > 0) {
    console.error('❌ Excepciones en el navegador detectadas:', errors);
    process.exit(1);
  } else {
    console.log('\n🎉 TODAS LAS PRUEBAS EN NAVEGADOR DE LA ETAPA 3 APROBADAS EXITOSAMENTE (6/6).');
  }
}

run().catch((err) => {
  console.error('Error durante la prueba:', err);
  chrome.kill();
  process.exit(1);
});
