/**
 * F6 - Archivo vinculado, planificador de escritura, estado del respaldo y recordatorios (fake-indexeddb).
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { generateInitialExams } from '../src/types/exam.js';
import { createStudyStore, STORES, KV_KEYS } from '../src/storage/index.js';
import { createBackupService } from '../src/storage/backup/service.js';
import { createBackupBlob, readBackupHeader } from '../src/storage/backup/core.js';
import {
  PICKER_OPTIONS,
  OPEN_OPTIONS,
  isLinkSupported,
  inspectHandle,
  needsConfirmation,
  createLinkedFile,
} from '../src/storage/backup/linkedFile.js';
import { createBackupMonitor, classifyChange, CRITICAL_DELAY_MS, MIN_INTERVAL_MS } from '../src/storage/backup/monitor.js';
import { backupHealth, nudgeMessage, evictionRisk } from '../src/storage/backup/health.js';
import { jsonToImportable } from '../src/storage/backup/format.js';
import { createIdbPersistence, hydrationToInitial } from '../src/storage/app/idbPersistence.js';

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('✔ ' + name);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (condition, label) => {
  for (let i = 0; i < 200; i += 1) {
    if (await condition()) return;
    await sleep(5);
  }
  throw new Error('no ocurrió: ' + label);
};

let counter = 0;
const newStore = async () => {
  const store = createStudyStore({ name: 'linked-test-' + ++counter, tabSync: false });
  await store.init();
  return store;
};
const withExams = async () => {
  const store = await newStore();
  const service = createBackupService({ store, appVersion: 'test' });
  await service.replaceData(jsonToImportable(generateInitialExams()).data);
  return { store, service };
};

const named = (name, message = name) => Object.assign(new Error(message), { name });

/** FileSystemFileHandle mínimo: guarda un Blob y registra close/abort. */
function fakeHandle(initial = new Blob([])) {
  const handle = {
    name: 'safad-respaldo.safad.gz',
    content: initial,
    permission: 'granted',
    log: [],
    queryPermission: async () => handle.permission,
    requestPermission: async () => (handle.permission = 'granted'),
    getFile: async () => {
      if (handle.missing) throw named('NotFoundError');
      return handle.content;
    },
    createWritable: async () => {
      let buffer = null;
      return {
        write: async (blob) => {
          buffer = blob;
        },
        close: async () => {
          await handle.beforeClose?.();
          handle.content = buffer;
          handle.log.push('close');
        },
        abort: async () => handle.log.push('abort'),
      };
    },
  };
  return handle;
}

function memoryHandles() {
  let record = null;
  return {
    get: async () => record,
    put: async (value) => {
      record = value;
    },
    delete: async () => {
      record = null;
    },
  };
}

const linked = async (store, service, handle) => {
  const link = createLinkedFile({ store, service, win: {}, handles: memoryHandles() });
  await link.link(handle);
  return link;
};
const text = async (blob) => Buffer.from(await blob.arrayBuffer()).toString('base64');

await check('regla 2: el selector solo usa extensiones de un punto y el nombre sugerido', async () => {
  assert.equal(PICKER_OPTIONS.suggestedName, 'safad-respaldo.safad.gz');
  for (const options of [PICKER_OPTIONS, OPEN_OPTIONS]) {
    for (const type of options.types) {
      for (const list of Object.values(type.accept)) {
        for (const extension of list) assert.match(extension, /^\.[^.]+$/);
      }
    }
  }
  assert.equal(isLinkSupported({ showSaveFilePicker() {}, showOpenFilePicker() {} }), true);
  assert.equal(isLinkSupported({ showSaveFilePicker() {} }), false);
  assert.equal(isLinkSupported({}), false);
});

await check('regla 1: cuándo hay que preguntar antes de escribir encima', async () => {
  const file = (over) => ({ state: 'safad', summary: { originId: 'yo', exams: 2, profiles: 0, sessions: 10, claims: 1, totalBlocks: 10, ...over } });
  const local = { exams: 2, profiles: 0, sessions: 10, claims: 1, totalBlocks: 10 };
  const none = { exams: 0, profiles: 0, sessions: 0, claims: 0, totalBlocks: 0 };
  assert.equal(needsConfirmation({ state: 'empty' }, none, 'yo'), false);
  assert.equal(needsConfirmation({ state: 'foreign' }, local, 'yo'), true);
  assert.equal(needsConfirmation({ state: 'unreadable' }, local, 'yo'), true);
  assert.equal(needsConfirmation(file(), local, 'yo'), false);
  assert.equal(needsConfirmation(file(), none, 'yo'), true, 'un origen vacío nunca pisa datos');
  assert.equal(needsConfirmation(file(), { ...local, totalBlocks: 9 }, 'yo'), true);
  assert.equal(needsConfirmation(file(), { ...local, exams: 1 }, 'yo'), true);
  assert.equal(needsConfirmation(file(), { ...local, totalBlocks: 20, sessions: 20 }, 'yo'), false);
  assert.equal(needsConfirmation(file({ originId: 'otro' }), local, 'yo'), true);
  assert.equal(needsConfirmation(file({ exams: 0, sessions: 0, claims: 0, totalBlocks: 0 }), none, 'yo'), false);
});

