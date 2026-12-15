/**
 * F3 - Cierre de bloque atómico e historial completo.
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { createStudyStore } from '../src/storage/index.js';
import { bootStorage } from '../src/storage/boot.js';
import { createIdbPersistence } from '../src/storage/app/idbPersistence.js';
import { createLegacyPersistence } from '../src/storage/app/legacyPersistence.js';
import {
  applyFocusBlockCompletion,
  calculateSessionReward,
  calculateLevelStatus,
  evaluateNewAchievements,
  getDayDistanceToToday,
  getTodayDateKey,
  getInitialRewardsState,
  SCIENTIFIC_TIMER_PROFILES,
} from '../src/utils/pomodoro.js';

/** Copia literal del updater que vivía dentro de finalizeFocusBlock (referencia de paridad). */
function legacyUpdater(prev, { baseFocusMinutes, overtimeMins, profileId, doneMicroTasks, blockIntention, randomRoll, now }) {
  const todayKey = getTodayDateKey(now);
  const prevLevelInfo = calculateLevelStatus(prev.xp);
  const dayRelation = getDayDistanceToToday(prev.lastStudyDate, now);
  const isNewDay = dayRelation !== 'today';
  let newDailyStreak = prev.dailyStreak || 0;
  const todayMinutes = !isNewDay ? Math.max(0, Number(prev.todayMinutes) || 0) : 0;
  const todayBlocks = !isNewDay ? Math.max(0, Number(prev.todayBlocks) || 0) : 0;
  const maxComboToday = !isNewDay ? Math.max(0, Number(prev.maxComboToday) || 0) : 0;
  const claimedDailyQuests = !isNewDay && Array.isArray(prev.claimedDailyQuests) ? prev.claimedDailyQuests : [];
  if (isNewDay) {
    if (dayRelation === 'yesterday') newDailyStreak = Math.max(1, newDailyStreak + 1);
    else newDailyStreak = 1;
  } else if (newDailyStreak === 0) newDailyStreak = 1;
  const comboCountForReward = isNewDay ? 0 : Math.max(0, Number(prev.currentCombo) || 0);
  const rewardOutcome = calculateSessionReward({
    focusMinutes: baseFocusMinutes,
    overtimeMinutes: overtimeMins,
    comboCount: comboCountForReward,
    profileId,
    unlockedArtifacts: prev.unlockedArtifacts || [],
    pityCounter: prev.pityCounter || 0,
    completedMicroTasksCount: doneMicroTasks,
    randomRoll,
  });
  const nextTotalBlocks = (prev.totalBlocksCompleted || 0) + 1;
  const nextTotalMinutes = (prev.totalMinutesStudied || 0) + rewardOutcome.studiedMinutes;
  const nextBestCombo = Math.max(prev.bestComboEver || 0, rewardOutcome.newComboCount);
  const nextLongestBlock = Math.max(prev.longestBlockMinutes || 0, rewardOutcome.studiedMinutes);
  const isEpicOrLeg = rewardOutcome.chest.rarity === 'Épico' || rewardOutcome.chest.rarity === 'Legendario';
  const nextEpicCount = (prev.epicOrLegendaryChestsOpened || 0) + (isEpicOrLeg ? 1 : 0);
  const candidateState = {
    ...prev,
    totalBlocksCompleted: nextTotalBlocks,
    totalMinutesStudied: nextTotalMinutes,
    bestComboEver: nextBestCombo,
    longestBlockMinutes: nextLongestBlock,
    epicOrLegendaryChestsOpened: nextEpicCount,
  };
  const achEval = evaluateNewAchievements(candidateState);
  const achBonusCoins = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardCoins || 0), 0);
  const achBonusXp = achEval.newlyUnlocked.reduce((acc, a) => acc + (a.rewardXp || 0), 0);
  const finalXp = (prev.xp || 0) + rewardOutcome.totalXpEarned + achBonusXp;
  const finalCoins = (prev.coins || 0) + rewardOutcome.totalCoinsEarned + achBonusCoins;
  const newLevelInfo = calculateLevelStatus(finalXp);
  const leveledUp = newLevelInfo.level > prevLevelInfo.level;
  const sessionEntry = {
    id: 'ses-' + now.getTime(),
    completed: true,
    timestamp: now.toISOString(),
    minutes: rewardOutcome.studiedMinutes,
    profileName: SCIENTIFIC_TIMER_PROFILES.find((p) => p.id === profileId)?.name || 'Personalizado',
    intention: blockIntention.trim() || 'Sesión de Enfoque Verificada',
    xpEarned: rewardOutcome.totalXpEarned + achBonusXp,
    coinsEarned: rewardOutcome.totalCoinsEarned + achBonusCoins,
    chestRarity: rewardOutcome.chest.rarity,
    combo: rewardOutcome.newComboCount,
  };
  const reward = {
    ...rewardOutcome,
    totalXpEarned: rewardOutcome.totalXpEarned + achBonusXp,
    totalCoinsEarned: rewardOutcome.totalCoinsEarned + achBonusCoins,
    leveledUp,
    newLevelInfo,
    newlyUnlockedAchievements: achEval.newlyUnlocked,
  };
  const next = {
    ...prev,
    xp: finalXp,
    coins: finalCoins,
    totalMinutesStudied: nextTotalMinutes,
    totalBlocksCompleted: nextTotalBlocks,
    currentCombo: rewardOutcome.newComboCount,
    bestComboEver: nextBestCombo,
    dailyStreak: newDailyStreak,
    lastStudyDate: todayKey,
    todayMinutes: todayMinutes + rewardOutcome.studiedMinutes,
    todayBlocks: todayBlocks + 1,
    maxComboToday: Math.max(maxComboToday, rewardOutcome.newComboCount),
    longestBlockMinutes: nextLongestBlock,
    pityCounter: rewardOutcome.nextPityCounter,
    epicOrLegendaryChestsOpened: nextEpicCount,
    unlockedAchievements: achEval.allUnlockedIds,
    claimedDailyQuests,
    sessionHistory: [sessionEntry, ...(prev.sessionHistory || []).slice(0, 29)],
  };
  return { next, sessionEntry, reward };
}

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log('OK  ' + name);
};

