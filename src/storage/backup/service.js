import { openDB } from 'idb';
import { KV_KEYS, DB_NAME, DB_VERSION } from '../schema.js';
import { createIdbBackend } from '../backends/idbBackend.js';
import { createBackupClient } from './client.js';
import { listCheckpoints, getCheckpoint, saveCheckpoint, deleteCheckpoint } from './checkpoints.js';
import { createBackupBlob, summarizeBackend, looksLikeSafadBackup, isEmptySummary } from './core.js';
import { readLegacyData, buildLegacyBackup } from '../migration/fromLocalStorage.js';
import { getTodayDateKey } from '../../utils/pomodoro.js';
import { canCompress } from './gzip.js';

/** Lock de todo lo que escribe respaldos (puntos de restauración y archivo vinculado). */
export const BACKUP_LOCK = 'safad:backup-file';

const memoryStorageFrom = (raw) => {
  const data = { ...raw };
  return {
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
};

export const backupFileName = (date = new Date()) =>
  'safad_backup_' + getTodayDateKey(date) + (canCompress() ? '.safad.gz' : '.safad.ndjson');

const isEmpty = ({ summary }) => isEmptySummary(summary);

/** Respaldos y puntos de restauración sobre un store ya inicializado. */
export function createBackupService({ store, appVersion = 'dev', client = createBackupClient({ store }) }) {
  const backend = () => store._internals.backend;

  async function originId() {
    let id = await store.settings.get(KV_KEYS.ORIGIN_ID);
    if (!id) {
      id = globalThis.crypto?.randomUUID?.() ?? 'origen-' + Math.random().toString(36).slice(2);
      await store.settings.setNow(KV_KEYS.ORIGIN_ID, id);
    }
    return id;
  }

  async function exportBlob() {
    await store.flush();
    return client.export({ appVersion, originId: await originId(), now: new Date() });
  }

  /** Estado del respaldo en disco: cuándo fue el último y con cuánto progreso. */
  const status = async () => (await store.settings.get(KV_KEYS.BACKUP_STATUS)) ?? {};
  async function updateStatus(patch) {
    const next = { ...(await status()), ...patch };
    await store.settings.setNow(KV_KEYS.BACKUP_STATUS, next);
    return next;
  }
  /** `via`: 'export' (descargado o compartido) o 'file' (archivo vinculado, solo tras cerrar la escritura). */
  const markBackedUp = (via, summary, now = new Date()) =>
    updateStatus({
      [via === 'file' ? 'lastFileWriteAt' : 'lastExportAt']: now.toISOString(),
      lastBackupAt: now.toISOString(),
      blocksAtBackup: summary?.totalBlocks ?? 0,
      dirtySince: null, // lo que cambie después vuelve a marcarlo
    });

  /** Guarda el estado actual como punto de restauración. Devuelve su id, o null si no hay nada que proteger. */
  const checkpoint = (kind) =>
    store.runExclusive(BACKUP_LOCK, async () => {
      const made = await exportBlob();
      if (isEmpty(made)) return null;
      return saveCheckpoint(backend(), { kind, ...made });
    });

  /** Reemplaza los datos conservando lo propio de este navegador (migración, origen, estado de respaldo). */
  async function replaceData(data) {
    await store.flush();
    // En recuperación no queda marca de migración: sin ella el siguiente arranque volvería a recuperación
    const saved = await store.settings.get(KV_KEYS.META);
    const meta = saved?.migration ? saved : { schema: 1, migration: { from: 'restore', at: new Date().toISOString() } };
    const own = { [KV_KEYS.ORIGIN_ID]: await originId() };
    const flags = await store.settings.get(KV_KEYS.FLAGS);
    if (flags !== undefined && flags !== null) own[KV_KEYS.FLAGS] = flags;
    // Lo restaurado aún no está respaldado en disco: el archivo vinculado se pondrá al día
    own[KV_KEYS.BACKUP_STATUS] = { ...(await status()), dirtySince: new Date().toISOString() };
    await store.importSnapshot({ ...data, settings: { ...data.settings, ...own } }, { meta });
  }

  /** Aplica un respaldo ya leído y verificado. Antes guarda el estado actual para poder deshacer. */
  async function apply(importable, { checkpointKind = 'pre-import' } = {}) {
    const undoId = await checkpoint(checkpointKind);
    await replaceData(importable.data);
    return undoId;
  }

  async function readCheckpoint(id) {
    const record = await getCheckpoint(backend(), id);
    if (!record) throw new Error('El punto de restauración ya no existe');
    return record;
  }

  async function restoreCheckpoint(id) {
    const record = await readCheckpoint(id);
    const importable = record.raw
      ? { data: readLegacyData(memoryStorageFrom(record.raw)).data } // el de antes de migrar
      : await client.read(new Blob([record.data]), { trusted: true });
    return apply(importable);
  }

  /** El punto como archivo, para guardarlo fuera del navegador. */
  async function checkpointFile(id) {
    const record = await readCheckpoint(id);
    const date = getTodayDateKey(new Date(record.createdAt));
    if (record.raw) {
      const json = JSON.stringify(buildLegacyBackup(memoryStorageFrom(record.raw)), null, 2);
      return { blob: new Blob([json], { type: 'application/json' }), name: 'safad_previo_' + date + '.json' };
    }
    return { blob: new Blob([record.data], { type: 'application/gzip' }), name: backupFileName(new Date(record.createdAt)) };
  }

  /** Un punto al día, solo si hay algo que proteger y cambió desde el anterior. */
  const maybeDailyCheckpoint = (now = new Date()) =>
    store.runExclusive(BACKUP_LOCK, async () => {
      const list = await listCheckpoints(backend());
      const today = getTodayDateKey(now);
      if (list.some((c) => c.kind === 'daily' && getTodayDateKey(new Date(c.createdAt)) === today)) return null;
      const made = await exportBlob();
      if (isEmpty(made)) return null;
      const last = list.find((c) => c.kind === 'daily');
      if (last && made.hash && last.hash === made.hash) return null;
      return saveCheckpoint(backend(), { kind: 'daily', ...made, now });
    });

  return {
    originId,
    exportBlob,
    read: (blob) => client.read(blob),
    isBackupFile: looksLikeSafadBackup,
    apply,
    replaceData,
    checkpoint,
    restoreCheckpoint,
    checkpointFile,
    maybeDailyCheckpoint,
    status,
    updateStatus,
    markBackedUp,
    listCheckpoints: () => listCheckpoints(backend()),
    deleteCheckpoint: (id) => deleteCheckpoint(backend(), id),
    summarize: () => summarizeBackend(backend()),
  };
}

/**
 * Antes de que una versión nueva de Safad actualice el esquema, guarda la base tal como está. Se llama ANTES de
 * abrirla con la versión nueva (dentro de la actualización no se puede comprimir). Devuelve el id o null.
 */
export async function preUpgradeCheckpoint({
  name = DB_NAME,
  targetVersion = DB_VERSION,
  factory = globalThis.indexedDB,
  appVersion = 'dev',
} = {}) {
  const found = (await factory?.databases?.())?.find((d) => d.name === name);
  if (!found || !(found.version < targetVersion)) return null;
  const db = await openDB(name); // sin versión: la que haya
  const backend = createIdbBackend(db);
  try {
    const made = await createBackupBlob(backend, { appVersion });
    if (isEmpty(made)) return null;
    return await saveCheckpoint(backend, { kind: 'pre-schema-upgrade', ...made });
  } finally {
    backend.close();
  }
}
