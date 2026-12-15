import { SCHEMA } from '../schema.js';

/**
 * Contrato de backend (idéntico en IndexedDB y en memoria):
 *   name
 *   get(store, key) · getAll(store) · getMany(store, keys) · query(store, opts) · count(store, opts)
 *   transaction(stores, fn, { mode, durability }) -> resultado de fn
 *   commit(ops, { durability })
 *   close()
 *
 * `fn` recibe un tx con lecturas asíncronas (get/getAll/query/count) y escrituras SÍNCRONAS (put/delete/clear),
 * que lanzan en el acto si el valor no se puede guardar. Opciones de query: { index, range, direction, limit, offset }.
 *
 * REGLA: dentro de `fn` solo se esperan operaciones del propio tx. Esperar cualquier otra promesa
 * (Web Locks, Worker, BroadcastChannel, fetch, timers) deja la transacción inactiva y la siguiente operación falla.
 *
 * Operaciones (ops): { kind: 'put'|'delete'|'clear', store, key?, value?, stamp? }.
 */
export const keyOfOp = (op) => (op.key !== undefined ? op.key : op.value?.[SCHEMA[op.store].keyPath]);

export const storesOfOps = (ops) => [...new Set(ops.map((o) => o.store))];

/**
 * Aplica operaciones dentro de una transacción abierta. Con `stamp`, el registro recibe `rev` (+1) y `updatedAt`.
 * Con `revOf(store, key)` la revisión actual se conoce de antemano y no se lee nada: todas las escrituras salen en la
 * misma vuelta del bucle de eventos, así que una recarga inmediata no las pierde. Sin `revOf` se lee de la base.
 */
export async function applyOpsInTx(tx, ops, nowIso, { revOf } = {}) {
  for (const op of ops) {
    if (op.kind === 'clear') {
      tx.clear(op.store);
    } else if (op.kind === 'delete') {
      tx.delete(op.store, op.key);
    } else if (op.kind === 'put') {
      let value = op.value;
      if (op.stamp) {
        const rev = revOf ? revOf(op.store, keyOfOp(op)) : (await tx.get(op.store, keyOfOp(op)))?.rev;
        value = { ...value, rev: (rev || 0) + 1, updatedAt: nowIso };
      }
      tx.put(op.store, value);
    } else {
      throw new TypeError('Operación de almacenamiento desconocida: ' + op.kind);
    }
  }
}

/**
 * Resumen de qué cambió, para avisar a otras pestañas: { store: [claves] | '*' }.
 * Con más de `limit` claves (o un clear) se degrada a '*' para no inflar el mensaje.
 */
export function summarizeOps(ops, limit = 100) {
  const out = {};
  for (const op of ops) {
    if (op.kind === 'clear') {
      out[op.store] = '*';
      continue;
    }
    if (out[op.store] === '*') continue;
    const list = out[op.store] || (out[op.store] = []);
    list.push(keyOfOp(op));
    if (list.length > limit) out[op.store] = '*';
  }
  return out;
}

export function mergeSummaries(...summaries) {
  const out = {};
  for (const summary of summaries) {
    for (const [store, keys] of Object.entries(summary || {})) {
      if (out[store] === '*' || keys === '*') out[store] = '*';
      else out[store] = [...new Set([...(out[store] || []), ...keys])];
    }
  }
  return out;
}

export function commitOps(transaction, ops, options = {}) {
  const stores = storesOfOps(ops);
  if (stores.length === 0) return Promise.resolve();
  return transaction(stores, (tx) => applyOpsInTx(tx, ops, new Date().toISOString()), options);
}

export function domError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}
