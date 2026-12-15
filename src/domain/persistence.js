import { normalizeExams, SCHEMA_VERSION } from './scope.js';
import {
  POMODORO_STORAGE_KEYS,
  getInitialTimerConfig,
  getInitialRewardsState,
  sanitizeTimerConfig,
  sanitizeCustomProfiles,
  hydrateRewardsState,
} from '../utils/pomodoro.js';

export const STORAGE_KEY = 'safad_parciales_countdown_data_v2';
export const BACKUP_V2_KEY = 'safad_parciales_countdown_data_v2_backup_pre_v3';
export const PINNED_STORAGE_KEY = 'safad_parciales_countdown_pinned_id_v2';
export const HIDE_FINALIZED_KEY = 'safad_parciales_countdown_hide_finalized_v2';
/** Bandera de la migración única que reinicia combos inflados por el bug previo. */
export const COMBO_HOTFIX_KEY = 'safad_pomodoro_flow_hotfix_combo_v1';
/** Sufijo de la copia de cuarentena de una clave cuyo contenido no se pudo interpretar. */
export const CORRUPT_SUFFIX = '__corrupt';

const needsMigration = (list) => list.some((e) => e && typeof e === 'object' && !(e.schemaVersion >= SCHEMA_VERSION));

/**
 * Carga los exámenes guardados y los migra a v3 de forma perezosa e idempotente.
 * La primera vez que encuentra datos v2 guarda una copia literal en BACKUP_V2_KEY (nunca la sobrescribe).
 * `storage` es cualquier objeto con getItem/setItem (localStorage en la app, un mock en las pruebas).
 */
export function loadExams(storage) {
  const saved = storage.getItem(STORAGE_KEY);
  if (saved === null) return [];
  const parsed = JSON.parse(saved);
  if (!Array.isArray(parsed)) return [];
  if (needsMigration(parsed) && storage.getItem(BACKUP_V2_KEY) === null) {
    storage.setItem(BACKUP_V2_KEY, saved);
  }
  return normalizeExams(parsed);
}

// ---------------------------------------------------------------------------------------------
// Carga "fail-closed": un dato que no se puede interpretar NO se descarta en silencio ni se pisa.
// Se conserva literal en una clave de cuarentena y la app arranca con valores por defecto.
// ---------------------------------------------------------------------------------------------

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Lee una clave JSON sin lanzar nunca.
 * status: 'missing' (no existe o es cadena vacía) | 'ok' | 'corrupt' (no parsea) | 'unavailable' (storage inaccesible)
 */
export function readJsonKey(storage, key) {
  let raw;
  try {
    raw = storage.getItem(key);
  } catch {
    return { status: 'unavailable', value: null, raw: null };
  }
  if (raw === null || raw === undefined || raw === '') return { status: 'missing', value: null, raw: null };
  try {
    return { status: 'ok', value: JSON.parse(raw), raw };
  } catch {
    return { status: 'corrupt', value: null, raw };
  }
}

/** Hash FNV-1a de 32 bits (hex): da un sufijo determinista a copias de cuarentena distintas. */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Copia el valor crudo de `key` a su clave de cuarentena. Idempotente: repetirla con el mismo contenido
 * (StrictMode, recargas) no crea copias nuevas. Devuelve la clave usada, o null si no se pudo guardar.
 */
export function quarantineRaw(storage, key, raw) {
  try {
    const primary = `${key}${CORRUPT_SUFFIX}`;
    const current = storage.getItem(primary);
    if (current === null) {
      storage.setItem(primary, raw);
      return primary;
    }
    if (current === raw) return primary;
    // Ya hay otra copia dañada distinta: se guarda aparte con un sufijo derivado del contenido
    const hashed = `${primary}_${fnv1a(raw)}`;
    const existing = storage.getItem(hashed);
    if (existing === null) storage.setItem(hashed, raw);
    else if (existing !== raw) return null;
    return hashed;
  } catch {
    return null;
  }
}

/** Igualdad por valor (JSON) con el estado por defecto: robusta ante el doble montaje de StrictMode. */
export function isStillDefault(current, defaultValue) {
  try {
    return JSON.stringify(current) === JSON.stringify(defaultValue);
  } catch {
    return false;
  }
}

