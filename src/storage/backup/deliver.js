import { downloadBlob } from '../download.js';

/**
 * Entrega un respaldo al usuario: en pantallas táctiles, la hoja de compartir del sistema (Guardar en Archivos,
 * iCloud…); en el resto, o si no admite el archivo, una descarga. Devuelve 'shared', 'downloaded' o 'cancelled'.
 */
export async function deliverBlob(blob, name, { win = globalThis.window, download = downloadBlob } = {}) {
  const nav = win?.navigator;
  if (win?.matchMedia?.('(pointer: coarse)').matches && nav?.canShare && typeof File === 'function') {
    const file = new File([blob], name, { type: blob.type });
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: 'Respaldo de Safad' });
        return 'shared';
      } catch (error) {
        if (error.name === 'AbortError') return 'cancelled';
      }
    }
  }
  download(blob, name);
  return 'downloaded';
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

/** Resumen legible de un respaldo antes de restaurarlo. */
export function describeSummary(summary) {
  const parts = [
    ...(summary.subjects?[plural(summary.subjects,'materia','materias')]:[]),
    plural(summary.exams, 'examen', 'exámenes'),
    plural(summary.sessions, 'sesión de estudio', 'sesiones de estudio'),
    plural(summary.totalBlocks, 'bloque completado', 'bloques completados'),
  ];
  const date = summary.exportedAt ? new Date(summary.exportedAt) : null;
  const when = date && !Number.isNaN(date.getTime()) ? ' (guardado el ' + date.toLocaleString('es-ES') + ')' : '';
  return parts.join(', ') + when;
}