import { mock } from 'node:test';
const NOW = new Date(2026, 10, 26, 15, 0, 0);
// La hidratación también consulta el reloj para reiniciar el combo diario.
mock.timers.enable({ apis: ['Date'], now: NOW.getTime() });
const day = (offset) => getTodayDateKey(new Date(2026, 10, 26 + offset));
const base = { ...getInitialRewardsState(), economyVersion: 2 };
const scenarios = {
  primer_bloque: base,
  mismo_dia_con_combo: { ...base, totalBlocksCompleted: 4, totalMinutesStudied: 200, lastStudyDate: day(0), todayBlocks: 2, todayMinutes: 104, currentCombo: 2, dailyStreak: 3, maxComboToday: 2, claimedDailyQuests: ['q1'] },
  racha_de_ayer: { ...base, totalBlocksCompleted: 9, totalMinutesStudied: 500, lastStudyDate: day(-1), currentCombo: 5, dailyStreak: 6, todayBlocks: 3, claimedDailyQuests: ['q1'] },
  racha_rota: { ...base, totalBlocksCompleted: 20, totalMinutesStudied: 1500, lastStudyDate: day(-5), dailyStreak: 9, pityCounter: 7, unlockedArtifacts: [] },
};

async function run() {
  await check('PARIDAD: applyFocusBlockCompletion = updater anterior (rachas, combo, logros, tiradas, extra)', () => {
    for (const [name, prev] of Object.entries(scenarios)) {
      for (const randomRoll of [0.01, 0.5, 0.97]) {
        for (const overtimeMins of [0, 23]) {
          const args = { baseFocusMinutes: 52, overtimeMins, profileId: 'desktime_52_17', doneMicroTasks: 2, blockIntention: '  repasar  ', randomRoll, now: NOW };
          const expected = legacyUpdater(prev, args);
          const actual = applyFocusBlockCompletion(prev, {
            focusMinutes: 52,
            overtimeMinutes: overtimeMins,
            profileId: 'desktime_52_17',
            completedMicroTasksCount: 2,
            intention: '  repasar  ',
            randomRoll,
            now: NOW,
          });
          assert.deepEqual(actual, expected, name + ' roll=' + randomRoll + ' extra=' + overtimeMins);
        }
      }
    }
  });

  let counter = 0;
  const open = async (name, storage) => {
    const boot = await bootStorage({ storage, createStore: () => createStudyStore({ name, tabSync: false }) });
    return { ...boot, persistence: createIdbPersistence({ ...boot, storage, eventTarget: null }) };
  };
  const memStorage = (init = {}) => {
    const d = { ...init };
    return { getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = String(v)), removeItem: (k) => delete d[k] };
  };
  const newName = () => 'hist-' + ++counter + '-' + Date.now();
  const complete = (persistence, offsetMs) =>
    persistence.commandRewards((prev) =>
      applyFocusBlockCompletion(prev, { focusMinutes: 25, profileId: 'classic_25_5', randomRoll: 0.4, now: new Date(NOW.getTime() + offsetMs) }).next
    );

  await check('dos pestanas completando bloques a la vez: no se pierde ninguno (historial y rollup coherentes)', async () => {
    const storage = memStorage();
    const name = newName();
    const a = await open(name, storage);
    const b = await open(name, storage);
    await Promise.all(Array.from({ length: 6 }, (_, i) => complete((i % 2 ? a : b).persistence, i * 1000)));
    const { rewards } = await a.store.rewards.get();
    assert.equal(rewards.totalBlocksCompleted, 6);
    assert.equal(await a.store.history.countSessions(), 6);
    const stats = await a.store.history.dailyStats();
    assert.equal(stats.reduce((s, d) => s + d.blocks, 0), 6);
    assert.equal(stats.reduce((s, d) => s + d.minutes, 0), rewards.totalMinutesStudied);
    assert.equal(rewards.currentCombo, 6, 'el combo se calcula sobre el estado mas fresco');
  });

  await check('un comando condicionado (canje) no se aplica dos veces desde dos pestanas', async () => {
    const storage = memStorage();
    const name = newName();
    const a = await open(name, storage);
    const b = await open(name, storage);
    await a.persistence.commandRewards((p) => ({ ...p, totalBlocksCompleted: 1, coins: 100 }));
    const buy = (p) => ((p.coins || 0) < 100 ? p : { ...p, coins: p.coins - 100, unlockedArtifacts: [...p.unlockedArtifacts, 'x'] });
    await Promise.all([a.persistence.commandRewards(buy), b.persistence.commandRewards(buy)]);
    const { rewards } = await a.store.rewards.get();
    assert.deepEqual([rewards.coins, rewards.unlockedArtifacts], [0, ['x']]);
  });

  await check('2000 sesiones: ventana de 30, paginas "Ver mas" sin huecos y rollup igual a los totales', async () => {
    const { persistence, store } = await open(newName(), memStorage());
    const sessions = Array.from({ length: 2000 }, (_, i) => ({
      id: 'ses-' + String(i).padStart(5, '0'),
      timestamp: new Date(Date.UTC(2025, 0, 1) + i * 5 * 3_600_000).toISOString(),
      minutes: 25,
      xpEarned: 10,
      coinsEarned: 3,
      combo: 1,
    }));
    await store.history.appendSessions(sessions);
    assert.equal(await persistence.countSessions(), 2000);
    const recent = await store.history.recentSessions(30);
    const seen = recent.map((s) => s.id);
    let oldest = recent.at(-1);
    for (;;) {
      const page = await persistence.loadOlderSessions(oldest, 250);
      seen.push(...page.items.map((s) => s.id));
      if (!page.items.length) break;
      oldest = page.items.at(-1);
    }
    assert.deepEqual(seen, sessions.map((s) => s.id).reverse());
    const stats = await store.history.dailyStats();
    assert.equal(stats.reduce((s, d) => s + d.blocks, 0), 2000);
    assert.equal(stats.reduce((s, d) => s + d.coins, 0), 6000);
  });

  await check('un comando que no puede escribirse queda pendiente, avisa y se guarda junto con el siguiente', async () => {
    const { persistence, store } = await open(newName(), memStorage());
    const update = store.rewards.update;
    store.rewards.update = async () => {
      throw new Error('cuota');
    };
    const quiet = console.error;
    console.error = () => {};
    assert.equal(await complete(persistence, 0), null);
    console.error = quiet;
    assert.equal(persistence.status.get().writeFailing, true);
    store.rewards.update = update;
    const stored = await complete(persistence, 1000);
    assert.equal(stored.totalBlocksCompleted, 2, 'el bloque que no se pudo escribir no se pierde');
    assert.equal(await store.history.countSessions(), 2);
    assert.equal(persistence.status.get().writeFailing, false);
  });

  await check('modo localStorage: manda el estado de la UI (commandRewards no devuelve nada) y se guarda como antes', async () => {
    const storage = memStorage();
    const persistence = createLegacyPersistence({ storage });
    assert.equal(await persistence.commandRewards((p) => p), null);
    persistence.saveRewards({ ...persistence.initial.rewards, coins: 7 });
    assert.equal(JSON.parse(storage.getItem('safad_pomodoro_flow_rewards_v2')).coins, 7);
    assert.deepEqual(await persistence.loadOlderSessions(), { items: [], next: null });
  });

  console.log('\nF3 historial: ' + passed + ' comprobaciones superadas.');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\nFALLO: ' + (err.stack || err.message));
    process.exit(1);
  });
