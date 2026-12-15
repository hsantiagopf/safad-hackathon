const LOCK = 'safad:timer';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Propiedad del temporizador entre pestañas (Web Locks + avisos). Solo la pestaña dueña corre y guarda el bloque.
 * Estados: 'unknown' | 'free' | 'mine' | 'other'.
 *  - takeOver(): pide a la dueña que ceda (pausa, guarda y suelta); si no responde a tiempo, le quita el lock.
 *  - setYieldHandler(fn): lo que hace la dueña al ceder; fn({ stolen }).
 */
export function createTimerLock({ tabSync, locks = globalThis.navigator?.locks, takeoverTimeoutMs = 1500, pollMs = 2000 }) {
  let state = 'unknown';
  let releaseFn = null;
  let yieldHandler = async () => {};
  const listeners = new Set();

  const set = (next) => {
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener(state));
  };

  function acquire(options = { ifAvailable: true }) {
    if (state === 'mine') return Promise.resolve(true);
    return new Promise((resolve) => {
      tabSync
        .withLock(
          LOCK,
          (lock) => {
            if (!lock) {
              set('other');
              resolve(false);
              return undefined;
            }
            return new Promise((done) => {
              releaseFn = done; // el lock se mantiene hasta llamar a release
              set('mine');
              tabSync.publish({ type: 'timer', event: 'acquired' });
              resolve(true);
            });
          },
          options
        )
        .catch(async () => {
          // Otra pestaña nos quitó el lock
          if (state !== 'mine') {
            resolve(false);
            return;
          }
          releaseFn = null;
          await yieldHandler({ stolen: true });
          set('other');
        });
    });
  }

  function release() {
    if (!releaseFn) return;
    const done = releaseFn;
    releaseFn = null;
    done();
    set('free');
    tabSync.publish({ type: 'timer', event: 'released' });
  }

  async function refresh() {
    if (state === 'mine') return state;
    let held = false;
    try {
      const snapshot = await locks?.query?.();
      held = Boolean(snapshot?.held?.some((l) => l.name === LOCK));
    } catch {
      /* sin locks.query: se asume libre */
    }
    if (state !== 'mine') set(held ? 'other' : 'free');
    return state;
  }

  async function takeOver() {
    if (state === 'mine') return true;
    tabSync.publish({ type: 'timer', event: 'takeover-request' });
    const deadline = Date.now() + takeoverTimeoutMs;
    while (Date.now() < deadline) {
      await sleep(100);
      if (await acquire({ ifAvailable: true })) return true;
    }
    return acquire({ steal: true });
  }

  const unsubscribe = tabSync.subscribe(async (message) => {
    if (message.type !== 'timer') return;
    if (message.event === 'takeover-request' && releaseFn) {
      await yieldHandler({ stolen: false });
      const done = releaseFn;
      releaseFn = null;
      done?.();
      set('other');
    } else if (message.event === 'acquired' && state !== 'mine') {
      set('other');
    } else if (message.event === 'released') {
      refresh();
    }
  });

  // Si la dueña se cierra sin avisar, el lock se libera solo: se comprueba mientras figure como de otra
  const poll = setInterval(() => {
    if (state === 'other') refresh();
  }, pollMs);
  poll.unref?.();

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setYieldHandler(handler) {
      yieldHandler = handler;
    },
    acquire: () => acquire(),
    release,
    refresh,
    takeOver,
    dispose() {
      clearInterval(poll);
      unsubscribe();
      release();
      listeners.clear();
    },
  };
}

/** Sin coordinación entre pestañas (modo localStorage): la pestaña siempre puede usar el temporizador. */
export function createSoloTimerLock() {
  return {
    state: () => 'free',
    subscribe: () => () => {},
    setYieldHandler() {},
    acquire: async () => true,
    release() {},
    refresh: async () => 'free',
    takeOver: async () => true,
    dispose() {},
  };
}
