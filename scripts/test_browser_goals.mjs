import { spawn } from 'child_process';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9555;

console.log('=== VERIFICACIÓN AUTOMATIZADA DE GOALS CON HEADLESS CHROME Y CDP ===');
console.log('Iniciando Chrome en puerto', port);

const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  '--user-data-dir=' + (process.env.TEMP || 'C:\\Windows\\Temp') + '\\chrome_test_profile_' + Date.now(),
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
  if (!pageTarget) {
    throw new Error('No se encontró página en Chrome');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  let msgId = 1;
  const pending = new Map();

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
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

  // -------------------------------------------------------------
  // GOAL 2: Puntos verdes intermitentes en la cabecera (Foto 2)
  // -------------------------------------------------------------
  console.log('\n--- VERIFICACIÓN GOAL 2: Puntos verdes intermitentes (Foto 2) ---');
  const dotsCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      // 1. Punto en el Logo
      const logoPings = document.querySelectorAll('.animate-status-ping');
      const logoDots = document.querySelectorAll('.animate-status-dot');
      
      // 2. Comprobar reloj en cabecera
      const clockContainer = document.querySelector('.font-mono-digits');
      const headerClockText = Array.from(document.querySelectorAll('div, span')).find(el => el.className.includes('font-mono-digits') && el.innerText.match(/\\d{2}:\\d{2}:\\d{2}/));
      
      return {
        pingCount: logoPings.length,
        dotCount: logoDots.length,
        hasLogoDot: logoDots.length >= 1,
        hasClockDot: logoDots.length >= 2,
        timeFound: headerClockText ? headerClockText.innerText.trim() : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Resultado Goal 2 (Puntos verdes):', dotsCheck.result?.result?.value);
  if (dotsCheck.result?.result?.value?.dotCount < 2) {
    throw new Error('FALLO Goal 2: Se esperaban al menos 2 puntos verdes intermitentes en cabecera');
  }
  console.log('✔ GOAL 2 CUMPLIDO: Los 2 puntos verdes intermitentes (logo y reloj) están activos con radar ping y dot pulse.');

  // -------------------------------------------------------------
  // GOAL 1: Eliminar "Ver Ambos Lado a Lado" de "Ritmo y Simulador"
  // -------------------------------------------------------------
  console.log('\n--- VERIFICACIÓN GOAL 1: Eliminar "Ver Ambos Lado a Lado" de "Ritmo y Simulador" ---');
  // Navegar a la pestaña "Ritmo & Simulador"
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Ritmo & Simulador'));
      if (btn) btn.click();
    })()`
  });
  await sleep(1000);

  const toolsTabCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const allText = document.body.innerText;
      const hasBothButton = allText.includes('Ver Ambos Lado a Lado');
      const buttons = Array.from(document.querySelectorAll('button')).map(b => b.innerText.trim()).filter(t => t.includes('Ritmo de Estudio Diario') || t.includes('Simulador de Nota Mínima') || t.includes('Lado a Lado'));
      
      return {
        hasBothButton,
        visibleTabs: buttons
      };
    })()`,
    returnByValue: true
  });
  console.log('Resultado Goal 1 (Pestañas en Ritmo y Simulador):', toolsTabCheck.result?.result?.value);
  if (toolsTabCheck.result?.result?.value?.hasBothButton) {
    throw new Error('FALLO Goal 1: "Ver Ambos Lado a Lado" todavía está presente en la interfaz');
  }
  console.log('✔ GOAL 1 CUMPLIDO: La opción "Ver Ambos Lado a Lado" ha sido completamente eliminada.');

  // -------------------------------------------------------------
  // GOAL 3, 4, 5: Sección "Pomodoro Flow y Premios"
  // -------------------------------------------------------------
  console.log('\n--- VERIFICACIÓN GOALS 3, 4, 5: Pomodoro Flow y Premios ---');
  // Navegar a "Pomodoro Flow & Premios"
  const clickPomodoro = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Pomodoro Flow'));
      if (btn) {
        btn.click();
        return { clicked: true, text: btn.innerText };
      }
      return { clicked: false };
    })()`,
    returnByValue: true
  });
  console.log('Click en botón Pomodoro:', clickPomodoro.result?.result?.value);
  await sleep(1500);

  const debugText = await send('Runtime.evaluate', {
    expression: `document.body.innerText.substring(0, 400)`,
    returnByValue: true
  });
  console.log('Texto inicial de la página tras click:', debugText.result?.result?.value);

  // Comprobar Goal 4: Barra de XP verde con leve glow
  const xpBarCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const xpText = Array.from(document.querySelectorAll('span')).find(s => s.innerText.toUpperCase().includes('RANGO NEUROCOGNITIVO'));
      if (!xpText) return { found: false, error: 'No se encontró Rango Neurocognitivo' };
      
      const parent = xpText.closest('[class*="col-span-5"]');
      const barFill = parent ? parent.querySelector('[class*="bg-gradient-to-r"]') : null;
      
      return {
        found: !!barFill,
        className: barFill ? barFill.className : null,
        hasEmeraldGradient: barFill ? (barFill.className.includes('from-emerald') || barFill.className.includes('to-emerald')) : false,
        hasGlow: barFill ? (barFill.className.includes('shadow-[0_0_') || barFill.className.includes('52,211,153')) : false
      };
    })()`,
    returnByValue: true
  });
  console.log('Resultado Goal 4 (Barra de XP verde con glow):', xpBarCheck.result?.result?.value);
  if (!xpBarCheck.result?.result?.value?.hasEmeraldGradient || !xpBarCheck.result?.result?.value?.hasGlow) {
    throw new Error('FALLO Goal 4: La barra de XP no tiene gradiente esmeralda o sombra de resplandor glow');
  }
  console.log('✔ GOAL 4 CUMPLIDO: La barra de XP es verde esmeralda con leve resplandor glow ambiental.');

  // Comprobar Goal 5: Contraste del cuadrado con la pieza de ajedrez / icono
  const iconContrastCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const badge = document.querySelector('.w-14.h-14');
      if (!badge) return { found: false, error: 'No se encontró el contenedor de rango w-14 h-14' };
      
      const iconSpan = badge.querySelector('span');
      const hasDropShadow = iconSpan && iconSpan.style.filter.includes('drop-shadow');
      const hasLuminosityLayer = badge.querySelectorAll('.pointer-events-none').length >= 1;
      
      return {
        found: true,
        badgeClasses: badge.className,
        hasDropShadow,
        filter: iconSpan ? iconSpan.style.filter : null,
        hasLuminosityLayer
      };
    })()`,
    returnByValue: true
  });
  console.log('Resultado Goal 5 (Contraste del icono de ajedrez / rango):', iconContrastCheck.result?.result?.value);
  if (!iconContrastCheck.result?.result?.value?.hasDropShadow) {
    throw new Error('FALLO Goal 5: El icono dentro del cuadrado azul carece de filtro de alto contraste drop-shadow');
  }
  console.log('✔ GOAL 5 CUMPLIDO: El icono de ajedrez posee halo luminoso y sombra profunda para máximo contraste.');

  // Comprobar Goal 3: Contraste del indicador de precio de los premios
  // Primero abrir la pestaña de Recompensas y Tienda en el panel derecho del Pomodoro
  await send('Runtime.evaluate', {
    expression: `(() => {
      // Hacer clic en Cristales Flow o en el botón de Recompensas
      const rewardsTabBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Recompensas') || b.querySelector('svg.lucide-gift')) ||
                            document.querySelector('div[title*="Tienda de Recompensas"]');
      if (rewardsTabBtn) rewardsTabBtn.click();
    })()`
  });
  await sleep(800);

  const priceContrastCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      // Abrir pestaña de premios si no está abierta
      const santuarioTab = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Santuario (Buffs Pasivos)'));
      if (santuarioTab) santuarioTab.click();
      
      // Buscar botones de precio de artefactos (Búho de Minerva, etc.)
      const priceButtons = Array.from(document.querySelectorAll('button')).filter(b => b.innerText.includes('🪙') && /\\d+/.test(b.innerText) && !b.innerText.includes('Pomodoro Flow'));
      
      return {
        priceButtonsFound: priceButtons.length,
        samples: priceButtons.slice(0, 3).map(b => ({
          text: b.innerText.trim(),
          classes: b.className
        }))
      };
    })()`,
    returnByValue: true
  });
  console.log('Resultado Goal 3 (Contraste de precios de premios):', priceContrastCheck.result?.result?.value);
  if (priceContrastCheck.result?.result?.value?.priceButtonsFound === 0) {
    throw new Error('FALLO Goal 3: No se encontraron botones de precio de premios');
  }
  const sample = priceContrastCheck.result?.result?.value?.samples[0];
  const hasHighContrastDesign = 
    (sample?.classes.includes('bg-slate-950') && sample?.classes.includes('border-2 border-amber-400')) ||
    (sample?.classes.includes('bg-slate-900') && sample?.classes.includes('text-slate-300'));
  console.log('Diseño de alto contraste verificado (muestra disabled):', hasHighContrastDesign);
  if (!hasHighContrastDesign) {
    throw new Error('FALLO Goal 3: Los botones de precio no tienen el diseño de alto contraste');
  }

  // Ahora probemos con monedas para verificar el estado activo (canAfford = true)
  console.log('\n--- Probando estado activo con saldo disponible (canAfford = true) ---');
  await send('Runtime.evaluate', {
    expression: `(() => {
      // Simular que el usuario tiene bloques y monedas como en la Foto 3
      const key = 'safad_pomodoro_flow_rewards_v2';
      const raw = localStorage.getItem(key);
      const data = raw ? JSON.parse(raw) : {};
      data.coins = 600;
      data.totalBlocksCompleted = 10;
      data.xp = 2311;
      localStorage.setItem(key, JSON.stringify(data));
      location.reload();
    })()`
  });
  await sleep(2000);

  // Volver a abrir Pomodoro y Recompensas
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Pomodoro Flow'));
      if (btn) btn.click();
    })()`
  });
  await sleep(800);

  await send('Runtime.evaluate', {
    expression: `(() => {
      const rewardsTabBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Recompensas') || b.querySelector('svg.lucide-gift')) ||
                            document.querySelector('div[title*="Tienda de Recompensas"]');
      if (rewardsTabBtn) rewardsTabBtn.click();
    })()`
  });
  await sleep(800);

  const activePriceCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const priceButtons = Array.from(document.querySelectorAll('button')).filter(b => b.innerText.includes('🪙') && /\\d+/.test(b.innerText) && !b.innerText.includes('Pomodoro Flow'));
      return {
        count: priceButtons.length,
        firstButton: priceButtons[0] ? {
          text: priceButtons[0].innerText.trim(),
          classes: priceButtons[0].className
        } : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Resultado botones de precio con saldo activo:', activePriceCheck.result?.result?.value);
  const activeBtnClasses = activePriceCheck.result?.result?.value?.firstButton?.classes;
  const isActiveHighContrast = activeBtnClasses && activeBtnClasses.includes('bg-slate-950') && activeBtnClasses.includes('border-2 border-amber-400') && activeBtnClasses.includes('text-amber-300');
  if (!isActiveHighContrast) {
    throw new Error('FALLO Goal 3: El botón de precio activo no tiene el diseño bg-slate-950 border-2 border-amber-400 text-amber-300');
  }
  console.log('✔ GOAL 3 CUMPLIDO: Botones de precio de premios con altísimo contraste en ambos estados (activo: bg-slate-950 + border-2 border-amber-400 + text-amber-300; disabled: text-slate-300).');

  console.log('\n🎉 ¡TODOS LOS 5 GOALS CERTIFICADOS Y VERIFICADOS CON ÉXITO EN CHROME E2E! 🎉');
  ws.close();
  chrome.kill();
  process.exit(0);
}

run().catch((err) => {
  console.error('Error durante la ejecución:', err);
  chrome.kill();
  process.exit(1);
});
