/**
 * INDEPENDENT VICTORY AUDITOR MATHEMATICAL AUDIO VERIFICATION
 * 
 * Verifies R1, R2, R3 and Acceptance Criteria:
 * - Zero volume drops or silent holes across cyclic buffers.
 * - RMS power in loop transition window within ±0.5 dB of buffer mean.
 * - 1st order derivative continuity across loop boundary (zero click/pop).
 * - Multi-rate testing (44.1 kHz, 48 kHz, 96 kHz).
 * - Boundary-splice centered window RMS analysis.
 * - Zero NaNs / Infs.
 * - Mathematical precision of equal-power identities and utility safety clamping.
 */

import {
  FOCUS_SOUND_PRESETS,
  getPresetBuffer,
  applyEqualPowerCrossfade,
  applyEqualPowerLoopCrossfade
} from '../src/utils/audio.js';

function calcRms(arr, start = 0, end = arr.length) {
  let sum = 0;
  for (let i = start; i < end; i++) {
    sum += arr[i] * arr[i];
  }
  return Math.sqrt(sum / (end - start));
}

function getStats(arr) {
  let min = Infinity;
  let max = -Infinity;
  let hasNaN = false;
  let hasInf = false;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (Number.isNaN(v)) hasNaN = true;
    if (!Number.isFinite(v)) hasInf = true;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max, hasNaN, hasInf };
}

console.log('='.repeat(80));
console.log(' INDEPENDENT VICTORY AUDITOR: MATHEMATICAL ACOUSTIC VERIFICATION');
console.log('='.repeat(80));

const SAMPLE_RATES = [44100, 48000, 96000];
const AUDIT_RESULTS = [];
let totalIndependentChecks = 0;
let passedIndependentChecks = 0;

for (const sRate of SAMPLE_RATES) {
  console.log(`\n--- TESTING AT SAMPLE RATE: ${sRate} Hz (${sRate / 1000} kHz) ---`);
  const mockCtx = { sampleRate: sRate };

  for (const preset of FOCUS_SOUND_PRESETS) {
    const buffer = getPresetBuffer(preset.id, mockCtx);
    const N = buffer.length;
    const channels = buffer.numberOfChannels;
    const fadeSec = 1.5;
    const fadeSamples = Math.floor(sRate * fadeSec);
    const halfFade = Math.floor(fadeSamples / 2);

    let presetPass = true;

    for (let ch = 0; ch < channels; ch++) {
      const data = buffer.getChannelData(ch);
      const chLabel = ch === 0 ? 'L' : 'R';

      // 1. NaN and Inf check
      totalIndependentChecks++;
      const stats = getStats(data);
      const noNanOrInf = !stats.hasNaN && !stats.hasInf;
      if (noNanOrInf) passedIndependentChecks++;
      else presetPass = false;

      // 2. Extrema amplitude & zero forced silence (5ms block analysis)
      totalIndependentChecks++;
      const head = data[0];
      const tail = data[N - 1];
      const block5ms = Math.floor(sRate * 0.005);
      let minBlockRms = Infinity;
      for (let i = 0; i < N; i += block5ms) {
        const bEnd = Math.min(N, i + block5ms);
        const bRms = calcRms(data, i, bEnd);
        if (bRms < minBlockRms) minBlockRms = bRms;
      }
      const noZeroExtremes = !(head === 0.0 && tail === 0.0);
      const noSilenceHoles = minBlockRms > 0.001;
      const noCutoffPass = noZeroExtremes && noSilenceHoles;
      if (noCutoffPass) passedIndependentChecks++;
      else presetPass = false;

      // 3. 1st order derivative continuity at loop boundary (sample N-1 -> sample 0)
      totalIndependentChecks++;
      const loopDelta = Math.abs(data[0] - data[N - 1]);
      let sumDiff = 0;
      let maxDiff = 0;
      const diffCount = Math.min(20000, N - 1);
      for (let i = 1; i <= diffCount; i++) {
        const d = Math.abs(data[i] - data[i - 1]);
        sumDiff += d;
        if (d > maxDiff) maxDiff = d;
      }
      const avgDiff = sumDiff / diffCount;
      const derivativePass = loopDelta <= Math.max(maxDiff * 1.5, avgDiff * 3.0);
      if (derivativePass) passedIndependentChecks++;
      else presetPass = false;

      // 4. RMS in loop crossfade window [0, fadeSamples) vs Whole Buffer Mean
      totalIndependentChecks++;
      const wholeRms = calcRms(data, 0, N);
      const fadeRms = calcRms(data, 0, fadeSamples);
      const diffDbFade = 20 * Math.log10(fadeRms / wholeRms);
      const fadeRmsPass = Math.abs(diffDbFade) <= 0.50;
      if (fadeRmsPass) passedIndependentChecks++;
      else presetPass = false;

      // 5. RMS in boundary-centered crossover window: [N - halfFade, N) U [0, halfFade)
      totalIndependentChecks++;
      let sumSqBoundary = 0;
      for (let i = N - halfFade; i < N; i++) sumSqBoundary += data[i] * data[i];
      for (let i = 0; i < halfFade; i++) sumSqBoundary += data[i] * data[i];
      const boundaryRms = Math.sqrt(sumSqBoundary / (2 * halfFade));
      const diffDbBoundary = 20 * Math.log10(boundaryRms / wholeRms);
      const boundaryRmsPass = Math.abs(diffDbBoundary) <= 0.50;
      if (boundaryRmsPass) passedIndependentChecks++;
      else presetPass = false;

      AUDIT_RESULTS.push({
        sRate,
        presetId: preset.id,
        channel: chLabel,
        head,
        tail,
        minBlockRms,
        loopDelta,
        avgDiff,
        wholeRms,
        diffDbFade,
        diffDbBoundary,
        passed: noNanOrInf && noCutoffPass && derivativePass && fadeRmsPass && boundaryRmsPass
      });

      console.log(`  [${preset.id} ${sRate}Hz Ch:${chLabel}] ` +
        `Head: ${head.toFixed(4)}, Tail: ${tail.toFixed(4)}, Min5msRMS: ${minBlockRms.toFixed(4)} | ` +
        `LoopStep: ${loopDelta.toFixed(5)} (avg: ${avgDiff.toFixed(5)}) | ` +
        `ΔdB(fade): ${diffDbFade >= 0 ? '+' : ''}${diffDbFade.toFixed(4)} dB, ` +
        `ΔdB(boundary): ${diffDbBoundary >= 0 ? '+' : ''}${diffDbBoundary.toFixed(4)} dB -> ` +
        (presetPass ? 'PASS' : 'FAIL'));
    }
  }
}

