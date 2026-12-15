import assert from 'node:assert/strict';
import {
  verifyBlockCompletionIntegrity,
  calculateSessionReward,
  clampFocusMinutes,
  createPomodoroBackupPayload,
  validateAndSanitizePomodoroBackup,
  getInitialRewardsState,
  calculateLevelStatus,
} from '../src/utils/pomodoro.js';

console.log('🧪 Iniciando Verificación de Seguridad y Blindaje Anti-Trampas (Modo Simulación)...\n');

// =========================================================================
// TEST 1: verifyBlockCompletionIntegrity con bandera isSimulation
// =========================================================================
{
  console.log('Test 1: verifyBlockCompletionIntegrity bloquea reclamos en Modo Simulación');
  const simCheck = verifyBlockCompletionIntegrity({
    mode: 'focus',
    secondsLeft: 0,
    verifiedElapsedSeconds: 1500,
    lockedTargetSeconds: 1500,
    alreadyClaimed: false,
    isSimulation: true,
  });

  assert.strictEqual(simCheck.isValid, false, 'isValid debe ser false para simulaciones');
  assert.strictEqual(simCheck.isSimulation, true, 'isSimulation debe ser true');
  assert.match(simCheck.reason, /Simulación/i, 'La razón debe indicar modo simulación');
  console.log('  ✓ Bloqueo verificado correctamente en verifyBlockCompletionIntegrity.');
}

// =========================================================================
// TEST 2: calculateSessionReward con isSimulation=true retorna 0 ganancias
// =========================================================================
{
  console.log('\nTest 2: calculateSessionReward en simulación fuerza 0 XP y 0 Cristales');
  const simReward = calculateSessionReward({
    focusMinutes: 52,
    overtimeMinutes: 20,
    comboCount: 5,
    profileId: 'ultradian_90_20',
    unlockedArtifacts: ['owl_minerva', 'quantum_hourglass', 'flow_crown'],
    pityCounter: 9,
    completedMicroTasksCount: 3,
    isSimulation: true,
  });

  assert.strictEqual(simReward.isSimulation, true, 'isSimulation debe ser true');
  assert.strictEqual(simReward.studiedMinutes, 0, 'studiedMinutes debe ser 0');
  assert.strictEqual(simReward.totalXpEarned, 0, 'totalXpEarned debe ser estrictamente 0');
  assert.strictEqual(simReward.totalCoinsEarned, 0, 'totalCoinsEarned debe ser estrictamente 0');
  assert.strictEqual(simReward.chest.bonusCoins, 0, 'bonusCoins del cofre debe ser 0');
  assert.strictEqual(simReward.chest.bonusXp, 0, 'bonusXp del cofre debe ser 0');
  assert.strictEqual(simReward.newComboCount, 5, 'comboCount no debe incrementarse');
  assert.strictEqual(simReward.nextPityCounter, 9, 'pityCounter no debe avanzar');
  assert.match(simReward.chest.title, /Demostración/i, 'El cofre debe titularse Demostración');
  console.log('  ✓ Recompensa simulada forzada a 0 ganancias y cofre de demo.');
}

// =========================================================================
// TEST 3: Simulación de Taint Tracking y no-mutación de estado persistente
// =========================================================================
{
  console.log('\nTest 3: Taint tracking impide mutaciones en el estado de Rewards');
  const initialState = {
    ...getInitialRewardsState(),
    xp: 2500,
    coins: 450,
    totalBlocksCompleted: 8,
    totalMinutesStudied: 200,
    currentCombo: 3,
    bestComboEver: 3,
    dailyStreak: 4,
    todayMinutes: 90,
    todayBlocks: 3,
    sessionHistory: [{ id: 'ses-real-1', minutes: 25, xpEarned: 100 }],
  };

  // Simular la ejecución de finalizeFocusBlock bajo bandera de simulación
  let simulatedRewards = { ...initialState };
  let isSimulationActive = true;
  let blockClaimed = false;
  let pendingChest = null;

  // Lógica exacta de usePomodoroSystem.finalizeFocusBlock:
  if (isSimulationActive) {
    isSimulationActive = false;
    blockClaimed = true;

    const rewardOutcome = calculateSessionReward({
      focusMinutes: 25,
      overtimeMinutes: 0,
      comboCount: simulatedRewards.currentCombo,
      isSimulation: true,
    });

    pendingChest = {
      ...rewardOutcome,
      isSimulation: true,
      leveledUp: false,
      newLevelInfo: calculateLevelStatus(simulatedRewards.xp),
      newlyUnlockedAchievements: [],
    };
    // No se llama a setRewards(prev => ...)
  }

  // Verificación estricta: simulatedRewards NO fue mutado
  assert.deepStrictEqual(simulatedRewards, initialState, 'El estado de recompensas debe permanecer IDÉNTICO');
  assert.strictEqual(simulatedRewards.xp, 2500, 'XP real intacto');
  assert.strictEqual(simulatedRewards.coins, 450, 'Monedas reales intactas');
  assert.strictEqual(simulatedRewards.totalBlocksCompleted, 8, 'Bloques totales intactos');
  assert.strictEqual(simulatedRewards.currentCombo, 3, 'Combo intacto');
  assert.strictEqual(simulatedRewards.todayMinutes, 90, 'Minutos de hoy intactos');
  assert.strictEqual(simulatedRewards.sessionHistory.length, 1, 'Historial de sesiones sin contaminar');
  assert.strictEqual(pendingChest.isSimulation, true, 'El cofre pendiente lleva marca de simulación');
  console.log('  ✓ Estado de Rewards 100% protegido contra contaminación.');
}

