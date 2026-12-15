/**
 * Estado observable del almacenamiento para la interfaz. `report(domain, ok)` lleva la cuenta por dominio: un
 * éxito de las entidades no puede ocultar que las recompensas siguen sin guardarse.
 */
export function createStorageStatus() {
  let state = { writeFailing: false, outdated: false, legacyTabWriting: false };
  const failing = new Set();
  const listeners = new Set();

  function set(patch) {
    const next = { ...state, ...patch };
    if (Object.keys(next).every((key) => next[key] === state[key])) return;
    state = next;
    listeners.forEach((listener) => listener(state));
  }

  return {
    get: () => state,
    set,
    report(domain, ok, error) {
      if (ok) {
        failing.delete(domain);
      } else {
        failing.add(domain);
        console.error('No se pudieron guardar los datos (' + domain + ')', error);
      }
      set({ writeFailing: failing.size > 0 });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
