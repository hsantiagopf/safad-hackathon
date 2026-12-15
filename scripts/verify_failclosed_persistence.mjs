/**
 * F0 · Carga "fail-closed" sobre localStorage.
 * Garantiza que un valor dañado NO se descarta ni se pisa en silencio, y que los datos válidos se siguen
 * sanitizando exactamente igual que antes (paridad contra una copia literal de la lógica previa).
 */
import assert from 'node:assert/strict';
import { generateInitialExams } from '../src/types/exam.js';
import {
  STORAGE_KEY,
  BACKUP_V2_KEY,
  COMBO_HOTFIX_KEY,
  CORRUPT_SUFFIX,
  readJsonKey,
  quarantineRaw,
  isStillDefault,
  createWriteGuard,
  loadExams,
  loadExamsSafe,
  loadPomodoroStateSafe,
} from '../src/domain/persistence.js';
import {
  POMODORO_STORAGE_KEYS as KEYS,
  ANTI_CHEAT_LIMITS,
  REWARD_ECONOMY,
  clampFocusMinutes,
  getInitialTimerConfig,
  getInitialRewardsState,
  getTodayDateKey,
  sanitizeRewardsState,
} from '../src/utils/pomodoro.js';
import { requestPersistentStorage } from '../src/storage/persist.js';
import { downloadBlob, downloadText } from '../src/storage/download.js';

const memoryStorage = (init = {}, { failSet = () => false, failGet = () => false } = {}) => {
  const data = { ...init };
  return {
    data,
    getItem: (k) => {
      if (failGet(k)) throw new Error('storage inaccesible');
      return k in data ? data[k] : null;
    },
    setItem: (k, v) => {
      if (failSet(k)) {
        const e = new Error('cuota excedida');
        e.name = 'QuotaExceededError';
        throw e;
      }
      data[k] = String(v);
    },
  };
};

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`OK  ${name}`);
};

// Copia literal de la lógica previa de los inicializadores de usePomodoroSystem (referencia de paridad)
const legacyConfig = (storage) => {
  try {
    const saved = storage.getItem(KEYS.CONFIG);
    if (saved) {
      const parsed = JSON.parse(saved);
      const merged = { ...getInitialTimerConfig(), ...parsed };
      merged.focusMinutes = clampFocusMinutes(merged.focusMinutes);
      merged.shortBreakMinutes = Math.max(
        ANTI_CHEAT_LIMITS.MIN_SHORT_BREAK_MINUTES,
        Math.min(ANTI_CHEAT_LIMITS.MAX_SHORT_BREAK_MINUTES, Number(merged.shortBreakMinutes) || 5)
      );
      merged.longBreakMinutes = Math.max(
        ANTI_CHEAT_LIMITS.MIN_LONG_BREAK_MINUTES,
        Math.min(ANTI_CHEAT_LIMITS.MAX_LONG_BREAK_MINUTES, Number(merged.longBreakMinutes) || 20)
      );
      return merged;
    }
  } catch {
    /* igual que antes */
  }
  return getInitialTimerConfig();
};

const legacyProfiles = (storage) => {
  try {
    const saved = storage.getItem(KEYS.CUSTOM_PROFILES);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((p) => ({ ...p, focusMinutes: clampFocusMinutes(p.focusMinutes) }));
      }
    }
  } catch {
    /* igual que antes */
  }
  return [];
};

const legacyRewards = (storage) => {
  try {
    const saved = storage.getItem(KEYS.REWARDS_STATE);
    if (saved) {
      const parsed = JSON.parse(saved);
      const base = getInitialRewardsState();
      const merged = { ...base, ...parsed, economyVersion: parsed.economyVersion };
      if ((Number(merged.totalBlocksCompleted) || 0) <= 0) {
        merged.xp = 0;
        merged.coins = 0;
        merged.unlockedAchievements = [];
        merged.unlockedArtifacts = [];
        merged.currentCombo = 0;
      }
      if (Array.isArray(merged.customRewardsCatalog)) {
        merged.customRewardsCatalog = merged.customRewardsCatalog.map((r) => ({
          ...r,
          cost: Math.max(ANTI_CHEAT_LIMITS.MIN_CUSTOM_REWARD_COST, Math.round(Number(r.cost) || 100)),
        }));
      }
      const sanitized = sanitizeRewardsState(merged);
      if (!storage.getItem(COMBO_HOTFIX_KEY)) {
        sanitized.currentCombo = 0;
        try {
          storage.setItem(COMBO_HOTFIX_KEY, 'true');
        } catch {
          /* ignore */
        }
      }
      return sanitized;
    }
  } catch {
    /* igual que antes */
  }
  return getInitialRewardsState();
};

