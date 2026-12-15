import { SCHEMA } from '../schema.js';
import { snapshot } from './util.js';

/**
 * Repositorio de entidades editables por id (exámenes, perfiles). Las escrituras van a la cola con
 * coalescencia (clase B); cada registro recibe `rev` y `updatedAt` al confirmarse.
 */
export function createEntityRepo({ store, ctx }) {
  const keyPath = SCHEMA[store].keyPath;

  const assertId = (entity) => {
    const id = entity?.[keyPath];
    if (typeof id !== 'string' || id === '') {
      throw new TypeError(store + ': la entidad necesita un "' + keyPath + '" de texto');
    }
    return id;
  };

  function put(entity) {
    const id = assertId(entity);
    ctx.queue.enqueue({ kind: 'put', store, value: snapshot(entity), stamp: true });
    return id;
  }

  function remove(id) {
    ctx.queue.enqueue({ kind: 'delete', store, key: id });
  }

  /**
   * Persiste solo lo que cambió entre dos listas comparando por REFERENCIA: los handlers de la UI sustituyen
   * únicamente el objeto tocado (`list.map(e => e.id === id ? {...e} : e)`), así que solo ese se encola.
   * Devuelve { puts, deletes } con los ids afectados.
   */
  function saveDiff(prev, next) {
    const before = new Map((prev || []).map((e) => [e?.[keyPath], e]));
    const seen = new Set();
    const puts = [];
    for (const entity of next || []) {
      const id = assertId(entity);
      seen.add(id);
      if (before.get(id) !== entity) puts.push(entity);
    }
    const deletes = [...before.keys()].filter((id) => !seen.has(id));
    for (const entity of puts) put(entity);
    for (const id of deletes) remove(id);
    return { puts: puts.map((e) => e[keyPath]), deletes };
  }

  /**
   * Reemplaza TODO el contenido del store (importación, restaurar, borrar todo): clase A, una transacción
   * estricta. Antes se vacía la cola: si no, escrituras antiguas pendientes podrían resucitar datos borrados.
   */
  async function replaceAll(list, { extraOps = [] } = {}) {
    for (const entity of list) assertId(entity);
    await ctx.queue.flush();
    const ops = [
      { kind: 'clear', store },
      ...list.map((entity) => ({ kind: 'put', store, value: snapshot(entity), stamp: true })),
      ...extraOps,
    ];
    await ctx.commitNow(ops);
  }

  return {
    // Las lecturas son async: si el store no está listo fallan por rechazo, nunca con una excepción síncrona
    get: async (id) => ctx.backend().get(store, id),
    getAll: async () => ctx.backend().getAll(store),
    getMany: async (ids) => (await ctx.backend().getMany(store, ids)).filter((e) => e !== undefined),
    query: async (opts) => ctx.backend().query(store, opts),
    put,
    remove,
    saveDiff,
    replaceAll,
  };
}
