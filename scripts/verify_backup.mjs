/**
 * F5 - Respaldo .safad.gz y puntos de restauración (CompressionStream nativo + fake-indexeddb / memoria).
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { openDB } from 'idb';
import { generateInitialExams } from '../src/types/exam.js';
import { createStudyStore, STORES, KV_KEYS } from '../src/storage/index.js';
import { normalizeExams } from '../src/domain/scope.js';
import { createBackupService, preUpgradeCheckpoint, backupFileName } from '../src/storage/backup/service.js';
import { createBackupBlob, readBackupBlob, looksLikeSafadBackup } from '../src/storage/backup/core.js';
import { readStudyData } from '../src/storage/backup/data.js';
import { decodeBackup, jsonToImportable } from '../src/storage/backup/format.js';
import { linesToBlob, blobToLines } from '../src/storage/backup/gzip.js';
import { KEEP_DAILY, KEEP_EVENT, saveCheckpoint, listCheckpoints } from '../src/storage/backup/checkpoints.js';
import { deliverBlob, describeSummary } from '../src/storage/backup/deliver.js';
import { migrateFromLocalStorage } from '../src/storage/migration/fromLocalStorage.js';
import { STORAGE_KEY } from '../src/domain/persistence.js';
import {
  getInitialRewardsState,
  getInitialTimerConfig,
  getTodayDateKey,
  computePomodoroSignature,
  evaluateNewAchievements,
  createPomodoroBackupPayload,
} from '../src/utils/pomodoro.js';

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('✔ ' + name);
};

let dbCounter = 0;
const newStore = async (backend = 'idb') => {
  const store = createStudyStore({ backend, name: 'backup-test-' + ++dbCounter, tabSync: false });
  await store.init();
  return store;
};
const service = (store) => createBackupService({ store, appVersion: 'test' });

const config = { ...getInitialTimerConfig(), focusMinutes: 30 };
const profiles = [
  { id: 'custom-1', name: 'Largo', focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20, sessionsBeforeLongBreak: 4 },
];
const sessions = Array.from({ length: 2000 }, (_, i) => ({
  id: 'ses-' + (10000 + i),
  timestamp: new Date(Date.UTC(2025, 0, 1) + i * 5 * 3_600_000).toISOString(),
  minutes: 30,
  profileName: 'P',
  intention: 'Tema ' + i,
  xpEarned: 20,
  coinsEarned: 5,
  chestRarity: 'Común',
  combo: 1 + (i % 4),
})).reverse();
const claims = Array.from({ length: 40 }, (_, i) => ({
  id: 'claim-' + (500 + i),
  rewardId: 'r1',
  tier: 'iron',
  title: 'Premio ' + i,
  emoji: '*',
  cost: 100,
  claimedAt: new Date(Date.UTC(2025, 5, 1) + i * 3_600_000).toISOString(),
})).reverse();

function sampleData() {
  const base = {
    ...getInitialRewardsState(),
    xp: 40000,
    coins: 900,
    totalMinutesStudied: 60000,
    totalBlocksCompleted: 2000,
    bestComboEver: 4,
    longestBlockMinutes: 30,
    dailyStreak: 3,
    lastStudyDate: getTodayDateKey(),
  };
  base.unlockedAchievements = evaluateNewAchievements({ ...base, unlockedAchievements: [] }).allUnlockedIds;
  const exams = normalizeExams(generateInitialExams());
  return {
    exams,
    profiles,
    settings: { [KV_KEYS.PINNED_EXAM_ID]: exams[2].id, [KV_KEYS.HIDE_FINALIZED]: true, [KV_KEYS.POMODORO_CONFIG]: config },
    rewards: { ...base, sessionHistory: sessions, claimedRewardsHistory: claims },
    sessions,
    claims,
  };
}

const seeded = async (backend) => {
  const store = await newStore(backend);
  await store.importSnapshot(sampleData(), { meta: { schema: 1, migration: { from: 'none', at: 'x' } } });
  return store;
};
const dataOf = (store) => readStudyData(store._internals.backend);
const exportOf = (store) => createBackupBlob(store._internals.backend, { appVersion: 'test', originId: 'o-1' });

for (const kind of ['memory', 'idb']) {
  await check('[' + kind + '] ida y vuelta: exportar, restaurar en otra base y comparar (2.000 sesiones)', async () => {
    const source = await seeded(kind);
    const { blob, counts, summary } = await exportOf(source);
    assert.equal(blob.type, 'application/gzip');
    assert.deepEqual([counts.session, counts.claim, counts.exam, counts.profile], [2000, 40, 4, 1]);
    assert.equal(summary.totalBlocks, 2000);
    assert.equal(await looksLikeSafadBackup(blob), true);

    const target = await newStore(kind);
    const importable = await readBackupBlob(blob);
    await service(target).apply(importable);
    const [a, b] = [await dataOf(source), await dataOf(target)];
    assert.deepEqual(b.exams, a.exams);
    assert.deepEqual(b.profiles, a.profiles);
    assert.deepEqual(b.settings, a.settings);
    assert.deepEqual(b.rewards, a.rewards);
    assert.deepEqual(b.catalog, a.catalog);
    assert.deepEqual(b.sessions, a.sessions);
    assert.deepEqual(b.claims, a.claims);
    assert.deepEqual(b.days, a.days);
    await source.close();
    await target.close();
  });
}

await check('la firma anti-trampas es la misma en memoria, en kv y en el archivo', async () => {
  const store = await seeded('idb');
  const full = sampleData().rewards;
  const persisted = (await store.settings.get(KV_KEYS.REWARDS)) ?? null;
  const memory = computePomodoroSignature(full, config, profiles);
  assert.equal(computePomodoroSignature(persisted, config, profiles), memory);
  const { blob } = await exportOf(store);
  const { signature } = decodeBackup(await blobToLines(blob));
  assert.equal(signature, memory);
  await store.close();
});

await check('un archivo cortado, alterado o ajeno se rechaza sin tocar nada', async () => {
  const store = await seeded('memory');
  const { blob } = await exportOf(store);
  const lines = await blobToLines(blob);

  await assert.rejects(readBackupBlob(await linesToBlob(lines.slice(0, -1))), /incompleto/);
  const missingOne = [...lines.slice(0, 5), ...lines.slice(6)];
  await assert.rejects(readBackupBlob(await linesToBlob(missingOne)), /incompleto/);

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const flipped = bytes.slice();
  flipped[Math.floor(flipped.length / 2)] ^= 0xff;
  await assert.rejects(readBackupBlob(new Blob([flipped])), /dañado/);
  await assert.rejects(readBackupBlob(new Blob([bytes.slice(0, bytes.length - 20)])), /dañado/);

  await assert.rejects(readBackupBlob(new Blob(['{"t":"otra"}\n'])), /no es un respaldo/);
  assert.equal(await looksLikeSafadBackup(new Blob(['{"backupVersion":2}'])), false);
  assert.equal(await looksLikeSafadBackup(new Blob(['[{"id":"a"}]'])), false);
  await store.close();
});

await check('un respaldo con el progreso editado a mano falla la firma (anti-trampas)', async () => {
  const store = await seeded('memory');
  const lines = await blobToLines((await exportOf(store)).blob);
  const edited = lines.map((l) => (l.startsWith('{"t":"kv","key":"rewards"') ? l.replace('"coins":900', '"coins":999999') : l));
  assert.notDeepEqual(edited, lines);
  const tampered = await linesToBlob(edited);
  await assert.rejects(readBackupBlob(tampered), /Anti-Trampas/);
  // un punto propio del navegador no pasa por ahí: se devuelve tal cual
  assert.equal((await readBackupBlob(tampered, { trusted: true })).data.rewards.coins, 999999);
  await store.close();
});

await check('JSON de versiones anteriores: array v1, v2 firmado y v2 manipulado', async () => {
  const v1 = jsonToImportable(generateInitialExams());
  assert.equal(v1.data.exams.length, 4);
  assert.equal(v1.data.rewards, null);
  const full = sampleData();
  const v2 = {
    backupVersion: 2,
    exams: generateInitialExams(),
    pinnedExamId: full.exams[1].id,
    pomodoro: createPomodoroBackupPayload({ config, customProfiles: profiles, rewards: full.rewards }),
  };
  const parsed = jsonToImportable(JSON.parse(JSON.stringify(v2)));
  assert.equal(parsed.data.exams.length, 4);
  assert.equal(parsed.data.sessions.length, 2000);
  assert.equal(parsed.data.settings.pinnedExamId, full.exams[1].id);
  const store = await newStore('idb');
  await service(store).apply(parsed);
  assert.equal(await store.history.countSessions(), 2000);
  assert.throws(
    () => jsonToImportable({ ...v2, pomodoro: { ...v2.pomodoro, rewards: { ...v2.pomodoro.rewards, xp: 9e9 } } }),
    /Anti-Trampas/
  );
  assert.throws(() => jsonToImportable({ otra: 1 }), /formato de backup/);
  await store.close();
});

await check('importar guarda antes un punto y «Deshacer» devuelve lo anterior idéntico', async () => {
  const store = await seeded('idb');
  const backup = service(store);
  const before = await dataOf(store);
  const origin = await backup.originId();
  await backup.markBackedUp('export', { totalBlocks: 2000 });

  const undoId = await backup.apply(jsonToImportable(generateInitialExams().slice(0, 1)));
  assert.ok(undoId.startsWith('pre-import-'));
  assert.equal((await dataOf(store)).exams.length, 1);
  assert.equal(await store.history.countSessions(), 0);
  assert.equal(await backup.originId(), origin, 'el origen es del navegador, no del respaldo');
  assert.equal((await backup.status()).blocksAtBackup, 2000);

  await backup.restoreCheckpoint(undoId);
  const after = await dataOf(store);
  assert.deepEqual(after, before);
  assert.ok((await store.settings.get(KV_KEYS.META)).migration, 'sigue marcada como migrada');
  await store.close();
});

await check('con la base vacía no se crean puntos inútiles', async () => {
  const store = await newStore('memory');
  const backup = service(store);
  assert.equal(await backup.checkpoint('pre-delete-all'), null);
  assert.equal(await backup.maybeDailyCheckpoint(), null);
  assert.equal(await backup.apply(jsonToImportable(generateInitialExams())), null);
  assert.equal((await backup.listCheckpoints()).length, 0);
  await store.close();
});

await check('punto diario: uno por día y solo si algo cambió', async () => {
  const store = await seeded('memory');
  const backup = service(store);
  const day = (d) => new Date(2026, 0, d, 12);
  assert.ok(await backup.maybeDailyCheckpoint(day(1)));
  assert.equal(await backup.maybeDailyCheckpoint(day(1)), null);
  assert.equal(await backup.maybeDailyCheckpoint(day(2)), null, 'sin cambios no se repite');
  await store.settings.setNow(KV_KEYS.HIDE_FINALIZED, false);
  assert.ok(await backup.maybeDailyCheckpoint(day(2)));
  assert.equal((await backup.listCheckpoints()).length, 2);
  const file = await backup.checkpointFile((await backup.listCheckpoints())[0].id);
  assert.equal(file.name, backupFileName(day(2)));
  assert.equal((await readBackupBlob(file.blob)).summary.sessions, 2000);
  await store.close();
});

await check('retención: 7 diarios y 3 de evento; el de antes de migrar no se borra', async () => {
  const store = await newStore('idb');
  const backend = store._internals.backend;
  await backend.commit([
    { kind: 'put', store: STORES.CHECKPOINTS, value: { id: 'pre-migration', kind: 'pre-migration', createdAt: '2020-01-01T00:00:00.000Z', raw: {} } },
  ]);
  const save = (kind, i) =>
    saveCheckpoint(backend, { kind, blob: new Blob(['x']), counts: {}, hash: null, summary: null, now: new Date(Date.UTC(2026, 0, 1) + i * 1000) });
  for (let i = 0; i < 10; i += 1) await save('daily', i);
  for (let i = 0; i < 5; i += 1) await save(i % 2 ? 'pre-import' : 'pre-delete-all', 100 + i);
  const list = await listCheckpoints(backend);
  assert.equal(list.filter((c) => c.kind === 'daily').length, KEEP_DAILY);
  assert.equal(list.filter((c) => c.kind.startsWith('pre-') && c.kind !== 'pre-migration').length, KEEP_EVENT);
  assert.equal(list.filter((c) => c.kind === 'pre-migration').length, 1);
  assert.ok(list.every((c) => !('data' in c) && !('raw' in c)), 'la lista no carga los archivos');
  await store.close();
});

await check('el punto de antes de migrar se puede restaurar y descargar', async () => {
  const legacy = { [STORAGE_KEY]: JSON.stringify(generateInitialExams()) };
  const storage = { getItem: (k) => legacy[k] ?? null, setItem: (k, v) => (legacy[k] = v), removeItem: (k) => delete legacy[k] };
  const store = await newStore('idb');
  await migrateFromLocalStorage({ store, storage });
  const backup = service(store);
  await backup.apply(jsonToImportable([]));
  assert.equal((await dataOf(store)).exams.length, 0);
  await backup.restoreCheckpoint('pre-migration');
  assert.equal((await dataOf(store)).exams.length, 4);
  const file = await backup.checkpointFile('pre-migration');
  assert.equal(JSON.parse(await file.blob.text()).exams.length, 4);
  await store.close();
});

await check('en recuperación (sin marca de migración) restaurar la vuelve a escribir', async () => {
  const store = await newStore('idb');
  await service(store).apply(jsonToImportable(generateInitialExams()));
  assert.ok((await store.settings.get(KV_KEYS.META)).migration);
  await store.close();
});

await check('antes de actualizar el esquema se guarda la base tal como está', async () => {
  const store = await seeded('idb');
  const name = 'backup-test-' + dbCounter;
  await store.close();
  assert.equal(await preUpgradeCheckpoint({ name, targetVersion: 1 }), null);
  assert.equal(await preUpgradeCheckpoint({ name: 'no-existe', targetVersion: 2 }), null);
  const id = await preUpgradeCheckpoint({ name, targetVersion: 2 });
  assert.ok(id.startsWith('pre-schema-upgrade-'));
  const db = await openDB(name);
  assert.equal(db.version, 1, 'no actualiza nada');
  assert.equal((await db.get(STORES.CHECKPOINTS, id)).summary.sessions, 2000);
  db.close();
});

await check('entrega: compartir en pantallas táctiles, descargar en el resto', async () => {
  const downloads = [];
  const download = (blob, name) => downloads.push(name);
  const win = (coarse, share) => ({
    matchMedia: () => ({ matches: coarse }),
    navigator: { canShare: () => true, share },
  });
  const blob = new Blob(['x']);
  assert.equal(await deliverBlob(blob, 'a', { win: win(true, async () => {}), download }), 'shared');
  const abort = async () => {
    throw Object.assign(new Error('no'), { name: 'AbortError' });
  };
  assert.equal(await deliverBlob(blob, 'b', { win: win(true, abort), download }), 'cancelled');
  assert.equal(downloads.length, 0);
  const denied = async () => {
    throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
  };
  assert.equal(await deliverBlob(blob, 'c', { win: win(true, denied), download }), 'downloaded');
  assert.equal(await deliverBlob(blob, 'd', { win: win(false, async () => {}), download }), 'downloaded');
  assert.deepEqual(downloads, ['c', 'd']);
  assert.match(describeSummary({ exams: 1, sessions: 2, totalBlocks: 1 }), /1 examen, 2 sesiones de estudio, 1 bloque completado/);
});

await check('navegador sin CompressionStream: respaldo en texto plano que se puede volver a leer', async () => {
  const { CompressionStream: Compress, DecompressionStream: Decompress } = globalThis;
  const source = await seeded('memory');
  const compressed = (await exportOf(source)).blob;
  try {
    delete globalThis.CompressionStream;
    delete globalThis.DecompressionStream;
    const { blob } = await exportOf(source);
    assert.equal(blob.type, 'application/x-ndjson');
    assert.match(backupFileName(), /\.safad\.ndjson$/);
    assert.equal(await looksLikeSafadBackup(blob), true);
    assert.equal((await readBackupBlob(blob)).summary.sessions, 2000);
    await assert.rejects(readBackupBlob(compressed), /no puede descomprimir/);
  } finally {
    globalThis.CompressionStream = Compress;
    globalThis.DecompressionStream = Decompress;
  }
  await source.close();
});

console.log('\n✅ Respaldo y puntos de restauración: ' + passed + ' comprobaciones superadas.');
process.exit(0);
