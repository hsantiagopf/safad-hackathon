import { launchChrome } from './lib/cdp.mjs';
import { zipSync, strToU8 } from 'fflate';
import assert from 'node:assert/strict';
const pdf = (text) => {
  const stream = 'BT /F1 12 Tf 30 90 Td (' + text + ') Tj ET';
  let data = '%PDF-1.4\n',
    xref = '';
  [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 250] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ].forEach((o, i) => {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n';
    data += i + 1 + ' 0 obj\n' + o + '\nendobj\n';
  });
  return strToU8(
    data +
      'xref\n0 6\n0000000000 65535 f \n' +
      xref +
      'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
      data.length +
      '\n%%EOF',
  );
};
const office = (path, text) =>
  zipSync({ [path]: strToU8('<w:document xmlns:w="urn:test"><w:p><w:t>' + text + '</w:t></w:p></w:document>') });
const files = {
  'guia.docx': office('word/document.xml', 'Derivadas'),
  'clase.pptx': office('ppt/slides/slide2.xml', 'Pendientes'),
  'notas.txt': strToU8('Matrices'),
  'libro.pdf': pdf('Funciones'),
  'scan.pdf': pdf(''),
};
const p = await launchChrome({ port: 9559 });
try {
  await p.load(new URL('../dist/Safad-Neural.html', import.meta.url).href);
  await p.evaluate('document.querySelector(".nn-btn").click()');
  await p.sleep(350);
  await p.evaluate(
    `(()=>{const f=document.querySelector('dialog input[type=file]'),d=new DataTransfer();for(const [name,bytes] of Object.entries(${JSON.stringify(Object.fromEntries(Object.entries(files).map(([n, v]) => [n, [...v]])))}))d.items.add(new File([new Uint8Array(bytes)],name));f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await p.sleep(2700);
  const result = await p.evaluate("document.querySelector('dialog')?.textContent");
  console.log(result?.slice(-500), p.pageErrors);
  for (const v of ['Derivadas', 'Pendientes', 'Matrices', 'Funciones', 'scan.pdf'])
    assert.ok(result.includes(v), v);
  await p.evaluate(
    `(()=>{const f=document.querySelector('dialog input[type=file]'),d=new DataTransfer();d.items.add(new File(['bad'],'otro.docx'));f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await p.sleep(400);
  assert.ok(
    await p.evaluate("document.querySelector('dialog').textContent.includes('Matrices')"),
    'Mantener selección al fallar',
  );
} finally {
  await p.close();
}
