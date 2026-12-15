/**
 * Auditoría Automatizada de Transición de Bucle Acústico (Web Audio API)
 * Certificación matemática de potencia acústica, continuidad de derivada y cero silencios
 * para los 8 paisajes sonoros de concentración en múltiples frecuencias de muestreo (44.1, 48 y 96 kHz).
 */

import { 
  FOCUS_SOUND_PRESETS, 
  getPresetBuffer, 
  applyEqualPowerCrossfade, 
  applyEqualPowerLoopCrossfade 
} from '../src/utils/audio.js';

const SAMPLE_RATES_TO_AUDIT = [44100, 48000, 96000];
const CROSSFADE_SEC = 1.5;
const MAX_ALLOWED_DB_DIFF = 0.50; // Requisito: variación inferior a ±0.5 dB

function calcRMS(data, start, end) {
  let sumSq = 0;
  for (let i = start; i < end; i++) {
    sumSq += data[i] * data[i];
  }
  return Math.sqrt(sumSq / (end - start));
}

console.log('='.repeat(78));
console.log(' AUDITORÍA MATEMÁTICA DE POTENCIA Y CONTINUIDAD DE BUCLE (8 PISTAS)');
console.log(' Criterio: Solapamiento circular de potencia constante (sin² + cos² = 1)');
console.log(` Frecuencias de muestreo: ${SAMPLE_RATES_TO_AUDIT.map((r) => `${r / 1000} kHz`).join(', ')}`);
console.log('='.repeat(78));

let totalChecks = 0;
let passedChecks = 0;
const resultsSummary = [];

for (const sampleRate of SAMPLE_RATES_TO_AUDIT) {
  console.log(`\n\x1b[1m\x1b[35m>>> FRECUENCIA DE MUESTREO: ${sampleRate} Hz (${sampleRate / 1000} kHz) <<<\x1b[0m\n`);
  const mockCtx = { sampleRate };

  for (const preset of FOCUS_SOUND_PRESETS) {
    const buffer = getPresetBuffer(preset.id, mockCtx);
    const N = buffer.length;
    const sRate = buffer.sampleRate || sampleRate;
    const durationSec = N / sRate;
    const M = Math.floor(sRate * CROSSFADE_SEC);

    console.log(`\x1b[1m\x1b[36m[Pista ${preset.id} @ ${sRate}Hz]\x1b[0m ${preset.name} (${durationSec}s, ${N} muestras)`);

    let presetPassed = true;
    const channelResults = [];

    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const data = buffer.getChannelData(ch);
      const chName = ch === 0 ? 'Canal L' : 'Canal R';

      // 1. Cero Caídas a 0.0 o atenuación forzada en los extremos
      totalChecks++;
      const headSample = data[0];
      const tailSample = data[N - 1];
      const hasZeroExtremes = headSample === 0.0 && tailSample === 0.0;
      
      // Comprobar si hay ventanas de silencio artificial (< 1e-6)
      let minBlockRMS = Infinity;
      const blockSize = Math.floor(sRate * 0.01); // Bloques de 10ms
      for (let i = 0; i < N; i += blockSize) {
        const bEnd = Math.min(N, i + blockSize);
        const bRMS = calcRMS(data, i, bEnd);
        if (bRMS < minBlockRMS) minBlockRMS = bRMS;
      }
      const noForcedSilence = !hasZeroExtremes && minBlockRMS > 0.001;
      if (noForcedSilence) passedChecks++;
      else presetPassed = false;

      // 2. Derivada de primer orden en frontera de bucle (cero chasquidos / clics)
      totalChecks++;
      const boundaryJump = Math.abs(data[0] - data[N - 1]);
      
      // Estadísticas de derivadas adyacentes en el cuerpo
      let sumBodyDiff = 0;
      let maxBodyDiff = 0;
      const sampleCount = Math.min(10000, N - M - 2);
      for (let i = M + 1; i < M + sampleCount && i < N; i++) {
        const diff = Math.abs(data[i] - data[i - 1]);
        sumBodyDiff += diff;
        if (diff > maxBodyDiff) maxBodyDiff = diff;
      }
      const avgBodyDiff = sumBodyDiff / sampleCount;
      // La derivada en la frontera debe ser consistente con la dinámica natural del proceso
      const smoothBoundary = boundaryJump <= Math.max(maxBodyDiff * 1.5, avgBodyDiff * 3.0);
      if (smoothBoundary) passedChecks++;
      else presetPassed = false;

      // 3. Estabilidad de potencia RMS en la ventana de cruce de bucle (Delta <= ±0.5 dB)
      totalChecks++;
      const wholeRMS = calcRMS(data, 0, N);
      const transRMS = calcRMS(data, 0, M);
      const diffDb = 20 * Math.log10(transRMS / wholeRMS);
      const rmsPassed = Math.abs(diffDb) <= MAX_ALLOWED_DB_DIFF;
      if (rmsPassed) passedChecks++;
      else presetPassed = false;

      channelResults.push({
        chName,
        headSample,
        tailSample,
        noForcedSilence,
        boundaryJump,
        avgBodyDiff,
        smoothBoundary,
        wholeRMS,
        transRMS,
        diffDb,
        rmsPassed
      });

      console.log(`  ${chName}:`);
      console.log(`    - Extremos: [0]=${headSample >= 0 ? '+' : ''}${headSample.toFixed(5)}, [N-1]=${tailSample >= 0 ? '+' : ''}${tailSample.toFixed(5)} -> ${noForcedSilence ? '\x1b[32mPASS\x1b[0m (Cero caídas forzadas)' : '\x1b[31mFAIL\x1b[0m'}`);
      console.log(`    - Derivada en frontera: ${boundaryJump.toFixed(5)} (Promedio cuerpo: ${avgBodyDiff.toFixed(5)}) -> ${smoothBoundary ? '\x1b[32mPASS\x1b[0m (Continuo, sin clics)' : '\x1b[31mFAIL\x1b[0m'}`);
      console.log(`    - RMS Total: ${wholeRMS.toFixed(5)} | RMS Transición: ${transRMS.toFixed(5)} | Delta: ${diffDb >= 0 ? '+' : ''}${diffDb.toFixed(4)} dB -> ${rmsPassed ? '\x1b[32mPASS\x1b[0m (|Δ| <= 0.50 dB)' : '\x1b[31mFAIL\x1b[0m'}`);
    }

    resultsSummary.push({
      sampleRate,
      id: preset.id,
      name: preset.name,
      durationSec,
      passed: presetPassed,
      maxDiffDb: Math.max(...channelResults.map((c) => Math.abs(c.diffDb)))
    });

    console.log('');
  }
}

