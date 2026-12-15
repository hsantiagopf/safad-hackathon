/**
 * F2 - Migración de localStorage a IndexedDB, arranque y adaptadores de persistencia (fake-indexeddb).
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { generateInitialExams } from '../src/types/exam.js';
import { createStudyStore, STORES, KV_KEYS } from '../src/storage/index.js';
import { bootStorage } from '../src/storage/boot.js';
import {
  ENGINE_MARKER_KEY,
  ENGINE_MARKER,
  LEGACY_STUDY_KEYS,
  buildLegacyBackup,
  migrateFromLocalStorage,
} from '../src/storage/migration/fromLocalStorage.js';
import { createIdbPersistence, hydrationToInitial } from '../src/storage/app/idbPersistence.js';
import { createLegacyPersistence } from '../src/storage/app/legacyPersistence.js';
import { retireLegacyKeys } from '../src/storage/migration/retireLegacy.js';
import { createStorageStatus } from '../src/storage/app/status.js';
import { ensureIds, withRewardIds } from '../src/storage/ids.js';
import {
  STORAGE_KEY,
  PINNED_STORAGE_KEY,
  HIDE_FINALIZED_KEY,
  CORRUPT_SUFFIX,
  loadExamsSafe,
  loadPomodoroStateSafe,
} from '../src/domain/persistence.js';
import {
  POMODORO_STORAGE_KEYS as K,
  REWARD_ECONOMY,
  getInitialRewardsState,
  getInitialTimerConfig,
  getTodayDateKey,
  computePomodoroSignature,
  validateAndSanitizePomodoroBackup,
} from '../src/utils/pomodoro.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const memoryStorage = (init = {}) => {
  const data = { ...init };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
};

const mkSession = (i) => ({
  id: 'ses-' + (1000 + i),
  timestamp: new Date(Date.UTC(2026, 9, 1) + i * 3_600_000).toISOString(),
  minutes: 30,
  profileName: 'P',
  intention: 't' + i,
  xpEarned: 20,
  coinsEarned: 5,
  chestRarity: 'Comun',
  combo: 1,
});
const mkClaim = (i) => ({
  id: 'claim-' + (1000 + i),
  rewardId: 'r1',
  tier: 'iron',
  title: 'Premio ' + i,
  emoji: '*',
  cost: 100,
  claimedAt: new Date(Date.UTC(2026, 9, 2) + i * 3_600_000).toISOString(),
});

/** Datos legados realistas: exámenes v2 en orden invertido, fijado, filtro, config, perfiles y progreso completo. */
function legacyFixture() {
  const exams = generateInitialExams().reverse();
  const rewards = {
    ...getInitialRewardsState(),
    economyVersion: REWARD_ECONOMY.VERSION,
    totalBlocksCompleted: 30,
    totalMinutesStudied: 900,
    xp: 5000,
    coins: 1200,
    lastStudyDate: getTodayDateKey(),
    todayBlocks: 1,
    dailyStreak: 3,
    unlockedArtifacts: ['a'],
    sessionHistory: Array.from({ length: 30 }, (_, i) => mkSession(30 - i)),
    claimedRewardsHistory: Array.from({ length: 20 }, (_, i) => mkClaim(20 - i)),
    customRewardsCatalog: [{ id: 'r2', title: 'Cine', cost: 300 }, { id: 'r1', title: 'Cafe', cost: 100 }],
  };
  return memoryStorage({
    [STORAGE_KEY]: JSON.stringify(exams),
    [PINNED_STORAGE_KEY]: exams[2].id,
    [HIDE_FINALIZED_KEY]: 'true',
    [K.CONFIG]: JSON.stringify({ ...getInitialTimerConfig(), focusMinutes: 45 }),
    [K.CUSTOM_PROFILES]: JSON.stringify([{ id: 'custom-9', name: 'B', focusMinutes: 40 }, { id: 'custom-1', name: 'A', focusMinutes: 60 }]),
    [K.REWARDS_STATE]: JSON.stringify(rewards),
    safad_pomodoro_flow_hotfix_combo_v1: 'true',
  });
}

let dbCounter = 0;
const stores = [];
const newName = () => 'migr-' + ++dbCounter + '-' + Date.now();
const factory = (name, extra = {}) => () => {
  const store = createStudyStore({ name, tabSync: false, ...extra });
  stores.push(store);
  return store;
};
const boot = (storage, name, extra) => bootStorage({ storage, createStore: factory(name, extra) });

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('OK  ' + name);
};

