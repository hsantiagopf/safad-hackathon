import assert from 'node:assert/strict';
import {
  REWARD_ECONOMY,
  REWARD_TIERS,
  DEFAULT_CUSTOM_REWARDS,
  COLLECTIBLE_ARTIFACTS,
  CHEST_COIN_BONUS_PCT,
  calculateSessionReward,
  getComboMultiplier,
  getArtifactBonuses,
  getArtifactCoinMultiplier,
  getDailyQuestsStatus,
  getLeisureCost,
  suggestRewardTier,
  normalizeCustomReward,
  getRewardAvailability,
  describeRewardLock,
  migrateRewardsEconomy,
  sanitizeRewardsState,
  getInitialRewardsState,
  createPomodoroBackupPayload,
  validateAndSanitizePomodoroBackup,
  computePomodoroSignature,
  getTodayDateKey,
} from '../src/utils/pomodoro.js';

console.log('🧪 Verificación de la economía de Cristales v2...\n');

const ALL_ARTIFACTS = COLLECTIBLE_ARTIFACTS.map((a) => a.id);

// Semana simulada con la fórmula real: devuelve Cristales por hora de estudio
function weeklyCrystalsPerHour({ profileId, minutes, blocksPerDay, days, micro, artifacts = [] }, runs = 3000) {
  let total = 0;
  for (let r = 0; r < runs; r++) {
    let pity = 0;
    for (let d = 0; d < days; d++) {
      let combo = 0;
      for (let b = 0; b < blocksPerDay; b++) {
        const o = calculateSessionReward({
          focusMinutes: minutes,
          comboCount: combo,
          profileId,
          unlockedArtifacts: artifacts,
          pityCounter: pity,
          completedMicroTasksCount: micro,
        });
        total += o.totalCoinsEarned;
        combo = o.newComboCount;
        pity = o.nextPityCounter;
      }
      // Misiones diarias con su recompensa real
      const quests = getDailyQuestsStatus({
        lastStudyDate: getTodayDateKey(), // fecha LOCAL, como la app: la fecha UTC cambia de día por la tarde
        todayMinutes: minutes * blocksPerDay,
        todayBlocks: blocksPerDay,
        maxComboToday: blocksPerDay,
      });
      total += quests.filter((q) => q.completed).reduce((acc, q) => acc + q.rewardCoins, 0);
    }
  }
  const hours = (days * blocksPerDay * minutes) / 60;
  return total / runs / hours;
}

// =========================================================================
// TEST 1: Ancla ≈ 100 Cristales por hora para cualquier forma de estudiar
// =========================================================================
{
  console.log('Test 1: ~100 Cristales por hora de estudio');
  const casual = weeklyCrystalsPerHour({ profileId: 'classic_25_5', minutes: 25, blocksPerDay: 2, days: 5, micro: 1 });
  const regular = weeklyCrystalsPerHour({ profileId: 'desktime_52_17', minutes: 52, blocksPerDay: 3, days: 5, micro: 2 });
  const intense = weeklyCrystalsPerHour({ profileId: 'ultradian_90_20', minutes: 90, blocksPerDay: 3, days: 6, micro: 3 });
  const maxed = weeklyCrystalsPerHour({ profileId: 'desktime_52_17', minutes: 52, blocksPerDay: 3, days: 5, micro: 2, artifacts: ALL_ARTIFACTS });
  console.log(`  ocasional ${casual.toFixed(0)} · regular ${regular.toFixed(0)} · intenso ${intense.toFixed(0)} · regular con todos los artefactos ${maxed.toFixed(0)}`);
  for (const [name, v] of [['ocasional', casual], ['regular', regular], ['intenso', intense]]) {
    assert(v >= 80 && v <= 135, `${name}: ${v.toFixed(0)} Cristales/h fuera del rango 80-135`);
  }
  assert(maxed / regular <= 1.26, 'Los artefactos no pueden subir los Cristales más de un ~25 %');
  assert(casual / intense <= 1.4, 'Estudiar poco no puede pagar mucho más por hora que estudiar mucho');
  console.log('  ✓ Economía anclada y proporcional.');
}

