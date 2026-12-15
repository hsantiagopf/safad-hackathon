import { createBackupBlob, readBackupBlob } from './core.js';
import { DB_NAME } from '../schema.js';

/**
 * Ejecuta la compresión y la validación en un Web Worker cuando puede (sin bloquear la interfaz); si el worker no
 * está disponible o no carga, hace lo mismo en el hilo principal.
 */
export function createBackupClient({ store, dbName = DB_NAME, useWorker = typeof Worker !== 'undefined' }) {
  let worker = null;
  let broken = !useWorker || (typeof __NEURAL_ENTRY__ !== 'undefined' && __NEURAL_ENTRY__);
  let sequence = 0;
  const pending = new Map();

  function getWorker() {
    if (broken) return null;
    if (!worker) {
      try {
        worker = new Worker(new URL('./backup.worker.js', import.meta.url), { type: 'module' });
      } catch {
        broken = true;
        return null;
      }
      worker.onmessage = ({ data }) => {
        const request = pending.get(data.id);
        if (!request) return;
        pending.delete(data.id);
        if (data.ok) request.resolve(data.result);
        else request.reject(new Error(data.message));
      };
      worker.onerror = () => {
        broken = true;
        for (const request of pending.values()) request.reject(new Error('El proceso de respaldo no pudo arrancar'));
        pending.clear();
      };
    }
    return worker;
  }

  async function run(op, args, direct) {
    const target = getWorker();
    if (!target) return direct();
    try {
      return await new Promise((resolve, reject) => {
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        target.postMessage({ id, op, args });
      });
    } catch (error) {
      if (broken) return direct();
      throw error;
    }
  }

  return {
    export: (meta) => run('export', { dbName, ...meta }, () => createBackupBlob(store._internals.backend, meta)),
    read: (blob, { trusted = false } = {}) => run('read', { blob, trusted }, () => readBackupBlob(blob, { trusted })),
  };
}
