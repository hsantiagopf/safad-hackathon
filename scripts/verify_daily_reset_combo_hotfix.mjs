import assert from 'node:assert/strict';
import {
  getTodayDateKey,
  getDayDistanceToToday,
  sanitizeRewardsState,
  calculateSessionReward,
  getComboMultiplier,
  getInitialRewardsState,
  createPomodoroBackupPayload,
  validateAndSanitizePomodoroBackup,
} from '../src/utils/pomodoro.js';

console.log('🧪 Iniciando Verificación Exhaustiva: Hotfix Reinicio 24h, Combo Flow y Racha Diaria...\n');

// =========================================================================
// TEST 1: getDayDistanceToToday - Cálculo exacto de distancias de calendario
// =========================================================================
{
  console.log('Test 1: getDayDistanceToToday clasifica correctamente las fechas');
  const now = new Date(2026, 10, 1, 14, 0, 0); // 1 Nov 2026

  assert.strictEqual(getDayDistanceToToday('2026-11-01', now), 'today', 'Mismo día debe ser "today"');
  assert.strictEqual(getDayDistanceToToday('2026-10-31', now), 'yesterday', 'Día anterior debe ser "yesterday"');
  assert.strictEqual(getDayDistanceToToday('2026-10-30', now), 'older', 'Anteayer debe ser "older"');
  assert.strictEqual(getDayDistanceToToday('2026-10-01', now), 'older', 'Hace un mes debe ser "older"');
  assert.strictEqual(getDayDistanceToToday(null, now), 'older', 'null debe ser "older"');
  assert.strictEqual(getDayDistanceToToday('', now), 'older', 'string vacío debe ser "older"');
  assert.strictEqual(getDayDistanceToToday('invalid-date', now), 'older', 'fecha inválida debe ser "older"');
  console.log('  ✓ getDayDistanceToToday validado con precisión de calendario.');
}

// =========================================================================
// TEST 2: sanitizeRewardsState - Mismo día (Hoy)
// =========================================================================
{
  console.log('\nTest 2: sanitizeRewardsState en el mismo día preserva contadores y sanea combos inflados');
  const now = new Date(2026, 10, 1, 15, 30, 0);

  const raw = {
    ...getInitialRewardsState(),
    totalBlocksCompleted: 5,
    lastStudyDate: '2026-11-01',
    todayMinutes: 125,
    todayBlocks: 3,
    maxComboToday: 3,
    currentCombo: 8, // Combo inflado anormalmente arrastrado de días viejos
    dailyStreak: 2,
    claimedDailyQuests: ['daily_blocks_2'],
  };

  const sanitized = sanitizeRewardsState(raw, now);

  assert.strictEqual(sanitized.todayMinutes, 125, 'todayMinutes debe mantenerse en el mismo día');
  assert.strictEqual(sanitized.todayBlocks, 3, 'todayBlocks debe mantenerse en el mismo día');
  assert.strictEqual(sanitized.maxComboToday, 3, 'maxComboToday debe mantenerse');
  assert.deepStrictEqual(sanitized.claimedDailyQuests, ['daily_blocks_2'], 'Misiones reclamadas hoy deben conservarse');
  assert.strictEqual(sanitized.currentCombo, 3, 'currentCombo debe sanearse y topar con todayBlocks (no puede ser 8 con 3 bloques hoy)');
  assert.strictEqual(sanitized.dailyStreak, 2, 'dailyStreak se conserva');
  console.log('  ✓ Mismo día verificado con saneamiento de combo inflado.');
}

// =========================================================================
// TEST 3: sanitizeRewardsState - Día consecutivo (Ayer)
// =========================================================================
{
  console.log('\nTest 3: sanitizeRewardsState en día consecutivo (Ayer -> Hoy): reinicia 24h pero conserva racha');
  const now = new Date(2026, 10, 2, 8, 0, 0); // 2 Nov 2026 (hoy), último estudio fue 1 Nov (ayer)

  const raw = {
    ...getInitialRewardsState(),
    totalBlocksCompleted: 8,
    lastStudyDate: '2026-11-01',
    todayMinutes: 135,
    todayBlocks: 8,
    maxComboToday: 8,
    currentCombo: 8, // Combo que quedó al final del día anterior
    dailyStreak: 1,
    claimedDailyQuests: ['daily_blocks_2', 'daily_minutes_60'],
  };

  const sanitized = sanitizeRewardsState(raw, now);

  assert.strictEqual(sanitized.todayMinutes, 0, 'todayMinutes debe reiniciarse a 0 para el nuevo día');
  assert.strictEqual(sanitized.todayBlocks, 0, 'todayBlocks debe reiniciarse a 0 para el nuevo día');
  assert.strictEqual(sanitized.maxComboToday, 0, 'maxComboToday debe reiniciarse a 0');
  assert.deepStrictEqual(sanitized.claimedDailyQuests, [], 'claimedDailyQuests debe reiniciarse para el nuevo día');
  assert.strictEqual(sanitized.currentCombo, 0, 'currentCombo DEBE reiniciarse a 0 para el nuevo día (1.0x base)');
  assert.strictEqual(sanitized.dailyStreak, 1, 'dailyStreak debe preservarse viva (estudió ayer)');
  console.log('  ✓ Reinicio de 24h para nuevo día verificado: meta y combo en 0, racha activa.');
}