// =========================================================================
// TEST 2: Combo, tiempo extra, perfil y artefactos
// =========================================================================
{
  console.log('\nTest 2: Multiplicadores acotados');
  assert.strictEqual(getComboMultiplier(0).multiplier, 1.0);
  assert.strictEqual(getComboMultiplier(1).multiplier, 1.05);
  assert.strictEqual(getComboMultiplier(10).multiplier, 1.25, 'El combo se detiene en ×1,25');

  const base = { focusMinutes: 52, comboCount: 0, randomRoll: 0.99, pityCounter: 0 };
  const ot30 = calculateSessionReward({ ...base, overtimeMinutes: 30 });
  const ot90 = calculateSessionReward({ ...base, overtimeMinutes: 90 });
  assert.strictEqual(ot30.baseCoinsEarned, 82, '52 min + 30 min extra = 82 Cristales base');
  assert.strictEqual(ot90.baseCoinsEarned, ot30.baseCoinsEarned, 'El tiempo extra solo paga hasta 30 min');

  const classic = calculateSessionReward({ ...base, profileId: 'classic_25_5' });
  const ultradian = calculateSessionReward({ ...base, profileId: 'ultradian_90_20' });
  assert.strictEqual(classic.baseCoinsEarned, ultradian.baseCoinsEarned, 'El perfil no cambia los Cristales');
  assert(ultradian.baseXpEarned > classic.baseXpEarned, 'El perfil sí multiplica la XP');

  const bonuses = getArtifactBonuses(ALL_ARTIFACTS);
  assert.strictEqual(getArtifactCoinMultiplier(bonuses, true), 1.25, 'Tope de +25 % con todos los artefactos');
  console.log('  ✓ Combo ≤ ×1,25, tiempo extra ≤ 30 min, perfil solo XP, artefactos ≤ +25 %.');
}

// =========================================================================
// TEST 3: Cofre proporcional y pity cada 15 bloques
// =========================================================================
{
  console.log('\nTest 3: Cofre');
  const common = calculateSessionReward({ focusMinutes: 50, comboCount: 0, randomRoll: 0.99, pityCounter: 0 });
  assert.strictEqual(common.chest.rarity, 'Común');
  assert.strictEqual(common.chest.bonusCoins, Math.round(common.baseCoinsEarned * CHEST_COIN_BONUS_PCT['Común']));
  const legendary = calculateSessionReward({ focusMinutes: 50, comboCount: 0, randomRoll: 0.0, pityCounter: 0 });
  assert.strictEqual(legendary.chest.rarity, 'Legendario');
  assert.strictEqual(legendary.chest.bonusCoins, legendary.baseCoinsEarned, 'Legendario duplica el bloque');

  const beforePity = calculateSessionReward({ focusMinutes: 25, randomRoll: 0.99, pityCounter: 13 });
  assert.notStrictEqual(beforePity.chest.rarity, 'Legendario', 'El bloque 14 no fuerza legendario');
  const pity = calculateSessionReward({ focusMinutes: 25, randomRoll: 0.99, pityCounter: REWARD_ECONOMY.LEGENDARY_PITY_BLOCKS - 1 });
  assert.strictEqual(pity.chest.rarity, 'Legendario', 'El bloque 15 garantiza legendario');
  assert.strictEqual(pity.nextPityCounter, 0);
  console.log('  ✓ Bonus en % del bloque y pity a los 15 bloques.');
}

