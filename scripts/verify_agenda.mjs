import assert from 'node:assert/strict';
import { planWeek } from '../src/domain/agenda.js';
import { normalizeAcademic } from '../src/domain/academic.js';
const now = new Date(2026, 11, 14, 9);
const exams = ['a', 'b', 'c'].map((id) => ({
  id,
  subject: id,
  targetDate: '2026-12-15T09:00',
  units: [{ id, label: id, status: 'pending' }],
  signals: [],
  schemaVersion: 3,
}));
const academic = normalizeAcademic(null, exams);
const run = () => planWeek({ academic, exams, now, profile: { focusMinutes: 25, shortBreakMinutes: 5 } });
assert.equal(run().days[0].used, 55);
assert.equal(run().shortfalls.length, 1);
academic.availability[0] = 0;
assert.equal(run().days[0].items.length, 0);
assert.equal(run().shortfalls.length, 3);
exams.length = 0;
assert.equal(run().days[1].items.length, 2);
academic.reservations = [{ unitId: academic.subjects[0].units[0].id, date: '2026-12-17' }];
assert.ok(run().days[3].items.some((x) => x.subjectId === academic.subjects[0].id));
console.log('OK capacidad compartida, días libres, reserva y déficit');
const units = [
  { id: 'u1', label: 'Base', status: 'covered', review: '2026-12-17', minutes: 25 },
  { id: 'u2', label: 'Siguiente', after: ['u1'], minutes: 25 },
];
const standalone = {
  ...academic,
  subjects: [{ id: 's', name: 'Curso', units }],
  availability: Array(7).fill(60),
  reservations: [],
};
const plan = () => planWeek({ academic: standalone, exams: [], now });
assert.equal(plan().days[0].items[0]?.unitId, 'u2', 'Un repaso futuro no impide avanzar');
standalone.reservations = [{ unitId: 'u2', date: '2026-12-15' }];
assert.equal(plan().days[0].items.length, 0);
assert.equal(plan().days[1].items[0].unitId, 'u2');
const exam = {
  id: 'z',
  subject: 'Curso',
  units: [{ id: 'u2', label: 'Siguiente' }],
  signals: [],
  targetDate: '2026-12-14T18:00',
};
standalone.links = [{ exam: 'z', subject: 's', map: [{ local: 'u2', unit: 'u2' }] }];
standalone.reservations = [];
assert.equal(
  planWeek({ academic: standalone, exams: [exam], now }).days[0].items[0]?.unitId,
  'u2',
  'Aún queda tiempo antes del parcial de hoy',
);
const one = { ...units[1], after: [], minutes: 25 };
const shared = {
  ...standalone,
  subjects: [{ id: 's', name: 'A', units: [one] }],
  links: [...standalone.links, { exam: 'zz', subject: 's', map: [{ local: 'u2', unit: 'u2' }] }],
};
assert.equal(
  planWeek({ academic: shared, exams: [exam, { ...exam, id: 'zz' }], now }).days.flatMap((d) => d.items).length,
  1,
);
const late = { ...exam, targetDate: '2026-12-14T09:10' };
assert.equal(planWeek({ academic: shared, exams: [late], now }).shortfalls.length, 1);
const noRoom = planWeek({ academic: { ...shared, availability: Array(7).fill(15) }, exams: [], now });
assert.ok(noRoom.changes.length, 'Avisar si el perfil no cabe ningún día');