// =========================================================================
// TEST 4: sanitizeRewardsState - Día perdido (Anteayer o más antiguo)
// =========================================================================
{
  console.log('\nTest 4: sanitizeRewardsState cuando se pierde un día (Racha rota)');
  const now = new Date(2026, 10, 5, 10, 0, 0); // 5 Nov 2026, último estudio fue 1 Nov (hace 4 días)

  const raw = {
    ...getInitialRewardsState(),
    totalBlocksCompleted: 15,
    lastStudyDate: '2026-11-01',
    todayMinutes: 200,
    todayBlocks: 6,
    currentCombo: 5,
    dailyStreak: 7, // Tenía racha de 7 días pero no estudió durante 4 días
    claimedDailyQuests: ['daily_blocks_2'],
  };

  const sanitized = sanitizeRewardsState(raw, now);

  assert.strictEqual(sanitized.todayMinutes, 0, 'todayMinutes en 0');
  assert.strictEqual(sanitized.todayBlocks, 0, 'todayBlocks en 0');
  assert.strictEqual(sanitized.currentCombo, 0, 'currentCombo en 0');
  assert.strictEqual(sanitized.dailyStreak, 0, 'dailyStreak DEBE romperse a 0 porque no estudió ayer');
  console.log('  ✓ Racha rota a 0 tras perder días verificada.');
}

// =========================================================================
// TEST 5: Escalamiento del Multiplicador y Balance Económico Día a Día
// =========================================================================
{
  console.log('\nTest 5: Balance económico y progresión diaria del Combo Flow (de 1.0x a 1.25x, economía v2)');
  
  // Día 1: Bloque 1
  const b1 = calculateSessionReward({ focusMinutes: 25, comboCount: 0 });
  assert.strictEqual(b1.newComboCount, 1, 'Primer bloque del día da combo 1');
  assert.strictEqual(b1.comboMultiplierLabel, '1.0x', 'Primer bloque debe tener multiplicador 1.0x Base');

  // Bloque 2 en el mismo día
  const b2 = calculateSessionReward({ focusMinutes: 25, comboCount: 1 });
  assert.strictEqual(b2.newComboCount, 2, 'Segundo bloque da combo 2');
  assert.strictEqual(b2.comboMultiplierLabel, '1.05x', 'Segundo bloque debe tener multiplicador 1.05x (economía v2)');

  // Bloque 3
  const b3 = calculateSessionReward({ focusMinutes: 25, comboCount: 2 });
  assert.strictEqual(b3.newComboCount, 3);
  assert.strictEqual(b3.comboMultiplierLabel, '1.1x');

  // Bloque 4
  const b4 = calculateSessionReward({ focusMinutes: 25, comboCount: 3 });
  assert.strictEqual(b4.newComboCount, 4);
  assert.strictEqual(b4.comboMultiplierLabel, '1.15x');

  // Bloque 5
  const b5 = calculateSessionReward({ focusMinutes: 25, comboCount: 4 });
  assert.strictEqual(b5.newComboCount, 5);
  assert.strictEqual(b5.comboMultiplierLabel, '1.2x');

  // Bloque 6+
  const b6 = calculateSessionReward({ focusMinutes: 25, comboCount: 5 });
  assert.strictEqual(b6.newComboCount, 6);
  assert.strictEqual(b6.comboMultiplierLabel, '1.25x MAX');

  // AHORA: Simular que llega la medianoche y amanece el Día 2
  // En Día 2, comboCount arranca en 0 (NUNCA en 5 ni 6)
  const d2_b1 = calculateSessionReward({ focusMinutes: 25, comboCount: 0 });
  assert.strictEqual(d2_b1.newComboCount, 1, 'En Día 2, primer bloque arranca de nuevo en combo 1');
  assert.strictEqual(d2_b1.comboMultiplierLabel, '1.0x', 'En Día 2, multiplicador vuelve a 1.0x Base');
  
  console.log('  ✓ Progresión diaria del Combo Flow y retorno a 1.0x en nuevo día certificados.');
}

