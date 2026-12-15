/**
 * Verificación de la migración v2 -> v3 en carga (localStorage simulado) e importación de respaldos.
 */
import assert from 'node:assert/strict';
import { generateInitialExams } from '../src/types/exam.js';
import { loadExams, STORAGE_KEY, BACKUP_V2_KEY } from '../src/domain/persistence.js';
import { normalizeExams } from '../src/domain/scope.js';

const memoryStorage = (init = {}) => {
  const data = { ...init };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
};

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`✔ ${name}`);
};

const v2 = generateInitialExams();
const rawV2 = JSON.stringify(v2);

check('almacenamiento vacío => [] y sin backup', () => {
  const st = memoryStorage();
  assert.deepEqual(loadExams(st), []);
  assert.equal(st.getItem(BACKUP_V2_KEY), null);
});

check('4 parciales de ejemplo: mismo nº de unidades que de temas y estado cubierto conservado', () => {
  const st = memoryStorage({ [STORAGE_KEY]: rawV2 });
  const out = loadExams(st);
  assert.equal(out.length, 4);
  out.forEach((e, i) => {
    assert.equal(e.schemaVersion, 3);
    assert.equal(e.units.length, v2[i].topics.length);
    assert.deepEqual(
      e.units.map((u) => u.status === 'covered'),
      v2[i].topics.map((t) => !!t.completed)
    );
    assert.equal(e.signals.length, 1);
    assert.equal(e.signals[0].kind, 'syllabus');
    // resto de campos intactos
    assert.equal(e.gradeSimulation.targetGrade, v2[i].gradeSimulation.targetGrade);
    assert.equal(e.targetDate, v2[i].targetDate);
  });
});

check('backup literal v2 guardado una sola vez', () => {
  const st = memoryStorage({ [STORAGE_KEY]: rawV2 });
  loadExams(st);
  assert.equal(st.getItem(BACKUP_V2_KEY), rawV2);
  // simula que la app guarda v3 y vuelve a cargar: el backup no cambia
  st.setItem(STORAGE_KEY, JSON.stringify(loadExams(st)));
  st.setItem(STORAGE_KEY, JSON.stringify(loadExams(st)));
  assert.equal(st.getItem(BACKUP_V2_KEY), rawV2);
});

check('segunda carga no cambia nada (idempotente)', () => {
  const st = memoryStorage({ [STORAGE_KEY]: rawV2 });
  const first = loadExams(st);
  st.setItem(STORAGE_KEY, JSON.stringify(first));
  const second = loadExams(st);
  assert.deepEqual(second, first);
});

check('backup existente no se sobrescribe con datos nuevos', () => {
  const st = memoryStorage({ [STORAGE_KEY]: rawV2, [BACKUP_V2_KEY]: '["previo"]' });
  loadExams(st);
  assert.equal(st.getItem(BACKUP_V2_KEY), '["previo"]');
});

check('importación v1 (array) y v2 ({ exams }) se normalizan igual', () => {
  const fromV1 = normalizeExams(JSON.parse(rawV2));
  const fromV2 = normalizeExams(JSON.parse(JSON.stringify({ exams: v2, pinnedExamId: null })).exams);
  assert.deepEqual(fromV1, fromV2);
  assert.ok(fromV1.every((e) => e.schemaVersion === 3 && e.topics === undefined));
});

check('importación de un respaldo ya v3 se mantiene intacta', () => {
  const v3 = normalizeExams(v2);
  assert.deepEqual(normalizeExams(JSON.parse(JSON.stringify(v3))), v3);
});

check('JSON corrupto o no-array => [] (la app captura el error)', () => {
  assert.deepEqual(loadExams(memoryStorage({ [STORAGE_KEY]: '{"a":1}' })), []);
  assert.throws(() => loadExams(memoryStorage({ [STORAGE_KEY]: '{' })));
});

console.log(`\n✅ Migración v2 -> v3: ${passed} comprobaciones superadas.`);
