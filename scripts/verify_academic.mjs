import assert from 'node:assert/strict';
import { normalizeAcademic, applyAcademic, projectExams, joinExam } from '../src/domain/academic.js';
import { BACKUP_SETTINGS } from '../src/storage/backup/data.js';
const exams = ['a', 'b'].map((id) => ({
  id,
  subject: 'Cálculo',
  units: [{ id, label: 'Límites', status: 'pending' }],
  signals: [],
}));
let state = normalizeAcademic(null, exams);
assert.equal(state.subjects.length, 2);
assert.notEqual(...projectExams(state, exams).map((e) => e.subjectId));
state = joinExam(state, exams[1], state.subjects[0].id);
assert.equal(state.subjects.length, 1);
state = applyAcademic(state, { type: 'rename', id: state.subjects[0].id, name: 'Análisis' });
assert.ok(projectExams(state, exams).every((e) => e.subject === 'Análisis'));
assert.equal(normalizeAcademic(JSON.parse(JSON.stringify(state)), exams).subjects.length, 1);
assert.ok(BACKUP_SETTINGS.includes('academic'));
console.log('OK catálogo, unión explícita y respaldo');
const { syncExams } = await import('../src/domain/academic.js');
const next = projectExams(state, exams);
const changed = { ...next[0], units: [{ ...next[0].units[0], status: 'covered', coveredAt: '2026-12-14' }] };
state = syncExams(state, next, [changed, next[1]]);
assert.equal(projectExams(state, exams)[1].units[0].status, 'covered');
assert.equal(syncExams(state, next, []).subjects.length, 1);
import 'fake-indexeddb/auto';
import { createStudyStore } from '../src/storage/index.js';
import { createBackupService } from '../src/storage/backup/service.js';
import { jsonToImportable } from '../src/storage/backup/format.js';
const store = createStudyStore({ backend: 'idb', name: 'academic-backup', tabSync: false });
await store.init();
const backup = createBackupService({ store, appVersion: 'test' });
await store.settings.setNow('academic', { ...state, links: [] });
const undo = await backup.apply(jsonToImportable([]));
assert.ok(undo, 'Una materia sin parciales requiere un punto de restauración');
await backup.restoreCheckpoint(undo);
assert.equal((await store.settings.get('academic')).subjects[0].name, 'Análisis');
await store.close();
const pair = normalizeAcademic(null, exams);
const old = pair.subjects[0],
  unit = old.units[0];
unit.remaining = 25;
unit.review = '2026-12-17';
unit.stage = 1;
pair.credits.push({ blockId: 'old', unitId: unit.id, subjectId: old.id });
const combined = joinExam(pair, projectExams(pair, exams)[0], pair.subjects[1].id);
const dest = combined.subjects[0];
assert.equal(dest.units[0].stage, 1);
assert.equal(dest.units[0].remaining, 25);
assert.equal(combined.credits[0].unitId, dest.units[0].id);
assert.equal(combined.credits[0].subjectId, dest.id);
import { validAcademic } from '../src/domain/academic.js';
assert.equal(validAcademic({ ...state, links: [{ exam: 'a' }] }), false);
assert.equal(
  validAcademic({ ...state, subjects: [{ ...dest, units: [{ ...dest.units[0], after: 'mal' }] }] }),
  false,
);
