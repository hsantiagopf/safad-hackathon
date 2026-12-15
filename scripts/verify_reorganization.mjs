import assert from 'node:assert/strict';
import {emptyAcademic} from '../src/domain/academic.js';
import {recommendActivity} from '../src/domain/recommendation.js';
import {setMastery,credit,feedback} from '../src/domain/flow.js';
import {applyPartialSession,applyFocusBlockCompletion,countsAsBlock,getInitialRewardsState} from '../src/utils/pomodoro.js';
import {applySessionToDailyStats} from '../src/storage/repos/historyRepo.js';
import {summarizeProgress,masteryCoverage} from '../src/domain/progressStats.js';
import {fingerprint,shouldAnalyze,validateAiResponse} from '../src/domain/aiAnalysis.js';
import {dayKey,plusDays} from '../src/domain/agenda.js';

const now = new Date(2026, 11, 14, 10);
const exam = (id, subjectId, days, units) => ({ id, subjectId, subject: subjectId, title: 'Parcial', targetDate: new Date(now.getTime() + days * 86400000).toISOString(), units, signals: [] });

// --- Fase 3: ejemplo del plan (domina Cálculo con parcial mañana; Física en 3 días sin evaluar)
let a = emptyAcademic();
a.subjects = [
  { id: 'cal', name: 'Cálculo', units: [{ id: 'u1', label: 'Derivadas', status: 'pending', mastery: 'lo-domino' }] },
  { id: 'fis', name: 'Física', units: [{ id: 'u2', label: 'Leyes de Newton', status: 'pending' }] },
];
a.links = [{ exam: 'e1', subject: 'cal', map: [{ local: 'l1', unit: 'u1' }] }, { exam: 'e2', subject: 'fis', map: [{ local: 'l2', unit: 'u2' }] }];
const exams = [exam('e1', 'cal', 1, [{ id: 'l1', label: 'Derivadas' }]), exam('e2', 'fis', 3, [{ id: 'l2', label: 'Leyes de Newton' }])];
const rec = recommendActivity({ academic: a, exams, now });
assert.equal(rec.activity.subjectId, 'fis', 'recomienda Física aunque Cálculo es mañana');
assert.ok(rec.reason.includes('Física'));
assert.equal(recommendActivity({ academic: a, exams, now }).activity.unitId, rec.activity.unitId, 'determinista');

// Sin evaluar sigue disponible; prerrequisito manda sobre dependiente; ciclo no bloquea
let b = structuredClone(a);
b.subjects[1].units = [
  { id: 'u3', label: 'Energía', status: 'pending', after: ['u2'] },
  { id: 'u2', label: 'Leyes de Newton', status: 'pending' },
];
const recB = recommendActivity({ academic: b, exams, now });
assert.equal(recB.activity.unitId, 'u2', 'prerrequisito antes que dependiente');
assert.ok(recB.alternatives.some((x) => x.unitId === 'u3'));

// Valoración separada de cobertura: setMastery no marca covered
const m = setMastery(b, 'u2', 'tengo-dudas');
assert.equal(m.subjects[1].units.find((u) => u.id === 'u2').mastery, 'tengo-dudas');
assert.notEqual(m.subjects[1].units.find((u) => u.id === 'u2').status, 'covered');

// --- Fase 2: parcial 18/25, libre completa, completa con tema
let rw = getInitialRewardsState();
const partial = applyPartialSession(rw, { seconds: 18 * 60, attemptId: 'att-1', now });
assert.equal(partial.sessionEntry.minutes, 18);
assert.equal(partial.next.totalBlocksCompleted, 0);
assert.equal(partial.next.xp, 0); assert.equal(partial.next.coins, 0);
assert.equal(applyPartialSession(partial.next, { seconds: 18 * 60, attemptId: 'att-1', now }).sessionEntry, null, 'sin duplicar');
const free = applyFocusBlockCompletion(rw, { focusMinutes: 25, attemptId: 'att-2', now: new Date(now.getTime() + 3600000), randomRoll: 0.5 });
assert.equal(free.next.totalBlocksCompleted, 1); assert.equal(countsAsBlock(free.sessionEntry), true);
assert.deepEqual(
  applySessionToDailyStats(null, { dayKey: '2026-12-14', minutes: 18, completed: false, xpEarned: 0, coinsEarned: 0, combo: 0 }),
  { day: '2026-12-14', minutes: 18, blocks: 0, maxCombo: 0, xp: 0, coins: 0 });
