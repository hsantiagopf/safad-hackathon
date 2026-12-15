import { STORES, KV_KEYS } from '../schema.js';
import { sessionFromRecord, claimFromRecord } from '../repos/historyRepo.js';

const strip = (record) => {
  const { rev, updatedAt, order, ...rest } = record;
  return rest;
};
const inOrder = (records, ids) => {
  const byId = new Map(records.map((r) => [r.id, r]));
  const ordered = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (byId.has(id)) {
      ordered.push(byId.get(id));
      byId.delete(id);
    }
  }
  return [...ordered, ...byId.values()];
};
const newestFirst = (field) => (a, b) => b[field] - a[field] || (a.id < b.id ? 1 : -1);

/** Ajustes que viajan en un respaldo (los demás son propios de este navegador). */
export const BACKUP_SETTINGS = [KV_KEYS.ACADEMIC, KV_KEYS.PINNED_EXAM_ID, KV_KEYS.HIDE_FINALIZED, KV_KEYS.POMODORO_CONFIG];

/** Lee TODOS los datos de estudio (historial completo) en una sola transacción: una foto coherente. */
export async function readStudyData(backend) {
  const stores = [STORES.EXAMS, STORES.PROFILES, STORES.KV, STORES.REWARD_CATALOG, STORES.FOCUS_SESSIONS, STORES.REWARD_CLAIMS, STORES.DAILY_STATS];
  return backend.transaction(
    stores,
    async (tx) => {
      const [exams, profiles, kv, catalog, sessions, claims, days] = await Promise.all(stores.map((s) => tx.getAll(s)));
      const all = Object.fromEntries(kv.map((r) => [r.key, r.value]));
      const settings = {};
      for (const key of BACKUP_SETTINGS) if (all[key] !== undefined) settings[key] = all[key];
      return {
        exams: inOrder(exams.map(strip), all[KV_KEYS.EXAM_ORDER]),
        profiles: inOrder(profiles.map(strip), all[KV_KEYS.PROFILE_ORDER]),
        settings,
        rewards: all[KV_KEYS.REWARDS] ?? null,
        catalog: [...catalog].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(strip),
        sessions: [...sessions].sort(newestFirst('ts')).map(sessionFromRecord),
        claims: [...claims].sort(newestFirst('claimedTs')).map(claimFromRecord),
        days: days.map(({ updatedAt, ...day }) => day),
      };
    },
    { mode: 'readonly' }
  );
}