const v2 = generateInitialExams();
const rawV2 = JSON.stringify(v2);
const today = getTodayDateKey();

await check('readJsonKey distingue ausente, vacio, valido, danado e inaccesible', () => {
  assert.equal(readJsonKey(memoryStorage(), 'k').status, 'missing');
  assert.equal(readJsonKey(memoryStorage({ k: '' }), 'k').status, 'missing');
  const ok = readJsonKey(memoryStorage({ k: '[1,2]' }), 'k');
  assert.deepEqual([ok.status, ok.value, ok.raw], ['ok', [1, 2], '[1,2]']);
  const bad = readJsonKey(memoryStorage({ k: '{ roto' }), 'k');
  assert.deepEqual([bad.status, bad.value, bad.raw], ['corrupt', null, '{ roto']);
  assert.equal(readJsonKey(memoryStorage({}, { failGet: () => true }), 'k').status, 'unavailable');
});

await check('quarantineRaw es idempotente y no acumula copias al repetirse', () => {
  const st = memoryStorage();
  const first = quarantineRaw(st, 'k', 'RAW-A');
  assert.equal(first, 'k' + CORRUPT_SUFFIX);
  assert.equal(quarantineRaw(st, 'k', 'RAW-A'), first);
  assert.equal(quarantineRaw(st, 'k', 'RAW-A'), first);
  assert.equal(Object.keys(st.data).length, 1);
  // Otro contenido danado distinto: copia aparte con sufijo determinista; repetirlo tampoco acumula
  const second = quarantineRaw(st, 'k', 'RAW-B');
  assert.notEqual(second, first);
  assert.equal(quarantineRaw(st, 'k', 'RAW-B'), second);
  assert.equal(Object.keys(st.data).length, 2);
  assert.equal(st.data[first], 'RAW-A');
  assert.equal(st.data[second], 'RAW-B');
});

await check('quarantineRaw devuelve null (sin lanzar) si no hay espacio para la copia', () => {
  const st = memoryStorage({}, { failSet: () => true });
  assert.equal(quarantineRaw(st, 'k', 'RAW'), null);
});

await check('parciales: ausente => [] sin escribir nada', () => {
  const st = memoryStorage();
  const r = loadExamsSafe(st);
  assert.deepEqual([r.exams, r.status, r.quarantineKey], [[], 'missing', null]);
  assert.deepEqual(st.data, {});
});

await check('parciales: datos v2 validos => identico a loadExams y backup literal pre-v3 conservado', () => {
  const a = memoryStorage({ [STORAGE_KEY]: rawV2 });
  const b = memoryStorage({ [STORAGE_KEY]: rawV2 });
  const safe = loadExamsSafe(a);
  assert.equal(safe.status, 'ok');
  assert.deepEqual(safe.exams, loadExams(b));
  assert.equal(a.data[BACKUP_V2_KEY], rawV2);
  assert.equal(a.data[STORAGE_KEY], rawV2, 'la clave original no se toca al cargar');
});

await check('parciales: JSON danado => [] y la clave original queda INTACTA con copia en cuarentena', () => {
  const st = memoryStorage({ [STORAGE_KEY]: '{ no es json' });
  const r = loadExamsSafe(st);
  assert.deepEqual([r.exams, r.status, r.quarantineFailed], [[], 'corrupt', false]);
  assert.equal(st.data[STORAGE_KEY], '{ no es json');
  assert.equal(st.data[STORAGE_KEY + CORRUPT_SUFFIX], '{ no es json');
  // StrictMode / recargas: cargar de nuevo no cambia nada
  const before = JSON.stringify(st.data);
  loadExamsSafe(st);
  loadExamsSafe(st);
  assert.equal(JSON.stringify(st.data), before);
});