// ==============================================================================
// AUDITORÍA DE UTILIDADES MATEMÁTICAS DE FUNDIDO CIRCULAR
// ==============================================================================
console.log('\n\x1b[1m\x1b[35m>>> AUDITORÍA DE UTILIDADES DE FUNDIDO CIRCULAR (ROBUSTEZ & CERO NAN) <<<\x1b[0m\n');

// Test U1: applyEqualPowerCrossfade en búfer finito
totalChecks++;
const testSine = new Float32Array(44100 * 2);
for (let i = 0; i < testSine.length; i++) testSine[i] = Math.sin((2 * Math.PI * 440 * i) / 44100);
const crossfaded = applyEqualPowerCrossfade(testSine, 44100, 0.5);
const expectedLen = testSine.length - Math.floor(44100 * 0.5);
const u1Passed = crossfaded.length === expectedLen && !crossfaded.some((v) => Number.isNaN(v));
if (u1Passed) passedChecks++;
console.log(`  - applyEqualPowerCrossfade: longitud ${crossfaded.length} == ${expectedLen}, 0 NaNs -> ${u1Passed ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}`);

// Test U2: applyEqualPowerLoopCrossfade con cola extendida (stream continuo)
totalChecks++;
const loopLen = 44100;
const fadeLen = 8000;
const rawWithTail = new Float32Array(loopLen + fadeLen);
for (let i = 0; i < rawWithTail.length; i++) rawWithTail[i] = (i % 100) / 100;
const loopedWithTail = applyEqualPowerLoopCrossfade(rawWithTail, loopLen, fadeLen);
const u2Passed = loopedWithTail.length === loopLen && 
  !loopedWithTail.some((v) => Number.isNaN(v)) && 
  Math.abs(loopedWithTail[0] - rawWithTail[loopLen]) < 1e-4;
if (u2Passed) passedChecks++;
console.log(`  - applyEqualPowerLoopCrossfade (con cola extra): 0 NaNs, frontera continua -> ${u2Passed ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}`);

// Test U3: applyEqualPowerLoopCrossfade sin cola extendida (búfer finito, regresión anti-NaN)
totalChecks++;
const rawFinite = new Float32Array(loopLen);
for (let i = 0; i < rawFinite.length; i++) rawFinite[i] = (i % 100) / 100;
const loopedFinite = applyEqualPowerLoopCrossfade(rawFinite, loopLen, fadeLen);
const u3Passed = loopedFinite.length === loopLen && !loopedFinite.some((v) => Number.isNaN(v));
if (u3Passed) passedChecks++;
console.log(`  - applyEqualPowerLoopCrossfade (sin cola extra, anti-NaN): 0 NaNs -> ${u3Passed ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}`);

// Test U4: Resiliencia ante entradas vacías y límites
totalChecks++;
const emptyArr = new Float32Array(0);
const resEmpty = applyEqualPowerCrossfade(emptyArr, 44100, 1.0);
const resNullLoop = applyEqualPowerLoopCrossfade(null, 100, 10);
const u4Passed = resEmpty.length === 0 && resNullLoop.length === 0;
if (u4Passed) passedChecks++;
console.log(`  - Resiliencia ante entradas vacías / nulas: ejecución sin errores -> ${u4Passed ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}\n`);

console.log('='.repeat(78));
console.log(' RESUMEN EJECUTIVO DE CERTIFICACIÓN MULTI-FRECUENCIA (44.1, 48, 96 kHz)');
console.log('='.repeat(78));
console.table(resultsSummary.map((r) => ({
  'SR (Hz)': r.sampleRate,
  ID: r.id,
  Nombre: r.name,
  'Duración (s)': r.durationSec,
  'Max |Δ dB|': r.maxDiffDb.toFixed(4) + ' dB',
  Certificado: r.passed ? 'APROBADO' : 'RECHAZADO'
})));

const successRate = (passedChecks / totalChecks) * 100;
console.log(`\nVerificaciones exitosas: ${passedChecks}/${totalChecks} (${successRate.toFixed(1)}%)`);

if (passedChecks === totalChecks && resultsSummary.every((r) => r.passed)) {
  console.log('\x1b[32m✔ CERTIFICACIÓN EXITOSA: Las 8 pistas son 100% continuas sin caídas de nivel ni saltos de fase en 44.1, 48 y 96 kHz.\x1b[0m\n');
  process.exit(0);
} else {
  console.error('\x1b[31m✘ FALLO EN AUDITORÍA: Una o más pistas no cumplen las especificaciones de bucle.\x1b[0m\n');
  process.exit(1);
}
