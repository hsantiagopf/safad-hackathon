/**
 * F1 - Núcleo de almacenamiento (IndexedDB transaccional). Sin UI.
 * La MISMA batería de contrato se ejecuta contra el backend IndexedDB (fake-indexeddb) y contra el backend en
 * memoria, y además hay pruebas unitarias de la cola de escritura y de la coordinación entre pestañas.
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { createStudyStore, StorageNotReadyError, ConflictError, STORES, KV_KEYS } from '../src/storage/index.js';
import { SCHEMA } from '../src/storage/schema.js';
import { createWriteQueue, attachLifecycle } from '../src/storage/writeQueue.js';
import { createTabSync } from '../src/storage/tabSync.js';
import { compareKeys } from '../src/storage/idbKeys.js';
import { toPersistedRewards } from '../src/storage/rewardsShape.js';
import {
  getInitialRewardsState,
  getInitialTimerConfig,
  computePomodoroSignature,
} from '../src/utils/pomodoro.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));
const sleepReal = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reloj falso: setTimeout/clearTimeout/now controlados por advance(). */
function createFakeTimers() {
  let t = 1_000_000;
  let seq = 0;
  const items = [];
  return {
    setTimeout(fn, ms) {
      const id = ++seq;
      items.push({ id, at: t + ms, fn });
      return id;
    },
    clearTimeout(id) {
      const i = items.findIndex((x) => x.id === id);
      if (i >= 0) items.splice(i, 1);
    },
    now: () => t,
    scheduled: () => items.length,
    async advance(ms) {
      const target = t + ms;
      for (;;) {
        items.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = items[0];
        if (!next || next.at > target) break;
        items.shift();
        t = Math.max(t, next.at);
        next.fn();
        await settle();
      }
      t = target;
      await settle();
    },
  };
}

let dbCounter = 0;
const openStores = [];

async function fresh(kind, options = {}) {
  const name = 'verify-' + kind + '-' + ++dbCounter + '-' + Date.now();
  const store = createStudyStore({ backend: kind, name, tabSync: false, ...options });
  const hydration = await store.init();
  openStores.push(store);
  return { store, hydration, name };
}

/** Reabre el mismo almacenamiento: IndexedDB cierra y vuelve a abrir; memoria comparte la instancia. */
async function reopen(kind, previous, options = {}) {
  let store;
  if (kind === 'memory') {
    store = createStudyStore({ backend: 'memory', backendInstance: previous.store._internals.backend, tabSync: false, ...options });
  } else {
    await previous.store.close();
    store = createStudyStore({ backend: 'idb', name: previous.name, tabSync: false, ...options });
  }
  const hydration = await store.init();
  openStores.push(store);
  return { store, hydration, name: previous.name };
}

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('OK  ' + name);
};

const exam = (id, extra = {}) => ({ id, subject: 'Materia ' + id, targetDate: '2026-12-01T00:00:00.000Z', archivedAt: null, ...extra });

async function suiteEntities(kind) {
  const tag = '[' + kind + '] ';

  await check(tag + 'esquema: stores e indices existen; byArchivedAt solo indexa archivados; byTargetDate ordena', async () => {
    const { store } = await fresh(kind);
    const backend = store._internals.backend;
    if (kind === 'idb') {
      const names = [...backend.raw.objectStoreNames].sort();
      assert.deepEqual(names, Object.keys(SCHEMA).sort());
      const tx = backend.raw.transaction(Object.keys(SCHEMA), 'readonly');
      for (const [storeName, def] of Object.entries(SCHEMA)) {
        assert.deepEqual([...tx.objectStore(storeName).indexNames].sort(), def.indexes.map((i) => i.name).sort(), storeName);
      }
      await tx.done;
    }
    store.exams.put(exam('a', { targetDate: '2026-12-01T00:00:00.000Z' }));
    store.exams.put(exam('b', { targetDate: '2026-11-01T00:00:00.000Z', archivedAt: '2026-11-10T00:00:00.000Z' }));
    store.exams.put(exam('c', { targetDate: '2026-11-15T00:00:00.000Z' }));
    await store.flush();
    assert.deepEqual((await store.exams.query({ index: 'byTargetDate' })).map((e) => e.id), ['b', 'c', 'a']);
    assert.deepEqual((await store.exams.query({ index: 'byArchivedAt' })).map((e) => e.id), ['b']);
  });

  await check(tag + 'rev se incrementa en cada commit, updatedAt queda sellado y no se muta el objeto del llamador', async () => {
    const { store } = await fresh(kind);
    const original = exam('r1');
    store.exams.put(original);
    await store.flush();
    const first = await store.exams.get('r1');
    assert.equal(first.rev, 1);
    assert.ok(!Number.isNaN(Date.parse(first.updatedAt)));
    store.exams.put({ ...first, subject: 'Editada' });
    await store.flush();
    const second = await store.exams.get('r1');
    assert.deepEqual([second.rev, second.subject], [2, 'Editada']);
    assert.equal(original.rev, undefined);
  });

  await check(tag + 'saveDiff: solo persiste referencias cambiadas y borra los ids que faltan', async () => {
    const { store } = await fresh(kind);
    const a = exam('a');
    const b = exam('b');
    const c = exam('c');
    store.exams.saveDiff([], [a, b, c]);
    await store.flush();
    assert.deepEqual((await store.exams.getAll()).map((e) => e.rev), [1, 1, 1]);
    const b2 = { ...b, subject: 'cambiada' };
    assert.deepEqual(store.exams.saveDiff([a, b, c], [a, b2]), { puts: ['b'], deletes: ['c'] });
    await store.flush();
    const all = Object.fromEntries((await store.exams.getAll()).map((e) => [e.id, e]));
    assert.deepEqual(Object.keys(all).sort(), ['a', 'b']);
    assert.equal(all.a.rev, 1, 'a no cambio: no se reescribio');
    assert.deepEqual([all.b.rev, all.b.subject], [2, 'cambiada']);
    assert.deepEqual(store.exams.saveDiff([a, b2], [a, b2]), { puts: [], deletes: [] });
    assert.equal(store.pending(), 0);
  });

  await check(tag + 'coalescencia: varias escrituras de la misma clave se reducen a la ultima', async () => {
    const { store } = await fresh(kind);
    store.exams.put(exam('k', { subject: 'v1' }));
    store.exams.put(exam('k', { subject: 'v2' }));
    store.exams.remove('inexistente');
    assert.equal(store.pending(), 2);
    await store.flush();
    const k = await store.exams.get('k');
    assert.deepEqual([k.subject, k.rev], ['v2', 1]);
  });

  await check(tag + 'valores no clonables y entidades sin id se rechazan en el acto, sin encolar nada', async () => {
    const { store } = await fresh(kind);
    assert.throws(() => store.exams.put({ id: 'malo', fn: () => 1 }), { name: 'DataCloneError' });
    assert.throws(() => store.exams.put({ subject: 'sin id' }), TypeError);
    assert.equal(store.pending(), 0);
  });

  await check(tag + 'replaceAll: vacia la cola antes (no resucitan datos viejos) y elimina lo que no esta', async () => {
    const { store } = await fresh(kind);
    store.exams.put(exam('old1'));
    await store.flush();
    store.exams.put(exam('pendiente-viejo'));
    await store.exams.replaceAll([exam('n1'), exam('n2')]);
    await store.flush();
    assert.deepEqual((await store.exams.getAll()).map((e) => e.id).sort(), ['n1', 'n2']);
  });
}

