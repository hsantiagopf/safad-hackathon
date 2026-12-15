import { STORES, KV_KEYS } from './schema.js';
import { toPersistedRewards } from './rewardsShape.js';
import { appendSessionsInTx, appendClaimsInTx } from './repos/historyRepo.js';
import { syncCatalogInTx } from './repos/rewardsRepo.js';

const DATA_STORES = [
  STORES.EXAMS,
  STORES.PROFILES,
  STORES.REWARD_CATALOG,
  STORES.FOCUS_SESSIONS,
  STORES.REWARD_CLAIMS,
  STORES.DAILY_STATS,
  STORES.SESSION,
  STORES.KV,
];

/**
 * Reemplaza TODOS los datos de estudio por la foto dada en UNA transacción (migración; en F5, restaurar respaldos).
 * Antes de confirmar verifica los conteos: si algo no cuadra lanza y no queda nada escrito. Los puntos de
 * restauración (`checkpoints`) no se vacían.
 *
 * data: { exams, profiles, settings, rewards, sessions, claims }  ·  meta: se guarda en kv.meta  ·  checkpoint?
 */
export async function importSnapshot(backend, data, { meta, checkpoint, nowIso } = {}) {
  const { exams = [], profiles = [], settings = {}, rewards = null, sessions = [], claims = [] } = data || {};
  const catalog = rewards?.customRewardsCatalog ?? [];

  return backend.transaction(
    [...DATA_STORES, STORES.CHECKPOINTS],
    async (tx) => {
      for (const store of DATA_STORES) tx.clear(store);

      const putRecord = (store, value) => tx.put(store, { ...value, rev: 1, updatedAt: nowIso });
      const putSetting = (key, value) => putRecord(STORES.KV, { key, value });

      for (const exam of exams) putRecord(STORES.EXAMS, exam);
      for (const profile of profiles) putRecord(STORES.PROFILES, profile);
      for (const [key, value] of Object.entries(settings)) if (value !== undefined) putSetting(key, value);
      putSetting(KV_KEYS.EXAM_ORDER, exams.map((e) => e.id));
      putSetting(KV_KEYS.PROFILE_ORDER, profiles.map((p) => p.id));
      if (rewards) {
        putSetting(KV_KEYS.REWARDS, toPersistedRewards(rewards));
        syncCatalogInTx(tx, [], catalog);
      }
      await appendSessionsInTx(tx, sessions, nowIso);
      await appendClaimsInTx(tx, claims);
      if (checkpoint) tx.put(STORES.CHECKPOINTS, checkpoint);

      const counts = {
        exams: await tx.count(STORES.EXAMS),
        profiles: await tx.count(STORES.PROFILES),
        catalog: await tx.count(STORES.REWARD_CATALOG),
        sessions: await tx.count(STORES.FOCUS_SESSIONS),
        claims: await tx.count(STORES.REWARD_CLAIMS),
      };
      const expected = {
        exams: exams.length,
        profiles: profiles.length,
        catalog: rewards ? catalog.length : 0,
        sessions: sessions.length,
        claims: claims.length,
      };
      for (const key of Object.keys(expected)) {
        if (counts[key] !== expected[key]) {
          throw new Error('Verificación fallida: ' + key + ' esperaba ' + expected[key] + ' y hay ' + counts[key]);
        }
      }
      if (meta) {
        putSetting(KV_KEYS.META, meta.migration ? { ...meta, migration: { ...meta.migration, counts } } : meta);
      }
      return counts;
    },
    { durability: 'strict' }
  );
}
