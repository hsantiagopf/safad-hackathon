import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchChrome } from './lib/cdp.mjs';
const p = await launchChrome({ port: 9548 });
const check = async (expr) => assert.ok(await p.evaluate(expr), expr);
const click = async (text) => {
  await check(
    `(()=>{const e=[...(document.querySelector('dialog[open]')||document).querySelectorAll('button')].find(x=>x.offsetWidth&&x.innerText.trim().startsWith(${JSON.stringify(text)}));if(!e)return false;e.click();return true})()`,
  );
  await p.sleep(250);
};
const fill = async (sel, value) => {
  await p.evaluate(
    `(()=>{const i=document.querySelector('${sel}');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(value)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
  await p.sleep(200);
};
async function shot(width, name) {
  await p.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 920,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await p.sleep(400);
  await check('document.documentElement.scrollWidth<=innerWidth+1');
  const { result } = await p.send('Page.captureScreenshot', { format: 'png' });
  await writeFile('dist-neural/' + name + '.png', Buffer.from(result.data, 'base64'));
}
try {
  await mkdir('dist-neural', { recursive: true });
  await p.load(process.argv[2] || new URL('../dist/Safad-Neural.html', import.meta.url).href);
  await check('!document.body.innerText.includes("Probar con cálculo")');
  await click('Materias');
  await click('Nueva materia');
  await fill('.nn input', 'Cálculo diferencial');
  await click('Sin archivos');
  await click((await p.evaluate('document.body.innerText.includes("Crear plan con IA")')) ? 'Preparar borrador sin IA' : 'Crear plan estándar');
  await fill('input[aria-label="Tema"]', 'Funciones y gráficas');
  await click('Volver');
  await click('Retomar borrador');
  await check('document.querySelector(\'input[aria-label="Tema"]\').value==="Funciones y gráficas"');
  await click('Guardar plan');
  await p.evaluate('document.querySelector(\'dialog button[aria-label="Cerrar"]\').click()');
  await p.sleep(250);
  await click('Materias');
  await check('document.body.innerText.includes("Aún no hay nada que planificar")');
  await click('Materias');
  await p.evaluate('document.querySelector(".nn-course").click()');
  await p.sleep(250);
  await click('Nuevo examen');
  await fill('#exam-title', 'Primer examen');
  await click('Funciones');
  await check('document.querySelector("#exam-subject").value==="Cálculo diferencial"');
  await p.evaluate('document.querySelector("#exam-title").form.requestSubmit()');
  await p.sleep(550);
  await p.reload();
  await click('Materias');
  await click('Ritmo del semestre');
  await click('Todas las materias');
  await check('document.body.innerText.includes("Tu semana")');
  await click('Simulador de nota');
  await check('document.querySelector("[role=tab][aria-selected=true]").innerText.includes("Simulador")');
  await click('Materias');
  await check('document.querySelectorAll(".nn-course").length===1');
  await shot(1280, 'Neural-integral');
  await shot(320, 'Neural-small');
  await shot(390, 'Neural-mobile');
  await click('Ver objetivo');
  await click('Registrar estudio');
  await p.evaluate(`[...document.querySelectorAll('.nn-row')].find((e) => e.innerText.includes('Funciones y gráficas'))?.click()`);
  await p.sleep(400);
  await click('Necesito practicar');
  await check('document.body.innerText.includes("repaso")||document.body.innerText.includes("practicar")');
  await p.evaluate('document.querySelector(".nn-course").click()');
  await p.sleep(200);
  await click('Funciones');
  await click('Iniciar Flow');
  await p.sleep(2800);
  await check('document.body.innerText.includes("Funciones")');
  await p.reload();
  await click('Flow');
  await check('document.body.innerText.includes("Funciones")');
  assert.deepEqual(p.pageErrors, []);
  console.log('OK Neural · materia, examen, agenda, repaso y sesión restaurada');
} catch (e) {
  console.error((await p.evaluate('document.body.innerText'))?.slice(-850), p.pageErrors);
  throw e;
} finally {
  await p.close();
}