/** Abre OTRA conexión al mismo almacenamiento sin cerrar la primera (simula una segunda pestaña). */
async function second(kind, first, options = {}) {
  const store =
    kind === 'memory'
      ? createStudyStore({ backend: 'memory', backendInstance: first.store._internals.backend, tabSync: false, ...options })
      : createStudyStore({ backend: 'idb', name: first.name, tabSync: false, ...options });
  await store.init();
  openStores.push(store);
  return store;
}

async function suiteTransactions(kind) {
  const tag = '[' + kind + '] ';

  await check(tag + 'atomicidad: un error dentro de la transaccion no deja rastro en ningun store', async () => {
    const { store } = await fresh(kind);
    const backend = store._internals.backend;
    await assert.rejects(
      backend.transaction([STORES.EXAMS, STORES.KV], async (tx) => {
        tx.put(STORES.EXAMS, exam('x'));
        tx.put(STORES.KV, { key: 'k', value: 1 });
        throw new Error('boom');
      }),
      /boom/
    );
    assert.equal(await backend.get(STORES.EXAMS, 'x'), undefined);
    assert.equal(await backend.get(STORES.KV, 'k'), undefined);
    await assert.rejects(
      backend.transaction([STORES.EXAMS], async (tx) => {
        tx.put(STORES.EXAMS, exam('y'));
        tx.put(STORES.EXAMS, { sin: 'id' });
      })
    );
    assert.equal(await backend.get(STORES.EXAMS, 'y'), undefined, 'una escritura invalida aborta tambien las anteriores');
  });

  await check(tag + 'regla 4: esperar una promesa ajena dentro de la transaccion la invalida y no escribe nada', async () => {
    const { store } = await fresh(kind);
    const backend = store._internals.backend;
    await assert.rejects(
      backend.transaction([STORES.EXAMS], async (tx) => {
        await sleepReal(15);
        tx.put(STORES.EXAMS, exam('tarde'));
      }),
      { name: 'InvalidStateError' }
    );
    assert.equal(await backend.get(STORES.EXAMS, 'tarde'), undefined);
  });

  await check(tag + 'regla 4: el lock se adquiere por fuera y la transaccion se abre dentro (orden lock -> tx)', async () => {
    const events = [];
    const tabSync = createTabSync({ BroadcastChannelImpl: null, locks: null });
    const { store } = await fresh(kind, { tabSync });
    const backend = store._internals.backend;
    await store.runExclusive('safad:test', async () => {
      events.push('lock');
      await backend.transaction([STORES.KV], async (tx) => {
        events.push('tx');
        tx.put(STORES.KV, { key: 'z', value: 1 });
      });
      events.push('tx-hecha');
    });
    assert.deepEqual(events, ['lock', 'tx', 'tx-hecha']);
    assert.equal((await backend.get(STORES.KV, 'z')).value, 1);
  });

  await check(tag + 'CAS: 50 updates concurrentes no pierden ningun incremento (rev == 50)', async () => {
    const { store } = await fresh(kind);
    await Promise.all(Array.from({ length: 50 }, () => store.rewards.update((p) => ({ ...p, coins: (p.coins || 0) + 1 }))));
    const { rewards, rev } = await store.rewards.get();
    assert.deepEqual([rewards.coins, rev], [50, 50]);
  });

  await check(tag + 'CAS entre DOS conexiones al mismo almacenamiento: 2 x 25 updates concurrentes suman 50', async () => {
    const first = await fresh(kind);
    const other = await second(kind, first);
    const bump = (s) => s.rewards.update((p) => ({ ...p, coins: (p.coins || 0) + 1 }));
    await Promise.all([...Array.from({ length: 25 }, () => bump(first.store)), ...Array.from({ length: 25 }, () => bump(other))]);
    const a = await first.store.rewards.get();
    const b = await other.rewards.get();
    assert.deepEqual([a.rewards.coins, a.rev], [50, 50]);
    assert.deepEqual(a, b);
  });

  await check(tag + 'el updater debe ser sincrono: uno async o que no devuelve estado se rechaza y no escribe nada', async () => {
    const { store } = await fresh(kind);
    await assert.rejects(store.rewards.update(async (p) => ({ ...p, coins: 9 })), TypeError);
    await assert.rejects(store.rewards.update(() => null), TypeError);
    assert.deepEqual(await store.rewards.get(), { rewards: null, rev: 0 });
  });

  await check(tag + 'expectedRev: un rev desactualizado lanza ConflictError y no escribe', async () => {
    const { store } = await fresh(kind);
    const r1 = await store.rewards.update((p) => ({ ...p, coins: 1 }));
    await assert.rejects(store.rewards.update((p) => ({ ...p, coins: 99 }), { expectedRev: r1.rev - 1 }), ConflictError);
    const ok = await store.rewards.update((p) => ({ ...p, coins: 2 }), { expectedRev: r1.rev });
    assert.deepEqual([ok.rewards.coins, ok.rev], [2, 2]);
  });
}

