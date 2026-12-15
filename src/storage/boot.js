import { ENGINE_MARKER, ENGINE_MARKER_KEY, migrateFromLocalStorage } from './migration/fromLocalStorage.js';
import { KV_KEYS } from './schema.js';

const withTimeout = (promise, ms) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('La base de datos tardó demasiado en abrir')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });

/**
 * Decide con qué motor arranca la app. Nunca lanza.
 *  - 'idb'      : IndexedDB (migrando desde localStorage la primera vez).
 *  - 'legacy'   : aún sin migrar y IndexedDB no sirve: todo sigue como antes, sobre localStorage.
 *  - 'recovery' : YA se había migrado pero la base no abre ('unavailable') o está vacía ('empty'). No se escribe
 *                 nada ni se muestran datos viejos como si fueran los actuales.
 */
export async function bootStorage({ storage, createStore, timeoutMs = 8000, now } = {}) {
  let marker = null;
  try {
    marker = storage.getItem(ENGINE_MARKER_KEY);
  } catch {
    /* sin acceso a localStorage */
  }
  const fallback = (error) =>
    marker ? { mode: 'recovery', reason: 'unavailable', error, store: null } : { mode: 'legacy', error };

  let store;
  let hydration;
  try {
    store = createStore();
    hydration = await withTimeout(store.init(), timeoutMs);
  } catch (error) {
    // si la base abre tarde, soltar la conexión para no bloquear a otras pestañas
    store?.init().then(() => store.close(), () => {});
    return fallback(error);
  }

  let migration = { status: 'already', corrupt: [] };
  if (!hydration.settings[KV_KEYS.META]?.migration) {
    // Marcado como migrado y sin rastro en la base: la borraron o la desalojaron. No re-migrar datos viejos solos.
    if (marker) return { mode: 'recovery', reason: 'empty', store };
    try {
      migration = await migrateFromLocalStorage({ store, storage, now });
      hydration = await store.hydrate();
    } catch (error) {
      await store.close().catch(() => {});
      return { mode: 'legacy', error };
    }
  }
  try {
    storage.setItem(ENGINE_MARKER_KEY, ENGINE_MARKER);
  } catch {
    /* sin espacio para la marca: la base ya es la fuente de verdad */
  }
  return { mode: 'idb', store, hydration, migration };
}
