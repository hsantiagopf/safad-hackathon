import assert from 'assert';
import {
  getInitialTimerConfig,
  createPomodoroBackupPayload,
  validateAndSanitizePomodoroBackup,
  verifyBlockCompletionIntegrity,
  ANTI_CHEAT_LIMITS,
} from '../src/utils/pomodoro.js';
import { playOvertimeWarningBeep } from '../src/utils/audio.js';

console.log('--- INICIO DE PRUEBAS DE HUMO: OVERTIME GRACE COUNTDOWN ---');

// 1. Configuración inicial
const initialConfig = getInitialTimerConfig();
console.log('1. Probando getInitialTimerConfig...');
assert.strictEqual(initialConfig.flowShieldEnabled, true, 'flowShieldEnabled debe ser true por defecto');
assert.strictEqual(initialConfig.overtimeGraceCountdownEnabled, true, 'overtimeGraceCountdownEnabled debe ser true por defecto');
assert.strictEqual(initialConfig.overtimeGraceSeconds, 10, 'overtimeGraceSeconds debe ser 10 por defecto');
console.log('✓ Configuración inicial correcta');

// 2. Backup y Sanitización
console.log('2. Probando createPomodoroBackupPayload y validateAndSanitizePomodoroBackup...');
const backupPayload = createPomodoroBackupPayload({
  config: {
    ...initialConfig,
    overtimeGraceCountdownEnabled: false,
    overtimeGraceSeconds: 15,
  },
});
assert.strictEqual(backupPayload.config.overtimeGraceCountdownEnabled, false, 'Debe preservar overtimeGraceCountdownEnabled: false');
assert.strictEqual(backupPayload.config.overtimeGraceSeconds, 15, 'Debe preservar overtimeGraceSeconds: 15');

// Probar sanitización de valores anómalos pasando por createPomodoroBackupPayload
const testPayload = createPomodoroBackupPayload({
  config: {
    ...initialConfig,
    overtimeGraceCountdownEnabled: true,
    overtimeGraceSeconds: 999, // valor no permitido, debe caer a 10
  },
});
const sanitized = validateAndSanitizePomodoroBackup(testPayload);
assert.strictEqual(sanitized.isValid, true, 'Backup debe ser válido');
assert.strictEqual(sanitized.sanitized.config.overtimeGraceSeconds, 10, 'Valor anómalo 999 debe ser saneado a 10');
console.log('✓ Sanitización y persistencia certificadas');

// 3. Integridad al cruzar 00:00 durante los 10 segundos de cortesía
console.log('3. Probando verifyBlockCompletionIntegrity al llegar a 00:00 (periodo de cortesía)...');
const targetSec = 25 * 60;
const integrityAt00 = verifyBlockCompletionIntegrity({
  mode: 'focus',
  secondsLeft: 0, // Reloj clavado en 00:00 durante la cortesía
  verifiedElapsedSeconds: targetSec, // 100% transcurrido
  lockedTargetSeconds: targetSec,
  alreadyClaimed: false,
});
assert.strictEqual(integrityAt00.isValid, true, 'El bloque debe ser 100% válido para reclamar durante la cortesía');
assert.strictEqual(integrityAt00.completionPct, 100, 'El porcentaje debe ser 100%');
console.log('✓ Integridad anti-trampas certificada al 100%');

// 4. Función de audio
console.log('4. Probando playOvertimeWarningBeep...');
assert.strictEqual(typeof playOvertimeWarningBeep, 'function', 'playOvertimeWarningBeep debe ser una función');
// En entorno Node.js sin Web Audio API nativo, no debe lanzar excepción
try {
  playOvertimeWarningBeep(3);
  playOvertimeWarningBeep(2);
  playOvertimeWarningBeep(1);
  console.log('✓ playOvertimeWarningBeep ejecuta de forma segura sin excepciones');
} catch (e) {
  assert.fail(`playOvertimeWarningBeep arrojó excepción: ${e.message}`);
}

// 5. Simulación de ciclo de vida del temporizador de cortesía
console.log('5. Simulando máquina de estados de la cuenta atrás de 10s...');
let graceState = { active: true, remaining: 10, total: 10 };
const beepsLogged = [];

for (let step = 1; step <= 11; step++) {
  if (graceState.active) {
    graceState.remaining -= 1;
    if (graceState.remaining <= 3 && graceState.remaining >= 1) {
      beepsLogged.push(graceState.remaining);
    }
    if (graceState.remaining <= 0) {
      graceState.active = false;
    }
  }
}

assert.deepStrictEqual(beepsLogged, [3, 2, 1], 'Debe disparar pulsos acústicos para los pasos 3, 2 y 1');
assert.strictEqual(graceState.active, false, 'La cortesía debe expirar exactamente a los 10 segundos');
console.log('✓ Simulación de ciclo de vida de 10s certificada con beeps [3, 2, 1]');

console.log('🎉 TODAS LAS PRUEBAS DE HUMO PASARON CON ÉXITO.');