const mkSession = (i, extra = {}) => ({
  id: 'ses-' + String(i).padStart(5, '0'),
  timestamp: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString(),
  minutes: 25 + (i % 5),
  profileName: 'Perfil',
  intention: 'tema ' + i,
  xpEarned: 10 + (i % 3),
  coinsEarned: 2,
  chestRarity: 'Comun',
  combo: (i % 4) + 1,
  ...extra,
});
const mkClaim = (i, tier = 'gold') => ({
  id: 'claim-' + String(i).padStart(4, '0'),
  rewardId: 'r' + i,
  tier,
  title: 'Premio ' + i,
  emoji: '*',
  cost: 100,
  claimedAt: new Date(Date.UTC(2026, 1, 1) + i * 3_600_000).toISOString(),
});

async function suiteRewards(kind) {
  const tag = '[' + kind + '] ';

  await check(tag + 'recompensas: historial append-only (ventana 30), entradas identicas y catalogo con su orden', async () => {
    const { store } = await fresh(kind);
    for (let i = 1; i <= 40; i++) {
      await store.rewards.update((prev) => ({
        ...prev,
        totalBlocksCompleted: (prev.totalBlocksCompleted || 0) + 1,
        sessionHistory: [mkSession(i), ...prev.sessionHistory.slice(0, 29)],
      }));
    }
    const { rewards } = await store.rewards.get();
    assert.equal(rewards.sessionHistory.length, 30);
    assert.deepEqual(rewards.sessionHistory.slice(0, 3).map((s) => s.id), ['ses-00040', 'ses-00039', 'ses-00038']);
    assert.deepEqual(rewards.sessionHistory[0], mkSession(40), 'la entrada vuelve sin los campos internos ts/dayKey');
    assert.equal(await store.history.countSessions(), 40, 'el almacen conserva TODO: antes se truncaba a 30');

    const original = rewards.customRewardsCatalog;
    assert.ok(original.length >= 2);
    const expectedIds = ['nuevo', ...original.slice().reverse().slice(1).map((r) => r.id)];
    await store.rewards.update((p) => ({
      ...p,
      customRewardsCatalog: [{ id: 'nuevo', title: 'Nuevo', cost: 100 }, ...p.customRewardsCatalog.slice().reverse().slice(1)],
    }));
    const after = (await store.rewards.get()).rewards.customRewardsCatalog;
    assert.deepEqual(after.map((r) => r.id), expectedIds);
    assert.equal((await store._internals.backend.getAll(STORES.REWARD_CATALOG)).length, expectedIds.length, 'los premios quitados se borran');
  });

  await check(tag + 'rewards.replace reinicia el dominio: vacia historicos, catalogo y rollup, y sube rev', async () => {
    const { store } = await fresh(kind);
    await store.history.appendSessions([mkSession(1), mkSession(2)]);
    const r1 = await store.rewards.update((p) => ({ ...p, coins: 10 }));
    const r2 = await store.rewards.replace(getInitialRewardsState());
    assert.equal(r2.rev, r1.rev + 1);
    assert.equal(await store.history.countSessions(), 0);
    assert.deepEqual(await store.history.dailyStats(), []);
    const { rewards } = await store.rewards.get();
    assert.deepEqual([rewards.coins, rewards.sessionHistory.length], [0, 0]);
  });

  await check(tag + 'regla 3: la firma Pomodoro es identica en memoria (ventana 30), en kv+config+perfiles y tras reabrir', async () => {
    const first = await fresh(kind);
    const { store } = first;
    const sessions = Array.from({ length: 45 }, (_, i) => mkSession(i + 1));
    const claims = Array.from({ length: 25 }, (_, i) => mkClaim(i + 1));
    await store.history.appendSessions(sessions);
    await store.history.appendClaims(claims);
    const full = {
      ...getInitialRewardsState(),
      xp: 1234,
      coins: 567,
      totalMinutesStudied: 900,
      totalBlocksCompleted: 36,
      currentCombo: 3,
      bestComboEver: 7,
      dailyStreak: 4,
      longestBlockMinutes: 90,
      pityCounter: 2,
      epicOrLegendaryChestsOpened: 1,
      customRewardsClaimedCount: 5,
      unlockedArtifacts: ['b', 'a'],
      unlockedAchievements: ['z', 'y'],
      sessionHistory: sessions.slice(-30).reverse(),
      claimedRewardsHistory: claims.slice(-20).reverse(),
    };
    const config = { ...getInitialTimerConfig(), focusMinutes: 45 };
    const profiles = [{ id: 'p1', name: 'Uno', focusMinutes: 40 }, { id: 'p2', name: 'Dos', focusMinutes: 60 }];
    await store.rewards.update(() => full);
    store.settings.set(KV_KEYS.POMODORO_CONFIG, config);
    profiles.forEach((p) => store.profiles.put(p));
    await store.flush();

    const sigMemory = computePomodoroSignature(full, config, profiles);
    const sigPersistedShape = computePomodoroSignature(toPersistedRewards(full), config, profiles);

    const again = await reopen(kind, first);
    const h = again.hydration;
    const sigDisk = computePomodoroSignature(h.rewards, h.settings.pomodoroConfig, h.profiles);
    assert.equal(sigPersistedShape, sigMemory, 'separar las listas no altera la entrada de la firma');
    assert.equal(sigDisk, sigMemory, 'la firma reconstruida desde disco coincide');
    assert.equal(h.rewards.sessionHistory.length, 30);
    assert.equal(h.rewards.claimedRewardsHistory.length, 20);
    assert.deepEqual(h.rewards.sessionHistory, full.sessionHistory);
    assert.deepEqual(h.rewards.customRewardsCatalog, full.customRewardsCatalog);
    assert.equal(await again.store.history.countSessions(), 45);
  });
}

