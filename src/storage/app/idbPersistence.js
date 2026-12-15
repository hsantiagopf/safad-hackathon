import { KV_KEYS } from '../schema.js';
import { withRewardIds } from '../ids.js';
import { LEGACY_STUDY_KEYS } from '../migration/fromLocalStorage.js';
import { normalizeExams } from '../../domain/scope.js';
import {
  sanitizeTimerConfig,
  sanitizeCustomProfiles,
  hydrateRewardsState,
  sanitizeRewardsState,
  getInitialTimerConfig,
  getInitialRewardsState,
} from '../../utils/pomodoro.js';
import { createStorageStatus } from './status.js';
import { createTimerLock } from './timerLock.js';
import { createBackupService } from '../backup/service.js';
import { createLinkedFile } from '../backup/linkedFile.js';
import { createBackupMonitor } from '../backup/monitor.js';
import { STORES, SESSION_KEYS } from '../schema.js';

// `rev`/`updatedAt` son del almacenamiento: la UI (y el backup) ven las entidades como siempre
const withoutStamps = (record) => {
  const { rev, updatedAt, ...rest } = record;
  return rest;
};

/** Ordena por la lista de ids guardada; lo que no figure va al final. */
function inOrder(records, ids) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const ordered = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (byId.has(id)) {
      ordered.push(byId.get(id));
      byId.delete(id);
    }
  }
  return [...ordered, ...byId.values()];
}

