const CHANNEL_NAME = 'safad:v1';

const randomTabId = () =>
  globalThis.crypto?.randomUUID?.() || 'tab-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

/**
 * Coordinación entre pestañas del mismo origen: avisos de cambios (BroadcastChannel) y exclusión mutua
 * (Web Locks, con un mutex en proceso como alternativa). Todo es inyectable para probarlo en Node.
 *
 * REGLAS (ver backends/common.js):
 *  - `withLock` se adquiere SIEMPRE por fuera de una transacción IndexedDB: primero el lock, dentro de él las
 *    transacciones. Nunca se espera un lock dentro de una transacción abierta.
 *  - `publish` se llama solo DESPUÉS de que la transacción se haya confirmado (tras `tx.done`), para que quien
 *    reciba el aviso encuentre los datos ya escritos.
 */
export function createTabSync({
  BroadcastChannelImpl = globalThis.BroadcastChannel,
  locks = globalThis.navigator?.locks,
  tabId = randomTabId(),
  channelName = CHANNEL_NAME,
} = {}) {
  let channel = null;
  try {
    if (BroadcastChannelImpl) channel = new BroadcastChannelImpl(channelName);
  } catch {
    channel = null;
  }

  const listeners = new Set();
  if (channel) {
    channel.onmessage = (event) => {
      const msg = event?.data;
      if (!msg || msg.v !== 1 || msg.tabId === tabId) return; // ignora los mensajes de la propia pestaña
      for (const listener of [...listeners]) {
        try {
          listener(msg);
        } catch (err) {
          console.error('Error en un oyente de tabSync', err);
        }
      }
    };
  }

  /** Aviso de cambio. `tabId` va al final para que el payload no pueda suplantarlo. */
  function publish(payload) {
    if (!channel) return false;
    try {
      channel.postMessage({ v: 1, type: 'changed', ...payload, tabId });
      return true;
    } catch {
      return false;
    }
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  // Mutex en proceso por nombre: misma semántica que Web Locks dentro de una sola pestaña
  const mutexes = new Map();
  function inProcessLock(name, fn, { ifAvailable = false } = {}) {
    let state = mutexes.get(name);
    if (!state) {
      state = { tail: Promise.resolve(), held: false };
      mutexes.set(name, state);
    }
    if (ifAvailable && state.held) return Promise.resolve(fn(null));
    const run = state.tail.then(async () => {
      state.held = true;
      try {
        return await fn({ name, mode: 'exclusive' });
      } finally {
        state.held = false;
      }
    });
    state.tail = run.then(
      () => {},
      () => {}
    );
    return run;
  }

  function withLock(name, fn, { mode = 'exclusive', ifAvailable = false, steal = false, signal } = {}) {
    if (locks && typeof locks.request === 'function') {
      const options = { mode };
      if (ifAvailable) options.ifAvailable = true;
      if (steal) options.steal = true;
      if (signal) options.signal = signal;
      return locks.request(name, options, fn);
    }
    return inProcessLock(name, fn, { ifAvailable });
  }

  return {
    tabId,
    hasChannel: Boolean(channel),
    hasWebLocks: Boolean(locks && typeof locks.request === 'function'),
    publish,
    subscribe,
    withLock,
    close() {
      listeners.clear();
      try {
        channel?.close();
      } catch {
        /* ya cerrado */
      }
    },
  };
}