const dayOf = (s) => {
  const d = new Date(Date.parse(s.timestamp));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const byTsDesc = (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || (a.id < b.id ? 1 : -1);

async function suiteHistory(kind) {
  const tag = '[' + kind + '] ';

  await check(tag + 'historial: 2005 sesiones -> recientes, paginacion exacta con empates, rango por dia y rollup consistente', async () => {
    const { store } = await fresh(kind);
    const tieTs = '2027-06-01T10:00:00.000Z';
    const ties = [1, 2, 3, 4, 5].map((n) => mkSession(10_000 + n, { timestamp: tieTs }));
    const everything = [...Array.from({ length: 2000 }, (_, i) => mkSession(i + 1)), ...ties];
    const expectedDesc = [...everything].sort(byTsDesc).map((s) => s.id);

    assert.equal((await store.history.appendSessions(everything)).length, 2005);
    assert.equal(await store.history.countSessions(), 2005);

    assert.deepEqual((await store.history.recentSessions(30)).map((s) => s.id), expectedDesc.slice(0, 30));

    const paged = [];
    let before = null;
    let pages = 0;
    for (;;) {
      const page = await store.history.sessionsPage({ before, limit: 137 });
      pages += 1;
      paged.push(...page.items.map((s) => s.id));
      if (!page.next) break;
      before = page.next;
    }
    assert.equal(pages, Math.ceil(2005 / 137));
    assert.deepEqual(paged, expectedDesc, 'ni duplicados ni huecos, tambien con marcas de tiempo repetidas');

    const from = dayOf(everything[100]);
    const to = dayOf(everything[500]);
    const expectedRange = everything
      .filter((s) => dayOf(s) >= from && dayOf(s) <= to)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || (a.id < b.id ? -1 : 1))
      .map((s) => s.id);
    assert.deepEqual((await store.history.sessionsByDayRange(from, to)).map((s) => s.id), expectedRange);

    const sum = (list, key) => list.reduce((acc, s) => acc + (Number(s[key]) || 0), 0);
    const stats = await store.history.dailyStats();
    assert.equal(stats.length, new Set(everything.map(dayOf)).size);
    assert.equal(sum(stats, 'minutes'), sum(everything, 'minutes'));
    assert.equal(sum(stats, 'blocks'), everything.length);
    assert.equal(sum(stats, 'xp'), sum(everything.map((s) => ({ v: s.xpEarned })), 'v'));
    assert.equal(sum(stats, 'coins'), sum(everything.map((s) => ({ v: s.coinsEarned })), 'v'));
    const oneDay = everything.filter((s) => dayOf(s) === from);
    const dayStats = stats.find((d) => d.day === from);
    assert.deepEqual([dayStats.blocks, dayStats.minutes, dayStats.maxCombo], [oneDay.length, sum(oneDay, 'minutes'), Math.max(...oneDay.map((s) => s.combo))]);
    assert.deepEqual((await store.history.dailyStats({ from, to })).map((d) => d.day), [...new Set(expectedRange.map((id) => dayOf(everything.find((s) => s.id === id))))]);

    // Idempotente: volver a añadir lo mismo no duplica nada ni dobla el rollup
    assert.equal((await store.history.appendSessions(everything)).length, 0);
    assert.equal(sum(await store.history.dailyStats(), 'blocks'), everything.length);
  });

  await check(tag + 'canjes: recientes, ultimo por tipo (indice compuesto) y entradas sin campos internos', async () => {
    const { store } = await fresh(kind);
    const claims = Array.from({ length: 30 }, (_, i) => mkClaim(i + 1, i % 3 === 0 ? 'gold' : 'iron'));
    assert.equal((await store.history.appendClaims(claims)).length, 30);
    const recent = await store.history.recentClaims(20);
    assert.deepEqual(recent.map((c) => c.id), claims.slice(-20).reverse().map((c) => c.id));
    assert.deepEqual(recent[0], claims[29]);
    assert.equal((await store.history.lastClaimOfTier('gold')).id, claims.filter((c) => c.tier === 'gold').at(-1).id);
    assert.equal(await store.history.lastClaimOfTier('inexistente'), null);
  });

  await check(tag + 'commitFocusBlock: CAS + sesion + rollup + extraOps en UNA transaccion; si falla, no cambia nada', async () => {
    const { store } = await fresh(kind);
    await store.session.save({ mode: 'focus', secondsLeft: 100 }, { immediate: true });
    const s = mkSession(1);
    const clearActive = [{ kind: 'delete', store: STORES.SESSION, key: 'activeBlock' }];
    const out = await store.history.commitFocusBlock({
      rewardsUpdater: (p) => ({ ...p, totalBlocksCompleted: 1, xp: s.xpEarned }),
      sessionEntry: s,
      extraOps: clearActive,
      extraStores: [STORES.SESSION],
    });
    assert.equal(out.rewards.totalBlocksCompleted, 1);
    assert.equal(await store.session.get(), null);
    assert.equal(await store.history.countSessions(), 1);
    assert.equal((await store.history.dailyStats())[0].blocks, 1);

    await store.session.save({ mode: 'focus', secondsLeft: 50 }, { immediate: true });
    await assert.rejects(
      store.history.commitFocusBlock({
        rewardsUpdater: () => {
          throw new Error('boom');
        },
        sessionEntry: mkSession(2),
        extraOps: clearActive,
        extraStores: [STORES.SESSION],
      }),
      /boom/
    );
    assert.equal(await store.history.countSessions(), 1);
    assert.deepEqual(await store.session.get(), { mode: 'focus', secondsLeft: 50 }, 'el bloque activo sigue intacto');

    await store.history.commitFocusBlock({ rewardsUpdater: (p) => p, sessionEntry: s });
    assert.equal(await store.history.countSessions(), 1, 'repetir la misma sesion no la duplica');
    assert.equal((await store.history.dailyStats())[0].blocks, 1, 'ni dobla el rollup');
  });
}

async function suiteStateAndHydration(kind) {
  const tag = '[' + kind + '] ';

  await check(tag + 'ajustes: set/get/getAll, clave reservada vedada y setNow respeta el orden con lo pendiente', async () => {
    const { store } = await fresh(kind);
    store.settings.set(KV_KEYS.PINNED_EXAM_ID, 'e1');
    await store.settings.setNow(KV_KEYS.HIDE_FINALIZED, true);
    assert.equal(await store.settings.get(KV_KEYS.PINNED_EXAM_ID), 'e1');
    assert.equal(await store.settings.get('no-existe', 'defecto'), 'defecto');
    assert.deepEqual(await store.settings.getAll(), { pinnedExamId: 'e1', hideFinalized: true });
    assert.throws(() => store.settings.set(KV_KEYS.REWARDS, {}), /propio repositorio/);
    store.settings.set('orden', 'A');
    await store.settings.setNow('orden', 'B');
    assert.equal(await store.settings.get('orden'), 'B', 'lo pendiente no pisa al valor mas nuevo');
    store.settings.remove('orden');
    await store.flush();
    assert.equal(await store.settings.get('orden'), undefined);
  });

  await check(tag + 'estado caliente: con el reloj en marcha escribe como mucho cada 5 s (con escritura final); las transiciones, al instante', async () => {
    const timers = createFakeTimers();
    const { store } = await fresh(kind, { timers });
    const backend = store._internals.backend;
    let writes = 0;
    const original = backend.transaction;
    backend.transaction = (stores, fn, options) => {
      if (stores.includes(STORES.SESSION) && (options?.mode ?? 'readwrite') === 'readwrite') writes += 1;
      return original(stores, fn, options);
    };
    await store.session.save({ t: 0 });
    for (let i = 1; i <= 8; i++) {
      await timers.advance(500);
      await store.session.save({ t: i });
    }
    assert.equal(writes, 1, 'dentro de la ventana de 5 s solo cuenta la primera escritura');
    await timers.advance(1500);
    await store.flush();
    assert.equal(writes, 2, 'al cumplirse la ventana se escribe el ultimo estado');
    assert.deepEqual(await store.session.get(), { t: 8 });
    await store.session.save({ t: 99 }, { immediate: true });
    assert.equal(writes, 3);
    assert.deepEqual(await store.session.get(), { t: 99 });
    await store.session.clear();
    assert.equal(await store.session.get(), null);
  });

  await check(tag + 'hidratacion: entidades, ajustes, recompensas y bloque activo; isEmpty solo en una base virgen', async () => {
    const first = await fresh(kind);
    assert.equal(first.hydration.isEmpty, true);
    assert.deepEqual([first.hydration.exams, first.hydration.rewards, first.hydration.activeBlock], [[], null, null]);
    first.store.exams.put(exam('h1'));
    first.store.settings.set(KV_KEYS.PINNED_EXAM_ID, 'h1');
    await first.store.rewards.update((p) => ({ ...p, coins: 7 }));
    await first.store.session.save({ mode: 'focus' }, { immediate: true });
    await first.store.flush();
    const again = await reopen(kind, first);
    const h = again.hydration;
    assert.equal(h.isEmpty, false);
    assert.deepEqual(
      [h.exams.map((e) => e.id), h.settings.pinnedExamId, h.rewards.coins, h.rewardsRev, h.activeBlock],
      [['h1'], 'h1', 7, 1, { mode: 'focus' }]
    );
  });

  await check(tag + 'fail-closed: sin init() las lecturas rechazan y las escrituras lanzan; init es una promesa unica', async () => {
    const store = createStudyStore({ backend: kind, name: 'verify-failclosed-' + ++dbCounter, tabSync: false });
    await assert.rejects(store.exams.getAll(), StorageNotReadyError);
    await assert.rejects(store.rewards.update((p) => p), StorageNotReadyError);
    assert.throws(() => store.exams.put(exam('x')), StorageNotReadyError);
    assert.throws(() => store.settings.set('k', 1), StorageNotReadyError);
    const a = store.init();
    const b = store.init();
    assert.equal(a, b);
    await a;
    openStores.push(store);
    assert.equal(store.status, 'ready');
  });

  await check(tag + 'fail-closed: si el backend no abre, el store queda en "failed" y no acepta ni una escritura', async () => {
    const store = createStudyStore({
      backend: kind,
      name: 'verify-open-fail-' + ++dbCounter,
      tabSync: false,
      openDb: async () => {
        throw Object.assign(new Error('no se pudo abrir'), { name: 'UnknownError' });
      },
      backendInstance: kind === 'memory' ? { transaction: async () => { throw new Error('no se pudo abrir'); } } : null,
    });
    await assert.rejects(store.init(), /no se pudo abrir/);
    assert.equal(store.status, 'failed');
    assert.throws(() => store.exams.put(exam('x')), StorageNotReadyError);
    await assert.rejects(store.settings.get('k'), StorageNotReadyError);
  });
}

const quota = Object.assign(new Error('cuota'), { name: 'QuotaExceededError' });
const mkOp = (id, v = 1) => ({ kind: 'put', store: STORES.EXAMS, value: { id, v } });

function newQueue(options = {}) {
  const timers = createFakeTimers();
  const committed = [];
  const events = { errors: [], fatal: [], recovered: 0, dropped: [] };
  const control = { attempts: 0, failLeft: 0, error: quota, poison: null, poisonError: null };
  const q = createWriteQueue({
    timers,
    commit: async (batch) => {
      control.attempts += 1;
      if (control.failLeft > 0) {
        control.failLeft -= 1;
        throw control.error;
      }
      if (control.poison && batch.some((o) => o.value?.id === control.poison)) throw control.poisonError;
      committed.push(batch.map((o) => ({ ...o })));
    },
    onError: (e) => events.errors.push(e.name),
    onFatal: (e) => events.fatal.push(e.name),
    onRecovered: () => {
      events.recovered += 1;
    },
    onDropped: (op, e) => events.dropped.push([op.value.id, e.name]),
    ...options,
  });
  q.enable();
  return { q, timers, committed, events, control };
}

async function suiteQueueTiming() {
  await check('cola: debounce de 750 ms y tope de 5000 ms desde la primera escritura pendiente', async () => {
    const { q, timers, committed } = newQueue();
    q.enqueue(mkOp('a'));
    await timers.advance(749);
    await q.idle();
    assert.equal(committed.length, 0);
    await timers.advance(1);
    await q.idle();
    assert.equal(committed.length, 1);

    const t0 = timers.now();
    q.enqueue(mkOp('b', 0));
    for (let i = 1; i <= 9; i++) {
      await timers.advance(500); // nunca hay 750 ms de silencio
      q.enqueue(mkOp('b', i));
    }
    await q.idle();
    assert.equal(committed.length, 1, 'a los 4500 ms aun no se ha vaciado');
    await timers.advance(500);
    await q.idle();
    assert.equal(committed.length, 2);
    assert.ok(timers.now() - t0 <= 5000, 'nada espera mas de 5 s');
    assert.equal(committed[1][0].value.v, 9, 'se escribe el ultimo valor');
  });

  await check('cola: coalescencia por store+clave y put->delete deja solo el delete', async () => {
    const { q, committed } = newQueue();
    q.enqueue(mkOp('a', 1));
    q.enqueue(mkOp('a', 2));
    q.enqueue(mkOp('b', 1));
    q.enqueue({ kind: 'delete', store: STORES.EXAMS, key: 'b' });
    assert.equal(q.pending(), 2);
    await q.flush();
    assert.equal(committed.length, 1);
    assert.deepEqual(
      committed[0].map((o) => [o.kind, o.value?.id ?? o.key, o.value?.v]),
      [['put', 'a', 2], ['delete', 'b', undefined]]
    );
  });

  await check('cola: reintenta con backoff (250 y 500 ms) ante errores transitorios y acaba escribiendo', async () => {
    const { q, timers, committed, events, control } = newQueue();
    control.failLeft = 2;
    q.enqueue(mkOp('a'));
    const flushed = q.flush();
    await settle();
    assert.equal(control.attempts, 1);
    await timers.advance(249);
    assert.equal(control.attempts, 1);
    await timers.advance(1);
    assert.equal(control.attempts, 2);
    await timers.advance(499);
    assert.equal(control.attempts, 2);
    await timers.advance(1);
    await flushed;
    assert.deepEqual([control.attempts, committed.length, events.errors, events.fatal.length], [3, 1, ['QuotaExceededError', 'QuotaExceededError'], 0]);
  });
}

async function suiteQueueFailures() {
  await check('cola: si se agotan los reintentos avisa UNA vez, conserva las operaciones y se recupera sola', async () => {
    const { q, timers, committed, events, control } = newQueue({ maxRetries: 1 });
    control.failLeft = 999;
    q.enqueue(mkOp('a', 1));
    const first = q.flush().catch((e) => e.name);
    await settle();
    await timers.advance(250);
    assert.equal(await first, 'QuotaExceededError');
    assert.deepEqual([events.fatal.length, q.pending(), q.isFailed()], [1, 1, true]);
    for (let i = 0; i < 3; i++) await timers.advance(15250); // reintentos en segundo plano, sigue fallando
    assert.equal(events.fatal.length, 1, 'no se vuelve a avisar mientras sigue fallando');
    assert.equal(q.pending(), 1, 'nada se descarta');
    control.failLeft = 0;
    for (let i = 0; i < 4 && q.pending() > 0; i++) {
      await timers.advance(15250);
      await q.idle();
    }
    assert.deepEqual([q.pending(), q.isFailed(), events.recovered, committed.length], [0, false, 1, 1]);
  });

  await check('cola: una operacion venenosa (DataCloneError) se aisla y se descarta avisando; el resto se escribe', async () => {
    const { q, committed, events, control } = newQueue();
    control.poison = 'malo';
    control.poisonError = Object.assign(new Error('no clonable'), { name: 'DataCloneError' });
    q.enqueue(mkOp('a'));
    q.enqueue(mkOp('malo'));
    q.enqueue(mkOp('b'));
    await q.flush();
    assert.deepEqual(committed.flat().map((o) => o.value.id), ['a', 'b']);
    assert.deepEqual(events.dropped, [['malo', 'DataCloneError']]);
    assert.deepEqual([q.pending(), events.fatal.length], [0, 0]);
  });

  await check('cola: al reencolar tras un fallo, una escritura mas nueva de la misma clave gana', async () => {
    const { q, timers, committed, control } = newQueue({ maxRetries: 1 });
    control.failLeft = 2;
    q.enqueue(mkOp('a', 'viejo'));
    const first = q.flush().catch(() => 'fallo');
    await settle();
    q.enqueue(mkOp('a', 'nuevo'));
    await timers.advance(250);
    assert.equal(await first, 'fallo');
    assert.equal(q.pending(), 1);
    for (let i = 0; i < 4 && q.pending() > 0; i++) {
      await timers.advance(15250);
      await q.idle();
    }
    assert.deepEqual(committed.flat().map((o) => o.value.v), ['nuevo']);
  });
}

async function suiteQueueLifecycle() {
  await check('cola: vacia al ocultarse la pagina (visibilitychange hidden, pagehide, freeze) y no con la pagina visible', async () => {
    const { q, committed } = newQueue();
    const fake = (extra) => {
      const m = new Map();
      return {
        ...extra,
        m,
        addEventListener: (t, fn) => m.set(t, fn),
        removeEventListener: (t, fn) => {
          if (m.get(t) === fn) m.delete(t);
        },
        fire: (t) => m.get(t)?.(),
      };
    };
    const doc = fake({ visibilityState: 'visible' });
    const win = fake({});
    const detach = attachLifecycle(q, { document: doc, window: win });
    q.enqueue(mkOp('a'));
    doc.fire('visibilitychange');
    await settle();
    assert.equal(committed.length, 0, 'visible: no se vacia');
    doc.visibilityState = 'hidden';
    doc.fire('visibilitychange');
    await q.idle();
    assert.equal(committed.length, 1);
    q.enqueue(mkOp('b'));
    win.fire('pagehide');
    await q.idle();
    assert.equal(committed.length, 2);
    q.enqueue(mkOp('c'));
    doc.fire('freeze');
    await q.idle();
    assert.equal(committed.length, 3);
    detach();
    assert.equal(doc.m.size + win.m.size, 0, 'detach retira todos los oyentes');
  });

  await check('cola: fail-closed (rechaza escribir sin enable) y un unico vaciado a la vez', async () => {
    const closed = createWriteQueue({ commit: async () => {} });
    assert.throws(() => closed.enqueue(mkOp('a')), StorageNotReadyError);
    closed.enable();
    closed.enqueue(mkOp('a'));
    closed.dispose();
    let active = 0;
    let maxActive = 0;
    const q = createWriteQueue({
      timers: createFakeTimers(),
      commit: async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await settle();
        active -= 1;
      },
    });
    q.enable();
    const pending = [];
    for (let i = 0; i < 5; i++) {
      q.enqueue(mkOp('x' + i));
      pending.push(q.flush());
    }
    await Promise.all(pending);
    assert.deepEqual([maxActive, q.pending()], [1, 0]);
    q.disable();
    assert.throws(() => q.enqueue(mkOp('z')), StorageNotReadyError);
  });
}