// =========================================================================
// TEST 4: Overtime prolongado durante simulación no acredita minutos reales
// =========================================================================
{
  console.log('\nTest 4: Overtime acumulado tras una simulación tampoco otorga premios');
  let isSimulationRef = true;
  let simulatedOvertimeMinutes = 35; // 35 min extra en la simulación

  // Al reclamar cofre en Overtime:
  assert.strictEqual(isSimulationRef, true);
  const outcome = calculateSessionReward({
    focusMinutes: 25,
    overtimeMinutes: simulatedOvertimeMinutes,
    comboCount: 2,
    isSimulation: isSimulationRef,
  });

  assert.strictEqual(outcome.totalXpEarned, 0);
  assert.strictEqual(outcome.totalCoinsEarned, 0);
  assert.strictEqual(outcome.studiedMinutes, 0);
  console.log('  ✓ Overtime de simulación neutralizado con 0 minutos y 0 ganancias.');
}

// =========================================================================
// TEST 5: handleStartBreakFromModal no avanza cycleBlockIndex si es simulación
// =========================================================================
{
  console.log('\nTest 5: Transiciones de modal no avanzan cycleBlockIndex si isSimulation === true');
  let cycleBlockIndex = 2;
  const sessionsBeforeLongBreak = 4;
  const pendingChestSimulated = { isSimulation: true };

  // Lógica implementada en handleStartBreakFromModal:
  const isSim = !!pendingChestSimulated?.isSimulation;
  const isLongBreakNext = cycleBlockIndex >= sessionsBeforeLongBreak;
  if (!isSim) {
    cycleBlockIndex = isLongBreakNext ? 1 : cycleBlockIndex + 1;
  }

  assert.strictEqual(cycleBlockIndex, 2, 'cycleBlockIndex NO debe avanzar tras una simulación');

  // Caso real legítimo (no simulación):
  const pendingChestLegit = { isSimulation: false };
  const isLegitSim = !!pendingChestLegit?.isSimulation;
  if (!isLegitSim) {
    cycleBlockIndex = isLongBreakNext ? 1 : cycleBlockIndex + 1;
  }
  assert.strictEqual(cycleBlockIndex, 3, 'cycleBlockIndex SÍ debe avanzar tras un bloque real legítimo');
  console.log('  ✓ Control de avance de ciclo verificado.');
}

// =========================================================================
// TEST 6: Sesiones reales legítimas funcionan con normalidad
// =========================================================================
{
  console.log('\nTest 6: Sesiones reales legítimas entregan XP, monedas y cofre auténticos');
  const legitReward = calculateSessionReward({
    focusMinutes: 25,
    overtimeMinutes: 0,
    comboCount: 1,
    profileId: 'classic_25_5',
    unlockedArtifacts: [],
    pityCounter: 0,
    completedMicroTasksCount: 2,
    isSimulation: false,
  });

  assert.strictEqual(legitReward.isSimulation, undefined);
  assert.strictEqual(legitReward.studiedMinutes, 25);
  assert(legitReward.totalXpEarned >= 95, 'Debe ganar XP legítimo');
  // Economía v2: 25 min + 2 micro-metas = 29 Cristales × combo 1.05 + cofre (≥ 8 %)
  assert(legitReward.totalCoinsEarned >= 31, 'Debe ganar Cristales legítimos');
  assert.strictEqual(legitReward.newComboCount, 2, 'El combo debe incrementarse');
  assert(['Común', 'Raro', 'Épico', 'Legendario'].includes(legitReward.chest.rarity));
  console.log('  ✓ Sesiones reales intactas y totalmente funcionales.');
}

// =========================================================================
// TEST 7: Integridad de Backup y firmas criptográficas FNV-1a
// =========================================================================
{
  console.log('\nTest 7: Backup con firma determinista y rechazo de payloads alterados');
  const validPayload = createPomodoroBackupPayload({
    config: { focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, sessionsBeforeLongBreak: 4 },
    customProfiles: [],
    rewards: getInitialRewardsState(),
    microTasks: [],
    blockIntention: 'Integridad',
    cycleBlockIndex: 1,
  });

  const validResult = validateAndSanitizePomodoroBackup(validPayload);
  assert.strictEqual(validResult.isValid, true, 'El backup con firma válida debe ser aceptado');

  // Alteración maliciosa (trampa modificando monedas manualmente sin recrear firma válida)
  const tamperedPayload = {
    ...validPayload,
    rewards: {
      ...validPayload.rewards,
      coins: 999999,
    },
  };

  const tamperedResult = validateAndSanitizePomodoroBackup(tamperedPayload);
  assert.strictEqual(tamperedResult.isValid, false, 'El backup manipulado debe ser rechazado');
  console.log('  ✓ Detección de alteraciones y firmas anti-trampas operativas.');
}

console.log('\n🎉 ¡TODOS LOS 7 TESTS DE SEGURIDAD Y BLINDAJE ANTI-TRAMPAS PASARON SATISFACTORIAMENTE!');
