// Comprimir, descomprimir y validar fuera del hilo principal. Abre su propia conexión a la misma base.
import { openStudyDb } from '../db.js';
import { createIdbBackend } from '../backends/idbBackend.js';
import { createBackupBlob, readBackupBlob } from './core.js';

async function withBackend(dbName, fn) {
  const db = await openStudyDb({ name: dbName });
  const backend = createIdbBackend(db);
  try {
    return await fn(backend);
  } finally {
    backend.close();
  }
}

const operations = {
  export: ({ dbName, ...meta }) => withBackend(dbName, (backend) => createBackupBlob(backend, meta)),
  read: ({ blob, trusted }) => readBackupBlob(blob, { trusted }),
};

self.onmessage = async ({ data: { id, op, args } }) => {
  try {
    self.postMessage({ id, ok: true, result: await operations[op](args) });
  } catch (error) {
    self.postMessage({ id, ok: false, message: error.message });
  }
};
