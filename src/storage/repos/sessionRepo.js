import { STORES, SESSION_KEYS } from '../schema.js';
import { snapshot } from './util.js';

/**
 * Estado caliente: instantánea del bloque de estudio en curso (singleton `activeBlock`).
 *  - `save(snapshot)` mientras corre el reloj: como mucho una escritura cada `throttleMs` (con escritura final
 *    diferida, para no perder el último estado).
 *  - `save(snapshot, { immediate: true })` en cada transición (iniciar, pausar, terminar, cambiar de modo).
 */
export function createSessionRepo({ ctx, throttleMs = 5000 }) {
  const KEY = SESSION_KEYS.ACTIVE_BLOCK;
  let lastWrite = -Infinity;
  let latest = null;
  let trailing = null;

  const clearTrailing = () => {
    if (trailing !== null) {
      ctx.timers.clearTimeout(trailing);
      trailing = null;
    }
  };

  // async: si el store ya no acepta escrituras, es un rechazo y no una excepción suelta dentro de un timer
  async function writeNow() {
    const value = latest;
    latest = null;
    lastWrite = ctx.timers.now();
    ctx.queue.enqueue({ kind: 'put', store: STORES.SESSION, value: { key: KEY, value, savedAt: ctx.nowIso() } });
    return ctx.queue.flush();
  }

  return {
    async get() {
      const record = await ctx.backend().get(STORES.SESSION, KEY);
      return record ? record.value : null;
    },
    save(value, { immediate = false } = {}) {
      latest = snapshot(value);
      if (immediate) {
        clearTrailing();
        return writeNow();
      }
      const wait = lastWrite + throttleMs - ctx.timers.now();
      if (wait <= 0) {
        clearTrailing();
        return writeNow();
      }
      if (trailing === null) {
        trailing = ctx.timers.setTimeout(() => {
          trailing = null;
          if (latest !== null) writeNow().catch(() => {});
        }, wait);
      }
      return Promise.resolve();
    },
    async clear() {
      clearTrailing();
      latest = null;
      ctx.queue.enqueue({ kind: 'delete', store: STORES.SESSION, key: KEY });
      await ctx.queue.flush();
    },
    dispose: clearTrailing,
  };
}
