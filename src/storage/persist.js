/**
 * Pide al navegador almacenamiento persistente (navigator.storage.persist) para que los datos de Safad
 * no sean candidatos a evicción cuando falte espacio.
 *
 * Al arrancar solo consulta `persisted()`. Si aún no es persistente, la petición real se hace en la primera
 * interacción del usuario (pointerdown/keydown, una sola vez): Firefox muestra un aviso al pedirla y no
 * debe aparecer en una carga en frío. Chromium y Safari conceden o niegan en silencio.
 *
 * Todas las dependencias son inyectables para probarla en Node.
 */
export function requestPersistentStorage({
  storage = globalThis.navigator?.storage,
  target = globalThis,
  onChange,
} = {}) {
  const state = { supported: false, persisted: false, requested: false };

  if (!storage || typeof storage.persist !== 'function') {
    return { ready: Promise.resolve({ ...state }), dispose() {}, getState: () => ({ ...state }) };
  }
  state.supported = true;

  const events = ['pointerdown', 'keydown'];
  const listenerOptions = { capture: true };
  let disposed = false;

  const detach = () => {
    for (const type of events) target?.removeEventListener?.(type, onGesture, listenerOptions);
  };

  async function onGesture() {
    detach();
    if (disposed) return;
    state.requested = true;
    try {
      state.persisted = Boolean(await storage.persist());
    } catch {
      state.persisted = false;
    }
    onChange?.({ ...state });
  }

  const ready = (async () => {
    try {
      state.persisted = typeof storage.persisted === 'function' ? Boolean(await storage.persisted()) : false;
    } catch {
      state.persisted = false;
    }
    if (!state.persisted && !disposed) {
      for (const type of events) target?.addEventListener?.(type, onGesture, listenerOptions);
    }
    return { ...state };
  })();

  return {
    ready,
    dispose() {
      disposed = true;
      detach();
    },
    getState: () => ({ ...state }),
  };
}
