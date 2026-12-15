/**
 * Esquema de la base IndexedDB de Safad (una por origen). Es la ÚNICA fuente de verdad de stores e índices:
 * la usan el backend IndexedDB (upgrade) y el backend en memoria (tests y modo degradado).
 */
export let DB_NAME = 'safad';
export function selectAccount(id) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Cuenta no válida');
  DB_NAME = 'safad-' + id;
}
export const DB_VERSION = 1;

export const STORES = Object.freeze({
  SESSION: 'session', // caliente: bloque de estudio en curso
  EXAMS: 'exams', // entidades editables por id
  PROFILES: 'profiles',
  REWARD_CATALOG: 'rewardCatalog',
  KV: 'kv', // singletons: ajustes, agregado de recompensas, metadatos
  FOCUS_SESSIONS: 'focusSessions', // histórico append-only
  REWARD_CLAIMS: 'rewardClaims', // histórico append-only
  DAILY_STATS: 'dailyStats', // rollup diario
  CHECKPOINTS: 'checkpoints', // resiliencia (F5)
  HANDLES: 'handles', // FileSystemFileHandle vinculado (F6)
});

/** Claves del store kv. `rewards` solo lo escribe el repositorio de recompensas (CAS por rev). */
export const KV_KEYS = Object.freeze({
  PINNED_EXAM_ID: 'pinnedExamId',
  HIDE_FINALIZED: 'hideFinalized',
  ACADEMIC: 'academic',
  POMODORO_CONFIG: 'pomodoroConfig',
  REWARDS: 'rewards',
  META: 'meta',
  BACKUP_STATUS: 'backupStatus',
  FLAGS: 'flags',
  EXAM_ORDER: 'examOrder', // IndexedDB devuelve por id: el orden de las listas se guarda aparte
  PROFILE_ORDER: 'profileOrder',
  ORIGIN_ID: 'originId', // identifica este navegador/origen en los respaldos
});

export const SESSION_KEYS = Object.freeze({ ACTIVE_BLOCK: 'activeBlock' });

/**
 * keyPath por store e índices. Notas:
 *  - IndexedDB no indexa los registros cuyo valor de índice es null/undefined/booleano: `byArchivedAt`
 *    contiene solo los exámenes archivados.
 *  - Los índices compuestos ['ts','id'] hacen la paginación por cursor exacta aun con marcas de tiempo repetidas.
 */
export const SCHEMA = Object.freeze({
  [STORES.SESSION]: { keyPath: 'key', indexes: [] },
  [STORES.EXAMS]: {
    keyPath: 'id',
    indexes: [
      { name: 'byTargetDate', keyPath: 'targetDate' },
      { name: 'byArchivedAt', keyPath: 'archivedAt' },
    ],
  },
  [STORES.PROFILES]: { keyPath: 'id', indexes: [] },
  [STORES.REWARD_CATALOG]: { keyPath: 'id', indexes: [] },
  [STORES.KV]: { keyPath: 'key', indexes: [] },
  [STORES.FOCUS_SESSIONS]: {
    keyPath: 'id',
    indexes: [
      { name: 'byDay', keyPath: 'dayKey' },
      { name: 'byTs', keyPath: ['ts', 'id'] },
    ],
  },
  [STORES.REWARD_CLAIMS]: {
    keyPath: 'id',
    indexes: [
      { name: 'byClaimedAt', keyPath: ['claimedTs', 'id'] },
      { name: 'byTierAt', keyPath: ['tier', 'claimedTs'] },
    ],
  },
  [STORES.DAILY_STATS]: { keyPath: 'day', indexes: [] },
  [STORES.CHECKPOINTS]: {
    keyPath: 'id',
    indexes: [
      { name: 'byCreatedAt', keyPath: 'createdAt' },
      { name: 'byKind', keyPath: 'kind' },
    ],
  },
  [STORES.HANDLES]: { keyPath: 'key', indexes: [] },
});

/** Stores cuyos registros llevan `rev` (contador de commits) y `updatedAt`, sellados al escribir. */
export const STAMPED_STORES = new Set([STORES.EXAMS, STORES.PROFILES, STORES.REWARD_CATALOG, STORES.KV]);

export const keyPathOf = (store) => SCHEMA[store].keyPath;

/** Migraciones en cascada: cada versión futura añade su bloque `if (oldVersion < N)`. */
export function upgradeSchema(db, oldVersion) {
  if (oldVersion < 1) {
    for (const [name, def] of Object.entries(SCHEMA)) {
      const store = db.createObjectStore(name, { keyPath: def.keyPath });
      for (const index of def.indexes) {
        store.createIndex(index.name, index.keyPath, { unique: false });
      }
    }
  }
}