/** Estado inicial de la UI a partir de la hidratación, con la misma sanitización que se aplicaba a localStorage. */
export function hydrationToInitial(hydration) {
  const settings = hydration.settings;
  return {
    exams: normalizeExams(inOrder(hydration.exams.map(withoutStamps), settings[KV_KEYS.EXAM_ORDER])),
    pinnedExamId: settings[KV_KEYS.PINNED_EXAM_ID] ?? null,
    academic: settings[KV_KEYS.ACADEMIC] ?? null,
    hideFinalized: settings[KV_KEYS.HIDE_FINALIZED] === true,
    config: settings[KV_KEYS.POMODORO_CONFIG]
      ? sanitizeTimerConfig(settings[KV_KEYS.POMODORO_CONFIG])
      : getInitialTimerConfig(),
    customProfiles: sanitizeCustomProfiles(
      inOrder(hydration.profiles.map(withoutStamps), settings[KV_KEYS.PROFILE_ORDER])
    ),
    rewards: hydration.rewards
      ? hydrateRewardsState(hydration.rewards, { comboHotfixApplied: true })
      : getInitialRewardsState(),
    activeBlock: hydration.activeBlock ?? null,
  };
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Lista nueva conservando la referencia de lo que no cambió (para que no se reescriba ni se repinte). */
function reuseList(prev, next) {
  const byId = new Map(prev.map((x) => [x.id, x]));
  const merged = next.map((x) => (byId.has(x.id) && sameJson(byId.get(x.id), x) ? byId.get(x.id) : x));
  return merged.length === prev.length && merged.every((x, i) => x === prev[i]) ? prev : merged;
}

/** Aplica a `last` lo que trae una relectura del disco y devuelve solo lo que cambió. */
function diffFromDisk(last, fresh) {
  const patch = {};
  for (const field of ['exams', 'customProfiles']) {
    const next = reuseList(last[field], fresh[field]);
    if (next !== last[field]) patch[field] = last[field] = next;
  }
  for (const field of ['pinnedExamId', 'hideFinalized', 'config', 'academic']) {
    if (!sameJson(fresh[field], last[field])) patch[field] = last[field] = fresh[field];
  }
  return patch;
}

const idsOf = (list) => JSON.stringify(list.map((x) => x.id));

/**
 * Motor IndexedDB detrás de la interfaz que usa la UI. Cada guardado recibe el estado completo y persiste solo lo
 * que cambió (por referencia). Las escrituras se confirman al terminar la acción (microtarea), así que no se pierde
 * durabilidad frente al guardado síncrono anterior.
 */
export function createIdbPersistence({
  store,
  hydration,
  storage,
  migration = { status: 'already', corrupt: [] },
  status = createStorageStatus(),
  eventTarget = globalThis.window,
  appVersion = 'dev',
  backup = createBackupService({ store, appVersion }),
  linkedFile = createLinkedFile({ store, service: backup }),
  monitor = createBackupMonitor({ store, service: backup, link: linkedFile }),
}) {
  const initial = hydrationToInitial(hydration);
  const last = { ...initial };
  let unsaved = []; // comandos de recompensas que no se pudieron escribir
  const timer = createTimerLock({ tabSync: store.tabSync });

  // Una pestaña con la versión ANTERIOR sigue escribiendo en localStorage: esos cambios no llegan aquí
  eventTarget?.addEventListener?.('storage', (event) => {
    if (event.newValue !== null && LEGACY_STUDY_KEYS.includes(event.key)) status.set({ legacyTabWriting: true });
  });

  let flushQueued = false;
  const flushSoon = () => {
    if (flushQueued) return;
    flushQueued = true;
    queueMicrotask(() => {
      flushQueued = false;
      store.flush().then(
        () => status.report('entities', true),
        (error) => status.report('entities', false, error)
      );
    });
  };

  // Mientras se reemplazan TODOS los datos (y hasta recargar) la UI aún muestra los antiguos: no debe guardarlos
  let frozen = false;

  const enqueue = (write) => {
    if (frozen) return;
    try {
      write();
      flushSoon();
    } catch (error) {
      status.report('entities', false, error);
    }
  };

  const saveList = (field, orderKey, repo) => (next) => {
    if (next === last[field]) return;
    enqueue(() => {
      repo.saveDiff(last[field], next);
      if (idsOf(next) !== idsOf(last[field])) store.settings.set(orderKey, next.map((x) => x.id));
      last[field] = next;
    });
  };

  const saveSetting = (field, key) => (value) => {
    if (value === last[field]) return;
    enqueue(() => {
      store.settings.set(key, value);
      last[field] = value;
    });
  };

  const writeRewards = (run) =>
    run().then(
      () => status.report('rewards', true),
      (error) => status.report('rewards', false, error)
    );

  return {
    engine: 'idb',
    status,
    initial,
    damagedNotice: () =>
      migration.status === 'migrated' && migration.corrupt.length
        ? '⚠️ Datos dañados detectados (' + migration.corrupt.join(', ') + '). No se migraron; el original se conserva intacto.'
        : null,
    unsavedSections: () => [],

    saveExams: saveList('exams', KV_KEYS.EXAM_ORDER, store.exams),
    saveProfiles: saveList('customProfiles', KV_KEYS.PROFILE_ORDER, store.profiles),
    savePinned: saveSetting('pinnedExamId', KV_KEYS.PINNED_EXAM_ID),
    saveAcademic: saveSetting('academic', KV_KEYS.ACADEMIC),
    saveHideFinalized: saveSetting('hideFinalized', KV_KEYS.HIDE_FINALIZED),
    saveConfig: saveSetting('config', KV_KEYS.POMODORO_CONFIG),

    /**
     * Comando atómico (completar bloque, canjear, comprar…): `updater` puro sobre el estado MÁS FRESCO del disco,
     * dentro de una transacción; dos pestañas no se pisan. Devuelve el estado guardado, o null si no se pudo
     * escribir: entonces el comando queda pendiente y se repite junto con el siguiente.
     */
    async commandRewards(updater, { clearActiveBlock = false, sessionId } = {}) {
      if (frozen) return null;
      const command={updater,sessionId};
      const batch = [...unsaved,command];
      const extra = {sessionIds:batch.map(c=>c.sessionId).filter(Boolean)};
      if (clearActiveBlock) {
        store.session.dispose(); // sin escrituras diferidas que resuciten el bloque terminado
        extra.extraOps = [{ kind: 'delete', store: STORES.SESSION, key: SESSION_KEYS.ACTIVE_BLOCK }];
        extra.extraStores = [STORES.SESSION];
      }
      try {
        const { rewards: next } = await store.rewards.update(
          (disk,known) => batch.reduce((state, c) => {
            if(c.sessionId&&known.has(c.sessionId))return state;
            if(c.sessionId)known.add(c.sessionId);
            return c.updater(state);
          }, sanitizeRewardsState(disk)),
          extra
        );
        unsaved = unsaved.filter((u) => !batch.includes(u));
        status.report('rewards', true);
        return next;
      } catch (error) {
        if (!unsaved.some(c=>c.updater===updater)) unsaved.push(command);
        status.report('rewards', false, error);
        return null;
      }
    },
    /** Página de sesiones anteriores a `oldest` (la más antigua que ya se muestra). */
    async loadOlderSessions(oldest, limit = 30) {
      if (!oldest) return { items: [], next: null };
      const before = { ts: Date.parse(oldest.timestamp) || 0, id: oldest.id };
      return store.history.sessionsPage({ before, limit });
    },
    countSessions: async () => store.history.countSessions(),
    studyRange: (from,to) => store.history.sessionsByDayRange(from,to),
    // En IndexedDB las recompensas solo cambian por comandos o reemplazos: no hay nada que volcar desde la UI
    // (volcar la copia en memoria podría pisar lo que escribió otra pestaña)
    saveRewards() {},
    /** Reiniciar o restaurar: reemplazo destructivo (si no, lo borrado reaparecería al recargar). */
    replacePomodoro(rewards) {
      if (frozen) return;
      unsaved = [];
      const safe = withRewardIds(rewards);
      writeRewards(() => store.rewards.replace(safe));
    },
    onReplaceExams() {},

    // --- Bloque en curso y varias pestañas ---
    timer,
    saveActiveBlock: (block, options) =>
      frozen
        ? Promise.resolve()
        : store.session.save(block, options).catch((error) => status.report('block', false, error)),

    // --- Respaldos ---
    backup,
    linkedFile,
    monitor, // se arranca desde main.jsx
    /** Operación que reemplaza todos los datos; si va bien, hay que recargar la página justo después. */
    async replaceEverything(run) {
      frozen = true;
      store.session.dispose();
      try {
        return await run(backup);
      } catch (error) {
        frozen = false;
        throw error;
      }
    },
    async loadActiveBlock() {
      await store.flush();
      return store.session.get();
    },
    /** `handler(patch)` recibe lo que otra pestaña cambió, releído del disco (la única fuente de verdad). */
    subscribeRemote(handler) {
      let scheduled = null;
      let rewardsTouched = false;
      const apply = async () => {
        scheduled = null;
        const withRewards = rewardsTouched;
        rewardsTouched = false;
        try {
          await store.flush();
          const fresh = hydrationToInitial(await store.hydrate());
          const patch = diffFromDisk(last, fresh);
          if (withRewards) patch.rewards = fresh.rewards;
          if (Object.keys(patch).length) handler(patch);
        } catch (error) {
          console.warn('No se pudieron leer los cambios de otra pestaña', error);
        }
      };
      const unsubscribe = store.subscribe((message) => {
        if (message.type !== 'changed') return;
        const touched = Object.keys(message.stores || {}).filter((name) => name !== STORES.SESSION);
        if (!touched.length) return;
        const kvKeys = message.stores[STORES.KV];
        if (kvKeys === '*' || kvKeys?.includes(KV_KEYS.REWARDS) || touched.includes(STORES.FOCUS_SESSIONS)) {
          rewardsTouched = true;
        }
        if (!scheduled) scheduled = setTimeout(apply, 60);
      });
      return () => {
        clearTimeout(scheduled);
        unsubscribe();
      };
    },
    /** "Eliminar todos los datos": también las claves antiguas, para que una recuperación no resucite lo borrado. */
    onDeleteAll() {
      // El archivo vinculado conserva lo anterior: si siguiera sincronizando, guardaría el vacío encima
      linkedFile.unlink().catch(() => {});
      for (const key of LEGACY_STUDY_KEYS) {
        try {
          storage.removeItem(key);
        } catch {
          /* ignore */
        }
      }
    },
    flush: () => store.flush(),
  };
}
