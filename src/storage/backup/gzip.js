/** Líneas <-> Blob comprimido con las APIs nativas (CompressionStream), en streaming por bloques. */
export const canCompress = () => typeof CompressionStream === 'function';

export async function linesToBlob(lines, { compress = canCompress() } = {}) {
  const encoder = new TextEncoder();
  let next = 0;
  const source = new ReadableStream({
    pull(controller) {
      if (next >= lines.length) {
        controller.close();
        return;
      }
      let chunk = '';
      while (next < lines.length && chunk.length < 65536) chunk += lines[next++] + '\n';
      controller.enqueue(encoder.encode(chunk));
    },
  });
  const stream = compress ? source.pipeThrough(new CompressionStream('gzip')) : source;
  const body = await new Response(stream).arrayBuffer();
  return new Blob([body], { type: compress ? 'application/gzip' : 'application/x-ndjson' });
}

export async function isGzip(blob) {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  return head[0] === 0x1f && head[1] === 0x8b;
}

/** Devuelve las líneas no vacías. El CRC de gzip hace fallar la lectura si el archivo está alterado. */
export async function blobToLines(blob) {
  let stream = blob.stream();
  if (await isGzip(blob)) {
    if (typeof DecompressionStream !== 'function') throw new Error('Este navegador no puede descomprimir el respaldo');
    stream = stream.pipeThrough(new DecompressionStream('gzip'));
  }
  let text;
  try {
    text = await new Response(stream).text();
  } catch {
    throw new Error('El archivo de respaldo está dañado: no se pudo descomprimir');
  }
  return text.split('\n').filter((line) => line.trim() !== '');
}