await check('inspeccionar el archivo elegido: vacío, ajeno, dañado o respaldo con su resumen', async () => {
  const { store, service } = await withExams();
  const { blob } = await service.exportBlob();
  assert.equal((await inspectHandle(fakeHandle(), service)).state, 'empty');
  assert.equal((await inspectHandle(fakeHandle(new Blob(['hola'])), service)).state, 'foreign');
  assert.equal((await inspectHandle(fakeHandle(blob.slice(0, blob.size - 15)), service)).state, 'unreadable');
  const good = await inspectHandle(fakeHandle(blob), service);
  assert.equal(good.state, 'safad');
  assert.equal(good.summary.exams, 4);
  const header = await readBackupHeader(blob);
  assert.deepEqual(header.summary, { exams: 4, profiles: 0, sessions: 0, claims: 0, totalBlocks: 0 });
  assert.equal(header.originId, await service.originId());
  assert.equal(await readBackupHeader(new Blob(['x'])), null);
  await store.close();
});

await check('regla 4: «respaldo al día» solo después de close(); si falla, abort() y no se marca', async () => {
  const { store, service } = await withExams();
  const handle = fakeHandle();
  const link = await linked(store, service, handle);
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let closing = false;
  handle.beforeClose = () => {
    closing = true;
    return gate;
  };
  const writing = link.write({ force: true });
  await until(() => closing, 'close() en curso');
  assert.equal((await service.status()).lastFileWriteAt, undefined, 'marcó antes de cerrar');
  release();
  assert.equal((await writing).status, 'written');
  assert.ok((await service.status()).lastFileWriteAt);
  assert.equal((await readBackupHeader(handle.content)).summary.exams, 4);

  const before = (await service.status()).lastFileWriteAt;
  const content = await text(handle.content);
  handle.beforeClose = async () => {
    throw new Error('disco lleno');
  };
  await sleep(10);
  assert.equal((await link.write()).status, 'error');
  assert.equal(handle.log.at(-1), 'abort');
  assert.equal(await text(handle.content), content, 'el archivo anterior queda intacto');
  assert.equal((await service.status()).lastFileWriteAt, before);
  assert.equal(link.state().problem, 'error');
  await store.close();
});

await check('la escritura automática no pisa: otro origen, archivo ajeno, origen vacío, sin permiso o borrado', async () => {
  const source = await withExams();
  const foreignBlob = (await createBackupBlob(source.store._internals.backend, { originId: 'otro-navegador' })).blob;
  const { store, service } = await withExams();
  const attempt = async (handle) => {
    const link = await linked(store, service, handle);
    const before = await text(handle.content);
    const result = await link.write();
    assert.equal(await text(handle.content), before, 'no debe tocar el archivo');
    return result.status;
  };
  assert.equal(await attempt(fakeHandle(foreignBlob)), 'conflict');
  assert.equal(await attempt(fakeHandle(new Blob(['notas mías']))), 'conflict');

  const { blob: mine } = await service.exportBlob();
  const empty = await newStore();
  const emptyService = createBackupService({ store: empty, appVersion: 'test' });
  await empty.settings.setNow(KV_KEYS.ORIGIN_ID, await service.originId());
  const handle = fakeHandle(mine);
  const emptyLink = await linked(empty, emptyService, handle);
  assert.equal((await emptyLink.write()).status, 'empty');
  assert.equal(await text(handle.content), await text(mine));

  const noPermission = fakeHandle();
  noPermission.permission = 'prompt';
  assert.equal(await attempt(noPermission), 'paused');
  const link = await linked(store, service, noPermission);
  assert.equal((await link.resume()).status, 'written', 'reanudar pide permiso y escribe');

  const denied = fakeHandle();
  denied.permission = 'denied';
  assert.equal(await attempt(denied), 'denied', 'denegado no es lo mismo que en pausa');

  // Recuperación: se lee el archivo vinculado pidiendo solo lectura
  const asked = [];
  const readable = fakeHandle(mine);
  readable.queryPermission = async () => 'prompt';
  readable.requestPermission = async ({ mode }) => {
    asked.push(mode);
    return 'granted';
  };
  const reader = await linked(store, service, readable);
  assert.equal((await service.read(await reader.openLinked())).summary.exams, 4);
  assert.deepEqual(asked, ['read']);
  readable.requestPermission = async () => 'denied';
  await assert.rejects(reader.openLinked(), /Sin permiso/);
  await reader.unlink();
  assert.equal(await reader.openLinked(), null);

  const gone = fakeHandle();
  gone.missing = true;
  const goneLink = await linked(store, service, gone);
  assert.equal((await goneLink.write()).status, 'missing');
  await goneLink.unlink();
  assert.equal((await goneLink.write()).status, 'unlinked');
  await Promise.all([source.store.close(), store.close(), empty.close()]);
});