await check('parciales: JSON valido pero no-array tambien se trata como danado', () => {
  const st = memoryStorage({ [STORAGE_KEY]: '{"a":1}' });
  const r = loadExamsSafe(st);
  assert.equal(r.status, 'corrupt');
  assert.equal(st.data[STORAGE_KEY], '{"a":1}');
  assert.equal(st.data[STORAGE_KEY + CORRUPT_SUFFIX], '{"a":1}');
});

await check('parciales: sin espacio para la cuarentena => quarantineFailed, sin lanzar ni tocar el original', () => {
  const st = memoryStorage({ [STORAGE_KEY]: '{ roto' }, { failSet: (k) => k.endsWith(CORRUPT_SUFFIX) });
  const r = loadExamsSafe(st);
  assert.deepEqual([r.status, r.quarantineFailed, r.quarantineKey], ['corrupt', true, null]);
  assert.equal(st.data[STORAGE_KEY], '{ roto');
});

await check('parciales: storage inaccesible => [] sin lanzar', () => {
  const r = loadExamsSafe(memoryStorage({}, { failGet: () => true }));
  assert.deepEqual([r.exams, r.status], [[], 'unavailable']);
});

await check('parciales: sin espacio para el backup pre-v3 igualmente carga los datos', () => {
  const st = memoryStorage({ [STORAGE_KEY]: rawV2 }, { failSet: (k) => k === BACKUP_V2_KEY });
  const r = loadExamsSafe(st);
  assert.equal(r.status, 'ok');
  assert.equal(r.exams.length, 4);
});

await check('pomodoro: almacenamiento vacio => valores por defecto y nada escrito', () => {
  const st = memoryStorage();
  const r = loadPomodoroStateSafe(st);
  assert.deepEqual(r.config, getInitialTimerConfig());
  assert.deepEqual(r.customProfiles, []);
  assert.deepEqual(r.rewards, getInitialRewardsState());
  assert.deepEqual(r.corrupt, { config: false, profiles: false, rewards: false });
  assert.deepEqual(st.data, {}, 'sin datos guardados no se establece ni siquiera la bandera del hotfix');
});

await check('pomodoro: cada rama danada conserva su crudo y las demas cargan normalmente', () => {
  const goodRewards = JSON.stringify({ ...getInitialRewardsState(), totalBlocksCompleted: 4, totalMinutesStudied: 240, xp: 900, coins: 350 });
  const st = memoryStorage({
    [KEYS.CONFIG]: '{ config rota',
    [KEYS.CUSTOM_PROFILES]: '[{"id":"p","focusMinutes":40}]',
    [KEYS.REWARDS_STATE]: goodRewards,
  });
  const r = loadPomodoroStateSafe(st);
  assert.deepEqual(r.corrupt, { config: true, profiles: false, rewards: false });
  assert.equal(st.data[KEYS.CONFIG], '{ config rota');
  assert.equal(st.data[KEYS.CONFIG + CORRUPT_SUFFIX], '{ config rota');
  assert.deepEqual(r.config, getInitialTimerConfig());
  assert.equal(r.customProfiles[0].focusMinutes, 40);
  assert.equal(r.rewards.totalBlocksCompleted, 4);
});

await check('pomodoro: rewards corrupto conserva el crudo y no marca el hotfix', () => {
  const st2 = memoryStorage({ [KEYS.REWARDS_STATE]: '{"xp": 1,' });
  const r2 = loadPomodoroStateSafe(st2);
  assert.deepEqual(r2.corrupt, { config: false, profiles: false, rewards: true });
  assert.equal(st2.data[KEYS.REWARDS_STATE], '{"xp": 1,');
  assert.equal(st2.data[KEYS.REWARDS_STATE + CORRUPT_SUFFIX], '{"xp": 1,');
  assert.equal(st2.data[COMBO_HOTFIX_KEY], undefined, 'una carga fallida no marca el hotfix como aplicado');
});

