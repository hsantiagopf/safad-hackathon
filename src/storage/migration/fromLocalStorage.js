import {
  STORAGE_KEY,
  PINNED_STORAGE_KEY,
  HIDE_FINALIZED_KEY,
  BACKUP_V2_KEY,
  COMBO_HOTFIX_KEY,
  loadExamsSafe,
  loadPomodoroStateSafe,
} from '../../domain/persistence.js';
import { POMODORO_STORAGE_KEYS, createPomodoroBackupPayload, getInitialRewardsState } from '../../utils/pomodoro.js';
import { KV_KEYS } from '../schema.js';
import { ensureIds, withRewardIds } from '../ids.js';

/** Marca en localStorage: "los datos de estudio ya viven en IndexedDB". */
export const ENGINE_MARKER_KEY = 'safad_storage_engine';
export const ENGINE_MARKER = 'idb:1';

/** Claves de estudio del motor anterior. Tras migrar quedan CONGELADAS (no se vuelven a escribir). */
export const LEGACY_STUDY_KEYS = Object.freeze([
  'safad_academic',
  STORAGE_KEY,
  PINNED_STORAGE_KEY,
  HIDE_FINALIZED_KEY,
  POMODORO_STORAGE_KEYS.CONFIG,
  POMODORO_STORAGE_KEYS.CUSTOM_PROFILES,
  POMODORO_STORAGE_KEYS.REWARDS_STATE,
]);

const safeGet = (storage, key) => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Lee TODO lo guardado por el motor anterior con los mismos cargadores y la misma sanitización que usaba la app.
 * `raw` conserva los textos literales (también los dañados) para el punto de restauración previo a migrar.
 */
export function readLegacyData(storage) {
  const raw = {};
  for (const key of [...LEGACY_STUDY_KEYS, BACKUP_V2_KEY, COMBO_HOTFIX_KEY]) {
    const value = safeGet(storage, key);
    if (value !== null) raw[key] = value;
  }
  const isFresh = !LEGACY_STUDY_KEYS.some((key) => key in raw);

  const examsLoad = loadExamsSafe(storage);
  const pomodoro = loadPomodoroStateSafe(storage);

  const corrupt = [];
  if (examsLoad.status === 'corrupt') corrupt.push('exámenes');
  if (pomodoro.corrupt.config) corrupt.push('ajustes del Pomodoro');
  if (pomodoro.corrupt.profiles) corrupt.push('perfiles del Pomodoro');
  if (pomodoro.corrupt.rewards) corrupt.push('progreso del Pomodoro');

  const has = (key, damaged) => key in raw && raw[key] !== '' && !damaged;
  const rewards = has(POMODORO_STORAGE_KEYS.REWARDS_STATE, pomodoro.corrupt.rewards)
    ? withRewardIds(pomodoro.rewards)
    : null;

  const settings = {};
  if (raw.safad_academic) {
    try { settings.academic = JSON.parse(raw.safad_academic); } catch { corrupt.push('materias'); }
  }
  if (raw[PINNED_STORAGE_KEY]) settings[KV_KEYS.PINNED_EXAM_ID] = raw[PINNED_STORAGE_KEY];
  if (HIDE_FINALIZED_KEY in raw) settings[KV_KEYS.HIDE_FINALIZED] = raw[HIDE_FINALIZED_KEY] === 'true';
  if (has(POMODORO_STORAGE_KEYS.CONFIG, pomodoro.corrupt.config)) settings[KV_KEYS.POMODORO_CONFIG] = pomodoro.config;

  return {
    raw,
    isFresh,
    corrupt,
    data: {
      exams: ensureIds(examsLoad.exams, 'exam'),
      profiles: ensureIds(pomodoro.customProfiles, 'custom'),
      settings,
      rewards,
      sessions: rewards?.sessionHistory ?? [],
      claims: rewards?.claimedRewardsHistory ?? [],
    },
  };
}

/**
 * Migra a IndexedDB una sola vez. El lock se toma por FUERA de la transacción (dos pestañas no migran a la vez) y
 * dentro se vuelve a comprobar. Todo se escribe y verifica en una sola transacción: o entra completo o nada.
 * Las claves antiguas no se tocan.
 */
export async function migrateFromLocalStorage({ store, storage, now = () => new Date() }) {
  return store.runExclusive('safad:migration', async () => {
    const meta = await store.settings.get(KV_KEYS.META);
    if (meta?.migration) return { status: 'already', corrupt: [] };

    const legacy = readLegacyData(storage);
    const at = now().toISOString();
    const checkpoint = Object.keys(legacy.raw).length
      ? { id: 'pre-migration', kind: 'pre-migration', createdAt: at, raw: legacy.raw }
      : undefined;
    const from = legacy.isFresh ? 'none' : 'localStorage';
    const counts = await store.importSnapshot(legacy.data, {
      meta: { schema: 1, migration: { from, at, corrupt: legacy.corrupt } },
      checkpoint,
    });
    return { status: legacy.isFresh ? 'fresh' : 'migrated', corrupt: legacy.corrupt, counts };
  });
}

/** Respaldo (formato v2 de siempre) con los datos de antes de migrar: para la pantalla de recuperación. */
export function buildLegacyBackup(storage, now = () => new Date()) {
  const { data } = readLegacyData(storage);
  return {
    backupVersion: 2,
    exportedAt: now().toISOString(),
    exams: data.exams,
    ...(data.settings.academic?{academic:data.settings.academic}:{}),
    pinnedExamId: data.settings[KV_KEYS.PINNED_EXAM_ID] ?? null,
    pomodoro: createPomodoroBackupPayload({
      config: data.settings[KV_KEYS.POMODORO_CONFIG],
      customProfiles: data.profiles,
      rewards: data.rewards ?? getInitialRewardsState(),
    }),
  };
}