assert.equal(applySessionToDailyStats(null, { dayKey: '2026-12-14', minutes: 25 }).blocks, 1, 'legado sin completed cuenta como bloque');

// credit + feedback al cierre: la valoración actualiza dominio
let ac = emptyAcademic();
ac.subjects = [{ id: 's1', name: 'Cálculo', units: [{ id: 'u1', label: 'Integrales', status: 'pending', minutes: 25 }] }];
ac = credit(ac, { unitId: 'u1', subjectId: 's1', blockId: 'b1', seconds: 18 * 60, time: now.getTime(), label: 'Integrales' });
ac = credit(ac, { unitId: 'u1', subjectId: 's1', blockId: 'b1', seconds: 18 * 60, time: now.getTime(), label: 'Integrales' });
assert.equal(ac.credits.length, 1, 'un solo crédito por intento');
ac = feedback(ac, 'b1', 'lo-domino');
assert.equal(ac.subjects[0].units[0].mastery, 'lo-domino');
assert.equal(ac.subjects[0].units[0].status, 'covered');

// --- Fase 4: 12 de 30 evaluados no es 40% dominado; libre separado; comparación solo con ambos periodos
const units30 = Array.from({ length: 30 }, (_, i) => ({ id: 't' + i, label: 'Tema ' + i, status: i < 8 ? 'covered' : 'pending', mastery: i < 8 ? 'lo-domino' : i < 12 ? 'tengo-dudas' : null }));
const cov = masteryCoverage({ subjects: [{ id: 's', name: 'X', units: units30 }] })[0];
assert.deepEqual([cov.evaluated, cov.mastered, cov.covered, cov.total], [12, 8, 8, 30]);
const rows = [
  { timestamp: now.toISOString(), minutes: 25, completed: true, objective: { subjectId: 's' } },
  { timestamp: plusDays(now, -8).toISOString(), minutes: 18, completed: false, objective: { subjectId: 's' } },
  { timestamp: plusDays(now, -1).toISOString(), minutes: 10, completed: true },
];
const sum = summarizeProgress(rows, { now });
assert.equal(sum.totalMinutes, 53); assert.equal(sum.completedBlocks, 2); assert.equal(sum.freeMinutes, 10);
assert.equal(sum.showComparison, true);
assert.equal(dayKey(now), sum.current.to);
const onlyNow = summarizeProgress([rows[0]], { now });
assert.equal(onlyNow.showComparison, false, 'sin registros en ambos periodos no hay comparativa');

// --- Fase 5: huella estable, caché y validación
assert.equal(fingerprint('habits', { a: 1, b: [2] }), fingerprint('habits', { b: [2], a: 1 }));
assert.notEqual(fingerprint('habits', { a: 1 }), fingerprint('organization', { a: 1 }));
assert.equal(shouldAnalyze({ type: 'habits', fp: 'x', cachedFingerprint: 'x' }).run, false);
assert.equal(shouldAnalyze({ type: 'habits', fp: 'y', cachedFingerprint: 'x', newSessions: 2 }).run, false);
assert.equal(shouldAnalyze({ type: 'habits', fp: 'y', cachedFingerprint: 'x', newSessions: 6 }).run, true);
assert.equal(validateAiResponse('conflicts', { unitId: 'inventado', reason: 'ok' }, { unitIds: new Set(['u1']) }), null);
assert.deepEqual(validateAiResponse('conflicts', { unitId: 'u1', reason: 'más próximo' }, { unitIds: new Set(['u1']) }), { unitId: 'u1', reason: 'más próximo' });

console.log('OK reorganización: recomendador, parciales, dominio, progreso e IA');