await check('pomodoro: formas invalidas (array donde va objeto, etc.) se ponen en cuarentena', () => {
  const st = memoryStorage({
    [KEYS.CONFIG]: '[1,2]',
    [KEYS.CUSTOM_PROFILES]: '{"a":1}',
    [KEYS.REWARDS_STATE]: 'null',
  });
  const r = loadPomodoroStateSafe(st);
  assert.deepEqual(r.corrupt, { config: true, profiles: true, rewards: true });
  assert.equal(st.data[KEYS.CONFIG], '[1,2]');
  assert.equal(st.data[KEYS.CUSTOM_PROFILES], '{"a":1}');
  assert.equal(st.data[KEYS.REWARDS_STATE], 'null');
});

await check('pomodoro: una hidratacion que lanza (catalogo con elemento nulo) va a cuarentena, no se pierde', () => {
  const raw = JSON.stringify({ ...getInitialRewardsState(), totalBlocksCompleted: 3, customRewardsCatalog: [null] });
  const st = memoryStorage({ [KEYS.REWARDS_STATE]: raw });
  const r = loadPomodoroStateSafe(st);
  assert.equal(r.corrupt.rewards, true);
  assert.equal(st.data[KEYS.REWARDS_STATE + CORRUPT_SUFFIX], raw);
  assert.deepEqual(r.rewards, getInitialRewardsState());
});

await check('pomodoro: sin espacio para la cuarentena => quarantineFailed y el original sigue en su clave', () => {
  const st = memoryStorage({ [KEYS.CONFIG]: '{ rota' }, { failSet: (k) => k.endsWith(CORRUPT_SUFFIX) });
  const r = loadPomodoroStateSafe(st);
  assert.equal(r.quarantineFailed, true);
  assert.equal(st.data[KEYS.CONFIG], '{ rota');
});

await check('PARIDAD: config y perfiles validos se sanean igual que la logica previa', () => {
  const configs = [
    { focusMinutes: 5, shortBreakMinutes: 0, longBreakMinutes: 999 },
    { focusMinutes: 52 },
    {},
    { focusMinutes: '90', shortBreakMinutes: '12', autoStartBreaks: true, soundEnabled: false },
    { focusMinutes: 9999, shortBreakMinutes: -4, longBreakMinutes: 'x' },
  ];
  for (const c of configs) {
    const st = memoryStorage({ [KEYS.CONFIG]: JSON.stringify(c) });
    assert.deepEqual(loadPomodoroStateSafe(st).config, legacyConfig(st), 'config ' + JSON.stringify(c));
  }
  const profileSets = [
    [{ id: 'a', focusMinutes: 3 }, { id: 'b', focusMinutes: 500 }, { id: 'c', focusMinutes: 45, name: 'Mio' }],
    [],
    [{ id: 'z' }],
  ];
  for (const p of profileSets) {
    const st = memoryStorage({ [KEYS.CUSTOM_PROFILES]: JSON.stringify(p) });
    assert.deepEqual(loadPomodoroStateSafe(st).customProfiles, legacyProfiles(st));
  }
});

await check('PARIDAD: recompensas validas (0 bloques, v1, catalogo bajo costo minimo, combo) = logica previa', () => {
  const fixtures = {
    cero_bloques_con_xp: { totalBlocksCompleted: 0, xp: 500, coins: 300, unlockedAchievements: ['x'], currentCombo: 3 },
    v2_hoy: {
      ...getInitialRewardsState(),
      economyVersion: REWARD_ECONOMY.VERSION,
      totalBlocksCompleted: 5,
      totalMinutesStudied: 300,
      xp: 1000,
      coins: 400,
      currentCombo: 2,
      lastStudyDate: today,
      todayBlocks: 2,
      todayMinutes: 104,
      dailyStreak: 3,
    },
    v1_sin_economyVersion: {
      xp: 800,
      coins: 900,
      totalBlocksCompleted: 6,
      totalMinutesStudied: 400,
      lastStudyDate: '2020-01-01',
      customRewardsCatalog: [{ id: 'r1', title: 'Cafe', cost: 10 }, { id: 'r2', title: 'Cine', cost: 'x' }],
    },
    combo_inflado: {
      ...getInitialRewardsState(),
      totalBlocksCompleted: 3,
      totalMinutesStudied: 200,
      currentCombo: 9,
      lastStudyDate: today,
      todayBlocks: 9,
    },
  };
  for (const [name, fx] of Object.entries(fixtures)) {
    for (const flag of [false, true]) {
      const raw = JSON.stringify(fx);
      const extra = flag ? { [COMBO_HOTFIX_KEY]: 'true' } : {};
      const a = memoryStorage({ [KEYS.REWARDS_STATE]: raw, ...extra });
      const b = memoryStorage({ [KEYS.REWARDS_STATE]: raw, ...extra });
      assert.deepEqual(loadPomodoroStateSafe(a).rewards, legacyRewards(b), name + ' (hotfix ya aplicado: ' + flag + ')');
      assert.equal(a.data[COMBO_HOTFIX_KEY], b.data[COMBO_HOTFIX_KEY], name + ': bandera del hotfix');
    }
  }
  // El hotfix de combo es de una sola vez: la segunda carga ya no reinicia el combo
  const st = memoryStorage({ [KEYS.REWARDS_STATE]: JSON.stringify(fixtures.v2_hoy) });
  assert.equal(loadPomodoroStateSafe(st).rewards.currentCombo, 0);
  assert.equal(loadPomodoroStateSafe(st).rewards.currentCombo, 2);
});