await check('el handle se guarda en la base y sobrevive a reemplazar todos los datos', async () => {
  const { store, service } = await withExams();
  const link = createLinkedFile({ store, service, win: {} });
  const stored = { name: 'copia.safad.gz' }; // un handle real es clonable; aquí basta un objeto sin funciones
  await link.link(stored);
  await service.replaceData(jsonToImportable(generateInitialExams()).data);
  const record = await store._internals.backend.get(STORES.HANDLES, 'linkedBackup');
  assert.equal(record.name, 'copia.safad.gz');
  assert.ok((await service.status()).dirtySince, 'lo restaurado queda pendiente de escribir');
  await store.close();
});

await check('qué cambios cuentan para el respaldo', async () => {
  assert.equal(classifyChange({ [STORES.SESSION]: ['activeBlock'] }), null);
  assert.equal(classifyChange({ [STORES.KV]: [KV_KEYS.BACKUP_STATUS] }), null);
  assert.equal(classifyChange({ [STORES.KV]: [KV_KEYS.ORIGIN_ID] }), null);
  assert.equal(classifyChange({ [STORES.EXAMS]: ['a'] }), 'normal');
  assert.equal(classifyChange({ [STORES.KV]: [KV_KEYS.PINNED_EXAM_ID] }), 'normal');
  assert.equal(classifyChange({ [STORES.KV]: [KV_KEYS.REWARDS] }), 'critical');
  assert.equal(classifyChange({ [STORES.FOCUS_SESSIONS]: ['s'] }), 'critical');
});

await check('planificador: 30 s tras un cambio importante, 5 min entre escrituras y al ocultar la pestaña', async () => {
  const { store, service } = await withExams();
  const handle = fakeHandle();
  const link = createLinkedFile({ store, service, win: {}, handles: memoryHandles() });
  await link.link(handle);

  let time = 1_000_000;
  const pending = new Map();
  let ids = 0;
  const timers = {
    now: () => time,
    setTimeout: (fn, ms) => {
      pending.set(++ids, { fn, at: time + ms });
      return ids;
    },
    clearTimeout: (id) => pending.delete(id),
  };
  const waiting = () => [...pending.values()].map((t) => t.at - time);
  const advance = async (ms) => {
    time += ms;
    for (const [id, t] of [...pending]) {
      if (t.at <= time) {
        pending.delete(id);
        await t.fn();
      }
    }
  };
  const doc = {
    visibilityState: 'visible',
    listener: null,
    addEventListener: (_type, fn) => (doc.listener = fn),
    removeEventListener: () => {},
  };
  const monitor = createBackupMonitor({ store, service, link, timers, doc, storage: undefined });
  await monitor.start();
  const written = () => handle.log.filter((x) => x === 'close').length;

  await store.settings.setNow(KV_KEYS.HIDE_FINALIZED, true);
  await until(() => monitor.state().status.dirtySince, 'marca de cambios sin respaldar');
  await store.history.appendSession({ id: 's-1', timestamp: new Date().toISOString(), minutes: 25 });
  assert.deepEqual(waiting(), [CRITICAL_DELAY_MS]);
  await advance(CRITICAL_DELAY_MS - 1);
  assert.equal(written(), 0);
  await advance(1);
  assert.equal(written(), 1);
  assert.equal(monitor.state().status.dirtySince, null);
  await sleep(20);
  assert.deepEqual(waiting(), [], 'guardar el estado del respaldo no vuelve a programar (sin bucle)');

  await store.settings.setNow(KV_KEYS.HIDE_FINALIZED, false);
  await sleep(20);
  assert.deepEqual(waiting(), [MIN_INTERVAL_MS], 'un cambio normal respeta los 5 minutos');
  doc.visibilityState = 'hidden';
  doc.listener();
  await until(() => written() === 2, 'escritura al ocultar');
  assert.deepEqual(waiting(), []);
  monitor.stop();
  await store.close();
});