function makeFakeBus() {
  const channels = [];
  class FakeChannel {
    constructor(name) {
      this.name = name;
      this.onmessage = null;
      channels.push(this);
    }
    postMessage(data) {
      const copy = structuredClone(data);
      for (const ch of channels) {
        if (ch !== this && ch.name === this.name && ch.onmessage) queueMicrotask(() => ch.onmessage({ data: copy }));
      }
    }
    close() {
      const i = channels.indexOf(this);
      if (i >= 0) channels.splice(i, 1);
    }
  }
  return FakeChannel;
}

async function suiteTabSyncUnits() {
  await check('claves: orden de IndexedDB (number < string < array) y arrays elemento a elemento', () => {
    assert.ok(compareKeys(5, 'a') < 0 && compareKeys('a', [1]) < 0 && compareKeys(1, 2) < 0);
    assert.ok(compareKeys(['gold', 5], ['gold', 9]) < 0 && compareKeys(['gold', 9], ['iron', 0]) < 0 && compareKeys(['a'], ['a', 1]) < 0);
    assert.ok(compareKeys(['gold', -Infinity], ['gold', 0]) < 0 && compareKeys(['gold', 1e15], ['gold', Infinity]) < 0);
    assert.equal(compareKeys('b', 'b'), 0);
    assert.throws(() => compareKeys(true, 1), { name: 'DataError' });
  });

  await check('tabSync: el aviso llega a las otras pestanas y no a la propia; el payload no puede suplantar el tabId', async () => {
    const Bus = makeFakeBus();
    const a = createTabSync({ BroadcastChannelImpl: Bus, locks: null, tabId: 'A' });
    const b = createTabSync({ BroadcastChannelImpl: Bus, locks: null, tabId: 'B' });
    const gotA = [];
    const gotB = [];
    a.subscribe((m) => gotA.push(m));
    const offB = b.subscribe((m) => gotB.push(m));
    assert.equal(a.publish({ stores: { kv: ['x'] }, tabId: 'suplantado' }), true);
    await settle();
    assert.deepEqual(gotA, []);
    assert.deepEqual(gotB.map((m) => [m.v, m.type, m.tabId, m.stores]), [[1, 'changed', 'A', { kv: ['x'] }]]);
    offB();
    a.publish({ stores: {} });
    await settle();
    assert.equal(gotB.length, 1, 'tras cancelar la suscripcion no llega nada mas');

    const sameTab = createTabSync({ BroadcastChannelImpl: Bus, locks: null, tabId: 'A' });
    const gotSame = [];
    sameTab.subscribe((m) => gotSame.push(m));
    a.publish({ stores: {} });
    await settle();
    assert.equal(gotSame.length, 0, 'instancias con el mismo tabId se ignoran entre si');

    const none = createTabSync({ BroadcastChannelImpl: null, locks: null });
    assert.deepEqual([none.publish({}), none.hasChannel], [false, false]);
    [a, b, sameTab, none].forEach((t) => t.close());
  });

  for (const [label, locks] of [['Web Locks reales', undefined], ['mutex en proceso', null]]) {
    await check('tabSync (' + label + '): exclusion mutua en orden e ifAvailable devuelve null si esta ocupado', async () => {
      const sync = createTabSync({ BroadcastChannelImpl: null, ...(locks === null ? { locks: null } : {}) });
      if (locks === undefined && !sync.hasWebLocks) return; // entorno sin Web Locks
      const events = [];
      const name = 'safad:test:' + label + ':' + Math.random();
      const first = sync.withLock(name, async () => {
        events.push('a-inicio');
        await sleepReal(20);
        events.push('a-fin');
      });
      await sleepReal(5);
      const secondLock = sync.withLock(name, async () => {
        events.push('b-inicio');
      });
      const busy = await sync.withLock(name, async (lock) => lock, { ifAvailable: true });
      await Promise.all([first, secondLock]);
      assert.deepEqual(events, ['a-inicio', 'a-fin', 'b-inicio']);
      assert.equal(busy, null, 'ifAvailable no espera: devuelve null');
      assert.equal(await sync.withLock(name, async (lock) => (lock ? 'concedido' : null), { ifAvailable: true }), 'concedido');
    });
  }
}