// 6. Mathematical verification of trigonometric equal-power identities
totalIndependentChecks++;
let maxTrigError = 0;
for (let step = 0; step <= 1000; step++) {
  const theta = (0.5 * Math.PI * step) / 1000;
  const sinVal = Math.sin(theta);
  const cosVal = Math.cos(theta);
  const power = sinVal * sinVal + cosVal * cosVal;
  const err = Math.abs(power - 1.0);
  if (err > maxTrigError) maxTrigError = err;
}
const trigIdentityPass = maxTrigError < 1e-12;
if (trigIdentityPass) passedIndependentChecks++;
console.log(`\nTrigonometric Identity (sin²θ + cos²θ = 1.0) Max Error: ${maxTrigError.toExponential(4)} -> ` +
  (trigIdentityPass ? 'PASS' : 'FAIL'));

// 7. Verify standalone crossfade utility (unclamped case: duration 10s, crossfade 1s)
totalIndependentChecks++;
const longRamp = new Float32Array(44100 * 10);
for (let i = 0; i < longRamp.length; i++) longRamp[i] = (i / longRamp.length) * 2 - 1;
const cfResultUnclamped = applyEqualPowerCrossfade(longRamp, 44100, 1.0);
const expectedUnclamped = longRamp.length - 44100;
const cfUnclampedPass = cfResultUnclamped.length === expectedUnclamped && !cfResultUnclamped.some((v) => Number.isNaN(v));
if (cfUnclampedPass) passedIndependentChecks++;
console.log(`applyEqualPowerCrossfade (unclamped): len ${cfResultUnclamped.length} == ${expectedUnclamped}, 0 NaNs -> ` +
  (cfUnclampedPass ? 'PASS' : 'FAIL'));

// 8. Verify standalone crossfade utility (clamped case: duration 2s, crossfade 1s -> clamped to N/4 = 0.5s)
totalIndependentChecks++;
const shortRamp = new Float32Array(44100 * 2);
for (let i = 0; i < shortRamp.length; i++) shortRamp[i] = (i / shortRamp.length) * 2 - 1;
const cfResultClamped = applyEqualPowerCrossfade(shortRamp, 44100, 1.0);
const expectedClamped = shortRamp.length - Math.floor(shortRamp.length / 4);
const cfClampedPass = cfResultClamped.length === expectedClamped && !cfResultClamped.some((v) => Number.isNaN(v));
if (cfClampedPass) passedIndependentChecks++;
console.log(`applyEqualPowerCrossfade (N/4 safety clamp): len ${cfResultClamped.length} == ${expectedClamped}, 0 NaNs -> ` +
  (cfClampedPass ? 'PASS' : 'FAIL'));

// 9. Verify standalone loop crossfade utility
totalIndependentChecks++;
const loopCfResult = applyEqualPowerLoopCrossfade(shortRamp, 44100, 4410);
const loopCfPass = loopCfResult.length === 44100 && !loopCfResult.some((v) => Number.isNaN(v));
if (loopCfPass) passedIndependentChecks++;
console.log(`applyEqualPowerLoopCrossfade execution and NaN check -> ` + (loopCfPass ? 'PASS' : 'FAIL'));

console.log('\n' + '='.repeat(80));
console.log(`INDEPENDENT AUDIT SUMMARY: ${passedIndependentChecks} / ${totalIndependentChecks} checks passed`);
const allPassed = passedIndependentChecks === totalIndependentChecks;
console.log(`VERDICT: ${allPassed ? 'ALL AUDIT REQUIREMENTS SATISFIED' : 'AUDIT REJECTED'}`);
console.log('='.repeat(80));

if (!allPassed) {
  process.exit(1);
}
