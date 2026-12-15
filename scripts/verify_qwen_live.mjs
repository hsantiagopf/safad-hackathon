import assert from 'node:assert/strict';
import { launchChrome } from './lib/cdp.mjs';

// Solo bajo petición explícita. Hace una llamada real a Bedrock en preview.
assert.equal(process.argv[2], '--preview');
const p = await launchChrome({ port: 9564 });
try {
  await p.load('https://preview-i5ux--safad-hackathon.amplify.app/Safad-Neural.html');
  async function click(label) {
    assert.ok(await p.evaluate(`(() => {
      const button = [...document.querySelectorAll('button')].find(b =>
        b.offsetWidth && !b.disabled && b.innerText.trim().startsWith(${JSON.stringify(label)}));
      button?.click();
      return !!button;
    })()`), label);
    await p.sleep(300);
  }
  await click('Neural');
  await click('Nueva materia');
  await p.evaluate(`(() => {
    const field = document.querySelector('.nn input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'Biología celular');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await p.sleep(250);
  await click('Sin archivos');
  assert.equal(await p.evaluate('document.body.innerText.includes("Clave de acceso")'), false);
  assert.ok(await p.evaluate(`document.querySelector('dialog .nn-main')?.innerText.includes("Crear plan con IA")`));
  await click('Crear plan con IA');
  for (let i = 0; i < 53; i++) {
    if (await p.evaluate(`!!document.querySelector('dialog input[aria-label="Tema"], dialog [role="alert"]')`)) break;
    await p.sleep(1000);
  }
  const topics = await p.evaluate(`[...document.querySelectorAll('dialog input[aria-label="Tema"]')].map(i=>i.value)`);
  console.log(topics, await p.evaluate(`performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api/plan')).map(r=>r.responseStatus)`));
  assert.ok(topics.length >= 4, await p.evaluate('document.querySelector("dialog").innerText.slice(-240)'));
  await click('Guardar plan');
  assert.ok(await p.evaluate('document.body.innerText.includes("Biología celular")'));
  assert.deepEqual(p.pageErrors, []);
} finally {
  await p.close();
}
