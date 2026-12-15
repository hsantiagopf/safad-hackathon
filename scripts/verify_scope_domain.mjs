/**
 * Verificación en tiempo de ejecución del dominio de alcance (src/domain/scope.js).
 * Casos: (a) inicio en frío, (b) pistas informales, (c) cambios/contradicciones de última hora,
 * migración v2 -> v3 idempotente, progreso preservado (needsReview) y regla de volatilidad (>=2 señales en 36 h).
 */
import assert from 'node:assert/strict';
import {
  normalizeExam,
  normalizeExams,
  deriveScope,
  planUnits,
  addSignalToExam,
  createSignal,
  toggleUnitInExam,
  setUnitExcluded,
  setUnitManualWeight,
  addUnitToExam,
  removeUnitFromExam,
  unitProgress,
  MAX_DAILY_HOURS,
  DEFAULT_UNIT_GUESS,
} from '../src/domain/scope.js';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`✔ ${name}`);
};

const NOW = new Date('2026-11-19T12:00:00Z');
const h = (hours) => new Date(NOW.getTime() + hours * 3600 * 1000).toISOString();

const legacy = {
  id: 'e1',
  subject: 'Cálculo',
  title: 'P1',
  targetDate: h(72),
  createdAt: h(-24 * 10),
  topics: [
    { id: 't1', text: 'Integrales dobles', completed: true },
    { id: 't2', text: 'Jacobiano', completed: false },
    { id: 't3', text: 'Coordenadas esféricas', completed: false },
  ],
};

console.log('--- Constantes ---');
check('MAX_DAILY_HOURS = 4 y DEFAULT_UNIT_GUESS = 4', () => {
  assert.equal(MAX_DAILY_HOURS, 4);
  assert.equal(DEFAULT_UNIT_GUESS, 4);
});

console.log('--- Migración v2 -> v3 ---');
check('topics -> units conserva ids, labels y completado', () => {
  const v3 = normalizeExam(legacy);
  assert.equal(v3.schemaVersion, 3);
  assert.equal(v3.topics, undefined);
  assert.deepEqual(v3.units.map((u) => u.id), ['t1', 't2', 't3']);
  assert.deepEqual(v3.units.map((u) => u.status), ['covered', 'pending', 'pending']);
  assert.equal(v3.units[0].label, 'Integrales dobles');
});
check('crea exactamente 1 señal syllabus (include, medium) por parcial con temas', () => {
  const v3 = normalizeExam(legacy);
  assert.equal(v3.signals.length, 1);
  assert.equal(v3.signals[0].kind, 'syllabus');
  assert.equal(v3.signals[0].effect, 'include');
  assert.equal(v3.signals[0].reliability, 'medium');
  assert.deepEqual(v3.signals[0].unitIds, ['t1', 't2', 't3']);
});
check('idempotente: normalize(normalize(x)) ≡ normalize(x) y misma referencia', () => {
  const once = normalizeExam(legacy);
  const twice = normalizeExam(once);
  assert.equal(twice, once);
  assert.deepEqual(normalizeExam(structuredClone(legacy)), once);
});
check('parcial sin temas: 0 unidades y 0 señales', () => {
  const v3 = normalizeExam({ id: 'e0', targetDate: h(48) });
  assert.deepEqual(v3.units, []);
  assert.deepEqual(v3.signals, []);
});
check('normalizeExams tolera entradas no válidas', () => {
  assert.deepEqual(normalizeExams(null), []);
  assert.equal(normalizeExams([legacy]).length, 1);
});
check('migrado: pesos 1, sin exclusiones, sin repaso, alcance provisional', () => {
  const s = deriveScope(legacy, NOW);
  assert.ok(s.units.every((u) => u.weight === 1 && !u.excluded && !u.needsReview && !u.conflict));
  assert.equal(s.scopeState, 'provisional');
});

console.log('--- (a) Inicio en frío ---');
check('sin temario ni pistas => unknown e incierto', () => {
  const s = deriveScope({ id: 'cold', targetDate: h(100), createdAt: h(-1) }, NOW);
  assert.equal(s.scopeState, 'unknown');
  assert.ok(s.isUncertain);
  assert.equal(s.activeUnits.length, 0);
});
check('primera pista positiva => provisional', () => {
  const e = addSignalToExam({ id: 'cold', targetDate: h(100) }, { kind: 'peer', effect: 'include', lines: ['Series'], at: h(-48) });
  assert.equal(deriveScope(e, NOW).scopeState, 'provisional');
});