async function suiteCrossTab(kind) {
  const tag = '[' + kind + '] ';

  await check(tag + 'entre pestanas: el aviso llega DESPUES de confirmar (el receptor ya lee el dato) y solo con las claves afectadas', async () => {
    const Bus = makeFakeBus();
    const syncA = createTabSync({ BroadcastChannelImpl: Bus, locks: null, tabId: 'A' });
    const syncB = createTabSync({ BroadcastChannelImpl: Bus, locks: null, tabId: 'B' });
    const first = await fresh(kind, { tabSync: syncA });
    const other = await second(kind, first, { tabSync: syncB });
    const seen = [];
    other.subscribe(async (msg) => {
      seen.push({
        from: msg.tabId,
        stores: msg.stores,
        pinned: await other.settings.get(KV_KEYS.PINNED_EXAM_ID),
        exam: (await other.exams.get('x1'))?.subject,
      });
    });
    const own = [];
    first.store.subscribe((m) => own.push(m));

    first.store.exams.put(exam('x1', { subject: 'Fisica' }));
    first.store.settings.set(KV_KEYS.PINNED_EXAM_ID, 'x1');
    await first.store.flush();
    await sleepReal(30);
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0], { from: 'A', stores: { exams: ['x1'], kv: [KV_KEYS.PINNED_EXAM_ID] }, pinned: 'x1', exam: 'Fisica' });
    assert.deepEqual(own, [], 'la pestana emisora no recibe su propio aviso');

    await first.store.rewards.update((p) => ({ ...p, coins: 3 }));
    await sleepReal(30);
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[1].stores[STORES.KV], [KV_KEYS.REWARDS]);
    assert.equal((await other.rewards.get()).rewards.coins, 3);
    syncA.close();
    syncB.close();
  });
}

async function main() {
  await suiteQueueTiming();
  await suiteQueueFailures();
  await suiteQueueLifecycle();
  await suiteTabSyncUnits();
  for (const kind of ['memory', 'idb']) {
    await suiteEntities(kind);
    await suiteTransactions(kind);
    await suiteRewards(kind);
    await suiteHistory(kind);
    await suiteStateAndHydration(kind);
    await suiteCrossTab(kind);
  }
  for (const s of openStores) await s.close().catch(() => {});
  console.log('\nF1 storage core: ' + passed + ' comprobaciones superadas.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\nFALLO: ' + (err.stack || err.message));
    process.exit(1);
  });
