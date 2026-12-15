import { SCHEMA } from '../schema.js';
import { rangeIsEmpty } from '../idbKeys.js';
import { commitOps, domError } from './common.js';

/** Convierte un rango portable en IDBKeyRange. */
export function toKeyRange(range, KeyRange = globalThis.IDBKeyRange) {
  if (!range) return undefined;
  if (range.only !== undefined) return KeyRange.only(range.only);
  const lower = range.gte !== undefined ? [range.gte, false] : range.gt !== undefined ? [range.gt, true] : null;
  const upper = range.lte !== undefined ? [range.lte, false] : range.lt !== undefined ? [range.lt, true] : null;
  if (lower && upper) return KeyRange.bound(lower[0], upper[0], lower[1], upper[1]);
  if (lower) return KeyRange.lowerBound(lower[0], lower[1]);
  if (upper) return KeyRange.upperBound(upper[0], upper[1]);
  return undefined;
}

async function runQuery(source, { range, direction = 'next', limit, offset = 0 } = {}, KeyRange) {
  if (range && rangeIsEmpty(range)) return [];
  const out = [];
  let cursor = await source.openCursor(toKeyRange(range, KeyRange), direction);
  if (cursor && offset > 0) cursor = await cursor.advance(offset);
  while (cursor) {
    out.push(cursor.value);
    if (limit !== undefined && out.length >= limit) break;
    cursor = await cursor.continue();
  }
  return out;
}

/**
 * Backend IndexedDB sobre una conexión `idb`. Mismo contrato que el backend en memoria (ver common.js).
 */
export function createIdbBackend(db, { IDBKeyRange: KeyRange = globalThis.IDBKeyRange, schema = SCHEMA } = {}) {
  let closed = false;
  const assertOpen = () => {
    if (closed) throw domError('InvalidStateError', 'La conexión IndexedDB está cerrada');
  };
  const sourceOf = (tx, name, index) => (index ? tx.objectStore(name).index(index) : tx.objectStore(name));

  const query = async (name, opts = {}) => {
    assertOpen();
    const tx = db.transaction(name, 'readonly');
    const out = await runQuery(sourceOf(tx, name, opts.index), opts, KeyRange);
    await tx.done;
    return out;
  };

  const count = async (name, { index, range } = {}) => {
    assertOpen();
    if (range && rangeIsEmpty(range)) return 0;
    const tx = db.transaction(name, 'readonly');
    const n = await sourceOf(tx, name, index).count(toKeyRange(range, KeyRange));
    await tx.done;
    return n;
  };

  const transaction = async (storeNames, fn, { mode = 'readwrite', durability } = {}) => {
    assertOpen();
    const names = Array.isArray(storeNames) ? storeNames : [storeNames];
    const tx = db.transaction(names, mode, durability && mode === 'readwrite' ? { durability } : undefined);
    const pending = [];
    const track = (promise) => {
      promise.catch(() => {}); // el error se propaga por Promise.all / tx.done; evita "unhandled rejection"
      pending.push(promise);
    };
    const api = {
      get: (name, key) => tx.objectStore(name).get(key),
      getAll: (name) => tx.objectStore(name).getAll(),
      query: (name, opts = {}) => runQuery(sourceOf(tx, name, opts.index), opts, KeyRange),
      count: async (name, { index, range } = {}) =>
        range && rangeIsEmpty(range) ? 0 : sourceOf(tx, name, index).count(toKeyRange(range, KeyRange)),
      put: (name, value) => {
        track(tx.objectStore(name).put(value));
      },
      delete: (name, key) => {
        track(tx.objectStore(name).delete(key));
      },
      clear: (name) => {
        track(tx.objectStore(name).clear());
      },
    };
    try {
      const result = await fn(api);
      try {
        tx.commit?.(); // confirmar ya, sin esperar a otra vuelta: resiste mejor un cierre inmediato
      } catch {
        /* la transacción ya no está activa: se confirmará sola */
      }
      await Promise.all([...pending, tx.done]);
      return result;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        /* la transacción ya había terminado */
      }
      await tx.done.catch(() => {});
      throw err;
    }
  };

  return {
    name: 'idb',
    schema,
    raw: db,
    async get(name, key) {
      assertOpen();
      return db.get(name, key);
    },
    async getAll(name) {
      assertOpen();
      return db.getAll(name);
    },
    async getMany(name, keys) {
      assertOpen();
      const tx = db.transaction(name, 'readonly');
      const store = tx.objectStore(name);
      const out = await Promise.all(keys.map((k) => store.get(k)));
      await tx.done;
      return out;
    },
    query,
    count,
    transaction,
    commit: (ops, options) => commitOps(transaction, ops, options),
    close() {
      closed = true;
      db.close();
    },
  };
}