console.log('--- (b) Pistas informales / incompletas ---');
check('texto sin unidades: queda como nota, no altera pesos', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', text: 'entra lo del corte 2', at: h(-72) });
  const s = deriveScope(e, NOW);
  assert.equal(e.signals.at(-1).unitIds.length, 0);
  assert.ok(s.units.every((u) => u.weight === 1));
});
check('líneas crean unidades nuevas o reutilizan por label normalizado', () => {
  const e = addSignalToExam(legacy, { kind: 'peer', effect: 'emphasize', lines: ['  jacobiano ', 'Series de Taylor'], at: h(-72) });
  assert.equal(e.units.length, 4);
  const sig = e.signals.at(-1);
  assert.ok(sig.unitIds.includes('t2'));
  assert.equal(sig.reliability, 'low');
  const s = deriveScope(e, NOW);
  assert.equal(s.units.find((u) => u.id === 't2').weight, 1.3);
});
check('solo pistas low => provisional e incierto', () => {
  const e = addSignalToExam({ id: 'b', targetDate: h(200) }, { kind: 'peer', effect: 'include', lines: ['A', 'B'], at: h(-80) });
  const s = deriveScope(e, NOW);
  assert.equal(s.scopeState, 'provisional');
  assert.ok(s.isUncertain);
});
check('pista high con unidades => confirmed', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'include', lines: ['Jacobiano'], at: h(-72) });
  assert.equal(deriveScope(e, NOW).scopeState, 'confirmed');
});

console.log('--- (c) Cambios y contradicciones de última hora ---');
check('profesor (high) excluye tras syllabus (medium) => excluida', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'exclude', lines: ['Coordenadas esféricas'], at: h(-10) });
  const u = deriveScope(e, NOW).units.find((x) => x.id === 't3');
  assert.ok(u.excluded);
  assert.ok(!u.conflict);
});
check('compañero (low) excluye tras syllabus (medium) => NO excluida, conflicto, peso 0.5', () => {
  const e = addSignalToExam(legacy, { kind: 'peer', effect: 'exclude', lines: ['Jacobiano'], at: h(-10) });
  const u = deriveScope(e, NOW).units.find((x) => x.id === 't2');
  assert.ok(!u.excluded);
  assert.ok(u.conflict);
  assert.equal(u.weight, 0.5);
});
check('empate de fiabilidad en < 24 h => gana la más reciente y marca conflicto', () => {
  let e = addSignalToExam(legacy, { kind: 'past_exam', effect: 'exclude', lines: ['Jacobiano'], at: h(-20) });
  e = addSignalToExam(e, { kind: 'syllabus', effect: 'include', lines: ['Jacobiano'], at: h(-5) });
  const u = deriveScope(e, NOW).units.find((x) => x.id === 't2');
  assert.ok(!u.excluded);
  assert.ok(u.conflict);
});
check('resolver conflicto: señal propia high posterior', () => {
  let e = addSignalToExam(legacy, { kind: 'peer', effect: 'exclude', lines: ['Jacobiano'], at: h(-10) });
  e = { ...e, signals: [...e.signals, createSignal({ kind: 'self', effect: 'exclude', unitIds: ['t2'], reliability: 'high', at: h(-2) })] };
  const u = deriveScope(e, NOW).units.find((x) => x.id === 't2');
  assert.ok(u.excluded);
});
check('peso manual prevalece sobre señales', () => {
  let e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', lines: ['Jacobiano'], at: h(-100) });
  e = { ...e, units: e.units.map((u) => (u.id === 't2' ? { ...u, manualWeight: 3 } : u)) };
  assert.equal(deriveScope(e, NOW).units.find((x) => x.id === 't2').weight, 3);
});

console.log('--- Progreso preservado (needsReview) ---');
check('cubierta + énfasis posterior => sigue cubierta con needsReview', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', lines: ['Integrales dobles'], at: h(-5) });
  const u = deriveScope(e, NOW).units.find((x) => x.id === 't1');
  assert.equal(u.status, 'covered');
  assert.ok(u.needsReview);
});
check('cubierta + contradicción posterior => sigue cubierta con needsReview', () => {
  const e = addSignalToExam(legacy, { kind: 'peer', effect: 'exclude', lines: ['Integrales dobles'], at: h(-5) });
  const u = deriveScope(e, NOW).units.find((x) => x.id === 't1');
  assert.equal(u.status, 'covered');
  assert.ok(u.conflict && u.needsReview);
});
check('cubierta después de la señal => sin needsReview', () => {
  let e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', lines: ['Integrales dobles'], at: h(-5) });
  e = { ...e, units: e.units.map((u) => (u.id === 't1' ? { ...u, coveredAt: h(-1) } : u)) };
  assert.ok(!deriveScope(e, NOW).units.find((x) => x.id === 't1').needsReview);
});
check('repaso entra al plan con horas × 0.5', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', lines: ['Integrales dobles'], at: h(-5) });
  const p = planUnits(deriveScope(e, NOW), 2);
  const review = p.items.find((x) => x.id === 't1');
  assert.ok(review.isReview);
  assert.equal(review.hours, 2 * 2 * 0.5); // peso 2 (1 + high) × 0.5
});

