import { SCHEMA } from './schema.js';

export class StorageNotReadyError extends Error {
  constructor(message = 'El almacenamiento aún no está listo (init() no terminó): no se acepta ninguna escritura') {
    super(message);
    this.name = 'StorageNotReadyError';
  }
}

const defaultTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
  now: () => Date.now(),
};

/** Errores que reintentar no arregla: se aísla la operación culpable en vez de bloquear la cola. */
const PERMANENT_ERRORS = new Set(['DataCloneError', 'DataError', 'ConstraintError', 'NotFoundError', 'ReadOnlyError', 'TypeError']);
export const isPermanentError = (err) => PERMANENT_ERRORS.has(err?.name);

const opKey = (op) => {
  const key = op.key !== undefined ? op.key : op.value?.[SCHEMA[op.store].keyPath];
  return op.store + '|' + JSON.stringify(key);
};

/**
 * Cola de escritura asíncrona para escrituras NO críticas (entidades y estado caliente).
 *  - Coalescencia por store+clave: varias escrituras de la misma clave se reducen a la última.
 *  - Debounce `debounceMs` con tope `maxWaitMs`: nada espera más de maxWaitMs (<= 5 s) desde la primera pendiente.
 *  - Un único vaciado a la vez (encadenado); una transacción por vaciado.
 *  - Fallos: reintentos con backoff; si se agotan, las operaciones vuelven a la cola (salvo que haya llegado
 *    una más nueva para la misma clave) y se reintenta más tarde en segundo plano. Nada se descarta en silencio.
 *  - Fail-closed: mientras no se llame a enable() (tras hidratar con éxito) enqueue() rechaza toda escritura.
 *
 * `commit(batch)` aplica un lote en UNA transacción. Debe vaciar completamente o lanzar.
 */
export function createWriteQueue({
  commit,
  debounceMs = 750,
  maxWaitMs = 5000,
  maxRetries = 3,
  retryBaseMs = 250,
  failedRetryMs = 15000,
  timers = defaultTimers,
  onError,
  onFatal,
  onRecovered,
  onFlushed,
  onDropped,
} = {}) {
  if (typeof commit !== 'function') throw new TypeError('createWriteQueue requiere una función commit(batch)');

  const pendingOps = new Map();
  let enabled = false;
  let disposed = false;
  let failed = false;
  let timer = null;
  let firstAt = null;
  let chain = Promise.resolve();

  const sleep = (ms) => new Promise((resolve) => timers.setTimeout(resolve, ms));

  function clearTimer() {
    if (timer !== null) {
      timers.clearTimeout(timer);
      timer = null;
    }
  }

  function schedule() {
    clearTimer();
    if (disposed) return;
    const elapsed = firstAt === null ? 0 : timers.now() - firstAt;
    const delay = failed ? failedRetryMs : Math.max(0, Math.min(debounceMs, maxWaitMs - elapsed));
    timer = timers.setTimeout(() => {
      timer = null;
      flush().catch(() => {});
    }, delay);
  }

  function takeAll() {
    const batch = [...pendingOps.values()];
    pendingOps.clear();
    firstAt = null;
    return batch;
  }

  function requeue(batch) {
    for (const op of batch) {
      const key = opKey(op);
      if (!pendingOps.has(key)) pendingOps.set(key, op); // una escritura más nueva de la misma clave gana
    }
    if (pendingOps.size > 0 && firstAt === null) firstAt = timers.now();
  }

  function markFailed(err) {
    if (!failed) {
      failed = true;
      onFatal?.(err);
    }
  }

  function markRecovered() {
    if (failed) {
      failed = false;
      onRecovered?.();
    }
  }

  /**
   * Confirma un lote con reintentos. Ante un error permanente, un lote de varias operaciones se aísla
   * operación por operación (para que una operación "venenosa" no bloquee al resto) y una operación suelta
   * se descarta avisando por onDropped. `batch` se va vaciando a medida que sus operaciones quedan resueltas,
   * así que si el error se propaga, lo que queda en él es exactamente lo pendiente.
   */
  async function commitBatch(batch) {
    let attempt = 0;
    for (;;) {
      try {
        await commit(batch);
        onFlushed?.(batch);
        markRecovered();
        return;
      } catch (err) {
        onError?.(err, { attempt, size: batch.length });
        if (isPermanentError(err)) {
          if (batch.length === 1) {
            onDropped?.(batch[0], err);
            return;
          }
          return isolate(batch);
        }
        if (attempt >= maxRetries) {
          markFailed(err);
          throw err;
        }
        await sleep(retryBaseMs * 2 ** attempt);
        attempt += 1;
      }
    }
  }

  async function isolate(batch) {
    while (batch.length > 0) {
      await commitBatch([batch[0]]);
      batch.shift();
    }
  }

  async function runFlush() {
    while (pendingOps.size > 0) {
      const batch = takeAll();
      try {
        await commitBatch(batch);
      } catch (err) {
        requeue(batch);
        throw err;
      }
    }
  }

  function flush() {
    clearTimer();
    const run = chain.then(runFlush);
    chain = run.catch(() => {});
    // Si falló, queda trabajo pendiente: se reintenta más tarde en segundo plano
    run.catch(() => {
      if (!disposed && pendingOps.size > 0) schedule();
    });
    return run;
  }

  function enqueue(op) {
    if (!enabled) throw new StorageNotReadyError();
    if (disposed) throw new Error('La cola de escritura está cerrada');
    pendingOps.set(opKey(op), op);
    if (firstAt === null) firstAt = timers.now();
    schedule();
  }

  return {
    enqueue,
    flush,
    /** Resuelve cuando termina el vaciado en curso (si lo hay), sin forzar uno nuevo. */
    idle: () => chain.then(() => {}),
    enable() {
      enabled = true;
    },
    disable() {
      enabled = false;
    },
    pending: () => pendingOps.size,
    isFailed: () => failed,
    dispose() {
      disposed = true;
      clearTimer();
    },
  };
}

/**
 * Vacía la cola al ocultarse la página. `visibilitychange→hidden`, `pagehide` y `freeze` cubren el cierre de
 * pestaña, el cambio de app en móvil y la congelación por el navegador. No se usa `beforeunload`: rompe la bfcache.
 */
export function attachLifecycle(queue, { document: doc = globalThis.document, window: win = globalThis.window } = {}) {
  const flushNow = () => {
    queue.flush().catch(() => {});
  };
  const onVisibility = () => {
    if (doc?.visibilityState === 'hidden') flushNow();
  };
  doc?.addEventListener?.('visibilitychange', onVisibility);
  doc?.addEventListener?.('freeze', flushNow);
  win?.addEventListener?.('pagehide', flushNow);
  return () => {
    doc?.removeEventListener?.('visibilitychange', onVisibility);
    doc?.removeEventListener?.('freeze', flushNow);
    win?.removeEventListener?.('pagehide', flushNow);
  };
}