await check('sin archivo vinculado solo se anota que hay cambios', async () => {
  const { store, service } = await withExams();
  await service.markBackedUp('export', { totalBlocks: 0 });
  const link = createLinkedFile({ store, service, win: {}, handles: memoryHandles() });
  const scheduled = [];
  const timers = { now: () => Date.now(), setTimeout: (fn, ms) => scheduled.push(ms), clearTimeout: () => {} };
  const monitor = createBackupMonitor({ store, service, link, timers, doc: undefined, storage: { persisted: async () => false, estimate: async () => ({ usage: 5, quota: 100 }) } });
  await monitor.start();
  assert.equal(monitor.state().persisted, false);
  assert.equal(monitor.state().quota, 100);
  await store.settings.setNow(KV_KEYS.HIDE_FINALIZED, true);
  await until(() => monitor.state().status.dirtySince, 'dirtySince');
  assert.equal(scheduled.length, 0);
  await service.markBackedUp('export', { totalBlocks: 3 });
  assert.equal((await service.status()).dirtySince, null);
  monitor.stop();
  await store.close();
});

await check('borrar todo desvincula el archivo (no se guarda el vacío encima)', async () => {
  const { store } = await withExams();
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const persistence = createIdbPersistence({ store, hydration: await store.hydrate(), storage, eventTarget: null });
  await persistence.linkedFile.link({ name: 'copia.safad.gz' });
  persistence.onDeleteAll();
  await until(async () => !(await store._internals.backend.get(STORES.HANDLES, 'linkedBackup')), 'desvinculado');
  assert.ok(hydrationToInitial(await store.hydrate()));
  await store.close();
});

await check('indicador, recordatorio y riesgo de Safari', async () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const ago = (days) => new Date(now - days * 86_400_000).toISOString();
  const level = (input) => backupHealth({ now, ...input }).level;
  assert.equal(level({}), 'neutral');
  assert.equal(level({ status: { lastBackupAt: ago(30) } }), 'green', 'sin cambios desde la copia: al día');
  assert.equal(level({ status: { lastBackupAt: ago(2), dirtySince: ago(1) } }), 'green');
  assert.equal(level({ status: { lastBackupAt: ago(8), dirtySince: ago(1) } }), 'amber');
  assert.equal(level({ status: { dirtySince: ago(1) } }), 'neutral');
  assert.equal(level({ status: { dirtySince: ago(9) } }), 'amber');
  assert.equal(level({ link: { linked: true, name: 'a' }, status: { dirtySince: ago(9) } }), 'green');
  assert.equal(level({ link: { linked: true, problem: 'paused' } }), 'amber');
  for (const problem of ['error', 'missing', 'denied', 'conflict', 'empty']) assert.equal(level({ link: { problem } }), 'red');
  assert.equal(level({ usage: 95, quota: 100 }), 'red');
  assert.equal(level({ writeFailing: true }), 'red');

  const nudge = (input) => nudgeMessage({ now, totalBlocks: 0, ...input });
  const dirty = { dirtySince: ago(1), lastBackupAt: ago(2), blocksAtBackup: 5 };
  assert.equal(nudge({ status: dirty, totalBlocks: 14 }), null);
  assert.match(nudge({ status: dirty, totalBlocks: 15 }), /10 bloques/);
  assert.equal(nudge({ status: dirty, totalBlocks: 15, busy: true }), null);
  assert.equal(nudge({ status: { ...dirty, lastNudgeAt: ago(0.5) }, totalBlocks: 15 }), null);
  assert.equal(nudge({ status: dirty, totalBlocks: 15, link: { linked: true } }), null);
  assert.match(nudge({ status: { dirtySince: ago(1), lastBackupAt: ago(7.5) } }), /una semana/);
  assert.equal(nudge({ status: { lastBackupAt: ago(30) } }), null);
  assert.equal(nudge({ status: dirty, totalBlocks: 15, hasData: false }), null, 'sin datos no hay que recordar nada');
  assert.equal(level({ status: { dirtySince: ago(9) }, hasData: false }), 'neutral');

  const safari = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  const chrome = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
  const stale = { dirtySince: ago(20) };
  assert.equal(evictionRisk({ userAgent: safari, persisted: false, status: stale, now }), true);
  assert.equal(evictionRisk({ userAgent: safari, persisted: true, status: stale, now }), false);
  assert.equal(evictionRisk({ userAgent: chrome, persisted: false, status: stale, now }), false);
  assert.equal(evictionRisk({ userAgent: safari, persisted: false, status: { dirtySince: ago(3) }, now }), false);
});

console.log('\n✅ Archivo vinculado y avisos: ' + passed + ' comprobaciones superadas.');
process.exit(0);
