import { DB_NAME, STORES, KV_KEYS, SESSION_KEYS } from './schema.js';
import { openStudyDb } from './db.js';
import { createIdbBackend } from './backends/idbBackend.js';
import { createMemoryBackend } from './backends/memoryBackend.js';
import { applyOpsInTx, summarizeOps, storesOfOps, keyOfOp } from './backends/common.js';
import { createWriteQueue, attachLifecycle, StorageNotReadyError } from './writeQueue.js';
import { createTabSync } from './tabSync.js';
import { createEntityRepo } from './repos/entityRepo.js';
import { createSettingsRepo } from './repos/settingsRepo.js';
import { createRewardsRepo, readComposedRewards } from './repos/rewardsRepo.js';
import { createHistoryRepo } from './repos/historyRepo.js';
import { createSessionRepo } from './repos/sessionRepo.js';
import { getInitialRewardsState } from '../utils/pomodoro.js';
import { importSnapshot } from './snapshot.js';

export { StorageNotReadyError } from './writeQueue.js';
export { ConflictError, SESSION_WINDOW, CLAIM_WINDOW } from './repos/rewardsRepo.js';
export { STORES, KV_KEYS, SESSION_KEYS, DB_NAME, DB_VERSION } from './schema.js';

const defaultTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
  now: () => Date.now(),
};

/**
 * Motor de almacenamiento local-first de Safad. La UI solo habla con esta interfaz (patrón Repositorio):
 *   init() -> hidratación · exams / profiles (entidades) · settings (kv) · rewards (CAS) · history · session
 *   flush() · subscribe() · attachLifecycle() · runExclusive() · close()
 *
 * Fail-closed: hasta que init() termina con éxito, toda lectura y escritura lanza StorageNotReadyError.
 * Dos backends con el mismo contrato: 'idb' (producción) y 'memory' (pruebas y modo degradado).
 */