async function suiteMigration() {
  await check('migracion fiel: la UI recibe lo mismo que daba localStorage (orden, firma, historial completo)', async () => {
    const storage = legacyFixture();
    const before = { ...storage.data };
    const reference = memoryStorage({ ...storage.data }); // los cargadores tienen efectos: se compara sobre una copia
    const exams = loadExamsSafe(reference).exams;
    const pomo = loadPomodoroStateSafe(reference);

    const result = await boot(storage, newName());
    assert.deepEqual([result.mode, result.migration.status, result.migration.corrupt], ['idb', 'migrated', []]);
    const initial = hydrationToInitial(result.hydration);
    assert.deepEqual(initial.exams, exams, 'exámenes y su orden');
    assert.equal(initial.pinnedExamId, before[PINNED_STORAGE_KEY]);
    assert.equal(initial.hideFinalized, true);
    assert.deepEqual(initial.config, pomo.config);
    assert.deepEqual(initial.customProfiles, pomo.customProfiles, 'perfiles y su orden');
    assert.deepEqual(initial.rewards, pomo.rewards);
    assert.equal(
      computePomodoroSignature(initial.rewards, initial.config, initial.customProfiles),
      computePomodoroSignature(pomo.rewards, pomo.config, pomo.customProfiles)
    );
    assert.equal(await result.store.history.countSessions(), 30);
    assert.equal((await result.store.history.recentClaims(100)).length, 20);

    assert.equal(storage.data[ENGINE_MARKER_KEY], ENGINE_MARKER);
    for (const key of Object.keys(before)) assert.equal(storage.data[key], before[key], 'clave antigua modificada: ' + key);
    const checkpoint = await result.store._internals.backend.get(STORES.CHECKPOINTS, 'pre-migration');
    assert.equal(checkpoint.raw[K.REWARDS_STATE], before[K.REWARDS_STATE]);
  });

  await check('segundo arranque: no vuelve a migrar y las claves antiguas quedan congeladas', async () => {
    const storage = legacyFixture();
    const name = newName();
    const first = await boot(storage, name);
    await first.store.close();
    storage.setItem(STORAGE_KEY, '[]'); // p. ej. una pestana antigua escribiendo despues
    const second = await boot(storage, name);
    assert.deepEqual([second.mode, second.migration.status], ['idb', 'already']);
    assert.equal(hydrationToInitial(second.hydration).exams.length, 4);
  });

  await check('instalacion nueva: base vacia, marcada como migrada y sin registro de recompensas', async () => {
    const storage = memoryStorage();
    const result = await boot(storage, newName());
    assert.deepEqual([result.mode, result.migration.status], ['idb', 'fresh']);
    const initial = hydrationToInitial(result.hydration);
    assert.deepEqual([initial.exams, initial.pinnedExamId, initial.hideFinalized], [[], null, false]);
    assert.deepEqual(initial.rewards, getInitialRewardsState());
    assert.equal(storage.data[ENGINE_MARKER_KEY], ENGINE_MARKER);
  });

  await check('clave danada: se migra lo demas, el original queda intacto y se avisa', async () => {
    const storage = legacyFixture();
    storage.setItem(K.REWARDS_STATE, '{ progreso roto');
    const result = await boot(storage, newName());
    assert.deepEqual([result.mode, result.migration.corrupt], ['idb', ['progreso del Pomodoro']]);
    const initial = hydrationToInitial(result.hydration);
    assert.equal(initial.exams.length, 4);
    assert.deepEqual(initial.rewards, getInitialRewardsState());
    assert.equal(storage.data[K.REWARDS_STATE], '{ progreso roto');
    assert.equal(storage.data[K.REWARDS_STATE + CORRUPT_SUFFIX], '{ progreso roto');
    const persistence = createIdbPersistence({ store: result.store, hydration: result.hydration, storage, migration: result.migration });
    assert.match(persistence.damagedNotice(), /progreso del Pomodoro.*No se migraron/);
  });

  await check('ids ausentes o repetidos (datos antiguos) no pierden ningun registro', async () => {
    assert.deepEqual(ensureIds([{ id: 'a' }, { id: 'a' }, { n: 1 }, null, { id: 7 }], 'x').map((e) => e.id), ['a', 'a-2', 'x-sin-id-2', '7']);
    const same = [{ id: 'k' }];
    assert.equal(ensureIds(same, 'x')[0], same[0], 'lo que ya esta bien conserva la referencia');
    const rewards = { sessionHistory: same, claimedRewardsHistory: [], customRewardsCatalog: [] };
    assert.equal(withRewardIds(rewards), rewards);
    const storage = memoryStorage({
      [STORAGE_KEY]: JSON.stringify([{ id: 'dup', subject: 'A', units: [], signals: [], schemaVersion: 3 }, { id: 'dup', subject: 'B', units: [], signals: [], schemaVersion: 3 }, { subject: 'C', units: [], signals: [], schemaVersion: 3 }, null]),
    });
    const result = await boot(storage, newName());
    assert.equal(result.mode, 'idb');
    assert.deepEqual(hydrationToInitial(result.hydration).exams.map((e) => e.subject), ['A', 'B', 'C']);
  });

  await check('atomicidad: si la verificacion falla no queda NADA escrito', async () => {
    const store = factory(newName())();
    await store.init();
    const dup = [mkSession(1), mkSession(1)]; // el segundo se descarta por id => el conteo no cuadra
    await assert.rejects(
      store.importSnapshot({ exams: [{ id: 'e1' }], sessions: dup }, { meta: { schema: 1, migration: { from: 'x' } } }),
      /Verificaci/
    );
    assert.deepEqual(await store.exams.getAll(), []);
    assert.equal(await store.history.countSessions(), 0);
    assert.equal(await store.settings.get(KV_KEYS.META), undefined);
  });

  await check('si la migracion falla, se sigue en localStorage, sin marca; el arranque siguiente migra', async () => {
    const storage = legacyFixture();
    const name = newName();
    const failing = await bootStorage({
      storage,
      createStore: () => {
        const store = factory(name)();
        store.importSnapshot = async () => {
          throw new Error('cuota');
        };
        return store;
      },
    });
    assert.equal(failing.mode, 'legacy');
    assert.equal(storage.data[ENGINE_MARKER_KEY], undefined);
    const retry = await boot(storage, name);
    assert.deepEqual([retry.mode, retry.migration.status], ['idb', 'migrated']);
  });

  await check('dos pestanas arrancando a la vez: una migra, la otra no duplica nada', async () => {
    const storage = legacyFixture();
    const name = newName();
    const [a, b] = await Promise.all([boot(storage, name), boot(storage, name)]);
    assert.deepEqual([a.mode, b.mode], ['idb', 'idb']);
    assert.deepEqual([a.migration.status, b.migration.status].sort(), ['already', 'migrated']);
    assert.equal(await a.store.history.countSessions(), 30);
    assert.equal((await b.store.exams.getAll()).length, 4);
  });

  await check('marcado como migrado y base vacia => recuperacion, sin re-migrar datos viejos ni escribir', async () => {
    const storage = legacyFixture();
    storage.setItem(ENGINE_MARKER_KEY, ENGINE_MARKER);
    const result = await boot(storage, newName());
    assert.deepEqual([result.mode, result.reason], ['recovery', 'empty']);
    assert.deepEqual(await result.store.exams.getAll(), []);
    assert.equal(await result.store.settings.get(KV_KEYS.META), undefined);
    // la accion explicita "restaurar la copia anterior" si los recupera
    await migrateFromLocalStorage({ store: result.store, storage });
    assert.equal((await result.store.exams.getAll()).length, 4);
  });

  await check('la base no abre: sin migrar => localStorage como antes; ya migrado => recuperacion', async () => {
    const broken = { openDb: async () => { throw Object.assign(new Error('bloqueada'), { name: 'SecurityError' }); } };
    const storage = legacyFixture();
    assert.equal((await boot(storage, newName(), broken)).mode, 'legacy');
    storage.setItem(ENGINE_MARKER_KEY, ENGINE_MARKER);
    const result = await boot(storage, newName(), broken);
    assert.deepEqual([result.mode, result.reason, result.store], ['recovery', 'unavailable', null]);
  });

  await check('descargar la copia anterior produce un backup valido (firma incluida)', async () => {
    const storage = legacyFixture();
    const backup = buildLegacyBackup(storage);
    assert.equal(backup.exams.length, 4);
    assert.equal(backup.pinnedExamId, storage.data[PINNED_STORAGE_KEY]);
    const validation = validateAndSanitizePomodoroBackup(backup.pomodoro);
    assert.equal(validation.isValid, true, validation.error);
    assert.equal(validation.sanitized.rewards.coins, 1200);
  });
}

