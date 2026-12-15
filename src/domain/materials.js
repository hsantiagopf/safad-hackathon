import { Unzip, UnzipInflate, strFromU8 } from 'fflate';

async function readPDF(bytes) {
  const [{ getDocument, GlobalWorkerOptions }, { default: worker }] = await Promise.all([
    import('pdfjs-dist/build/pdf.mjs'),
    import('pdfjs-dist/build/pdf.worker.mjs?raw'),
  ]);
  const url = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));
  GlobalWorkerOptions.workerSrc = url;
  const loading = getDocument({ data: bytes, isEvalSupported: false, stopAtErrors: true });
  try {
    const doc = await loading.promise;
    if (doc.numPages > 300) throw Error('Excede 300 páginas');
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      pages.push({ part: 'pág. ' + i, text: items.map((x) => (x.str || '') + (x.hasEOL ? '\n' : ' ')).join('') });
      page.cleanup();
    }
    return pages;
  } finally {
    await loading.destroy();
    URL.revokeObjectURL(url);
  }
}
function office(bytes, doc) {
  let total = 0;
  const pages = [];
  const zip = new Unzip((file) => {
    if (!(doc ? file.name === 'word/document.xml' : /^ppt\/slides\/slide\d+\.xml$/.test(file.name))) return;
    if (file.originalSize > 12000000 || pages.length >= 300) throw Error('Documento demasiado extenso');
    let chunks = [];
    file.ondata = (err, data, last) => {
      if (err) throw err;
      total += data.length;
      if (total > 12000000) throw Error('Excede 12 MB de texto descomprimido');
      chunks.push(data);
      if (!last) return;
      const raw = new Uint8Array(chunks.reduce((n, b) => n + b.length, 0));
      let offset = 0;
      for (const b of chunks) {
        raw.set(b, offset);
        offset += b.length;
      }
      const xml = strFromU8(raw);
      if (/<!DOCTYPE/i.test(xml)) throw Error('Documento no compatible');
      const tree = new DOMParser().parseFromString(xml, 'application/xml');
      const lines = Array.from(tree.getElementsByTagNameNS('*', 'p'), (p) =>
        Array.from(p.getElementsByTagNameNS('*', 't'), (x) => x.textContent).join(''),
      );
      const n = Number(file.name.match(/\d+/)?.[0] || 1);
      pages.push({ n, part: doc ? 'Documento' : 'Diapositiva ' + n, text: lines.join('\n') });
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 2048) zip.push(bytes.subarray(i, i + 2048), i + 2048 >= bytes.length);
  return pages.sort((a, b) => a.n - b.n);
}
export async function extractMaterials(files) {
  const valid = [],
    errors = [];
  if (files.length > 5 || files.reduce((n, f) => n + f.size, 0) > 20000000)
    return { valid, errors: ['Elige hasta 5 archivos y 20 MB en total.'] };
  for (const f of files) {
    try {
      const ext = f.name.split('.').pop().toLowerCase();
      if (!['txt', 'pdf', 'pptx', 'docx'].includes(ext)) throw Error();
      const bytes = new Uint8Array(await f.arrayBuffer());
      const pages =
        ext === 'txt'
          ? [{ text: new TextDecoder().decode(bytes), part: 'Texto' }]
          : ext === 'pdf'
            ? await readPDF(bytes)
            : office(bytes, ext === 'docx');
      if (!pages.length || pages.some((p) => !p.text.trim()))
        errors.push(f.name + ' contiene páginas sin texto. Pega los fragmentos que falten.');
      for (const { text, part } of pages)
        if (text.trim()) valid.push({ text: text.trim(), source: f.name + ' · ' + part });
    } catch {
      errors.push('No se pudo leer ' + f.name + '. Pega el texto o continúa sin archivo.');
    }
  }
  return { valid, errors };
}