export function createStudyStore({
  backend: backendKind = 'idb',
  backendInstance = null,
  name = DB_NAME,
  openDb = openStudyDb,
  timers,
  tabSync: tabSyncOption,
  now = () => Date.now(),
  getInitialRewards = getInitialRewardsState,
  queueOptions = {},
  onError,
  onFatal,
  onRecovered,
  onDropped,
  onVersionChange,
} = {}) {
  const clock = timers ?? defaultTimers;
  const ownTabSync = !(tabSyncOption && typeof tabSyncOption === 'object');
  const tabSync =
    tabSyncOption && typeof tabSyncOption === 'object'
      ? tabSyncOption
      : createTabSync(tabSyncOption === false ? { BroadcastChannelImpl: null } : name === 'safad' ? {} : {channelName:name});

  let backend = null;
  let status = 'idle';
  let initPromise = null;
  let lastError = null;

  const getBackend = () => {
    if (status !== 'ready') throw new StorageNotReadyError('Almacenamiento no disponible (estado: ' + status + ')');
    return backend;
  };
  const nowIso = () => new Date(now()).toISOString();
  const localListeners = new Set();
  const publish = (summary) => {
    if (!summary || Object.keys(summary).length === 0) return;
    for (const listener of localListeners) {
      try {
        listener(summary);
      } catch {
        /* un observador no puede romper una escritura */
      }
    }
    try {
      tabSync.publish({ stores: summary });
    } catch {
      /* el aviso entre pestañas es best-effort */
    }
  };

  // Revisiones conocidas (store|clave): cargadas al hidratar y actualizadas tras cada confirmación. Permiten sellar
  // sin leer la base. Un id que no está es nuevo.
  const revisions = new Map();
  const revKey = (store, key) => store + '|' + key;
  const revOf = (store, key) => revisions.get(revKey(store, key)) || 0;
  function rememberRevisions(batch) {
    for (const op of batch) {
      if (op.kind === 'clear') {
        for (const key of [...revisions.keys()]) if (key.startsWith(op.store + '|')) revisions.delete(key);
      } else if (op.kind === 'delete') {
        revisions.delete(revKey(op.store, op.key));
      } else if (op.stamp) {
        const key = keyOfOp(op);
        revisions.set(revKey(op.store, key), revOf(op.store, key) + 1);
      }
    }
  }
  const learnRevisions = (store, records) => {
    for (const record of records) revisions.set(revKey(store, record.id ?? record.key), record.rev || 0);
  };

  async function applyBatch(batch, options) {
    if (storesOfOps(batch).length === 0) return;
    await getBackend().transaction(storesOfOps(batch), (tx) => applyOpsInTx(tx, batch, nowIso(), { revOf }), options);
    rememberRevisions(batch);
  }

  const queue = createWriteQueue({
    timers: clock,
    onError,
    onFatal,
    onRecovered,
    onDropped,
    ...queueOptions,
    commit: (batch) => applyBatch(batch),
    onFlushed: (batch) => publish(summarizeOps(batch)),
  });

  /** Comando crítico (clase A): transacción estricta inmediata, y el aviso va DESPUÉS de confirmar. */
  async function commitNow(ops) {
    await applyBatch(ops, { durability: 'strict' });
    publish(summarizeOps(ops));
  }

  const ctx = { backend: getBackend, queue, nowIso, publish, commitNow, timers: clock };

  const exams = createEntityRepo({ store: STORES.EXAMS, ctx });
  const profiles = createEntityRepo({ store: STORES.PROFILES, ctx });
  const settings = createSettingsRepo({ ctx });
  const rewards = createRewardsRepo({ ctx, getInitialRewards });
  const session = createSessionRepo({ ctx });
  const history = {
    ...createHistoryRepo({ ctx }),
    /** Cierre de bloque atómico: CAS de recompensas + alta de la sesión + rollup diario (+ extraOps) en una transacción. */
    commitFocusBlock: ({ rewardsUpdater, sessionEntry, extraOps, extraStores } = {}) =>
      rewards.update(rewardsUpdater, { appendSessions: sessionEntry ? [sessionEntry] : [], extraOps, extraStores }),
  };

  async function readHydration(b) {
    return b.transaction(
      [STORES.EXAMS, STORES.PROFILES, STORES.KV, STORES.FOCUS_SESSIONS, STORES.REWARD_CLAIMS, STORES.REWARD_CATALOG, STORES.SESSION],
      async (tx) => {
        const [examList, profileList, kvRecords, activeRecord, composed] = await Promise.all([
          tx.getAll(STORES.EXAMS),
          tx.getAll(STORES.PROFILES),
          tx.getAll(STORES.KV),
          tx.get(STORES.SESSION, SESSION_KEYS.ACTIVE_BLOCK),
          readComposedRewards(tx),
        ]);
        learnRevisions(STORES.EXAMS, examList);
        learnRevisions(STORES.PROFILES, profileList);
        learnRevisions(STORES.KV, kvRecords);
        const settingsMap = {};
        for (const record of kvRecords) if (record.key !== KV_KEYS.REWARDS) settingsMap[record.key] = record.value;
        return {
          exams: examList,
          profiles: profileList,
          settings: settingsMap,
          rewards: composed.full,
          rewardsRev: composed.rev,
          recentSessions: composed.parts.sessionHistory,
          recentClaims: composed.parts.claimedRewardsHistory,
          activeBlock: activeRecord ? activeRecord.value : null,
          isEmpty:
            examList.length === 0 &&
            profileList.length === 0 &&
            kvRecords.length === 0 &&
            !composed.exists &&
            composed.parts.sessionHistory.length === 0 &&
            !activeRecord,
        };
      },
      { mode: 'readonly' }
    );
  }

  /** Otra pestaña (un deploy nuevo) quiere subir el esquema: vaciar la cola y soltar la conexión. */
  async function handleVersionChange({ close }) {
    queue.disable();
    try {
      await queue.flush();
    } catch {
      /* lo pendiente queda en memoria; la pestaña pide recargar */
    }
    status = 'outdated';
    close();
    onVersionChange?.();
  }

  /** Abre el backend e hidrata. Promesa única (StrictMode): llamarla de nuevo devuelve la misma. */
  function init() {
    if (initPromise) return initPromise;
    status = 'opening';
    initPromise = (async () => {
      try {
        backend =
          backendInstance ??
          (backendKind === 'memory'
            ? createMemoryBackend()
            : createIdbBackend(await openDb({ name, onVersionChange: handleVersionChange })));
        const hydration = await readHydration(backend);
        status = 'ready';
        queue.enable();
        return hydration;
      } catch (error) {
        status = 'failed';
        lastError = error;
        queue.disable();
        throw error;
      }
    })();
    return initPromise;
  }

  async function close() {
    if (status === 'closed') return;
    try {
      await queue.flush();
    } catch (err) {
      console.error('No se pudo vaciar la cola de escritura al cerrar', err);
    }
    queue.dispose();
    session.dispose();
    if (ownTabSync) tabSync.close();
    backend?.close();
    status = 'closed';
  }

  return {
    get status() {
      return status;
    },
    get error() {
      return lastError;
    },
    get tabId() {
      return tabSync.tabId;
    },
    tabSync,
    get backendName() {
      return backend?.name ?? backendKind;
    },
    init,
    /** Vuelve a leer la hidratación (p. ej. tras migrar). */
    hydrate: async () => readHydration(getBackend()),
    /** Reemplaza todos los datos en una transacción verificada. Antes vacía la cola. */
    importSnapshot: async (data, options = {}) => {
      await queue.flush();
      const counts = await importSnapshot(getBackend(), data, { ...options, nowIso: nowIso() });
      revisions.clear();
      await readHydration(getBackend()); // vuelve a aprender las revisiones escritas por la importación
      publish(Object.fromEntries(Object.values(STORES).map((s) => [s, '*'])));
      return counts;
    },
    flush: () => queue.flush(),
    pending: () => queue.pending(),
    subscribe: (listener) => tabSync.subscribe(listener),
    /** Cambios confirmados por ESTA pestaña (resumen {store: ids}). */
    onLocalChange(listener) {
      localListeners.add(listener);
      return () => localListeners.delete(listener);
    },
    attachLifecycle: (options) => attachLifecycle(queue, options),
    /** Exclusión mutua entre pestañas. El lock se adquiere por FUERA de cualquier transacción. */
    runExclusive: (lockName, fn, options) => tabSync.withLock(lockName, fn, options),
    close,
    exams,
    profiles,
    settings,
    rewards,
    history,
    session,
    _internals: {
      queue,
      tabSync,
      get backend() {
        return backend;
      },
    },
  };
}