/** Arranca, crea el adaptador y devuelve una forma de releer lo persistido desde otra conexion. */
async function openApp(storage, name, eventTarget) {
  const result = await boot(storage, name);
  const status = createStorageStatus();
  const persistence = createIdbPersistence({ ...result, storage, status, eventTarget });
  const reread = async () => {
    await persistence.flush();
    await sleep(60);
    const store = factory(name)();
    const hydration = await store.init();
    const initial = hydrationToInitial(hydration);
    const sessions = await store.history.countSessions();
    await store.close();
    return { ...initial, sessions };
  };
  return { ...result, persistence, status, reread };
}

async function suiteAdapters() {
  await check('adaptador IDB: montar no escribe nada; editar, anadir, reordenar y borrar exámenes se persiste', async () => {
    const app = await openApp(legacyFixture(), newName());
    const { persistence } = app;
    const initial = persistence.initial;
    persistence.saveExams(initial.exams);
    persistence.saveRewards(initial.rewards);
    persistence.saveConfig(initial.config);
    assert.equal(app.store.pending(), 0, 'montar con el estado inicial no encola nada');

    const [a, b, c, d] = initial.exams;
    const edited = { ...b, subject: 'Editada' };
    const added = { id: 'nuevo', subject: 'Nueva', units: [], signals: [], schemaVersion: 3, targetDate: '2027-01-01T00:00:00.000Z' };
    persistence.saveExams([added, a, edited, d]); // c borrado, nuevo al principio
    persistence.savePinned('nuevo');
    persistence.saveHideFinalized(false);
    persistence.saveProfiles([{ id: 'custom-10', name: 'Z', focusMinutes: 30 }, ...initial.customProfiles]);
    const saved = await app.reread();
    assert.deepEqual(saved.exams.map((e) => e.id), ['nuevo', a.id, b.id, d.id]);
    assert.equal(saved.exams[2].subject, 'Editada');
    assert.equal(saved.exams.some((e) => e.id === c.id), false);
    assert.equal(saved.exams[0].rev, undefined, 'los sellos internos no llegan a la UI');
    assert.deepEqual([saved.pinnedExamId, saved.hideFinalized], ['nuevo', false]);
    assert.deepEqual(saved.customProfiles.map((p) => p.id), ['custom-10', 'custom-9', 'custom-1']);
    assert.equal(app.status.get().writeFailing, false);
  });

  await check('adaptador IDB: el historial se conserva mas alla de 30; reiniciar o restaurar lo reemplaza', async () => {
    const app = await openApp(legacyFixture(), newName());
    const { persistence } = app;
    const r = persistence.initial.rewards;
    await persistence.commandRewards((p) => ({ ...p, totalBlocksCompleted: 31, sessionHistory: [mkSession(31), ...p.sessionHistory.slice(0, 29)] }));
    let saved = await app.reread();
    assert.deepEqual([saved.sessions, saved.rewards.sessionHistory.length, saved.rewards.sessionHistory[0].id], [31, 30, 'ses-1031']);

    persistence.replacePomodoro(getInitialRewardsState());
    saved = await app.reread();
    assert.deepEqual([saved.sessions, saved.rewards.sessionHistory.length, saved.rewards.coins], [0, 0, 0]);
  });

  await check('adaptador IDB: borrar todo elimina tambien las claves antiguas (no resucitan en una recuperacion)', async () => {
    const storage = legacyFixture();
    const app = await openApp(storage, newName());
    app.persistence.onDeleteAll();
    app.persistence.saveExams([]);
    app.persistence.savePinned(null);
    app.persistence.replacePomodoro(getInitialRewardsState());
    const saved = await app.reread();
    assert.deepEqual([saved.exams, saved.pinnedExamId, saved.sessions], [[], null, 0]);
    for (const key of LEGACY_STUDY_KEYS) assert.equal(storage.data[key], undefined, key);
  });

  await check('adaptador IDB: un fallo de escritura se avisa y una pestana antigua escribiendo tambien', async () => {
    let onStorage = null;
    const app = await openApp(legacyFixture(), newName(), { addEventListener: (_type, fn) => (onStorage = fn) });
    onStorage({ key: STORAGE_KEY, newValue: null });
    assert.equal(app.status.get().legacyTabWriting, false, 'un borrado no cuenta');
    onStorage({ key: STORAGE_KEY, newValue: '[]' });
    assert.equal(app.status.get().legacyTabWriting, true);
    await app.store.close();
    await app.persistence.commandRewards((p) => ({ ...p, coins: 1 }));
    app.persistence.savePinned('x');
    await sleep(60);
    assert.equal(app.status.get().writeFailing, true);
  });

  await check('estado: el exito de un dominio no oculta el fallo de otro', () => {
    const status = createStorageStatus();
    const seen = [];
    status.subscribe((s) => seen.push(s.writeFailing));
    const quiet = console.error;
    console.error = () => {};
    status.report('rewards', false, new Error('x'));
    console.error = quiet;
    status.report('entities', true);
    assert.equal(status.get().writeFailing, true);
    status.report('rewards', true);
    assert.deepEqual(seen, [true, false]);
  });

  await check('adaptador localStorage: guarda como antes y no pisa una clave danada hasta un cambio real', async () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{ roto', [HIDE_FINALIZED_KEY]: 'true' });
    const persistence = createLegacyPersistence({ storage });
    assert.deepEqual([persistence.engine, persistence.initial.exams, persistence.initial.hideFinalized], ['legacy', [], true]);
    persistence.saveExams(persistence.initial.exams);
    assert.equal(storage.data[STORAGE_KEY], '{ roto');
    assert.match(persistence.damagedNotice(), /exámenes.*Se guardó una copia/);
    persistence.saveExams([{ id: 'e' }]);
    assert.equal(storage.data[STORAGE_KEY], '[{"id":"e"}]');
    persistence.savePinned('e');
    persistence.savePinned(null);
    assert.equal(storage.data[PINNED_STORAGE_KEY], undefined);
  });
}

