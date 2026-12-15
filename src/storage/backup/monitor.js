/**
 * Observa los cambios guardados por esta pestaña: marca que hay algo sin respaldar y mantiene al día el archivo
 * vinculado (30 s después de un cambio importante; si no, como mucho una escritura cada 5 min; y al ocultarse).
 */
import { STORES, KV_KEYS } from '../schema.js';

export const CRITICAL_DELAY_MS = 30_000;
export const MIN_INTERVAL_MS = 300_000;

const DATA = [STORES.EXAMS, STORES.PROFILES, STORES.REWARD_CATALOG, STORES.FOCUS_SESSIONS, STORES.REWARD_CLAIMS];
// Ajustes propios de este navegador: no son cambios que respaldar (y backupStatus provocaría un bucle)
const OWN_KEYS = [KV_KEYS.BACKUP_STATUS, KV_KEYS.ORIGIN_ID, KV_KEYS.META, KV_KEYS.FLAGS];

/** 'critical' | 'normal' | null según lo que se haya guardado. */
export function classifyChange(summary) {
  const kv = summary[STORES.KV];
  const kvKeys = kv === '*' ? '*' : (kv ?? []).filter((k) => !OWN_KEYS.includes(k));
  if (
    summary[STORES.FOCUS_SESSIONS] ||
    summary[STORES.REWARD_CLAIMS] ||
    kvKeys === '*' ||
    kvKeys.includes(KV_KEYS.REWARDS)
  ) {
    return 'critical';
  }
  return kvKeys.length || DATA.some((name) => summary[name]) ? 'normal' : null;
}

const defaultTimers = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};

export function createBackupMonitor({
  store,
  service,
  link,
  timers = defaultTimers,
  doc = globalThis.document,
  storage = globalThis.navigator?.storage,
}) {
  let state = { status: {}, link: link.state(), persisted: null, usage: null, quota: null };
  const listeners = new Set();
  const set = (patch) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  };

  let due = null;
  let timer = null;
  let lastWrite = -Infinity;
  let dirty = false; // evita reescribir la marca en cada cambio

  async function refresh() {
    const status = await service.status();
    dirty = Boolean(status.dirtySince);
    let persisted = null;
    let estimate = {};
    try {
      persisted = (await storage?.persisted?.()) ?? null;
      estimate = (await storage?.estimate?.()) ?? {};
    } catch {
      /* sin soporte */
    }
    set({ status, persisted, usage: estimate.usage ?? null, quota: estimate.quota ?? null, link: link.state() });
  }

  const cancel = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    due = null;
  };

  function schedule(at) {
    if (due !== null && due <= at) return;
    cancel();
    due = at;
    timer = timers.setTimeout(run, Math.max(0, at - timers.now()));
  }

  async function run() {
    cancel();
    const result = await link.write();
    if (result.status === 'written') lastWrite = timers.now();
    if (result.status === 'error') schedule(timers.now() + MIN_INTERVAL_MS);
    await refresh().catch(() => {});
    return result;
  }

  const planWrite = (critical) => {
    const soon = timers.now() + CRITICAL_DELAY_MS;
    schedule(critical ? soon : Math.max(soon, lastWrite + MIN_INTERVAL_MS));
  };

  async function onChange(summary) {
    const kind = classifyChange(summary);
    if (!kind) return;
    if (link.state().linked) planWrite(kind === 'critical');
    if (!dirty) {
      dirty = true;
      try {
        await service.updateStatus({ dirtySince: new Date(timers.now()).toISOString() });
        await refresh();
      } catch {
        dirty = false;
      }
    }
  }

  // Otra pestaña cambió algo: si esta sabe del archivo, lo pone al día (la otra puede cerrarse antes)
  function onRemote(message) {
    if (message.type !== 'changed') return;
    const stores = message.stores ?? {};
    const kind = classifyChange(stores);
    if (kind && link.state().linked) planWrite(kind === 'critical');
    const kv = stores[STORES.KV];
    if (kv === '*' || kv?.includes(KV_KEYS.BACKUP_STATUS)) refresh().catch(() => {});
  }

  const onVisibility = () => {
    if (doc?.visibilityState === 'hidden') {
      if (due !== null) run().catch(() => {});
    } else {
      // Al volver: puede que otra pestaña haya vinculado, desvinculado o respaldado
      link.load().then(refresh).catch(() => {});
    }
  };

  let stop = null;

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    /** Escribe ya (botón «Guardar ahora» o tras vincular). */
    writeNow: run,
    async start() {
      if (stop) return;
      const offChange = store.onLocalChange((summary) => {
        onChange(summary);
      });
      const offRemote = store.subscribe(onRemote);
      const offLink = link.subscribe((next) => set({ link: next }));
      doc?.addEventListener?.('visibilitychange', onVisibility);
      stop = () => {
        offChange();
        offRemote();
        offLink();
        doc?.removeEventListener?.('visibilitychange', onVisibility);
        cancel();
      };
      await link.load();
      await refresh();
      // Quedó algo sin escribir en la sesión anterior
      if (state.link.linked && state.status.dirtySince) planWrite(true);
    },
    stop() {
      stop?.();
      stop = null;
    },
    async markNudged() {
      await service.updateStatus({ lastNudgeAt: new Date(timers.now()).toISOString() });
      await refresh();
    },
  };
}