// =========================================================================
// TEST 6: Simulación del caso exacto reportado por el usuario en la foto
// =========================================================================
{
  console.log('\nTest 6: Saneamiento del caso reportado en el screenshot');
  // En el screenshot del usuario:
  // - 8 bloques totales
  // - 2554 cristales
  // - 5085 XP
  // - Combo Flow: 8 bloques (2.75x MAX atascado)
  // - Racha diaria: 1
  // - Hoy / Meta: 135 / 180m
  const userScreenshotState = {
    ...getInitialRewardsState(),
    xp: 5085,
    coins: 2554,
    totalBlocksCompleted: 8,
    totalMinutesStudied: 135,
    currentCombo: 8, // atascado
    dailyStreak: 1,
    todayMinutes: 135,
    todayBlocks: 8,
    lastStudyDate: '2026-11-01',
  };

  // 1. Si el usuario abre la app en el día siguiente (2 Nov 2026):
  const nextDay = new Date(2026, 10, 2, 9, 0, 0);
  const nextDayCleaned = sanitizeRewardsState(userScreenshotState, nextDay);

  assert.strictEqual(nextDayCleaned.todayMinutes, 0, 'La meta de hoy vuelve a 0/180m');
  assert.strictEqual(nextDayCleaned.todayBlocks, 0, 'Los bloques de hoy vuelven a 0');
  assert.strictEqual(nextDayCleaned.currentCombo, 0, 'El combo vuelve a 0x (1.0x)');
  assert.strictEqual(nextDayCleaned.dailyStreak, 1, 'La racha de 1 se conserva lista para el día 2');
  assert.strictEqual(nextDayCleaned.coins, 2554, 'Los cristales legítimos se preservan');
  assert.strictEqual(nextDayCleaned.xp, 5085, 'El XP legítimo se preserva');

  // 2. Al completar el primer bloque de 25m en Día 2:
  const firstBlockD2 = calculateSessionReward({
    focusMinutes: 25,
    comboCount: nextDayCleaned.currentCombo, // 0
  });

  assert.strictEqual(firstBlockD2.comboMultiplierLabel, '1.0x', 'El primer bloque recibe 1.0x en lugar del combo arrastrado del día anterior');
  assert.strictEqual(firstBlockD2.newComboCount, 1, 'Nuevo combo es 1x');

  console.log('  ✓ Caso del usuario completamente mitigado y certificado.');
}

// =========================================================================
// TEST 7: validateAndSanitizePomodoroBackup integra sanitizeRewardsState
// =========================================================================
{
  console.log('\nTest 7: validateAndSanitizePomodoroBackup sanea estados antiguos restaurados');
  const oldRewards = {
    ...getInitialRewardsState(),
    xp: 600,
    coins: 400,
    totalBlocksCompleted: 4,
    totalMinutesStudied: 100,
    currentCombo: 4,
    dailyStreak: 3,
    todayMinutes: 100,
    todayBlocks: 4,
    lastStudyDate: '2026-10-20', // backup de hace semanas
  };

  const payload = createPomodoroBackupPayload({
    rewards: oldRewards,
  });

  const res = validateAndSanitizePomodoroBackup(payload);
  assert.strictEqual(res.isValid, true, 'Backup legítimo debe ser válido');
  assert.strictEqual(res.sanitized.rewards.todayMinutes, 0, 'todayMinutes debe limpiarse en restauración de fecha vieja');
  assert.strictEqual(res.sanitized.rewards.currentCombo, 0, 'currentCombo debe limpiarse a 0');
  assert.strictEqual(res.sanitized.rewards.dailyStreak, 0, 'dailyStreak debe romperse a 0 tras semanas');
  assert.strictEqual(res.sanitized.rewards.coins, 400, 'coins se preservan');
  console.log('  ✓ validateAndSanitizePomodoroBackup sanitiza coherentemente.');
}

console.log('\n🎉 ¡TODOS LOS 7 TESTS DEL HOTFIX PASARON SATISFACTORIAMENTE!');