console.log('--- Volatilidad (>= 2 señales en 36 h) ---');
check('1 señal reciente => no volátil (confirmación normal)', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'include', lines: ['Jacobiano'], at: h(-10) });
  assert.equal(deriveScope(e, NOW).scopeState, 'confirmed');
});
check('señales 3 días antes => no volátil', () => {
  let e = addSignalToExam(legacy, { kind: 'professor', effect: 'include', lines: ['Jacobiano'], at: h(-72) });
  e = addSignalToExam(e, { kind: 'peer', effect: 'exclude', lines: ['Jacobiano'], at: h(-70) });
  assert.notEqual(deriveScope(e, NOW).scopeState, 'volatile');
});
check('2 señales en 36 h => volátil', () => {
  let e = addSignalToExam(legacy, { kind: 'professor', effect: 'include', lines: ['Jacobiano'], at: h(-30) });
  e = addSignalToExam(e, { kind: 'peer', effect: 'exclude', lines: ['Jacobiano'], at: h(-2) });
  assert.equal(deriveScope(e, NOW).scopeState, 'volatile');
});

console.log('--- Planificador de unidades ---');
check('orden: conflicto, peso desc, orden original', () => {
  let e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', lines: ['Coordenadas esféricas'], at: h(-100) });
  e = addSignalToExam(e, { kind: 'peer', effect: 'exclude', lines: ['Jacobiano'], at: h(-100) });
  const p = planUnits(deriveScope(e, NOW), 2);
  assert.deepEqual(p.items.map((x) => x.id), ['t2', 't3']);
});
check('sobrecarga: aplaza las de menor peso hasta caber', () => {
  const big = normalizeExam({
    id: 'big',
    targetDate: h(24),
    topics: Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, text: `U${i}`, completed: false })),
  });
  const p = planUnits(deriveScope(big, NOW), 2, 1 * MAX_DAILY_HOURS);
  assert.ok(p.overcommitted);
  assert.equal(p.scheduled.reduce((a, x) => a + x.hours, 0), 4);
  assert.deepEqual(p.deferred.map((x) => x.id), ['b2', 'b3', 'b4', 'b5']);
});
check('sin sobrecarga: nada aplazado', () => {
  const p = planUnits(deriveScope(legacy, NOW), 2, 100);
  assert.ok(!p.overcommitted);
  assert.deepEqual(p.items.map((x) => x.id), ['t2', 't3']);
});

console.log('--- Mutaciones (toggle, exclusión propia, peso manual) ---');
check('toggle pendiente -> cubierta -> pendiente', () => {
  const a = toggleUnitInExam(legacy, 't2', NOW);
  assert.equal(a.result, 'covered');
  assert.equal(a.exam.units.find((u) => u.id === 't2').coveredAt, NOW.toISOString());
  const b = toggleUnitInExam(a.exam, 't2', NOW);
  assert.equal(b.result, 'uncovered');
  assert.equal(b.exam.units.find((u) => u.id === 't2').status, 'pending');
});
check('toggle sobre unidad con needsReview => repasada (sigue cubierta) y deshacer restaura', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', lines: ['Integrales dobles'], at: h(-5) });
  const r = toggleUnitInExam(e, 't1', NOW);
  assert.equal(r.result, 'reviewed');
  const u = deriveScope(r.exam, NOW).units.find((x) => x.id === 't1');
  assert.ok(u.covered && !u.needsReview);
  const undo = toggleUnitInExam(r.exam, 't1', NOW, { restoreCoveredAt: r.prevCoveredAt });
  assert.equal(undo.result, 'restored');
  assert.ok(deriveScope(undo.exam, NOW).units.find((x) => x.id === 't1').needsReview);
});
check('uncover fuerza pendiente aunque necesite repaso', () => {
  const e = addSignalToExam(legacy, { kind: 'professor', effect: 'emphasize', lines: ['Integrales dobles'], at: h(-5) });
  assert.equal(toggleUnitInExam(e, 't1', NOW, { uncover: true }).result, 'uncovered');
});
check('excluir/incluir por decisión propia deja rastro (señal self high)', () => {
  const ex = setUnitExcluded(legacy, 't3', true, h(-1));
  assert.ok(deriveScope(ex, NOW).units.find((u) => u.id === 't3').excluded);
  assert.deepEqual([ex.signals.at(-1).kind, ex.signals.at(-1).reliability], ['self', 'high']);
  const back = setUnitExcluded(ex, 't3', false, h(-0.5));
  assert.ok(!deriveScope(back, NOW).units.find((u) => u.id === 't3').excluded);
  assert.equal(back.signals.length, 3);
});
check('peso manual se fija y se limpia; añadir/quitar unidades', () => {
  const w = setUnitManualWeight(legacy, 't2', 2);
  assert.equal(deriveScope(w, NOW).units.find((u) => u.id === 't2').weight, 2);
  const c = setUnitManualWeight(w, 't2', null);
  assert.equal(deriveScope(c, NOW).units.find((u) => u.id === 't2').weight, 1);
  const added = addUnitToExam(legacy, '  Nueva  ');
  assert.equal(added.units.at(-1).label, 'Nueva');
  assert.equal(addUnitToExam(legacy, '   ').units.length, 3);
  assert.equal(removeUnitFromExam(added, added.units.at(-1).id).units.length, 3);
});
check('unitProgress ignora excluidas', () => {
  const ex = setUnitExcluded(legacy, 't3', true, h(-1));
  assert.deepEqual(unitProgress(ex, NOW), { done: 1, total: 2, percent: 50 });
});

console.log(`\n✅ Dominio de alcance: ${passed} comprobaciones superadas.`);