// =========================================================================
// TEST 4: Tipos de premio, precios y tiempo libre 2:1
// =========================================================================
{
  console.log('\nTest 4: Tipos de premio');
  assert.strictEqual(getLeisureCost(1), 200, '1 h de ocio = 2 h de estudio = 200');
  assert.strictEqual(getLeisureCost(5), 1000);
  assert.strictEqual(suggestRewardTier('Día sin estudio'), 'day_off');
  assert.strictEqual(suggestRewardTier('dia libre'), 'day_off');
  assert.strictEqual(suggestRewardTier('Finde sin apuntes'), 'day_off');
  assert.strictEqual(suggestRewardTier('Noche libre'), 'free_time');
  assert.strictEqual(suggestRewardTier('Tarde sin estudiar'), 'free_time');
  assert.strictEqual(suggestRewardTier('Café con leche'), null);

  const cheapDayOff = normalizeCustomReward({ title: 'Día sin estudio', cost: 10 });
  assert.strictEqual(cheapDayOff.tier, 'day_off');
  assert.strictEqual(cheapDayOff.cost, 2000, '"Día sin estudio" por 10 sube al mínimo de Día libre');
  const night = normalizeCustomReward({ title: 'Noche de series', tier: 'free_time', hours: 3, cost: 50 });
  assert.strictEqual(night.cost, 600, '3 h de tiempo libre = 600');
  const pricey = normalizeCustomReward({ title: 'Café', tier: 'quick', cost: 5000 });
  assert.strictEqual(pricey.cost, 200, 'Un gusto rápido no pasa de 200');

  for (const r of DEFAULT_CUSTOM_REWARDS) {
    const tier = REWARD_TIERS.find((t) => t.id === r.tier);
    assert(tier && r.cost >= tier.min && r.cost <= tier.max, `Premio por defecto fuera de rango: ${r.id}`);
  }
  console.log('  ✓ Precios dentro de su tipo y tiempo libre a 2:1.');
}

// =========================================================================
// TEST 5: Bloqueo cerca de exámenes y tiempo de espera
// =========================================================================
{
  console.log('\nTest 5: Disponibilidad de premios');
  const now = new Date('2026-11-18T12:00:00');
  const inDays = (d) => new Date(now.getTime() + d * 24 * 3600 * 1000).toISOString();
  const dayOff = normalizeCustomReward(DEFAULT_CUSTOM_REWARDS.find((r) => r.id === 'reward_day_off'));
  const coffee = normalizeCustomReward(DEFAULT_CUSTOM_REWARDS.find((r) => r.id === 'reward_coffee'));

  const soon = [{ id: 'e1', subject: 'Cálculo', targetDate: inDays(2), archived: false }];
  const lockedByExam = getRewardAvailability(dayOff, { exams: soon, now });
  assert.strictEqual(lockedByExam.available, false);
  assert.strictEqual(lockedByExam.reason, 'exam');
  assert.match(describeRewardLock(lockedByExam, now), /Cálculo/);
  assert.strictEqual(getRewardAvailability(coffee, { exams: soon, now }).available, true, 'Un café no se bloquea por exámenes');
  assert.strictEqual(
    getRewardAvailability(dayOff, { exams: [{ ...soon[0], archived: true }], now }).available,
    true,
    'Un examen archivado no bloquea'
  );
  assert.strictEqual(
    getRewardAvailability(dayOff, { exams: [{ ...soon[0], targetDate: inDays(4) }], now }).available,
    true,
    'Un examen dentro de 4 días no bloquea'
  );
  assert.strictEqual(
    getRewardAvailability(dayOff, { exams: [{ ...soon[0], targetDate: inDays(-1) }], now }).available,
    true,
    'Un examen pasado no bloquea'
  );

  const recent = [{ tier: 'day_off', claimedAt: inDays(-3) }];
  const cooldown = getRewardAvailability(dayOff, { claimedRewardsHistory: recent, now });
  assert.strictEqual(cooldown.reason, 'cooldown', 'Un día libre cada 7 días');
  assert.strictEqual(
    getRewardAvailability(dayOff, { claimedRewardsHistory: [{ tier: 'day_off', claimedAt: inDays(-8) }], now }).available,
    true
  );
  console.log('  ✓ Tiempo libre bloqueado a menos de 3 días de un examen y con tiempo de espera.');
}