/**
 * Guarda de escritura de una clave según cómo se cargó:
 *  - 'open'    se escribe con normalidad.
 *  - 'held'    estaba dañada y HAY copia en cuarentena: no se pisa mientras el valor siga siendo el de arranque;
 *              el primer cambio real la abre.
 *  - 'blocked' estaba dañada y NO se pudo copiar (sin espacio): el original es la única copia, así que no se
 *              escribe. Lo levantan una recarga que sí consiga copiarla o un reemplazo explícito.
 *
 * `discard()`: reemplazos que el usuario pide a propósito (borrar todo, importar un respaldo): abre siempre.
 */
export function createWriteGuard({ corrupt = false, copyFailed = false } = {}) {
  let state = !corrupt ? 'open' : copyFailed ? 'blocked' : 'held';
  return {
    get state() {
      return state;
    },
    /** `isDefault` solo se evalúa mientras la clave está retenida. */
    shouldWrite(isDefault) {
      if (state === 'blocked') return false;
      if (state === 'held') {
        if (isDefault()) return false;
        state = 'open';
      }
      return true;
    },
    discard() {
      state = 'open';
    },
  };
}

/**
 * Como loadExams, pero sin lanzar y sin perder datos: un JSON que no parsea o que no es un array queda
 * intacto en su clave y copiado a `<clave>__corrupt`. Devuelve { exams, status, quarantineKey, quarantineFailed }.
 */
export function loadExamsSafe(storage) {
  const read = readJsonKey(storage, STORAGE_KEY);
  if (read.status === 'missing' || read.status === 'unavailable') {
    return { exams: [], status: read.status, quarantineKey: null, quarantineFailed: false };
  }
  if (read.status === 'corrupt' || !Array.isArray(read.value)) {
    const quarantineKey = quarantineRaw(storage, STORAGE_KEY, read.raw);
    return { exams: [], status: 'corrupt', quarantineKey, quarantineFailed: quarantineKey === null };
  }
  try {
    if (needsMigration(read.value) && storage.getItem(BACKUP_V2_KEY) === null) {
      storage.setItem(BACKUP_V2_KEY, read.raw);
    }
  } catch {
    // Sin espacio para la copia pre-v3: se carga igualmente (los datos v3 son una conversión sin pérdida)
  }
  try {
    return { exams: normalizeExams(read.value), status: 'ok', quarantineKey: null, quarantineFailed: false };
  } catch {
    const quarantineKey = quarantineRaw(storage, STORAGE_KEY, read.raw);
    return { exams: [], status: 'corrupt', quarantineKey, quarantineFailed: quarantineKey === null };
  }
}

/**
 * Carga la configuración, los perfiles y las recompensas del Pomodoro con la misma sanitización de siempre,
 * pero cada rama dañada se pone en cuarentena en vez de descartarse. Nunca lanza.
 * Devuelve { config, customProfiles, rewards, corrupt: {config, profiles, rewards}, quarantine: {...}, quarantineFailed }.
 */
export function loadPomodoroStateSafe(storage) {
  const result = {
    config: getInitialTimerConfig(),
    customProfiles: [],
    rewards: getInitialRewardsState(),
    corrupt: { config: false, profiles: false, rewards: false },
    quarantine: { config: null, profiles: null, rewards: null },
    quarantineFailed: false,
  };

  const loadBranch = (field, key, isValidShape, apply) => {
    const read = readJsonKey(storage, key);
    if (read.status === 'missing' || read.status === 'unavailable') return;
    try {
      if (read.status === 'corrupt' || !isValidShape(read.value)) throw new Error('forma inválida');
      apply(read.value);
    } catch {
      result.corrupt[field] = true;
      const quarantineKey = quarantineRaw(storage, key, read.raw);
      result.quarantine[field] = quarantineKey;
      if (quarantineKey === null) result.quarantineFailed = true;
    }
  };

  loadBranch('config', POMODORO_STORAGE_KEYS.CONFIG, isPlainObject, (v) => {
    result.config = sanitizeTimerConfig(v);
  });
  loadBranch('profiles', POMODORO_STORAGE_KEYS.CUSTOM_PROFILES, Array.isArray, (v) => {
    result.customProfiles = sanitizeCustomProfiles(v);
  });
  loadBranch('rewards', POMODORO_STORAGE_KEYS.REWARDS_STATE, isPlainObject, (v) => {
    let applied = false;
    try {
      applied = Boolean(storage.getItem(COMBO_HOTFIX_KEY));
    } catch {
      applied = true;
    }
    result.rewards = hydrateRewardsState(v, { comboHotfixApplied: applied });
    if (!applied) {
      try {
        storage.setItem(COMBO_HOTFIX_KEY, 'true');
      } catch {
        // ignore
      }
    }
  });

  return result;
}
