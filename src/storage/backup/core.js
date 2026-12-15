import { readStudyData } from './data.js';
import { encodeBackup, decodeBackup, toImportable, summarizeData } from './format.js';
import { linesToBlob, blobToLines, isGzip } from './gzip.js';

/** Hash del contenido (sin la cabecera, que cambia con la fecha): sirve para no repetir puntos idénticos. */
async function hashLines(lines) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(lines.slice(1).join('\n')));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Foto completa de la base como respaldo comprimido. */
export async function createBackupBlob(backend, { appVersion, originId, now, compress } = {}) {
  const data = await readStudyData(backend);
  const { lines, counts } = encodeBackup(data, { appVersion, originId, now });
  const [blob, hash] = [await linesToBlob(lines, compress === undefined ? {} : { compress }), await hashLines(lines)];
  return { blob, counts, hash, summary: summarizeData(data, { originId }) };
}

/** Lee, verifica (gzip, conteos y anti-trampas) y prepara un respaldo para importarlo. */
export async function readBackupBlob(blob, options) {
  const decoded = decodeBackup(await blobToLines(blob));
  return toImportable(decoded, options);
}

/** ¿Hay algo que perder en estos datos? */
export const isEmptySummary = (summary) =>
  !summary || !(summary.subjects || summary.exams || summary.profiles || summary.sessions || summary.claims || summary.totalBlocks);

/** Solo la cabecera (primera línea), sin descomprimir todo. null si no es un respaldo de Safad legible. */
export async function readBackupHeader(blob) {
  try {
    let stream = blob.stream();
    if (await isGzip(blob)) stream = stream.pipeThrough(new DecompressionStream('gzip'));
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    while (!text.includes('\n') && text.length < 65536) {
      const { value, done } = await reader.read();
      if (done) break;
      text += value;
    }
    reader.cancel().catch(() => {});
    const header = JSON.parse(text.split('\n')[0]);
    return header?.t === 'header' && header.format === 'safad-backup' ? header : null;
  } catch {
    return null;
  }
}

/** ¿Es un archivo `.safad` (comprimido o no)? Si no, se trata como el JSON de versiones anteriores. */
export async function looksLikeSafadBackup(blob) {
  if (await isGzip(blob)) return true;
  return (await blob.slice(0, 16).text()).startsWith('{"t":"header"');
}

/** Resumen de los datos actuales, para compararlos con los de un archivo antes de sobrescribirlo. */
export async function summarizeBackend(backend) {
  return summarizeData(await readStudyData(backend));
}