// =========================================================================
// TEST 6: Migración de datos de la economía v1
// =========================================================================
{
  console.log('\nTest 6: Migración del saldo y del catálogo');
  const v1 = {
    xp: 5000,
    coins: 3925,
    totalBlocksCompleted: 30,
    totalMinutesStudied: 1500,
    unlockedArtifacts: ['owl_minerva', 'flow_dragon'],
    customRewardsCatalog: [
      { id: 'reward_coffee', title: 'Café / Bebida o Snack Favorito', emoji: '☕', cost: 100, category: 'Gusto Rápido' },
      { id: 'reward_free_night', title: 'Noche Libre Total de Estudio', emoji: '🌟', cost: 750, category: 'Gran Recompensa' },
      { id: 'custom-rew-1', title: 'Día sin estudio', emoji: '🏝️', cost: 10, category: 'Mi Premio' },
      { id: 'custom-rew-2', title: 'Helado', emoji: '🍨', cost: 120, category: 'Mi Premio' },
    ],
    lastStudyDate: '2026-11-18',
  };
  const migrated = sanitizeRewardsState(v1, new Date('2026-11-18T12:00:00'));
  assert.strictEqual(migrated.coins, 981, '3925 × 0,25 = 981');
  assert.strictEqual(migrated.economyVersion, REWARD_ECONOMY.VERSION);
  assert.deepStrictEqual(migrated.unlockedArtifacts, ['owl_minerva', 'flow_dragon'], 'Los artefactos se conservan');
  assert.strictEqual(migrated.xp, 5000, 'La XP no cambia');
  const byId = Object.fromEntries(migrated.customRewardsCatalog.map((r) => [r.id, r]));
  assert.strictEqual(byId.reward_free_night.cost, 1000, 'La noche libre toma su precio nuevo');
  assert.strictEqual(byId['custom-rew-1'].cost, 2000, 'El "día sin estudio" de 10 pasa a 2000');
  assert.strictEqual(byId['custom-rew-2'].cost, 120, 'Un premio razonable conserva su precio');
  assert(byId.reward_day_off, 'Se añade el Día libre por defecto');

  const again = sanitizeRewardsState(migrated, new Date('2026-11-18T12:00:00'));
  assert.strictEqual(again.coins, 981, 'La conversión ocurre una sola vez');

  const fresh = sanitizeRewardsState(getInitialRewardsState());
  assert.strictEqual(fresh.economyVersion, REWARD_ECONOMY.VERSION);
  assert.strictEqual(migrateRewardsEconomy({ ...getInitialRewardsState(), coins: 400 }, { economyVersion: 2 }).coins, 400);
  console.log('  ✓ Saldo convertido una vez, catálogo reajustado, artefactos y XP intactos.');
}

// =========================================================================
// TEST 7: Backups antiguos y nuevos
// =========================================================================
{
  console.log('\nTest 7: Restaurar backups');
  const legacyRewards = {
    xp: 2000,
    coins: 2000,
    totalBlocksCompleted: 10,
    totalMinutesStudied: 400,
    lastStudyDate: '2026-11-10',
  };
  // Backup exportado por la v1: sin economyVersion y con su firma original
  const legacyBackup = {
    version: 2,
    config: {},
    customProfiles: [],
    rewards: legacyRewards,
    integritySignature: computePomodoroSignature(legacyRewards, {}, []),
  };
  const resLegacy = validateAndSanitizePomodoroBackup(legacyBackup);
  assert.strictEqual(resLegacy.isValid, true);
  assert.strictEqual(resLegacy.sanitized.rewards.coins, 500, 'Un backup v1 se convierte al restaurarlo');

  const v2Backup = createPomodoroBackupPayload({ rewards: { ...getInitialRewardsState(), ...legacyRewards } });
  const resV2 = validateAndSanitizePomodoroBackup(v2Backup);
  assert.strictEqual(resV2.isValid, true);
  assert.strictEqual(resV2.sanitized.rewards.coins, 2000, 'Un backup v2 no se vuelve a convertir');
  console.log('  ✓ Backups v1 convertidos y v2 intactos.');
}

console.log('\n🎉 Economía v2 verificada: 7/7 tests.');