async function suiteRetirement() {
  await check('las claves antiguas se retiran a los 30 dias y solo si ya hubo un respaldo', async () => {
    const storage = legacyFixture();
    storage.setItem('safad_otra_cosa', 'x');
    const result = await boot(storage, newName());
    const store = result.store;
    const { migration } = await store.settings.get(KV_KEYS.META);
    const later = (days) => Date.parse(migration.at) + days * 86_400_000;
    const keys = () => LEGACY_STUDY_KEYS.filter((k) => storage.getItem(k) !== null).length;
    const total = keys();
    assert.ok(total >= 5);

    assert.equal(await retireLegacyKeys({ store, storage, now: later(31) }), false, 'sin respaldo no');
    await store.settings.setNow(KV_KEYS.BACKUP_STATUS, { lastBackupAt: new Date(later(2)).toISOString() });
    assert.equal(await retireLegacyKeys({ store, storage, now: later(29) }), false, 'antes de 30 dias no');
    assert.equal(keys(), total);
    assert.equal(await retireLegacyKeys({ store, storage, now: later(31) }), true);
    assert.equal(keys(), 0);
    assert.equal(storage.getItem('safad_otra_cosa'), 'x');
    assert.equal(storage.getItem(ENGINE_MARKER_KEY), ENGINE_MARKER, 'la marca del motor se queda');
    assert.ok((await store._internals.backend.get(STORES.CHECKPOINTS, 'pre-migration')).raw[STORAGE_KEY], 'queda la copia literal');
    assert.equal(await retireLegacyKeys({ store, storage, now: later(40) }), false, 'una sola vez');
    assert.ok((await store.settings.get(KV_KEYS.META)).migration, 'sigue marcada como migrada');
  });

  await check('con datos antiguos danados no se retira nada', async () => {
    const storage = legacyFixture();
    storage.setItem(STORAGE_KEY, '{roto');
    const { store } = await boot(storage, newName());
    await store.settings.setNow(KV_KEYS.BACKUP_STATUS, { lastBackupAt: new Date(Date.now() + 86_400_000).toISOString() });
    assert.equal(await retireLegacyKeys({ store, storage, now: Date.now() + 90 * 86_400_000 }), false);
    assert.equal(storage.getItem(STORAGE_KEY), '{roto');
  });
}

await suiteMigration();
await suiteAdapters();
await suiteRetirement();
for (const store of stores) await store.close().catch(() => {});
console.log('\nF2 migracion: ' + passed + ' comprobaciones superadas.');
process.exit(0);
