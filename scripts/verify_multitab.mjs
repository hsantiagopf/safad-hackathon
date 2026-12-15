/**
 * F4 - Bloque en curso, candado del temporizador y sincronizacion entre pestanas.
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { restoreActiveBlock, getInitialRewardsState } from '../src/utils/pomodoro.js';
import { createTabSync } from '../src/storage/tabSync.js';
import { createTimerLock } from '../src/storage/app/timerLock.js';
import { createStudyStore } from '../src/storage/index.js';
import { bootStorage } from '../src/storage/boot.js';
import { createIdbPersistence } from '../src/storage/app/idbPersistence.js';
import { openDB } from 'idb';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('OK  ' + name);
};

const NOW = new Date(2026, 10, 26, 15, 0, 0);
const snapshot = (extra = {}) => ({
  mode: 'focus',
  secondsLeft: 3000,
  elapsedSeconds: 120,
  lockedTargetSeconds: 3120,
  cycleBlockIndex: 2,
  blockIntention: 'algebra',
  microTasks: [{ id: 'm1', text: 'x', completed: true }],
  claimed: false,
  savedAt: NOW.getTime() - 60_000,
  ...extra,
});

async function suiteRestore() {
  await check('restaurar: bloque valido (foco, tiempo extra y descanso) con ciclo, intencion y micro-metas', () => {
    const r = restoreActiveBlock(snapshot(), NOW);
    assert.deepEqual(r.block, { mode: 'focus', lockedTargetSeconds: 3120, elapsedSeconds: 120, secondsLeft: 3000 });
    assert.deepEqual([r.cycleBlockIndex, r.blockIntention, r.microTasks.length], [2, 'algebra', 1]);
    assert.ok(restoreActiveBlock(snapshot({ secondsLeft: -90, elapsedSeconds: 3210 }), NOW).block, 'tiempo extra');
    assert.ok(restoreActiveBlock(snapshot({ mode: 'shortBreak', lockedTargetSeconds: 300, elapsedSeconds: 40, secondsLeft: 260 }), NOW).block);
  });

  await check('restaurar: reclamado, viejo (24 h), incoherente o manipulado no recupera progreso', () => {
    const bad = {
      reclamado: snapshot({ claimed: true }),
      viejo: snapshot({ savedAt: NOW.getTime() - 25 * 3600_000 }),
      futuro: snapshot({ savedAt: NOW.getTime() + 3600_000 }),
      inflado: snapshot({ elapsedSeconds: 3000 }),
      objetivo_corto: snapshot({ lockedTargetSeconds: 60, elapsedSeconds: 59, secondsLeft: 1 }),
      sin_progreso: snapshot({ elapsedSeconds: 0, secondsLeft: 3120 }),
      modo_raro: snapshot({ mode: 'x' }),
    };
    for (const [name, s] of Object.entries(bad)) {
      const r = restoreActiveBlock(s, NOW);
      assert.equal(r.block, null, name);
      assert.equal(r.cycleBlockIndex, 2, name + ': el ciclo se conserva');
    }
    assert.equal(restoreActiveBlock(null), null);
  });
}

const pair = (lockName) => {
  const sync = (id) => createTabSync({ tabId: lockName + id, channelName: lockName });
  const syncA = sync('A');
  const syncB = sync('B');
  const a = createTimerLock({ tabSync: syncA, takeoverTimeoutMs: 400, pollMs: 100 });
  const b = createTimerLock({ tabSync: syncB, takeoverTimeoutMs: 400, pollMs: 100 });
  const close = () => {
    a.dispose();
    b.dispose();
    syncA.close();
    syncB.close();
  };
  return { a, b, close };
};

async function suiteLock() {
  await check('candado: solo una pestana lo tiene; al soltarlo la otra lo ve libre', async () => {
    const { a, b, close } = pair('lk1');
    await a.refresh();
    assert.equal(a.state(), 'free');
    assert.equal(await a.acquire(), true);
    assert.equal(await b.acquire(), false);
    assert.equal(b.state(), 'other');
    a.release();
    await sleep(150);
    assert.deepEqual([a.state(), b.state()], ['free', 'free']);
    close();
  });

  await check('traspaso: la duena cede (guarda primero) y la otra se queda el temporizador', async () => {
    const { a, b, close } = pair('lk2');
    const events = [];
    a.setYieldHandler(async ({ stolen }) => {
      await sleep(50);
      events.push('guardado:' + stolen);
    });
    await a.acquire();
    assert.equal(await b.takeOver(), true);
    events.push('tomado');
    assert.deepEqual(events, ['guardado:false', 'tomado']);
    await sleep(50);
    assert.deepEqual([a.state(), b.state()], ['other', 'mine']);
    close();
  });

  await check('duena que no responde: tras el plazo se le quita el temporizador', async () => {
    const { a, b, close } = pair('lk3');
    const events = [];
    a.setYieldHandler(({ stolen }) => {
      events.push(stolen ? 'robado' : 'pedido');
      return stolen ? Promise.resolve() : new Promise(() => {});
    });
    await a.acquire();
    const started = Date.now();
    assert.equal(await b.takeOver(), true);
    assert.ok(Date.now() - started >= 400);
    await sleep(50);
    assert.deepEqual(events, ['pedido', 'robado']);
    assert.deepEqual([a.state(), b.state()], ['other', 'mine']);
    close();
  });
}

const memStorage = () => {
  const d = {};
  return { getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = String(v)), removeItem: (k) => delete d[k] };
};

async function suiteSync() {
  const name = 'multi-' + Date.now();
  const storage = memStorage();
  const open = async () => {
    const boot = await bootStorage({ storage, createStore: () => createStudyStore({ name }) });
    const persistence = createIdbPersistence({ ...boot, storage, eventTarget: null });
    return { ...boot, persistence, close: async () => { persistence.timer.dispose(); await boot.store.close(); } };
  };

  await check('el bloque guardado se lee desde otra pestana; completar un bloque lo borra en la misma transaccion', async () => {
    const a = await open();
    await a.persistence.saveActiveBlock(snapshot({ savedAt: Date.now() }), { immediate: true });
    const b = await open();
    assert.equal(b.persistence.initial.activeBlock.blockIntention, 'algebra');
    assert.equal((await b.persistence.loadActiveBlock()).elapsedSeconds, 120);
    await a.persistence.commandRewards((p) => ({ ...p, totalBlocksCompleted: 1 }), { clearActiveBlock: true });
    assert.equal(await b.persistence.loadActiveBlock(), null);
    await a.close();
    await b.close();
  });

  await check('cambios de una pestana llegan a la otra releidos del disco, sin eco ni reescritura', async () => {
    const a = await open();
    const b = await open();
    const patches = [];
    const echo = [];
    const offB = b.persistence.subscribeRemote((p) => patches.push(p));
    const offA = a.persistence.subscribeRemote((p) => echo.push(p));
    const exam = { id: 'x', subject: 'Fisica', units: [], signals: [], schemaVersion: 3, targetDate: '2027-01-01T00:00:00.000Z' };
    a.persistence.saveExams([exam]);
    a.persistence.savePinned('x');
    await sleep(300);
    const received = patches.find((p) => p.exams).exams;
    assert.deepEqual(received.map((e) => e.id), ['x']);
    assert.equal(patches.find((p) => p.pinnedExamId).pinnedExamId, 'x');
    await a.persistence.commandRewards((p) => ({ ...getInitialRewardsState(), ...p, coins: 9, totalBlocksCompleted: 2 }));
    await sleep(300);
    assert.equal(patches.at(-1).rewards.coins, 9);
    assert.deepEqual(echo, [], 'la pestana que escribe no recibe su propio cambio');
    b.persistence.saveExams(received);
    assert.equal(b.store.pending(), 0, 'aplicar el cambio remoto no escribe de vuelta');
    offA();
    offB();
    await a.close();
    await b.close();
  });
}

async function suiteUpgrade() {
  await check('una version nueva del esquema: la pestana vieja guarda lo pendiente, suelta la base y pide recargar', async () => {
    const name = 'upgrade-' + Date.now();
    let outdated = 0;
    const store = createStudyStore({ name, tabSync: false, onVersionChange: () => (outdated += 1) });
    await store.init();
    store.settings.set('hideFinalized', true); // queda en la cola
    assert.equal(store.pending(), 1);
    const newer = await openDB(name, 2); // se bloquearia para siempre si la pestana no soltara la conexion
    assert.equal((await newer.get('kv', 'hideFinalized')).value, true, 'se perdio lo pendiente');
    assert.equal(outdated, 1);
    assert.equal(store.status, 'outdated');
    assert.throws(() => store.settings.set('hideFinalized', false));
    newer.close();
  });
}

async function run() {
  await suiteRestore();
  await suiteLock();
  await suiteSync();
  await suiteUpgrade();
  console.log('\nF4 multi-pestana: ' + passed + ' comprobaciones superadas.');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\nFALLO: ' + (err.stack || err.message));
    process.exit(1);
  });
