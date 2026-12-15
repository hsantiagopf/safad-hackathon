/**
 * Golden test del planificador: con datos heredados (v2 migrados a v3) la salida de
 * calculateStudyPace / calculateCrossSubjectPlan coincide con la versión anterior
 * (snapshot scripts/fixtures/plan_golden_v2.json generado con calculator.js de a40f1a1).
 * Se comparan todas las claves del snapshot; las claves nuevas se ignoran.
 * Además cubre el comportamiento nuevo: inicio en frío, sobrecarga (MAX_DAILY_HOURS), repaso y factor de incertidumbre.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateStudyPace, calculateCrossSubjectPlan, CAPTURE_LABEL } from '../src/utils/calculator.js';
import { normalizeExams, addSignalToExam, DEFAULT_UNIT_GUESS } from '../src/domain/scope.js';
import { FIXTURE_NOW, LEGACY_EXAMS } from './fixtures/plan_legacy_fixture.mjs';

const golden = JSON.parse(readFileSync(new URL('./fixtures/plan_golden_v2.json', import.meta.url), 'utf-8'));

/** Compara `actual` contra `expected` solo en las claves presentes en `expected`. */
function assertSubset(actual, expected, path = '$') {
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path}: se esperaba array`);
    assert.equal(actual.length, expected.length, `${path}: longitud distinta`);
    expected.forEach((v, i) => assertSubset(actual[i], v, `${path}[${i}]`));
  } else if (expected && typeof expected === 'object') {
    assert.ok(actual && typeof actual === 'object', `${path}: se esperaba objeto`);
    Object.keys(expected).forEach((k) => {
      // examsOnThisDay incrusta el parcial completo (v2 traía topics, v3 trae units): se compara por id
      if (k === 'examsOnThisDay') {
        assert.deepEqual(actual[k].map((e) => e.id), expected[k].map((e) => e.id), `${path}.${k}`);
        return;
      }
      assertSubset(actual[k], expected[k], `${path}.${k}`);
    });
  } else {
    assert.deepEqual(actual, expected, path);
  }
}

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`✔ ${name}`);
};

const migrated = normalizeExams(LEGACY_EXAMS);
const json = (x) => JSON.parse(JSON.stringify(x));
const NO_CAP = { maxDailyHours: Infinity };

for (const h of [1, 2, 4]) {
  check(`golden cross-plan idéntico (hoursPerTopic=${h})`, () => {
    assertSubset(json(calculateCrossSubjectPlan(migrated, FIXTURE_NOW, h, NO_CAP)), golden[`cross_${h}`]);
  });
  check(`golden study-pace idéntico en 8 parciales (hoursPerTopic=${h})`, () => {
    assertSubset(json(migrated.map((e) => calculateStudyPace(e, FIXTURE_NOW, h, NO_CAP))), golden[`pace_${h}`]);
  });
}
check('golden con tope por defecto (4 h/día) idéntico cuando no hay sobrecarga (h=1)', () => {
  assertSubset(json(calculateCrossSubjectPlan(migrated, FIXTURE_NOW, 1)), golden.cross_1);
});

const at = (hours) => new Date(FIXTURE_NOW.getTime() + hours * 3600 * 1000).toISOString();

check('(a) inicio en frío: ítem "definir alcance" + presupuesto estimado', () => {
  const cold = normalizeExams([{ id: 'c1', subject: 'Nueva', title: 'P', targetDate: at(96), createdAt: at(-1) }]);
  const cross = calculateCrossSubjectPlan(cold, FIXTURE_NOW, 2);
  assert.equal(cross.todayPlan.length, 1);
  assert.equal(cross.todayPlan[0].kind, 'capture');
  assert.equal(cross.todayPlan[0].nextTopic, CAPTURE_LABEL);
  assert.equal(cross.todayPlan[0].nextTopicId, undefined);
  assert.equal(cross.todayPlan[0].scopeState, 'unknown');
  assert.ok(cross.heatmapDays[0].hours > 0, 'el heatmap no debe mostrar 0 h');
  const pace = calculateStudyPace(cold[0], FIXTURE_NOW, 2);
  assert.ok(pace.estimated);
  assert.equal(pace.totalStudyHoursNeeded, DEFAULT_UNIT_GUESS * 2);
  assert.equal(pace.schedulePlan.length, 0);
});

check('sobrecarga: con 4 h/tema, g5 (3 temas en 1.25 días) aplaza unidades y baja horas/día', () => {
  const g5 = migrated.find((e) => e.id === 'g5');
  const pace = calculateStudyPace(g5, FIXTURE_NOW, 4);
  assert.ok(pace.overcommitted);
  assert.ok(pace.deferredCount > 0);
  assert.ok(pace.hoursPerDay <= 4);
  assert.equal(pace.schedulePlan.at(-1).suggestedDate, 'Aplazado');
  const item = calculateCrossSubjectPlan([g5], FIXTURE_NOW, 4).todayPlan[0];
  assert.ok(item.overcommitted);
  assert.ok(item.suggestedHoursToday <= 4);
});

check('repaso: unidad cubierta enfatizada vuelve al plan sin perder el progreso', () => {
  const g6 = addSignalToExam(migrated.find((e) => e.id === 'g6'), {
    kind: 'professor', effect: 'emphasize', lines: ['g6 tema 0'], at: at(-2),
  });
  const pace = calculateStudyPace(g6, FIXTURE_NOW, 2);
  assert.equal(pace.completedTopics, 2);
  assert.equal(pace.reviewCount, 1);
  const item = calculateCrossSubjectPlan([g6], FIXTURE_NOW, 2).todayPlan[0];
  assert.ok(item.isReview);
  assert.equal(item.nextTopicId, 'g6-0');
});

check('(c) exclusión de última hora: sale del plan y no cuenta como horas ahorradas', () => {
  const g1 = addSignalToExam(migrated.find((e) => e.id === 'g1'), {
    kind: 'professor', effect: 'exclude', lines: ['g1 tema 2', 'g1 tema 0'], at: at(-1),
  });
  const pace = calculateStudyPace(g1, FIXTURE_NOW, 2);
  assert.equal(pace.excludedCount, 2);
  assert.deepEqual(pace.schedulePlan.map((s) => s.id), ['g1-3']);
  const cross = calculateCrossSubjectPlan([g1], FIXTURE_NOW, 2);
  assert.equal(cross.completedTopicsAcrossExams, 1);
  assert.equal(cross.savedHours, 2);
});

check('factor de incertidumbre: solo cambia el orden, no la urgencia mostrada', () => {
  const a = normalizeExams([{ id: 'A', subject: 'A', targetDate: at(240), topics: [{ id: 'a0', text: 'x' }, { id: 'a1', text: 'y' }] }])[0];
  // B tiene la misma carga pero el alcance confirmado por el profesor => A (provisional) va primero
  let b = normalizeExams([{ id: 'B', subject: 'B', targetDate: at(240), topics: [{ id: 'b0', text: 'x' }, { id: 'b1', text: 'y' }] }])[0];
  b = addSignalToExam(b, { kind: 'professor', effect: 'include', lines: ['x'], at: at(-100) });
  const plan = calculateCrossSubjectPlan([b, a], FIXTURE_NOW, 2).todayPlan;
  assert.deepEqual(plan.map((p) => p.examId), ['A', 'B']);
  assert.deepEqual(plan.map((p) => p.urgencyScore), [0.2, 0.2]);
  assert.deepEqual(plan.map((p) => p.scopeState), ['provisional', 'confirmed']);
});

check('conflicto: la unidad en conflicto encabeza el plan del parcial', () => {
  const g3 = addSignalToExam(migrated.find((e) => e.id === 'g3'), {
    kind: 'peer', effect: 'exclude', lines: ['g3 tema 3'], at: at(-100),
  });
  const item = calculateCrossSubjectPlan([g3], FIXTURE_NOW, 2).todayPlan[0];
  assert.equal(item.nextTopicId, 'g3-3');
  assert.ok(item.conflict);
});

console.log(`\n✅ Planificador: ${passed} comprobaciones superadas.`);
