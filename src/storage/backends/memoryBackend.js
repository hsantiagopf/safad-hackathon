import { SCHEMA } from '../schema.js';
import { compareKeys, inRange, isValidKey, indexKeyOf, rangeIsEmpty } from '../idbKeys.js';
import { commitOps, domError } from './common.js';

const TOMBSTONE = Symbol('deleted');

/**
 * Backend en memoria con la misma semántica observable que IndexedDB:
 *  - transacciones atómicas y serializadas (mutex), con copia de preparación que se descarta ante cualquier error;
 *  - valores clonados al guardar y al leer (structured clone);
 *  - índices con las reglas de IndexedDB (registros sin clave de índice válida no se indexan, orden de claves);
 *  - ventana de actividad: la transacción se confirma sola al ceder el control a una macrotarea (como IndexedDB),
 *    de modo que esperar una promesa ajena dentro de ella hace fallar la siguiente operación con
 *    InvalidStateError (lo mismo que IndexedDB al usar una transacción ya terminada).
 */
export function createMemoryBackend({
  schema = SCHEMA,
  clone = (v) => structuredClone(v),
  setTimeoutFn = globalThis.setTimeout.bind(globalThis),
  clearTimeoutFn = globalThis.clearTimeout.bind(globalThis),
  enforceActiveWindow = true,
} = {}) {
  const data = new Map();
  for (const name of Object.keys(schema)) data.set(name, new Map());
  let closed = false;

  const assertOpen = () => {
    if (closed) throw domError('InvalidStateError', 'El backend en memoria está cerrado');
  };
  const storeData = (name) => {
    const m = data.get(name);
    if (!m) throw domError('NotFoundError', 'Store inexistente: ' + name);
    return m;
  };

  let tail = Promise.resolve();
  const runExclusive = (fn) => {
    const run = tail.then(fn);
    tail = run.then(
      () => {},
      () => {}
    );
    return run;
  };

  function queryValues(name, values, { index, range, direction = 'next', limit, offset = 0 } = {}) {
    const def = schema[name];
    let entries;
    if (index) {
      const idx = def.indexes.find((i) => i.name === index);
      if (!idx) throw domError('NotFoundError', 'Índice inexistente: ' + name + '.' + index);
      entries = [];
      for (const v of values) {
        const ik = indexKeyOf(v, idx.keyPath);
        if (ik !== undefined) entries.push({ ik, pk: v[def.keyPath], v });
      }
    } else {
      entries = values.map((v) => ({ ik: v[def.keyPath], pk: v[def.keyPath], v }));
    }
    if (range && rangeIsEmpty(range)) return [];
    entries = entries.filter((e) => inRange(e.ik, range));
    entries.sort((a, b) => compareKeys(a.ik, b.ik) || compareKeys(a.pk, b.pk));
    if (direction === 'prev') entries.reverse();
    const end = limit === undefined ? undefined : offset + limit;
    return entries.slice(offset, end).map((e) => clone(e.v));
  }

  function openTx(storeNames, mode) {
    const scope = new Set(storeNames);
    const overlay = new Map();
    const cleared = new Set();
    let finished = false;
    let timer = null;

    const guard = (name, write) => {
      if (finished) {
        throw domError('InvalidStateError', 'La transacción ya terminó (se esperó una promesa ajena a IndexedDB dentro de ella)');
      }
      if (!scope.has(name)) throw domError('NotFoundError', 'Store fuera del alcance de la transacción: ' + name);
      if (write && mode === 'readonly') throw domError('ReadOnlyError', 'Transacción de solo lectura');
      return schema[name];
    };
    const overlayOf = (name) => {
      let m = overlay.get(name);
      if (!m) {
        m = new Map();
        overlay.set(name, m);
      }
      return m;
    };
    const current = (name, key) => {
      const m = overlay.get(name);
      if (m && m.has(key)) {
        const v = m.get(key);
        return v === TOMBSTONE ? undefined : v;
      }
      return cleared.has(name) ? undefined : storeData(name).get(key);
    };
    const allValues = (name) => {
      const merged = cleared.has(name) ? new Map() : new Map(storeData(name));
      const m = overlay.get(name);
      if (m) {
        for (const [k, v] of m) {
          if (v === TOMBSTONE) merged.delete(k);
          else merged.set(k, v);
        }
      }
      return [...merged.values()];
    };

    const api = {
      async get(name, key) {
        guard(name);
        const v = current(name, key);
        return v === undefined ? undefined : clone(v);
      },
      async getAll(name) {
        guard(name);
        return allValues(name).map((v) => clone(v));
      },
      async query(name, opts) {
        guard(name);
        return queryValues(name, allValues(name), opts);
      },
      async count(name, opts) {
        guard(name);
        return queryValues(name, allValues(name), { ...opts, limit: undefined, offset: 0 }).length;
      },
      put(name, value) {
        const def = guard(name, true);
        const key = value?.[def.keyPath];
        if (!isValidKey(key)) throw domError('DataError', 'Clave primaria inválida en ' + name);
        overlayOf(name).set(key, clone(value));
      },
      delete(name, key) {
        guard(name, true);
        overlayOf(name).set(key, TOMBSTONE);
      },
      clear(name) {
        guard(name, true);
        cleared.add(name);
        overlay.set(name, new Map());
      },
    };

    // Confirma el contenido preparado de golpe (síncrono => atómico)
    const commit = () => {
      if (finished) return;
      finished = true;
      if (timer !== null) clearTimeoutFn(timer);
      for (const name of cleared) data.set(name, new Map());
      for (const [name, m] of overlay) {
        const target = storeData(name);
        for (const [k, v] of m) {
          if (v === TOMBSTONE) target.delete(k);
          else target.set(k, v);
        }
      }
    };
    const discard = () => {
      finished = true;
      if (timer !== null) clearTimeoutFn(timer);
    };

    // Como IndexedDB: al ceder el control a una macrotarea, la transacción se confirma sola con lo hecho hasta entonces
    if (enforceActiveWindow) timer = setTimeoutFn(commit, 0);
    return { api, commit, discard };
  }

  const transaction = (storeNames, fn, { mode = 'readwrite' } = {}) => {
    assertOpen();
    const names = Array.isArray(storeNames) ? storeNames : [storeNames];
    return runExclusive(async () => {
      const tx = openTx(names, mode);
      try {
        const result = await fn(tx.api);
        tx.commit();
        return result;
      } catch (err) {
        tx.discard();
        throw err;
      }
    });
  };

  return {
    name: 'memory',
    async get(name, key) {
      assertOpen();
      const v = storeData(name).get(key);
      return v === undefined ? undefined : clone(v);
    },
    async getAll(name) {
      assertOpen();
      return [...storeData(name).values()].map((v) => clone(v));
    },
    async getMany(name, keys) {
      assertOpen();
      const m = storeData(name);
      return keys.map((k) => (m.has(k) ? clone(m.get(k)) : undefined));
    },
    async query(name, opts) {
      assertOpen();
      return queryValues(name, [...storeData(name).values()], opts);
    },
    async count(name, opts) {
      assertOpen();
      return queryValues(name, [...storeData(name).values()], { ...opts, limit: undefined, offset: 0 }).length;
    },
    transaction,
    commit: (ops, options) => commitOps(transaction, ops, options),
    close() {
      closed = true;
    },
  };
}