await check('isStillDefault compara por valor', () => {
  assert.equal(isStillDefault(getInitialRewardsState(), getInitialRewardsState()), true);
  assert.equal(isStillDefault({ ...getInitialRewardsState(), xp: 1 }, getInitialRewardsState()), false);
  assert.equal(isStillDefault([], []), true);
  const cyc = {};
  cyc.self = cyc;
  assert.equal(isStillDefault(cyc, {}), false, 'un valor no serializable no se considera por defecto');
});

// ---------------------------------------------------------------------------------------------
// persist.js
// ---------------------------------------------------------------------------------------------
const makeTarget = () => {
  const handlers = new Map();
  return {
    handlers,
    addEventListener: (t, fn) => handlers.set(t, fn),
    removeEventListener: (t, fn) => {
      if (handlers.get(t) === fn) handlers.delete(t);
    },
    fire: async (t) => {
      const fn = handlers.get(t);
      if (fn) await fn();
    },
  };
};

await check('persist: ya persistente => no se registra ningun listener ni se pide nada', async () => {
  let persistCalls = 0;
  const target = makeTarget();
  const c = requestPersistentStorage({
    storage: { persisted: async () => true, persist: async () => { persistCalls++; return true; } },
    target,
  });
  const s = await c.ready;
  assert.deepEqual([s.supported, s.persisted, s.requested], [true, true, false]);
  assert.equal(target.handlers.size, 0);
  assert.equal(persistCalls, 0);
});

await check('persist: no persistente => pide en el primer gesto, una sola vez, y retira los listeners', async () => {
  let persistCalls = 0;
  const changes = [];
  const target = makeTarget();
  const c = requestPersistentStorage({
    storage: { persisted: async () => false, persist: async () => { persistCalls++; return true; } },
    target,
    onChange: (s) => changes.push(s),
  });
  assert.equal((await c.ready).persisted, false);
  assert.deepEqual([...target.handlers.keys()].sort(), ['keydown', 'pointerdown']);
  assert.equal(persistCalls, 0, 'no se pide en la carga en frio');
  await target.fire('pointerdown');
  assert.equal(persistCalls, 1);
  assert.equal(target.handlers.size, 0);
  await target.fire('keydown');
  assert.equal(persistCalls, 1);
  assert.deepEqual(changes, [{ supported: true, persisted: true, requested: true }]);
});

await check('persist: sin soporte, con persist() que rechaza, o con dispose() previo => no rompe', async () => {
  const none = requestPersistentStorage({ storage: undefined, target: makeTarget() });
  assert.equal((await none.ready).supported, false);

  const target = makeTarget();
  const rejecting = requestPersistentStorage({
    storage: { persisted: async () => false, persist: async () => { throw new Error('denegado'); } },
    target,
  });
  await rejecting.ready;
  await target.fire('pointerdown');
  assert.equal(rejecting.getState().persisted, false);
  assert.equal(rejecting.getState().requested, true);

  let calls = 0;
  const t2 = makeTarget();
  const disposed = requestPersistentStorage({
    storage: { persisted: async () => false, persist: async () => { calls++; return true; } },
    target: t2,
  });
  await disposed.ready;
  disposed.dispose();
  await t2.fire('pointerdown');
  assert.equal(calls, 0);
});

