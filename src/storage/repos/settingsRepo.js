import { KV_KEYS, STORES } from '../schema.js';
import { snapshot } from './util.js';

/** `rewards` solo lo escribe el repositorio de recompensas (CAS por rev): aquí está vedado. */
const RESERVED = new Set([KV_KEYS.REWARDS]);

/**
 * Ajustes y singletons (store kv): { key, value, rev, updatedAt }. Escrituras por la cola (clase B);
 * `setNow` además fuerza el vaciado para los cambios que no pueden esperar.
 */
export function createSettingsRepo({ ctx }) {
  const assertKey = (key) => {
    if (typeof key !== 'string' || key === '') throw new TypeError('kv: la clave debe ser un texto no vacío');
    if (RESERVED.has(key)) {
      throw new Error('kv: la clave "' + key + '" la gestiona su propio repositorio (no se escribe por aquí)');
    }
  };

  function set(key, value) {
    assertKey(key);
    ctx.queue.enqueue({ kind: 'put', store: STORES.KV, value: { key, value: snapshot(value) }, stamp: true });
  }

  return {
    async get(key, fallback = undefined) {
      const record = await ctx.backend().get(STORES.KV, key);
      return record ? record.value : fallback;
    },
    async getAll() {
      const records = await ctx.backend().getAll(STORES.KV);
      return Object.fromEntries(records.filter((r) => !RESERVED.has(r.key)).map((r) => [r.key, r.value]));
    },
    set,
    async setNow(key, value) {
      set(key, value);
      await ctx.queue.flush();
    },
    remove(key) {
      assertKey(key);
      ctx.queue.enqueue({ kind: 'delete', store: STORES.KV, key });
    },
  };
}
