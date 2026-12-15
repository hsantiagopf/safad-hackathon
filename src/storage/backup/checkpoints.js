import { STORES } from '../schema.js';

/** Puntos de restauración locales: 7 diarios + 3 de evento + el de antes de migrar (nunca se poda). */
export const KEEP_DAILY = 7;
export const KEEP_EVENT = 3;
export const EVENT_KINDS = ['pre-import', 'pre-delete-all', 'pre-schema-upgrade'];

const newestFirst = (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);

export async function listCheckpoints(backend) {
  const all = await backend.getAll(STORES.CHECKPOINTS);
  return all.map(({ data, raw, ...meta }) => meta).sort(newestFirst);
}

export const getCheckpoint = (backend, id) => backend.get(STORES.CHECKPOINTS, id);

export const deleteCheckpoint = (backend, id) => backend.commit([{ kind: 'delete', store: STORES.CHECKPOINTS, key: id }]);

export async function pruneCheckpoints(backend) {
  const all = await listCheckpoints(backend);
  const excess = [
    ...all.filter((c) => c.kind === 'daily').slice(KEEP_DAILY),
    ...all.filter((c) => EVENT_KINDS.includes(c.kind)).slice(KEEP_EVENT),
  ];
  if (excess.length) {
    await backend.commit(excess.map((c) => ({ kind: 'delete', store: STORES.CHECKPOINTS, key: c.id })));
  }
}

/** Guarda un punto a partir de un respaldo ya comprimido. El ArrayBuffer se obtiene ANTES de abrir la transacción. */
export async function saveCheckpoint(backend, { kind, blob, counts, hash, summary, now = new Date() }) {
  const data = await blob.arrayBuffer();
  const record = {
    id: kind + '-' + now.getTime(),
    kind,
    createdAt: now.toISOString(),
    counts,
    summary,
    hash,
    size: data.byteLength,
    data,
  };
  await backend.commit([{ kind: 'put', store: STORES.CHECKPOINTS, value: record }]);
  await pruneCheckpoints(backend);
  return record.id;
}