// ---------------------------------------------------------------------------------------------
// download.js
// ---------------------------------------------------------------------------------------------
await check('download: usa object URL (no data: URI), nombre correcto, contenido integro y revoca la URL', async () => {
  const log = [];
  const anchor = { remove: () => log.push('remove'), click: () => log.push('click') };
  const doc = {
    createElement: (tag) => {
      assert.equal(tag, 'a');
      return anchor;
    },
    body: {
      appendChild: (el) => {
        assert.equal(el, anchor);
        log.push('append');
      },
    },
  };
  let capturedBlob = null;
  let revoked = null;
  const urlApi = {
    createObjectURL: (b) => {
      capturedBlob = b;
      return 'blob:fake-url';
    },
    revokeObjectURL: (u) => {
      revoked = u;
    },
  };
  let scheduled = null;
  const setTimeoutFn = (fn, ms) => {
    scheduled = { fn, ms };
  };

  const payload = JSON.stringify({ backupVersion: 2, exams: [{ id: 'nandu' }] }, null, 2);
  const url = downloadText(payload, 'safad_backup_2026-11-23.json', 'application/json;charset=utf-8', { doc, urlApi, setTimeoutFn });

  assert.equal(url, 'blob:fake-url');
  assert.equal(anchor.href, 'blob:fake-url');
  assert.ok(!anchor.href.startsWith('data:'));
  assert.equal(anchor.download, 'safad_backup_2026-11-23.json');
  assert.deepEqual(log, ['append', 'click', 'remove']);
  assert.equal(await capturedBlob.text(), payload, 'el contenido llega integro');
  assert.equal(revoked, null, 'no se revoca antes de tiempo');
  assert.equal(scheduled.ms, 10000);
  scheduled.fn();
  assert.equal(revoked, 'blob:fake-url');

  const b = new Blob(['x'], { type: 'text/plain' });
  downloadBlob(b, 'a.txt', { doc, urlApi, setTimeoutFn });
  assert.equal(capturedBlob, b);
});

// ---------------------------------------------------------------------------------------------
// createWriteGuard
// ---------------------------------------------------------------------------------------------
await check('guarda de escritura: abierta, retenida (con copia) y bloqueada (sin copia)', () => {
  const open = createWriteGuard();
  let calls = 0;
  assert.equal(open.state, 'open');
  assert.equal(open.shouldWrite(() => { calls += 1; return true; }), true);
  assert.equal(calls, 0, 'abierta: ni siquiera evalua isDefault');

  const held = createWriteGuard({ corrupt: true, copyFailed: false });
  assert.deepEqual([held.state, held.shouldWrite(() => true)], ['held', false]);
  assert.equal(held.shouldWrite(() => false), true);
  assert.deepEqual([held.state, held.shouldWrite(() => true)], ['open', true]);

  const blocked = createWriteGuard({ corrupt: true, copyFailed: true });
  assert.deepEqual([blocked.state, blocked.shouldWrite(() => false), blocked.shouldWrite(() => true)], ['blocked', false, false]);
  blocked.discard();
  assert.deepEqual([blocked.state, blocked.shouldWrite(() => true)], ['open', true], 'un reemplazo explicito la abre');
});

await check('guarda de escritura: sin espacio queda bloqueada hasta que una carga posterior consiga copiar', () => {
  const guardFor = (r) => createWriteGuard({ corrupt: r.status === 'corrupt', copyFailed: r.quarantineFailed });
  const full = memoryStorage({ [STORAGE_KEY]: '{ roto' }, { failSet: (k) => k.endsWith(CORRUPT_SUFFIX) });
  assert.equal(guardFor(loadExamsSafe(full)).state, 'blocked');
  assert.equal(guardFor(loadExamsSafe(memoryStorage(full.data))).state, 'held');

  const pomo = memoryStorage({ [KEYS.REWARDS_STATE]: '{ roto' }, { failSet: (k) => k.endsWith(CORRUPT_SUFFIX) });
  const loaded = loadPomodoroStateSafe(pomo);
  assert.deepEqual([loaded.corrupt.rewards, loaded.quarantine.rewards], [true, null]);
});

console.log('\nF0 fail-closed: ' + passed + ' comprobaciones superadas.');
